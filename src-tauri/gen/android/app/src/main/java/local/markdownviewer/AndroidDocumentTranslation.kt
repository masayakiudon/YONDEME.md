package local.markdownviewer

import android.content.Context
import android.os.Handler
import android.os.Looper
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import com.google.mlkit.common.MlKit
import com.google.mlkit.common.MlKitException
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.TranslateRemoteModel
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.Translator
import com.google.mlkit.nl.translate.TranslatorOptions

internal class AndroidDocumentTranslation(private val applicationContext: Context) {
  // All cache and in-flight state lives on the main looper, including ML Kit
  // Task listeners (which use the main thread by default).
  private val main = Handler(Looper.getMainLooper())
  private var running = false
  private var cached: Translator? = null
  private val expireClient = Runnable {
    if (!running) closeClient()
  }
  private val targetModel = TranslateRemoteModel.Builder(TranslateLanguage.JAPANESE).build()

  fun status(invoke: Invoke) {
    try {
      RemoteModelManager.getInstance().isModelDownloaded(targetModel).addOnCompleteListener { result ->
        if (result.isSuccessful) {
          invoke.resolve(JSObject().put("status", if (result.result == true) "available" else "downloadable"))
        } else {
          reject(invoke, "STATUS", result.exception)
        }
      }
    } catch (ignored: Exception) {
      reject(invoke, "STATUS", ignored)
    }
  }

  fun translate(invoke: Invoke) {
    val texts = try {
      val input = requireNotNull(invoke.getArgs().optJSONArray("texts"))
      require(input.length() <= 4096)
      List(input.length()) { index -> requireNotNull(input.opt(index) as? String) }
    } catch (ignored: Exception) {
      reject(invoke, "ARGS")
      return
    }
    if (texts.size > 4096 || texts.sumOf { it.length.toLong() } > 1_000_000L) {
      reject(invoke, "ARGS")
      return
    }
    if (texts.all(String::isBlank)) {
      resolve(invoke, texts)
      return
    }
    if (!main.post { translateBatch(invoke, texts) }) reject(invoke, "INIT_POST")
  }

  private fun translateBatch(invoke: Invoke, texts: List<String>) {
    if (running) {
      reject(invoke, "BUSY")
      return
    }
    main.removeCallbacks(expireClient)
    running = true
    val warmClient = cached
    if (warmClient != null) {
      translateNext(invoke, warmClient, texts, ArrayList(texts.size))
      return
    }
    try {
      val options = TranslatorOptions.Builder()
        .setSourceLanguage(TranslateLanguage.ENGLISH)
        .setTargetLanguage(TranslateLanguage.JAPANESE)
        .build()
      val client = try {
        Translation.getClient(options)
      } catch (failure: IllegalStateException) {
        // Apps normally initialize through MlKitInitProvider. Retry once using
        // the public initializer only if this process has no initialized context.
        if (failure.message != "MlKitContext has not been initialized") throw failure
        // The Rust mobile bridge may send an Invoke without an Activity.
        // Use the process context supplied by the plugin, not that optional reference.
        MlKit.initialize(applicationContext)
        Translation.getClient(options)
      }
      cached = client
      downloadAndTranslate(invoke, client, texts)
    } catch (ignored: Exception) {
      closeClient()
      val stage = when (ignored) {
        is IllegalStateException -> "INIT_STATE"
        is IllegalArgumentException -> "INIT_ARGUMENT"
        is NullPointerException -> "INIT_NULL"
        is SecurityException -> "INIT_SECURITY"
        is MlKitException -> "INIT"
        else -> "INIT_OTHER"
      }
      reject(invoke, stage, ignored)
    } catch (failure: LinkageError) {
      closeClient()
      reject(invoke, "INIT_LINK")
    }
  }

  private fun downloadAndTranslate(invoke: Invoke, client: Translator, texts: List<String>) {
    // Only this branch needs network access, and the download does not send document text.
    try {
      client.downloadModelIfNeeded(DownloadConditions.Builder().build()).addOnCompleteListener { result ->
        if (result.isSuccessful) {
          translateNext(invoke, client, texts, ArrayList(texts.size))
        } else {
          closeClient()
          reject(invoke, "PREPARE", result.exception)
        }
      }
    } catch (ignored: Exception) {
      closeClient()
      reject(invoke, "PREPARE", ignored)
    }
  }

  private fun translateNext(invoke: Invoke, client: Translator, texts: List<String>, output: MutableList<String>) {
    while (output.size < texts.size && texts[output.size].isBlank()) {
      output.add(texts[output.size])
    }
    if (output.size == texts.size) {
      running = false
      main.postDelayed(expireClient, 15_000L)
      resolve(invoke, output)
      return
    }
    try {
      client.translate(texts[output.size]).addOnCompleteListener { result ->
        if (result.isSuccessful) {
          val translated = result.result
          if (translated == null) {
            closeClient()
            reject(invoke, "RESPONSE")
            return@addOnCompleteListener
          }
          output.add(translated)
          translateNext(invoke, client, texts, output)
        } else {
          closeClient()
          reject(invoke, "INFER", result.exception)
        }
      }
    } catch (ignored: Exception) {
      closeClient()
      reject(invoke, "INFER", ignored)
    }
  }

  private fun closeClient() {
    val client = cached
    cached = null
    running = false
    main.removeCallbacks(expireClient)
    runCatching { client?.close() }
  }

  private fun resolve(invoke: Invoke, texts: List<String>) {
    val reply = try {
      JSObject().put("texts", JSArray.from(texts.toTypedArray()))
    } catch (ignored: Exception) {
      reject(invoke, "RESPONSE")
      return
    }
    invoke.resolve(reply)
  }

  private fun reject(invoke: Invoke, stage: String, failure: Exception? = null) {
    val code = "ANDROID_TRANSLATION_$stage"
    val detail = (failure as? MlKitException)?.errorCode
    // Use one token so Tauri does not insert a second, less specific code ahead of it.
    invoke.reject(if (detail != null) "$code:$detail" else code)
  }
}
