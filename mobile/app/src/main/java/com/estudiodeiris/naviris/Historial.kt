package com.estudiodeiris.naviris

import android.content.SharedPreferences
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/** El historial y las sugerencias de la barra: se leen, juntan y guardan fuera del hilo de la pantalla. */
internal object Historial {
    class Visita(val url: String, val titulo: String)

    private const val CLAVE = "history" // el nombre de siempre: conserva lo de versiones anteriores
    private const val MAX = 300
    private lateinit var prefs: SharedPreferences
    private val hilo = Executors.newSingleThreadExecutor()
    private var lista: ArrayList<Visita>? = null // solo en su hilo

    /** «título\ndirección» de marcadores e historial, para la barra. */
    @Volatile var sugeridas: List<String> = emptyList(); private set

    fun iniciar(p: SharedPreferences) { prefs = p; renueva() }

    private fun lee(): ArrayList<Visita> = lista ?: ArrayList<Visita>().also { l ->
        try {
            val a = JSONArray(prefs.getString(CLAVE, "[]"))
            for (i in 0 until a.length()) a.optJSONObject(i)?.let { o -> o.optString("url").takeIf { it.isNotBlank() }?.let { u -> l.add(Visita(u, o.optString("title").ifBlank { u })) } }
        } catch (e: Exception) { /* estropeado: empieza de cero */ }
        lista = l
    }
    private fun guarda() {
        val a = JSONArray(); lee().forEach { a.put(JSONObject().put("url", it.url).put("title", it.titulo)) }
        prefs.edit().putString(CLAVE, a.toString()).apply()
    }
    private fun junta() {
        val s = LinkedHashSet<String>()
        for ((t, u, _) in Cuenta.enlaces()) s.add("★ ${t.ifBlank { Uri.parse(u).host ?: u }}\n$u")
        lee().forEach { s.add("${it.titulo}\n${it.url}") }
        sugeridas = s.toList()
    }

    fun renueva() = hilo.execute { junta() }

    fun apunta(url: String?, titulo: String?) {
        if (url.isNullOrBlank() || !url.startsWith("http")) return
        hilo.execute {
            val l = lee()
            if (l.firstOrNull()?.url == url) return@execute
            l.add(0, Visita(url, titulo?.ifBlank { null } ?: url)); while (l.size > MAX) l.removeAt(l.size - 1)
            guarda(); junta()
        }
    }

    fun todo(fin: (List<Visita>) -> Unit) = hilo.execute { val l = lee().toList(); android.os.Handler(android.os.Looper.getMainLooper()).post { fin(l) } }
    /** Las webs en las que ya se ha estado (visitas y marcadores), sin salir de memoria. */
    fun conocido(host: String?) = host != null && sugeridas.any { esDe(Uri.parse(it.substringAfterLast('\n')).host, Protocolo.sitio("https://$host")) }
    fun borra() = hilo.execute { lee().clear(); prefs.edit().remove(CLAVE).apply(); junta() }
    fun borraSitio(host: String) = hilo.execute { if (lee().removeAll { esDe(Uri.parse(it.url).host, host) }) { guarda(); junta() } }

    /** ¿[h] es ese sitio o algo de dentro de él? */
    fun esDe(h: String?, sitio: String): Boolean = h != null && (h == sitio || h.endsWith(".$sitio"))
}
