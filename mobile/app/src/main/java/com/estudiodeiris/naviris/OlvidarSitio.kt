package com.estudiodeiris.naviris

import android.content.SharedPreferences
import android.webkit.GeolocationPermissions
import android.webkit.WebStorage
import android.webkit.WebView
import androidx.webkit.WebStorageCompat
import androidx.webkit.WebViewFeature

/** «Olvidar este sitio»: fuera sus sesiones, lo que guardó, sus permisos y sus visitas. */
internal object OlvidarSitio {
    const val VACIAR = """(function(){try{localStorage.clear();sessionStorage.clear()}catch(e){}
try{indexedDB.databases&&indexedDB.databases().then(function(l){l.forEach(function(d){indexedDB.deleteDatabase(d.name)})})}catch(e){}
try{caches.keys().then(function(l){l.forEach(function(k){caches.delete(k)})})}catch(e){}
try{navigator.serviceWorker.getRegistrations().then(function(l){l.forEach(function(r){r.unregister()})})}catch(e){}})()"""

    /** [w] es una pestaña con esa web abierta. [fin] se llama cuando ya no queda nada. */
    fun hazlo(w: WebView, url: String, prefs: SharedPreferences, fin: () -> Unit) {
        val sitio = Protocolo.sitio(url)
        val origen = android.net.Uri.parse(url).let { "${it.scheme}://${it.encodedAuthority}" }
        fun deEse(clave: String) = Historial.esDe(clave.substringBefore('|'), sitio)
        prefs.edit()
            .putStringSet("permisosSitio", prefs.getStringSet("permisosSitio", emptySet())!!.filterNot(::deEse).toSet())
            .putStringSet("emergentes", prefs.getStringSet("emergentes", emptySet())!!.filterNot(::deEse).toSet()).apply()
        GeolocationPermissions.getInstance().clear(origen)
        Historial.borraSitio(sitio)
        // Lo que guarda la propia página se borra desde ella: vale para cualquier WebView
        w.evaluateJavascript(VACIAR) {
            Privadas.borraGalletas(origen)
            val almacen = WebStorage.getInstance()
            if (WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA)) try { WebStorageCompat.deleteBrowsingDataForSite(almacen, sitio) { fin() }; return@evaluateJavascript } catch (e: Exception) { /* por las buenas */ }
            almacen.getOrigins { m ->
                m?.keys?.map { it.toString() }?.filter { Historial.esDe(android.net.Uri.parse(it).host, sitio) }?.forEach { almacen.deleteOrigin(it) }
                almacen.deleteOrigin(origen)
                w.postDelayed({ fin() }, 400) // lo de dentro de la página va a su ritmo
            }
        }
    }
}
