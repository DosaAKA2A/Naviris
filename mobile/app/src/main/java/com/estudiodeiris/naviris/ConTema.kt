package com.estudiodeiris.naviris

import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity

/**
 * Para las pantallas con un WebView: al crearlo, Android devuelve los colores al claro u oscuro del
 * sistema y se perdía el elegido en Naviris. Aquí se vuelve a poner el suyo cada vez que se piden.
 */
abstract class ConTema : AppCompatActivity() {
    private var modo = 0

    protected fun recordarTema() {
        val p = getSharedPreferences("cobalt", Context.MODE_PRIVATE)
        modo = if (Temas.elegido(p) == "sistema") Resources.getSystem().configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
            else if (Temas.actual(p).oscuro) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
    }

    override fun onCreate(b: Bundle?) { recordarTema(); super.onCreate(b) }

    @Suppress("DEPRECATION")
    override fun getResources(): Resources {
        val r = super.getResources()
        val c = r.configuration
        if (modo != 0 && c.uiMode and Configuration.UI_MODE_NIGHT_MASK != modo)
            r.updateConfiguration(Configuration(c).apply { uiMode = modo or (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) }, r.displayMetrics)
        return r
    }
}
