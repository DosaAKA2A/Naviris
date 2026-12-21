package com.estudiodeiris.naviris

import android.graphics.Bitmap
import android.os.Bundle
import androidx.webkit.ScriptHandler
import java.util.concurrent.atomic.AtomicInteger

/** Una ventana que abrió una web y aún no se sabe si es publicidad (ver MainActivity.onCreateWindow). */
internal class Pendiente(val abre: Tab, val enlace: String?, val tocoEnlace: Boolean, val permitido: Boolean)

/** Un video que venía de otro aparato: por dónde seguir y hasta cuándo intentarlo. */
internal class Seguir(val pos: Double, var hasta: Long) { var veces = 0; var va = false }

/**
 * Una pestaña. Su WebView se crea la primera vez que hace falta: las dormidas y las que se
 * recuperan al abrir la app no gastan nada hasta que se miran.
 */
internal class Tab(val privada: Boolean, private val crear: (Tab) -> NavWebView) {
    val id: String = "m" + siguiente++
    /** El WebView, si ya existe. Para recorrer todas las pestañas sin despertar a ninguna. */
    var vista: NavWebView? = null
    val web: NavWebView get() = vista ?: crear(this)
    var title: String = "Nueva pestaña"
    var desktopMode = false
    /** Dormida: su página se guardó y se cerró para ahorrar memoria y batería. */
    var dormida = false
    var estado: Bundle? = null
    var urlDormida: String? = null
    var ultimoUso = System.currentTimeMillis()
    val bloqueados = AtomicInteger(0)
    @Volatile var hostPagina = ""
    @Volatile var urlPagina = ""
    /** El bloqueador está apagado en esta web (lista blanca de la cuenta). */
    @Volatile var sinBloqueo = false
    /** Script de lo cosmético genérico (en todas las webs) y los de cada sitio: origen → script. */
    var scriptGeneral: ScriptHandler? = null
    val sitios = LinkedHashMap<String, ScriptHandler?>()
    var miniatura: Bitmap? = null
    var pendiente: Pendiente? = null
    /** La web no se desplaza ella misma (apps tipo WhatsApp): sin tirar para recargar. */
    var sinTirar = false
    var seguir: Seguir? = null
    /** Web peligrosa que se paró antes de cargarla (se enseña el aviso encima). */
    var peligro: Parada? = null
    /** Dirección http que se está probando en https: si falla, se vuelve a esta. */
    @Volatile var enPruebaHttps: String? = null

    val url: String? get() = if (dormida) urlDormida else vista?.url

    class Parada(val url: String, val que: Peligros.Peligro)
    private companion object { var siguiente = 1 }
}
