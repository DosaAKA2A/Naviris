package com.estudiodeiris.naviris

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ClipDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.text.TextUtils
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat

/** Las piezas con las que se montan las pantallas nuevas: mismas medidas, mismos gestos. */
object Piezas {
    const val LLENO = ViewGroup.LayoutParams.MATCH_PARENT
    const val JUSTO = ViewGroup.LayoutParams.WRAP_CONTENT

    fun Context.dp(v: Number) = (v.toFloat() * resources.displayMetrics.density + .5f).toInt()
    fun Context.color(id: Int) = ContextCompat.getColor(this, id)

    fun fondo(c: Context, color: Int, radio: Number, borde: Int? = null): GradientDrawable = GradientDrawable().apply {
        setColor(color); cornerRadius = c.dp(radio).toFloat(); if (borde != null) setStroke(c.dp(1), borde)
    }

    /** Con la onda del toque recortada a su forma. */
    fun tocable(c: Context, base: Drawable?, radio: Number, sobreOscuro: Boolean = false): Drawable =
        RippleDrawable(ColorStateList.valueOf((if (sobreOscuro) c.color(R.color.bg) else c.color(R.color.text)) and 0x00FFFFFF or 0x1F000000), base, fondo(c, Color.WHITE, radio))

    fun texto(c: Context, t: CharSequence, tam: Float = 15f, color: Int = R.color.text, negrita: Boolean = false, lineas: Int = 0) = TextView(c).apply {
        text = t; textSize = tam; setTextColor(c.color(color)); if (negrita) typeface = MEDIA
        if (lineas > 0) { maxLines = lineas; ellipsize = TextUtils.TruncateAt.END }
    }
    val MEDIA: Typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)

    fun columna(c: Context) = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL }
    fun filaDe(c: Context) = LinearLayout(c).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
    fun lp(an: Int = LLENO, al: Int = JUSTO, peso: Float = 0f, arriba: Int = 0, abajo: Int = 0, ini: Int = 0, fin: Int = 0) =
        LinearLayout.LayoutParams(an, al, peso).apply { topMargin = arriba; bottomMargin = abajo; marginStart = ini; marginEnd = fin }

    fun icono(c: Context, id: Int, color: Int = R.color.text) = ImageView(c).apply {
        setImageResource(id); imageTintList = ColorStateList.valueOf(c.color(color)); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    /** Se hunde un poco mientras el dedo está encima; se puede soltar a medias. */
    fun hunde(v: View, hasta: Float = .96f) {
        v.setOnTouchListener { x, e ->
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> x.animate().scaleX(hasta).scaleY(hasta).setDuration(90).start()
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> x.animate().scaleX(1f).scaleY(1f).setDuration(200).setInterpolator(SALIDA).start()
            }
            false
        }
    }
    val SALIDA = android.view.animation.PathInterpolator(.2f, .8f, .2f, 1f)

    fun vibra(v: View) { v.performHapticFeedback(if (Build.VERSION.SDK_INT >= 27) HapticFeedbackConstants.KEYBOARD_TAP else HapticFeedbackConstants.VIRTUAL_KEY) }

    /** Botón ancho de 54 dp. [lleno] = el principal de la pantalla. */
    fun boton(c: Context, t: String, ico: Int? = null, lleno: Boolean = true, alTocar: () -> Unit): LinearLayout = filaDe(c).apply {
        gravity = Gravity.CENTER; minimumHeight = c.dp(54); setPadding(c.dp(20), 0, c.dp(20), 0)
        val tinta = if (lleno) R.color.bg else R.color.text
        background = tocable(c, if (lleno) fondo(c, c.color(R.color.accent), 18) else fondo(c, c.color(R.color.bg3), 18), 18, lleno)
        if (ico != null) addView(icono(c, ico, tinta), lp(c.dp(22), c.dp(22), fin = c.dp(10)))
        addView(texto(c, t, 15.5f, tinta, true, 1))
        contentDescription = t; ViewCompat.setAccessibilityDelegate(this, BOTON)
        isClickable = true; isFocusable = true; hunde(this)
        setOnClickListener { vibra(it); alTocar() }
    }
    fun textoDe(boton: LinearLayout): TextView = boton.getChildAt(boton.childCount - 1) as TextView

    private val BOTON = object : androidx.core.view.AccessibilityDelegateCompat() {
        override fun onInitializeAccessibilityNodeInfo(v: View, i: androidx.core.view.accessibility.AccessibilityNodeInfoCompat) { super.onInitializeAccessibilityNodeInfo(v, i); i.className = "android.widget.Button" }
    }

    fun redondo(c: Context, ico: Int, texto: String, lado: Int = 48, ico2: Int = 24, relleno: Int? = null, tinta: Int = R.color.text, alTocar: (View) -> Unit) = FrameLayout(c).apply {
        background = tocable(c, relleno?.let { fondo(c, c.color(it), lado / 2f) }, lado / 2f, relleno == R.color.accent)
        addView(icono(c, ico, tinta), FrameLayout.LayoutParams(c.dp(ico2), c.dp(ico2), Gravity.CENTER))
        contentDescription = texto; ViewCompat.setAccessibilityDelegate(this, BOTON); isClickable = true; isFocusable = true; hunde(this, .9f)
        setOnClickListener { vibra(it); alTocar(it) }
        minimumWidth = c.dp(lado); minimumHeight = c.dp(lado)
    }
    fun iconoDe(v: FrameLayout) = v.getChildAt(0) as ImageView

    /** La inicial del sitio en un cuadrito: no pide el icono a nadie de fuera. */
    fun inicial(c: Context, sitio: String) = texto(c, sitio.take(1).uppercase().ifEmpty { "·" }, 15f, R.color.text, true).apply {
        gravity = Gravity.CENTER; background = fondo(c, c.color(R.color.bg3), 11); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    /** Fila de dos líneas con lo que haga falta delante y detrás. */
    fun linea(c: Context, delante: View?, titulo: String, detalle: String?, detras: View? = null, alTocar: (() -> Unit)?, alMantener: (() -> Unit)? = null) = filaDe(c).apply {
        minimumHeight = c.dp(62); setPadding(c.dp(14), c.dp(9), c.dp(if (detras == null) 14 else 6), c.dp(9))
        if (delante != null) addView(delante, lp(c.dp(38), c.dp(38), fin = c.dp(14)))
        addView(columna(c).apply {
            addView(texto(c, titulo, 15f, lineas = 1))
            if (!detalle.isNullOrBlank()) addView(texto(c, detalle, 12.5f, R.color.muted, lineas = 1), lp(arriba = c.dp(2)))
        }, lp(0, JUSTO, 1f))
        if (detras != null) addView(detras)
        if (alTocar != null) { background = tocable(c, null, 18); isClickable = true; isFocusable = true; setOnClickListener { alTocar() } }
        if (alMantener != null) setOnLongClickListener { it.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS); alMantener(); true }
    }

    /** Barra que se arrastra (posición, volumen): pista gruesa y sin adornos. */
    fun barra(c: Context, max: Int, texto: String, alto: Int = 6) = SeekBar(c).apply {
        this.max = max; contentDescription = texto; splitTrack = false
        val pista = fondo(c, c.color(R.color.line3), alto / 2f); val hecho = fondo(c, c.color(R.color.accent), alto / 2f)
        progressDrawable = LayerDrawable(arrayOf(pista, ClipDrawable(hecho, Gravity.START, ClipDrawable.HORIZONTAL))).apply {
            setId(0, android.R.id.background); setId(1, android.R.id.progress)
            for (i in 0..1) { setLayerHeight(i, c.dp(alto)); setLayerGravity(i, Gravity.CENTER_VERTICAL or Gravity.FILL_HORIZONTAL) }
        }
        thumb = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(c.color(R.color.accent)); setSize(c.dp(18), c.dp(18)) }
        thumbOffset = 0; background = null; setPadding(c.dp(9), c.dp(12), c.dp(9), c.dp(12))
    }

    /** Barra que se llena (archivos en camino), de 0 a 100. */
    fun progreso(c: Context, v: Int) = android.widget.ProgressBar(c, null, android.R.attr.progressBarStyleHorizontal).apply {
        progressDrawable = LayerDrawable(arrayOf(fondo(c, c.color(R.color.line3), 3), ClipDrawable(fondo(c, c.color(R.color.accent), 3), Gravity.START, ClipDrawable.HORIZONTAL))).apply { setId(0, android.R.id.background); setId(1, android.R.id.progress) }
        max = 100; progress = v
    }

    fun hace(ms: Long): String {
        val s = (System.currentTimeMillis() - ms) / 1000
        return when { ms <= 0 -> "hace tiempo"; s < 90 -> "hace un momento"; s < 3600 -> "hace ${s / 60} min"; s < 86400 -> "hace ${s / 3600} h"; else -> "hace ${s / 86400} d" }
    }
}
