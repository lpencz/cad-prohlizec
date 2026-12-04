// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Nativní doplněk pro Android:
//  - výběr výkresu přes Storage Access Framework (ACTION_OPEN_DOCUMENT)
//    s trvalým oprávněním ke čtení → „Nedávné výkresy“ fungují i po restartu,
//  - zkopírování obsahu content:// URI do mezipaměti aplikace (rychlé binární
//    čtení přes plugin fs místo přenosu bajtů v JSON),
//  - „Otevřít v…“ / „Sdílet“ z jiných aplikací (ACTION_VIEW, ACTION_SEND),
//  - uvolnění oprávnění při odebrání ze seznamu nedávných,
//  - uložení exportu (PDF/obrázek) přes systémový dialog „Uložit“,
//  - tisk PDF přes systémový PrintManager.

package cz.cadprohlizec.cadhost

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.provider.OpenableColumns
import androidx.activity.result.ActivityResult
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import app.tauri.Logger
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

@InvokeArg
class UriArgs {
  lateinit var uri: String
}

@InvokeArg
class PrepareArgs {
  lateinit var name: String
}

@InvokeArg
class SaveArgs {
  lateinit var path: String
  lateinit var name: String
  lateinit var mime: String
}

@InvokeArg
class ImmersiveArgs {
  var on: Boolean = false
}

@InvokeArg
class PrintArgs {
  lateinit var path: String
  lateinit var name: String
  var paper: String = "A4"
  var landscape: Boolean = false
}

/** Předá hotové PDF systémovému tisku beze změny (vektorově). */
private class PdfPrintAdapter(private val file: File, private val name: String) : PrintDocumentAdapter() {
  override fun onLayout(
    oldAttributes: PrintAttributes?,
    newAttributes: PrintAttributes,
    cancellationSignal: CancellationSignal?,
    callback: LayoutResultCallback,
    extras: Bundle?,
  ) {
    if (cancellationSignal?.isCanceled == true) {
      callback.onLayoutCancelled()
      return
    }
    val info = PrintDocumentInfo.Builder(name)
      .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
      .setPageCount(1)
      .build()
    callback.onLayoutFinished(info, oldAttributes != newAttributes)
  }

  override fun onWrite(
    pages: Array<out PageRange>?,
    destination: ParcelFileDescriptor,
    cancellationSignal: CancellationSignal?,
    callback: WriteResultCallback,
  ) {
    try {
      FileInputStream(file).use { i -> FileOutputStream(destination.fileDescriptor).use { o -> i.copyTo(o, 1 shl 16) } }
      if (cancellationSignal?.isCanceled == true) callback.onWriteCancelled()
      else callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
    } catch (e: Exception) {
      callback.onWriteFailed(e.message)
    }
  }

  override fun onFinish() {
    file.delete()
  }
}

@TauriPlugin
class CadHostPlugin(private val activity: Activity) : Plugin(activity) {
  /** URI předané intentem (spuštění nebo onNewIntent), čekající na vyzvednutí z JS. */
  private val pending = mutableListOf<String>()

  override fun load(webView: android.webkit.WebView) {
    super.load(webView)
    collectIntent(activity.intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    if (collectIntent(intent)) trigger("opened", JSObject())
  }

  private fun collectIntent(intent: Intent?): Boolean {
    if (intent == null) return false
    val uri: Uri? = when (intent.action) {
      Intent.ACTION_VIEW -> intent.data
      Intent.ACTION_SEND ->
        if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_STREAM)
      else -> null
    }
    if (uri == null) return false
    // Pokus o trvalé oprávnění (u „Otevřít v…“ jej poskytovatel obvykle nedává)
    tryPersist(uri, intent.flags)
    pending.add(uri.toString())
    // Stejný intent nezpracovat znovu (např. po otočení displeje)
    intent.action = Intent.ACTION_MAIN
    intent.data = null
    return true
  }

  private fun tryPersist(uri: Uri, flags: Int): Boolean {
    if (flags and Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION == 0) return false
    return try {
      activity.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
      true
    } catch (e: SecurityException) {
      Logger.warn("Trvalé oprávnění pro $uri nelze získat: ${e.message}")
      false
    }
  }

  /** Vrátí a vyprázdní URI z intentů. */
  @Command
  fun takePendingUris(invoke: Invoke) {
    val res = JSObject()
    res.put("uris", JSArray.from(pending.toTypedArray()))
    pending.clear()
    invoke.resolve(res)
  }

  /** Systémový výběr dokumentu (SAF) s trvalým oprávněním ke čtení. */
  @Command
  fun openDocument(invoke: Invoke) {
    try {
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT)
      intent.addCategory(Intent.CATEGORY_OPENABLE)
      // DWG/DXF nemají v Androidu spolehlivé MIME typy – filtruje se až podle přípony
      intent.type = "*/*"
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
      startActivityForResult(invoke, intent, "openDocumentResult")
    } catch (e: Exception) {
      invoke.reject(e.message ?: "Výběr souboru se nepodařilo otevřít")
    }
  }

  @ActivityCallback
  fun openDocumentResult(invoke: Invoke, result: ActivityResult) {
    val res = JSObject()
    if (result.resultCode != Activity.RESULT_OK || result.data?.data == null) {
      res.put("uri", null)
      invoke.resolve(res)
      return
    }
    val data = result.data!!
    val uri = data.data!!
    val persisted = tryPersist(uri, data.flags or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
    res.put("uri", uri.toString())
    res.put("persisted", persisted)
    invoke.resolve(res)
  }

  /**
   * Zkopíruje obsah URI do mezipaměti a vrátí cestu, název a velikost.
   * Předchozí kopie se maže – v paměti zařízení zůstává jen otevřený výkres.
   */
  @Command
  fun copyToCache(invoke: Invoke) {
    val args = invoke.parseArgs(UriArgs::class.java)
    // Kopírování mimo hlavní vlákno (velké soubory)
    Thread {
      try {
        val uri = Uri.parse(args.uri)
        val resolver = activity.contentResolver
        var name = "vykres"
        var size = -1L
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
          if (c.moveToFirst()) {
            val ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            val si = c.getColumnIndex(OpenableColumns.SIZE)
            if (ni >= 0 && !c.isNull(ni)) name = c.getString(ni)
            if (si >= 0 && !c.isNull(si)) size = c.getLong(si)
          }
        }
        // file:// a některé poskytovatele nevrací DISPLAY_NAME – použít konec cesty
        if (name == "vykres") uri.lastPathSegment?.substringAfterLast('/')?.takeIf { it.isNotBlank() }?.let { name = it }
        val dir = File(activity.cacheDir, "otevrene")
        dir.mkdirs()
        dir.listFiles()?.forEach { it.delete() }
        val ext = name.substringAfterLast('.', "").lowercase().takeIf { it == "dwg" || it == "dxf" } ?: "bin"
        val out = File(dir, "vykres.$ext")
        val input = resolver.openInputStream(uri) ?: throw java.io.FileNotFoundException(args.uri)
        input.use { i -> out.outputStream().use { o -> i.copyTo(o, 1 shl 16) } }
        val res = JSObject()
        res.put("path", out.absolutePath)
        res.put("name", name)
        res.put("size", if (size >= 0) size else out.length())
        invoke.resolve(res)
      } catch (e: SecurityException) {
        invoke.reject("SecurityException: ${e.message}")
      } catch (e: java.io.FileNotFoundException) {
        invoke.reject("FileNotFoundException: ${e.message}")
      } catch (e: Exception) {
        invoke.reject(e.toString())
      }
    }.start()
  }

  /** Dočasný soubor pro export v mezipaměti (JS do něj zapíše bajty přes plugin fs). */
  @Command
  fun prepareExport(invoke: Invoke) {
    val args = invoke.parseArgs(PrepareArgs::class.java)
    val dir = File(activity.cacheDir, "export")
    dir.mkdirs()
    dir.listFiles()?.forEach { it.delete() }
    val safe = args.name.replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "export" }
    val res = JSObject()
    res.put("path", File(dir, safe).absolutePath)
    invoke.resolve(res)
  }

  /** Systémový dialog „Uložit“ (SAF, ACTION_CREATE_DOCUMENT). */
  @Command
  fun saveDocument(invoke: Invoke) {
    try {
      val args = invoke.parseArgs(SaveArgs::class.java)
      val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
      intent.addCategory(Intent.CATEGORY_OPENABLE)
      intent.type = args.mime
      intent.putExtra(Intent.EXTRA_TITLE, args.name)
      startActivityForResult(invoke, intent, "saveDocumentResult")
    } catch (e: Exception) {
      invoke.reject(e.message ?: "Dialog pro uložení se nepodařilo otevřít")
    }
  }

  @ActivityCallback
  fun saveDocumentResult(invoke: Invoke, result: ActivityResult) {
    val args = invoke.parseArgs(SaveArgs::class.java)
    val src = File(args.path)
    val uri = result.data?.data
    if (result.resultCode != Activity.RESULT_OK || uri == null) {
      src.delete()
      val res = JSObject()
      res.put("uri", null)
      invoke.resolve(res)
      return
    }
    Thread {
      try {
        val resolver = activity.contentResolver
        val out = resolver.openOutputStream(uri, "wt") ?: throw java.io.FileNotFoundException(uri.toString())
        out.use { o -> src.inputStream().use { i -> i.copyTo(o, 1 shl 16) } }
        var name = args.name
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
          if (c.moveToFirst() && !c.isNull(0)) name = c.getString(0)
        }
        val res = JSObject()
        res.put("uri", uri.toString())
        res.put("name", name)
        invoke.resolve(res)
      } catch (e: Exception) {
        invoke.reject(e.toString())
      } finally {
        src.delete()
      }
    }.start()
  }

  /** Systémový tisk PDF s předvoleným formátem papíru a orientací. */
  @Command
  fun printPdf(invoke: Invoke) {
    val args = invoke.parseArgs(PrintArgs::class.java)
    activity.runOnUiThread {
      try {
        val pm = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
        var media = when (args.paper) {
          "A0" -> PrintAttributes.MediaSize.ISO_A0
          "A1" -> PrintAttributes.MediaSize.ISO_A1
          "A2" -> PrintAttributes.MediaSize.ISO_A2
          "A3" -> PrintAttributes.MediaSize.ISO_A3
          else -> PrintAttributes.MediaSize.ISO_A4
        }
        media = if (args.landscape) media.asLandscape() else media.asPortrait()
        val attrs = PrintAttributes.Builder().setMediaSize(media).build()
        pm.print(args.name.removeSuffix(".pdf"), PdfPrintAdapter(File(args.path), args.name), attrs)
        invoke.resolve()
      } catch (e: Exception) {
        invoke.reject(e.message ?: "Tisk se nepodařilo spustit")
      }
    }
  }

  /** Celá obrazovka: skryje stavový a navigační pruh; přejetím od okraje se dočasně ukážou. */
  @Command
  fun setImmersive(invoke: Invoke) {
    val args = invoke.parseArgs(ImmersiveArgs::class.java)
    activity.runOnUiThread {
      try {
        val window = activity.window
        val ctrl = WindowCompat.getInsetsController(window, window.decorView)
        if (args.on) {
          ctrl.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
          ctrl.hide(WindowInsetsCompat.Type.systemBars())
        } else {
          ctrl.show(WindowInsetsCompat.Type.systemBars())
        }
        invoke.resolve()
      } catch (e: Exception) {
        invoke.reject(e.message ?: "Celou obrazovku se nepodařilo přepnout")
      }
    }
  }

  /** Uvolní trvalé oprávnění (odebrání ze seznamu nedávných). */
  @Command
  fun releaseUri(invoke: Invoke) {
    val args = invoke.parseArgs(UriArgs::class.java)
    try {
      activity.contentResolver.releasePersistableUriPermission(Uri.parse(args.uri), Intent.FLAG_GRANT_READ_URI_PERMISSION)
    } catch (_: Exception) {
      // Oprávnění už neexistuje – nic se neděje
    }
    invoke.resolve()
  }
}
