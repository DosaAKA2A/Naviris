package com.estudiodeiris.naviris

import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject

/**
 * Une las pestañas con lo de fuera: la notificación de lo que suena, tus otros aparatos (qué
 * ven de este móvil y qué le piden) y el minireproductor.
 */
internal class Puente(private val a: MainActivity) : Navegador {

    fun empieza() {
        Medios.alCambiar = ::sonido
        Enlace.navegador = this
    }
    fun acaba() {
        if (Enlace.navegador === this) Enlace.navegador = null
        Medios.alCambiar = null
        if (SonidoService.fuente is Web) SonidoService.pon(a, null)
    }
    fun cambia() = Enlace.cambiaEstado()

    private fun tabDe(w: WebView) = a.tabs.firstOrNull { it.vista === w }

    // ---------- Lo que suena aquí ----------

    private inner class Web(val t: Tab, val m: Medio) : SonidoService.Fuente {
        // Lo privado no enseña su título en la pantalla de bloqueo
        override val titulo get() = if (t.privada) "Pestaña privada" else m.titulo.ifEmpty { t.title }
        override val sitio get() = if (t.privada) "Naviris" else listOf(m.artista, Protocolo.sitio(t.url ?: "")).filter { it.isNotEmpty() }.joinToString(" · ")
        override val arte get() = if (t.privada) "" else m.arte
        override val pos get() = m.ahora(); override val dur get() = m.dur; override val pausa get() = m.pausa
        override fun sigue() = m.manda("play")
        override fun para() = m.manda("pausa")
        override fun salta(s: Double) = m.manda("salta", s)
        override fun ir(s: Double) = m.manda("ir", s)
        override fun cierra() = m.manda("pausa")
    }

    private fun sonido(w: WebView, m: Medio?) {
        val t = tabDe(w)
        if (t != null) seguirDonde(t)
        if (t != null && t === a.tabs.getOrNull(a.current)) {
            val v = Medios.video(w)
            a.videoAncho = v?.ancho ?: 0; a.videoAlto = v?.alto ?: 0
            a.actualizarPipAuto()
        }
        notificacion(t, m)
        cambia()
    }

    private fun notificacion(t: Tab?, m: Medio?) {
        if (!a.prefs.getBoolean("sonidoFondo", true)) return
        val puesta = SonidoService.fuente as? Web
        when {
            // La lectura en voz alta manda mientras lee
            SonidoService.fuente != null && puesta == null && SonidoService.fuente?.pausa == false -> {}
            t != null && m != null && m.suena -> SonidoService.pon(a, Web(t, m))
            // Cambió lo que ya estaba en la notificación
            puesta != null && (puesta.t === t || puesta.t !in a.tabs) -> {
                val otra = a.tabs.firstNotNullOfOrNull { x -> Medios.de(x.vista)?.takeIf { it.suena }?.let { Web(x, it) } }
                SonidoService.pon(a, otra ?: if (t != null && m != null) Web(t, m) else null)
            }
        }
    }

    /** Un video que venía del ordenador: en cuanto carga, al segundo por el que iba. */
    private fun seguirDonde(t: Tab) {
        val s = t.seguir ?: return
        if (System.currentTimeMillis() > s.hasta || s.veces >= 4) { t.seguir = null; return }
        val m = Medios.alguno(t.vista) ?: return
        if (m.dur > 0 && m.dur < s.pos) return // un anuncio, o aún no es ese video
        if (m.dur <= 0 && m.pos <= 0) return
        m.sono = true // lo ha pedido la persona: cuenta aunque la web lo arranque en silencio (YouTube lo hace)
        // Ya va. Unos segundos más pendiente del sonido: YouTube lo quita justo después de arrancar
        if (s.va || kotlin.math.abs(m.pos - s.pos) < 4 && !m.pausa && !m.mudo) {
            if (!s.va) { s.va = true; s.hasta = System.currentTimeMillis() + 6000 }
            if (m.mudo) { s.veces++; m.manda("mudo", false) }
            return
        }
        s.veces++
        if (kotlin.math.abs(m.pos - s.pos) >= 4) m.manda("ir", s.pos)
        m.manda("play")
        if (m.mudo) m.manda("mudo", false)
    }

    // ---------- Lo que ven los otros aparatos ----------

    private fun compartible(t: Tab) = !t.privada && t.pendiente == null && t.url?.startsWith("http") == true

    override fun pestanasParaEnlace() = JSONArray().also { l ->
        a.tabs.filter { compartible(it) }.takeLast(Protocolo.MAX_PESTANAS).forEach { t ->
            l.put(JSONObject().put("id", t.id).put("u", t.url).put("t", t.title.take(200)).put("act", t === a.tabs.getOrNull(a.current)))
        }
    }

    private fun conSonido(): Pair<Tab, Medio>? = a.tabs.filter { compartible(it) }.mapNotNull { t -> Medios.de(t.vista)?.let { t to it } }
        .maxWithOrNull(compareBy<Pair<Tab, Medio>> { it.second.suena }.thenBy { !it.second.pausa }.thenBy { it.second.toco })

    override fun medioParaEnlace(): JSONObject? {
        val (t, m) = conSonido() ?: return null
        return JSONObject().put("id", t.id).put("tit", m.titulo.ifEmpty { t.title }).put("sitio", Protocolo.sitio(t.url!!)).put("u", t.url)
            .put("pos", m.ahora()).put("dur", m.dur).put("pausa", m.pausa).put("vol", m.vol).put("mudo", m.mudo)
    }

    override fun paginaActual(): Pair<String, String>? = a.tabs.getOrNull(a.current)?.takeIf { compartible(it) }?.let { it.url!! to it.title }

    override fun orden(que: String, tab: String, v: Any?, u: String) {
        if (que == "abrir") { a.newTab(u, enfocar = false); return }
        val t = a.tabs.firstOrNull { it.id == tab && compartible(it) }
        if (que == "activar") { t?.let { a.switchTab(a.tabs.indexOf(it)) }; return }
        if (que == "cerrar") { t?.let { a.closeTab(a.tabs.indexOf(it)) }; return }
        val m = Medios.de(t?.vista) ?: conSonido()?.second ?: return
        val n = (v as? Number)?.toDouble()?.takeIf { it.isFinite() }
        when (que) {
            "play", "pausa" -> m.manda(que)
            "salta", "ir" -> n?.let { m.manda(que, it.coerceIn(-1e7, 1e7)) }
            "vol" -> n?.let { m.manda("vol", it.coerceIn(0.0, 1.0)) }
            "mudo" -> (v as? Boolean)?.let { m.manda("mudo", it) }
        }
    }

    override fun entregaVideo(tab: String): JSONObject? {
        val t = a.tabs.firstOrNull { it.id == tab && compartible(it) } ?: conSonido()?.first ?: return null
        return entrega(t)
    }

    private fun entrega(t: Tab): JSONObject? {
        val m = Medios.de(t.vista) ?: return null
        val o = JSONObject().put("u", EnlacesLimpios.limpia(t.url ?: return null)).put("t", m.titulo.ifEmpty { t.title }).put("pos", m.ahora())
        m.manda("pausa")
        return o
    }

    /** «Seguir en el PC»: se abre allí en el mismo segundo y aquí se queda en pausa. */
    fun seguirEn(p: Aparato) {
        val t = a.tab
        val o = entrega(t) ?: run { a.toast("No hay ningún video en esta página"); return }
        Enlace.envia(p.d, o.put("k", "seguir"), true) { r ->
            a.aviso(when (r) { "entregado" -> "Sigue en ${p.nombre}"; "guardado" -> "${p.nombre} está apagado: seguirá al encenderlo"; else -> "No se pudo enviar. Revisa la conexión" }, null, null)
            if (r == "sin") Medios.de(t.vista)?.manda("play")
        }
    }
}
