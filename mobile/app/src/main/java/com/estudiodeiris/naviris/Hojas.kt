package com.estudiodeiris.naviris

import android.app.Activity
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.content.ContextCompat
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.google.android.material.materialswitch.MaterialSwitch

/** Un botón de la rejilla de arriba del menú (icono + nombre). */
class Accion(val icono: Int, val texto: String, val activo: Boolean = false, val alTocar: () -> Unit)

/** Una fila de lista: icono, texto, detalle debajo y, si es un sí/no, su interruptor. */
class Fila(
    val icono: Int?, val texto: String, val detalle: String? = null,
    val interruptor: Boolean? = null, val peligro: Boolean = false, val alTocar: () -> Unit
)

/**
 * Las hojas que suben desde abajo (menú, ajustes, escudo, cuenta…), en vez de los
 * cuadros de diálogo de antes: se arrastran, se cierran deslizando y entran con la
 * animación del sistema.
 */
object Hojas {

    fun dp(ctx: Context, v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, ctx.resources.displayMetrics).toInt()
    private fun color(ctx: Context, id: Int) = if (id == R.color.marca) Temas.marca(ctx) else ContextCompat.getColor(ctx, id)

    /** Hoja vacía con su asa y, si se da, su título. Devuelve la hoja y la columna donde meter cosas. */
    fun nueva(act: Activity, titulo: String? = null, alta: Boolean = false): Pair<BottomSheetDialog, LinearLayout> {
        val d = BottomSheetDialog(act)
        val col = LinearLayout(act).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(act, 10f), 0, dp(act, 18f))
        }
        val asa = View(act).apply { setBackgroundResource(R.drawable.asa) }
        col.addView(asa, LinearLayout.LayoutParams(dp(act, 36f), dp(act, 4f)).apply { gravity = Gravity.CENTER_HORIZONTAL; bottomMargin = dp(act, 12f) })
        if (titulo != null) col.addView(TextView(act).apply {
            text = titulo; textSize = 17f; setTypeface(typeface, Typeface.BOLD)
            setTextColor(color(act, R.color.text))
            setPadding(dp(act, 22f), dp(act, 4f), dp(act, 22f), dp(act, 10f))
        })
        val scroll = ScrollView(act).apply { addView(col); isVerticalScrollBarEnabled = false }
        val fondo = GradientDrawable().apply {
            setColor(color(act, R.color.bg2))
            val r = dp(act, 24f).toFloat()
            cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f)
        }
        scroll.background = fondo
        d.setContentView(scroll)
        d.setOnShowListener {
            d.findViewById<View>(com.google.android.material.R.id.design_bottom_sheet)?.let { s ->
                s.setBackgroundColor(Color.TRANSPARENT)
                val b = BottomSheetBehavior.from(s)
                b.skipCollapsed = true
                b.state = BottomSheetBehavior.STATE_EXPANDED
                if (alta) s.layoutParams = s.layoutParams.apply { height = ViewGroup.LayoutParams.MATCH_PARENT }
            }
        }
        return d to col
    }

    /** Rejilla de 4 columnas de botones redondos, como el menú de Brave o Edge. */
    fun rejilla(ctx: Context, acciones: List<Accion>, cerrar: () -> Unit): View {
        val tabla = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(ctx, 10f), 0, dp(ctx, 10f), dp(ctx, 6f)) }
        acciones.chunked(4).forEach { grupo ->
            val fila = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
            grupo.forEach { a -> fila.addView(boton(ctx, a, cerrar), LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)) }
            repeat(4 - grupo.size) { fila.addView(View(ctx), LinearLayout.LayoutParams(0, 1, 1f)) }
            tabla.addView(fila)
        }
        return tabla
    }

    private fun boton(ctx: Context, a: Accion, cerrar: () -> Unit): View {
        val v = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(ctx, 2f), dp(ctx, 8f), dp(ctx, 2f), dp(ctx, 8f))
            val tv = TypedValue(); ctx.theme.resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, tv, true)
            setBackgroundResource(tv.resourceId)
            isClickable = true
            setOnClickListener { cerrar(); a.alTocar() }
        }
        val circulo = FrameLayout(ctx).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(color(ctx, if (a.activo) R.color.marca else R.color.bg3))
            }
        }
        circulo.addView(ImageView(ctx).apply {
            setImageResource(a.icono)
            imageTintList = ColorStateList.valueOf(color(ctx, if (a.activo) R.color.bg else R.color.text))
        }, FrameLayout.LayoutParams(dp(ctx, 22f), dp(ctx, 22f), Gravity.CENTER))
        v.addView(circulo, LinearLayout.LayoutParams(dp(ctx, 52f), dp(ctx, 52f)))
        v.addView(TextView(ctx).apply {
            text = a.texto; textSize = 11.5f; gravity = Gravity.CENTER
            setTextColor(color(ctx, R.color.text)); maxLines = 2; ellipsize = TextUtils.TruncateAt.END
            setPadding(0, dp(ctx, 6f), 0, 0)
        })
        return v
    }

    fun fila(ctx: Context, f: Fila, cerrar: () -> Unit): View {
        val v = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(ctx, 54f)
            setPadding(dp(ctx, 22f), dp(ctx, 8f), dp(ctx, 18f), dp(ctx, 8f))
            val tv = TypedValue(); ctx.theme.resolveAttribute(android.R.attr.selectableItemBackground, tv, true)
            setBackgroundResource(tv.resourceId)
        }
        val tinta = color(ctx, if (f.peligro) R.color.danger else R.color.text)
        if (f.icono != null) v.addView(ImageView(ctx).apply {
            setImageResource(f.icono); imageTintList = ColorStateList.valueOf(if (f.peligro) tinta else color(ctx, R.color.muted))
        }, LinearLayout.LayoutParams(dp(ctx, 22f), dp(ctx, 22f)).apply { marginEnd = dp(ctx, 18f) })
        val textos = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        textos.addView(TextView(ctx).apply { text = f.texto; textSize = 15f; setTextColor(tinta) })
        if (!f.detalle.isNullOrBlank()) textos.addView(TextView(ctx).apply {
            text = f.detalle; textSize = 12.5f; setTextColor(color(ctx, R.color.muted)); setPadding(0, dp(ctx, 2f), 0, 0)
        })
        v.addView(textos, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        if (f.interruptor != null) {
            val est = arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf())
            val sw = MaterialSwitch(ctx).apply {
                isChecked = f.interruptor; isClickable = false; isFocusable = false
                trackTintList = ColorStateList(est, intArrayOf(color(ctx, R.color.marca), color(ctx, R.color.bg3)))
                thumbTintList = ColorStateList(est, intArrayOf(color(ctx, R.color.bg), color(ctx, R.color.muted)))
                trackDecorationTintList = ColorStateList(est, intArrayOf(color(ctx, R.color.marca), color(ctx, R.color.line3)))
            }
            v.addView(sw)
            // El interruptor se mueve al momento; la hoja no se cierra
            v.setOnClickListener { sw.isChecked = !sw.isChecked; f.alTocar() }
        } else v.setOnClickListener { cerrar(); f.alTocar() }
        return v
    }

    fun separador(ctx: Context): View = View(ctx).apply {
        setBackgroundColor(color(ctx, R.color.line))
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(ctx, 1f)).apply {
            topMargin = dp(ctx, 8f); bottomMargin = dp(ctx, 8f); marginStart = dp(ctx, 22f); marginEnd = dp(ctx, 22f)
        }
    }

    /** Hoja con una lista de filas (y título). */
    fun lista(act: Activity, titulo: String, filas: List<Fila>, pie: View? = null): BottomSheetDialog {
        val (d, col) = nueva(act, titulo)
        filas.forEach { col.addView(fila(act, it) { d.dismiss() }) }
        pie?.let { col.addView(it) }
        d.show()
        return d
    }
}
