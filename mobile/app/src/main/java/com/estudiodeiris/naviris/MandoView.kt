package com.estudiodeiris.naviris

import android.content.Context
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.SeekBar
import com.estudiodeiris.naviris.Piezas.color
import com.estudiodeiris.naviris.Piezas.dp
import com.estudiodeiris.naviris.Piezas.lp

/**
 * El mando a distancia de lo que suena en el ordenador. Lo que tocas se ve al momento aquí, sin
 * esperar a que el ordenador conteste; si no llega, vuelve a lo que diga él.
 */
class MandoView(c: Context, private val seguirAqui: (Aparato) -> Unit) : LinearLayout(c) {
    private var a: Aparato? = null
    private val sitio = Piezas.texto(c, "", 13f, R.color.muted, lineas = 1)
    private val titulo = Piezas.texto(c, "", 20f, negrita = true, lineas = 2).apply { setLineSpacing(0f, 1.05f) }
    private val barra = Piezas.barra(c, 1000, "Por dónde va el video")
    private val va = Piezas.texto(c, "0:00", 12.5f, R.color.muted); private val total = Piezas.texto(c, "", 12.5f, R.color.muted)
    private val volumen = Piezas.barra(c, 100, "Volumen del ordenador", 4)
    private lateinit var play: FrameLayout
    private lateinit var mudo: FrameLayout
    private var arrastra = false; private var arrastraVol = false
    // Lo que acabas de pedir manda durante un momento sobre lo que cuente el ordenador
    private var pausaMia: Boolean? = null; private var posMia: Double? = null; private var volMio: Double? = null; private var mudoMio: Boolean? = null
    private var mioHasta = 0L; private var posDesde = 0L

    init {
        orientation = VERTICAL
        background = Piezas.fondo(c, c.color(R.color.bg2), 24, c.color(R.color.line))
        setPadding(c.dp(20), c.dp(18), c.dp(20), c.dp(20))
        addView(sitio); addView(titulo, lp(arriba = c.dp(4)))
        addView(barra, lp(arriba = c.dp(10), ini = -c.dp(9), fin = -c.dp(9)))
        addView(Piezas.filaDe(c).apply { addView(va, lp(0, Piezas.JUSTO, 1f)); addView(total) })
        va.fontFeatureSettings = "tnum"; total.fontFeatureSettings = "tnum"
        play = Piezas.redondo(c, R.drawable.ic_pausa, "Pausa", 76, 36, R.color.accent, R.color.bg) { pausaPlay() }
        addView(Piezas.filaDe(c).apply {
            gravity = Gravity.CENTER
            addView(Piezas.redondo(c, R.drawable.ic_atras10, "Atrás 10 segundos", 60, 30) { salta(-10.0) }, lp(c.dp(60), c.dp(60)))
            addView(play, lp(c.dp(76), c.dp(76), ini = c.dp(26), fin = c.dp(26)))
            addView(Piezas.redondo(c, R.drawable.ic_mas10, "Adelante 10 segundos", 60, 30) { salta(10.0) }, lp(c.dp(60), c.dp(60)))
        }, lp(arriba = c.dp(10)))
        mudo = Piezas.redondo(c, R.drawable.ic_volumen, "Silenciar el ordenador", 48, 24, tinta = R.color.muted) {
            val x = a ?: return@redondo; val m = !(mudoMio ?: x.medio?.mudo ?: false)
            mudoMio = m; mio(); pide("mudo", m); pinta()
        }
        addView(Piezas.filaDe(c).apply { addView(mudo, lp(c.dp(48), c.dp(48), ini = -c.dp(12))); addView(volumen, lp(0, Piezas.JUSTO, 1f)) }, lp(arriba = c.dp(10)))
        addView(Piezas.boton(c, "Seguir aquí", R.drawable.ic_seguir) { a?.let(seguirAqui) }, lp(arriba = c.dp(12)))
        barra.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(b: SeekBar, p: Int, u: Boolean) { if (u) { va.text = Protocolo.tiempo(p / 1000.0 * (a?.medio?.dur ?: 0.0)); if (!arrastra) irA(p) } }
            override fun onStartTrackingTouch(b: SeekBar) { arrastra = true; Piezas.vibra(b) }
            override fun onStopTrackingTouch(b: SeekBar) { arrastra = false; irA(b.progress); Piezas.vibra(b) }
        })
        volumen.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            private var ultimo = 0L
            override fun onProgressChanged(b: SeekBar, p: Int, u: Boolean) {
                if (!u) return
                volMio = p / 100.0; if (p > 0) mudoMio = false; mio()
                // Mientras se arrastra se oye subir y bajar, sin mandar cien mensajes
                val t = System.currentTimeMillis(); if (t - ultimo > 150 || !arrastraVol) { ultimo = t; pide("vol", p / 100.0) }
            }
            override fun onStartTrackingTouch(b: SeekBar) { arrastraVol = true }
            override fun onStopTrackingTouch(b: SeekBar) { arrastraVol = false; pide("vol", b.progress / 100.0); Piezas.vibra(b) }
        })
    }

    private fun mio() { mioHasta = System.currentTimeMillis() + 2500 }
    private fun pide(que: String, v: Any? = null) { val x = a ?: return; Enlace.orden(x.d, que, v, x.medio?.id) { r -> if (r == "sin") { mioHasta = 0; pinta(); Avisos.breve("${x.nombre} no contesta") } } }

    private fun ahora(): Double {
        val m = a?.medio ?: return 0.0
        val p = posMia ?: return a!!.posicion()
        return m.dur.let { d -> val q = p + if (pausaMia ?: m.pausa) 0.0 else (System.currentTimeMillis() - posDesde) / 1000.0; if (d > 0) q.coerceIn(0.0, d) else q.coerceAtLeast(0.0) }
    }
    private fun fija(p: Double) { posMia = p; posDesde = System.currentTimeMillis(); mio() }

    private fun pausaPlay() { val m = a?.medio ?: return; val p = ahora(); val pausa = pausaMia ?: m.pausa; pausaMia = !pausa; fija(p); pide(if (pausa) "play" else "pausa"); pinta() }
    private fun salta(s: Double) { a?.medio ?: return; fija((ahora() + s).coerceAtLeast(0.0)); pide("salta", s); pinta() }
    private fun irA(p: Int) { val m = a?.medio ?: return; if (m.dur <= 0) return; val s = p / 1000.0 * m.dur; fija(s); pide("ir", s); pinta() }

    fun pon(x: Aparato) {
        a = x
        visibility = if (x.medio == null) View.GONE else View.VISIBLE
        pinta()
    }

    private fun pinta() {
        val x = a ?: return; val m = x.medio ?: return
        if (System.currentTimeMillis() > mioHasta) { pausaMia = null; posMia = null; volMio = null; mudoMio = null }
        val s = if (m.sitio.isNotEmpty()) m.sitio else "Suena en ${x.nombre}"
        if (sitio.text != s) sitio.text = s
        val t = m.titulo.ifEmpty { "Algo suena en ${x.nombre}" }
        if (titulo.text != t) titulo.text = t
        val pausa = pausaMia ?: m.pausa
        if (play.tag != pausa) { play.tag = pausa; Piezas.iconoDe(play).setImageResource(if (pausa) R.drawable.ic_reproducir else R.drawable.ic_pausa); play.contentDescription = if (pausa) "Seguir" else "Pausa" }
        val sinSon = mudoMio ?: m.mudo
        if (mudo.tag != sinSon) { mudo.tag = sinSon; Piezas.iconoDe(mudo).setImageResource(if (sinSon) R.drawable.ic_mudo else R.drawable.ic_volumen); mudo.contentDescription = if (sinSon) "Activar el sonido" else "Silenciar el ordenador" }
        if (!arrastraVol) volumen.progress = if (sinSon) 0 else ((volMio ?: m.volumen) * 100).toInt()
        // En directo no hay barra: no se sabe dónde acaba
        barra.isEnabled = m.dur > 0; barra.alpha = if (m.dur > 0) 1f else .4f
        total.text = if (m.dur > 0) Protocolo.tiempo(m.dur) else "En directo"
        tic()
    }

    private fun tic() {
        val m = a?.medio ?: return
        if (!arrastra) { val p = ahora(); va.text = if (m.dur > 0) Protocolo.tiempo(p) else ""; barra.progress = if (m.dur > 0) (p / m.dur * 1000).toInt() else 0 }
        removeCallbacks(reloj)
        if (isShown && !(pausaMia ?: m.pausa) || posMia != null) postDelayed(reloj, 500)
    }
    private val reloj = Runnable { if (System.currentTimeMillis() > mioHasta && posMia != null) pinta() else tic() }
    override fun onAttachedToWindow() { super.onAttachedToWindow(); tic() }
    override fun onDetachedFromWindow() { removeCallbacks(reloj); super.onDetachedFromWindow() }
}
