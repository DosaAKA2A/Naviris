package com.estudiodeiris.naviris

import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ScrollView
import com.estudiodeiris.naviris.Piezas.JUSTO
import com.estudiodeiris.naviris.Piezas.LLENO
import com.estudiodeiris.naviris.Piezas.color
import com.estudiodeiris.naviris.Piezas.dp
import com.estudiodeiris.naviris.Piezas.lp

/** El aviso de web peligrosa: mismo texto que en el ordenador. Tapa la pestaña; la web no se ha pedido. */
internal object AvisoPeligro {
    fun crear(a: MainActivity, p: Peligros.Peligro, antes: String?, volver: () -> Unit, entrar: () -> Unit, reportar: () -> Unit): View {
        val c = Piezas.columna(a).apply { setPadding(a.dp(24), a.dp(24), a.dp(24), a.dp(20)); gravity = Gravity.CENTER_VERTICAL }
        c.addView(FrameLayout(a).apply { background = Piezas.fondo(a, a.color(R.color.danger) and 0x00FFFFFF or 0x26000000, 22); addView(Piezas.icono(a, R.drawable.ic_aviso, R.color.danger), FrameLayout.LayoutParams(a.dp(34), a.dp(34), Gravity.CENTER)) }, lp(a.dp(72), a.dp(72), abajo = a.dp(22)))
        c.addView(Piezas.texto(a, p.tipo.titulo, 26f, negrita = true).apply { setLineSpacing(0f, 1.05f); androidx.core.view.ViewCompat.setAccessibilityHeading(this, true) })
        c.addView(Piezas.texto(a, p.tipo.texto(p.host), 15.5f, R.color.muted).apply { setLineSpacing(0f, 1.25f) }, lp(arriba = a.dp(12)))
        val ficha = Piezas.columna(a).apply { background = Piezas.fondo(a, a.color(R.color.bg2), 18, a.color(R.color.line)); setPadding(a.dp(16), a.dp(6), a.dp(16), a.dp(6)) }
        fun dato(n: String, v: String, rojo: Boolean = false) = ficha.addView(Piezas.filaDe(a).apply {
            minimumHeight = a.dp(38); addView(Piezas.texto(a, n, 13.5f, R.color.muted), lp(0, JUSTO, 1f)); addView(Piezas.texto(a, v, 13.5f, if (rojo) R.color.danger else R.color.text, true, 1).apply { gravity = Gravity.END }, lp(0, JUSTO, 1.5f))
        })
        dato("Tipo", p.tipo.nombre, true)
        if (antes != null) dato("Llegaste desde", Protocolo.sitio(antes))
        dato("Detectado por", p.tipo.fuente)
        c.addView(ficha, lp(arriba = a.dp(22)))
        c.addView(Piezas.boton(a, if (antes != null) "Volver a la página anterior" else "Salir de aquí", alTocar = volver), lp(arriba = a.dp(22)))
        // Entrar está, pero no llama la atención: que sea una decisión
        c.addView(Piezas.filaDe(a).apply {
            gravity = Gravity.CENTER
            for ((t, f) in listOf("Entrar igualmente" to entrar, "¿Es un error?" to reportar)) addView(Piezas.texto(a, t, 14f, R.color.muted).apply {
                gravity = Gravity.CENTER; minHeight = a.dp(48); setPadding(a.dp(16), 0, a.dp(16), 0); background = Piezas.tocable(a, null, 14); setOnClickListener { f() }
            })
        }, lp(arriba = a.dp(6)))
        return ScrollView(a).apply { setBackgroundColor(a.color(R.color.bg)); isFillViewport = true; isClickable = true; addView(c); layoutParams = FrameLayout.LayoutParams(LLENO, LLENO); alpha = 0f; animate().alpha(1f).setDuration(160).start() }
    }
}
