package com.estudiodeiris.naviris

import android.webkit.CookieManager
import android.webkit.WebStorage
import android.webkit.WebView
import androidx.webkit.Profile
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * Pestañas privadas. Con un WebView de hace poco van en un perfil aparte: ni ven tus sesiones ni
 * dejan nada, y el perfil se tira al cerrar la última. Con uno viejo no hay perfiles: se apunta
 * qué tenía cada web antes de entrar y, al cerrar, se borra lo que haya puesto la pestaña privada.
 */
internal object Privadas {
    val conPerfil by lazy { WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE) }
    private const val NOMBRE = "privada-"
    private var perfil: Profile? = null
    private lateinit var ctx: android.content.Context
    fun iniciar(c: android.content.Context) { ctx = c.applicationContext }

    /** Antes de usar el WebView para nada. */
    fun prepara(w: WebView) {
        if (!conPerfil) return
        val p = perfil ?: ProfileStore.getInstance().getOrCreateProfile(NOMBRE + System.currentTimeMillis()).also { perfil = it }
        WebViewCompat.setProfile(w, p.name)
    }

    /** Las galletas de esa pestaña (las privadas tienen las suyas). */
    fun galletas(privada: Boolean): CookieManager = (if (privada) perfil?.cookieManager else null) ?: CookieManager.getInstance()
    fun trabajadores() = perfil?.serviceWorkerController

    // Sin perfiles: origen → nombres de las galletas que ya estaban
    private val habia = java.util.concurrent.ConcurrentHashMap<String, Set<String>>()
    private val nuevas = java.util.Collections.synchronizedSet(LinkedHashSet<String>()) // webs en las que no habías estado nunca: se pueden vaciar enteras
    private fun nombres(u: String) = CookieManager.getInstance().getCookie(u)?.split(';')?.map { it.substringBefore('=').trim() }?.toSet() ?: emptySet()

    /** Antes de pedirle nada a una web desde una privada (hilo de red): apunta lo que ya tenía. */
    fun entraEn(origen: String, pagina: Boolean) {
        if (conPerfil) return
        val antes = habia[origen] ?: nombres(origen).also { habia[origen] = it }
        if (pagina && antes.isEmpty() && nuevas.size < 40 && !Historial.conocido(android.net.Uri.parse(origen).host)) nuevas.add(origen)
    }

    /** Se cerró la última: no queda nada. */
    fun acabo() {
        perfil?.let { p ->
            try { p.cookieManager.removeAllCookies(null); p.webStorage.deleteAllData(); p.geolocationPermissions.clearAll() } catch (e: Exception) {}
            perfil = null
        }
        for ((o, antes) in habia.toMap()) {
            borraGalletas(o, nombres(o) - antes)
            if (o in nuevas) WebStorage.getInstance().deleteOrigin(o)
        }
        habia.clear()
        vacia(nuevas.toList()); nuevas.clear()
    }

    /** Lo que una web guarda por dentro solo se borra desde ella: una página vacía con su dirección y a la siguiente. */
    private fun vacia(origenes: List<String>) {
        if (origenes.isEmpty()) return
        val w = WebView(ctx); w.settings.javaScriptEnabled = true; w.settings.domStorageEnabled = true
        val reloj = android.os.Handler(android.os.Looper.getMainLooper()) // el de la vista no corre: no está en pantalla
        fun va(i: Int) {
            if (i >= origenes.size) { w.destroy(); return }
            w.loadDataWithBaseURL(origenes[i] + "/", "<title>.</title>", "text/html", "utf-8", null)
            reloj.postDelayed({ w.evaluateJavascript(OlvidarSitio.VACIAR) { reloj.postDelayed({ va(i + 1) }, 150) } }, 250)
        }
        va(0)
    }

    fun borraGalletas(origen: String, cuales: Set<String>? = null, cm: CookieManager = CookieManager.getInstance()) {
        val host = Protocolo.sitio(origen).let { if (origen.contains("://www.")) "www.$it" else it }
        val dominios = ArrayList<String?>().apply { add(null); var h = host; while (h.contains('.')) { add(h); h = h.substringAfter('.') } }
        val lista = cuales ?: cm.getCookie(origen)?.split(';')?.map { it.substringBefore('=').trim() }?.toSet() ?: return
        for (n in lista) for (d in dominios) for (r in listOf("", "; Secure"))
            cm.setCookie(origen, "$n=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/" + (if (d != null) "; Domain=$d" else "") + r)
        cm.flush()
    }

    /** Los perfiles de otras veces (la app se cerró de golpe): se borran al arrancar, sin prisa. */
    fun limpiaViejos() {
        if (!conPerfil) return
        try { val s = ProfileStore.getInstance(); s.allProfileNames.filter { it.startsWith(NOMBRE) && it != perfil?.name }.forEach { try { s.deleteProfile(it) } catch (e: Exception) { /* aún en uso */ } } } catch (e: Exception) {}
    }
}
