package com.estudiodeiris.naviris

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * Los iconos de los accesos sin logo propio, para la página de inicio. Los baja la app
 * y los sirve con permiso (CORS) para que la página mire sus colores y los adapte al
 * cuadrado, cosa que el icono pedido directamente a la web no deja. Se guardan 7 días.
 */
internal object IconosInicio {
    private const val DIAS = 7L * 24 * 3600 * 1000
    private const val TOPE = 512 * 1024

    /** El icono pedido, un 404 si no lo hay, o null si esta petición no es de un icono. Va en el hilo de red del WebView. */
    fun sirve(ctx: Context, u: Uri): WebResourceResponse? {
        val google = u.host == "www.google.com" && u.path == "/s2/favicons"
        if (u.scheme != "https" || (!google && u.path != "/apple-touch-icon.png")) return null
        val nombre = (if (google) "g-" + u.getQueryParameter("domain") else "w-" + u.host).replace(Regex("[^A-Za-z0-9.-]"), "_").take(120)
        val archivo = File(File(ctx.cacheDir, "iconos").apply { mkdirs() }, nombre)
        val datos = try {
            if (archivo.exists() && System.currentTimeMillis() - archivo.lastModified() < DIAS) archivo.readBytes()
            else baja(u.toString())?.also { archivo.writeBytes(it) }
        } catch (e: Exception) { null } ?: try { archivo.takeIf { it.exists() }?.readBytes() } catch (e: Exception) { null }
        return if (datos == null) respuesta(404, "Not Found", ByteArray(0)) else respuesta(200, "OK", datos)
    }

    private fun respuesta(codigo: Int, texto: String, datos: ByteArray) =
        WebResourceResponse("image/png", null, codigo, texto, mapOf("Access-Control-Allow-Origin" to "*"), ByteArrayInputStream(datos))

    private fun baja(url: String): ByteArray? {
        val c = URL(url).openConnection() as HttpURLConnection
        return try {
            c.connectTimeout = 8000; c.readTimeout = 8000
            if (c.responseCode != 200 || c.contentType?.startsWith("image/") != true) return null
            c.inputStream.use { it.readBytes() }.takeIf { it.size in 1..TOPE }
        } finally { c.disconnect() }
    }
}
