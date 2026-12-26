package com.estudiodeiris.naviris

import android.content.Context
import android.graphics.Rect
import android.view.ActionMode
import android.view.Menu
import android.view.MenuItem
import android.view.MotionEvent
import android.view.View
import android.webkit.WebView
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import kotlin.math.abs

/**
 * El WebView de Naviris: añade «Traducir» al menú que sale al seleccionar texto
 * (junto a Copiar, Compartir…), como la burbuja del traductor del escritorio.
 */
class NavWebView(ctx: Context) : WebView(ctx) {

    /** Se llama con el texto seleccionado cuando se toca «Traducir». */
    var alTraducir: ((String) -> Unit)? = null

    /** ¿Suena algo en esta página? Entonces no se le dice que dejó de verse: muchas webs se paran al saberlo. */
    var sigueSonando: () -> Boolean = { false }

    /**
     * ¿Puede este gesto recargar la página? Solo si la propia página ha llegado a su tope tirando hacia
     * abajo: si una galería, un menú o un mapa se queda con el dedo, el WebView no avisa y no se recarga.
     */
    private var puedeTirar = false
    private var tocando = false

    /** Mientras sea verdad, el gesto es de la página. Antes de tocar es falso: el refresco necesita ver el primer toque. */
    val retieneGesto get() = tocando && !puedeTirar

    private var x0 = 0f
    private var y0 = 0f
    private var dx = 0f
    private var dy = 0f
    private var descartado = false

    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> { x0 = e.x; y0 = e.y; dx = 0f; dy = 0f; puedeTirar = false; descartado = false; tocando = true; miraFlotante(e) }
            // Con dos dedos se amplía, no se recarga
            MotionEvent.ACTION_POINTER_DOWN -> { descartado = true; puedeTirar = false }
            MotionEvent.ACTION_MOVE -> { dx = e.x - x0; dy = e.y - y0 }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> tocando = false
        }
        return super.dispatchTouchEvent(e)
    }

    /** Un menú o un visor por encima de la página: aunque la web no se quede con el gesto, tirar de él no recarga. */
    private fun miraFlotante(e: MotionEvent) {
        if (scrollY > 0 || width == 0 || height == 0) return
        val gesto = e.downTime
        ultimoGesto = gesto
        evaluateJavascript(JS_FLOTANTE.replace("PX", "${e.x / width}").replace("PY", "${e.y / height}")) { r ->
            if (r == "true" && ultimoGesto == gesto && tocando) { descartado = true; puedeTirar = false }
        }
    }
    private var ultimoGesto = 0L

    override fun onOverScrolled(scrollX: Int, scrollY: Int, clampedX: Boolean, clampedY: Boolean) {
        super.onOverScrolled(scrollX, scrollY, clampedX, clampedY)
        // En diagonal o de lado se está pasando una imagen
        if (clampedY && scrollY <= 0 && !descartado && dy > abs(dx) * 2) puedeTirar = true
    }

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

    companion object {
        private const val ID_TRADUCIR = 0x7A11
        // Una cabecera fija no cuenta: solo lo que tapa buena parte de la pantalla o dice ser un cuadro de diálogo
        private const val JS_FLOTANTE = "(function(){try{var x=innerWidth*PX,y=innerHeight*PY,e=document.elementFromPoint(x,y);" +
            "while(e&&e.shadowRoot){var d=e.shadowRoot.elementFromPoint(x,y);if(!d||d===e)break;e=d}" +
            "for(;e&&e!==document.body&&e!==document.documentElement;e=e.parentNode||e.host){if(e.nodeType!==1)continue;" +
            "if(e.getAttribute('aria-modal')==='true'||/^(dialog|menu|listbox)$/.test(e.getAttribute('role')||'')||e.localName==='dialog')return true;" +
            "if(getComputedStyle(e).position==='fixed'&&e.getBoundingClientRect().height>=innerHeight*.35)return true}}catch(_){}return false})()"
    }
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
