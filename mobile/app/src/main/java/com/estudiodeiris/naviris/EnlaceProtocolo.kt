package com.estudiodeiris.naviris

import okio.ByteString.Companion.decodeBase64
import okio.ByteString.Companion.toByteString
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/*
 * Lo que dice sync/enlace/PROTOCOLO.md, sin nada de Android: así se prueba en el PC
 * (src/test) con los mismos datos que usa el escritorio.
 */

/** AES-256-GCM con quién lo manda y qué es dentro del sello: un mensaje no se puede hacer pasar por otro. */
object CifradoEnlace {
    private val azar = SecureRandom()

    fun alAzar(n: Int) = ByteArray(n).also { azar.nextBytes(it) }
    fun nuevoId(): String = hex(alAzar(16))
    fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

    private fun sello(de: String, tipo: String) = "naviris-enlace:1|$de|$tipo".toByteArray(Charsets.UTF_8)

    /** base64( iv(12) + cifrado + marca(16) ). [iv] solo se da en las pruebas. */
    fun cifra(clave: ByteArray, de: String, tipo: String, texto: String, iv: ByteArray = alAzar(12)): String {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(clave, "AES"), GCMParameterSpec(128, iv))
        c.updateAAD(sello(de, tipo))
        return (iv + c.doFinal(texto.toByteArray(Charsets.UTF_8))).toByteString().base64()
    }

    /** null si no se puede leer: otra clave, otro remitente o algo tocado por el camino. */
    fun abre(clave: ByteArray, de: String, tipo: String, b64: String?): JSONObject? = try {
        val b = b64!!.decodeBase64()!!.toByteArray()
        require(b.size >= 29)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, SecretKeySpec(clave, "AES"), GCMParameterSpec(128, b, 0, 12))
        c.updateAAD(sello(de, tipo))
        JSONObject(String(c.doFinal(b, 12, b.size - 12), Charsets.UTF_8))
    } catch (e: Exception) { null }
}

/** Lo que lleva el QR del ordenador: el código de un solo uso y la clave que comparten los aparatos. */
class Vinculo(val codigo: String, val clave: ByteArray) {
    companion object {
        private val FORMA = Regex("^naviris://vincular/?\\?c=([0-9a-f]{32})&k=([A-Za-z0-9_-]{43})$")
        fun lee(texto: String?): Vinculo? {
            val m = FORMA.find((texto ?: "").trim()) ?: return null
            val k = m.groupValues[2].replace('-', '+').replace('_', '/').plus("=").decodeBase64()?.toByteArray() ?: return null
            return if (k.size == 32) Vinculo(m.groupValues[1], k) else null
        }
    }
}

class PestanaRemota(val id: String, val url: String, val titulo: String, val activa: Boolean) {
    val sitio: String get() = Protocolo.sitio(url)
}

class MedioRemoto(
    val id: String, val titulo: String, val sitio: String, val url: String,
    val pos: Double, val dur: Double, val pausa: Boolean, val volumen: Double, val mudo: Boolean
) {
    /** Por dónde va ahora si se midió hace [ms] milisegundos. */
    fun ahora(ms: Long): Double {
        val p = if (pausa) pos else pos + ms.coerceAtLeast(0) / 1000.0
        return if (dur > 0) p.coerceIn(0.0, dur) else p.coerceAtLeast(0.0)
    }
}

object Protocolo {
    const val MAX_TEXTO = 20_000
    const val MAX_PESTANAS = 100
    const val MAX_ARCHIVO = 100L * 1024 * 1024
    const val TROZO = 256 * 1024
    const val VENTANA = 6
    const val ORDEN_VIVE_MS = 60_000L

    private val ESPERAS = longArrayOf(1000, 2000, 5000, 10_000, 30_000, 60_000)
    fun espera(intento: Int) = ESPERAS[intento.coerceIn(0, ESPERAS.size - 1)]

    fun esWeb(u: String?): Boolean {
        if (u == null || u.length >= 8000) return false
        val l = u.lowercase()
        if (!l.startsWith("http://") && !l.startsWith("https://")) return false
        val host = u.substring(u.indexOf("://") + 3).takeWhile { it != '/' && it != '?' && it != '#' }
        return host.isNotEmpty() && host.none { it.isWhitespace() || it == '\\' }
    }

    fun sitio(u: String): String =
        (try { URI(u).host } catch (e: Exception) { null }
            ?: u.substringAfter("://").takeWhile { it != '/' && it != '?' && it != '#' }.substringAfterLast('@').substringBefore(':'))
            .removePrefix("www.")

    // Saltos de línea y las marcas que le dan la vuelta al texto («fotoexe.jpg»)
    private val RAROS = Regex("[\\u0000-\\u001f\\u007f\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]")
    fun corto(s: Any?, n: Int): String = (if (s == null || s == JSONObject.NULL) "" else s.toString()).replace(RAROS, " ").trim().take(n)

    private fun numero(o: JSONObject, k: String, min: Double, max: Double, si: Double): Double {
        val v = o.opt(k) as? Number ?: return si
        val d = v.toDouble()
        return if (d.isNaN() || d.isInfinite()) si else d.coerceIn(min, max)
    }

    fun pestanas(a: JSONArray?): List<PestanaRemota> {
        val out = ArrayList<PestanaRemota>()
        for (i in 0 until (a?.length() ?: 0)) {
            val o = a!!.optJSONObject(i) ?: continue
            val u = o.optString("u")
            if (!esWeb(u)) continue
            out.add(PestanaRemota(corto(o.opt("id"), 40), u, corto(o.opt("t"), 200).ifEmpty { sitio(u) }, o.optBoolean("act")))
            if (out.size == MAX_PESTANAS) break
        }
        return out
    }

    fun medio(o: JSONObject?): MedioRemoto? {
        if (o == null) return null
        val u = o.optString("u")
        return MedioRemoto(
            corto(o.opt("id"), 40), corto(o.opt("tit"), 200), corto(o.opt("sitio"), 100), if (esWeb(u)) u else "",
            numero(o, "pos", 0.0, 1e7, 0.0), numero(o, "dur", 0.0, 1e7, 0.0), o.optBoolean("pausa"),
            numero(o, "vol", 0.0, 1.0, 1.0), o.optBoolean("mudo")
        )
    }

    fun posicion(o: JSONObject, k: String = "pos") = numero(o, k, 0.0, 1e7, 0.0)

    private val RESERVADOS = Regex("^(con|prn|aux|nul|com\\d|lpt\\d)(\\.|$)", RegexOption.IGNORE_CASE)

    /** Un nombre de archivo de fuera: sin rutas ni caracteres prohibidos, ni oculto, ni eterno. */
    fun nombreLimpio(n: String?): String {
        var s = corto((n ?: "").split('/', '\\').last(), 400).replace(Regex("[<>:\"|?*]"), "_")
            .trimEnd('.', ' ').trimStart('.', ' ')
        val ext = Regex("\\.[A-Za-z0-9]{1,10}$").find(s)?.value ?: ""
        s = s.dropLast(ext.length).take(120 - ext.length).trim()
        if (RESERVADOS.containsMatchIn(s)) s = "_$s"
        return s.ifEmpty { "archivo" } + ext
    }

    fun tamano(b: Long): String = when {
        b < 1024 -> "$b B"
        b < 1024 * 1024 -> "${b / 1024} KB"
        else -> "%.1f MB".format(java.util.Locale("es"), b / 1048576.0)
    }

    /** 75 → 1:15, 3675 → 1:01:15 */
    fun tiempo(seg: Double): String {
        val s = seg.toLong().coerceAtLeast(0)
        return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
    }
}
