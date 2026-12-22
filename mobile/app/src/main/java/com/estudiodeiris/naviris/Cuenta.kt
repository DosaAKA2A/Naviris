package com.estudiodeiris.naviris

import android.content.Context
import android.content.SharedPreferences
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * La cuenta Naviris en el móvil: la MISMA que el escritorio (src/renderer/cuenta.js), con
 * el mismo servidor y el mismo paquete de datos. Viajan entre el ordenador y el móvil:
 *  - los marcadores (con sus carpetas, en el formato del escritorio),
 *  - los accesos de la página de inicio,
 *  - el nombre, la foto y el fondo de la página de inicio,
 *  - los sitios con el bloqueador apagado (adblockWhitelist).
 * Nunca contraseñas, historial ni pestañas, igual que en el escritorio.
 *
 * El paquete lo comparten los dos: al subir, el móvil cambia SOLO lo suyo y deja intacto
 * todo lo demás (widgets, notas, ajustes del escritorio…).
 */
object Cuenta {
    private val API get() = Servidores.cuenta

    /** Los mismos accesos de fábrica que el escritorio (accesos.js). */
    private val ACCESOS_FABRICA = listOf(
        "YouTube" to "https://www.youtube.com", "Twitch" to "https://www.twitch.tv",
        "Discord" to "https://discord.com/app", "WhatsApp" to "https://web.whatsapp.com",
        "Crunchyroll" to "https://www.crunchyroll.com", "GitHub" to "https://github.com",
        "Gmail" to "https://mail.google.com", "Pinterest" to "https://www.pinterest.com"
    )

    private lateinit var prefs: SharedPreferences
    private val red = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    /** Se llama (en el hilo principal) cuando llega algo nuevo de la cuenta. */
    var alCambiar: (() -> Unit)? = null

    fun iniciar(ctx: Context) {
        prefs = ctx.getSharedPreferences("cobalt", Context.MODE_PRIVATE)
        migrarMarcadores()
        // Hasta la 3.1.2 la sesión se guardaba sin cifrar: pasa al llavero
        if (prefs.contains("cuentaToken")) red.execute { prefs.getString("cuentaToken", null)?.let { guardaToken(it) } }
    }

    val email: String? get() = prefs.getString("cuentaEmail", null)
    @Volatile private var tokenEnMemoria: String? = null
    /** La sesión, del llavero. Fuera del hilo principal la primera vez. */
    val token: String? get() = tokenEnMemoria ?: (prefs.getString("cuentaToken", null) ?: if (sesion) Llavero.lee("cuentaToken") else null)?.also { tokenEnMemoria = it }
    val sesion: Boolean get() = prefs.getBoolean("cuentaHay", false) || prefs.contains("cuentaToken")

    private fun guardaToken(t: String) {
        tokenEnMemoria = t
        // Si el llavero falla (pasa en algún móvil), se queda como antes: mejor eso que perder la sesión
        val e = prefs.edit().putBoolean("cuentaHay", true)
        if (Llavero.pon("cuentaToken", t)) e.remove("cuentaToken") else e.putString("cuentaToken", t)
        e.apply()
    }

    private fun quitaToken() {
        tokenEnMemoria = null
        prefs.edit().remove("cuentaToken").remove("cuentaHay").apply()
        red.execute { if (!sesion) Llavero.pon("cuentaToken", null) }
    }
    val foto: String? get() = prefs.getString("cuentaFoto", null)
    val ultimaSync: Long get() = prefs.getLong("syncStamp", 0L)

    /** Con qué nombre se te llama: el tuyo o la parte del correo. */
    val nombre: String get() = prefs.getString("cuentaNombre", "")!!.ifBlank { email?.substringBefore('@') ?: "" }

    // ---------------- Marcadores (formato del escritorio) ----------------

    /** Los de antes eran un conjunto de direcciones: pasan al formato del escritorio. */
    private fun migrarMarcadores() {
        if (prefs.contains("marcadores2")) return
        val viejos = prefs.getStringSet("bookmarks", emptySet())!!
        val arr = JSONArray()
        for (u in viejos) arr.put(JSONObject().put("type", "link").put("title", android.net.Uri.parse(u).host ?: u).put("url", u))
        prefs.edit().putString("marcadores2", arr.toString()).apply()
    }

    fun marcadores(): JSONArray = try { JSONArray(prefs.getString("marcadores2", "[]")) } catch (e: Exception) { JSONArray() }

    /** Todos los enlaces, también los de dentro de carpetas: (título, dirección, carpeta). */
    fun enlaces(): List<Triple<String, String, String?>> {
        val out = ArrayList<Triple<String, String, String?>>()
        val arr = marcadores()
        for (i in 0 until arr.length()) {
            val it = arr.optJSONObject(i) ?: continue
            if (it.optString("type") == "folder") {
                val ch = it.optJSONArray("children") ?: continue
                for (j in 0 until ch.length()) ch.optJSONObject(j)?.let { c -> out.add(Triple(c.optString("title"), c.optString("url"), it.optString("name"))) }
            } else out.add(Triple(it.optString("title"), it.optString("url"), null))
        }
        return out.filter { it.second.isNotBlank() }
    }

    fun tieneMarcador(url: String) = enlaces().any { it.second == url }

    fun anadirMarcador(titulo: String, url: String) {
        if (tieneMarcador(url)) return
        val arr = marcadores().put(JSONObject().put("type", "link").put("title", titulo.ifBlank { url }).put("url", url))
        guardarMarcadores(arr)
    }

    fun quitarMarcador(url: String) {
        val arr = marcadores()
        val out = JSONArray()
        for (i in 0 until arr.length()) {
            val it = arr.optJSONObject(i) ?: continue
            if (it.optString("type") == "folder") {
                val ch = it.optJSONArray("children") ?: JSONArray()
                val keep = JSONArray()
                for (j in 0 until ch.length()) ch.optJSONObject(j)?.let { c -> if (c.optString("url") != url) keep.put(c) }
                out.put(it.put("children", keep))
            } else if (it.optString("url") != url) out.put(it)
        }
        guardarMarcadores(out)
    }

    private fun guardarMarcadores(arr: JSONArray) {
        prefs.edit().putString("marcadores2", arr.toString()).apply()
        subirLuego()
    }

    // ---------------- Accesos de la página de inicio ----------------

    fun accesos(): JSONArray = try {
        sinIris(JSONArray(prefs.getString("accesos", null) ?: throw Exception()))
    } catch (e: Exception) {
        JSONArray().also { a -> ACCESOS_FABRICA.forEach { a.put(JSONObject().put("name", it.first).put("url", it.second)) } }
    }

    /** Fuera el acceso de fábrica a iris.it.com (caducado): la cuenta aún puede traerlo. Como en migra-claves.js. */
    private fun sinIris(a: JSONArray) = JSONArray().also { r ->
        for (i in 0 until a.length()) {
            val o = a.optJSONObject(i)
            if (o?.optString("name") != "IRIS" || o.optString("url").trimEnd('/') != "https://iris.it.com") r.put(a.get(i))
        }
    }

    fun guardarAccesos(arr: JSONArray) {
        prefs.edit().putString("accesos", arr.toString()).apply()
        subirLuego()
    }

    // ---------------- Fondo y lista blanca ----------------

    /** El fondo del hub del escritorio para este modo (claro u oscuro), si se puede pintar aquí. */
    fun fondo(oscuro: Boolean): String? {
        val bgs = try { JSONObject(prefs.getString("fondosHub", "{}")) } catch (e: Exception) { JSONObject() }
        val orden = if (oscuro) listOf("mono", "oscuro") else listOf("claro", "rosa")
        for (k in orden) {
            val v = bgs.optString(k)
            // Solo fotos incrustadas: los degradados son los del tema del ordenador (en el móvil
            // se veían negros) y una ruta del ordenador no existe aquí
            if (v.startsWith("data:image") || v.startsWith("url(\"data:image") || v.startsWith("url(data:image")) return v
        }
        return null
    }

    /** Sitios con el bloqueador apagado (los mismos que en el escritorio). */
    // Se mira en cada petición de cada web: se guarda leída y se vuelve a leer solo si cambia
    @Volatile private var lbTexto: String? = null
    @Volatile private var lbSet: Set<String> = emptySet()
    fun listaBlanca(): Set<String> {
        val t = prefs.getString("listaBlanca", "[]") ?: "[]"
        if (t == lbTexto) return lbSet
        val s = try { val a = JSONArray(t); (0 until a.length()).map { a.optString(it) }.toHashSet() } catch (e: Exception) { emptySet<String>() }
        lbSet = s; lbTexto = t
        return s
    }

    fun bloqueadorApagadoEn(host: String): Boolean {
        val h = host.lowercase().removePrefix("www.")
        return listaBlanca().any { d -> h == d || h.endsWith(".$d") }
    }

    fun cambiarListaBlanca(host: String, apagar: Boolean) {
        val d = host.lowercase().removePrefix("www.")
        val s = listaBlanca().toMutableSet()
        if (apagar) s.add(d) else s.removeAll { d == it || d.endsWith(".$it") }
        prefs.edit().putString("listaBlanca", JSONArray(s.toList()).toString()).apply()
        subirLuego()
    }

    // ---------------- Servidor ----------------

    private fun peticion(ruta: String, metodo: String = "GET", cuerpo: String? = null): JSONObject = try {
        val c = URL(API + ruta).openConnection() as HttpURLConnection
        c.requestMethod = metodo
        c.connectTimeout = 12000; c.readTimeout = 20000
        c.setRequestProperty("Content-Type", "application/json")
        token?.let { c.setRequestProperty("Authorization", "Bearer $it") }
        if (cuerpo != null) { c.doOutput = true; c.outputStream.use { it.write(cuerpo.toByteArray()) } }
        val st = if (c.responseCode in 200..299) c.inputStream else c.errorStream
        val t = st?.bufferedReader()?.readText() ?: "{}"
        c.disconnect()
        JSONObject(t)
    } catch (e: Exception) { JSONObject().put("ok", false).put("error", "Sin conexión con el servidor de cuentas") }

    private fun caducada(r: JSONObject): Boolean {
        if (r.optString("error").contains("Sesión caducada")) {
            quitaToken(); main.post { alCambiar?.invoke() }; return true
        }
        return false
    }

    /** Entrar o crear la cuenta. [fin] recibe null si fue bien o el motivo si no (en el hilo principal). */
    fun entrar(correo: String, clave: String, crear: Boolean, fin: (String?) -> Unit) {
        red.execute {
            val r = peticion(if (crear) "/register" else "/login", "POST",
                JSONObject().put("email", correo.trim()).put("password", clave).toString())
            if (!r.optBoolean("ok")) { main.post { fin(r.optString("error").ifBlank { "No se pudo entrar" }) }; return@execute }
            entra(r.optString("email"), r.optString("token"))
            main.post { alCambiar?.invoke(); fin(null) }
        }
    }

    /** En el hilo de red, con la sesión ya buena. */
    private fun entra(correo: String, t: String) {
        // Si es OTRA cuenta, la foto y el nombre de la de antes no valen
        if (!correo.equals(email, true)) prefs.edit().remove("cuentaFoto").remove("cuentaNombre").apply()
        prefs.edit().putString("cuentaEmail", correo).putLong("syncStamp", 0L).apply()
        guardaToken(t)
        // Al entrar: si la cuenta ya tiene datos se juntan con los de aquí; si está vacía, se sube lo de aquí
        val s = peticion("/sync")
        if (s.optBoolean("ok") && s.opt("data") is JSONObject) {
            aplicar(s.getJSONObject("data"), juntar = true)
            prefs.edit().putLong("syncStamp", s.optLong("updatedAt")).apply()
        }
        subirAhora()
        bajarFoto()
    }

    /** Entra con la sesión que dio el QR del ordenador (ver Enlace). No es del hilo principal. */
    fun entrarConSesion(correo: String, t: String) {
        val vieja = token
        // La sesión queda puesta ya, para que Enlace conecte; los marcadores y demás van por su lado
        prefs.edit().putBoolean("cuentaHay", true).apply()
        tokenEnMemoria = t
        red.execute {
            entra(correo, t)
            if (vieja != null && vieja != t) cierraEnServidor(vieja)
            main.post { alCambiar?.invoke() }
        }
    }

    fun salir() {
        val t = tokenEnMemoria
        Enlace.alSalir()
        red.execute { (t ?: token)?.let { cierraEnServidor(it) }; main.post { salirAqui() } }
        prefs.edit().remove("cuentaFoto").remove("cuentaNombre").putLong("syncStamp", 0L).apply()
    }

    /** Olvida la sesión en este móvil (la quitaron desde otro aparato). */
    fun salirAqui() {
        quitaToken()
        prefs.edit().remove("cuentaFoto").remove("cuentaNombre").putLong("syncStamp", 0L).apply()
        alCambiar?.invoke()
    }

    fun cierraEnServidor(t: String) {
        red.execute {
            try {
                val c = URL("$API/logout").openConnection() as HttpURLConnection
                c.connectTimeout = 8000; c.readTimeout = 8000
                c.requestMethod = "POST"; c.setRequestProperty("Authorization", "Bearer $t"); c.responseCode; c.disconnect()
            } catch (e: Exception) {}
        }
    }

    /** Baja lo de la cuenta si es más nuevo que lo que hay aquí (al abrir y al volver a la app). */
    fun bajar() {
        if (!sesion) return
        red.execute {
            val s = peticion("/sync")
            if (caducada(s) || !s.optBoolean("ok")) return@execute
            val upd = s.optLong("updatedAt")
            if (s.opt("data") is JSONObject && upd > ultimaSync) {
                aplicar(s.getJSONObject("data"), juntar = false)
                prefs.edit().putLong("syncStamp", upd).apply()
                main.post { alCambiar?.invoke() }
            }
            if (foto == null) bajarFoto()
        }
    }

    private fun bajarFoto() {
        val r = peticion("/avatar")
        if (r.optBoolean("ok")) {
            val img = r.optString("img").takeIf { it.startsWith("data:image") }
            prefs.edit().putString("cuentaFoto", img).apply()
            main.post { alCambiar?.invoke() }
        }
    }

    /** Lo que llega de la cuenta. [juntar] = al entrar: los marcadores de aquí que no estén allí se quedan. */
    private fun aplicar(d: JSONObject, juntar: Boolean) {
        val e = prefs.edit()
        (d.opt("bookmarks") as? JSONArray)?.let { remotos ->
            if (juntar) {
                val urls = HashSet<String>()
                fun recoge(a: JSONArray) { for (i in 0 until a.length()) a.optJSONObject(i)?.let { o -> if (o.optString("type") == "folder") o.optJSONArray("children")?.let { recoge(it) } else urls.add(o.optString("url")) } }
                recoge(remotos)
                for ((t, u, _) in enlaces()) if (u !in urls) remotos.put(JSONObject().put("type", "link").put("title", t).put("url", u))
            }
            e.putString("marcadores2", remotos.toString())
        }
        (d.opt("dials") as? JSONArray)?.let { e.putString("accesos", it.toString()) }
        if (d.has("nombre")) e.putString("cuentaNombre", d.optString("nombre").trim().take(24))
        (d.opt("hubBgs") as? JSONObject)?.let { e.putString("fondosHub", it.toString()) }
            ?: d.optString("hubBg").takeIf { it.isNotBlank() }?.let { e.putString("fondosHub", JSONObject().put("mono", it).toString()) }
        (d.optJSONObject("settings")?.opt("adblockWhitelist") as? JSONArray)?.let { e.putString("listaBlanca", it.toString()) }
        e.apply()
    }

    private val subir = Runnable { red.execute { subirAhora() } }

    /** Sube los cambios de aquí al rato (varios cambios seguidos van en una sola subida). */
    fun subirLuego() {
        if (!sesion) return
        main.removeCallbacks(subir)
        main.postDelayed(subir, 2500)
    }

    /** En el hilo de red: coge el paquete de la cuenta, cambia SOLO lo del móvil y lo sube. */
    private fun subirAhora() {
        if (!sesion) return
        val s = peticion("/sync")
        if (caducada(s) || !s.optBoolean("ok")) return
        val d = (s.opt("data") as? JSONObject) ?: JSONObject().put("v", 1)
        d.put("bookmarks", marcadores())
        d.put("dials", accesos())
        val ajustes = d.optJSONObject("settings") ?: JSONObject()
        ajustes.put("adblockWhitelist", JSONArray(listaBlanca().toList()))
        d.put("settings", ajustes)
        val r = peticion("/sync", "PUT", JSONObject().put("data", d).toString())
        if (r.optBoolean("ok")) prefs.edit().putLong("syncStamp", r.optLong("updatedAt")).apply()
    }
}
