package com.estudiodeiris.naviris

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/**
 * Lo que llega de tus otros aparatos: con Naviris delante se ve dentro de la app; si no, como
 * notificación. Un archivo nunca se abre solo: hay que tocarlo.
 */
object Avisos {
    /** La pantalla que está delante y sabe enseñar avisos (MainActivity o «Mis aparatos»). */
    interface Pantalla {
        fun aviso(texto: String, boton: String?, alTocar: (() -> Unit)?)
        /** true si la abre ya (el navegador está a la vista). */
        fun abreRecibida(u: String, titulo: String, pos: Double?, de: String): Boolean
    }

    private lateinit var app: Context
    private val main = Handler(Looper.getMainLooper())
    var pantalla: Pantalla? = null
    private const val CANAL = "recibido"
    const val CANAL_ARCHIVOS = "archivos"
    private var siguiente = 100

    fun iniciar(c: Context) { app = c.applicationContext }

    fun canales() {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = app.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CANAL, "De tu ordenador", NotificationManager.IMPORTANCE_DEFAULT).apply { description = "Páginas, textos y archivos que te envías" })
        nm.createNotificationChannel(NotificationChannel(CANAL_ARCHIVOS, "Archivos en camino", NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel(SonidoService.CANAL, "Sonido", NotificationManager.IMPORTANCE_LOW).apply { description = "Los controles de lo que suena"; setShowBadge(false) })
    }

    fun breve(t: String) { main.post { Toast.makeText(app, t, Toast.LENGTH_LONG).show() } }

    fun copia(t: String) {
        try { (app.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Naviris", t)) } catch (e: Exception) {}
        if (Build.VERSION.SDK_INT < 33) breve("Copiado") // Android 13 ya lo enseña él
    }

    // ---------- Páginas ----------

    fun enlace(u: String, t: String, de: String) {
        if (pantalla?.abreRecibida(u, t, null, de) == true) return
        notifica("Página de $de", t, abrir(u, null))
        if (Enlace.alFrente) pantalla?.aviso("Página de $de", "Abrir") { app.startActivity(irA(u, null)) }
    }

    fun seguir(u: String, t: String, pos: Double, de: String) {
        if (pantalla?.abreRecibida(u, t, pos, de) == true) return
        if (Enlace.alFrente) { app.startActivity(irA(u, pos)); return } // lo pediste desde «Mis aparatos»
        notifica("Seguir viendo aquí", t.ifEmpty { u }, abrir(u, pos))
    }

    private fun irA(u: String, pos: Double?) = Intent(app, MainActivity::class.java).setAction(MainActivity.ABRIR).putExtra("u", u)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).apply { if (pos != null) putExtra("pos", pos) }
    private fun abrir(u: String, pos: Double?) = PendingIntent.getActivity(app, siguiente, irA(u, pos), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    // ---------- Texto ----------

    fun texto(x: String, de: String) {
        val p = pantalla
        if (Enlace.alFrente && p != null) { p.aviso("Texto de $de: ${x.take(60)}", "Copiar") { copia(x) }; return }
        // Un texto largo no cabe en la notificación (ni en el intent): se copia desde Recibido
        val copiar = PendingIntent.getBroadcast(app, siguiente, Intent(app, CopiarReceiver::class.java).putExtra("x", x.take(8000)), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        notifica("Texto de $de", x.take(300), aparatos(), if (x.length <= 8000) copiar else null)
    }

    private fun aparatos() = PendingIntent.getActivity(app, siguiente, Intent(app, AparatosActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    class CopiarReceiver : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) { copia(i.getStringExtra("x") ?: return); breve("Texto copiado") }
    }

    // ---------- Archivos ----------

    fun empiezaArchivo(t: Traslado) { if (Enlace.alFrente) pantalla?.aviso("Recibiendo ${t.nombre}", "Ver") { app.startActivity(Intent(app, AparatosActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } }

    fun llegoArchivo(t: Traslado, uri: Uri) {
        val p = pantalla
        if (Enlace.alFrente && p != null) p.aviso("${t.nombre} está en Descargas", "Abrir") { abreArchivo(app, uri, t.nombre) }
        else notifica(if (t.local) "Video descargado" else "Archivo de ${t.conNombre}", "${t.nombre} · ${Protocolo.tamano(t.tam)}", PendingIntent.getActivity(app, siguiente, verArchivo(uri, t.nombre), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    }

    fun falloArchivo(t: Traslado, motivo: String) {
        val p = pantalla
        if (Enlace.alFrente && p != null) p.aviso("${t.nombre}: ${motivo.replaceFirstChar { it.lowercase() }}", null, null)
        else notifica("No llegó ${t.nombre}", motivo, aparatos())
    }

    private fun verArchivo(uri: Uri, nombre: String): Intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, Archivos.mime(nombre))
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)

    fun abreArchivo(c: Context, uri: Uri, nombre: String) {
        try { c.startActivity(verArchivo(uri, nombre)) } catch (e: Exception) { breve("No hay ninguna app para abrirlo. Está en Descargas") }
    }

    // ---------- Notificación ----------

    fun permitidas() = Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(app, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun notifica(titulo: String, texto: String, tocar: PendingIntent, copiar: PendingIntent? = null) {
        if (!permitidas()) return // queda en Recibido, dentro de «Mis aparatos»
        canales()
        val n = NotificationCompat.Builder(app, CANAL).setSmallIcon(R.drawable.ic_aparatos).setContentTitle(titulo).setContentText(texto)
            .setStyle(NotificationCompat.BigTextStyle().bigText(texto)).setContentIntent(tocar).setAutoCancel(true)
            .apply { if (copiar != null) addAction(0, "Copiar", copiar) }.build()
        try { NotificationManagerCompat.from(app).notify(siguiente++, n) } catch (e: SecurityException) { /* sin permiso */ }
    }
}
