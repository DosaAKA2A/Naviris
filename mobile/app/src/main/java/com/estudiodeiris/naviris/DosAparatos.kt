package com.estudiodeiris.naviris

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.view.View
import com.estudiodeiris.naviris.Piezas.color
import com.estudiodeiris.naviris.Piezas.dp

/** El dibujo de «Mis aparatos» vacío: el video pasa del ordenador al móvil sin perder el segundo. */
class DosAparatos(c: Context) : View(c) {
    private val p = Paint(Paint.ANTI_ALIAS_FLAG); private val r = RectF()
    private var t = 0f
    private val anima = android.animation.ValueAnimator.ofFloat(0f, 1f).apply { duration = 5200; repeatCount = -1; interpolator = null; addUpdateListener { t = it.animatedValue as Float; invalidate() } }
    init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }

    override fun onAttachedToWindow() { super.onAttachedToWindow(); if (android.animation.ValueAnimator.areAnimatorsEnabled()) anima.start() }
    override fun onDetachedFromWindow() { anima.cancel(); super.onDetachedFromWindow() }
    override fun onWindowVisibilityChanged(v: Int) { super.onWindowVisibilityChanged(v); if (v == VISIBLE) anima.resume() else anima.pause() }

    private fun caja(k: Canvas, x: Float, y: Float, an: Float, al: Float, ra: Float, col: Int, borde: Boolean = false) {
        r.set(x, y, x + an, y + al); p.color = col; p.style = if (borde) Paint.Style.STROKE else Paint.Style.FILL; p.strokeWidth = context.dp(1.5f).toFloat(); k.drawRoundRect(r, ra, ra, p)
    }
    private fun suave(x: Float) = x.coerceIn(0f, 1f).let { it * it * (3 - 2 * it) }

    override fun onDraw(k: Canvas) {
        val u = height / 170f; val c = context
        val tinta = c.color(R.color.text); val gris = c.color(R.color.line3); val hoja = c.color(R.color.bg2)
        // 0 = suena en el ordenador, 1 = en el móvil
        val paso = suave((t - .36f) / .14f) - suave((t - .88f) / .1f)
        val x0 = 2f; val aPc = 210 * u; val lPc = 132 * u
        caja(k, x0, 6 * u, aPc, lPc, 14 * u, hoja); caja(k, x0, 6 * u, aPc, lPc, 14 * u, gris, true)
        caja(k, x0 + aPc / 2 - 34 * u, 6 * u + lPc + 9 * u, 68 * u, 5 * u, 2.5f * u, gris)
        pantalla(k, x0 + 12 * u, 18 * u, aPc - 24 * u, lPc - 24 * u, 8 * u, 1 - paso, u)
        val aM = 74 * u; val lM = 146 * u; val xM = x0 + aPc - 26 * u; val yM = 20 * u
        caja(k, xM, yM, aM, lM, 16 * u, c.color(R.color.bg)); caja(k, xM, yM, aM, lM, 16 * u, tinta, true)
        pantalla(k, xM + 8 * u, yM + 12 * u, aM - 16 * u, lM - 24 * u, 9 * u, paso, u)
    }

    /** Un video con su botón y su barra: [viva] dice si es la que suena. */
    private fun pantalla(k: Canvas, x: Float, y: Float, an: Float, al: Float, ra: Float, viva: Float, u: Float) {
        val c = context; val alfa = (40 + 215 * viva).toInt()
        caja(k, x, y, an, al, ra, c.color(R.color.bg3))
        p.style = Paint.Style.FILL; p.color = c.color(R.color.accent); p.alpha = alfa
        val cx = x + an / 2; val cy = y + al / 2 - 4 * u; val s = 9 * u
        if (viva > .5f) { k.drawRoundRect(cx - s * .8f, cy - s, cx - s * .2f, cy + s, u, u, p); k.drawRoundRect(cx + s * .2f, cy - s, cx + s * .8f, cy + s, u, u, p) }
        else k.drawPath(android.graphics.Path().apply { moveTo(cx - s * .7f, cy - s); lineTo(cx + s, cy); lineTo(cx - s * .7f, cy + s); close() }, p)
        // La barra va igual en los dos: es el mismo segundo
        val bx = x + 9 * u; val ba = an - 18 * u; val by = y + al - 13 * u; val va = .18f + .6f * t
        p.color = c.color(R.color.line3); k.drawRoundRect(bx, by, bx + ba, by + 4 * u, 2 * u, 2 * u, p)
        p.color = c.color(R.color.accent); p.alpha = alfa; k.drawRoundRect(bx, by, bx + ba * va, by + 4 * u, 2 * u, 2 * u, p)
    }
}
