package local.markdownviewer

import android.app.Activity
import android.net.Uri
import android.provider.OpenableColumns
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class DisplayNameArgs {
  lateinit var uri: String
}

@TauriPlugin
class AndroidDocumentPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun displayName(invoke: Invoke) {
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
      invoke.resolve(result)
    } catch (error: Exception) {
      invoke.reject(error.message ?: "Unable to read document name")
    }
  }
}
