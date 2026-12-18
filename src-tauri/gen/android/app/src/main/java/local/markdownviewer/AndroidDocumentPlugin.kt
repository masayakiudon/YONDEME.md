package local.markdownviewer

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.provider.OpenableColumns
import android.provider.MediaStore
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.util.Locale
import java.util.concurrent.CompletableFuture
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
  var includeMetadata: Boolean = false
}

@InvokeArg
class OpenDocumentsArgs {
  var syntaxOnly: Boolean = false
}

@InvokeArg
class ImageFolderArgs {
  lateinit var uri: String
  lateinit var name: String
  var parts: List<String> = emptyList()
}

@TauriPlugin
class AndroidDocumentPlugin(private val activity: Activity) : Plugin(activity) {
  private val translation = AndroidDocumentTranslation(activity.applicationContext)

  @Command
  fun translateDocumentStatus(invoke: Invoke) = translation.status(invoke)

  @Command
  fun translateDocumentBlocks(invoke: Invoke) = translation.translate(invoke)

  private val resolver get() = activity.contentResolver
  private val imageGrants get() = activity.getSharedPreferences("preview-image-folders", Activity.MODE_PRIVATE)
  private val folderMime = Document.MIME_TYPE_DIR
  private val readFlag = Intent.FLAG_GRANT_READ_URI_PERMISSION
  private val maxImage = 16 * 1024 * 1024
  private val storageProvider = "com.android.externalstorage.documents"

  private fun status(invoke: Invoke, value: String) = invoke.resolve(JSObject().apply { put("status", value) })

  private fun sourceId(uri: Uri, name: String): String? {
    if (uri.scheme != "content" || !DocumentsContract.isDocumentUri(activity, uri) ||
        !name.lowercase(Locale.ROOT).let { it.endsWith(".md") || it.endsWith(".markdown") }) return null
    return DocumentsContract.getDocumentId(uri)
  }

  private fun allowedPart(part: String): Boolean =
    part.isNotEmpty() && part != "." && part != ".." &&
      part.none { it == '/' || it == '\\' || it == ':' || it.code < 32 || it.code == 127 }

  private data class Child(val id: String, val mime: String)

  private fun child(tree: Uri, parent: String, name: String, exactId: String? = null): Child? {
    val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parent)
    val columns = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE)
    return resolver.query(children, columns, null, null, null)?.use { cursor ->
      var matches: Child? = null
      var inspected = 0
      while (cursor.moveToNext()) {
        require(++inspected <= 8192) { "このフォルダにはファイルが多すぎます。" }
        if (cursor.getString(1) != name || exactId != null && cursor.getString(0) != exactId) continue
        require(matches == null) { "同じ名前の項目が複数あります。" }
        matches = Child(cursor.getString(0), cursor.getString(2) ?: "")
      }
      matches
    }
  }

  private fun sharedStorageDocument(uri: Uri): Uri {
    if (Build.VERSION.SDK_INT < 29 || uri.authority == storageProvider) return uri
    // Recents can return a MediaDocumentsProvider URI for the same local file.
    // The OS can translate its identity without granting access to siblings.
    return runCatching {
      val media = MediaStore.getMediaUri(activity, uri) ?: return@runCatching uri
      MediaStore.getDocumentUri(activity, media)?.takeIf { it.authority == storageProvider } ?: uri
    }.getOrDefault(uri)
  }

  private fun treeRoot(tree: Uri): String {
    require(tree.scheme == "content" && DocumentsContract.isTreeUri(tree)) {
      "Markdownが入っているフォルダを選んでください。"
    }
    return DocumentsContract.getTreeDocumentId(tree)
  }

  private fun containsSource(tree: Uri, root: String, source: Uri, name: String): Boolean {
    val canonical = sharedStorageDocument(source)
    if (tree.authority == canonical.authority) {
      val id = sourceId(canonical, name) ?: return false
      return child(tree, root, name, id) != null
    }
    if (Build.VERSION.SDK_INT < 29 || tree.authority != storageProvider) return false
    val candidate = child(tree, root, name)?.takeUnless { it.mime == folderMime } ?: return false
    val candidateUri = DocumentsContract.buildDocumentUriUsingTree(tree, candidate.id)
    return runCatching {
      val a = MediaStore.getMediaUri(activity, source)
      val b = MediaStore.getMediaUri(activity, candidateUri)
      a != null && a == b
    }.getOrDefault(false)
  }

  @Command
  fun chooseImageFolder(invoke: Invoke) {
    try {
      val args = invoke.parseArgs(ImageFolderArgs::class.java)
      val source = Uri.parse(args.uri)
      val canonical = sharedStorageDocument(source)
      val id = sourceId(canonical, args.name)
      if (id == null) { status(invoke, "reopen"); return }
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
        .addFlags(readFlag or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
      // Only the platform's external-storage provider uses these path-like IDs.
      // This is a picker hint, never a permission or a source identity check.
      if (Build.VERSION.SDK_INT >= 26 && canonical.authority == storageProvider) {
        val parent = id.substringBeforeLast('/', "")
        if (parent.isNotEmpty() && parent.contains(':')) {
          intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI,
            DocumentsContract.buildDocumentUri(storageProvider, parent))
        }
      }
      startActivityForResult(invoke, intent, "chooseImageFolderResult")
    } catch (_: Exception) {
      invoke.reject("フォルダの選択画面を開けませんでした。")
    }
  }

  @ActivityCallback
  fun chooseImageFolderResult(invoke: Invoke, result: ActivityResult) {
    val data = result.data
    val tree = data?.data
    if (result.resultCode != Activity.RESULT_OK || tree == null) {
      status(invoke, "cancelled")
      return
    }
    CompletableFuture.runAsync {
      try {
        val args = invoke.parseArgs(ImageFolderArgs::class.java)
        val source = Uri.parse(args.uri)
        require(sourceId(source, args.name) != null) { "元のMarkdownを開き直してください。" }
        require((data?.flags ?: 0) and readFlag != 0) { "読み取り許可を取得できませんでした。" }
        val root = treeRoot(tree)
        require(containsSource(tree, root, source, args.name)) {
          "開いているMarkdownそのものが入っているフォルダを選んでください。"
        }
        try {
          resolver.takePersistableUriPermission(tree, readFlag)
        } catch (_: SecurityException) {
          // The system may only grant access for the current app session.
        }
        imageGrants.edit().putString(args.uri, tree.toString()).apply()
        status(invoke, "granted")
      } catch (_: SecurityException) {
        invoke.reject("このフォルダの読み取りが許可されませんでした。")
      } catch (error: Exception) {
        invoke.reject(error.message ?: "Markdownと同じフォルダを選んでください。")
      }
    }
  }

  @Command
  fun readRelativeImage(invoke: Invoke) {
    CompletableFuture.runAsync {
      try {
        val args = invoke.parseArgs(ImageFolderArgs::class.java)
        val source = Uri.parse(args.uri)
        val id = sourceId(source, args.name)
        if (id == null) { status(invoke, "reopen"); return@runAsync }
        require(args.parts.size in 1..128 && args.parts.all(::allowedPart)) {
          "選択したフォルダの外にある画像は開けません。"
        }
        val saved = imageGrants.getString(args.uri, null)
        if (saved == null) { status(invoke, "choose"); return@runAsync }
        val tree = Uri.parse(saved)
        var parent = treeRoot(tree)
        if (!containsSource(tree, parent, source, args.name)) {
          status(invoke, "choose")
          return@runAsync
        }
        for (part in args.parts.dropLast(1)) {
          val entry = child(tree, parent, part)
          require(entry != null && entry.mime == folderMime) { "画像のフォルダが見つかりません。" }
          parent = entry.id
        }
        val name = args.parts.last()
        val entry = child(tree, parent, name)
        require(entry != null && entry.mime != folderMime) { "画像ファイルが見つかりません。" }
        val image = DocumentsContract.buildDocumentUriUsingTree(tree, entry.id)
        val bytes = resolver.openInputStream(image)?.use { input ->
          val output = ByteArrayOutputStream()
          val buf = ByteArray(64 * 1024)
          while (true) {
            val count = input.read(buf, 0, minOf(buf.size, maxImage + 1 - output.size()))
            if (count <= 0) break
            output.write(buf, 0, count)
            require(output.size() <= maxImage) { "画像が16 MBを超えています。" }
          }
          output.toByteArray()
        } ?: error("画像を読み込めませんでした。")
        val mime = imageMime(name, bytes)
        invoke.resolve(JSObject().apply {
          put("status", "image")
          put("mime", mime)
          put("data", Base64.encodeToString(bytes, Base64.NO_WRAP))
        })
      } catch (_: SecurityException) {
        status(invoke, "choose")
      } catch (error: Exception) {
        invoke.reject(error.message ?: "画像を読み込めませんでした。")
      }
    }
  }

  private fun imageMime(name: String, bytes: ByteArray): String {
    fun matches(at: Int, vararg seq: Int) =
      bytes.size >= at + seq.size && seq.indices.all { (bytes[it + at].toInt() and 0xff) == seq[it] }
    fun ascii(at: Int, s: String) = matches(at, *s.map { it.code }.toIntArray())
    val mime = when (name.substringAfterLast('.', "").lowercase(Locale.ROOT)) {
      "png" -> if (matches(0, 0x89, 80, 78, 71, 13, 10, 26, 10)) "image/png" else null
      "jpg", "jpeg" -> if (matches(0, 0xff, 0xd8, 0xff)) "image/jpeg" else null
      "gif" -> if (ascii(0, "GIF87a") || ascii(0, "GIF89a")) "image/gif" else null
      "webp" -> if (ascii(0, "RIFF") && ascii(8, "WEBP")) "image/webp" else null
      else -> null
    }
    return mime ?: error("画像形式と拡張子が一致しません。")
  }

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
      if (args.includeMetadata) {
        fun readColumn(column: String): Long? = try {
          activity.contentResolver.query(uri, arrayOf(column), null, null, null)?.use { cursor ->
            val index = cursor.getColumnIndex(column)
            if (cursor.moveToFirst() && index >= 0 && !cursor.isNull(index)) cursor.getLong(index) else null
          }
        } catch (_: Exception) {
          // SAF providers can omit columns or reject unsupported projections.
          null
        }
        readColumn(OpenableColumns.SIZE)?.takeIf { it >= 0 }?.let { result.put("size", it) }
        readColumn(Document.COLUMN_LAST_MODIFIED)?.takeIf { it > 0 }?.let { result.put("modified", it) }
      }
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
