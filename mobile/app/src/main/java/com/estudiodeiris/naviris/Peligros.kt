package com.estudiodeiris.naviris

import android.content.Context
import java.io.File
import java.net.HttpURLConnection
import java.net.IDN
import java.net.URL

/**
 * Webs peligrosas, igual que en el escritorio (src/peligros.js): mismas listas y mismo mensaje.
 * La dirección se compara EN EL MÓVIL; no se manda a nadie qué webs visitas.
 */
object Peligros {
    enum class Tipo(val nombre: String, val titulo: String, val fuente: String, val reporte: String) {
        IP("IP logger", "Este enlace registra tu IP", "Lista de IP loggers", "https://github.com/piperun/iploggerfilter/issues"),
        PHISHING("Phishing", "Esta web intenta robarte la cuenta", "Lista de phishing", "https://gitlab.com/malware-filter/phishing-filter/-/issues"),
        MALWARE("Malware", "Esta web reparte virus", "Lista de malware (URLhaus)", "https://gitlab.com/malware-filter/urlhaus-filter/-/issues");

        fun texto(h: String) = when (this) {
            IP -> "$h es un IP logger: con solo abrirlo, quien te pasó el enlace ve tu dirección IP y la ciudad desde la que te conectas. Naviris lo ha parado antes de cargarlo, así que no ha visto nada."
            PHISHING -> "$h está reportada como phishing: imita a otra web (un banco, Steam, Discord…) para quedarse con tu usuario y tu contraseña. Naviris no la ha abierto."
            MALWARE -> "$h está reportada por repartir malware: lo que descargues de aquí puede infectar tu móvil. Naviris no la ha abierto."
        }
    }
    class Peligro(val tipo: Tipo, val host: String)

    /** Los conocidos (los mismos que IP_LOGGERS del escritorio): funcionan sin red y el primer día. */
    private val IP_LOGGERS = listOf(
        "grabify.link", "grabify.icu", "bmwforum.co", "leancoding.co", "spottyfly.com", "stopify.co",
        "yoütu.be", "starbucksiswrong.com", "starbucksisbadforyou.com", "bucks.as", "discörd.com",
        "minecräft.com", "freegiftcards.co", "disçordapp.com", "särahah.eu", "särahah.pl", "xda-developers.us",
        "quickmessage.us", "fortnight.space", "fortnitechat.site", "youshouldclick.us", "joinmy.site",
        "foot.wiki", "gaming-at-my.best", "progaming.monster", "screenshare.host", "imageshare.best", "screenshot.best",
        "gamingfun.me", "catsnthing.com", "catsnthings.fun", "curiouscat.club", "shrekis.life", "otherhalf.life",
        "dateing.club", "lovebird.guru", "trulove.guru", "headshot.monster", "datasig.io", "datauth.io",
        "iplogger.org", "iplogger.com", "iplogger.ru", "iplogger.info",
        "2no.co", "iplis.ru", "ezstat.ru", "yip.su", "ipgrabber.ru",
        "ipgraber.ru", "blasze.com", "blasze.tk", "ps3cfw.com", "ip-tracker.org"
    )
    private val FUENTES = listOf(
        Triple(Tipo.IP, "ip-logger.txt", "https://raw.githubusercontent.com/piperun/iploggerfilter/master/filterlist"),
        Triple(Tipo.PHISHING, "phishing.txt", "https://malware-filter.gitlab.io/malware-filter/phishing-filter-domains.txt"),
        Triple(Tipo.MALWARE, "malware.txt", "https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-domains.txt")
    )
    private const val REFRESCO_MS = 24 * 3600 * 1000L

    @Volatile var activo = true
    private val deFabrica by lazy { IP_LOGGERS.map { normaliza(it) }.filter { it.isNotEmpty() }.toHashSet() }
    @Volatile private var listas: Map<Tipo, Set<String>> = emptyMap()
    private val permitidos = java.util.Collections.synchronizedSet(HashSet<String>())

    /** Un dominio en minúsculas y en ASCII, o "" si no lo es. */
    fun normaliza(host: String?): String {
        var h = (host ?: "").trim().lowercase().removeSuffix(".")
        if (h.isEmpty() || h.length > 253) return ""
        if (h.any { it.code > 0x7f }) h = try { IDN.toASCII(h, IDN.ALLOW_UNASSIGNED) } catch (e: Exception) { "" }
        return if (h.contains('.') && h.all { it in 'a'..'z' || it in '0'..'9' || it == '.' || it == '-' }) h else ""
    }

    /** Entiende un dominio por línea, el formato hosts y las reglas `||dominio^` de AdBlock. */
    fun leeLista(texto: Sequence<String>): HashSet<String> {
        val set = HashSet<String>()
        for (l0 in texto) {
            val l = l0.trim()
            if (l.isEmpty() || l[0] == '!' || l[0] == '#' || l[0] == '[') continue
            val h = if (l.startsWith("||")) {
                val m = REGLA.find(l) ?: continue
                m.groupValues[1]
            } else {
                val p = l.split(' ', '\t').filter { it.isNotEmpty() }
                if ((p[0] == "0.0.0.0" || p[0] == "127.0.0.1") && p.size > 1) p[1] else p[0]
            }
            val n = normaliza(h)
            if (n.isNotEmpty()) set.add(n)
        }
        return set
    }
    private val REGLA = Regex("^\\|\\|([^/^$*|]+)\\^?(\\$.*)?$")

    /** El peligro de un host (o de alguno de sus dominios padre), o null. */
    fun tipoDe(host: String): Tipo? {
        var h = normaliza(host)
        while (h.contains('.')) {
            if (h in deFabrica) return Tipo.IP
            for (t in Tipo.values()) if (listas[t]?.contains(h) == true) return t
            h = h.substring(h.indexOf('.') + 1)
        }
        return null
    }

    fun revisa(url: String?): Peligro? {
        if (!activo || url == null || !url.startsWith("http")) return null
        val host = normaliza(Protocolo.sitio(url)).ifEmpty { return null }
        val t = tipoDe(host) ?: return null
        synchronized(permitidos) { if (permitidos.any { host == it || host.endsWith(".$it") }) return null }
        return Peligro(t, host)
    }

    /** «Entrar igualmente»: vale para ese dominio hasta cerrar Naviris. */
    fun permite(host: String) { permitidos.add(normaliza(host)) }

    fun iniciar(ctx: Context) {
        val app = ctx.applicationContext
        Thread {
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND)
            val dir = File(app.filesDir, "peligros").apply { mkdirs() }
            fun carga() {
                listas = FUENTES.mapNotNull { (t, n, _) ->
                    val f = File(dir, n)
                    if (f.exists()) try { t to f.useLines { leeLista(it) } } catch (e: Exception) { null } else null
                }.toMap()
            }
            carga()
            val sello = File(dir, "bajado")
            if (System.currentTimeMillis() - sello.lastModified() < REFRESCO_MS) return@Thread
            try { Thread.sleep(6000) } catch (e: InterruptedException) { return@Thread } // no compite con el arranque
            var ok = 0
            for ((_, n, url) in FUENTES) try {
                val c = URL(url).openConnection() as HttpURLConnection
                c.connectTimeout = 15000; c.readTimeout = 45000
                val tmp = File(dir, "$n.tmp")
                c.inputStream.use { e -> tmp.outputStream().use { e.copyTo(it) } }
                // Una respuesta rara no vacía la lista buena
                if (tmp.useLines { leeLista(it) }.size >= 5) { tmp.renameTo(File(dir, n)); ok++ } else tmp.delete()
            } catch (e: Exception) { /* sin red: vale la de antes */ }
            if (ok > 0) { sello.writeText(""); sello.setLastModified(System.currentTimeMillis()); carga() }
        }.start()
    }

    fun cuantos() = deFabrica.size + listas.values.sumOf { it.size }
}
