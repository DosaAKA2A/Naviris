package com.estudiodeiris.naviris

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * SOLO en la compilación de pruebas: los servidores se pueden cambiar por unos del PC.
 *   adb shell am broadcast -n com.estudiodeiris.cobalt.debug/com.estudiodeiris.naviris.PruebasReceiver \
 *     --es enlace http://10.0.2.2:8799 --es cuenta http://10.0.2.2:8798
 */
object Servidores {
    var cuenta = "http://10.0.2.2:8798"; private set
    var enlace = "http://10.0.2.2:8799"; private set
    /** --es ver si: deja hacer capturas de las pestañas privadas. */
    var verPrivadas = false; private set
    fun iniciar(ctx: Context) {
        val p = ctx.getSharedPreferences("servidores", Context.MODE_PRIVATE)
        cuenta = p.getString("cuenta", cuenta)!!; enlace = p.getString("enlace", enlace)!!; verPrivadas = p.getString("ver", "") == "si"
    }
}

class PruebasReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        val e = c.getSharedPreferences("servidores", Context.MODE_PRIVATE).edit()
        for (k in listOf("cuenta", "enlace", "ver")) i.getStringExtra(k)?.let { e.putString(k, it) }
        e.commit()
        // --es copia "texto": al portapapeles, que por adb no se puede
        i.getStringExtra("copia")?.let { (c.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("prueba", it)) }
    }
}
