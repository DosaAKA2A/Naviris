package com.estudiodeiris.naviris

import android.content.Context
import android.content.SharedPreferences
import android.content.res.Configuration
import android.content.res.Resources
import android.graphics.Color

/**
 * Los temas de Naviris, los mismos cinco del ordenador. Tres son oscuros y dos claros:
 * lo claro u oscuro lo sigue poniendo Android (values / values-night) y aquí va solo
 * lo que cambia de un tema a otro: el color de acento, el fondo de las barras, los
 * cuadrados de los accesos y las fotos de la página de inicio.
 */
object Temas {
    class Tema(
        val clave: String, val nombre: String, val oscuro: Boolean,
        val marca: Int,
        /** Barras y fondo de la app; null = los de values / values-night */
        val barra: Int?, val fondo: Int?,
        /** Cuadrado de los accesos y su logo */
        val cuadro: String, val logo: String,
        /** Fotos de inicio en assets/fondos/<clave>-<n>.jpg */
        val fotos: Int
    )

    val LISTA = listOf(
        Tema("naviris", "Naviris", true, Color.parseColor("#FFFFFF"), null, null, "#2a2a2e", "#ffffff", 2),
        Tema("rojo", "Rojo carbón", true, Color.parseColor("#F50739"), null, null, "#f50739", "#ffffff", 4),
        Tema("acid", "Nature", true, Color.parseColor("#B8E351"), Color.parseColor("#FF0E1010"), Color.parseColor("#FF050607"), "#24271f", "#b8e351", 3),
        Tema("claro", "Claro", false, Color.parseColor("#D93A2B"), null, null, "#2e3038", "#ffffff", 2),
        Tema("rosa", "Rosa", false, Color.parseColor("#D84F96"), Color.parseColor("#FFFAF6FD"), Color.parseColor("#FFF6F0FA"), "#ffffff", "#d84f96", 3)
    )

    private fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences("cobalt", Context.MODE_PRIVATE)

    /** Lo guardado: "sistema" o la clave de un tema. El "oscuro" de antes es el tema Naviris. */
    fun elegido(p: SharedPreferences): String = when (val t = p.getString("tema", "sistema")) {
        "oscuro" -> "naviris"
        null -> "sistema"
        else -> if (t == "sistema" || LISTA.any { it.clave == t }) t else "sistema"
    }

    /** El tema que se ve: «Como el sistema» es Naviris en oscuro y Claro en claro. */
    fun actual(p: SharedPreferences): Tema {
        val t = elegido(p)
        if (t != "sistema") return LISTA.first { it.clave == t }
        val noche = (Resources.getSystem().configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        return LISTA.first { it.clave == if (noche) "naviris" else "claro" }
    }

    fun actual(ctx: Context) = actual(prefs(ctx))
    fun marca(ctx: Context) = actual(ctx).marca
    fun foto(t: Tema, n: Int) = "fondos/${t.clave}-$n.jpg"
}
