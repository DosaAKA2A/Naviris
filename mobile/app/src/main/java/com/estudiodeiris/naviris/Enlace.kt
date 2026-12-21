package com.estudiodeiris.naviris

import android.app.Activity
import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString.Companion.decodeBase64
import okio.ByteString.Companion.toByteString
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Un aparato de tu cuenta, con lo último que contó. */
class Aparato(val d: String) {
    var tipo = "pc"; var nombre = "Aparato"; var online = false; var visto = 0L
    var pestanas: List<PestanaRemota> = emptyList()
    var medio: MedioRemoto? = null
    /** Reloj del móvil al recibir [medio]. */
    var medido = 0L
    val esPc get() = tipo == "pc"
    fun posicion() = medio?.ahora(SystemClock.elapsedRealtime() - medido) ?: 0.0
}

/** Algo que llegó de otro aparato, para verlo después en «Mis aparatos». */
class Recibido(val clase: String, val texto: String, val detalle: String, val de: String, val cuando: Long)

/** Lo que Enlace necesita del navegador (lo pone MainActivity). */
interface Navegador {
    /** Las pestañas que pueden ver tus otros aparatos: nunca las privadas. */
    fun pestanasParaEnlace(): JSONArray
    fun medioParaEnlace(): JSONObject?
    fun orden(a: String, tab: String, v: Any?, u: String)
    /** La página que se ve ahora (dirección y título), o null en el inicio y en las privadas. */
    fun paginaActual(): Pair<String, String>?
    /** La página y el segundo por el que va, y la deja en pausa aquí. */
    fun entregaVideo(tab: String): JSONObject?
}

/**
 * Enlace Naviris (sync/enlace/PROTOCOLO.md): une el móvil con los ordenadores de la misma cuenta.
 * Todo va cifrado con una clave que solo tienen los aparatos; el servidor reparte sin poder leer.
 * Se conecta con la app abierta. El estado se toca solo desde el hilo principal.
 */
object Enlace {
    enum class Estado { SIN_VINCULAR, CONECTANDO, CONECTADO, SIN_CONEXION }
    interface Oyente { fun enlaceCambia() }

    private lateinit var app: Application
    private val main = Handler(Looper.getMainLooper())
    private val fondo = Executors.newSingleThreadExecutor()
    private val http by lazy {
        OkHttpClient.Builder().connectTimeout(12, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS).writeTimeout(30, TimeUnit.SECONDS).build()
    }
    private val prefs by lazy { app.getSharedPreferences("cobalt", Context.MODE_PRIVATE) }

    var id = ""; private set
    @Volatile private var clave: ByteArray? = null
    private var cargado = false
    private val alCargar = ArrayList<() -> Unit>()

    var estado = Estado.SIN_VINCULAR; private set
    val aparatos = LinkedHashMap<String, Aparato>()
    val recibidos = ArrayList<Recibido>()
    private val vistos = LinkedHashSet<String>()

    private val oyentes = LinkedHashSet<Oyente>()
    var navegador: Navegador? = null
        set(v) { field = v; cambiaEstado() }

    // Conexión
    @Volatile private var ws: WebSocket? = null
    private var dentro = false
    private var intento = 0
    private var ultimoPong = 0L
    private var desde = 0L
    private var vinculadoEn = 0L
    private var abiertas = 0
    private val salida = HashMap<String, (String) -> Unit>()

    val vinculado get() = clave != null
    /** Dejar que otros aparatos manejen el video y las pestañas de este. */
    var control: Boolean
        get() = prefs.getBoolean("enlaceControl", true)
        set(v) { prefs.edit().putBoolean("enlaceControl", v).apply() }

    val nombre: String by lazy {
        (if (Build.VERSION.SDK_INT >= 25) try { Settings.Global.getString(app.contentResolver, Settings.Global.DEVICE_NAME) } catch (e: Exception) { null } else null)
            ?.takeIf { it.isNotBlank() } ?: Build.MODEL ?: "Móvil"
    }

    fun iniciar(a: Application) {
        app = a
        a.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
            override fun onActivityStarted(x: Activity) { if (abiertas++ == 0) alFrente() }
            override fun onActivityStopped(x: Activity) { if (--abiertas == 0) main.postDelayed(dormir, 25_000) }
            override fun onActivityCreated(x: Activity, b: Bundle?) {}
            override fun onActivityResumed(x: Activity) {}
            override fun onActivityPaused(x: Activity) {}
            override fun onActivitySaveInstanceState(x: Activity, b: Bundle) {}
            override fun onActivityDestroyed(x: Activity) {}
        })
    }

    val alFrente get() = abiertas > 0

    private fun alFrente() {
        main.removeCallbacks(dormir)
        // La primera pantalla se pinta antes de abrir el llavero y la red
        if (!cargado) main.postDelayed({ cargar {} }, 400) else {
            intento = 0
            // El móvil estuvo suspendido: lo que haya abierto seguramente está muerto y no avisó
            if (ws == null) conecta() else if (SystemClock.elapsedRealtime() - ultimoPong > 35_000) rehaz()
        }
    }

    private fun rehaz() { val w = ws ?: return; intento = 0; w.cancel(); cierra(w, 0, 0); conecta() }

    private val dormir = object : Runnable {
        override fun run() {
            if (abiertas > 0) return
            // Con un archivo a medias o música de fondo, la conexión sigue
            if (Archivos.hayAlgo() || SonidoService.activo) { main.postDelayed(this, 30_000); return }
            corta(); pon(if (vinculado) Estado.SIN_CONEXION else Estado.SIN_VINCULAR)
        }
    }

    /** Lee el llavero (una vez) y luego hace [y] en el hilo principal. */
    fun cargar(y: () -> Unit) {
        if (cargado) { y(); return }
        alCargar.add(y)
        if (alCargar.size > 1) return
        fondo.execute {
            var i = Llavero.lee("enlaceId")
            if (i == null || !i.matches(Regex("[0-9a-f]{32}"))) { i = CifradoEnlace.nuevoId(); Llavero.pon("enlaceId", i) }
            val k = Llavero.lee("enlaceClave")?.decodeBase64()?.toByteArray()?.takeIf { it.size == 32 }
            val v = Llavero.lee("enlaceVistos")?.split(',') ?: emptyList()
            main.post {
                id = i; clave = k; vistos.addAll(v); cargado = true
                leeRecibidos()
                escuchaRed()
                pon(if (k == null) Estado.SIN_VINCULAR else Estado.CONECTANDO)
                conecta()
                alCargar.toList().also { alCargar.clear() }.forEach { it() }
            }
        }
    }

    /** Nombres de los aparatos, para leerlos desde otros hilos. */
    @Volatile var nombres: Map<String, String> = emptyMap(); private set

    fun oir(o: Oyente) { oyentes.add(o) }
    fun dejarDeOir(o: Oyente) { oyentes.remove(o) }
    private val avisar = Runnable { oyentes.toList().forEach { it.enlaceCambia() } }
    fun cambia() { nombres = aparatos.mapValues { it.value.nombre }; main.removeCallbacks(avisar); main.post(avisar) }
    private fun pon(e: Estado) { if (estado != e) { estado = e }; cambia() }

    private fun escuchaRed() {
        try {
            (app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                private var red: Network? = null
                override fun onAvailable(n: Network) {
                    main.post {
                        val otra = red != null && red != n; red = n
                        // De wifi a datos: la conexión de antes ya no lleva a ningún sitio
                        if (otra && ws != null) rehaz() else if (!dentro) { intento = 0; if (ws == null) conecta() }
                    }
                }
            })
        } catch (e: Exception) { /* sin aviso de red: quedan los reintentos */ }
    }

    // ---------- Conectar ----------

    private val vuelve = Runnable { conecta() }

    private fun conecta() {
        main.removeCallbacks(vuelve)
        if (!cargado || clave == null || ws != null || (abiertas == 0 && !SonidoService.activo && !Archivos.hayAlgo())) return
        if (!Cuenta.sesion) { pon(Estado.SIN_CONEXION); return }
        if (estado != Estado.CONECTADO) pon(Estado.CONECTANDO)
        fondo.execute {
            val t = Cuenta.token
            main.post { if (t != null && ws == null && clave != null) abre(t) }
        }
    }

    private fun abre(token: String) {
        val r = try {
            Request.Builder().url(Servidores.enlace.replaceFirst("http", "ws") + "/ws?d=$id&tipo=movil")
                .header("Sec-WebSocket-Protocol", "naviris-enlace, tok.$token").build()
        } catch (e: Exception) { return }
        desde = SystemClock.elapsedRealtime()
        ws = http.newWebSocket(r, object : WebSocketListener() {
            override fun onOpen(w: WebSocket, x: Response) { main.post { if (w === ws) saluda(w) } }
            override fun onMessage(w: WebSocket, text: String) {
                // Aquí (hilo de la red) se lee y se descifra; lo demás, en el principal
                if (text == "pong") { main.post { ultimoPong = SystemClock.elapsedRealtime() }; return }
                val k = clave ?: return
                val m = try { JSONObject(text) } catch (e: Exception) { return }
                val claro = if (m.optString("t") == "msg") CifradoEnlace.abre(k, m.optString("de"), "msg", m.optString("c")) else null
                // Los archivos van enteros por este hilo: en orden y sin pasar por el de la pantalla
                if (claro != null && claro.optString("k").startsWith("archivo-")) {
                    if (w === ws && !m.optBoolean("guardado")) Archivos.mensaje(m.optString("de"), claro)
                    main.post { ultimoPong = SystemClock.elapsedRealtime() }; return
                }
                main.post { if (w === ws) llega(m, claro) }
            }
            override fun onClosing(w: WebSocket, code: Int, reason: String) { w.close(1000, null); main.post { cierra(w, code, 0) } }
            override fun onClosed(w: WebSocket, code: Int, reason: String) { main.post { cierra(w, code, 0) } }
            override fun onFailure(w: WebSocket, t: Throwable, r: Response?) { val c = r?.code ?: 0; main.post { cierra(w, 0, c) } }
        })
    }

    private fun saluda(w: WebSocket) {
        val k = clave ?: return
        ultimoPong = SystemClock.elapsedRealtime()
        val info = JSONObject().put("nombre", nombre).put("tipo", "movil").put("version", version())
        w.send(JSONObject().put("t", "hola").put("info", CifradoEnlace.cifra(k, id, "info", info.toString())).toString())
        main.removeCallbacks(vigia); main.postDelayed(vigia, 30_000)
    }

    private fun version() = try { app.packageManager.getPackageInfo(app.packageName, 0).versionName ?: "" } catch (e: Exception) { "" }

    private val vigia = object : Runnable {
        override fun run() {
            val w = ws ?: return
            // La red se cayó sin avisar (cambio de wifi a datos)
            if (SystemClock.elapsedRealtime() - ultimoPong > 75_000) { w.cancel(); cierra(w, 0, 0); return }
            w.send("ping"); main.postDelayed(this, 30_000)
        }
    }

    private fun cierra(w: WebSocket, codigo: Int, http: Int) {
        if (w !== ws) return
        ws = null; dentro = false
        main.removeCallbacks(vigia)
        aparatos.values.forEach { it.online = false }
        salida.values.toList().also { salida.clear() }.forEach { it("sin") }
        Archivos.corte()
        when {
            codigo == 4001 -> { olvidaTodo(); Cuenta.salirAqui(); Avisos.breve("Este móvil se ha quitado desde otro aparato"); return }
            codigo == 4002 -> { pon(Estado.SIN_CONEXION); return }
            // La sesión no vale. Recién vinculado puede tardar un poco en valer
            http == 401 && SystemClock.elapsedRealtime() - vinculadoEn > 60_000 -> { pon(Estado.SIN_CONEXION); main.postDelayed(vuelve, 60_000); return }
        }
        pon(Estado.SIN_CONEXION)
        if (SystemClock.elapsedRealtime() - desde > 60_000) intento = 0
        val reciente = SystemClock.elapsedRealtime() - vinculadoEn < 60_000 && vinculadoEn > 0
        main.postDelayed(vuelve, if (reciente) minOf(3000, Protocolo.espera(intento++)) else Protocolo.espera(intento++))
    }

    private fun corta() {
        val w = ws; ws = null; dentro = false
        main.removeCallbacks(vuelve); main.removeCallbacks(vigia); main.removeCallbacks(mandaEstado)
        aparatos.values.forEach { it.online = false }
        salida.values.toList().also { salida.clear() }.forEach { it("sin") }
        Archivos.corte()
        w?.close(1000, null)
    }

    private fun olvidaTodo() {
        corta()
        clave = null; aparatos.clear(); recibidos.clear(); vistos.clear(); ultimaFirma = ""
        prefs.edit().remove("enlaceRecibidos").apply()
        // Con otro id: si se vuelve a vincular, es un aparato nuevo para los demás
        id = CifradoEnlace.nuevoId(); val nuevo = id
        fondo.execute { Llavero.pon("enlaceClave", null); Llavero.pon("enlaceVistos", null); Llavero.pon("enlaceId", nuevo) }
        pon(Estado.SIN_VINCULAR)
    }

    /** Al cerrar la sesión de la cuenta: este móvil deja de ser un aparato de esa cuenta. */
    fun alSalir() {
        if (!cargado) { fondo.execute { Llavero.pon("enlaceClave", null) }; return }
        if (dentro) ws?.send(JSONObject().put("t", "olvidar").put("d", id).toString())
        if (vinculado) olvidaTodo()
    }

    /** Reintenta ya (el usuario abrió «Mis aparatos»). */
    fun reintenta() { if (!dentro) { intento = 0; if (ws == null) conecta() } }

    // ---------- Lo que llega ----------

    private fun ficha(o: JSONObject): Aparato? {
        val k = clave ?: return null
        val d = o.optString("d")
        // Con otra clave no se puede hablar con él: no se enseña
        val info = CifradoEnlace.abre(k, d, "info", o.optString("info")) ?: return null
        return (aparatos[d] ?: Aparato(d)).apply {
            tipo = if (o.optString("tipo") == "movil") "movil" else "pc"
            nombre = Protocolo.corto(info.opt("nombre"), 40).ifEmpty { "Aparato" }
            online = o.optBoolean("online"); visto = o.optLong("visto")
            if (!online) medio = null
        }
    }

    private fun ponEstado(d: String, c: String) {
        val a = aparatos[d] ?: return
        val e = CifradoEnlace.abre(clave ?: return, d, "estado", c) ?: return
        a.pestanas = Protocolo.pestanas(e.optJSONArray("pestanas"))
        a.medio = if (a.online) Protocolo.medio(e.optJSONObject("medio")) else null
        // Cuenta desde que llega, no por la hora del otro: los relojes no coinciden
        a.medido = SystemClock.elapsedRealtime()
    }

    private fun llega(m: JSONObject, claro: JSONObject?) {
        ultimoPong = SystemClock.elapsedRealtime()
        when (m.optString("t")) {
            "lista" -> {
                dentro = true; intento = 0
                val l = m.optJSONArray("aparatos") ?: JSONArray()
                val antes = HashMap(aparatos); aparatos.clear()
                for (i in 0 until l.length()) {
                    val o = l.optJSONObject(i) ?: continue
                    antes[o.optString("d")]?.let { aparatos[it.d] = it }
                    val f = ficha(o)
                    if (f == null) { aparatos.remove(o.optString("d")); continue }
                    aparatos[f.d] = f
                    o.optString("estado").takeIf { it.isNotEmpty() && it != "null" }?.let { ponEstado(f.d, it) }
                }
                ultimaFirma = ""; cambiaEstado(); pon(Estado.CONECTADO)
            }
            "aparato" -> { ficha(m)?.let { aparatos[it.d] = it; if (!it.online) Archivos.corte(it.d) else { ultimaFirma = ""; cambiaEstado() } }; cambia() }
            "fuera" -> { aparatos.remove(m.optString("d")); cambia() }
            "estado" -> { ponEstado(m.optString("de"), m.optString("c")); cambia() }
            "msg" -> {
                val mid = m.optString("id"); val guardado = m.optBoolean("guardado")
                if (guardado) ws?.send(JSONObject().put("t", "ok").put("ids", JSONArray().put(mid)).toString())
                if (!vistos.add(mid)) return
                while (vistos.size > 200) vistos.remove(vistos.first())
                if (guardado) { val v = vistos.toList().takeLast(60).joinToString(","); fondo.execute { Llavero.pon("enlaceVistos", v) } }
                val a = aparatos[m.optString("de")] ?: return
                if (claro != null) atiende(a, claro, guardado)
            }
            "entregado", "guardado", "sin" -> salida.remove(m.optString("id"))?.invoke(m.optString("t"))
        }
    }

    private fun atiende(a: Aparato, o: JSONObject, guardado: Boolean) {
        when (o.optString("k")) {
            "enlace" -> {
                val u = o.optString("u"); if (!Protocolo.esWeb(u)) return
                val t = Protocolo.corto(o.opt("t"), 200).ifEmpty { u }
                apunta(Recibido("enlace", u, t, a.nombre, System.currentTimeMillis()))
                Avisos.enlace(u, t, a.nombre)
            }
            "texto" -> {
                val x = (o.opt("x") as? String)?.take(Protocolo.MAX_TEXTO)?.ifBlank { null } ?: return
                apunta(Recibido("texto", x, "", a.nombre, System.currentTimeMillis()))
                Avisos.texto(x, a.nombre)
            }
            "seguir" -> { val u = o.optString("u"); if (Protocolo.esWeb(u)) Avisos.seguir(u, Protocolo.corto(o.opt("t"), 200), Protocolo.posicion(o), a.nombre) }
            "orden" -> {
                if (!control || guardado || kotlin.math.abs(System.currentTimeMillis() - o.optLong("ts")) > Protocolo.ORDEN_VIVE_MS * 5) return
                val u = o.optString("u")
                if (o.optString("a") == "abrir" && !Protocolo.esWeb(u)) return
                navegador?.orden(o.optString("a"), Protocolo.corto(o.opt("tab"), 40), o.opt("v"), u)
            }
            "pide-seguir" -> {
                if (!control || guardado) return
                navegador?.entregaVideo(Protocolo.corto(o.opt("tab"), 40))?.let { envia(a.d, it.put("k", "seguir"), true) {} }
            }
        }
    }

    // ---------- Recibidos ----------

    fun apunta(r: Recibido) {
        recibidos.add(0, r); while (recibidos.size > 20) recibidos.removeAt(recibidos.size - 1)
        guardaRecibidos(); cambia()
    }
    fun vaciaRecibidos() { recibidos.clear(); guardaRecibidos(); cambia() }

    private fun guardaRecibidos() {
        val a = JSONArray()
        recibidos.forEach { a.put(JSONObject().put("c", it.clase).put("x", it.texto).put("t", it.detalle).put("de", it.de).put("ts", it.cuando)) }
        prefs.edit().putString("enlaceRecibidos", a.toString()).apply()
    }
    private fun leeRecibidos() {
        recibidos.clear()
        val a = try { JSONArray(prefs.getString("enlaceRecibidos", "[]")) } catch (e: Exception) { return }
        for (i in 0 until a.length()) a.optJSONObject(i)?.let { recibidos.add(Recibido(it.optString("c"), it.optString("x"), it.optString("t"), it.optString("de"), it.optLong("ts"))) }
    }

    // ---------- Lo que sale ----------

    /** Manda [o] a un aparato. [fin]: «entregado», «guardado» (le llegará al encenderse) o «sin» (no le llegó). */
    fun envia(para: String, o: JSONObject, guardar: Boolean, fin: (String) -> Unit) {
        val k = clave; val w = ws
        if (k == null || w == null || !dentro) { fin("sin"); return }
        if (!o.has("ts")) o.put("ts", System.currentTimeMillis())
        val mid = CifradoEnlace.nuevoId()
        salida[mid] = fin
        main.postDelayed({ salida.remove(mid)?.invoke("sin") }, 15_000)
        val m = JSONObject().put("t", "msg").put("para", para).put("id", mid).put("guardar", guardar).put("c", CifradoEnlace.cifra(k, id, "msg", o.toString()))
        if (!w.send(m.toString())) salida.remove(mid)?.invoke("sin")
    }

    /** Desde cualquier hilo y sin esperar respuesta (los trozos de archivo). */
    fun enviaYa(para: String, o: JSONObject): Boolean {
        val k = clave ?: return false; val w = ws ?: return false
        o.put("ts", System.currentTimeMillis())
        return w.send(JSONObject().put("t", "msg").put("para", para).put("id", CifradoEnlace.nuevoId()).put("guardar", false)
            .put("c", CifradoEnlace.cifra(k, id, "msg", o.toString())).toString())
    }

    fun orden(para: String, a: String, v: Any? = null, tab: String? = null, u: String? = null, fin: (String) -> Unit = {}) {
        val o = JSONObject().put("k", "orden").put("a", a)
        v?.let { o.put("v", it) }; tab?.let { o.put("tab", it) }; u?.let { o.put("u", it) }
        envia(para, o, false, fin)
    }

    fun quita(d: String): Boolean = dentro && ws?.send(JSONObject().put("t", "olvidar").put("d", d).toString()) == true

    /** El ordenador al que mandar cosas si no hay que elegir. */
    fun ordenadores() = aparatos.values.filter { it.esPc }.sortedWith(compareByDescending<Aparato> { it.online }.thenByDescending { it.visto })
    fun todos() = aparatos.values.sortedWith(compareByDescending<Aparato> { it.online }.thenByDescending { it.esPc }.thenByDescending { it.visto })

    // ---------- Lo que ven los demás de este móvil ----------

    private var ultimaFirma = ""
    private var ultimoEnvio = 0L

    /** Algo cambió en las pestañas o en lo que suena: se manda como mucho cada 2 s. */
    fun cambiaEstado() {
        if (!dentro) return
        main.removeCallbacks(mandaEstado)
        main.postDelayed(mandaEstado, (ultimoEnvio + 2000 - SystemClock.elapsedRealtime()).coerceIn(150, 2000))
    }

    private val mandaEstado = Runnable {
        val k = clave; val w = ws
        if (!dentro || k == null || w == null) return@Runnable
        val p = navegador?.pestanasParaEnlace() ?: JSONArray()
        val m = navegador?.medioParaEnlace()
        // La posición corre sola en el otro lado: solo cuenta si salta
        val ahora = SystemClock.elapsedRealtime() / 1000.0
        val firma = p.toString() + if (m == null) "" else JSONObject(m.toString()).put("pos", if (m.optBoolean("pausa")) m.optDouble("pos").toInt() else Math.round((ahora - m.optDouble("pos")) / 3)).toString()
        if (firma == ultimaFirma) return@Runnable
        ultimaFirma = firma; ultimoEnvio = SystemClock.elapsedRealtime()
        val e = JSONObject().put("pestanas", p).put("medio", m ?: JSONObject.NULL).put("ts", System.currentTimeMillis())
        w.send(JSONObject().put("t", "estado").put("c", CifradoEnlace.cifra(k, id, "estado", e.toString())).toString())
    }

    // ---------- Vincular ----------

    class Canje(val token: String, val email: String, val clave: ByteArray)

    /**
     * Cambia el código del QR por una sesión. Todavía no se guarda nada: eso lo hace [acepta].
     * [cierraAnterior]: el servidor cierra ya la sesión que hubiera aquí. Solo si el código se
     * escaneó o pegó en Naviris: con un enlace de fuera, la de antes no se toca hasta que digas que sí.
     */
    fun canjea(v: Vinculo, cierraAnterior: Boolean, fin: (Canje?, String?) -> Unit) {
        fondo.execute {
            val r = pide("/par/canjear", JSONObject().put("codigo", v.codigo), if (cierraAnterior) Cuenta.token else null)
            val t = r.optString("token"); val e = r.optString("email")
            main.post {
                if (r.optBoolean("ok") && t.isNotEmpty()) fin(Canje(t, e, v.clave), null)
                else fin(null, r.optString("error").ifBlank { "Ese código ya no vale. Saca otro en el ordenador." })
            }
        }
    }

    /** El usuario dijo que no es su cuenta: esa sesión se cierra sin usarla. */
    fun rechaza(c: Canje) = Cuenta.cierraEnServidor(c.token)

    fun acepta(c: Canje, fin: () -> Unit) = cargar {
        corta(); aparatos.clear(); ultimaFirma = ""
        clave = c.clave; vinculadoEn = SystemClock.elapsedRealtime(); intento = 0
        fondo.execute {
            Llavero.pon("enlaceClave", c.clave.toByteString().base64())
            Cuenta.entrarConSesion(c.email, c.token)
            main.post { pon(Estado.CONECTANDO); conecta(); fin() }
        }
    }

    private fun pide(ruta: String, cuerpo: JSONObject, sesion: String?): JSONObject = try {
        val r = Request.Builder().url(Servidores.enlace + ruta).apply { sesion?.let { header("Authorization", "Bearer $it") } }.post(cuerpo.toString().toRequestBody("application/json".toMediaType())).build()
        http.newCall(r).execute().use { JSONObject(it.body?.string() ?: "{}") }
    } catch (e: Exception) { JSONObject().put("ok", false).put("error", "Sin conexión. Revisa la red y prueba otra vez.") }
}
