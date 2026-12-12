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

@TauriPlugin
class AndroidDocumentPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun openDocuments(invoke: Invoke) {
    try {
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
        .addCategory(Intent.CATEGORY_OPENABLE)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        .setType("*/*")
        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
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
