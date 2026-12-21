package com.estudiodeiris.naviris

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Mientras hay archivos en camino: que Android no corte a medias si sales de la app, y el progreso a la vista. */
class TrasladoService : Service() {

    override fun onBind(i: Intent?): IBinder? = null

    override fun onStartCommand(i: Intent?, f: Int, id: Int): Int {
        i?.getStringExtra("cancela")?.let { Archivos.cancela(it) }
        val n = notificacion(this)
        try {
            ServiceCompat.startForeground(this, AVISO, n ?: vacia(this), if (android.os.Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0)
        } catch (e: Exception) { /* con la app detrás no siempre deja: el archivo sigue igual */ }
        vivo = this
        if (n == null) para()
        return START_NOT_STICKY
    }

    private fun para() { vivo = null; ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE); stopSelf() }
    override fun onDestroy() { if (vivo === this) vivo = null; super.onDestroy() }

    companion object {
        private const val AVISO = 2
        private var vivo: TrasladoService? = null

        private fun vacia(c: Context): Notification { Avisos.canales(); return NotificationCompat.Builder(c, Avisos.CANAL_ARCHIVOS).setSmallIcon(R.drawable.ic_archivo).setContentTitle("Archivo enviado").build() }

        private fun notificacion(c: Context): Notification? {
            val l = Archivos.todos(); val t = l.firstOrNull() ?: return null
            Avisos.canales()
            val ver = PendingIntent.getActivity(c, 0, Intent(c, if (t.local) MainActivity::class.java else AparatosActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            val no = PendingIntent.getService(c, t.aid.hashCode(), Intent(c, TrasladoService::class.java).putExtra("cancela", t.aid), PendingIntent.FLAG_IMMUTABLE)
            return NotificationCompat.Builder(c, Avisos.CANAL_ARCHIVOS).setSmallIcon(R.drawable.ic_archivo)
                .setContentTitle(if (t.local) "Descargando ${t.nombre}" else if (t.entra) "Recibiendo ${t.nombre}" else "Enviando ${t.nombre}")
                .setContentText("${t.tanto} % · ${t.conNombre}" + if (l.size > 1) " · ${l.size - 1} más" else "")
                .setProgress(100, t.tanto, false).setOngoing(true).setOnlyAlertOnce(true).setContentIntent(ver).addAction(0, "Cancelar", no).build()
        }

        /** Hilo principal: pone, cambia o quita la notificación según lo que haya en camino. */
        fun alDia(c: Context) {
            val v = vivo
            if (Archivos.hayAlgo()) {
                if (v == null) { if (Enlace.alFrente) try { ContextCompat.startForegroundService(c, Intent(c, TrasladoService::class.java)) } catch (e: Exception) {} }
                else notificacion(c)?.let { (c.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager).notify(AVISO, it) }
            } else v?.para()
        }
    }
}
