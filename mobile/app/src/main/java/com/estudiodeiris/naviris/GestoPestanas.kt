package com.estudiodeiris.naviris

import android.annotation.SuppressLint
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import kotlin.math.abs

/** Deslizar la barra de direcciones cambia de pestaña: la página va con el dedo y se puede soltar a medias. */
internal class GestoPestanas(private val a: MainActivity) {
    private var x0 = 0f; private var y0 = 0f; private var va = false; private var vel: VelocityTracker? = null
    private val hueco = ViewConfiguration.get(a).scaledTouchSlop

    @SuppressLint("ClickableViewAccessibility")
    fun poner(v: View) = v.setOnTouchListener { _, e -> mueve(v, e) }

    private fun mueve(v: View, e: MotionEvent): Boolean {
        // Escribiendo, el dedo mueve el cursor
        if (v.hasFocus() || a.tabs.size < 2 && !va) return false
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> { x0 = e.rawX; y0 = e.rawY; va = false; vel?.recycle(); vel = VelocityTracker.obtain().apply { addMovement(e) } }
            MotionEvent.ACTION_MOVE -> {
                vel?.addMovement(e)
                val dx = e.rawX - x0
                if (!va && abs(dx) > hueco * 1.5f && abs(dx) > abs(e.rawY - y0) * 1.5f) {
                    va = true; x0 = e.rawX
                    // Que el campo no lo tome por un toque
                    MotionEvent.obtain(e).apply { action = MotionEvent.ACTION_CANCEL; v.onTouchEvent(this); recycle() }
                    v.parent.requestDisallowInterceptTouchEvent(true)
                }
                if (va) { val d = e.rawX - x0; a.tab.vista?.translationX = if (hay(d)) d else d / 4; return true }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> if (va) {
                va = false
                val d = e.rawX - x0; vel?.computeCurrentVelocity(1000); val rapido = vel?.xVelocity ?: 0f
                val w = a.container.width
                val pasa = e.actionMasked == MotionEvent.ACTION_UP && hay(d) && (abs(d) > w * .3f || abs(rapido) > 900 && rapido * d > 0)
                val vieja = a.tab.vista
                if (pasa) { vieja?.translationX = 0f; Piezas.vibra(v); a.switchTab(a.current + if (d < 0) 1 else -1, if (d < 0) 1 else -1) }
                else vieja?.animate()?.translationX(0f)?.setDuration(220)?.setInterpolator(Piezas.SALIDA)?.start()
                return true
            }
        }
        return va
    }
    private fun hay(d: Float) = if (d < 0) a.current < a.tabs.size - 1 else a.current > 0
}
