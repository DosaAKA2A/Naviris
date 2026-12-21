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
    private val habia = HashMap<String, Set<String>>()
    private fun nombres(u: String) = CookieManager.getInstance().getCookie(u)?.split(';')?.map { it.substringBefore('=').trim() }?.toSet() ?: emptySet()
    fun entraEn(origen: String) { if (!conPerfil && origen !in habia) habia[origen] = nombres(origen) }

    /** Se cerró la última: no queda nada. */
    fun acabo() {
        perfil?.let { p ->
            try { p.cookieManager.removeAllCookies(null); p.webStorage.deleteAllData(); p.geolocationPermissions.clearAll() } catch (e: Exception) {}
            perfil = null
        }
        for ((o, antes) in habia) {
            borraGalletas(o, nombres(o) - antes)
            // Si la web no tenía nada tuyo antes, fuera también lo que haya guardado por dentro
            if (antes.isEmpty()) WebStorage.getInstance().deleteOrigin(o)
        }
        habia.clear()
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
