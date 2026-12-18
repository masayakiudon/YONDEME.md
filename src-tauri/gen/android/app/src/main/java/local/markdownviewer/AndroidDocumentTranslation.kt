package local.markdownviewer

import app.tauri.annotation.InvokeArg
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.TranslateRemoteModel
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.Translator
import com.google.mlkit.nl.translate.TranslatorOptions
import java.util.concurrent.atomic.AtomicBoolean

@InvokeArg
class TranslateDocumentArgs {
  var texts: List<String> = emptyList()
}

internal class AndroidDocumentTranslation {
  private val running = AtomicBoolean(false)
  private val targetModel = TranslateRemoteModel.Builder(TranslateLanguage.JAPANESE).build()

  fun status(invoke: Invoke) {
    try {
      RemoteModelManager.getInstance().isModelDownloaded(targetModel).addOnCompleteListener { result ->
        if (result.isSuccessful) {
          invoke.resolve(JSObject().put("status", if (result.result == true) "available" else "downloadable"))
        } else {
          invoke.reject("翻訳モデルの状態を確認できませんでした。")
        }
      }
    } catch (ignored: Exception) {
      invoke.reject("翻訳モデルの状態を確認できませんでした。")
    }
  }

  fun translate(invoke: Invoke) {
    val texts = try {
      invoke.parseArgs(TranslateDocumentArgs::class.java).texts
    } catch (ignored: Exception) {
      invoke.reject("翻訳する文章を読み取れませんでした。")
      return
    }
    if (texts.size > 4096 || texts.sumOf { it.length.toLong() } > 1_000_000L) {
      invoke.reject("一度に翻訳できる文書の長さを超えています。")
      return
    }
    if (texts.all(String::isBlank)) {
      resolve(invoke, texts)
      return
    }
    if (!running.compareAndSet(false, true)) {
      invoke.reject("別の翻訳を実行中です。")
      return
    }
    var translator: Translator? = null
    try {
      val client = Translation.getClient(TranslatorOptions.Builder()
        .setSourceLanguage(TranslateLanguage.ENGLISH)
        .setTargetLanguage(TranslateLanguage.JAPANESE)
        .build())
      translator = client
      RemoteModelManager.getInstance().isModelDownloaded(targetModel).addOnCompleteListener { ready ->
        when {
          !ready.isSuccessful -> {
            close(client)
            invoke.reject("翻訳モデルの状態を確認できませんでした。")
          }
          ready.result == true -> translateNext(invoke, client, texts, ArrayList(texts.size))
          else -> downloadAndTranslate(invoke, client, texts)
        }
      }
    } catch (ignored: Exception) {
      close(translator)
      invoke.reject("端末内翻訳を開始できませんでした。")
    }
  }

  private fun downloadAndTranslate(invoke: Invoke, client: Translator, texts: List<String>) {
    // Only this branch needs network access, and the download does not send document text.
    try {
      client.downloadModelIfNeeded(DownloadConditions.Builder().build()).addOnCompleteListener { result ->
        if (result.isSuccessful) {
          translateNext(invoke, client, texts, ArrayList(texts.size))
        } else {
          close(client)
          invoke.reject("翻訳モデルを取得できませんでした。初回はインターネット接続が必要です。")
        }
      }
    } catch (ignored: Exception) {
      close(client)
      invoke.reject("翻訳モデルを取得できませんでした。空き容量や接続を確認してください。")
    }
  }

  private fun translateNext(invoke: Invoke, client: Translator, texts: List<String>, output: MutableList<String>) {
    while (output.size < texts.size && texts[output.size].isBlank()) {
      output.add(texts[output.size])
    }
    if (output.size == texts.size) {
      close(client)
      resolve(invoke, output)
      return
    }
    try {
      client.translate(texts[output.size]).addOnCompleteListener { result ->
        if (result.isSuccessful) {
          output.add(result.result)
          translateNext(invoke, client, texts, output)
        } else {
          close(client)
          invoke.reject("端末内で文章を翻訳できませんでした。")
        }
      }
    } catch (ignored: Exception) {
      close(client)
      invoke.reject("端末内で文章を翻訳できませんでした。")
    }
  }

  private fun close(translator: Translator?) {
    try {
      translator?.close()
    } finally {
      running.set(false)
    }
  }

  private fun resolve(invoke: Invoke, texts: List<String>) {
    invoke.resolve(JSObject().put("texts", JSArray.from(texts.toTypedArray())))
  }
}
