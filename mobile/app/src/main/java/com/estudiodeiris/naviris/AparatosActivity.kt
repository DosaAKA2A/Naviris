package com.estudiodeiris.naviris

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import com.estudiodeiris.naviris.Piezas.JUSTO
import com.estudiodeiris.naviris.Piezas.LLENO
import com.estudiodeiris.naviris.Piezas.color
import com.estudiodeiris.naviris.Piezas.dp
import com.estudiodeiris.naviris.Piezas.lp
import com.google.android.material.materialswitch.MaterialSwitch
import com.google.android.material.snackbar.Snackbar
import org.json.JSONObject

/** «Mis aparatos»: cada ordenador con lo que suena en él, sus pestañas y lo que se le puede enviar. */
class AparatosActivity : AppCompatActivity(), Enlace.Oyente, Avisos.Pantalla {

    private lateinit var col: LinearLayout
    private lateinit var scroll: ScrollView
    private lateinit var raiz: FrameLayout
    private lateinit var botonQr: View
    /** Cada trozo de pantalla con la firma de lo que enseña: solo se rehace el que cambia. */
    private val trozos = LinkedHashMap<String, Pair<String, View>>()
    private val mandos = HashMap<String, MandoView>()
    private val desplegados = HashSet<String>()

    private var paraArchivo: String? = null
    private val elegir = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { l ->
        val a = Enlace.aparatos[paraArchivo ?: return@registerForActivityResult] ?: return@registerForActivityResult
        l.take(10).forEach { u -> val e = Archivos.mira(u); Archivos.envia(e, a) { m -> aviso(m ?: "${e.nombre} está en ${a.nombre}", null, null) } }
    }
    private val permiso = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        paraArchivo = b?.getString("para")
        raiz = FrameLayout(this).apply { fitsSystemWindows = true; setBackgroundColor(color(R.color.bg)) }
        val todo = Piezas.columna(this)
        botonQr = Piezas.redondo(this, R.drawable.ic_qr, "Conectar otro aparato") { startActivity(Intent(this, VincularActivity::class.java)) }
        todo.addView(Piezas.filaDe(this).apply {
            setPadding(dp(6), dp(6), dp(8), dp(6))
            addView(Piezas.redondo(this@AparatosActivity, R.drawable.ic_atras, "Volver") { finish() }, lp(dp(48), dp(48)))
            addView(Piezas.texto(this@AparatosActivity, "Mis aparatos", 18f, negrita = true), lp(0, JUSTO, 1f, ini = dp(6)))
            addView(botonQr, lp(dp(48), dp(48)))
        })
        col = Piezas.columna(this).apply { setPadding(dp(16), dp(4), dp(16), dp(32)) }
        scroll = ScrollView(this).apply { isFillViewport = true; isVerticalScrollBarEnabled = false; addView(col) }
        todo.addView(scroll, lp(LLENO, 0, 1f))
        raiz.addView(todo); setContentView(raiz)
        window.statusBarColor = color(R.color.bg)
        // Recién vinculado: es el momento de pedir los avisos, no antes
        if (intent.getBooleanExtra("nuevo", false) && b == null && Build.VERSION.SDK_INT >= 33 && !Avisos.permitidas()) permiso.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    override fun onSaveInstanceState(o: Bundle) { super.onSaveInstanceState(o); o.putString("para", paraArchivo) }

    override fun onStart() {
        super.onStart(); Enlace.oir(this)
        Enlace.cargar { Enlace.reintenta(); enlaceCambia() }
        reloj.run()
    }
    override fun onStop() { Enlace.dejarDeOir(this); scroll.removeCallbacks(reloj); super.onStop() }
    override fun onResume() { super.onResume(); Avisos.pantalla = this }
    override fun onPause() { if (Avisos.pantalla === this) Avisos.pantalla = null; super.onPause() }

    // «Visto hace 3 min» envejece solo
    private val reloj: Runnable = object : Runnable { override fun run() { enlaceCambia(); scroll.postDelayed(this, 30_000) } }

    // ---------- Avisos ----------

    override fun aviso(texto: String, boton: String?, alTocar: (() -> Unit)?) {
        Snackbar.make(raiz, texto, if (boton == null) Snackbar.LENGTH_SHORT else Snackbar.LENGTH_LONG).apply { if (boton != null) setAction(boton) { alTocar?.invoke() } }.show()
    }
    override fun abreRecibida(u: String, titulo: String, pos: Double?, de: String): Boolean {
        if (pos == null) return false
        startActivity(Intent(this, MainActivity::class.java).setAction(MainActivity.ABRIR).putExtra("u", u).putExtra("pos", pos)); finish()
        return true
    }

    // ---------- Pintar ----------

    override fun enlaceCambia() {
        if (isFinishing) return
        botonQr.visibility = if (Enlace.vinculado) View.VISIBLE else View.INVISIBLE
        val orden = ArrayList<String>()
        fun trozo(k: String, firma: String, hacer: () -> View) {
            orden.add(k)
            if (trozos[k]?.first == firma) return
            trozos[k] = firma to hacer()
        }
        if (!Enlace.vinculado) { trozo("vacio", "" + Cuenta.sesion) { vacio() } }
        else {
            val l = Enlace.todos()
            if (l.isEmpty()) trozo("solo", Enlace.estado.name) { solo() }
            for (a in l) {
                val sinRed = Enlace.estado != Enlace.Estado.CONECTADO
                trozo("cab-${a.d}", "${a.nombre}|${a.online}|$sinRed|${if (a.online) "" else Piezas.hace(a.visto)}|${Enlace.estado}") { cabecera(a) }
                if (a.medio != null) {
                    orden.add("mando-${a.d}")
                    val m = mandos.getOrPut(a.d) { MandoView(this, ::seguirAqui).apply { layoutParams = lp(abajo = dp(12)) } }
                    trozos["mando-${a.d}"] = "" to m
                    m.pon(a)
                }
                trozo("env-${a.d}", "${a.online}") { envios(a) }
                if (a.pestanas.isNotEmpty())
                    trozo("pes-${a.d}", a.online.toString() + (a.d in desplegados) + a.pestanas.joinToString { it.id + it.titulo + it.url + it.activa }) { pestanas(a) }
            }
            val tr = Archivos.todos()
            if (tr.isNotEmpty()) trozo("arch", tr.joinToString { it.aid + it.tanto }) { traslados(tr) }
            if (Enlace.recibidos.isNotEmpty()) trozo("rec", Enlace.recibidos.joinToString { it.texto.hashCode().toString() + it.cuando }) { recibidos() }
            trozo("pie", Enlace.control.toString()) { pie() }
        }
        // Se recoloca solo lo que ha cambiado de sitio: la lista no salta mientras la miras
        trozos.keys.retainAll(orden.toSet()); mandos.keys.retainAll(orden.filter { it.startsWith("mando-") }.map { it.removePrefix("mando-") }.toSet())
        orden.forEachIndexed { i, k ->
            val v = trozos[k]!!.second
            if (col.getChildAt(i) !== v) { (v.parent as? LinearLayout)?.removeView(v); col.addView(v, i) }
        }
        while (col.childCount > orden.size) col.removeViewAt(col.childCount - 1)
    }

    private fun apartado(t: String, detras: View? = null) = Piezas.filaDe(this).apply {
        addView(Piezas.texto(this@AparatosActivity, t, 13.5f, R.color.muted, true), lp(0, JUSTO, 1f)); if (detras != null) addView(detras)
        minimumHeight = dp(40); setPadding(dp(6), 0, 0, 0)
    }
    private fun caja() = Piezas.columna(this).apply { background = Piezas.fondo(this@AparatosActivity, color(R.color.bg2), 20, color(R.color.line)); setPadding(dp(4), dp(4), dp(4), dp(4)); clipToOutline = true }

    private fun vacio() = Piezas.columna(this).apply {
        layoutParams = lp(LLENO, LLENO)
        gravity = Gravity.CENTER_VERTICAL; setPadding(dp(8), dp(12), dp(8), dp(12))
        addView(DosAparatos(this@AparatosActivity), lp(LLENO, dp(170), abajo = dp(30)))
        addView(Piezas.texto(this@AparatosActivity, "Tu móvil y tu ordenador, juntos", 27f, negrita = true).apply { setLineSpacing(0f, 1.05f); letterSpacing = -.01f })
        addView(Piezas.texto(this@AparatosActivity, "Maneja desde aquí el video del ordenador, sigue viéndolo en el móvil donde lo dejaste y pasa páginas y archivos de uno a otro.", 15.5f, R.color.muted).apply { setLineSpacing(0f, 1.25f) }, lp(arriba = dp(12)))
        addView(Piezas.columna(this@AparatosActivity).apply {
            background = Piezas.fondo(this@AparatosActivity, color(R.color.bg2), 18, color(R.color.line)); setPadding(dp(16), dp(14), dp(16), dp(14))
            addView(Piezas.texto(this@AparatosActivity, "En Naviris del ordenador", 13f, R.color.muted))
            addView(Piezas.texto(this@AparatosActivity, "Abre Mis aparatos y pulsa «Mostrar el código»", 15f, negrita = true), lp(arriba = dp(3)))
        }, lp(arriba = dp(24)))
        addView(Piezas.boton(this@AparatosActivity, "Escanear el código", R.drawable.ic_qr) { startActivity(Intent(this@AparatosActivity, VincularActivity::class.java)) }, lp(arriba = dp(16)))
        addView(Piezas.boton(this@AparatosActivity, "Pegar el código", R.drawable.ic_pegar, false) { startActivity(Intent(this@AparatosActivity, VincularActivity::class.java).putExtra("pegar", true)) }, lp(arriba = dp(10)))
        addView(Piezas.texto(this@AparatosActivity, "Va cifrado de un aparato a otro: ni Naviris puede leerlo. Las pestañas privadas no se comparten.", 12.5f, R.color.muted).apply { gravity = Gravity.CENTER; setLineSpacing(0f, 1.2f) }, lp(arriba = dp(18)))
    }

    private fun solo() = Piezas.columna(this).apply {
        layoutParams = lp(arriba = dp(40), abajo = dp(24)); gravity = Gravity.CENTER_HORIZONTAL
        val t = when { !Cuenta.sesion -> "La sesión de tu cuenta ha caducado"; Enlace.estado == Enlace.Estado.CONECTADO -> "Ningún otro aparato todavía"; Enlace.estado == Enlace.Estado.CONECTANDO -> "Conectando…"; else -> "Sin conexión" }
        addView(Piezas.texto(this@AparatosActivity, t, 19f, negrita = true).apply { gravity = Gravity.CENTER })
        addView(Piezas.texto(this@AparatosActivity, if (!Cuenta.sesion) "Escanea otra vez el código del ordenador para volver a unirlos." else "Cuando abras Naviris en el ordenador con tu cuenta, saldrá aquí.", 14.5f, R.color.muted).apply { gravity = Gravity.CENTER; setLineSpacing(0f, 1.2f) }, lp(arriba = dp(8)))
    }

    private fun cabecera(a: Aparato): View = Piezas.filaDe(this).apply {
        layoutParams = lp(arriba = dp(14), abajo = dp(12)); setPadding(dp(4), 0, 0, 0)
        addView(Piezas.icono(this@AparatosActivity, if (a.esPc) R.drawable.ic_ordenador else R.drawable.ic_movil), lp(dp(30), dp(30), fin = dp(14)))
        addView(Piezas.columna(this@AparatosActivity).apply {
            addView(Piezas.texto(this@AparatosActivity, a.nombre, 21f, negrita = true, lineas = 1))
            val conectado = Enlace.estado == Enlace.Estado.CONECTADO
            addView(Piezas.filaDe(this@AparatosActivity).apply {
                if (a.online && conectado) addView(View(this@AparatosActivity).apply { background = Piezas.fondo(this@AparatosActivity, color(R.color.ok), 4) }, lp(dp(8), dp(8), fin = dp(7)))
                addView(Piezas.texto(this@AparatosActivity, when { Enlace.estado == Enlace.Estado.CONECTANDO -> "Conectando…"; !conectado -> "Sin conexión"; a.online -> "Conectado"; else -> "Visto ${Piezas.hace(a.visto)}" }, 13f, R.color.muted))
            }, lp(arriba = dp(2)))
        }, lp(0, JUSTO, 1f))
        addView(Piezas.redondo(this@AparatosActivity, R.drawable.ic_puntos, "Opciones de ${a.nombre}", tinta = R.color.muted) {
            Hojas.lista(this@AparatosActivity, a.nombre, listOf(Fila(R.drawable.ic_papelera, "Quitar este aparato", "Saldrá de tu cuenta y dejará de ver lo de aquí", peligro = true) { quitar(a) }))
        }, lp(dp(48), dp(48)))
    }

    private fun quitar(a: Aparato) {
        AlertDialog.Builder(this).setTitle("¿Quitar ${a.nombre}?").setMessage("Dejará de ver tus pestañas y saldrá de tu cuenta Naviris. Para volver a unirlo habrá que escanear otra vez el código.")
            .setPositiveButton("Quitar") { _, _ -> if (Enlace.quita(a.d)) aviso("${a.nombre} se ha quitado", null, null) else aviso("Sin conexión: no se pudo quitar", null, null) }
            .setNegativeButton("Cancelar", null).show()
    }

    /** Lo que se le puede mandar: tres botones iguales, siempre en el mismo sitio. */
    private fun envios(a: Aparato): View = Piezas.columna(this).apply {
        layoutParams = lp(abajo = dp(12))
        val fila = Piezas.filaDe(this@AparatosActivity)
        fun tecla(ico: Int, t: String, sirve: Boolean, f: () -> Unit) = Piezas.columna(this@AparatosActivity).apply {
            gravity = Gravity.CENTER; minimumHeight = dp(84); isClickable = true; isFocusable = true
            background = Piezas.tocable(this@AparatosActivity, Piezas.fondo(this@AparatosActivity, color(R.color.bg2), 20, color(R.color.line)), 20)
            addView(Piezas.icono(this@AparatosActivity, ico), lp(dp(24), dp(24))); addView(Piezas.texto(this@AparatosActivity, t, 13.5f), lp(JUSTO, JUSTO, arriba = dp(8)))
            alpha = if (sirve) 1f else .45f; contentDescription = "Enviar $t a ${a.nombre}"; Piezas.hunde(this)
            setOnClickListener { Piezas.vibra(it); if (sirve) f() else aviso("${a.nombre} tiene que estar encendido para recibir archivos", null, null) }
        }
        addView(apartado("Enviar a ${a.nombre}"))
        fila.addView(tecla(R.drawable.ic_enlace, "Esta página", true) { enviaPagina(a) }, lp(0, JUSTO, 1f, fin = dp(8)))
        fila.addView(tecla(R.drawable.ic_archivo, "Archivos", a.online) { paraArchivo = a.d; elegir.launch("*/*") }, lp(0, JUSTO, 1f, fin = dp(8)))
        fila.addView(tecla(R.drawable.ic_texto, "Texto", true) { escribe(a) }, lp(0, JUSTO, 1f))
        addView(fila)
    }

    private fun resultado(r: String, a: Aparato, que: String) = aviso(when (r) { "entregado" -> "$que en ${a.nombre}"; "guardado" -> "${a.nombre} está apagado: le llegará al encenderlo"; else -> "No se pudo enviar. Revisa la conexión" }, null, null)

    private fun enviaPagina(a: Aparato) {
        val (u, t) = Enlace.navegador?.paginaActual() ?: run { aviso("Abre antes una página en Naviris", null, null); return }
        Enlace.envia(a.d, JSONObject().put("k", "enlace").put("u", EnlacesLimpios.limpia(u)).put("t", t), true) { resultado(it, a, "Página abierta") }
    }

    private fun escribe(a: Aparato) {
        val (d, c) = Hojas.nueva(this, "Texto para ${a.nombre}")
        val e = EditText(this).apply {
            hint = "Escribe o pega algo"; minLines = 4; maxLines = 10; gravity = Gravity.TOP; textSize = 16f; background = Piezas.fondo(this@AparatosActivity, color(R.color.bg3), 18)
            setPadding(dp(18), dp(16), dp(18), dp(16)); setTextColor(color(R.color.text)); setHintTextColor(color(R.color.dim)); filters = arrayOf(android.text.InputFilter.LengthFilter(Protocolo.MAX_TEXTO))
        }
        c.addView(e, lp(ini = dp(18), fin = dp(18)))
        c.addView(Piezas.boton(this, "Enviar", R.drawable.ic_enviar) {
            val x = e.text.toString(); if (x.isBlank()) return@boton
            Enlace.envia(a.d, JSONObject().put("k", "texto").put("x", x), true) { resultado(it, a, "Texto enviado: está") }; d.dismiss()
        }, lp(arriba = dp(12), ini = dp(18), fin = dp(18)))
        d.window?.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        d.show(); e.requestFocus()
    }

    private fun pestanas(a: Aparato): View = Piezas.columna(this).apply {
        layoutParams = lp(abajo = dp(12))
        addView(apartado(if (a.online) "Abierto en ${a.nombre}" else "Lo último abierto en ${a.nombre}"))
        val caja = caja(); addView(caja)
        // La que está mirando, la primera
        val l = a.pestanas.sortedByDescending { it.activa }
        val pocas = if (a.d in desplegados || l.size <= 6) l else l.take(5)
        for (p in pocas) caja.addView(Piezas.linea(this@AparatosActivity, Piezas.inicial(this@AparatosActivity, p.sitio), p.titulo, p.sitio + if (p.activa && a.online) " · la está viendo" else "", null, { abreAqui(p.url) }) { opciones(a, p) })
        if (pocas.size < l.size) caja.addView(Piezas.texto(this@AparatosActivity, "Ver las ${l.size}", 14.5f, negrita = true).apply {
            gravity = Gravity.CENTER; minimumHeight = dp(50); background = Piezas.tocable(this@AparatosActivity, null, 16); setOnClickListener { desplegados.add(a.d); enlaceCambia() }
        })
    }

    private fun opciones(a: Aparato, p: PestanaRemota) {
        val f = arrayListOf(Fila(R.drawable.ic_movil, "Abrir aquí") { abreAqui(p.url) })
        if (a.online) f.add(Fila(R.drawable.ic_ordenador, "Ver en ${a.nombre}", "La pone delante en el ordenador") { Enlace.orden(a.d, "activar", tab = p.id) { if (it == "sin") aviso("${a.nombre} no contesta", null, null) } })
        f.add(Fila(R.drawable.ic_copiar, "Copiar el enlace") { Avisos.copia(EnlacesLimpios.limpia(p.url)) })
        if (a.online) f.add(Fila(R.drawable.ic_cerrar, "Cerrar en ${a.nombre}", peligro = true) {
            Enlace.orden(a.d, "cerrar", tab = p.id) { if (it == "sin") aviso("${a.nombre} no contesta", null, null) else aviso("Cerrada en ${a.nombre}", "Deshacer") { Enlace.orden(a.d, "abrir", u = p.url) } }
        })
        Hojas.lista(this, p.titulo, f)
    }

    private fun abreAqui(u: String) { startActivity(Intent(this, MainActivity::class.java).setAction(MainActivity.ABRIR).putExtra("u", u)); finish() }

    private fun seguirAqui(a: Aparato) {
        val m = a.medio ?: return
        Enlace.envia(a.d, JSONObject().put("k", "pide-seguir").put("tab", m.id), false) { r -> if (r == "sin") aviso("${a.nombre} no contesta", null, null) }
        aviso("Trayendo el video…", null, null)
    }

    private fun traslados(l: List<Traslado>): View = Piezas.columna(this).apply {
        layoutParams = lp(abajo = dp(12)); addView(apartado("En camino")); val caja = caja(); addView(caja)
        for (t in l) caja.addView(Piezas.columna(this@AparatosActivity).apply {
            setPadding(dp(14), dp(8), dp(6), dp(14))
            addView(Piezas.filaDe(this@AparatosActivity).apply {
                addView(Piezas.columna(this@AparatosActivity).apply {
                    addView(Piezas.texto(this@AparatosActivity, t.nombre, 15f, lineas = 1))
                    addView(Piezas.texto(this@AparatosActivity, "${if (t.entra) "De" else "A"} ${t.conNombre} · ${Protocolo.tamano(t.hecho)} de ${Protocolo.tamano(t.tam)}", 12.5f, R.color.muted), lp(arriba = dp(2)))
                }, lp(0, JUSTO, 1f))
                addView(Piezas.redondo(this@AparatosActivity, R.drawable.ic_cerrar, "Cancelar ${t.nombre}", tinta = R.color.muted, ico2 = 20) { Archivos.cancela(t.aid) }, lp(dp(48), dp(48)))
            })
            addView(ProgressBar(this@AparatosActivity, null, android.R.attr.progressBarStyleHorizontal).apply {
                max = 100; progress = t.tanto; progressTintList = android.content.res.ColorStateList.valueOf(color(R.color.accent)); progressBackgroundTintList = android.content.res.ColorStateList.valueOf(color(R.color.line3))
            }, lp(LLENO, dp(6), fin = dp(8)))
        })
    }

    private fun recibidos(): View = Piezas.columna(this).apply {
        layoutParams = lp(abajo = dp(12))
        addView(apartado("Recibido", Piezas.texto(this@AparatosActivity, "Vaciar", 13.5f, negrita = true).apply { gravity = Gravity.CENTER; minHeight = dp(40); setPadding(dp(14), 0, dp(14), 0); background = Piezas.tocable(this@AparatosActivity, null, 14); setOnClickListener { Enlace.vaciaRecibidos() } }))
        val caja = caja(); addView(caja)
        for (r in Enlace.recibidos.take(12)) {
            val ico = when (r.clase) { "enlace" -> R.drawable.ic_enlace; "texto" -> R.drawable.ic_texto; else -> R.drawable.ic_archivo }
            val delante = FrameLayout(this@AparatosActivity).apply { background = Piezas.fondo(this@AparatosActivity, color(R.color.bg3), 11); addView(Piezas.icono(this@AparatosActivity, ico, R.color.muted), FrameLayout.LayoutParams(dp(20), dp(20), Gravity.CENTER)) }
            val titulo = when (r.clase) { "enlace", "archivo" -> r.detalle.ifEmpty { r.texto }; else -> r.texto.lineSequence().first().take(120) }
            caja.addView(Piezas.linea(this@AparatosActivity, delante, titulo, "${r.de} · ${Piezas.hace(r.cuando)}", null, {
                when (r.clase) { "enlace" -> abreAqui(r.texto); "texto" -> verTexto(r); else -> Avisos.abreArchivo(this@AparatosActivity, Uri.parse(r.texto), r.detalle) }
            }))
        }
    }

    private fun verTexto(r: Recibido) {
        val (d, c) = Hojas.nueva(this, "Texto de ${r.de}")
        c.addView(Piezas.texto(this, r.texto, 16f).apply { setTextIsSelectable(true); setLineSpacing(0f, 1.25f) }, lp(ini = dp(22), fin = dp(22), abajo = dp(16)))
        c.addView(Piezas.boton(this, "Copiar", R.drawable.ic_copiar) { Avisos.copia(r.texto); d.dismiss() }, lp(ini = dp(18), fin = dp(18)))
        d.show()
    }

    private fun pie(): View = Piezas.columna(this).apply {
        layoutParams = lp(arriba = dp(4))
        val caja = caja(); addView(caja)
        val sw = MaterialSwitch(this@AparatosActivity).apply {
            isChecked = Enlace.control; isClickable = false; isFocusable = false
            val est = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
            trackTintList = android.content.res.ColorStateList(est, intArrayOf(color(R.color.accent), color(R.color.bg3))); thumbTintList = android.content.res.ColorStateList(est, intArrayOf(color(R.color.bg), color(R.color.muted)))
        }
        caja.addView(Piezas.linea(this@AparatosActivity, null, "Controlar este móvil", "Desde tus otros aparatos: video y pestañas", sw, { sw.isChecked = !sw.isChecked; Enlace.control = sw.isChecked }).apply { setPadding(paddingLeft, paddingTop, dp(12), paddingBottom) })
        addView(Piezas.texto(this@AparatosActivity, "Va cifrado de un aparato a otro: ni Naviris puede leerlo. Las pestañas privadas no se comparten.", 12.5f, R.color.muted).apply { setLineSpacing(0f, 1.2f) }, lp(arriba = dp(12), ini = dp(6), fin = dp(6)))
    }
}
