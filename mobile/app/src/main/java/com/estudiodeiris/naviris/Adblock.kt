package com.estudiodeiris.naviris

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/** Puente con el motor del bloqueador de Brave (mobile/motor-brave, en Rust). */
object MotorBrave {
    val cargado: Boolean = try { System.loadLibrary("motorbrave"); true } catch (e: Throwable) { false }
    external fun montar(rutas: Array<String>, mascaras: IntArray): Long
    external fun cargar(bin: ByteArray): Long
    external fun serializar(h: Long): ByteArray?
    external fun recursos(h: Long, json: String): Boolean
    external fun liberar(h: Long)
    external fun comprobar(h: Long, url: String, origen: String, tipo: String): String?
    external fun cosmetico(h: Long, url: String): String?
    external fun claseId(h: Long, clases: String, ids: String, excepciones: String): String?
}

/**
 * Bloqueador de anuncios del móvil, con el MISMO motor y las MISMAS listas que Naviris
 * de escritorio (src/adblock.js): el motor de Brave con las listas que Brave trae
 * activadas (EasyList, EasyPrivacy, las de uBlock Origin, las de Brave…), más la de
 * Peter Lowe y la de anuncios para móviles de AdGuard. Si el móvil está en español,
 * también las listas en español del catálogo de Brave. Se refrescan solas cada día.
 *
 * Además de bloquear peticiones, el motor da lo cosmético de cada página: el CSS que
 * esconde los huecos y los scriptlets de uBlock (los que desactivan los anuncios de
 * YouTube, las capas que abren publicidad al tocar, los antibloqueadores…).
 *
 * Las ventanas emergentes y las redirecciones de anuncios no las ve el motor (Brave las
 * para en el navegador): para eso están [bloquearEmergente] y [bloquearNavegacion], con
 * las reglas `$popup` de las listas y los servidores de anuncios de Peter Lowe y AdGuard.
 */
object Adblock {

    private const val CATALOGO = "https://raw.githubusercontent.com/brave/adblock-resources/master/filter_lists/list_catalog.json"
    /** Fuera, igual que en el escritorio (LISTAS_FUERA): la de avisos de cookies. */
    private val LISTAS_FUERA = setOf("AC023D22-AE88-4060-A978-4FEEEC4221693")
    /** Las que no son de Brave: id → url. Sin permisos especiales. */
    private val EXTRA = linkedMapOf(
        "peterlowe" to "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext",
        "adguardmovil" to "https://filters.adtidy.org/extension/ublock/filters/11.txt",
    )
    private const val REFRESCO_MS = 24 * 3600 * 1000L
    /** Sube si cambia cómo se monta el motor: el guardado deja de valer. */
    private const val VERSION_MOTOR = 1

    /** Hasta que el motor está montado (primer arranque sin conexión, por ejemplo): lo básico. */
    private val BASICOS = listOf(
        "doubleclick.net", "googlesyndication.com", "googleadservices.com", "adservice.google.com",
        "google-analytics.com", "googletagservices.com", "2mdn.net", "adnxs.com", "adsafeprotected.com",
        "amazon-adsystem.com", "criteo.com", "criteo.net", "taboola.com", "outbrain.com", "pubmatic.com",
        "rubiconproject.com", "openx.net", "scorecardresearch.com", "quantserve.com", "zedo.com",
        "popads.net", "propellerads.com", "adroll.com", "moatads.com", "adform.net", "smartadserver.com",
        "teads.tv", "exoclick.com", "doubleverify.com", "applovin.com", "mopub.com", "inmobi.com",
        "mgid.com", "revcontent.com", "casalemedia.com", "adsrvr.org", "hotjar.com", "mouseflow.com",
        "adsterra.com", "popcash.net", "hilltopads.net", "juicyads.com", "trafficjunky.net", "clickadu.com"
    )

    @Volatile private var h: Long = 0
    @Volatile private var montando = false
    /** Hay motor guardado y se está cargando: las primeras peticiones esperan a que acabe. */
    @Volatile private var leyendo = false
    private val espera = Object()
    @Volatile private var hostsAnuncios: Set<String> = emptySet()
    @Volatile private var hostsEmergentes: Set<String> = emptySet()
    private val cacheCosmetico = ConcurrentHashMap<String, Cosmetico>()

    /** Reglas cargadas (aprox.: líneas de reglas de las listas). */
    @Volatile var reglas = 0
        private set
    val listo: Boolean get() = h != 0L

    /** Cuándo se bajaron las listas por última vez (0 = nunca). */
    fun actualizado(ctx: Context): Long = meta(ctx).optLong("bajadas", 0L)

    private fun dir(ctx: Context) = File(ctx.filesDir, "adblock2").apply { mkdirs() }
    private fun meta(ctx: Context): JSONObject = try { JSONObject(File(dir(ctx), "meta.json").readText()) } catch (e: Exception) { JSONObject() }

    /**
     * Carga el motor guardado (o lo monta) en segundo plano y, si las listas tienen más de un
     * día (o se pide), las baja otra vez y lo vuelve a montar. [alTerminar] se llama en el hilo
     * de fondo cada vez que hay motor nuevo.
     */
    fun iniciar(ctx: Context, forzar: Boolean = false, alTerminar: (() -> Unit)? = null) {
        if (montando || !MotorBrave.cargado) return
        montando = true
        val app = ctx.applicationContext
        File(app.filesDir, "adblock").takeIf { it.exists() }?.deleteRecursively() // las listas del motor de antes
        if (h == 0L && File(dir(app), "motor.bin").exists()) leyendo = true
        Thread {
            try {
                if (h == 0L) {
                    try { cargarGuardado(app) || montarDesdeListas(app) } finally { despertar() }
                    if (h != 0L) alTerminar?.invoke()
                }
                val m = meta(app)
                val viejas = System.currentTimeMillis() - m.optLong("bajadas", 0L) > REFRESCO_MS
                if (forzar || viejas || h == 0L) {
                    if (bajarListas(app) && montarDesdeListas(app)) alTerminar?.invoke()
                }
            } catch (e: Throwable) { /* sin red: se sigue con lo que hubiera */ }
            finally { montando = false; despertar() }
        }.start()
    }

    private fun despertar() { leyendo = false; synchronized(espera) { espera.notifyAll() } }

    private fun cargarGuardado(ctx: Context): Boolean {
        val d = dir(ctx)
        val m = meta(ctx)
        if (m.optInt("version") != VERSION_MOTOR) return false
        val bin = File(d, "motor.bin").takeIf { it.exists() }?.readBytes() ?: return false
        val nuevo = MotorBrave.cargar(bin)
        if (nuevo == 0L) return false
        ponerRecursos(ctx, nuevo)
        leerHosts(ctx)
        reglas = m.optInt("reglas")
        cambiar(nuevo)
        return true
    }

    private fun ponerRecursos(ctx: Context, motor: Long) {
        try {
            val json = ctx.assets.open("adblock/resources.json").bufferedReader().use { it.readText() }
            MotorBrave.recursos(motor, json)
        } catch (e: Exception) { /* sin scriptlets: el bloqueo de red sigue */ }
    }

    private fun cambiar(nuevo: Long) {
        val viejo = h
        h = nuevo
        cacheCosmetico.clear()
        // El viejo puede estar respondiendo a una petición en otro hilo: se libera más tarde
        if (viejo != 0L) Thread { try { Thread.sleep(10_000) } catch (e: Exception) {}; MotorBrave.liberar(viejo) }.start()
    }

    /** Baja el catálogo de Brave y todas las listas. true si hay listas para montar. */
    private fun bajarListas(ctx: Context): Boolean {
        val d = dir(ctx)
        val fuentes = ArrayList<Pair<String, Int>>() // url → máscara de permisos
        val idioma = Locale.getDefault().language
        try {
            val cat = JSONArray(bajarTexto(CATALOGO) ?: throw Exception("sin catálogo"))
            for (i in 0 until cat.length()) {
                val l = cat.getJSONObject(i)
                if (l.optString("uuid") in LISTAS_FUERA) continue
                val langs = l.optJSONArray("langs")
                val deMiIdioma = langs != null && (0 until langs.length()).any { langs.optString(it) == idioma }
                if (!l.optBoolean("default_enabled") && !deMiIdioma) continue
                // Las de otra plataforma, fuera (la de iOS, por ejemplo)
                val plat = l.optJSONArray("platforms")
                if (plat != null && plat.length() > 0 && (0 until plat.length()).none { plat.optString(it) == "ANDROID" }) continue
                val mascara = l.optInt("permission_mask", 0)
                val srcs = l.optJSONArray("sources") ?: continue
                for (j in 0 until srcs.length()) srcs.optJSONObject(j)?.optString("url")?.takeIf { it.isNotBlank() }?.let { fuentes.add(it to mascara) }
            }
        } catch (e: Exception) { /* sin catálogo: al menos las de fuera */ }
        for (u in EXTRA.values) fuentes.add(u to 0)
        val grupos = HashMap<Int, StringBuilder>()
        var ok = 0
        for ((url, mascara) in fuentes) {
            val t = bajarTexto(url) ?: continue
            // Una lista de verdad tiene muchas líneas: una página de error no vale
            if (t.length < 500) continue
            grupos.getOrPut(mascara) { StringBuilder() }.append(t).append('\n')
            ok++
        }
        if (ok == 0) return false
        File(d, "listas").deleteRecursively()
        val ld = File(d, "listas").apply { mkdirs() }
        for ((m, sb) in grupos) File(ld, "p$m.txt").writeText(sb.toString())
        val meta = meta(ctx).put("bajadas", System.currentTimeMillis()).put("listas", ok)
        File(d, "meta.json").writeText(meta.toString())
        return true
    }

    private fun bajarTexto(url: String): String? = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 15000; c.readTimeout = 45000
        c.setRequestProperty("User-Agent", "Naviris-Android")
        val t = if (c.responseCode in 200..299) c.inputStream.bufferedReader().readText() else null
        c.disconnect(); t
    } catch (e: Exception) { null }

    /** Monta el motor con las listas bajadas y lo guarda serializado para el próximo arranque. */
    private fun montarDesdeListas(ctx: Context): Boolean {
        val d = dir(ctx)
        val archivos = File(d, "listas").listFiles { f -> f.name.matches(Regex("p\\d+\\.txt")) }?.sortedBy { it.name } ?: return false
        if (archivos.isEmpty()) return false
        val mascaras = archivos.map { it.name.removePrefix("p").removeSuffix(".txt").toInt() }.toIntArray()
        val nuevo = MotorBrave.montar(archivos.map { it.path }.toTypedArray(), mascaras)
        if (nuevo == 0L) return false
        // Se guarda ANTES de poner los recursos: no van dentro (igual que en el escritorio)
        MotorBrave.serializar(nuevo)?.let { File(d, "motor.bin.tmp").writeBytes(it); File(d, "motor.bin.tmp").renameTo(File(d, "motor.bin")) }
        ponerRecursos(ctx, nuevo)
        val n = sacarHosts(ctx, archivos)
        reglas = n
        File(d, "meta.json").writeText(meta(ctx).put("version", VERSION_MOTOR).put("reglas", n).toString())
        cambiar(nuevo)
        return true
    }

    /**
     * De las listas salen dos tablas para lo que el motor no ve:
     *  - servidores de anuncios (las reglas `||dominio^` de Peter Lowe y de AdGuard móvil,
     *    y las de EasyList/uBlock sin condiciones): si una página manda ahí a la pestaña, es publicidad;
     *  - las reglas `$popup`: dominios que solo abren ventanas de anuncios.
     * Devuelve cuántas reglas hay en total.
     */
    private fun sacarHosts(ctx: Context, archivos: List<File>): Int {
        val anuncios = HashSet<String>()
        val emergentes = HashSet<String>()
        var n = 0
        val limpio = Regex("^\\|\\|([a-z0-9.-]+\\.[a-z0-9-]+)\\^\\|?$")
        val popup = Regex("^\\|\\|([a-z0-9.-]+\\.[a-z0-9-]+)\\^?\\$(.+)$")
        for (f in archivos) f.forEachLine { l0 ->
            val l = l0.trim()
            if (l.isEmpty() || l[0] == '!' || l[0] == '[') return@forEachLine
            n++
            limpio.find(l)?.let { anuncios.add(it.groupValues[1]); return@forEachLine }
            val p = popup.find(l) ?: return@forEachLine
            val ops = p.groupValues[2].split(',')
            if (ops.any { it == "popup" || it == "popunder" } && ops.none { it.startsWith("domain=") || it.startsWith("from=") })
                emergentes.add(p.groupValues[1])
        }
        // Lo que es de todos (CDN, redes sociales…) no se trata como servidor de anuncios al navegar
        for (x in listOf("google.com", "facebook.com", "twitter.com", "x.com", "amazonaws.com", "cloudfront.net", "googleapis.com", "github.io")) anuncios.remove(x)
        val d = dir(ctx)
        File(d, "hosts-anuncios.txt").writeText(anuncios.joinToString("\n"))
        File(d, "hosts-emergentes.txt").writeText(emergentes.joinToString("\n"))
        hostsAnuncios = anuncios; hostsEmergentes = emergentes
        return n
    }

    private fun leerHosts(ctx: Context) {
        val d = dir(ctx)
        hostsAnuncios = try { File(d, "hosts-anuncios.txt").readLines().toHashSet() } catch (e: Exception) { emptySet() }
        hostsEmergentes = try { File(d, "hosts-emergentes.txt").readLines().toHashSet() } catch (e: Exception) { emptySet() }
    }

    // ---------------- Consultas ----------------

    /** dominio «registrable» aproximado: ejemplo.com, ejemplo.com.pe, ejemplo.co.uk */
    fun base(host: String): String {
        val p = host.split('.')
        if (p.size <= 2) return host
        val n = if (p[p.size - 1].length == 2 && p[p.size - 2].length <= 3) 3 else 2
        return p.takeLast(n).joinToString(".")
    }

    private fun enLista(host: String, lista: Set<String>): Boolean {
        var x = host.lowercase()
        while (true) {
            if (lista.contains(x)) return true
            val i = x.indexOf('.')
            if (i < 0) return false
            x = x.substring(i + 1)
        }
    }

    private fun motorListo(): Long {
        var m = h
        // Recién abierta la app el motor tarda un momento en cargarse: las peticiones de ese
        // rato esperan (corren en hilos de fondo) en vez de colarse
        if (m == 0L && leyendo) {
            synchronized(espera) { if (h == 0L && leyendo) espera.wait(5000) }
            m = h
        }
        return m
    }

    /**
     * ¿Qué se hace con esta petición? null = dejarla pasar, "" = bloquearla,
     * "data:…" = sustituirla por ese recurso (las reglas `$redirect`, para que la web no se rompa).
     * [tipo] es el de Brave: script, image, stylesheet, xmlhttprequest, sub_frame, media, font, other…
     */
    fun comprobar(url: String, origen: String, tipo: String): String? {
        val m = motorListo()
        if (m == 0L) {
            val host = try { java.net.URI(url).host ?: "" } catch (e: Exception) { "" }
            return if (BASICOS.any { host == it || host.endsWith(".$it") }) "" else null
        }
        return MotorBrave.comprobar(m, url, origen, tipo)
    }

    /** ¿Esta navegación de la pestaña entera va a publicidad? (las webs que te mandan a un anuncio al tocar) */
    fun bloquearNavegacion(url: String, origen: String): Boolean {
        val host = try { java.net.URI(url).host ?: return false } catch (e: Exception) { return false }
        val hostOrigen = try { java.net.URI(origen).host ?: "" } catch (e: Exception) { "" }
        if (hostOrigen.isNotEmpty() && base(host) == base(hostOrigen)) return false
        if (enLista(host, hostsAnuncios) || enLista(host, hostsEmergentes)) return true
        val m = motorListo()
        if (m == 0L) return BASICOS.any { host == it || host.endsWith(".$it") }
        return MotorBrave.comprobar(m, url, origen, "document") == ""
    }

    /** ¿Esta ventana nueva es de publicidad? */
    fun bloquearEmergente(url: String, origen: String): Boolean = bloquearNavegacion(url, origen)

    class Cosmetico(val css: String, val script: String, val generichide: Boolean, val excepciones: String)
    private val VACIO = Cosmetico("", "", true, "[]")

    /** CSS de la página, scriptlets y excepciones (lo que el escritorio saca de urlCosmeticResources). */
    fun cosmetico(url: String): Cosmetico {
        val m = h
        if (m == 0L) return VACIO
        val host = try { java.net.URI(url).host ?: return VACIO } catch (e: Exception) { return VACIO }
        cacheCosmetico[host]?.let { return it }
        val r = try { JSONObject(MotorBrave.cosmetico(m, url) ?: return VACIO) } catch (e: Exception) { return VACIO }
        val sels = r.optJSONArray("css") ?: JSONArray()
        val css = StringBuilder()
        // De a 40 por regla: un selector que el WebView no entienda no tumba a los demás
        (0 until sels.length()).map { sels.optString(it) }.chunked(40).forEach { g -> css.append(g.joinToString(",")).append("{display:none!important}") }
        val s = r.optString("script")
        val script = if (s.isBlank()) "" else "(function () {\nconst scriptletGlobals = {};\n$s\n})();"
        val c = Cosmetico(css.toString(), script, r.optBoolean("generichide"), (r.optJSONArray("excepciones") ?: JSONArray()).toString())
        if (cacheCosmetico.size > 200) cacheCosmetico.clear()
        cacheCosmetico[host] = c
        return c
    }

    /** Selectores genéricos de clase/id que tocan a lo que hay en la página (como hiddenClassIdSelectors). */
    fun claseId(url: String, clases: String, ids: String): String {
        val m = h
        if (m == 0L) return ""
        val c = cosmetico(url)
        if (c.generichide) return ""
        return MotorBrave.claseId(m, clases, ids, c.excepciones) ?: ""
    }

    /** JS que mete un <style> con [css] en cuanto existe el documento (y lo repone si la web lo quita). */
    fun jsEstilo(id: String, css: String): String {
        if (css.isEmpty()) return ""
        val q = JSONObject.quote(css)
        return "(function(){try{var id='$id',c=$q;function p(){if(document.getElementById(id))return true;" +
            "var r=document.head||document.documentElement;if(!r)return false;var s=document.createElement('style');" +
            "s.id=id;s.textContent=c;r.appendChild(s);return true;}if(!p()){var o=new MutationObserver(function(){if(p())o.disconnect();});" +
            "o.observe(document,{childList:true,subtree:true});}}catch(e){}})();"
    }
}
