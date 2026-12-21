package com.estudiodeiris.naviris

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.IntentCompat
import com.estudiodeiris.naviris.Piezas.JUSTO
import com.estudiodeiris.naviris.Piezas.color
import com.estudiodeiris.naviris.Piezas.dp
import com.estudiodeiris.naviris.Piezas.lp
import com.google.android.material.bottomsheet.BottomSheetDialog
import org.json.JSONObject

/**
 * «Enviar a mi ordenador» en el botón Compartir de cualquier app: enlaces, texto y archivos.
 * No se envía nada sin tocar el ordenador: otra app podría abrir esta pantalla por su cuenta.
 */
class EnviarActivity : AppCompatActivity(), Enlace.Oyente {
    private lateinit var hoja: BottomSheetDialog
    private lateinit var lista: LinearLayout
    private var texto: String? = null; private var url: String? = null; private var asunto = ""
    private var archivos: List<Uri> = emptyList()
    private var enviando: String? = null
    private var firma = ""

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        leer()
        val (d, c) = Hojas.nueva(this, "Enviar a mi ordenador")
        hoja = d
        c.addView(muestra(), lp(ini = dp(18), fin = dp(18), abajo = dp(14)))
        lista = Piezas.columna(this); c.addView(lista, lp(ini = dp(18), fin = dp(18)))
        d.setOnDismissListener { finish(); overridePendingTransition(0, 0) }
        d.show()
    }
    override fun onStart() { super.onStart(); Enlace.oir(this); Enlace.cargar { Enlace.reintenta(); enlaceCambia() } }
    override fun onStop() { Enlace.dejarDeOir(this); super.onStop() }
    override fun onDestroy() { hoja.setOnDismissListener(null); if (hoja.isShowing) hoja.dismiss(); super.onDestroy() }

    private fun leer() {
        asunto = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.take(200) ?: ""
        val l = when (intent.action) {
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java) ?: emptyList()
            else -> emptyList()
        }
        // Solo lo que la otra app presta (content://) y nunca lo de dentro de Naviris: con una ruta
        // directa, otra app podría hacer que Naviris mandara sus propios archivos
        archivos = l.filter { it.scheme == "content" && it.authority?.startsWith(packageName) != true }.take(10)
        if (archivos.isEmpty()) {
            val t = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.trim()?.take(Protocolo.MAX_TEXTO)
            // «Mira esto https://…»: si dentro hay un solo enlace y poco más, se manda el enlace
            val u = t?.let { Regex("https?://\\S+").findAll(it).toList() }?.singleOrNull()?.value?.trimEnd('.', ',', ')')
            if (u != null && Protocolo.esWeb(u) && t.length - u.length < 160) url = EnlacesLimpios.limpia(u) else texto = t?.ifBlank { null }
        }
    }

    private fun muestra(): View {
        val c = Piezas.columna(this).apply { background = Piezas.fondo(this@EnviarActivity, color(R.color.bg3), 18); setPadding(dp(16), dp(14), dp(16), dp(14)) }
        val u = url; val t = texto
        when {
            archivos.isNotEmpty() -> {
                val e = Archivos.mira(archivos[0])
                c.addView(Piezas.texto(this, if (archivos.size == 1) e.nombre else "${archivos.size} archivos", 16f, negrita = true, lineas = 2))
                c.addView(Piezas.texto(this, if (archivos.size == 1) (if (e.tam > 0) Protocolo.tamano(e.tam) else "Archivo") else e.nombre + " y más", 13f, R.color.muted, lineas = 1), lp(arriba = dp(3)))
            }
            u != null -> { c.addView(Piezas.texto(this, asunto.ifEmpty { Protocolo.sitio(u) }, 16f, negrita = true, lineas = 2)); c.addView(Piezas.texto(this, u, 13f, R.color.muted, lineas = 1), lp(arriba = dp(3))) }
            t != null -> c.addView(Piezas.texto(this, t, 15f, lineas = 4))
            else -> c.addView(Piezas.texto(this, "No hay nada que se pueda enviar", 15f))
        }
        return c
    }

    override fun enlaceCambia() {
        val hay = archivos.isNotEmpty() || url != null || texto != null
        val pcs = Enlace.ordenadores()
        val tr = Archivos.todos().filter { !it.entra }
        val f = "${Enlace.vinculado}|${Enlace.estado}|$enviando|" + pcs.joinToString { it.d + it.nombre + it.online } + tr.joinToString { it.aid + it.tanto }
        if (f == firma) return
        firma = f; lista.removeAllViews()
        if (!Enlace.vinculado) {
            lista.addView(Piezas.texto(this, "Todavía no has unido tu ordenador con este móvil.", 15f, R.color.muted), lp(abajo = dp(14)))
            lista.addView(Piezas.boton(this, "Unir mi ordenador", R.drawable.ic_qr) { startActivity(Intent(this, VincularActivity::class.java)); hoja.dismiss() })
            return
        }
        if (enviando != null) { lista.addView(progreso(tr)); return }
        if (pcs.isEmpty()) { lista.addView(Piezas.texto(this, if (Enlace.estado == Enlace.Estado.CONECTADO) "No hay ningún ordenador en tu cuenta" else if (Enlace.estado == Enlace.Estado.CONECTANDO) "Conectando…" else "Sin conexión", 15f, R.color.muted), lp(abajo = dp(8))); return }
        for (a in pcs) {
            val sirve = hay && Enlace.estado == Enlace.Estado.CONECTADO && (a.online || archivos.isEmpty())
            lista.addView(Piezas.filaDe(this).apply {
                minimumHeight = dp(68); setPadding(dp(18), dp(10), dp(18), dp(10)); alpha = if (sirve) 1f else .5f; isEnabled = sirve
                val tinta = if (a.online) R.color.bg else R.color.text
                background = Piezas.tocable(this@EnviarActivity, Piezas.fondo(this@EnviarActivity, color(if (a.online) R.color.accent else R.color.bg3), 20), 20, a.online)
                addView(Piezas.icono(this@EnviarActivity, R.drawable.ic_ordenador, tinta), lp(dp(26), dp(26), fin = dp(16)))
                addView(Piezas.columna(this@EnviarActivity).apply {
                    addView(Piezas.texto(this@EnviarActivity, a.nombre, 16.5f, tinta, true, 1))
                    if (!a.online || Enlace.estado != Enlace.Estado.CONECTADO) addView(Piezas.texto(this@EnviarActivity, when { Enlace.estado != Enlace.Estado.CONECTADO -> "Conectando…"; archivos.isEmpty() -> "Apagado: le llegará al encenderlo"; else -> "Apagado: los archivos necesitan que esté encendido" }, 12.5f, if (a.online) R.color.bg else R.color.muted), lp(arriba = dp(2)))
                }, lp(0, JUSTO, 1f))
                addView(Piezas.icono(this@EnviarActivity, R.drawable.ic_enviar, tinta), lp(dp(22), dp(22)))
                contentDescription = "Enviar a ${a.nombre}"; Piezas.hunde(this, .98f); filterTouchesWhenObscured = true
                if (sirve) setOnClickListener { Piezas.vibra(it); envia(a) }
            }, lp(abajo = dp(8)))
        }
    }

    private fun progreso(tr: List<Traslado>): View = Piezas.columna(this).apply {
        val t = tr.firstOrNull()
        addView(Piezas.texto(this@EnviarActivity, enviando ?: "", 17f, negrita = true).apply { gravity = Gravity.CENTER; accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }, lp(arriba = dp(8)))
        if (t != null) {
            addView(android.widget.ProgressBar(this@EnviarActivity, null, android.R.attr.progressBarStyleHorizontal).apply { max = 100; progress = t.tanto; progressTintList = android.content.res.ColorStateList.valueOf(color(R.color.accent)) }, lp(arriba = dp(16), al = dp(6)))
            addView(Piezas.texto(this@EnviarActivity, "${Protocolo.tamano(t.hecho)} de ${Protocolo.tamano(t.tam)}. Puedes cerrar esto: sigue solo.", 13f, R.color.muted).apply { gravity = Gravity.CENTER }, lp(arriba = dp(8)))
            addView(Piezas.boton(this@EnviarActivity, "Cancelar", null, false) { tr.forEach { Archivos.cancela(it.aid) } }, lp(arriba = dp(14)))
        } else addView(View(this@EnviarActivity), lp(al = dp(20)))
    }

    private fun acaba(t: String, bien: Boolean) {
        enviando = t; enlaceCambia()
        if (isDestroyed || isFinishing) { if (!bien) Avisos.breve(t); return }
        lista.postDelayed({ if (!isDestroyed && hoja.isShowing) hoja.dismiss() }, if (bien) 1100 else 2600)
    }

    private fun envia(a: Aparato) {
        enviando = "Enviando a ${a.nombre}…"; enlaceCambia()
        if (archivos.isNotEmpty()) {
            // De uno en uno; el permiso para leerlos dura lo que esta pantalla, así que se abren ya
            var quedan = archivos.size; var mal: String? = null
            archivos.map { Archivos.mira(it) }.forEach { e -> Archivos.envia(e, a) { m -> if (m != null) mal = m; if (--quedan == 0) acaba(mal ?: "Está en ${a.nombre}", mal == null) } }
            return
        }
        val o = url?.let { JSONObject().put("k", "enlace").put("u", it).put("t", asunto) } ?: JSONObject().put("k", "texto").put("x", texto ?: return)
        Enlace.envia(a.d, o, true) { r -> acaba(when (r) { "entregado" -> "Está en ${a.nombre}"; "guardado" -> "Le llegará al encenderlo"; else -> "No se pudo enviar. Revisa la conexión" }, r != "sin") }
    }
}
