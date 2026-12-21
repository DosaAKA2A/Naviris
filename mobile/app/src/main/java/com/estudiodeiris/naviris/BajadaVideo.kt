package com.estudiodeiris.naviris

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.os.SystemClock
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.util.concurrent.TimeUnit

/**
 * Rat Tool en alta calidad: YouTube da la imagen y el sonido por separado, así que se bajan los dos
 * y se juntan en un MP4 dentro del móvil, sin volver a comprimir nada (no pierde calidad).
 */
internal object BajadaVideo {
    private val http by lazy { OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build() }
    private const val PARTE = 4L * 1024 * 1024 // a partes: de una vez, YouTube la frena

    /** En segundo plano, con su progreso en la notificación. [fin] corre en el hilo de la pantalla. */
    fun baja(c: Context, video: String, sonido: String, nombre: String, fin: (android.net.Uri?) -> Unit) {
        val app = c.applicationContext
        Thread {
            val dir = File(app.cacheDir, "video").apply { mkdirs() }
            val v = File.createTempFile("imagen", null, dir); val s = File.createTempFile("sonido", null, dir); val junto = File.createTempFile("junto", ".mp4", dir)
            var t: Traslado? = null
            var uri: android.net.Uri? = null
            try {
                val tv = mide(video); val ts = mide(sonido)
                t = Archivos.empiezaLocal(nombre, tv + ts)
                trae(video, v, tv, t); trae(sonido, s, ts, t)
                junta(v, s, junto)
                uri = Archivos.acabaLocal(t, junto)
            } catch (e: Exception) { t?.let { Archivos.fallaLocal(it, if (e is java.io.IOException) "Se cortó la descarga" else "No se pudo montar el video") } }
            finally { v.delete(); s.delete(); junto.delete() }
            android.os.Handler(android.os.Looper.getMainLooper()).post { fin(uri) }
        }.start()
    }

    private fun mide(u: String): Long = http.newCall(Request.Builder().url(u).header("Range", "bytes=0-0").build()).execute().use { r ->
        if (!r.isSuccessful) throw java.io.IOException("HTTP ${r.code}")
        r.header("Content-Range")?.substringAfterLast('/')?.toLongOrNull() ?: throw java.io.IOException("sin tamaño")
    }

    private fun trae(u: String, f: File, tam: Long, t: Traslado) {
        RandomAccessFile(f, "rw").use { s ->
            var de = 0L; var fallos = 0; val b = ByteArray(64 * 1024)
            while (de < tam) {
                try {
                    http.newCall(Request.Builder().url(u).header("Range", "bytes=$de-${minOf(de + PARTE, tam) - 1}").build()).execute().use { r ->
                        if (r.code != 206) throw java.io.IOException("HTTP ${r.code}")
                        val e = r.body!!.byteStream()
                        while (true) {
                            if (t.acabado) throw java.io.IOException("cancelado")
                            val n = e.read(b); if (n < 0) break
                            s.seek(de); s.write(b, 0, n); de += n; t.hecho += n; t.visto = SystemClock.elapsedRealtime(); Archivos.avanzaLocal()
                        }
                    }
                    fallos = 0
                } catch (e: java.io.IOException) {
                    // Un corte breve (cambio de red) no tira lo que ya había bajado
                    if (t.acabado || ++fallos > 4) throw e
                    Thread.sleep(1500L * fallos)
                }
            }
        }
    }

    private fun junta(v: File, s: File, a: File) {
        val m = MediaMuxer(a.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        val pistas = listOf(v to "video/", s to "audio/").map { (f, tipo) ->
            val e = MediaExtractor(); e.setDataSource(f.path)
            val i = (0 until e.trackCount).first { e.getTrackFormat(it).getString(MediaFormat.KEY_MIME)!!.startsWith(tipo) }
            e.selectTrack(i); e to m.addTrack(e.getTrackFormat(i))
        }
        try {
            m.start()
            val b = ByteBuffer.allocateDirect(4 * 1024 * 1024); val info = MediaCodec.BufferInfo()
            // Intercaladas por tiempo, para que se pueda ver sin saltos de lectura
            while (true) {
                val (e, p) = pistas.filter { it.first.sampleTime >= 0 }.minByOrNull { it.first.sampleTime } ?: break
                val n = e.readSampleData(b, 0); if (n < 0) break
                info.set(0, n, e.sampleTime, if (e.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
                m.writeSampleData(p, b, info); e.advance()
            }
            m.stop()
        } finally { pistas.forEach { it.first.release() }; m.release() }
    }
}
