package com.estudiodeiris.naviris

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import okio.ByteString.Companion.decodeBase64
import okio.ByteString.Companion.toByteString
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.security.MessageDigest

/** Un archivo que va o viene de otro aparato. */
class Traslado(val aid: String, val nombre: String, val tam: Long, val entra: Boolean, val con: String, val conNombre: String, /** Una descarga de este móvil (Rat Tool), no de otro aparato. */ val local: Boolean = false) {
    @Volatile var hecho = 0L
    @Volatile var acabado = false
    @Volatile var motivo: String? = null
    // Al enviar
    @Volatile var confirmado = -1
    val turno = Object()
    // Al recibir
    var n = 0; var sig = 0
    var salida: OutputStream? = null
    var destino: Uri? = null
    var fichero: File? = null
    val huella: MessageDigest = MessageDigest.getInstance("SHA-256")
    @Volatile var visto = SystemClock.elapsedRealtime()
    val tanto get() = if (tam <= 0) 0 else (hecho * 100 / tam).toInt()
}

/**
 * Archivos entre aparatos, a trozos de 256 KB, cifrados y con su huella comprobada al final.
 * Lo recibido va a Descargas con el nombre limpio y nunca se abre solo.
 */
object Archivos {
    private lateinit var app: Context
    private val main = Handler(Looper.getMainLooper())
    private val lista = LinkedHashMap<String, Traslado>()
    private const val PARADO_MS = 60_000L

    fun iniciar(c: Context) { app = c.applicationContext }

    fun todos(): List<Traslado> = synchronized(lista) { lista.values.toList() }
    fun hayAlgo() = synchronized(lista) { lista.isNotEmpty() }

    private fun cambia() { main.post { Enlace.cambia(); TrasladoService.alDia(app) } }

    // ---------- Enviar ----------

    private val turnos = java.util.concurrent.Semaphore(2, true)
    class Elegido(val uri: Uri, val nombre: String, val tam: Long)

    /** Nombre y tamaño de lo que se va a enviar (tam = -1 si la app de origen no lo dice). */
    fun mira(uri: Uri): Elegido {
        var n: String? = null; var t = -1L
        try {
            app.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) { n = c.getString(0); if (!c.isNull(1)) t = c.getLong(1) }
            }
        } catch (e: Exception) { /* sin datos: se mide al leerlo */ }
        return Elegido(uri, Protocolo.nombreLimpio(n ?: uri.lastPathSegment), t)
    }

    /** Lo manda en segundo plano. [fin] (hilo principal) recibe null si llegó o el motivo si no. */
    fun envia(e: Elegido, a: Aparato, fin: (String?) -> Unit) {
        if (!a.online) { fin("${a.nombre} no está conectado ahora"); return }
        if (e.tam > Protocolo.MAX_ARCHIVO) { fin("El archivo pasa de 100 MB"); return }
        val d = a.d; val nom = a.nombre
        Thread {
            var copia: File? = null
            val motivo = try {
                // Se copia antes si no se sabe cuánto mide: hay que decirlo al empezar
                var tam = try { app.contentResolver.openAssetFileDescriptor(e.uri, "r")?.use { it.length } ?: -1L } catch (x: Exception) { -1L }
                if (tam <= 0) {
                    val c = File.createTempFile("envio", null, app.cacheDir); copia = c
                    app.contentResolver.openInputStream(e.uri)!!.use { i -> c.outputStream().use { o -> copiaHasta(i, o) } }
                    tam = c.length()
                }
                when {
                    tam <= 0 -> "El archivo está vacío"
                    tam > Protocolo.MAX_ARCHIVO -> "El archivo pasa de 100 MB"
                    else -> (copia?.inputStream() ?: app.contentResolver.openInputStream(e.uri)!!).use { ent ->
                        // Ya abierto (el permiso de la otra app dura poco); de dos en dos, que el otro no admite más de tres
                        turnos.acquire()
                        try { manda(ent, e.nombre, tam, d, nom) } finally { turnos.release() }
                    }
                }
            } catch (x: Exception) { "No se pudo leer el archivo" }
            finally { copia?.delete() }
            main.post { fin(motivo) }
        }.start()
    }

    private fun copiaHasta(i: InputStream, o: OutputStream) {
        val b = ByteArray(64 * 1024); var t = 0L
        while (true) { val n = i.read(b); if (n < 0) break; t += n; o.write(b, 0, n); if (t > Protocolo.MAX_ARCHIVO) break }
    }

    private fun manda(ent: InputStream, nombre: String, tam: Long, d: String, conNombre: String): String? {
        val t = Traslado(CifradoEnlace.nuevoId(), nombre, tam, false, d, conNombre)
        t.n = ((tam + Protocolo.TROZO - 1) / Protocolo.TROZO).toInt()
        synchronized(lista) { lista[t.aid] = t }
        cambia()
        fun acaba(motivo: String?, avisa: Boolean): String? {
            synchronized(lista) { lista.remove(t.aid) }
            if (avisa) no(d, t.aid, motivo ?: "")
            t.acabado = true; cambia()
            return motivo
        }
        try {
            if (!Enlace.enviaYa(d, JSONObject().put("k", "archivo-ini").put("aid", t.aid).put("nombre", nombre).put("mime", mime(nombre)).put("tam", tam).put("n", t.n)))
                return acaba("No hay conexión", false)
            val b = ByteArray(Protocolo.TROZO)
            for (i in 0 until t.n) {
                // Como mucho 6 trozos sin confirmar: ni se llena la memoria ni la cola del servidor
                if (!espera(t) { i - t.confirmado > Protocolo.VENTANA }) return acaba(t.motivo ?: "$conNombre dejó de responder", t.motivo == null)
                val largo = minOf(Protocolo.TROZO.toLong(), tam - i.toLong() * Protocolo.TROZO).toInt()
                var leido = 0
                while (leido < largo) { val n = ent.read(b, leido, largo - leido); if (n < 0) break; leido += n }
                if (leido != largo) return acaba("El archivo cambió mientras se enviaba", true)
                t.huella.update(b, 0, largo)
                if (!Enlace.enviaYa(d, JSONObject().put("k", "archivo-trozo").put("aid", t.aid).put("i", i).put("b", b.toByteString(0, largo).base64()))) return acaba("Se cortó la conexión", false)
            }
            if (!espera(t) { t.confirmado < t.n - 1 }) return acaba(t.motivo ?: "$conNombre dejó de responder", t.motivo == null)
            Enlace.enviaYa(d, JSONObject().put("k", "archivo-fin").put("aid", t.aid).put("sha256", CifradoEnlace.hex(t.huella.digest())))
            return acaba(null, false)
        } catch (e: Exception) { return acaba("No se pudo leer el archivo", true) }
    }

    /** Espera mientras [falta]. false si se canceló o el otro lleva un minuto callado. */
    private fun espera(t: Traslado, falta: () -> Boolean): Boolean = synchronized(t.turno) {
        while (falta() && !t.acabado) {
            val antes = t.confirmado
            t.turno.wait(PARADO_MS)
            if (t.confirmado == antes && !t.acabado) return false
        }
        !t.acabado
    }

    // ---------- Recibir (en el hilo de la red) ----------

    private val AID = Regex("[A-Za-z0-9_-]{6,64}")

    fun mensaje(de: String, o: JSONObject) {
        val aid = o.optString("aid"); if (!aid.matches(AID)) return
        val t = synchronized(lista) { lista[aid] }
        when (o.optString("k")) {
            "archivo-ini" -> if (t == null) empieza(de, aid, o)
            "archivo-ok" -> if (t != null && !t.entra && t.con == de) synchronized(t.turno) {
                val i = o.optInt("i", -1)
                if (i > t.confirmado && i < t.n) { t.confirmado = i; t.hecho = minOf(t.tam, (i + 1L) * Protocolo.TROZO); t.turno.notifyAll(); cambiaLuego() }
            }
            "archivo-no" -> if (t != null && t.con == de) anula(t, Protocolo.corto(o.opt("motivo"), 100).ifEmpty { "Cancelado en ${t.conNombre}" }, false)
            "archivo-trozo" -> if (t != null && t.entra && t.con == de) trozo(t, o)
            "archivo-fin" -> if (t != null && t.entra && t.con == de) termina(t, o.optString("sha256"))
        }
    }

    private fun no(de: String, aid: String, m: String) { Enlace.enviaYa(de, JSONObject().put("k", "archivo-no").put("aid", aid).put("motivo", m)) }

    private fun empieza(de: String, aid: String, o: JSONObject) {
        val tam = o.optLong("tam", -1); val n = o.optInt("n", -1)
        if (tam < 1 || n < 1 || n > 100_000) return
        if (tam > Protocolo.MAX_ARCHIVO) { no(de, aid, "El archivo pasa de 100 MB"); return }
        if (synchronized(lista) { lista.values.count { it.entra && !it.local } } >= 3) { no(de, aid, "Ya hay otros archivos llegando"); return }
        val t = Traslado(aid, Protocolo.nombreLimpio(o.optString("nombre")), tam, true, de, Enlace.nombres[de] ?: "Tu ordenador")
        t.n = n
        try { abreDestino(t) } catch (e: Exception) { suelta(t); no(de, aid, "No se pudo guardar en el móvil"); return }
        synchronized(lista) { lista[aid] = t }
        main.removeCallbacks(vigia); main.postDelayed(vigia, 15_000)
        main.post { Avisos.empiezaArchivo(t) }
        cambia()
    }

    private fun trozo(t: Traslado, o: JSONObject) {
        val b = o.optString("b").decodeBase64()?.toByteArray()
        if (b == null || b.isEmpty() || b.size > Protocolo.TROZO || o.optInt("i", -1) != t.sig || t.hecho + b.size > t.tam) { anula(t, "El archivo llegó mal", true); return }
        try { synchronized(t) { t.salida!!.write(b) } } catch (e: Exception) { anula(t, "No hay sitio en el móvil", true); return }
        t.huella.update(b); t.hecho += b.size; t.visto = SystemClock.elapsedRealtime()
        Enlace.enviaYa(t.con, JSONObject().put("k", "archivo-ok").put("aid", t.aid).put("i", t.sig))
        t.sig++; cambiaLuego()
    }

    private fun termina(t: Traslado, sha: String) {
        if (t.hecho != t.tam || t.sig != t.n || !CifradoEnlace.hex(t.huella.digest()).equals(sha, true)) { anula(t, "El archivo llegó incompleto", true); return }
        val uri = try { cierraDestino(t) } catch (e: Exception) { null }
        if (uri == null) { anula(t, "No se pudo guardar en Descargas", true); return }
        t.acabado = true
        synchronized(lista) { lista.remove(t.aid) }
        main.post {
            Enlace.apunta(Recibido("archivo", uri.toString(), t.nombre, t.conNombre, System.currentTimeMillis()))
            Avisos.llegoArchivo(t, uri)
        }
        cambia()
    }

    fun cancela(aid: String) { synchronized(lista) { lista[aid] }?.let { anula(it, "Cancelado", true) } }

    private fun anula(t: Traslado, motivo: String, avisa: Boolean) {
        if (t.acabado) return
        t.motivo = motivo; t.acabado = true
        if (avisa && !t.local) no(t.con, t.aid, motivo)
        synchronized(lista) { lista.remove(t.aid) }
        synchronized(t.turno) { t.turno.notifyAll() }
        if (t.local) main.post { if (motivo != "Cancelado") Avisos.falloArchivo(t, motivo) }
        else if (t.entra) { suelta(t); main.post { Avisos.falloArchivo(t, motivo) } }
        cambia()
    }

    /** Se cortó la conexión (con todos o solo con [con]). */
    fun corte(con: String? = null) = todos().filter { !it.local && (con == null || it.con == con) }.forEach { anula(it, "Se cortó la conexión", false) }

    private val vigia: Runnable = object : Runnable {
        override fun run() {
            val l = todos().filter { it.entra && !it.local }
            l.filter { SystemClock.elapsedRealtime() - it.visto > PARADO_MS }.forEach { anula(it, "${it.conNombre} dejó de responder", true) }
            if (l.isNotEmpty()) main.postDelayed(this, 15_000)
        }
    }

    // El progreso se enseña unas veces por segundo, no con cada trozo
    @Volatile private var pendiente = false
    private fun cambiaLuego() { if (pendiente) return; pendiente = true; main.postDelayed({ pendiente = false; Enlace.cambia(); TrasladoService.alDia(app) }, 300) }

    // ---------- Lo que se baja Rat Tool (mismo progreso y misma notificación) ----------

    fun empiezaLocal(nombre: String, tam: Long): Traslado = Traslado(CifradoEnlace.nuevoId(), nombre, tam, true, "", "Rat Tool", true).also { t -> synchronized(lista) { lista[t.aid] = t }; cambia() }
    fun avanzaLocal() = cambiaLuego()
    fun fallaLocal(t: Traslado, motivo: String) = anula(t, motivo, false)
    /** Pasa [f] a Descargas. null si se canceló o no hay sitio. */
    fun acabaLocal(t: Traslado, f: File): Uri? {
        if (t.acabado) return null
        val uri = try { abreDestino(t); f.inputStream().use { it.copyTo(t.salida!!, 1 shl 16) }; cierraDestino(t) } catch (e: Exception) { suelta(t); null }
        if (uri == null) { anula(t, "No hay sitio en el móvil", false); return null }
        t.acabado = true; synchronized(lista) { lista.remove(t.aid) }
        main.post { Avisos.llegoArchivo(t, uri) }; cambia()
        return uri
    }

    // ---------- Descargas ----------

    /** El tipo sale del nombre, no de lo que diga quien lo manda. */
    fun mime(nombre: String) = MimeTypeMap.getSingleton().getMimeTypeFromExtension(nombre.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"

    private fun abreDestino(t: Traslado) {
        if (Build.VERSION.SDK_INT >= 29) {
            val v = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, t.nombre); put(MediaStore.Downloads.MIME_TYPE, mime(t.nombre)); put(MediaStore.Downloads.IS_PENDING, 1)
            }
            // Si ya hay uno con ese nombre, Android le pone (1): no pisa nada
            t.destino = app.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v)!!
            t.salida = app.contentResolver.openOutputStream(t.destino!!)!!.buffered(Protocolo.TROZO)
        } else {
            val dir = app.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)!!
            val ext = t.nombre.substringAfterLast('.', "").let { if (it.isEmpty()) "" else ".$it" }
            var f = File(dir, t.nombre); var i = 1
            while (f.exists()) f = File(dir, t.nombre.removeSuffix(ext) + " (${i++})" + ext)
            t.fichero = f; t.salida = f.outputStream().buffered()
        }
    }

    private fun cierraDestino(t: Traslado): Uri? {
        synchronized(t) { t.salida!!.close(); t.salida = null }
        t.destino?.let { app.contentResolver.update(it, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null); return it }
        return androidx.core.content.FileProvider.getUriForFile(app, app.packageName + ".archivos", t.fichero ?: return null)
    }

    private fun suelta(t: Traslado) {
        synchronized(t) { try { t.salida?.close() } catch (e: Exception) {}; t.salida = null }
        try { t.destino?.let { app.contentResolver.delete(it, null, null) } } catch (e: Exception) {}
        t.fichero?.delete()
    }
}
