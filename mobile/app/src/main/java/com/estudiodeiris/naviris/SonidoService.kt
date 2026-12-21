package com.estudiodeiris.naviris

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.net.HttpURLConnection
import java.net.URL

/**
 * Sonido de fondo: mientras algo suena en Naviris (una web o la lectura en voz alta) hay un
 * servicio en primer plano, así sigue con la pantalla apagada o en otra app, con sus controles
 * en la notificación, la pantalla de bloqueo, los auriculares y el reloj.
 */
class SonidoService : Service() {

    /** Lo que suena, venga de donde venga. */
    interface Fuente {
        val titulo: String; val sitio: String; val arte: String
        val pos: Double; val dur: Double; val pausa: Boolean
        fun sigue(); fun para(); fun salta(s: Double); fun ir(s: Double)
        /** Se cerró la notificación: fuera del todo. */
        fun cierra()
    }

    private lateinit var sesion: MediaSession
    private val main = Handler(Looper.getMainLooper())
    private var despierto: PowerManager.WakeLock? = null
    private var foto: Bitmap? = null
    private var fotoDe = ""

    override fun onBind(i: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        vivo = this
        Avisos.canales()
        sesion = MediaSession(this, "Naviris").apply {
            setCallback(object : MediaSession.Callback() {
                override fun onPlay() { fuente?.sigue() }
                override fun onPause() { fuente?.para() }
                override fun onStop() { fuente?.para() }
                override fun onSeekTo(p: Long) { fuente?.ir(p / 1000.0) }
                override fun onFastForward() { fuente?.salta(10.0) }
                override fun onRewind() { fuente?.salta(-10.0) }
                // Los botones «siguiente» de los auriculares adelantan, que es lo que hay en una web
                override fun onSkipToNext() { fuente?.salta(10.0) }
                override fun onSkipToPrevious() { fuente?.salta(-10.0) }
                override fun onCustomAction(a: String, e: android.os.Bundle?) { accion(a) }
            }, main)
            setSessionActivity(PendingIntent.getActivity(this@SonidoService, 0, Intent(this@SonidoService, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE))
            isActive = true
        }
        despierto = (getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "naviris:sonido")
        ContextCompat.registerReceiver(this, cascos, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    /** Se desconectaron los auriculares: pausa, para no sonar por el altavoz. */
    private val cascos = object : BroadcastReceiver() { override fun onReceive(c: Context, i: Intent) { fuente?.para() } }

    private fun accion(a: String?) {
        when (a) { "atras" -> fuente?.salta(-10.0); "adelante" -> fuente?.salta(10.0); "sigue" -> fuente?.sigue(); "para" -> fuente?.para(); "fin" -> { val f = fuente; quita(); f?.cierra() } }
    }

    override fun onStartCommand(i: Intent?, f: Int, id: Int): Int {
        accion(i?.action)
        if (vivo == null) { stopSelf(); return START_NOT_STICKY }
        pinta(true)
        if (fuente == null) quita()
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        if (vivo === this) vivo = null
        main.removeCallbacksAndMessages(null)
        try { unregisterReceiver(cascos) } catch (e: Exception) {}
        if (despierto?.isHeld == true) despierto?.release()
        sesion.isActive = false; sesion.release()
        super.onDestroy()
    }

    private fun quita() { fuente = null; vivo = null; ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE); stopSelf() }

    // Diez minutos en pausa: se quita solo, para no dejar el servicio puesto toda la noche
    private val cansado = Runnable { if (fuente?.pausa != false) quita() }

    private fun boton(icono: Int, texto: String, accion: String) = Notification.Action.Builder(Icon.createWithResource(this, icono), texto,
        PendingIntent.getService(this, accion.hashCode(), Intent(this, SonidoService::class.java).setAction(accion), PendingIntent.FLAG_IMMUTABLE)).build()

    private fun pinta(empieza: Boolean) {
        val f = fuente
        val pausa = f?.pausa ?: true
        val dur = ((f?.dur ?: 0.0) * 1000).toLong()
        sesion.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, f?.titulo ?: "Naviris").putString(MediaMetadata.METADATA_KEY_ARTIST, f?.sitio ?: "")
            .putLong(MediaMetadata.METADATA_KEY_DURATION, if (dur > 0) dur else -1).apply { foto?.let { putBitmap(MediaMetadata.METADATA_KEY_ART, it) } }.build())
        sesion.setPlaybackState(PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP or
                PlaybackState.ACTION_FAST_FORWARD or PlaybackState.ACTION_REWIND or (if (dur > 0) PlaybackState.ACTION_SEEK_TO else 0))
            .addCustomAction("atras", "Atrás 10 segundos", R.drawable.ic_atras10).addCustomAction("adelante", "Adelante 10 segundos", R.drawable.ic_mas10)
            .setState(if (pausa) PlaybackState.STATE_PAUSED else PlaybackState.STATE_PLAYING, ((f?.pos ?: 0.0) * 1000).toLong(), if (pausa) 0f else 1f, SystemClock.elapsedRealtime()).build())
        val b = (if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CANAL) else @Suppress("DEPRECATION") Notification.Builder(this))
            .setSmallIcon(R.drawable.ic_sonido).setContentTitle(f?.titulo ?: "Naviris").setContentText(f?.sitio ?: "").setLargeIcon(foto)
            .setContentIntent(sesion.controller.sessionActivity).setVisibility(Notification.VISIBILITY_PUBLIC).setShowWhen(false).setOngoing(!pausa)
            .addAction(boton(R.drawable.ic_atras10, "Atrás 10 segundos", "atras"))
            .addAction(if (pausa) boton(R.drawable.ic_reproducir, "Seguir", "sigue") else boton(R.drawable.ic_pausa, "Pausa", "para"))
            .addAction(boton(R.drawable.ic_mas10, "Adelante 10 segundos", "adelante"))
            .addAction(boton(R.drawable.ic_cerrar, "Cerrar", "fin"))
            .setDeleteIntent(PendingIntent.getService(this, 9, Intent(this, SonidoService::class.java).setAction("fin"), PendingIntent.FLAG_IMMUTABLE))
            .setStyle(Notification.MediaStyle().setMediaSession(sesion.sessionToken).setShowActionsInCompactView(0, 1, 2))
        val n = b.build()
        if (empieza) try {
            ServiceCompat.startForeground(this, AVISO, n, if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0)
        } catch (e: Exception) { quita(); return }
        else (getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager).notify(AVISO, n)
        main.removeCallbacks(cansado)
        if (pausa) { if (despierto?.isHeld == true) despierto?.release(); main.postDelayed(cansado, 10 * 60_000L) }
        else if (despierto?.isHeld == false) despierto?.acquire(6 * 3600_000L)
        carga(f?.arte ?: "")
    }

    private fun carga(u: String) {
        if (u == fotoDe) return
        fotoDe = u; foto = null
        if (u.isEmpty()) return
        Thread {
            val b = try {
                val c = URL(u).openConnection() as HttpURLConnection
                c.connectTimeout = 8000; c.readTimeout = 8000
                val d = c.inputStream.use { it.readBytes() }; c.disconnect()
                val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(d, 0, d.size, o)
                var m = 1; while (maxOf(o.outWidth, o.outHeight) / (m * 2) >= 480) m *= 2
                BitmapFactory.decodeByteArray(d, 0, d.size, BitmapFactory.Options().apply { inSampleSize = m })
            } catch (e: Throwable) { null }
            main.post { if (b != null && fotoDe == u && vivo === this) { foto = b; pinta(false) } }
        }.start()
    }

    companion object {
        const val CANAL = "sonido"
        private const val AVISO = 1
        private var vivo: SonidoService? = null
        var fuente: Fuente? = null; private set
        val activo get() = vivo != null && fuente?.pausa == false

        /** Algo empieza a sonar, cambia o se para. null = ya no hay nada que manejar. */
        fun pon(c: Context, f: Fuente?) {
            val v = vivo
            if (f == null) { fuente = null; v?.quita(); return }
            fuente = f
            if (v != null) { v.pinta(false); return }
            if (f.pausa) return
            try { ContextCompat.startForegroundService(c, Intent(c, SonidoService::class.java)) } catch (e: Exception) { /* con la app detrás Android no deja empezar */ }
        }
    }
}
