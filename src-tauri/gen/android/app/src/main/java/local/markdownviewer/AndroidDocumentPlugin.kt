package local.markdownviewer

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Process
import android.provider.OpenableColumns
import androidx.activity.result.ActivityResult
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class DisplayNameArgs {
  lateinit var uri: String
  var remember: Boolean = false
}

@InvokeArg
class OpenDocumentsArgs {
  var syntaxOnly: Boolean = false
}

@TauriPlugin
class AndroidDocumentPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun openDocuments(invoke: Invoke) {
    try {
      val syntaxOnly = invoke.parseArgs(OpenDocumentsArgs::class.java).syntaxOnly
      val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or
        (if (syntaxOnly) 0 else Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
        .addCategory(Intent.CATEGORY_OPENABLE)
        .addFlags(flags)
        .setType("*/*")
        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, !syntaxOnly)
      startActivityForResult(invoke, intent, "openDocumentsResult")
    } catch (error: Exception) {
      invoke.reject(error.message ?: "Unable to open the document picker")
    }
  }

  @ActivityCallback
  fun openDocumentsResult(invoke: Invoke, result: ActivityResult) {
    val data = result.data
    val paths = mutableListOf<String>()
    if (result.resultCode == Activity.RESULT_OK && data != null) {
      val clip = data.clipData
      if (clip == null) {
        data.data?.let { paths.add(it.toString()) }
      } else {
        for (i in 0 until clip.itemCount) paths.add(clip.getItemAt(i).uri.toString())
      }
    }
    val response = JSObject()
    response.put("files", JSArray.from(paths.toTypedArray()))
    invoke.resolve(response)
  }

  @Command
  fun readSyntax(invoke: Invoke) {
    try {
      val uri = Uri.parse(invoke.parseArgs(DisplayNameArgs::class.java).uri)
      require(uri.scheme == "content") { "Only content URIs are supported" }
      val limit = 64 * 1024
      val buffer = ByteArray(limit + 1)
      val size = activity.contentResolver.openInputStream(uri)?.use { input ->
        var used = 0
        while (used < buffer.size) {
          val count = input.read(buffer, used, buffer.size - used)
          if (count <= 0) break
          used += count
        }
        used
      } ?: throw IllegalArgumentException("定義ファイルを開けませんでした。")
      require(size <= limit) { "定義ファイルは64 KB以下にしてください。" }
      val response = JSObject()
      response.put("bytes", JSArray.from(Array(size) { buffer[it].toInt() and 0xff }))
      invoke.resolve(response)
    } catch (error: Exception) {
      invoke.reject(error.message ?: "定義ファイルを読み込めませんでした。")
    }
  }

  @Command
  fun documentInfo(invoke: Invoke) {
    try {
      val args = invoke.parseArgs(DisplayNameArgs::class.java)
      val uri = Uri.parse(args.uri)
      if (uri.scheme != "content") {
        invoke.reject("Only content URIs are supported")
        return
      }

      val name = activity.contentResolver.query(
        uri,
        arrayOf(OpenableColumns.DISPLAY_NAME),
        null,
        null,
        null
      )?.use { cursor ->
        val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        if (index >= 0 && cursor.moveToFirst()) cursor.getString(index) else null
      }

      val result = JSObject()
      result.put("name", name ?: "")
      val writable = activity.checkUriPermission(
        uri, Process.myPid(), Process.myUid(), Intent.FLAG_GRANT_WRITE_URI_PERMISSION
      ) == PackageManager.PERMISSION_GRANTED
      result.put("writable", writable)
      if (args.remember) {
        val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or
          (if (writable) Intent.FLAG_GRANT_WRITE_URI_PERMISSION else 0)
        try {
          activity.contentResolver.takePersistableUriPermission(uri, flags)
        } catch (_: SecurityException) {
          // A shared file can supply only a transient grant. Its draft still restores.
        }
      }
      invoke.resolve(result)
    } catch (error: Exception) {
      invoke.reject(error.message ?: "Unable to read document name")
    }
  }
}
