package com.estudiodeiris.naviris

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.estudiodeiris.naviris.Piezas.JUSTO
import com.estudiodeiris.naviris.Piezas.LLENO
import com.estudiodeiris.naviris.Piezas.dp
import com.estudiodeiris.naviris.Piezas.lp
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/**
 * Modo lectura: solo el texto y las fotos del artículo (lo saca Readability, el de Firefox), con
 * letra y color a tu gusto, y leído en voz alta con la voz del móvil. La voz sigue con la
 * pantalla apagada, con los mismos controles que cualquier otra cosa que suene.
 */
class LecturaActivity : AppCompatActivity() {

    class Articulo(val url: String, val titulo: String, val autor: String, val html: String, val idioma: String, val largo: Int, val privada: Boolean)

    private lateinit var art: Articulo
    private lateinit var web: WebView
    private lateinit var raiz: LinearLayout
    private lateinit var mando: LinearLayout
    private lateinit var play: FrameLayout
    private lateinit var velocidad: TextView
    private lateinit var botones: List<FrameLayout>
    private lateinit var barraTitulo: TextView
    private val prefs by lazy { getSharedPreferences("cobalt", Context.MODE_PRIVATE) }

    // Voz
    private var voz: TextToSpeech? = null
    private var vozLista = false
    private var trozos: List<String> = emptyList()
    private var va = 0
    private var leyendo = false
    private var ritmo = 1f
    private var tanda = 0

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        art = articulo ?: run { finish(); return }
        if (art.privada && !Servidores.verPrivadas) window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        ritmo = prefs.getFloat("lecturaRitmo", 1f)
        raiz = Piezas.columna(this).apply { fitsSystemWindows = true }
        barraTitulo = Piezas.texto(this, Protocolo.sitio(art.url), 14f, lineas = 1)
        val volver = Piezas.redondo(this, R.drawable.ic_atras, "Volver a la web") { finish() }
        val letra = Piezas.redondo(this, R.drawable.ic_letra, "Letra y color") { aspecto() }
        val lee = Piezas.redondo(this, R.drawable.ic_voz, "Leer en voz alta") { if (mando.visibility == View.VISIBLE) cierraVoz() else empieza() }
        raiz.addView(Piezas.filaDe(this).apply {
            setPadding(dp(6), dp(4), dp(6), dp(4))
            addView(volver, lp(dp(48), dp(48))); addView(barraTitulo, lp(0, JUSTO, 1f, ini = dp(6))); addView(lee, lp(dp(48), dp(48))); addView(letra, lp(dp(48), dp(48)))
        })
        web = WebView(this).apply {
            if (art.privada) Privadas.prepara(this)
            settings.javaScriptEnabled = true // para señalar el párrafo que se lee; la página no puede ejecutar nada (CSP)
            settings.allowFileAccess = false; settings.blockNetworkLoads = false
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                    val u = r.url.toString()
                    if (Protocolo.esWeb(u)) { startActivity(Intent(this@LecturaActivity, MainActivity::class.java).setAction(MainActivity.ABRIR).putExtra("u", u)); finish() }
                    return true
                }
            }
        }
        raiz.addView(web, lp(LLENO, 0, 1f))
        play = Piezas.redondo(this, R.drawable.ic_pausa, "Pausa", 60, 30) { if (leyendo) pausa() else sigue() }
        val atras = Piezas.redondo(this, R.drawable.ic_atras, "Párrafo anterior") { mueve(-1) }; val adelante = Piezas.redondo(this, R.drawable.ic_adelante, "Párrafo siguiente") { mueve(1) }
        val cerrar = Piezas.redondo(this, R.drawable.ic_cerrar, "Dejar de leer") { cierraVoz() }
        velocidad = Piezas.texto(this, "", 15f, negrita = true).apply { gravity = Gravity.CENTER; setOnClickListener { Piezas.vibra(it); cambiaRitmo() } }
        mando = Piezas.filaDe(this).apply {
            gravity = Gravity.CENTER; setPadding(dp(10), dp(8), dp(10), dp(10)); visibility = View.GONE
            addView(velocidad, lp(0, dp(48), 1f)); addView(atras, lp(dp(52), dp(52))); addView(play, lp(dp(60), dp(60), ini = dp(12), fin = dp(12))); addView(adelante, lp(dp(52), dp(52)))
            addView(FrameLayout(this@LecturaActivity).apply { addView(cerrar, FrameLayout.LayoutParams(dp(48), dp(48), Gravity.CENTER)) }, lp(0, dp(48), 1f))
        }
        raiz.addView(mando)
        botones = listOf(volver, letra, lee, atras, adelante, cerrar)
        setContentView(raiz)
        colorea()
        web.loadDataWithBaseURL(art.url, pagina(), "text/html", "utf-8", null)
        pintaRitmo()
    }

    // ---------- Aspecto ----------

    private enum class Papel(val clave: String, val nombre: String, val fondo: String, val tinta: String, val suave: String, val marca: String) {
        CLARO("claro", "Claro", "#FBFBFC", "#1B1B1F", "#66686F", "#E9E9EE"),
        SEPIA("sepia", "Sepia", "#F3EADB", "#3A2F22", "#7C6C57", "#E4D6BE"),
        OSCURO("oscuro", "Oscuro", "#101013", "#DCDCE1", "#8D8F97", "#2A2A32")
    }
    private fun papel(): Papel {
        val k = prefs.getString("lecturaPapel", null)
        return Papel.values().firstOrNull { it.clave == k } ?: if (resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK == android.content.res.Configuration.UI_MODE_NIGHT_YES) Papel.OSCURO else Papel.CLARO
    }

    private fun estilo(): String { val p = papel(); return "--f:${p.fondo};--t:${p.tinta};--s:${p.suave};--m:${p.marca};--n:${prefs.getInt("lecturaLetra", 19)}px;--l:${if (prefs.getBoolean("lecturaSerifa", true)) "Georgia,'Noto Serif',serif" else "Roboto,sans-serif"}" }

    private fun pagina(): String {
        val min = maxOf(1, art.largo / 1100)
        return """<!doctype html><html lang="${TextUtils.htmlEncode(art.idioma)}" style="${estilo()}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<style>*{box-sizing:border-box}html{background:var(--f);color:var(--t);transition:background .2s,color .2s}body{margin:0 auto;max-width:42rem;padding:20px 22px 90px;font:var(--n)/1.62 var(--l);overflow-wrap:break-word;-webkit-text-size-adjust:100%}
header{margin-bottom:1.6em}h1{font-size:1.62em;line-height:1.18;margin:0 0 .45em;letter-spacing:-.01em;text-wrap:balance}header p{margin:0;color:var(--s);font:500 .74em/1.4 Roboto,sans-serif}
h2,h3,h4{line-height:1.25;margin:1.7em 0 .5em}h2{font-size:1.28em}h3{font-size:1.12em}p,ul,ol,blockquote,figure,pre{margin:0 0 1.05em}img,video,svg{max-width:100%!important;height:auto!important;border-radius:10px;display:block;margin:0 auto}
figure{margin-left:0;margin-right:0}figcaption{font:.74em/1.45 Roboto,sans-serif;color:var(--s);margin-top:.6em}a{color:inherit;text-decoration:underline;text-decoration-color:var(--s);text-underline-offset:.18em}
blockquote{padding:.9em 1.1em;background:var(--m);border-radius:12px}blockquote>:last-child{margin-bottom:0}pre{overflow-x:auto;background:var(--m);padding:1em;border-radius:12px;font-size:.8em}code{font-family:monospace}table{display:block;overflow-x:auto;border-collapse:collapse;font-size:.85em}td,th{border:1px solid var(--m);padding:.4em .6em}
.lee{background:var(--m);border-radius:6px;box-shadow:0 0 0 6px var(--m)}</style></head><body><header><h1>${TextUtils.htmlEncode(art.titulo)}</h1><p>${TextUtils.htmlEncode((if (art.autor.isNotEmpty()) art.autor + " · " else "") + "$min min de lectura")}</p></header><article>${art.html}</article></body></html>"""
    }

    private fun colorea() {
        val p = papel(); val f = Color.parseColor(p.fondo); val t = Color.parseColor(p.tinta); val s = Color.parseColor(p.suave)
        raiz.setBackgroundColor(f); web.setBackgroundColor(f); window.statusBarColor = f; window.navigationBarColor = f
        androidx.core.view.WindowCompat.getInsetsController(window, raiz).apply { isAppearanceLightStatusBars = p != Papel.OSCURO; isAppearanceLightNavigationBars = p != Papel.OSCURO }
        botones.forEach { Piezas.iconoDe(it).imageTintList = android.content.res.ColorStateList.valueOf(t) }
        barraTitulo.setTextColor(s); velocidad.setTextColor(t)
        play.background = Piezas.fondo(this, t, 30); Piezas.iconoDe(play).imageTintList = android.content.res.ColorStateList.valueOf(f)
    }
    private fun aplica() { colorea(); web.evaluateJavascript("document.documentElement.setAttribute('style',${JSONObject.quote(estilo())})", null) }

    private fun aspecto() {
        val (d, c) = Hojas.nueva(this, "Letra y color")
        val tam = Piezas.barra(this, 14, "Tamaño de la letra")
        tam.progress = (prefs.getInt("lecturaLetra", 19) - 14).coerceIn(0, 14)
        tam.setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: android.widget.SeekBar, p: Int, u: Boolean) { if (u) { prefs.edit().putInt("lecturaLetra", 14 + p).apply(); aplica() } }
            override fun onStartTrackingTouch(s: android.widget.SeekBar) {}
            override fun onStopTrackingTouch(s: android.widget.SeekBar) { Piezas.vibra(s) }
        })
        c.addView(Piezas.filaDe(this).apply { addView(Piezas.texto(this@LecturaActivity, "A", 15f, negrita = true)); addView(tam, lp(0, JUSTO, 1f, ini = dp(8), fin = dp(8))); addView(Piezas.texto(this@LecturaActivity, "A", 27f, negrita = true)) }, lp(ini = dp(24), fin = dp(24), abajo = dp(14)))
        val papeles = Piezas.filaDe(this); val letras = Piezas.filaDe(this)
        fun pinta() {
            papeles.removeAllViews(); letras.removeAllViews()
            for (p in Papel.values()) papeles.addView(opcion(p.nombre, papel() == p, Color.parseColor(p.fondo), Color.parseColor(p.tinta)) { prefs.edit().putString("lecturaPapel", p.clave).apply(); aplica(); pinta() }, lp(0, dp(60), 1f, ini = dp(4), fin = dp(4)))
            val serifa = prefs.getBoolean("lecturaSerifa", true)
            for ((n, v) in listOf("Con remates" to true, "Lisa" to false)) letras.addView(opcion(n, serifa == v, getColor(R.color.bg3), getColor(R.color.text), if (v) android.graphics.Typeface.SERIF else android.graphics.Typeface.SANS_SERIF) { prefs.edit().putBoolean("lecturaSerifa", v).apply(); aplica(); pinta() }, lp(0, dp(56), 1f, ini = dp(4), fin = dp(4)))
        }
        pinta()
        c.addView(papeles, lp(ini = dp(14), fin = dp(14), abajo = dp(10))); c.addView(letras, lp(ini = dp(14), fin = dp(14)))
        d.window?.setDimAmount(.15f) // para ver el cambio mientras se elige
        d.show()
    }
    private fun opcion(t: String, puesta: Boolean, f: Int, tinta: Int, cara: android.graphics.Typeface? = null, y: () -> Unit) = TextView(this).apply {
        text = if (puesta) "✓  $t" else t; textSize = 15f; gravity = Gravity.CENTER; setTextColor(tinta); typeface = cara ?: Piezas.MEDIA; isSelected = puesta
        background = Piezas.fondo(this@LecturaActivity, f, 16).apply { setStroke(dp(if (puesta) 2.5f else 1f), getColor(if (puesta) R.color.accent else R.color.line3)) }
        setOnClickListener { Piezas.vibra(it); y() }; Piezas.hunde(this)
    }

    // ---------- Voz ----------

    private val fuente = object : SonidoService.Fuente {
        override val titulo get() = if (art.privada) "Lectura" else art.titulo
        override val sitio get() = "Leyendo" + if (art.privada) "" else " · " + Protocolo.sitio(art.url)
        override val arte = ""; override val pos = 0.0; override val dur = 0.0
        override val pausa get() = !leyendo
        override fun sigue() = this@LecturaActivity.sigue()
        override fun para() = pausa()
        override fun salta(s: Double) = mueve(if (s > 0) 1 else -1)
        override fun ir(s: Double) {}
        override fun cierra() = cierraVoz()
    }

    private val foco by lazy {
        if (Build.VERSION.SDK_INT >= 26) AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setOnAudioFocusChangeListener { if (it < 0) runOnUiThread { if (leyendo) pausa() } }.build() else null
    }
    private fun pideFoco(si: Boolean) { if (Build.VERSION.SDK_INT < 26) return; val m = getSystemService(Context.AUDIO_SERVICE) as AudioManager; if (si) m.requestAudioFocus(foco!!) else m.abandonAudioFocusRequest(foco!!) }

    private fun empieza() {
        mando.alpha = 0f; mando.visibility = View.VISIBLE; mando.animate().alpha(1f).setDuration(180).start()
        if (vozLista) { sigue(); return }
        voz = TextToSpeech(this) { r ->
            if (isDestroyed) return@TextToSpeech
            val v = voz
            if (r != TextToSpeech.SUCCESS || v == null) { mando.visibility = View.GONE; Avisos.breve("Tu móvil no tiene ninguna voz instalada"); return@TextToSpeech }
            val l = Locale.forLanguageTag(art.idioma.ifEmpty { Locale.getDefault().toLanguageTag() })
            if (v.isLanguageAvailable(l) >= TextToSpeech.LANG_AVAILABLE) v.language = l
            v.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            v.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                private fun mio(id: String?) = id?.startsWith("$tanda-") == true
                override fun onStart(id: String?) { if (mio(id)) runOnUiThread { if (mio(id)) { va = id!!.substringAfter('-').substringBefore('-').toInt(); senala(va) } } }
                override fun onDone(id: String?) { if (mio(id)) runOnUiThread { if (mio(id) && id!!.startsWith("$tanda-${trozos.size - 1}-") && id.endsWith("f")) { va = 0; pausa(); senala(-1) } } }
                @Deprecated("") override fun onError(id: String?) {}
            })
            vozLista = true
            web.evaluateJavascript("(function(){var l=[].slice.call(document.querySelectorAll('h1,article h1,article h2,article h3,article h4,article p,article li,article blockquote,article figcaption')).filter(function(e){return e.innerText.trim().length>1&&!e.querySelector('p,li')});window.__l=l;return l.map(function(e){return e.innerText.replace(/\\s+/g,' ').trim()})})()") { j ->
                trozos = try { val a = JSONArray(j); (0 until a.length()).map { a.getString(it) } } catch (e: Exception) { emptyList() }
                if (trozos.isEmpty()) { cierraVoz(); Avisos.breve("No hay texto que leer") } else sigue()
            }
        }
    }

    private fun sigue() {
        val v = voz ?: return empieza(); if (!vozLista || trozos.isEmpty()) return
        tanda++; v.stop(); v.setSpeechRate(ritmo); pideFoco(true)
        leyendo = true
        // Todo en cola: con la pantalla apagada no depende de nadie para pasar al siguiente
        val max = TextToSpeech.getMaxSpeechInputLength() - 100
        for (i in va until trozos.size) { val l = trozos[i].chunked(max); l.forEachIndexed { k, x -> v.speak(x, TextToSpeech.QUEUE_ADD, null, "$tanda-$i-" + if (k == l.size - 1) "f" else "$k") } }
        pintaMando()
    }
    private fun pausa() { tanda++; voz?.stop(); leyendo = false; pideFoco(false); pintaMando() }
    private fun mueve(n: Int) { if (trozos.isEmpty()) return; va = (va + n).coerceIn(0, trozos.size - 1); if (leyendo) sigue() else senala(va) }
    private fun cierraVoz() { if (vozLista) pausa(); mando.visibility = View.GONE; senala(-1); if (SonidoService.fuente === fuente) SonidoService.pon(this, null) }
    private fun senala(i: Int) = web.evaluateJavascript("(function(i){var a=document.querySelector('.lee');if(a)a.classList.remove('lee');var e=(window.__l||[])[i];if(e){e.classList.add('lee');var r=e.getBoundingClientRect();if(r.top<60||r.bottom>innerHeight-40)scrollTo({top:scrollY+r.top-innerHeight*.28,behavior:'smooth'})}})($i)", null)
    private fun cambiaRitmo() { val l = listOf(1f, 1.25f, 1.5f, 1.75f, 2f, .8f); ritmo = l[(l.indexOf(ritmo) + 1) % l.size]; prefs.edit().putFloat("lecturaRitmo", ritmo).apply(); pintaRitmo(); if (leyendo) sigue() }
    private fun pintaRitmo() { velocidad.text = ritmo.toString().removeSuffix(".0").replace('.', ',') + "×"; velocidad.contentDescription = "Velocidad ${velocidad.text}" }
    private fun pintaMando() {
        Piezas.iconoDe(play).setImageResource(if (leyendo) R.drawable.ic_pausa else R.drawable.ic_reproducir); play.contentDescription = if (leyendo) "Pausa" else "Seguir"
        if (leyendo || SonidoService.fuente === fuente) SonidoService.pon(this, fuente)
    }

    override fun onDestroy() {
        if (this::art.isInitialized) { if (SonidoService.fuente === fuente) SonidoService.pon(this, null); if (vozLista && leyendo) pideFoco(false) }
        voz?.shutdown(); if (this::web.isInitialized) { raiz.removeView(web); web.destroy() }
        super.onDestroy()
    }

    companion object {
        private var articulo: Articulo? = null

        /** Saca el artículo de la página y lo abre. Si no hay artículo, lo dice. */
        internal fun abre(a: MainActivity) {
            val t = a.tab; val u = t.url
            if (u == null || !u.startsWith("http")) { a.toast("Abre una página primero"); return }
            val w = t.web
            Thread {
                val js = a.assets.open("lectura/Readability.js").bufferedReader().use { it.readText() }
                a.runOnUiThread {
                    if (a.isDestroyed || t.vista !== w) return@runOnUiThread
                    // La copia no toca la página; lo que corre es de Naviris, la web solo pone el texto
                    w.evaluateJavascript("(function(){try{$js\nvar r=new Readability(document.cloneNode(true),{maxElemsToParse:60000}).parse();return r&&r.textContent.trim().length>280?{t:r.title||document.title,a:r.byline||'',h:r.content,i:r.lang||document.documentElement.lang||'',n:r.length}:null}catch(e){return null}})()") { r ->
                        val o = try { JSONObject(r) } catch (e: Exception) { null }
                        if (o == null) { a.aviso("En esta página no hay un artículo que leer", null, null); return@evaluateJavascript }
                        articulo = Articulo(u, Protocolo.corto(o.opt("t"), 300), Protocolo.corto(o.opt("a"), 120), o.optString("h"), Protocolo.corto(o.opt("i"), 20).replace('_', '-'), o.optInt("n"), t.privada)
                        a.startActivity(Intent(a, LecturaActivity::class.java))
                    }
                }
            }.start()
        }
    }
}
