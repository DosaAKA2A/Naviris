package com.estudiodeiris.naviris

import android.content.Context
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

/**
 * Bloqueador de anuncios del móvil: las listas de siempre (EasyList, EasyPrivacy,
 * EasyList en español y la de Peter Lowe, la misma que el escritorio añade a las
 * de Brave) más la de anuncios para móviles de AdGuard, bajadas y refrescadas solas cada día.
 *
 * Entiende lo que más pesa de esas listas:
 *  - reglas de red `||dominio^`, rutas (`/ads/banner`), comodines `*` y separadores `^`,
 *    con sus excepciones `@@` y las opciones `third-party` y `domain=`;
 *  - ocultado de elementos `##selector` (general y por dominio) con sus excepciones `#@#`.
 * Lo que no puede hacer un WebView (scriptlets, reglas procedurales, `$redirect`,
 * `$csp`…) se salta: mejor no aplicar una regla que aplicarla mal.
 *
 * Las reglas de ruta se buscan por un índice de palabras de la dirección (como hacen
 * uBlock y Brave): cada petición solo se compara con las pocas reglas que comparten
 * alguna palabra con ella.
 */
object Adblock {

    private class Lista(val id: String, val url: String)

    private val LISTAS = listOf(
        Lista("easylist", "https://easylist.to/easylist/easylist.txt"),
        Lista("easyprivacy", "https://easylist.to/easylist/easyprivacy.txt"),
        Lista("easylistspanish", "https://easylist-downloads.adblockplus.org/easylistspanish.txt"),
        Lista("peterlowe", "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext"),
        // Solo en el móvil: anuncios y rastreo dentro de apps y webs para móviles (Unity Ads, Xiaomi, Oppo…)
        Lista("adguardmovil", "https://filters.adtidy.org/extension/ublock/filters/11.txt"),
    )
    private const val REFRESCO_MS = 24 * 3600 * 1000L

    /** Hasta que se montan las listas (primer arranque sin conexión, por ejemplo): lo básico. */
    private val BASICOS = listOf(
        "doubleclick.net", "googlesyndication.com", "googleadservices.com", "adservice.google.com",
        "google-analytics.com", "googletagservices.com", "2mdn.net", "adnxs.com", "adsafeprotected.com",
        "amazon-adsystem.com", "criteo.com", "criteo.net", "taboola.com", "outbrain.com", "pubmatic.com",
        "rubiconproject.com", "openx.net", "scorecardresearch.com", "quantserve.com", "zedo.com",
        "popads.net", "propellerads.com", "adroll.com", "moatads.com", "adform.net", "smartadserver.com",
        "teads.tv", "exoclick.com", "doubleverify.com", "applovin.com", "mopub.com", "inmobi.com",
        "mgid.com", "revcontent.com", "casalemedia.com", "adsrvr.org", "hotjar.com", "mouseflow.com"
    )
    private val YT_ANUNCIOS = listOf("/pagead/", "/api/stats/ads", "/ptracking", "/get_midroll_info")

    // Opciones que un WebView no puede cumplir: la regla entera se descarta.
    private val OPCIONES_FUERA = setOf(
        "popup", "document", "doc", "csp", "redirect", "redirect-rule", "removeparam", "queryprune",
        "rewrite", "replace", "generichide", "ghide", "elemhide", "ehide", "specifichide", "shide",
        "genericblock", "badfilter", "header", "permissions", "urltransform", "denyallow", "to",
        "method", "urlskip", "uritransform", "inline-script", "inline-font", "webrtc", "websocket",
        "popunder", "empty", "mp4", "cname", "ipaddress"
    )
    // Selectores que solo entienden uBlock/AdGuard (procedurales): fuera.
    private val PSEUDO_FUERA = listOf(
        ":has-text", ":-abp-", ":xpath", ":matches-css", ":upward", ":remove", ":style(", ":watch-attr",
        ":min-text-length", ":others", ":matches-path", ":matches-attr", ":matches-prop", ":nth-ancestor",
        ":contains(", ":if(", ":if-not(", ":remove-attr", ":remove-class", ":matches-media"
    )

    /** Una regla de red ya entendida. El patrón se compila la primera vez que hace falta. */
    private class Regla(
        val texto: String,
        val tercero: Boolean?,        // true = solo de terceros, false = solo propias, null = da igual
        val dominios: List<String>?,  // domain=a|b  (la página tiene que ser de uno)
        val noDominios: List<String>?,// domain=~a   (y no de estos)
        val literal: String           // trozo fijo más largo, filtro rápido antes del patrón
    ) {
        @Volatile private var patron: Regex? = null
        fun coincide(url: String): Boolean {
            if (literal.isNotEmpty() && !url.contains(literal)) return false
            val p = patron ?: aRegex(texto).also { patron = it }
            return p.containsMatchIn(url)
        }
    }

    private class Motor {
        val hostsBloqueados = HashSet<String>()
        val hostsPermitidos = HashSet<String>()
        val bloqueo = HashMap<String, MutableList<Regla>>()
        val bloqueoSinPalabra = ArrayList<Regla>()
        val excepcion = HashMap<String, MutableList<Regla>>()
        val excepcionSinPalabra = ArrayList<Regla>()
        val ocultarGeneral = LinkedHashSet<String>()
        val ocultarPorDominio = HashMap<String, MutableList<String>>()
        val noOcultarGeneral = HashSet<String>()
        val noOcultarPorDominio = HashMap<String, MutableSet<String>>()
        var reglas = 0
        var cssGeneral: String = ""
    }

    @Volatile private var motor: Motor? = null
    @Volatile private var montando = false
    /** Hay listas guardadas y se están leyendo: las primeras peticiones esperan a que acabe. */
    @Volatile private var leyendo = false
    private val espera = Object()
    private val cacheCss = ConcurrentHashMap<String, String>()

    /** Reglas activas (0 mientras se monta). */
    val reglas: Int get() = motor?.reglas ?: 0
    val listo: Boolean get() = motor != null
    /** Cuándo se bajaron las listas por última vez (0 = nunca). */
    fun actualizado(ctx: Context): Long = File(dir(ctx), "easylist.txt").takeIf { it.exists() }?.lastModified() ?: 0L

    private fun dir(ctx: Context) = File(ctx.filesDir, "adblock").apply { mkdirs() }

    /**
     * Monta el motor en segundo plano con lo que haya guardado y, si las listas tienen
     * más de un día (o se pide), las baja otra vez y lo vuelve a montar.
     * [alTerminar] se llama en el hilo de fondo cuando hay motor nuevo.
     */
    fun iniciar(ctx: Context, forzar: Boolean = false, alTerminar: (() -> Unit)? = null) {
        if (montando) return
        montando = true
        val app = ctx.applicationContext
        // Se marca ya (antes del hilo) para que ninguna petición de la primera página se cuele
        if (motor == null && LISTAS.all { File(dir(app), it.id + ".txt").exists() }) leyendo = true
        Thread {
            try {
                val d = dir(app)
                val faltan = LISTAS.any { !File(d, it.id + ".txt").exists() }
                if (!faltan && motor == null) {
                    try { montar(app) } finally { leyendo = false; synchronized(espera) { espera.notifyAll() } }
                    alTerminar?.invoke()
                }
                val viejas = System.currentTimeMillis() - actualizado(app) > REFRESCO_MS
                if (forzar || faltan || viejas) {
                    var alguna = false
                    for (l in LISTAS) if (bajar(l.url, File(d, l.id + ".txt"))) alguna = true
                    if (alguna || motor == null) { montar(app); alTerminar?.invoke() }
                }
            } catch (e: Exception) { /* sin red: se sigue con lo que hubiera */ }
            finally { montando = false; leyendo = false; synchronized(espera) { espera.notifyAll() } }
        }.start()
    }

    private fun bajar(url: String, destino: File): Boolean = try {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 15000; c.readTimeout = 30000
        c.setRequestProperty("User-Agent", "Naviris-Android")
        val texto = c.inputStream.bufferedReader().readText()
        c.disconnect()
        // Una lista de verdad tiene miles de líneas: una página de error no sustituye a la buena
        if (texto.length > 2000 && texto.lines().size > 50) {
            val tmp = File(destino.path + ".tmp"); tmp.writeText(texto); tmp.renameTo(destino) || run { destino.delete(); tmp.renameTo(destino) }
        } else false
    } catch (e: Exception) { false }

    private fun montar(ctx: Context) {
        val m = Motor()
        for (l in LISTAS) {
            val f = File(dir(ctx), l.id + ".txt")
            if (!f.exists()) continue
            f.forEachLine { linea -> try { leer(m, linea.trim()) } catch (e: Exception) { /* regla rara: fuera */ } }
        }
        for (s in m.noOcultarGeneral) m.ocultarGeneral.remove(s)
        m.cssGeneral = css(m.ocultarGeneral)
        motor = m
        cacheCss.clear()
    }

    private fun leer(m: Motor, l: String) {
        if (l.isEmpty() || l.startsWith("!") || l.startsWith("[")) return
        // --- ocultado de elementos ---
        val ex = l.indexOf("#@#")
        val oc = l.indexOf("##")
        if (ex >= 0 || oc >= 0) {
            if (l.contains("#?#") || l.contains("#$#") || l.contains("#%#") || l.contains("##+js") || l.contains("##^")) return
            val esExcepcion = ex >= 0 && (oc < 0 || ex < oc)
            val corte = if (esExcepcion) ex else oc
            val doms = l.substring(0, corte)
            val sel = l.substring(corte + (if (esExcepcion) 3 else 2)).trim()
            if (sel.isEmpty() || PSEUDO_FUERA.any { sel.contains(it) }) return
            val lista = doms.split(',').map { it.trim().lowercase() }.filter { it.isNotEmpty() }
            val positivos = lista.filter { !it.startsWith("~") }
            if (lista.isEmpty()) {
                if (esExcepcion) m.noOcultarGeneral.add(sel) else m.ocultarGeneral.add(sel)
            } else if (positivos.isEmpty()) {
                return // «en todas menos en…»: no merece la pena el lío
            } else for (d in positivos) {
                if (d.contains('*') || d.contains('/')) continue
                if (esExcepcion) m.noOcultarPorDominio.getOrPut(d) { HashSet() }.add(sel)
                else m.ocultarPorDominio.getOrPut(d) { ArrayList() }.add(sel)
            }
            m.reglas++
            return
        }
        // --- reglas de red ---
        var r = l
        val excepcion = r.startsWith("@@")
        if (excepcion) r = r.substring(2)
        if (r.startsWith("/") && r.endsWith("/") && r.length > 2) return // expresiones regulares: fuera
        var tercero: Boolean? = null
        var dominios: List<String>? = null
        var noDominios: List<String>? = null
        var conOpciones = false
        val dolar = r.lastIndexOf('$')
        if (dolar > 0 && !r.substring(dolar).contains('/')) {
            val opciones = r.substring(dolar + 1).lowercase().split(',')
            r = r.substring(0, dolar)
            for (o in opciones) {
                val nombre = o.substringBefore('=').removePrefix("~")
                if (nombre in OPCIONES_FUERA) return
                when {
                    o == "third-party" || o == "3p" -> tercero = true
                    o == "~third-party" || o == "first-party" || o == "1p" || o == "~3p" -> tercero = false
                    o.startsWith("domain=") || o.startsWith("from=") -> {
                        val ds = o.substringAfter('=').split('|')
                        dominios = ds.filter { !it.startsWith("~") }.ifEmpty { null }
                        noDominios = ds.filter { it.startsWith("~") }.map { it.substring(1) }.ifEmpty { null }
                    }
                }
                conOpciones = true
            }
        }
        r = r.lowercase()
        if (r.isEmpty() || r == "*" || r.length < 4) return
        // ||dominio^ limpio y sin condiciones: va a la tabla de dominios (lo más rápido)
        if (!conOpciones && r.startsWith("||") && (r.endsWith("^") || r.endsWith("^|"))) {
            val host = r.substring(2).trimEnd('|').removeSuffix("^")
            if (host.isNotEmpty() && host.all { it.isLetterOrDigit() || it == '.' || it == '-' }) {
                if (excepcion) m.hostsPermitidos.add(host) else m.hostsBloqueados.add(host)
                m.reglas++
                return
            }
        }
        val regla = Regla(r, tercero, dominios, noDominios, literal(r))
        val palabra = palabraClave(r)
        if (excepcion) {
            if (palabra == null) m.excepcionSinPalabra.add(regla) else m.excepcion.getOrPut(palabra) { ArrayList(2) }.add(regla)
        } else {
            if (palabra == null) m.bloqueoSinPalabra.add(regla) else m.bloqueo.getOrPut(palabra) { ArrayList(2) }.add(regla)
        }
        m.reglas++
    }

    /** La palabra más larga del patrón que seguro aparece entera en la dirección (para el índice). */
    private fun palabraClave(p: String): String? {
        var mejor: String? = null
        val trozos = Regex("[a-z0-9%]+").findAll(p)
        for (t in trozos) {
            val ini = t.range.first; val fin = t.range.last + 1
            if (t.value.length < 3) continue
            val antes = if (ini == 0) null else p[ini - 1]
            val despues = if (fin >= p.length) null else p[fin]
            // Al principio del patrón solo vale si va anclado (|| o |); pegada a * no es palabra entera
            val okAntes = if (antes == null) false else antes != '*'
            val okDespues = if (despues == null) false else despues != '*'
            if (okAntes && okDespues && (mejor == null || t.value.length > mejor.length)) mejor = t.value
        }
        return mejor
    }

    private fun literal(p: String): String =
        p.removePrefix("||").removePrefix("|").removeSuffix("|").split('*', '^').maxByOrNull { it.length } ?: ""

    private fun aRegex(p: String): Regex {
        val sb = StringBuilder()
        var s = p
        when {
            s.startsWith("||") -> { sb.append("^[a-z][a-z0-9+.-]*://(?:[^/?#]*\\.)?"); s = s.substring(2) }
            s.startsWith("|") -> { sb.append('^'); s = s.substring(1) }
        }
        val fin = s.endsWith("|")
        if (fin) s = s.dropLast(1)
        for (c in s) when (c) {
            '*' -> sb.append(".*")
            '^' -> sb.append("(?:[^a-z0-9_.%-]|$)")
            '.', '+', '?', '(', ')', '[', ']', '{', '}', '\\', '$', '|' -> sb.append('\\').append(c)
            else -> sb.append(c)
        }
        if (fin) sb.append('$')
        return Regex(sb.toString())
    }

    private fun palabras(url: String): Set<String> = Regex("[a-z0-9%]{3,}").findAll(url).map { it.value }.toHashSet()

    /** dominio «registrable» aproximado: ejemplo.com, ejemplo.com.pe, ejemplo.co.uk */
    fun base(host: String): String {
        val p = host.split('.')
        if (p.size <= 2) return host
        val n = if (p[p.size - 1].length == 2 && p[p.size - 2].length <= 3) 3 else 2
        return p.takeLast(n).joinToString(".")
    }

    private fun enLista(host: String, lista: Set<String>): Boolean {
        var h = host
        while (true) {
            if (lista.contains(h)) return true
            val i = h.indexOf('.')
            if (i < 0) return false
            h = h.substring(i + 1)
        }
    }

    private fun deDominio(pagina: String, ds: List<String>) = ds.any { pagina == it || pagina.endsWith(".$it") }

    private fun aplica(r: Regla, url: String, esTercero: Boolean, pagina: String): Boolean {
        if (r.tercero != null && r.tercero != esTercero) return false
        if (r.dominios != null && !deDominio(pagina, r.dominios)) return false
        if (r.noDominios != null && deDominio(pagina, r.noDominios)) return false
        return r.coincide(url)
    }

    /** ¿Se bloquea esta petición? [pagina] es el dominio de la página que la hace. */
    fun bloquear(urlOriginal: String, host: String, pagina: String): Boolean {
        val url = urlOriginal.lowercase()
        val h = host.lowercase()
        var m = motor
        // Recién abierta la app, las listas tardan un par de segundos en leerse: las peticiones
        // de ese rato esperan (corren en hilos de fondo) en vez de colarse con la lista básica
        if (m == null && leyendo) {
            synchronized(espera) { if (motor == null && leyendo) espera.wait(5000) }
            m = motor
        }
        if (m == null) {
            if (BASICOS.any { h == it || h.endsWith(".$it") }) return true
            val ruta = url.substringAfter(h, "")
            return h.endsWith("youtube.com") && YT_ANUNCIOS.any { ruta.contains(it) }
        }
        val esTercero = pagina.isNotEmpty() && base(h) != base(pagina)
        if (enLista(h, m.hostsPermitidos)) return false
        var bloquea = enLista(h, m.hostsBloqueados)
        val ps = palabras(url)
        if (!bloquea) {
            loop@ for (p in ps) {
                val rs = m.bloqueo[p] ?: continue
                for (r in rs) if (aplica(r, url, esTercero, pagina)) { bloquea = true; break@loop }
            }
        }
        if (!bloquea) for (r in m.bloqueoSinPalabra) if (aplica(r, url, esTercero, pagina)) { bloquea = true; break }
        if (!bloquea) {
            // YouTube mete sus anuncios por su propio dominio: lo de siempre sigue valiendo
            val ruta = url.substringAfter(h, "")
            if (h.endsWith("youtube.com") && YT_ANUNCIOS.any { ruta.contains(it) }) return true
            return false
        }
        for (p in ps) {
            val rs = m.excepcion[p] ?: continue
            for (r in rs) if (aplica(r, url, esTercero, pagina)) return false
        }
        for (r in m.excepcionSinPalabra) if (aplica(r, url, esTercero, pagina)) return false
        return true
    }

    /** CSS para esconder: de a 40 selectores por regla, así uno que el WebView no entienda no tumba a los demás. */
    private fun css(sels: Collection<String>): String {
        val sb = StringBuilder()
        sels.chunked(40).forEach { g -> sb.append(g.joinToString(",")).append("{display:none!important}") }
        return sb.toString()
    }

    /** El CSS general (el mismo en todas las webs). */
    fun cssGeneral(): String = motor?.cssGeneral ?: ""

    /** El CSS propio de un dominio y de sus dominios padre, con sus excepciones. */
    fun cssDe(host: String): String {
        val m = motor ?: return ""
        val h = host.lowercase().removePrefix("www.")
        cacheCss[h]?.let { return it }
        val ocultar = LinkedHashSet<String>()
        val noOcultar = HashSet<String>()
        var d = h
        while (true) {
            m.ocultarPorDominio[d]?.let { ocultar.addAll(it) }
            m.noOcultarPorDominio[d]?.let { noOcultar.addAll(it) }
            val i = d.indexOf('.')
            if (i < 0) break
            d = d.substring(i + 1)
            if (!d.contains('.')) { m.ocultarPorDominio[d]?.let { ocultar.addAll(it) }; break }
        }
        ocultar.removeAll(noOcultar)
        val sb = StringBuilder(css(ocultar))
        // Excepción de un selector general en esta web: se le devuelve su forma de mostrarse
        val devolver = noOcultar.filter { m.cssGeneral.isNotEmpty() && it in m.ocultarGeneral }
        if (devolver.isNotEmpty()) devolver.chunked(40).forEach { g -> sb.append(g.joinToString(",")).append("{display:revert!important}") }
        val res = sb.toString()
        if (cacheCss.size > 300) cacheCss.clear()
        cacheCss[h] = res
        return res
    }

    /** JS que mete un <style> con [css] en cuanto existe el documento (y lo repone si la web lo quita). */
    fun jsEstilo(id: String, css: String): String {
        if (css.isEmpty()) return ""
        val q = org.json.JSONObject.quote(css)
        return "(function(){try{var id='$id',c=$q;function p(){if(document.getElementById(id))return true;" +
            "var r=document.head||document.documentElement;if(!r)return false;var s=document.createElement('style');" +
            "s.id=id;s.textContent=c;r.appendChild(s);return true;}if(!p()){var o=new MutationObserver(function(){if(p())o.disconnect();});" +
            "o.observe(document,{childList:true,subtree:true});}}catch(e){}})();"
    }
}
