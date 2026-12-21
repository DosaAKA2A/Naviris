package com.estudiodeiris.naviris

import android.content.Context
import android.graphics.Rect
import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.webkit.WebView
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale

/**
 * El WebView de Naviris: añade «Traducir» al menú que sale al seleccionar texto
 * (junto a Copiar, Compartir…), como la burbuja del traductor del escritorio.
 */
class NavWebView(ctx: Context) : WebView(ctx) {

    /** Se llama con el texto seleccionado cuando se toca «Traducir». */
    var alTraducir: ((String) -> Unit)? = null

    /** ¿Suena algo en esta página? Entonces no se le dice que dejó de verse: muchas webs se paran al saberlo. */
    var sigueSonando: () -> Boolean = { false }

    override fun onWindowVisibilityChanged(visibility: Int) {
        if (visibility == View.VISIBLE || !sigueSonando()) super.onWindowVisibilityChanged(visibility)
    }

    override fun onVisibilityChanged(changedView: View, visibility: Int) {
        if (visibility == View.VISIBLE || !sigueSonando()) super.onVisibilityChanged(changedView, visibility)
    }

    override fun startActionMode(callback: ActionMode.Callback?, type: Int): ActionMode? =
        super.startActionMode(envolver(callback), type)

    override fun startActionMode(callback: ActionMode.Callback?): ActionMode? =
        super.startActionMode(envolver(callback))

    private fun envolver(cb: ActionMode.Callback?): ActionMode.Callback? {
        if (cb == null || alTraducir == null) return cb
        return object : ActionMode.Callback2() {
            override fun onCreateActionMode(mode: ActionMode, menu: Menu): Boolean {
                val r = cb.onCreateActionMode(mode, menu)
                menu.add(Menu.NONE, ID_TRADUCIR, 1, "Traducir")
                return r
            }
            override fun onPrepareActionMode(mode: ActionMode, menu: Menu) = cb.onPrepareActionMode(mode, menu)
            override fun onActionItemClicked(mode: ActionMode, item: MenuItem): Boolean {
                if (item.itemId != ID_TRADUCIR) return cb.onActionItemClicked(mode, item)
                evaluateJavascript("(function(){return String(window.getSelection()||'')})()") { raw ->
                    val texto = try { JSONArray("[$raw]").getString(0) } catch (e: Exception) { "" }
                    if (texto.isNotBlank()) alTraducir?.invoke(texto.trim())
                }
                mode.finish()
                return true
            }
            override fun onDestroyActionMode(mode: ActionMode) = cb.onDestroyActionMode(mode)
            override fun onGetContentRect(mode: ActionMode, view: View, outRect: Rect) {
                if (cb is ActionMode.Callback2) cb.onGetContentRect(mode, view, outRect)
                else super.onGetContentRect(mode, view, outRect)
            }
        }
    }

    companion object { private const val ID_TRADUCIR = 0x7A11 }
}

/** El mismo traductor que el escritorio (Google, sin cuenta). Bloqueante: llamar fuera del hilo principal. */
object Traductor {
    class Resultado(val texto: String, val origen: String)

    fun idiomaDestino(): String = Locale.getDefault().language.ifBlank { "es" }

    fun traducir(texto: String, destino: String = idiomaDestino()): Resultado {
        val q = URLEncoder.encode(texto.take(4000), "UTF-8")
        val c = URL("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=$destino&dt=t&q=$q")
            .openConnection() as HttpURLConnection
        c.connectTimeout = 10000; c.readTimeout = 15000
        c.setRequestProperty("User-Agent", "Mozilla/5.0")
        val cuerpo = c.inputStream.bufferedReader().readText()
        c.disconnect()
        val arr = JSONArray(cuerpo)
        val partes = arr.getJSONArray(0)
        val sb = StringBuilder()
        for (i in 0 until partes.length()) sb.append(partes.getJSONArray(i).optString(0))
        return Resultado(sb.toString(), arr.optString(2, ""))
    }

    fun nombreIdioma(codigo: String): String =
        if (codigo.isBlank()) "" else Locale(codigo).getDisplayLanguage(Locale.getDefault()).replaceFirstChar { it.uppercase() }
}

/** Sugerencias de búsqueda del buscador elegido, mientras se escribe en la barra. */
object Sugerencias {
    fun de(texto: String, buscador: String): List<String> = try {
        val q = URLEncoder.encode(texto, "UTF-8")
        val url = if (buscador == "duckduckgo") "https://duckduckgo.com/ac/?type=list&q=$q"
        else "https://suggestqueries.google.com/complete/search?client=firefox&ie=utf-8&oe=utf-8&hl=${Locale.getDefault().language}&q=$q"
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 2500; c.readTimeout = 2500
        c.setRequestProperty("User-Agent", "Mozilla/5.0")
        val cuerpo = c.inputStream.bufferedReader().readText()
        c.disconnect()
        val lista = JSONArray(cuerpo).getJSONArray(1)
        (0 until lista.length()).map { lista.getString(it) }.filter { it.isNotBlank() }.take(5)
    } catch (e: Exception) { emptyList() }
}
