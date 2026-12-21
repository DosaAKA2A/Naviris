package com.estudiodeiris.naviris

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/**
 * Lo que no puede quedar a la vista en el móvil: la sesión de la cuenta y la clave de Enlace.
 * Va cifrado con una clave que vive en el chip de seguridad y no sale en las copias de Android.
 * Abrirlo tarda: siempre desde un hilo de fondo.
 */
object Llavero {
    private const val ARCHIVO = "llavero"
    private lateinit var app: Context
    fun iniciar(ctx: Context) { app = ctx.applicationContext }

    private var abierto: SharedPreferences? = null

    @Synchronized private fun prefs(): SharedPreferences? {
        abierto?.let { return it }
        fun abre(): SharedPreferences = EncryptedSharedPreferences.create(
            app, ARCHIVO, MasterKey.Builder(app).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV, EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
        abierto = try { abre() } catch (e: Exception) {
            // El móvil perdió su clave (restaurado de otro, por ejemplo): lo de dentro ya no se puede leer
            try { app.deleteSharedPreferences(ARCHIVO); abre() } catch (x: Exception) { null }
        }
        return abierto
    }

    fun lee(k: String): String? = try { prefs()?.getString(k, null) } catch (e: Exception) { null }

    /** false si no se pudo guardar (quien llama decide qué hacer). */
    fun pon(k: String, v: String?): Boolean = try {
        prefs()?.edit()?.apply { if (v == null) remove(k) else putString(k, v) }?.commit() ?: false
    } catch (e: Exception) { false }
}
