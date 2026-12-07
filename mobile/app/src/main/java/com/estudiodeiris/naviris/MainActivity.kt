package com.estudiodeiris.naviris

import android.Manifest
import android.animation.ObjectAnimator
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.app.PictureInPictureParams
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.provider.Settings
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.util.Base64
import android.util.Rational
import android.view.Gravity
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.*
import android.widget.*
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.os.BundleCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.ItemTouchHelper
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.webkit.ScriptHandler
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.google.android.material.snackbar.Snackbar
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

class MainActivity : AppCompatActivity() {

    /** Una ventana que abrió una web y aún no se sabe si es publicidad (ver [onCreateWindow]). */
    private class Pendiente(val abre: Tab, val enlace: String?, val tocoEnlace: Boolean, val permitido: Boolean)

    private class Tab(var web: NavWebView) {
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
    }

    private lateinit var container: FrameLayout
    private lateinit var barra: View
    private lateinit var barraAbajo: View
    private lateinit var rayaAbajo: View
    private lateinit var urlBar: AutoCompleteTextView
    private lateinit var icSitio: ImageView
    private lateinit var progress: ProgressBar
    private lateinit var numPestanas: TextView
    private lateinit var escudoN: TextView
    private lateinit var icEscudo: ImageView
    private lateinit var refresco: SwipeRefreshLayout
    private lateinit var findBar: LinearLayout
    private lateinit var findInput: EditText
    private lateinit var findCount: TextView

    private val HOME = "file:///android_asset/hub.html"
    private val DESKTOP_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    private val REPO_API = "https://api.github.com/repos/DosaAKA2A/Naviris/releases/latest"

    // El archivo de preferencias conserva el nombre que tuvo la app: renombrarlo
    // dejaría a cada usuario sin sus marcadores, historial y ajustes.
    private val prefs by lazy { getSharedPreferences("cobalt", Context.MODE_PRIVATE) }
    @Volatile private var adblock = true

    private val tabs = mutableListOf<Tab>()
    private val porWeb = ConcurrentHashMap<WebView, Tab>()
    private var current = 0
    private val tab get() = tabs[current]
    private val web get() = tab.web

    /** Los mismos buscadores que el escritorio (src/buscadores.js), Google por defecto. */
    private val BUSCADORES = linkedMapOf(
        "google" to ("Google" to "https://www.google.com/search?q="),
        "duckduckgo" to ("DuckDuckGo" to "https://duckduckgo.com/?q="),
        "bing" to ("Bing" to "https://www.bing.com/search?q="),
        "brave" to ("Brave Search" to "https://search.brave.com/search?q=")
    )
    @Volatile private var buscador = "google"
    @Volatile private var sugerenciasOnline = true

    private val handler = Handler(Looper.getMainLooper())
    private var enPrimerPlano = false
    private var ultimaRevisionSueno = 0L

    /** Contadores de la página de inicio, como los de Brave: lo bloqueado desde que usas Naviris. */
    private val totalBloqueados = AtomicLong(0)
    private val KB_POR_BLOQUEO = 28.0      // lo que pesa de media un anuncio o rastreador
    private val SEG_POR_BLOQUEO = 0.05     // y lo que tarda en cargar

    // Vídeo que suena en la pestaña actual (para el minireproductor)
    private var videoAncho = 0
    private var videoAlto = 0
    private val videoSonando get() = videoAncho > 0 || vistaCompleta != null
    private var estuvoEnPip = false

    // Vídeo a pantalla completa
    private var vistaCompleta: View? = null
    private var callbackCompleta: WebChromeClient.CustomViewCallback? = null

    // Subir archivos desde una web
    private var archivoCallback: ValueCallback<Array<Uri>>? = null
    private val elegirArchivo = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        archivoCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r.resultCode, r.data))
        archivoCallback = null
    }

    // Foto de la galería para el fondo de la página de inicio
    private val elegirFoto = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) guardarFondoGaleria(uri)
    }

    // Permisos de Android que pide una web (cámara, micro, ubicación)
    private var trasPermisos: ((Boolean) -> Unit)? = null
    private val pedirPermisos = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r ->
        val ok = if (r.keys.any { it.contains("LOCATION") }) r.values.any { it } else r.values.all { it }
        trasPermisos?.invoke(ok); trasPermisos = null
    }

    // Actualización descargada dentro de la app
    private var idActualizacion = -1L
    private var apkActualizacion: File? = null
    private var digestActualizacion: String? = null
    private var apkPendiente: File? = null

    private val scriptsAlEmpezar by lazy { WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT) }

    override fun onCreate(savedInstanceState: Bundle?) {
        aplicarTema()
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        Cuenta.iniciar(this)

        container = findViewById(R.id.webContainer)
        barra = findViewById(R.id.barra)
        barraAbajo = findViewById(R.id.barraAbajo)
        rayaAbajo = findViewById(R.id.rayaAbajo)
        urlBar = findViewById(R.id.urlBar)
        icSitio = findViewById(R.id.icSitio)
        progress = findViewById(R.id.progress)
        numPestanas = findViewById(R.id.numPestanas)
        escudoN = findViewById(R.id.escudoN)
        icEscudo = findViewById(R.id.icEscudo)
        refresco = findViewById(R.id.refresco)
        findBar = findViewById(R.id.findBar)
        findInput = findViewById(R.id.findInput)
        findCount = findViewById(R.id.findCount)
        adblock = prefs.getBoolean("adblock", true)
        buscador = prefs.getString("buscador", "google")!!.takeIf { it in BUSCADORES } ?: "google"
        sugerenciasOnline = prefs.getBoolean("sugerencias", true)
        totalBloqueados.set(prefs.getLong("statsN", 0L))

        findViewById<View>(R.id.btnBack).setOnClickListener { if (web.canGoBack()) web.goBack() }
        findViewById<View>(R.id.btnFwd).setOnClickListener { if (web.canGoForward()) web.goForward() }
        findViewById<View>(R.id.btnReload).setOnClickListener { web.reload() }
        findViewById<View>(R.id.btnMenu).setOnClickListener { mostrarMenu() }
        findViewById<View>(R.id.btnNueva).setOnClickListener { newTab(HOME) }
        findViewById<View>(R.id.btnNueva).setOnLongClickListener { web.loadUrl(HOME); true }
        findViewById<View>(R.id.btnTabs).setOnClickListener { mostrarPestanas() }
        findViewById<View>(R.id.btnEscudo).setOnClickListener { mostrarEscudo() }

        refresco.setColorSchemeColors(getColor(R.color.marca))
        refresco.setProgressBackgroundColorSchemeColor(getColor(R.color.bg3))
        refresco.setOnChildScrollUpCallback { _, _ -> tabs.isEmpty() || tab.sinTirar || web.scrollY > 0 || vistaCompleta != null }
        refresco.setOnRefreshListener { web.reload(); handler.postDelayed({ refresco.isRefreshing = false }, 700) }

        urlBar.setOnEditorActionListener { _, actionId, event ->
            if (actionId == EditorInfo.IME_ACTION_GO || event?.keyCode == KeyEvent.KEYCODE_ENTER) {
                go(urlBar.text.toString()); true
            } else false
        }
        urlBar.setOnFocusChangeListener { _, f -> pintarIconoSitio(f) }
        // Sugerencias: historial + marcadores y, si se quiere, las del buscador elegido
        refreshSuggestions()
        urlBar.setOnItemClickListener { parent, _, pos, _ ->
            val url = (parent.getItemAtPosition(pos) as? String ?: "").substringAfterLast('\n')
            urlBar.dismissDropDown()
            if (url.isNotBlank()) { cargar(url); hideKeyboard(); web.requestFocus() }
        }

        setupFindBar()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when {
                    vistaCompleta != null -> salirPantallaCompleta()
                    findBar.visibility == View.VISIBLE -> closeFindBar()
                    web.canGoBack() -> web.goBack()
                    tabs.size > 1 -> closeTab(current)
                    else -> finish()
                }
            }
        })

        // Bloqueador: carga el motor guardado y refresca las listas si tienen más de un día
        Adblock.iniciar(this) { runOnUiThread { tabs.forEach { registrarCssGeneral(it) } } }
        bloqueoEnServiceWorkers()

        // La cuenta: lo que llega del ordenador se ve al momento en la página de inicio
        Cuenta.alCambiar = { refreshSuggestions(); tabs.forEach { t -> if (t.web.url == HOME) pintarHub(t.web) } }
        Cuenta.bajar()

        val guardadas = savedInstanceState?.let { BundleCompat.getParcelableArrayList(it, "pestanas", Bundle::class.java) }
        if (!guardadas.isNullOrEmpty()) {
            restaurarPestanas(guardadas, savedInstanceState!!.getInt("actual", 0))
        } else {
            val data = intent?.data?.toString()
            newTab(if (!data.isNullOrBlank()) data else HOME, enfocar = data.isNullOrBlank())
        }

        ContextCompat.registerReceiver(
            this, descargaTerminada, IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE), ContextCompat.RECEIVER_EXPORTED
        )

        // Comprobación automática una vez al día: solo avisa si hay novedad.
        val ahora = System.currentTimeMillis()
        if (savedInstanceState == null && ahora - prefs.getLong("lastUpdCheck", 0L) > 86_400_000L) {
            prefs.edit().putLong("lastUpdCheck", ahora).apply()
            urlBar.postDelayed({ checkUpdate(true) }, 4000)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val data = intent.data?.toString()
        if (!data.isNullOrBlank()) newTab(data, enfocar = false)
    }

    override fun onResume() {
        super.onResume()
        enPrimerPlano = true
        estuvoEnPip = false
        handler.removeCallbacks(vigilante)
        handler.postDelayed(vigilante, 1500)
        val pendiente = apkPendiente
        if (pendiente != null && (Build.VERSION.SDK_INT < 26 || packageManager.canRequestPackageInstalls())) {
            apkPendiente = null; instalar(pendiente)
        }
        // Al volver a la app: lo que hayas cambiado en el ordenador mientras tanto
        Cuenta.bajar()
    }

    override fun onPause() {
        super.onPause()
        enPrimerPlano = false
        guardarContadores()
    }

    override fun onStop() {
        super.onStop()
        // Se cerró el minireproductor con la X: el vídeo se para, como en Chrome
        if (estuvoEnPip && !isChangingConfigurations) {
            tabs.forEach { it.web.evaluateJavascript("document.querySelectorAll('video,audio').forEach(function(m){m.pause()})", null) }
            estuvoEnPip = false
        }
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        try { unregisterReceiver(descargaTerminada) } catch (e: Exception) {}
        if (Cuenta.alCambiar != null) Cuenta.alCambiar = null
        tabs.forEach { porWeb.remove(it.web); it.web.destroy() }
        super.onDestroy()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        // Al cambiar el tema (o si Android cierra la app por memoria) las pestañas vuelven tal cual
        val lista = ArrayList<Bundle>()
        tabs.forEachIndexed { i, t ->
            val b = Bundle()
            b.putString("titulo", t.title)
            b.putBoolean("escritorio", t.desktopMode)
            if (t.dormida) {
                b.putString("url", t.urlDormida)
                if (i < 12) t.estado?.let { b.putBundle("estado", it) }
            } else {
                b.putString("url", t.web.url)
                if (i < 12) { val st = Bundle(); t.web.saveState(st); b.putBundle("estado", st) }
            }
            lista.add(b)
        }
        outState.putParcelableArrayList("pestanas", lista)
        outState.putInt("actual", current)
    }

    private fun restaurarPestanas(lista: List<Bundle>, actual: Int) {
        for (b in lista) {
            val t = crearPestana()
            t.title = b.getString("titulo") ?: "Nueva pestaña"
            t.desktopMode = b.getBoolean("escritorio")
            if (t.desktopMode) t.web.settings.userAgentString = DESKTOP_UA
            t.dormida = true
            t.estado = b.getBundle("estado")
            t.urlDormida = b.getString("url") ?: HOME
        }
        switchTab(actual.coerceIn(0, tabs.size - 1))
    }

    private fun guardarContadores() { prefs.edit().putLong("statsN", totalBloqueados.get()).apply() }

    // ---------- Tema ----------

    private fun aplicarTema() {
        val modo = when (prefs.getString("tema", "sistema")) {
            "claro" -> AppCompatDelegate.MODE_NIGHT_NO
            "oscuro" -> AppCompatDelegate.MODE_NIGHT_YES
            else -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
        }
        if (AppCompatDelegate.getDefaultNightMode() != modo) AppCompatDelegate.setDefaultNightMode(modo)
    }

    // Desde el ajuste y no desde resources: al crear un WebView, Android vuelve a poner en
    // resources el modo del sistema y el de Naviris se pierde
    private fun esOscuro() = when (prefs.getString("tema", "sistema")) {
        "oscuro" -> true
        "claro" -> false
        else -> (android.content.res.Resources.getSystem().configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    }

    private fun aplicarOscurecer(wv: WebView) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING))
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(wv.settings, prefs.getBoolean("oscurecerWebs", false))
    }

    // ---------- Pestañas ----------

    /** Crea la pestaña (sin cargar nada) y la deja al final de la lista. */
    private fun crearPestana(): Tab {
        val t = Tab(crearWebView())
        porWeb[t.web] = t
        setupWebView(t)
        container.addView(t.web)
        t.web.visibility = View.GONE
        tabs.add(t)
        return t
    }

    /** Las webs con tema oscuro lo usan cuando Naviris está en oscuro, aunque el móvil esté en claro:
     *  el WebView mira el modo del contexto con el que se crea, así que se le da el de Naviris. */
    private fun contextoWeb(): Context {
        val modo = if (esOscuro()) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
        val conf = Configuration().apply { uiMode = modo or (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) }
        return android.view.ContextThemeWrapper(this, R.style.Theme_Naviris).apply { applyOverrideConfiguration(conf) }
    }

    private fun crearWebView(): NavWebView = NavWebView(contextoWeb()).apply {
        layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
    }

    private fun newTab(url: String, enfocar: Boolean = url == HOME) {
        if (tabs.isNotEmpty()) capturar(tab)
        val t = crearPestana()
        switchTab(tabs.size - 1)
        cargar(url, t)
        // Pestaña nueva → el foco va directo a la barra, como en el escritorio
        if (enfocar) urlBar.post {
            urlBar.requestFocus()
            (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
                .showSoftInput(urlBar, InputMethodManager.SHOW_IMPLICIT)
        }
    }

    /** Carga una dirección dejando listos antes el CSS y los scriptlets de esa web. */
    private fun cargar(url: String, t: Tab = tab) {
        if (url.startsWith("http")) prepararSitio(t, url, esperar = false)
        t.web.loadUrl(url)
    }

    private fun switchTab(index: Int) {
        if (index !in tabs.indices) return
        val anterior = tabs.getOrNull(current)
        current = index
        val t = tabs[index]
        if (t.dormida) despertar(t)
        t.ultimoUso = System.currentTimeMillis()
        for ((i, x) in tabs.withIndex()) {
            if (i == index) {
                if (x.web.visibility != View.VISIBLE) {
                    // Entrada suave de la pestaña que se abre
                    x.web.alpha = 0f
                    x.web.visibility = View.VISIBLE
                    x.web.animate().alpha(1f).setDuration(if (anterior == null || anterior === x) 0 else 180).start()
                }
            } else x.web.visibility = View.GONE
        }
        val url = web.url ?: t.urlDormida
        urlBar.setText(if (url == null || url == HOME) "" else url)
        pintarIconoSitio(false)
        progress.visibility = View.INVISIBLE
        videoAncho = 0; videoAlto = 0
        closeFindBar()
        updateTabsBtn()
        pintarEscudo()
    }

    private fun closeTab(index: Int) {
        if (index !in tabs.indices) return
        val t = tabs.removeAt(index)
        container.removeView(t.web)
        porWeb.remove(t.web)
        t.web.destroy()
        t.miniatura = null
        if (tabs.isEmpty()) { newTab(HOME, enfocar = false); return }
        current = current.coerceAtMost(tabs.size - 1)
        switchTab(if (index < current || current >= tabs.size) (current - 1).coerceAtLeast(0) else current.coerceAtMost(tabs.size - 1))
    }

    private fun updateTabsBtn() {
        numPestanas.text = if (tabs.size > 99) ":D" else tabs.size.toString()
        numPestanas.animate().scaleX(1.15f).scaleY(1.15f).setDuration(90).withEndAction {
            numPestanas.animate().scaleX(1f).scaleY(1f).setDuration(120).start()
        }.start()
    }

    /** Una foto pequeña de la página, para la vista de pestañas. */
    private fun capturar(t: Tab) {
        val w = t.web
        if (t.dormida || w.width == 0 || w.height == 0 || w.visibility != View.VISIBLE) return
        try {
            val escala = 0.35f
            // Solo lo de arriba (con la forma de la tarjeta): así se ve el principio de la página
            val alto = minOf(w.height, (w.width * 1.25f).toInt())
            val bmp = Bitmap.createBitmap((w.width * escala).toInt(), (alto * escala).toInt(), Bitmap.Config.RGB_565)
            val c = Canvas(bmp)
            c.scale(escala, escala)
            c.translate(-w.scrollX.toFloat(), -w.scrollY.toFloat())
            w.draw(c)
            t.miniatura = bmp
        } catch (e: Throwable) { /* sin memoria para la foto: la tarjeta sale sin ella */ }
    }

    // ---------- Vista de pestañas: tarjetas con la foto de cada página ----------

    private fun mostrarPestanas() {
        capturar(tab)
        val (d, col) = Hojas.nueva(this, alta = true)
        val cab = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setPadding(Hojas.dp(this@MainActivity, 22f), 0, Hojas.dp(this@MainActivity, 12f), Hojas.dp(this@MainActivity, 8f))
        }
        val titulo = TextView(this).apply {
            textSize = 17f; setTypeface(typeface, android.graphics.Typeface.BOLD); setTextColor(getColor(R.color.text))
        }
        fun pintaTitulo() { titulo.text = if (tabs.size == 1) "1 pestaña" else "${tabs.size} pestañas" }
        pintaTitulo()
        cab.addView(titulo, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        cab.addView(com.google.android.material.button.MaterialButton(this, null, com.google.android.material.R.attr.materialButtonOutlinedStyle).apply {
            text = "Cerrar todas"; setTextColor(getColor(R.color.text)); isAllCaps = false
            setOnClickListener {
                d.dismiss()
                AlertDialog.Builder(this@MainActivity).setTitle("Cerrar todas las pestañas")
                    .setPositiveButton("Cerrar") { _, _ -> while (tabs.size > 1) closeTab(tabs.size - 1); closeTab(0) }
                    .setNegativeButton("Cancelar", null).show()
            }
        })
        cab.addView(com.google.android.material.button.MaterialButton(this).apply {
            text = "Nueva"; isAllCaps = false; setIconResource(R.drawable.ic_mas)
            setBackgroundColor(getColor(R.color.marca)); setTextColor(getColor(R.color.bg)); iconTint = android.content.res.ColorStateList.valueOf(getColor(R.color.bg))
            setOnClickListener { d.dismiss(); newTab(HOME) }
        }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply { marginStart = Hojas.dp(this@MainActivity, 8f) })
        col.addView(cab)

        val rv = RecyclerView(this)
        rv.layoutManager = GridLayoutManager(this, 2)
        rv.isNestedScrollingEnabled = false
        val ad = object : RecyclerView.Adapter<RecyclerView.ViewHolder>() {
            override fun getItemCount() = tabs.size
            override fun onCreateViewHolder(p: ViewGroup, vt: Int) = object : RecyclerView.ViewHolder(LayoutInflater.from(p.context).inflate(R.layout.tarjeta_pestana, p, false)) {}
            override fun onBindViewHolder(h: RecyclerView.ViewHolder, pos: Int) {
                val t = tabs[pos]
                val v = h.itemView
                v.setBackgroundResource(if (pos == current) R.drawable.tarjeta_activa else R.drawable.tarjeta)
                val u = if (t.dormida) t.urlDormida else t.web.url
                v.findViewById<TextView>(R.id.tTitulo).text = if (u == null || u == HOME) "Nueva pestaña" else t.title.ifBlank { u }
                v.findViewById<TextView>(R.id.tSitio).text = if (u == null || u == HOME) "Inicio" else (Uri.parse(u).host?.removePrefix("www.") ?: u) + if (t.dormida) " · dormida" else ""
                val img = v.findViewById<ImageView>(R.id.tFoto)
                if (t.miniatura != null) img.setImageBitmap(t.miniatura) else img.setImageDrawable(null)
                v.setOnClickListener { val i = h.bindingAdapterPosition; if (i >= 0) { d.dismiss(); switchTab(i) } }
                v.findViewById<View>(R.id.tCerrar).setOnClickListener {
                    val i = h.bindingAdapterPosition
                    if (i < 0) return@setOnClickListener
                    if (tabs.size == 1) { d.dismiss(); closeTab(i); return@setOnClickListener }
                    closeTab(i); notifyItemRemoved(i); notifyItemRangeChanged(0, tabs.size); pintaTitulo()
                }
            }
        }
        rv.adapter = ad
        // Deslizar una tarjeta hacia un lado la cierra
        ItemTouchHelper(object : ItemTouchHelper.SimpleCallback(0, ItemTouchHelper.LEFT or ItemTouchHelper.RIGHT) {
            override fun onMove(r: RecyclerView, a: RecyclerView.ViewHolder, b: RecyclerView.ViewHolder) = false
            override fun onSwiped(h: RecyclerView.ViewHolder, dir: Int) {
                val i = h.bindingAdapterPosition
                if (i < 0) return
                if (tabs.size == 1) { d.dismiss(); closeTab(i); return }
                closeTab(i); ad.notifyItemRemoved(i); ad.notifyItemRangeChanged(0, tabs.size); pintaTitulo()
            }
        }).attachToRecyclerView(rv)
        col.addView(rv, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            marginStart = Hojas.dp(this@MainActivity, 10f); marginEnd = Hojas.dp(this@MainActivity, 10f)
        })
        d.show()
        rv.post { rv.scrollToPosition(current) }
    }

    // ---------- Dormir pestañas (como en el escritorio: no duerme si suena algo) ----------

    private fun dormir(t: Tab) {
        if (t.dormida) return
        val st = Bundle(); t.web.saveState(st)
        t.estado = st
        t.urlDormida = t.web.url ?: HOME
        val vieja = t.web
        val i = container.indexOfChild(vieja)
        val nueva = crearWebView()
        porWeb.remove(vieja)
        container.removeView(vieja)
        vieja.destroy()
        t.web = nueva
        t.scriptGeneral = null
        synchronized(t.sitios) { t.sitios.clear() }
        porWeb[nueva] = t
        setupWebView(t)
        if (t.desktopMode) nueva.settings.userAgentString = DESKTOP_UA
        container.addView(nueva, i.coerceAtLeast(0))
        nueva.visibility = View.GONE
        t.dormida = true
    }

    private fun despertar(t: Tab) {
        t.dormida = false
        val st = t.estado
        t.urlDormida?.let { if (it.startsWith("http")) prepararSitio(t, it, esperar = false) }
        val ok = st != null && t.web.restoreState(st) != null
        if (!ok) t.web.loadUrl(t.urlDormida ?: HOME)
        t.estado = null
    }

    private fun revisarSueno() {
        val min = prefs.getInt("dormirMin", 15)
        if (min <= 0) return
        val limite = System.currentTimeMillis() - min * 60_000L
        tabs.forEachIndexed { i, t ->
            if (i == current || t.dormida || t.ultimoUso > limite) return@forEachIndexed
            val u = t.web.url
            if (u == null || u == HOME) return@forEachIndexed
            t.web.evaluateJavascript(JS_SUENA) { r ->
                if (r != "true" && tabs.indexOf(t) != current && !t.dormida) { capturar(t); dormir(t) }
            }
        }
    }

    /** Cada 2 s: si suena un vídeo (para el minireproductor) y, cada minuto, qué pestañas dormir. */
    private val vigilante = object : Runnable {
        override fun run() {
            if (!enPrimerPlano && !esPip()) return
            if (tabs.isNotEmpty()) web.evaluateJavascript(JS_VIDEO) { r ->
                val s = (r ?: "").trim('"')
                val p = s.split('x')
                videoAncho = p.getOrNull(0)?.toIntOrNull() ?: 0
                videoAlto = p.getOrNull(1)?.toIntOrNull() ?: 0
                actualizarPipAuto()
            }
            val ahora = System.currentTimeMillis()
            if (ahora - ultimaRevisionSueno > 60_000L) { ultimaRevisionSueno = ahora; revisarSueno(); guardarContadores() }
            handler.postDelayed(this, 2000)
        }
    }

    // ---------- WebView ----------

    /** Lo que la página de inicio necesita para pintarse: cuenta, accesos, contadores y fondo. */
    private fun pintarHub(v: WebView) {
        val n = totalBloqueados.get()
        val d = JSONObject()
            .put("version", appVersion())
            .put("oscuro", esOscuro())
            .put("buscador", BUSCADORES[buscador]!!.first)
            .put("sesion", Cuenta.sesion)
            .put("nombre", Cuenta.nombre)
            .put("foto", Cuenta.foto ?: JSONObject.NULL)
            .put("accesos", Cuenta.accesos())
            .put("fondo", fondoHub() ?: JSONObject.NULL)
            .put("stats", JSONObject().put("n", n).put("mb", n * KB_POR_BLOQUEO / 1024.0).put("s", n * SEG_POR_BLOQUEO))
        v.evaluateJavascript("window.naviris&&window.naviris($d)", null)
    }

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    private fun setupWebView(t: Tab) {
        val wv = t.web
        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = true
            displayZoomControls = false
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = true
            mediaPlaybackRequiresUserGesture = false
            setGeolocationEnabled(true)
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true)
        aplicarOscurecer(wv)
        wv.alTraducir = { texto -> traducirTexto(texto) }
        // Lo cosmético genérico: la página manda las clases e ids que usa y el motor dice cuáles esconder
        wv.addJavascriptInterface(PuenteBloqueador(t), "NavirisAB")
        registrarCssGeneral(t)

        wv.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val u = request.url
                val scheme = u.scheme ?: return null
                if (scheme != "http" && scheme != "https") return null
                val tt = porWeb[view] ?: return null
                val url = u.toString()
                // La página en sí nunca se bloquea aquí (eso lo decide shouldOverrideUrlLoading)
                if (request.isForMainFrame) { tt.urlPagina = url; tt.hostPagina = u.host ?: ""; prepararSitio(tt, url, esperar = true); return null }
                if (!adblock || tt.sinBloqueo) return null
                val tipo = tipoDe(request)
                if (tipo == "sub_frame") prepararSitio(tt, url, esperar = true)
                return bloqueo(url, tt.urlPagina, tipo, tt)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url.toString()
                val tt = porWeb[view]
                // Enlaces propios del hub (esquema propio en vez de exponer un JavascriptInterface
                // con poderes a cualquier web): solo valen desde la propia página de inicio
                if (url.startsWith("naviris://")) {
                    if (view.url == HOME || view.url == null) enlaceHub(request.url, view)
                    return true
                }
                // Ventana nueva de una web: aún no se sabe si es publicidad
                if (tt?.pendiente != null && request.isForMainFrame && url.startsWith("http")) return !resolverPendiente(tt, url)
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    if (tt != null && request.isForMainFrame) {
                        // Webs que al tocar te mandan a un anuncio: se queda donde estabas
                        val origen = view.url ?: ""
                        if (adblock && !tt.sinBloqueo && origen.startsWith("http") && Adblock.bloquearNavegacion(url, origen)) {
                            contar(tt)
                            avisoRedireccion(view, url)
                            return true
                        }
                        prepararSitio(tt, url, esperar = false)
                    }
                    return false
                }
                if (url.startsWith("file://") || url.startsWith("about:")) return false
                // intent://, mailto:, tel:, whatsapp:… → la app que toque
                try {
                    val i = if (url.startsWith("intent:")) Intent.parseUri(url, Intent.URI_INTENT_SCHEME) else Intent(Intent.ACTION_VIEW, Uri.parse(url))
                    i.addCategory(Intent.CATEGORY_BROWSABLE); i.component = null; i.selector = null
                    startActivity(i)
                } catch (e: Exception) {
                    val fallback = if (url.startsWith("intent:")) try { Intent.parseUri(url, Intent.URI_INTENT_SCHEME).getStringExtra("browser_fallback_url") } catch (x: Exception) { null } else null
                    if (fallback != null) view.loadUrl(fallback)
                }
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                val tt = view?.let { porWeb[it] } ?: return
                if (tt.pendiente != null && url != null && url.startsWith("http")) { if (!resolverPendiente(tt, url)) return }
                val host = url?.let { Uri.parse(it).host } ?: ""
                tt.hostPagina = host
                tt.urlPagina = url ?: ""
                tt.sinBloqueo = host.isNotEmpty() && Cuenta.bloqueadorApagadoEn(host)
                tt.bloqueados.set(0)
                tt.sinTirar = false
                // Si la web llegó sin pasar por las comprobaciones de antes (la sirvió su service worker),
                // su CSS y sus scriptlets entran ahora, algo tarde pero entran
                if (url != null && url.startsWith("http")) prepararSitio(tt, url, esperar = false)?.let { view.evaluateJavascript(it, null) }
                if (view == tabs.getOrNull(current)?.web) {
                    if (url != null && url != HOME && !urlBar.hasFocus()) urlBar.setText(url)
                    if (url == HOME && !urlBar.hasFocus()) urlBar.setText("")
                    pintarIconoSitio(urlBar.hasFocus())
                    pintarEscudo()
                }
            }

            override fun onPageCommitVisible(view: WebView, url: String?) {
                if (url == HOME) pintarHub(view)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                recordHistory(url, view?.title)
                if (url == HOME) view?.let { pintarHub(it) }
                val tt = view?.let { porWeb[it] }
                // ¿La web se desplaza ella sola (por dentro)? Entonces tirar hacia abajo no recarga
                if (tt != null && url != null && url.startsWith("http")) view.evaluateJavascript(
                    "(function(){var s=document.scrollingElement;return !!s&&s.scrollHeight<=innerHeight+4&&document.body&&document.body.scrollHeight<=innerHeight+4})()"
                ) { r -> tt.sinTirar = r == "true" }
                if (adblock && tt?.sinBloqueo != true && (url ?: "").contains("youtube.com")) {
                    // Por si los scriptlets de YouTube no alcanzan un anuncio: se salta solo
                    view?.evaluateJavascript(
                        "(function(){if(window.__cbYT)return;window.__cbYT=1;setInterval(function(){try{var p=document.querySelector('.html5-video-player');var v=document.querySelector('video');if(p&&p.classList.contains('ad-showing')&&v){v.muted=true;if(isFinite(v.duration))v.currentTime=v.duration;}var b=document.querySelector('.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-skip-ad-button');if(b)b.click();}catch(e){}},400);})();",
                        null
                    )
                }
            }
        }

        wv.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (view != tabs.getOrNull(current)?.web) return
                if (newProgress in 1..99) {
                    if (progress.visibility != View.VISIBLE) { progress.alpha = 1f; progress.progress = 0; progress.visibility = View.VISIBLE }
                    progress.setProgress(newProgress * 10, true)
                } else if (progress.visibility == View.VISIBLE) {
                    progress.setProgress(1000, true)
                    progress.animate().alpha(0f).setStartDelay(150).setDuration(220).withEndAction { progress.visibility = View.INVISIBLE; progress.alpha = 1f }.start()
                }
            }

            override fun onReceivedTitle(view: WebView?, title: String?) {
                if (!title.isNullOrBlank()) { t.title = title }
            }

            // Ventanas nuevas. Las que la web abre sola (sin que toques nada) se bloquean siempre;
            // las que abre al tocar, se miran antes de enseñarlas: si van a publicidad no salen
            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
                val abre = porWeb[view] ?: return false
                val host = abre.hostPagina
                val permitido = host in emergentesPermitidas()
                if (!isUserGesture && !permitido) { contar(abre); avisoEmergente(host, null, "Ventana emergente bloqueada"); return false }
                val hit = view.hitTestResult
                val tocoEnlace = hit.type == WebView.HitTestResult.SRC_ANCHOR_TYPE || hit.type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE
                val enlace = if (hit.type == WebView.HitTestResult.SRC_ANCHOR_TYPE) hit.extra else null
                val nueva = Tab(crearWebView())
                porWeb[nueva.web] = nueva
                setupWebView(nueva)
                nueva.pendiente = Pendiente(abre, enlace, tocoEnlace, permitido)
                (resultMsg.obj as WebView.WebViewTransport).webView = nueva.web
                resultMsg.sendToTarget()
                // Si en un rato no ha ido a ninguna parte (las que se abren en blanco y luego saltan a un anuncio)
                handler.postDelayed({ if (nueva.pendiente != null) resolverPendiente(nueva, nueva.web.url ?: "about:blank", fin = true) }, 3000)
                return true
            }

            override fun onCloseWindow(window: WebView) {
                val i = tabs.indexOfFirst { it.web == window }
                if (i >= 0) closeTab(i)
                else porWeb[window]?.let { if (it.pendiente != null) descartarPendiente(it) }
            }

            override fun onShowCustomView(view: View, callback: CustomViewCallback) { entrarPantallaCompleta(view, callback) }
            override fun onHideCustomView() { salirPantallaCompleta() }

            override fun onShowFileChooser(webView: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                archivoCallback?.onReceiveValue(null)
                archivoCallback = cb
                return try {
                    val i = params.createIntent()
                    if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    elegirArchivo.launch(i); true
                } catch (e: Exception) { archivoCallback = null; toast("No hay ninguna app para elegir archivos"); false }
            }

            override fun onPermissionRequest(request: PermissionRequest) { runOnUiThread { permisoWeb(request) } }

            override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                val host = Uri.parse(origin).host ?: origin
                preguntarSitio(host, listOf("geo"), "tu ubicación",
                    arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) { ok ->
                    callback.invoke(origin, ok, false)
                }
            }
        }

        wv.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
            try {
                val name = URLUtil.guessFileName(url, contentDisposition, mimetype)
                val req = DownloadManager.Request(Uri.parse(url)).apply {
                    setMimeType(mimetype)
                    addRequestHeader("User-Agent", userAgent)
                    CookieManager.getInstance().getCookie(url)?.let { addRequestHeader("Cookie", it) }
                    setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                    setTitle(name)
                }
                val dlId = (getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(req)
                recordDownload(name, dlId)
                toast("Descargando $name")
            } catch (e: Exception) {
                toast("No se pudo descargar")
            }
        }

        wv.setFindListener { activeMatchOrdinal, numberOfMatches, _ ->
            findCount.text = if (numberOfMatches > 0) "${activeMatchOrdinal + 1}/$numberOfMatches" else "0/0"
        }
    }

    /** Los enlaces naviris:// de la página de inicio. */
    private fun enlaceHub(u: Uri, view: WebView) {
        when (u.host) {
            "update" -> checkUpdate(false)
            "buscar" -> { val q = u.getQueryParameter("q") ?: ""; if (q.isNotBlank()) cargar(urlDeBusqueda(q), porWeb[view] ?: tab) }
            "cuenta" -> mostrarCuenta()
            "escudo" -> mostrarEscudo()
            "fondo" -> elegirFondo()
            "acceso" -> editarAcceso(u.getQueryParameter("i")?.toIntOrNull() ?: -1)
        }
    }

    // ---------- Bloqueador ----------

    /** El motor decide; aquí se cuenta y se da la respuesta al WebView. */
    private fun bloqueo(url: String, origen: String, tipo: String, t: Tab?): WebResourceResponse? {
        var r = Adblock.comprobar(url, origen, tipo.ifEmpty { "script" })
        if (r == null && tipo.isEmpty()) r = Adblock.comprobar(url, origen, "xmlhttprequest")
        r ?: return null
        if (t != null) contar(t) else totalBloqueados.incrementAndGet()
        if (r.startsWith("data:")) respuestaData(r)?.let { return it }
        // Con un error HTTP la web ve que no cargó (onerror en scripts e imágenes). fetch y XHR
        // los corta antes JS_COSMETICO, para que fallen como con la red caída, igual que en Brave
        return WebResourceResponse("text/plain", "utf-8", 403, "Blocked", mapOf("Cache-Control" to "no-store"), java.io.ByteArrayInputStream(ByteArray(0)))
    }

    private fun contar(t: Tab) {
        t.bloqueados.incrementAndGet()
        totalBloqueados.incrementAndGet()
        if (t === tabs.getOrNull(current)) handler.removeCallbacks(pintaEscudoLuego).also { handler.postDelayed(pintaEscudoLuego, 250) }
    }
    private val pintaEscudoLuego = Runnable { pintarEscudo() }

    /** Los sustitutos de `$redirect` (un vídeo vacío, un script que no hace nada…) para que la web no se rompa. */
    private fun respuestaData(d: String): WebResourceResponse? = try {
        val cab = d.substringAfter("data:").substringBefore(',')
        val cuerpo = d.substringAfter(',')
        val mime = cab.substringBefore(';').ifBlank { "text/plain" }
        val bytes = if (cab.endsWith(";base64")) Base64.decode(cuerpo, Base64.DEFAULT) else Uri.decode(cuerpo).toByteArray()
        WebResourceResponse(mime, "utf-8", java.io.ByteArrayInputStream(bytes))
    } catch (e: Exception) { null }

    /** De qué tipo es una petición (el motor de Brave lo necesita). "" = no se sabe: script o datos. */
    private fun tipoDe(r: WebResourceRequest): String {
        val h = r.requestHeaders
        (h["Sec-Fetch-Dest"] ?: h["sec-fetch-dest"])?.let {
            return when (it) {
                "script", "serviceworker", "sharedworker", "worker" -> "script"
                "image" -> "image"; "style" -> "stylesheet"; "iframe", "frame", "embed", "object" -> "sub_frame"
                "font" -> "font"; "video", "audio", "track" -> "media"; "empty" -> "xmlhttprequest"
                else -> "other"
            }
        }
        val accept = h["Accept"] ?: h["accept"] ?: ""
        if (accept.startsWith("text/html")) return "sub_frame"
        if (accept.startsWith("image/")) return "image"
        if (accept.startsWith("text/css")) return "stylesheet"
        val p = (r.url.path ?: "").lowercase()
        return when {
            p.endsWith(".js") || p.endsWith(".mjs") -> "script"
            p.endsWith(".css") -> "stylesheet"
            Regex("\\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$").containsMatchIn(p) -> "image"
            Regex("\\.(mp4|webm|m3u8|mpd|ts|m4s|mp3|m4a|aac|ogg)$").containsMatchIn(p) -> "media"
            Regex("\\.(woff2?|ttf|otf|eot)$").containsMatchIn(p) -> "font"
            else -> ""
        }
    }

    /** Lo que hacen los service workers (YouTube, por ejemplo, sirve mucho desde el suyo) también pasa por el bloqueador. */
    private fun bloqueoEnServiceWorkers() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_SHOULD_INTERCEPT_REQUEST)) return
        try {
            ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(object : ServiceWorkerClientCompat() {
                override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? {
                    if (!adblock) return null
                    val u = request.url
                    if (u.scheme != "http" && u.scheme != "https") return null
                    if (Cuenta.bloqueadorApagadoEn(u.host ?: "")) return null
                    return bloqueo(u.toString(), "${u.scheme}://${u.host}/", tipoDe(request), null)
                }
            })
        } catch (e: Exception) {}
    }

    private fun origenDe(u: Uri): String? {
        val s = u.scheme; val h = u.host ?: return null
        if (s != "http" && s != "https") return null
        return "$s://$h" + if (u.port > 0) ":${u.port}" else ""
    }

    /**
     * Deja registrados, para cuando se cree el documento de esa web (en la pestaña o en un iframe),
     * su CSS y sus scriptlets. Va ANTES de que la página exista, así los scriptlets llegan a tiempo
     * y no les afecta la CSP de la web. Devuelve el JS si es la primera vez para esa web (para
     * meterlo también a mano si el documento ya existía), o null.
     */
    private fun prepararSitio(t: Tab, url: String, esperar: Boolean): String? {
        if (!adblock || !scriptsAlEmpezar || !Adblock.listo) return null
        val u = Uri.parse(url)
        val o = origenDe(u) ?: return null
        if (Cuenta.bloqueadorApagadoEn(u.host ?: "")) return null
        synchronized(t.sitios) { if (t.sitios.containsKey(o)) return null; t.sitios[o] = null }
        val c = Adblock.cosmetico(url)
        val js = Adblock.jsEstilo("nav-ab-s", c.css) + c.script
        if (js.isEmpty()) return null
        val w = t.web
        val registrar = Runnable {
            if (t.web !== w) return@Runnable
            try {
                val hnd = WebViewCompat.addDocumentStartJavaScript(w, js, setOf(o))
                synchronized(t.sitios) {
                    t.sitios[o] = hnd
                    // Tope por pestaña: los de las webs más viejas se quitan
                    while (t.sitios.size > 80) { val k = t.sitios.keys.first(); try { t.sitios.remove(k)?.remove() } catch (e: Exception) {} }
                }
            } catch (e: Exception) {}
        }
        if (Looper.myLooper() == Looper.getMainLooper()) registrar.run()
        else {
            val l = CountDownLatch(1)
            handler.post { registrar.run(); l.countDown() }
            // La petición del documento espera un instante a que el script quede puesto
            if (esperar) try { l.await(400, TimeUnit.MILLISECONDS) } catch (e: Exception) {}
        }
        return js
    }

    /** El script genérico va en todas las webs (también en iframes), antes de pintar nada. */
    private fun registrarCssGeneral(t: Tab) {
        if (!adblock || t.scriptGeneral != null || !Adblock.listo || !scriptsAlEmpezar) return
        try { t.scriptGeneral = WebViewCompat.addDocumentStartJavaScript(t.web, JS_COSMETICO, setOf("*")) } catch (e: Exception) {}
    }

    private fun quitarScripts(t: Tab) {
        try { t.scriptGeneral?.remove() } catch (e: Exception) {}
        t.scriptGeneral = null
        synchronized(t.sitios) { t.sitios.values.forEach { try { it?.remove() } catch (e: Exception) {} }; t.sitios.clear() }
    }

    /** Lo único que ve una web de Naviris: le pasa sus clases e ids y recibe qué esconder. */
    private inner class PuenteBloqueador(private val t: Tab) {
        /** ¿Se corta este fetch/XHR? (sí → la web lo ve fallar como sin red) */
        @JavascriptInterface
        fun bloq(url: String?, pagina: String?): Boolean {
            if (!adblock || t.sinBloqueo || url == null || !url.startsWith("http")) return false
            val r = try { Adblock.comprobar(url, pagina ?: t.urlPagina, "xmlhttprequest") } catch (e: Throwable) { null }
            if (r != "") return false // nada que bloquear, o tiene sustituto (eso lo da shouldInterceptRequest)
            contar(t)
            return true
        }

        @JavascriptInterface
        fun sel(url: String?, clases: String?, ids: String?): String {
            if (!adblock || url == null || !url.startsWith("http")) return ""
            val host = try { Uri.parse(url).host ?: "" } catch (e: Exception) { "" }
            if (Cuenta.bloqueadorApagadoEn(host)) return ""
            return try { Adblock.claseId(url, clases ?: "[]", ids ?: "[]") } catch (e: Throwable) { "" }
        }
    }

    // ---------- Ventanas emergentes y redirecciones de publicidad ----------

    /** Webs donde un inicio de sesión abre una ventana de otra web (Google, Apple, PayPal…). */
    private val SITIOS_DE_ENTRADA = setOf(
        "google.com", "apple.com", "microsoftonline.com", "live.com", "microsoft.com", "facebook.com", "github.com",
        "discord.com", "twitter.com", "x.com", "paypal.com", "stripe.com", "spotify.com", "twitch.tv", "steamcommunity.com",
        "steampowered.com", "auth0.com", "okta.com", "yahoo.com", "amazon.com", "tiktok.com", "instagram.com", "linkedin.com",
        "mercadopago.com", "mercadolibre.com", "epicgames.com", "playstation.com", "xbox.com", "riotgames.com"
    )

    /**
     * Decide qué hacer con una ventana que abrió una web, en cuanto se sabe adónde va.
     * true = se enseña como pestaña; false = era publicidad y se cerró.
     */
    private fun resolverPendiente(t: Tab, url: String, fin: Boolean = false): Boolean {
        val p = t.pendiente ?: return true
        val enBlanco = url.isBlank() || url.startsWith("about:")
        if (enBlanco && !fin) return true // aún no va a ninguna parte
        t.pendiente = null
        if (enBlanco) {
            // Se abrió en blanco y no fue a ningún sitio: si nadie tocó un enlace, fuera
            if (p.tocoEnlace || p.permitido) aceptarPendiente(t) else descartarPendiente(t)
            return p.tocoEnlace || p.permitido
        }
        val sitio = p.abre.hostPagina
        val conBloqueo = adblock && !p.abre.sinBloqueo
        val host = Uri.parse(url).host ?: ""
        val mismoSitio = host.isNotEmpty() && Adblock.base(host) == Adblock.base(sitio)
        val deEnlace = p.enlace?.let { Uri.parse(it).host }?.let { Adblock.base(it) == Adblock.base(host) } ?: false
        val esEntrada = Adblock.base(host) in SITIOS_DE_ENTRADA
        when {
            conBloqueo && Adblock.bloquearEmergente(url, p.abre.urlPagina) -> {
                descartarPendiente(t); contar(p.abre)
                avisoEmergente(sitio, url, "Ventana de publicidad bloqueada")
                return false
            }
            // Tocaste algo que no era ese enlace y la web abrió OTRA web: así funcionan los anuncios
            // de las webs de series y películas («al tocar el vídeo se abre una pestaña»)
            conBloqueo && !p.permitido && !mismoSitio && !deEnlace && !esEntrada -> {
                descartarPendiente(t); contar(p.abre)
                avisoEmergente(sitio, url, "Ventana emergente bloqueada")
                return false
            }
        }
        aceptarPendiente(t)
        return true
    }

    private fun aceptarPendiente(t: Tab) {
        if (tabs.contains(t)) return
        capturar(tab)
        container.addView(t.web)
        t.web.visibility = View.GONE
        tabs.add(t)
        switchTab(tabs.size - 1)
    }

    private fun descartarPendiente(t: Tab) {
        t.pendiente = null
        porWeb.remove(t.web)
        handler.post { try { t.web.stopLoading(); t.web.destroy() } catch (e: Exception) {} }
    }

    private fun emergentesPermitidas(): Set<String> = prefs.getStringSet("emergentes", emptySet())!!
    private var ultimoAviso = 0L

    private fun avisoEmergente(host: String, url: String?, texto: String) {
        val ahora = System.currentTimeMillis()
        if (host.isEmpty() || ahora - ultimoAviso < 2500) return
        ultimoAviso = ahora
        Snackbar.make(container, texto, Snackbar.LENGTH_LONG)
            .setAnchorView(barraAbajo)
            .setAction("Permitir aquí") {
                prefs.edit().putStringSet("emergentes", emergentesPermitidas() + host).apply()
                if (url != null) newTab(url, enfocar = false) else toast("Ventanas permitidas en $host")
            }.show()
    }

    private fun avisoRedireccion(view: WebView, url: String) {
        val ahora = System.currentTimeMillis()
        if (ahora - ultimoAviso < 2500) return
        ultimoAviso = ahora
        Snackbar.make(container, "Redirección a publicidad bloqueada", Snackbar.LENGTH_LONG)
            .setAnchorView(barraAbajo)
            .setAction("Abrir igual") { view.loadUrl(url) } // loadUrl no vuelve a pasar por el bloqueo
            .show()
    }

    // ---------- Barra de arriba ----------

    private fun pintarIconoSitio(enfocada: Boolean) {
        val u = if (tabs.isEmpty()) null else web.url
        icSitio.setImageResource(
            when {
                enfocada || u == null || u == HOME -> R.drawable.ic_buscar
                u.startsWith("https://") -> R.drawable.ic_candado
                else -> R.drawable.ic_info
            }
        )
    }

    private fun pintarEscudo() {
        if (tabs.isEmpty()) return
        val apagado = !adblock || tab.sinBloqueo
        icEscudo.imageTintList = android.content.res.ColorStateList.valueOf(getColor(if (apagado) R.color.dim else R.color.marca))
        val n = tab.bloqueados.get()
        if (apagado || n <= 0) escudoN.visibility = View.GONE
        else {
            val txt = if (n > 99) "99+" else n.toString()
            if (escudoN.visibility != View.VISIBLE) { escudoN.scaleX = 0f; escudoN.scaleY = 0f; escudoN.visibility = View.VISIBLE; escudoN.animate().scaleX(1f).scaleY(1f).setDuration(160).start() }
            escudoN.text = txt
        }
    }

    private fun urlDeBusqueda(q: String) = BUSCADORES[buscador]!!.second + Uri.encode(q)

    private fun go(input: String) {
        val t = input.trim()
        if (t.isEmpty()) return
        val url = when {
            t.startsWith("http://") || t.startsWith("https://") -> t
            !t.contains(" ") && t.contains(".") -> "https://$t"
            else -> urlDeBusqueda(t)
        }
        urlBar.dismissDropDown()
        cargar(url)
        hideKeyboard()
        urlBar.clearFocus()
        web.requestFocus()
    }

    // ---------- Permisos de las webs (cámara, micro, ubicación), recordados por sitio ----------

    private fun decision(host: String, recurso: String): Boolean? {
        val s = prefs.getStringSet("permisosSitio", emptySet())!!
        return when {
            "$host|$recurso|1" in s -> true
            "$host|$recurso|0" in s -> false
            else -> null
        }
    }

    private fun recordar(host: String, recursos: List<String>, ok: Boolean) {
        val s = prefs.getStringSet("permisosSitio", emptySet())!!.toMutableSet()
        for (r in recursos) { s.remove("$host|$r|1"); s.remove("$host|$r|0"); s.add("$host|$r|${if (ok) 1 else 0}") }
        prefs.edit().putStringSet("permisosSitio", s).apply()
    }

    private fun conPermisosAndroid(perms: Array<String>, siguiente: (Boolean) -> Unit) {
        val faltan = perms.filter { ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED }
        // Ubicación: con la aproximada basta. Cámara y micro: hacen falta los dos que se piden
        val bastaUno = perms.contains(Manifest.permission.ACCESS_COARSE_LOCATION)
        if (faltan.isEmpty() || (bastaUno && faltan.size < perms.size)) { siguiente(true); return }
        trasPermisos = siguiente
        pedirPermisos.launch(faltan.toTypedArray())
    }

    /** Pregunta una vez por sitio y lo recuerda; luego pide el permiso de Android si hace falta. */
    private fun preguntarSitio(host: String, recursos: List<String>, nombre: String, perms: Array<String>, fin: (Boolean) -> Unit) {
        val decididas = recursos.map { decision(host, it) }
        val seguir: (Boolean) -> Unit = { ok -> if (ok) conPermisosAndroid(perms, fin) else fin(false) }
        when {
            decididas.all { it == true } -> seguir(true)
            decididas.any { it == false } -> seguir(false)
            else -> AlertDialog.Builder(this)
                .setTitle(host)
                .setMessage("Esta web quiere usar $nombre.")
                .setPositiveButton("Permitir") { _, _ -> recordar(host, recursos, true); seguir(true) }
                .setNegativeButton("Bloquear") { _, _ -> recordar(host, recursos, false); seguir(false) }
                .setOnCancelListener { fin(false) }
                .show()
        }
    }

    private fun permisoWeb(request: PermissionRequest) {
        val host = request.origin.host ?: ""
        val siempre = request.resources.filter { it == PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID } // DRM (Netflix, Crunchyroll)
        val pide = request.resources.filter { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE || it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }
        if (pide.isEmpty()) { if (siempre.isEmpty()) request.deny() else request.grant(siempre.toTypedArray()); return }
        val claves = pide.map { if (it == PermissionRequest.RESOURCE_VIDEO_CAPTURE) "cam" else "mic" }
        val nombre = claves.joinToString(" y ") { if (it == "cam") "la cámara" else "el micrófono" }
        val perms = claves.map { if (it == "cam") Manifest.permission.CAMERA else Manifest.permission.RECORD_AUDIO }.toTypedArray()
        preguntarSitio(host, claves, nombre, perms) { ok ->
            try {
                when {
                    ok -> request.grant((siempre + pide).toTypedArray())
                    siempre.isNotEmpty() -> request.grant(siempre.toTypedArray())
                    else -> request.deny()
                }
            } catch (e: Exception) { /* la web ya no lo espera */ }
        }
    }

    // ---------- Vídeo a pantalla completa y minireproductor ----------

    private fun entrarPantallaCompleta(view: View, callback: WebChromeClient.CustomViewCallback) {
        if (vistaCompleta != null) { callback.onCustomViewHidden(); return }
        vistaCompleta = view
        callbackCompleta = callback
        view.setBackgroundColor(Color.BLACK)
        (window.decorView as ViewGroup).addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        WindowCompat.getInsetsController(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
        requestedOrientation = if (videoAncho > 0 && videoAlto > videoAncho) ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
        else ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        actualizarPipAuto()
    }

    private fun salirPantallaCompleta() {
        val v = vistaCompleta ?: return
        (window.decorView as ViewGroup).removeView(v)
        vistaCompleta = null
        try { callbackCompleta?.onCustomViewHidden() } catch (e: Exception) {}
        callbackCompleta = null
        WindowCompat.getInsetsController(window, window.decorView).show(WindowInsetsCompat.Type.systemBars())
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        actualizarPipAuto()
    }

    private fun esPip() = Build.VERSION.SDK_INT >= 24 && isInPictureInPictureMode

    private fun pipSoportado() = Build.VERSION.SDK_INT >= 26 &&
        packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)

    private fun parametrosPip(auto: Boolean): PictureInPictureParams? {
        if (Build.VERSION.SDK_INT < 26) return null
        var w = if (videoAncho <= 0 || videoAlto <= 0) 16 else videoAncho
        var h = if (videoAncho <= 0 || videoAlto <= 0) 9 else videoAlto
        // Android solo acepta proporciones entre 1:2,39 y 2,39:1
        val r = w.toDouble() / h
        if (r > 2.39) { w = 239; h = 100 } else if (r < 1 / 2.39) { w = 100; h = 239 }
        val b = PictureInPictureParams.Builder().setAspectRatio(Rational(w, h))
        if (Build.VERSION.SDK_INT >= 31) b.setAutoEnterEnabled(auto).setSeamlessResizeEnabled(true)
        return b.build()
    }

    /** Android 12+: al salir con un vídeo sonando entra solo en el minireproductor (con el gesto de inicio). */
    private fun actualizarPipAuto() {
        if (Build.VERSION.SDK_INT < 31 || !pipSoportado()) return
        try { setPictureInPictureParams(parametrosPip(videoSonando && prefs.getBoolean("pipAuto", true))!!) } catch (e: Exception) {}
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        // Android 8-11: no hay entrada automática, se pide aquí
        if (Build.VERSION.SDK_INT in 26..30 && videoSonando && prefs.getBoolean("pipAuto", true)) entrarMinireproductor(false)
    }

    private fun entrarMinireproductor(avisar: Boolean) {
        if (!pipSoportado()) { if (avisar) toast("Tu móvil no tiene minireproductor"); return }
        if (vistaCompleta != null) {
            try { enterPictureInPictureMode(parametrosPip(false)!!) } catch (e: Exception) { if (avisar) toast("No se pudo abrir el minireproductor") }
            return
        }
        // Se mide el vídeo antes de abrir, para que la ventanita tenga su forma (y si está en pausa, se reanuda)
        web.evaluateJavascript(JS_ALGUN_VIDEO) { r ->
            val p = (r ?: "").trim('"').split('x')
            val w = p.getOrNull(0)?.toIntOrNull() ?: 0
            val h = p.getOrNull(1)?.toIntOrNull() ?: 0
            if (w == 0) { if (avisar) toast("No hay ningún vídeo en esta página"); return@evaluateJavascript }
            videoAncho = w; videoAlto = h
            if (!videoSonando) web.evaluateJavascript("(function(){var v=document.querySelector('video');if(v&&v.paused)v.play()})()", null)
            try { enterPictureInPictureMode(parametrosPip(false)!!) } catch (e: Exception) { if (avisar) toast("No se pudo abrir el minireproductor") }
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        barra.visibility = if (isInPictureInPictureMode) View.GONE else View.VISIBLE
        if (isInPictureInPictureMode) {
            estuvoEnPip = true
            findBar.visibility = View.GONE
            progress.visibility = View.GONE
            if (vistaCompleta == null) web.evaluateJavascript(JS_PIP_ENTRAR, null)
            handler.removeCallbacks(vigilante); handler.postDelayed(vigilante, 2000)
        } else {
            web.evaluateJavascript(JS_PIP_SALIR, null)
        }
    }

    // ---------- Traductor ----------

    private fun traducirTexto(texto: String) {
        val d = AlertDialog.Builder(this)
            .setTitle("Traduciendo…")
            .setMessage(texto.take(400))
            .setPositiveButton("Copiar", null)
            .setNegativeButton("Cerrar", null)
            .show()
        d.getButton(AlertDialog.BUTTON_POSITIVE).isEnabled = false
        Thread {
            try {
                val r = Traductor.traducir(texto)
                runOnUiThread {
                    if (!d.isShowing) return@runOnUiThread
                    val de = Traductor.nombreIdioma(r.origen)
                    d.setTitle(if (de.isNotEmpty()) "Traducción · del $de" else "Traducción")
                    d.setMessage(r.texto)
                    d.getButton(AlertDialog.BUTTON_POSITIVE).apply {
                        isEnabled = true
                        setOnClickListener {
                            (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager)
                                .setPrimaryClip(ClipData.newPlainText("Traducción", r.texto))
                            toast("Traducción copiada")
                        }
                    }
                }
            } catch (e: Exception) {
                runOnUiThread { if (d.isShowing) { d.setTitle("Sin traducción"); d.setMessage("No se pudo traducir (¿sin conexión?).") } }
            }
        }.start()
    }

    private fun traducirPagina() {
        val u = web.url
        if (u == null || !u.startsWith("http")) { toast("Abre una página primero"); return }
        web.loadUrl("https://translate.google.com/translate?sl=auto&tl=${Traductor.idiomaDestino()}&u=" + Uri.encode(u))
    }

    // ---------- Menú: hoja con botones grandes, como Brave y Edge ----------

    private fun mostrarMenu() {
        val (d, col) = Hojas.nueva(this)
        val u = currentBookmarkable()
        val marcado = u != null && Cuenta.tieneMarcador(u)
        val acciones = listOf(
            Accion(if (marcado) R.drawable.ic_marcado else R.drawable.ic_marcar, if (marcado) "Guardado" else "Guardar", marcado) { toggleBookmark() },
            Accion(R.drawable.ic_marcadores, "Marcadores") { showBookmarks() },
            Accion(R.drawable.ic_historial, "Historial") { showHistory() },
            Accion(R.drawable.ic_descargas, "Descargas") { showDownloads() },
            Accion(R.drawable.ic_traducir, "Traducir") { traducirPagina() },
            Accion(R.drawable.ic_pip, "Minirepro­ductor") { entrarMinireproductor(true) },
            Accion(R.drawable.ic_rat, "Rat Tool") { openRatTool() },
            Accion(R.drawable.ic_buscarpagina, "Buscar en la página") { openFindBar() },
            Accion(R.drawable.ic_escritorio, "Versión de escritorio", tab.desktopMode) { toggleDesktopMode() },
            Accion(R.drawable.ic_compartir, "Compartir") { shareUrl() },
            Accion(R.drawable.ic_claves, "Contraseñas") { startActivity(Intent(this, PasswordActivity::class.java)) },
            Accion(R.drawable.ic_ajustes, "Ajustes") { showAjustes() }
        )
        col.addView(Hojas.rejilla(this, acciones) { d.dismiss() })
        col.addView(Hojas.separador(this))
        col.addView(Hojas.fila(this, Fila(R.drawable.ic_cuenta,
            if (Cuenta.sesion) Cuenta.nombre else "Iniciar sesión",
            if (Cuenta.sesion) "Marcadores y accesos sincronizados con el ordenador" else "Sincroniza con Naviris del ordenador") { mostrarCuenta() }) { d.dismiss() })
        col.addView(Hojas.fila(this, Fila(R.drawable.ic_actualizar, "Buscar actualización", "Tienes la ${appVersion()}") { checkUpdate(false) }) { d.dismiss() })
        col.addView(Hojas.fila(this, Fila(R.drawable.ic_info, "Acerca de Naviris") { showAbout() }) { d.dismiss() })
        d.show()
    }

    private fun cambiarBloqueador(on: Boolean) {
        adblock = on
        prefs.edit().putBoolean("adblock", adblock).apply()
        if (on) tabs.forEach { registrarCssGeneral(it) } else tabs.forEach { quitarScripts(it) }
        pintarEscudo()
        web.reload()
    }

    // ---------- Fondo de la página de inicio ----------

    private var fondoGaleriaCache: String? = null
    private fun archivoFondo() = File(filesDir, "fondo_inicio.jpg")

    /** Las fotos de Naviris: las 3 primeras tienen versión clara y oscura; las demás valen para los dos temas. */
    private fun fotoNaviris(n: Int) = if (n <= 3) "fondos/${if (esOscuro()) "oscuro" else "claro"}-$n.jpg" else "fondos/color-$n.jpg"

    /** Lo que se pinta de fondo: null = una de las fotos de Naviris, la que toque. */
    private fun fondoHub(): String? {
        val f = prefs.getString("fondoInicio", "fotos")
        f?.removePrefix("foto")?.toIntOrNull()?.takeIf { it in 1..FOTOS_NAVIRIS }?.let { return fotoNaviris(it) }
        return when (f) {
            "ordenador" -> Cuenta.fondo(esOscuro())
            "liso" -> "liso"
            "galeria" -> fondoGaleriaCache ?: try {
                "data:image/jpeg;base64," + Base64.encodeToString(archivoFondo().readBytes(), Base64.NO_WRAP)
            } catch (e: Exception) { null }.also { fondoGaleriaCache = it }
            else -> null
        }
    }

    private fun ponerFondo(v: String) {
        prefs.edit().putString("fondoInicio", v).apply()
        tabs.forEach { t -> if (t.web.url == HOME) pintarHub(t.web) }
    }

    private fun guardarFondoGaleria(uri: Uri) {
        Thread {
            try {
                // Se guarda reducida (como mucho 1440 px de alto): pesa poco y carga al momento
                val opts = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
                contentResolver.openInputStream(uri)?.use { android.graphics.BitmapFactory.decodeStream(it, null, opts) }
                var muestra = 1
                while (opts.outHeight / (muestra * 2) >= 1440 && opts.outWidth / (muestra * 2) >= 810) muestra *= 2
                val bmp = contentResolver.openInputStream(uri)?.use {
                    android.graphics.BitmapFactory.decodeStream(it, null, android.graphics.BitmapFactory.Options().apply { inSampleSize = muestra })
                } ?: throw Exception()
                val esc = minOf(1f, 1440f / bmp.height, 1440f / bmp.width)
                val fin = if (esc < 1f) Bitmap.createScaledBitmap(bmp, (bmp.width * esc).toInt(), (bmp.height * esc).toInt(), true) else bmp
                archivoFondo().outputStream().use { fin.compress(Bitmap.CompressFormat.JPEG, 82, it) }
                fondoGaleriaCache = null
                runOnUiThread { ponerFondo("galeria") }
            } catch (e: Exception) { runOnUiThread { toast("No se pudo usar esa foto") } }
        }.start()
    }

    private fun elegirFondo() {
        val (d, col) = Hojas.nueva(this, "Fondo de la página de inicio")
        val actual = prefs.getString("fondoInicio", "fotos")
        // Las fotos de Naviris, en miniatura y en una tira que se desliza
        val tira = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false; clipToPadding = false
            setPadding(Hojas.dp(this@MainActivity, 16f), 0, Hojas.dp(this@MainActivity, 16f), Hojas.dp(this@MainActivity, 8f)) }
        val fila = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        tira.addView(fila)
        var marcoElegido: View? = null
        for (n in 1..FOTOS_NAVIRIS) {
            val sel = actual == "foto$n"
            val marco = FrameLayout(this).apply {
                background = android.graphics.drawable.GradientDrawable().apply {
                    cornerRadius = Hojas.dp(this@MainActivity, 16f).toFloat()
                    setStroke(Hojas.dp(this@MainActivity, if (sel) 3f else 0f), getColor(R.color.marca))
                }
                setPadding(Hojas.dp(this@MainActivity, 3f), Hojas.dp(this@MainActivity, 3f), Hojas.dp(this@MainActivity, 3f), Hojas.dp(this@MainActivity, 3f))
                setOnClickListener { d.dismiss(); ponerFondo("foto$n") }
            }
            val img = com.google.android.material.imageview.ShapeableImageView(this).apply {
                scaleType = ImageView.ScaleType.CENTER_CROP
                shapeAppearanceModel = shapeAppearanceModel.withCornerSize(Hojas.dp(this@MainActivity, 13f).toFloat())
                try {
                    assets.open(fotoNaviris(n)).use {
                        setImageBitmap(android.graphics.BitmapFactory.decodeStream(it, null, android.graphics.BitmapFactory.Options().apply { inSampleSize = 4 }))
                    }
                } catch (e: Exception) {}
            }
            marco.addView(img, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            fila.addView(marco, LinearLayout.LayoutParams(Hojas.dp(this, 96f), Hojas.dp(this, 170f)).apply {
                marginStart = Hojas.dp(this@MainActivity, 4f); marginEnd = Hojas.dp(this@MainActivity, 4f)
            })
            if (sel) marcoElegido = marco
        }
        col.addView(tira)
        marcoElegido?.let { m -> tira.post { tira.scrollTo(maxOf(0, m.left - Hojas.dp(this, 120f)), 0) } }
        val filas = mutableListOf(
            Fila(if (actual == "fotos") R.drawable.ic_marcado else R.drawable.ic_sincronizar, "Una distinta cada vez", "Entre las $FOTOS_NAVIRIS fotos de Naviris") { ponerFondo("fotos") },
            Fila(if (actual == "galeria") R.drawable.ic_marcado else R.drawable.ic_descargas, "Elegir una foto tuya", "De la galería del móvil") { elegirFoto.launch("image/*") }
        )
        if (Cuenta.fondo(esOscuro()) != null)
            filas.add(Fila(if (actual == "ordenador") R.drawable.ic_marcado else R.drawable.ic_escritorio, "El del ordenador", "La foto que tienes en Naviris del ordenador") { ponerFondo("ordenador") })
        filas.add(Fila(if (actual == "liso") R.drawable.ic_marcado else R.drawable.ic_oscuro, "Sin foto", "Solo el color del tema") { ponerFondo("liso") })
        filas.forEach { col.addView(Hojas.fila(this, it) { d.dismiss() }) }
        d.show()
    }

    // ---------- Escudo: lo bloqueado en esta página y el interruptor por sitio ----------

    private fun mostrarEscudo() {
        val host = tab.hostPagina.removePrefix("www.")
        val enWeb = host.isNotEmpty() && (web.url ?: "").startsWith("http")
        val (d, col) = Hojas.nueva(this)
        val cab = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL
            setPadding(Hojas.dp(this@MainActivity, 22f), Hojas.dp(this@MainActivity, 4f), Hojas.dp(this@MainActivity, 22f), Hojas.dp(this@MainActivity, 12f))
        }
        val n = tab.bloqueados.get()
        cab.addView(ImageView(this).apply {
            setImageResource(R.drawable.ic_escudo)
            imageTintList = android.content.res.ColorStateList.valueOf(getColor(if (!adblock || tab.sinBloqueo) R.color.dim else R.color.marca))
        }, LinearLayout.LayoutParams(Hojas.dp(this, 40f), Hojas.dp(this, 40f)))
        cab.addView(TextView(this).apply {
            text = if (enWeb) host else "Bloqueador de Naviris"
            textSize = 17f; setTypeface(typeface, android.graphics.Typeface.BOLD); setTextColor(getColor(R.color.text)); gravity = Gravity.CENTER
            setPadding(0, Hojas.dp(this@MainActivity, 8f), 0, 0)
        })
        cab.addView(TextView(this).apply {
            text = when {
                !adblock -> "El bloqueador está apagado"
                tab.sinBloqueo -> "Apagado en esta web"
                !enWeb -> "${"%,d".format(totalBloqueados.get()).replace(',', '.')} anuncios y rastreadores bloqueados en total"
                n == 0 -> "Nada bloqueado en esta página"
                n == 1 -> "1 anuncio o rastreador bloqueado en esta página"
                else -> "$n anuncios y rastreadores bloqueados en esta página"
            }
            textSize = 13.5f; setTextColor(getColor(R.color.muted)); gravity = Gravity.CENTER
            setPadding(0, Hojas.dp(this@MainActivity, 4f), 0, 0)
        })
        col.addView(cab)
        col.addView(Hojas.separador(this))
        if (enWeb && adblock) col.addView(Hojas.fila(this, Fila(R.drawable.ic_escudo, "Bloquear anuncios en esta web",
            "Si una web no funciona bien, apágalo solo aquí. Se sincroniza con el ordenador", interruptor = !tab.sinBloqueo) {
            val apagar = !tab.sinBloqueo
            Cuenta.cambiarListaBlanca(host, apagar)
            tabs.filter { it.hostPagina.removePrefix("www.").endsWith(host) }.forEach { it.sinBloqueo = apagar }
            pintarEscudo()
            d.setOnDismissListener { web.reload() }
        }) { d.dismiss() })
        if (enWeb && adblock) {
            val permitidas = tab.hostPagina in emergentesPermitidas()
            col.addView(Hojas.fila(this, Fila(R.drawable.ic_pestana, "Permitir ventanas emergentes", "Solo en esta web", interruptor = permitidas) {
                val s = emergentesPermitidas().toMutableSet()
                if (!s.remove(tab.hostPagina)) s.add(tab.hostPagina)
                prefs.edit().putStringSet("emergentes", s).apply()
            }) { d.dismiss() })
        }
        col.addView(Hojas.fila(this, Fila(R.drawable.ic_escudo, "Bloqueador en todas las webs",
            "${"%,d".format(Adblock.reglas).replace(',', '.')} reglas · las mismas listas que Brave", interruptor = adblock) {
            d.setOnDismissListener { cambiarBloqueador(!adblock) }
        }) { d.dismiss() })
        d.show()
    }

    // ---------- Cuenta: la misma del Naviris del ordenador ----------

    private fun mostrarCuenta() {
        if (!Cuenta.sesion) { entrarEnCuenta(); return }
        val cuando = Cuenta.ultimaSync.let {
            if (it == 0L) "aún no" else java.text.SimpleDateFormat("dd/MM HH:mm", java.util.Locale("es")).format(java.util.Date(it))
        }
        Hojas.lista(this, Cuenta.nombre, listOf(
            Fila(R.drawable.ic_cuenta, Cuenta.email ?: "", "Marcadores, accesos, fondo y webs sin bloqueador") {},
            Fila(R.drawable.ic_sincronizar, "Sincronizar ahora", "Última vez: $cuando") {
                Cuenta.bajar(); Cuenta.subirLuego(); toast("Sincronizando…")
            },
            Fila(R.drawable.ic_cerrar, "Cerrar sesión", "Lo guardado en el móvil se queda", peligro = true) {
                Cuenta.salir(); toast("Sesión cerrada"); tabs.forEach { t -> if (t.web.url == HOME) pintarHub(t.web) }
            }
        ))
    }

    private fun entrarEnCuenta() {
        val (d, col) = Hojas.nueva(this, "Tu cuenta de Naviris")
        val pad = Hojas.dp(this, 22f)
        col.addView(TextView(this).apply {
            text = "La misma del Naviris del ordenador: tus marcadores, accesos y fondo, en los dos sitios."
            textSize = 13.5f; setTextColor(getColor(R.color.muted)); setPadding(pad, 0, pad, Hojas.dp(this@MainActivity, 14f))
        })
        fun campo(pista: String, tipo: Int) = EditText(this).apply {
            // setSingleLine antes que inputType: al revés quita el ocultar de la contraseña
            hint = pista; setSingleLine(true); inputType = tipo
            setBackgroundResource(R.drawable.pildora); setPadding(pad, 0, pad, 0)
            setTextColor(getColor(R.color.text)); setHintTextColor(getColor(R.color.dim)); textSize = 15f
        }
        val correo = campo("Correo", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
        val clave = campo("Contraseña", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD).apply {
            transformationMethod = android.text.method.PasswordTransformationMethod.getInstance(); typeface = android.graphics.Typeface.DEFAULT
        }
        val lp = { LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Hojas.dp(this, 50f)).apply { marginStart = Hojas.dp(this@MainActivity, 18f); marginEnd = Hojas.dp(this@MainActivity, 18f); bottomMargin = Hojas.dp(this@MainActivity, 10f) } }
        col.addView(correo, lp()); col.addView(clave, lp())
        val error = TextView(this).apply { textSize = 13f; setTextColor(getColor(R.color.danger)); setPadding(pad, 0, pad, Hojas.dp(this@MainActivity, 6f)); visibility = View.GONE }
        col.addView(error)
        val botones = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; setPadding(Hojas.dp(this@MainActivity, 18f), Hojas.dp(this@MainActivity, 4f), Hojas.dp(this@MainActivity, 18f), 0) }
        val crear = com.google.android.material.button.MaterialButton(this, null, com.google.android.material.R.attr.materialButtonOutlinedStyle).apply {
            text = "Crear cuenta"; isAllCaps = false; setTextColor(getColor(R.color.text))
        }
        val entrar = com.google.android.material.button.MaterialButton(this).apply {
            text = "Entrar"; isAllCaps = false; setBackgroundColor(getColor(R.color.marca)); setTextColor(getColor(R.color.bg))
        }
        botones.addView(crear, LinearLayout.LayoutParams(0, Hojas.dp(this, 52f), 1f).apply { marginEnd = Hojas.dp(this@MainActivity, 8f) })
        botones.addView(entrar, LinearLayout.LayoutParams(0, Hojas.dp(this, 52f), 1f))
        col.addView(botones)
        fun ir(nueva: Boolean) {
            val c = correo.text.toString().trim(); val k = clave.text.toString()
            if (!c.contains('@') || k.length < 6) { error.text = "Escribe tu correo y una contraseña de 6 letras o más"; error.visibility = View.VISIBLE; return }
            entrar.isEnabled = false; crear.isEnabled = false; error.visibility = View.GONE
            Cuenta.entrar(c, k, nueva) { e ->
                entrar.isEnabled = true; crear.isEnabled = true
                if (e == null) {
                    d.dismiss(); hideKeyboard(); toast("Sesión iniciada: sincronizado con el ordenador")
                    tabs.forEach { t -> if (t.web.url == HOME) pintarHub(t.web) }
                    refreshSuggestions()
                } else { error.text = e; error.visibility = View.VISIBLE }
            }
        }
        entrar.setOnClickListener { ir(false) }
        crear.setOnClickListener { ir(true) }
        clave.setOnEditorActionListener { _, _, _ -> ir(false); true }
        d.show()
    }

    // ---------- Accesos de la página de inicio (los mismos que en el ordenador) ----------

    private fun editarAcceso(i: Int) {
        val arr = Cuenta.accesos()
        val actual = arr.optJSONObject(i)
        val caja = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(Hojas.dp(this@MainActivity, 22f), Hojas.dp(this@MainActivity, 8f), Hojas.dp(this@MainActivity, 22f), 0) }
        val nombre = EditText(this).apply { hint = "Nombre"; setSingleLine(true); setText(actual?.optString("name") ?: "") }
        val url = EditText(this).apply { hint = "Dirección"; setSingleLine(true); inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI; setText(actual?.optString("url") ?: "") }
        caja.addView(nombre); caja.addView(url)
        val b = AlertDialog.Builder(this)
            .setTitle(if (actual == null) "Añadir acceso" else "Cambiar acceso")
            .setView(caja)
            .setPositiveButton("Guardar") { _, _ ->
                var u = url.text.toString().trim()
                if (u.isEmpty()) return@setPositiveButton
                if (!u.startsWith("http")) u = "https://$u"
                val n = nombre.text.toString().trim().ifEmpty { Uri.parse(u).host?.removePrefix("www.")?.substringBefore('.')?.replaceFirstChar { it.uppercase() } ?: u }
                val o = JSONObject().put("name", n).put("url", u)
                if (actual == null) arr.put(o) else arr.put(i, o)
                Cuenta.guardarAccesos(arr); pintarHub(web)
            }
            .setNegativeButton("Cancelar", null)
        if (actual != null) b.setNeutralButton("Quitar") { _, _ ->
            arr.remove(i); Cuenta.guardarAccesos(arr); pintarHub(web)
        }
        b.show()
    }

    // ---------- Ajustes ----------

    private fun showAjustes() {
        val tema = when (prefs.getString("tema", "sistema")) { "claro" -> "Claro"; "oscuro" -> "Oscuro"; else -> "Como el sistema" }
        val dormirMin = prefs.getInt("dormirMin", 15)
        val fechaListas = Adblock.actualizado(this).let {
            if (it == 0L) "sin bajar aún" else java.text.SimpleDateFormat("dd/MM HH:mm", java.util.Locale("es")).format(java.util.Date(it))
        }
        Hojas.lista(this, "Ajustes", listOf(
            Fila(R.drawable.ic_oscuro, "Tema", tema) {
                elegir("Tema", listOf("sistema" to "Como el sistema", "claro" to "Claro", "oscuro" to "Oscuro"),
                    prefs.getString("tema", "sistema")!!) { v -> prefs.edit().putString("tema", v).apply(); aplicarTema() }
            },
            Fila(R.drawable.ic_inicio, "Fondo de la página de inicio", when (prefs.getString("fondoInicio", "fotos")) {
                "galeria" -> "Una foto tuya"; "ordenador" -> "El del ordenador"
                "liso" -> "Sin foto"; "fotos", null -> "Una distinta cada vez"; else -> "Una foto de Naviris"
            }) { elegirFondo() },
            Fila(R.drawable.ic_buscar, "Buscador", BUSCADORES[buscador]!!.first) {
                elegir("Buscador", BUSCADORES.map { it.key to it.value.first }, buscador) { v ->
                    buscador = v; prefs.edit().putString("buscador", v).apply(); showAjustes()
                }
            },
            Fila(R.drawable.ic_buscar, "Sugerencias del buscador al escribir", null, interruptor = sugerenciasOnline) {
                sugerenciasOnline = !sugerenciasOnline; prefs.edit().putBoolean("sugerencias", sugerenciasOnline).apply()
            },
            Fila(R.drawable.ic_pestana, "Dormir pestañas sin usar", if (dormirMin <= 0) "Nunca" else "Tras $dormirMin min") {
                elegir("Dormir pestañas sin usar", listOf("15" to "Tras 15 min", "30" to "Tras 30 min", "60" to "Tras 1 hora", "0" to "Nunca"),
                    dormirMin.toString()) { v -> prefs.edit().putInt("dormirMin", v.toInt()).apply(); showAjustes() }
            },
            Fila(R.drawable.ic_pip, "Minireproductor al salir con un vídeo", null, interruptor = prefs.getBoolean("pipAuto", true)) {
                prefs.edit().putBoolean("pipAuto", !prefs.getBoolean("pipAuto", true)).apply(); actualizarPipAuto()
            },
            Fila(R.drawable.ic_oscuro, "Oscurecer las webs en modo oscuro", null, interruptor = prefs.getBoolean("oscurecerWebs", false)) {
                prefs.edit().putBoolean("oscurecerWebs", !prefs.getBoolean("oscurecerWebs", false)).apply()
                tabs.forEach { aplicarOscurecer(it.web) }
                if (!WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING))
                    toast("Tu versión de WebView no lo permite: actualiza «Android System WebView»")
            },
            Fila(R.drawable.ic_escudo, "Actualizar listas del bloqueador",
                "${"%,d".format(Adblock.reglas).replace(',', '.')} reglas · del $fechaListas") {
                toast("Actualizando las listas del bloqueador…")
                Adblock.iniciar(this, forzar = true) {
                    runOnUiThread {
                        tabs.forEach { quitarScripts(it); registrarCssGeneral(it) }
                        toast("Bloqueador al día: ${"%,d".format(Adblock.reglas).replace(',', '.')} reglas")
                    }
                }
            },
            Fila(R.drawable.ic_candado, "Borrar permisos de los sitios", "Cámara, micrófono, ubicación y ventanas permitidas") {
                AlertDialog.Builder(this)
                    .setTitle("Borrar permisos")
                    .setMessage("Las webs volverán a preguntar antes de usar la cámara, el micrófono o la ubicación, y se bloquearán otra vez sus ventanas emergentes.")
                    .setPositiveButton("Borrar") { _, _ ->
                        prefs.edit().remove("permisosSitio").remove("emergentes").apply()
                        GeolocationPermissions.getInstance().clearAll()
                        toast("Permisos borrados")
                    }
                    .setNegativeButton("Cancelar", null)
                    .show()
            }
        ))
    }

    private fun elegir(titulo: String, opciones: List<Pair<String, String>>, actual: String, alElegir: (String) -> Unit) {
        Hojas.lista(this, titulo, opciones.map { (k, v) ->
            Fila(if (k == actual) R.drawable.ic_marcado else null, v) { if (k != actual) alElegir(k) }
        })
    }

    // ---------- Marcadores: los mismos que el escritorio (con sus carpetas) ----------

    private fun currentBookmarkable(): String? {
        if (tabs.isEmpty()) return null
        val u = web.url
        return if (u == null || u == HOME || u.startsWith("file://")) null else u
    }

    private fun toggleBookmark() {
        val u = currentBookmarkable() ?: run { toast("Abre una página primero"); return }
        if (Cuenta.tieneMarcador(u)) {
            Cuenta.quitarMarcador(u)
            Snackbar.make(container, "Marcador quitado", Snackbar.LENGTH_SHORT).setAnchorView(barraAbajo)
                .setAction("Deshacer") { Cuenta.anadirMarcador(tab.title, u); refreshSuggestions() }.show()
        } else {
            Cuenta.anadirMarcador(web.title?.ifBlank { null } ?: tab.title, u)
            Snackbar.make(container, "Guardado en marcadores", Snackbar.LENGTH_SHORT).setAnchorView(barraAbajo).show()
        }
        refreshSuggestions()
    }

    private fun showBookmarks() {
        val lista = Cuenta.enlaces()
        if (lista.isEmpty()) { toast("No tienes marcadores"); return }
        Hojas.lista(this, "Marcadores", lista.map { (titulo, url, carpeta) ->
            val host = Uri.parse(url).host?.removePrefix("www.") ?: url
            Fila(R.drawable.ic_marcadores, titulo.ifBlank { host }, if (carpeta != null) "$carpeta · $host" else host) { cargar(url) }
        } + Fila(R.drawable.ic_cerrar, "Quitar marcadores…") { deleteBookmarks(lista) })
    }

    private fun deleteBookmarks(lista: List<Triple<String, String, String?>>) {
        val checked = BooleanArray(lista.size)
        AlertDialog.Builder(this)
            .setTitle("Quitar marcadores")
            .setMultiChoiceItems(lista.map { it.first.ifBlank { it.second } }.toTypedArray(), checked) { _, i, on -> checked[i] = on }
            .setPositiveButton("Quitar") { _, _ ->
                lista.forEachIndexed { i, m -> if (checked[i]) Cuenta.quitarMarcador(m.second) }
                refreshSuggestions(); toast("Marcadores actualizados")
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    // ---------- Historial ----------

    private fun recordHistory(url: String?, title: String?) {
        if (url.isNullOrBlank() || url == HOME || url.startsWith("file://")) return
        try {
            val arr = JSONArray(prefs.getString("history", "[]"))
            if (arr.length() > 0 && arr.getJSONObject(0).optString("url") == url) return
            val entry = JSONObject().put("url", url).put("title", title ?: url)
            val out = JSONArray().put(entry)
            for (i in 0 until minOf(arr.length(), 299)) out.put(arr.getJSONObject(i))
            prefs.edit().putString("history", out.toString()).apply()
            refreshSuggestions()
        } catch (e: Exception) { /* historial corrupto: se regenera solo */ }
    }

    // ---------- Sugerencias de la barra (historial + marcadores + buscador) ----------

    private inner class SuggestAdapter(private val all: List<String>) :
        ArrayAdapter<String>(this@MainActivity, R.layout.suggest_item, all.toMutableList()) {

        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
            val v = super.getView(position, convertView, parent) as TextView
            val item = getItem(position) ?: ""
            // Las sugerencias del buscador se ven solo como texto; las páginas, con su dirección debajo
            v.text = if (item.startsWith("🔍 ")) item.substringBefore('\n') else item
            return v
        }

        override fun getFilter(): Filter = object : Filter() {
            override fun performFiltering(c: CharSequence?): FilterResults {
                val q = c?.toString()?.trim() ?: ""
                val ql = q.lowercase()
                val locales = if (ql.isEmpty()) all.take(8) else all.filter { it.lowercase().contains(ql) }.take(if (sugerenciasOnline) 4 else 8)
                val res = ArrayList(locales)
                // Este método corre en un hilo aparte: se puede preguntar al buscador sin congelar la barra
                if (sugerenciasOnline && q.length >= 2 && !q.contains("://") && !(q.contains('.') && !q.contains(' '))) {
                    for (s in Sugerencias.de(q, buscador)) res.add("🔍 $s\n${urlDeBusqueda(s)}")
                }
                return FilterResults().apply { values = res; count = res.size }
            }
            @Suppress("UNCHECKED_CAST")
            override fun publishResults(c: CharSequence?, r: FilterResults) {
                clear()
                addAll(r.values as? List<String> ?: emptyList())
                if (r.count > 0) notifyDataSetChanged() else notifyDataSetInvalidated()
            }
            override fun convertResultToString(resultValue: Any?): CharSequence =
                (resultValue as? String)?.let { if (it.startsWith("🔍 ")) it.substringBefore('\n').removePrefix("🔍 ") else it.substringAfterLast('\n') } ?: ""
        }
    }

    private fun refreshSuggestions() {
        val items = LinkedHashSet<String>()
        for ((t, u, _) in Cuenta.enlaces()) items.add("★ ${t.ifBlank { Uri.parse(u).host ?: u }}\n$u")
        try {
            val arr = JSONArray(prefs.getString("history", "[]"))
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val u = o.optString("url"); if (u.isBlank()) continue
                items.add("${o.optString("title").ifBlank { u }}\n$u")
            }
        } catch (e: Exception) { /* nada */ }
        urlBar.setAdapter(SuggestAdapter(items.toList()))
    }

    private fun showHistory() {
        val arr = try { JSONArray(prefs.getString("history", "[]")) } catch (e: Exception) { JSONArray() }
        if (arr.length() == 0) { toast("El historial está vacío"); return }
        val filas = ArrayList<Fila>()
        for (i in 0 until minOf(arr.length(), 120)) {
            val o = arr.getJSONObject(i)
            val u = o.optString("url")
            filas.add(Fila(null, o.optString("title").ifBlank { u }, Uri.parse(u).host?.removePrefix("www.") ?: "") { cargar(u) })
        }
        filas.add(Fila(R.drawable.ic_cerrar, "Borrar historial", peligro = true) {
            prefs.edit().remove("history").apply(); refreshSuggestions(); toast("Historial borrado")
        })
        Hojas.lista(this, "Historial", filas)
    }

    // ---------- Buscar en página ----------

    private fun setupFindBar() {
        findInput.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun afterTextChanged(s: Editable?) {
                val q = s?.toString() ?: ""
                if (q.isEmpty()) { web.clearMatches(); findCount.text = "0/0" } else web.findAllAsync(q)
            }
        })
        findInput.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEARCH) { web.findNext(true); true } else false
        }
        findViewById<View>(R.id.findNext).setOnClickListener { web.findNext(true) }
        findViewById<View>(R.id.findPrev).setOnClickListener { web.findNext(false) }
        findViewById<View>(R.id.findClose).setOnClickListener { closeFindBar() }
    }

    private fun openFindBar() {
        findBar.visibility = View.VISIBLE
        findInput.requestFocus()
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
            .showSoftInput(findInput, InputMethodManager.SHOW_IMPLICIT)
    }

    private fun closeFindBar() {
        if (findBar.visibility != View.VISIBLE) return
        findBar.visibility = View.GONE
        findInput.setText("")
        try { web.clearMatches() } catch (e: Exception) {}
        hideKeyboard()
    }

    // ---------- Modo escritorio ----------

    private fun toggleDesktopMode() {
        tab.desktopMode = !tab.desktopMode
        web.settings.userAgentString = if (tab.desktopMode) DESKTOP_UA else null
        web.settings.loadWithOverviewMode = true
        web.settings.useWideViewPort = true
        toast(if (tab.desktopMode) "Modo escritorio activado" else "Modo escritorio desactivado")
        web.reload()
    }

    // ---------- Descargas: solo lo descargado desde Naviris, por tipo y fecha ----------

    private fun recordDownload(name: String, id: Long) {
        try {
            val arr = JSONArray(prefs.getString("downloads", "[]"))
            val out = JSONArray().put(JSONObject().put("n", name).put("t", System.currentTimeMillis()).put("id", id))
            for (i in 0 until minOf(arr.length(), 499)) out.put(arr.getJSONObject(i))
            prefs.edit().putString("downloads", out.toString()).apply()
        } catch (e: Exception) { /* nada */ }
    }

    private fun typeOf(name: String): String {
        val n = name.lowercase()
        return when {
            Regex("\\.(png|jpe?g|gif|webp|bmp|svg|avif)$").containsMatchIn(n) -> "Imagen"
            Regex("\\.(mp4|webm|mkv|mov|avi|m4v)$").containsMatchIn(n) -> "Vídeo"
            Regex("\\.(mp3|wav|m4a|flac|ogg|opus|aac)$").containsMatchIn(n) -> "Música"
            Regex("\\.(pdf|docx?|xlsx?|pptx?|txt|csv|epub)$").containsMatchIn(n) -> "Documento"
            Regex("\\.(zip|rar|7z|tar|gz)$").containsMatchIn(n) -> "Comprimido"
            Regex("\\.(apk|exe|msi)$").containsMatchIn(n) -> "Programa"
            else -> "Archivo"
        }
    }

    private fun groupOf(t: Long): String {
        val today = java.util.Calendar.getInstance().apply {
            set(java.util.Calendar.HOUR_OF_DAY, 0); set(java.util.Calendar.MINUTE, 0)
            set(java.util.Calendar.SECOND, 0); set(java.util.Calendar.MILLISECOND, 0)
        }.timeInMillis
        return when {
            t >= today -> "Hoy"
            today - t < 86400000L -> "Ayer"
            today - t < 7 * 86400000L -> "Esta semana"
            else -> java.text.SimpleDateFormat("MMMM yyyy", java.util.Locale("es"))
                .format(java.util.Date(t)).replaceFirstChar { it.uppercase() }
        }
    }

    private fun showDownloads() {
        val arr = try { JSONArray(prefs.getString("downloads", "[]")) } catch (e: Exception) { JSONArray() }
        if (arr.length() == 0) {
            AlertDialog.Builder(this)
                .setTitle("Descargas")
                .setMessage("Aún no has descargado nada desde Naviris.")
                .setNeutralButton("Carpeta del sistema") { _, _ -> openDownloads() }
                .setPositiveButton("OK", null)
                .show()
            return
        }
        val labels = ArrayList<String>(arr.length()); val ids = ArrayList<Long>(arr.length())
        val fecha = java.text.SimpleDateFormat("dd/MM HH:mm", java.util.Locale("es"))
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            val n = o.optString("n"); val t = o.optLong("t")
            labels.add("$n\n${groupOf(t)} · ${fecha.format(java.util.Date(t))} · ${typeOf(n)}")
            ids.add(o.optLong("id", -1))
        }
        AlertDialog.Builder(this)
            .setTitle("Descargas de Naviris")
            .setItems(labels.toTypedArray()) { _, i -> openDownloadedFile(ids[i]) }
            .setNeutralButton("Carpeta del sistema") { _, _ -> openDownloads() }
            .setNegativeButton("Cerrar", null)
            .show()
    }

    private fun openDownloadedFile(id: Long) {
        if (id >= 0) {
            try {
                val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                val uri = dm.getUriForDownloadedFile(id)
                if (uri != null) {
                    val mime = dm.getMimeTypeForDownloadedFile(id) ?: "*/*"
                    startActivity(Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(uri, mime); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    })
                    return
                }
            } catch (e: Exception) { /* cae a la carpeta */ }
        }
        toast("Ese archivo ya no está disponible")
        openDownloads()
    }

    private fun openDownloads() {
        try { startActivity(Intent(DownloadManager.ACTION_VIEW_DOWNLOADS)) }
        catch (e: Exception) { toast("No se pudo abrir Descargas") }
    }

    // ---------- Rat Tool: descargar vídeo/audio de la página actual ----------

    private fun openRatTool() {
        val barUrl = web.url
        if (barUrl == null || barUrl == HOME || barUrl.startsWith("file://")) { toast("Abre un vídeo primero"); return }
        // En sitios de una sola página (YouTube móvil) la barra puede ir por
        // detrás del vídeo que se está viendo: manda la URL canónica del DOM.
        web.evaluateJavascript(
            "(function(){var c=document.querySelector('link[rel=\"canonical\"]');" +
                "return (c&&c.href)||location.href;})()"
        ) { raw ->
            val canon = (raw ?: "").trim().trim('"').ifBlank { barUrl }
            val pageUrl = if (RatTool.videoId(canon) != null) canon else barUrl
            ratStart(pageUrl)
        }
    }

    private fun ratStart(pageUrl: String) {
        if (RatTool.isYouTube(pageUrl)) {
            toast("Rat Tool: obteniendo formatos…")
            Thread {
                try {
                    val info = RatTool.fetchYouTube(pageUrl)
                    runOnUiThread { showRatOptions(info, pageUrl) }
                } catch (e: Exception) {
                    val msg = (e.message ?: "").take(90)
                    runOnUiThread {
                        toast(
                            if (msg.contains("not accepted", true) || msg.contains("ParsingException", true))
                                "No reconozco este enlace de YouTube. Abre el vídeo en su propia página."
                            else "No se pudo extraer: $msg"
                        )
                    }
                }
            }.start()
            return
        }
        // Genérico (TikTok/X/Instagram/etc.): vídeo de la propia página si su URL
        // es directa (og:video o <video> src); los streams blob/m3u8 no se pueden
        // guardar sin extractor propio del sitio.
        web.evaluateJavascript(
            "(function(){var v=document.querySelector('video');var s=v&&(v.currentSrc||v.src)||'';" +
                "if(!s||s.indexOf('blob:')===0){var m=document.querySelector('meta[property=\"og:video:secure_url\"],meta[property=\"og:video:url\"],meta[property=\"og:video\"]');" +
                "s=(m&&m.content)||s;}return s;})()"
        ) { raw ->
            val src = (raw ?: "").trim().trim('"')
            when {
                src.startsWith("https://") && !src.contains(".m3u8") && !src.contains(".mpd") -> {
                    val host = Uri.parse(pageUrl).host?.removePrefix("www.") ?: "video"
                    AlertDialog.Builder(this)
                        .setTitle("Rat Tool")
                        .setMessage("Vídeo detectado en $host. ¿Descargar MP4?")
                        .setPositiveButton("Descargar") { _, _ ->
                            ratDownload(src, "$host ${System.currentTimeMillis() / 1000}", "mp4", pageUrl)
                        }
                        .setNegativeButton("Cancelar", null)
                        .show()
                }
                src.startsWith("blob:") || src.contains(".m3u8") || src.contains(".mpd") ->
                    toast("Este sitio emite en streaming: no se puede guardar directo")
                else -> toast("No se detectó ningún vídeo en la página")
            }
        }
    }

    private fun showRatOptions(info: RatTool.Info, pageUrl: String) {
        val labels = info.options.map { it.label }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle(info.title)
            .setItems(labels) { _, i ->
                val o = info.options[i]
                ratDownload(o.url, info.title, o.fileExt, pageUrl)
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    private fun ratDownload(mediaUrl: String, title: String, ext: String, referer: String?) {
        try {
            val safe = title.replace(Regex("[\\\\/:*?\"<>|]+"), "_").take(80).trim().ifBlank { "video" }
            val name = "$safe.$ext"
            val req = DownloadManager.Request(Uri.parse(mediaUrl)).apply {
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
                setTitle(name)
                addRequestHeader("User-Agent", web.settings.userAgentString)
                CookieManager.getInstance().getCookie(mediaUrl)?.let { addRequestHeader("Cookie", it) }
                referer?.let { addRequestHeader("Referer", it) }
            }
            val dlId = (getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(req)
            recordDownload(name, dlId)
            toast("Descargando $name")
        } catch (e: Exception) { toast("No se pudo descargar") }
    }

    // ---------- Actualización: se baja dentro de la app y se comprueba antes de instalar ----------

    private fun appVersion(): String =
        try { packageManager.getPackageInfo(packageName, 0).versionName ?: "?" } catch (e: Exception) { "?" }

    /* Certificado oficial con el que se firma Naviris para Android. Las primeras
       versiones (las de antes de llamarse Naviris) salieron firmadas en modo debug, y
       Android RECHAZA actualizarlas con un APK de otra firma: hay que desinstalar antes. */
    private val RELEASE_CERT_SHA256 = "bd29a7d9f4e4125bdbdfa7ec35a40e2a5be9529763ac0632903e4843dcd87be8"

    @Suppress("DEPRECATION")
    private fun firmas(info: android.content.pm.PackageInfo?): List<ByteArray> {
        if (info == null) return emptyList()
        val sigs = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
        return sigs?.map { it.toByteArray() } ?: emptyList()
    }

    private fun sha256(b: ByteArray) = java.security.MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }

    private fun sha256(f: File): String {
        val md = java.security.MessageDigest.getInstance("SHA-256")
        f.inputStream().use { s -> val buf = ByteArray(1 shl 16); while (true) { val n = s.read(buf); if (n < 0) break; md.update(buf, 0, n) } }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    private val flagFirmas: Int get() = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES
        else @Suppress("DEPRECATION") PackageManager.GET_SIGNATURES

    private fun signedOfficially(): Boolean = try {
        firmas(packageManager.getPackageInfo(packageName, flagFirmas)).any { sha256(it).equals(RELEASE_CERT_SHA256, true) }
    } catch (e: Exception) { true } // ante la duda no se alarma al usuario

    /** silent = comprobación automática: solo habla si hay novedad. */
    private fun checkUpdate(silent: Boolean) {
        if (!silent) toast("Buscando actualización…")
        Thread {
            try {
                val conn = URL(REPO_API).openConnection() as HttpURLConnection
                conn.connectTimeout = 10000
                conn.readTimeout = 10000
                conn.setRequestProperty("User-Agent", "Naviris-Android")
                conn.setRequestProperty("Accept", "application/vnd.github+json")
                val body = conn.inputStream.bufferedReader().readText()
                conn.disconnect()
                val json = JSONObject(body)
                val tag = json.optString("tag_name").removePrefix("v")
                val assets = json.optJSONArray("assets") ?: JSONArray()
                var apkUrl: String? = null
                var apkName: String? = null
                var digest: String? = null
                var mejor = ""
                // Si una release lleva más de un APK, el de versión más alta
                for (i in 0 until assets.length()) {
                    val a = assets.getJSONObject(i)
                    val n = a.optString("name")
                    if (!n.endsWith(".apk")) continue
                    val v = Regex("\\d+(\\.\\d+)+").find(n)?.value ?: "0"
                    if (apkName == null || compareVersions(v, mejor) > 0) {
                        apkUrl = a.optString("browser_download_url"); apkName = n; mejor = v
                        digest = a.optString("digest").ifBlank { null }
                    }
                }
                runOnUiThread { onUpdateResult(tag, apkUrl, apkName, digest, silent) }
            } catch (e: Exception) {
                runOnUiThread { if (!silent) toast("No se pudo comprobar (sin conexión o sin releases)") }
            }
        }.start()
    }

    private fun onUpdateResult(tag: String, apkUrl: String?, apkName: String?, digest: String?, silent: Boolean = false) {
        val cur = appVersion()
        if (apkUrl == null || apkName == null) {
            if (silent) return
            AlertDialog.Builder(this)
                .setTitle("Buscar actualización")
                .setMessage(
                    if (tag.isEmpty()) "No hay releases publicadas todavía."
                    else "La última release ($tag) no incluye APK para Android.\nTu versión: $cur"
                )
                .setPositiveButton("OK", null)
                .show()
            return
        }
        // La versión del APK viene en el nombre del archivo (Naviris-X.Y.Z.apk); el tag es el de escritorio
        val remote = Regex("\\d+(\\.\\d+)+").find(apkName)?.value ?: tag
        if (compareVersions(remote, cur) <= 0) {
            if (silent) return
            AlertDialog.Builder(this)
                .setTitle("Estás al día")
                .setMessage("Naviris $cur es la versión más reciente para Android.")
                .setPositiveButton("OK", null)
                .show()
            return
        }
        val aviso = if (signedOfficially()) ""
        else "\n\nAVISO: tu instalación es de una versión antigua firmada de otra " +
            "forma, así que Android no dejará instalar la nueva encima. Desinstala " +
            "esta app primero y luego abre el APK descargado (se perderán los " +
            "marcadores y contraseñas guardados en ella)."
        AlertDialog.Builder(this)
            .setTitle("Actualización disponible")
            .setMessage("Hay una nueva versión: $remote (tienes la $cur).\nSe descarga, se comprueba que es la oficial y se instala.$aviso")
            .setPositiveButton("Actualizar") { _, _ -> descargarActualizacion(apkUrl, apkName, digest) }
            .setNegativeButton("Ahora no", null)
            .show()
    }

    private fun descargarActualizacion(url: String, nombre: String, digest: String?) {
        try {
            val dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: run { toast("No se pudo descargar"); return }
            dir.listFiles()?.filter { it.name.endsWith(".apk") }?.forEach { it.delete() } // las de otras veces
            val req = DownloadManager.Request(Uri.parse(url)).apply {
                setMimeType("application/vnd.android.package-archive")
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                setDestinationInExternalFilesDir(this@MainActivity, Environment.DIRECTORY_DOWNLOADS, nombre)
                setTitle("Actualización de Naviris")
            }
            apkActualizacion = File(dir, nombre)
            digestActualizacion = digest
            idActualizacion = (getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(req)
            toast("Descargando la actualización…")
        } catch (e: Exception) { toast("No se pudo descargar") }
    }

    private val descargaTerminada = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            val id = i.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1)
            if (id < 0 || id != idActualizacion) return
            idActualizacion = -1
            val f = apkActualizacion ?: return
            val dig = digestActualizacion
            Thread {
                val problema = comprobarApk(f, dig)
                runOnUiThread {
                    if (problema == null) instalar(f)
                    else {
                        f.delete()
                        AlertDialog.Builder(this@MainActivity)
                            .setTitle("Actualización no instalada")
                            .setMessage(problema)
                            .setPositiveButton("OK", null)
                            .show()
                    }
                }
            }.start()
        }
    }

    /** null = es la oficial; si no, el motivo. */
    private fun comprobarApk(f: File, digest: String?): String? {
        if (!f.exists() || f.length() < 100_000) return "La descarga no se completó. Prueba otra vez."
        val esperado = digest?.takeIf { it.startsWith("sha256:") }?.removePrefix("sha256:")
        if (esperado != null && !sha256(f).equals(esperado, true)) return "El archivo descargado no coincide con el publicado. Prueba otra vez."
        val info = try { packageManager.getPackageArchiveInfo(f.path, flagFirmas) } catch (e: Exception) { null }
            ?: return "El archivo descargado no es un instalador válido."
        if (info.packageName != packageName) return "Ese instalador no es de Naviris."
        val fs = firmas(info)
        if (fs.isNotEmpty() && fs.none { sha256(it).equals(RELEASE_CERT_SHA256, true) }) return "Ese instalador no lleva la firma oficial de Naviris."
        if (fs.isEmpty() && esperado == null) return "No se pudo comprobar que la actualización sea la oficial."
        return null
    }

    private fun instalar(f: File) {
        if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
            apkPendiente = f
            AlertDialog.Builder(this)
                .setTitle("Un paso más")
                .setMessage("Para instalar la actualización, Android te pide permitir que Naviris instale apps. Actívalo y vuelve.")
                .setPositiveButton("Abrir ajustes") { _, _ ->
                    try { startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))) }
                    catch (e: Exception) { toast("Ábrelo desde Ajustes → Apps → Naviris") }
                }
                .setNegativeButton("Ahora no") { _, _ -> apkPendiente = null }
                .show()
            return
        }
        try {
            val uri = FileProvider.getUriForFile(this, "$packageName.archivos", f)
            startActivity(Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            })
        } catch (e: Exception) { toast("No se pudo abrir el instalador") }
    }

    private fun compareVersions(a: String, b: String): Int {
        val pa = a.split(".").map { it.toIntOrNull() ?: 0 }
        val pb = b.split(".").map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(pa.size, pb.size)) {
            val d = (pa.getOrNull(i) ?: 0) - (pb.getOrNull(i) ?: 0)
            if (d != 0) return d
        }
        return 0
    }

    // ---------- Varios ----------

    private fun showAbout() {
        AlertDialog.Builder(this)
            .setTitle("Naviris para Android")
            .setMessage("Versión ${appVersion()}\nIRIS Studio\n\nNavegador con bloqueo de anuncios (EasyList, EasyPrivacy, EasyList en español, Peter Lowe y AdGuard para móviles), pestañas que se duermen solas, minireproductor, traductor, tema claro u oscuro, buscador a elegir, Rat Tool, marcadores, historial, descargas y contraseñas.")
            .setPositiveButton("OK", null)
            .setNeutralButton("Buscar actualización") { _, _ -> checkUpdate(false) }
            .show()
    }

    private fun shareUrl() {
        val url = web.url ?: return
        val i = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"; putExtra(Intent.EXTRA_TEXT, url)
        }
        startActivity(Intent.createChooser(i, "Compartir enlace"))
    }

    private fun hideKeyboard() {
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
            .hideSoftInputFromWindow(urlBar.windowToken, 0)
    }

    private fun toast(m: String) = Toast.makeText(this, m, Toast.LENGTH_SHORT).show()

    companion object {
        /** Fotos de fondo en assets/fondos: 1-3 en claro y oscuro, 4-12 de color. */
        const val FOTOS_NAVIRIS = 12
        /** Lo cosmético genérico: la página dice qué clases e ids usa y el motor devuelve cuáles esconder. */
        private const val JS_COSMETICO = """(function(){try{if(window.__navAB||!window.NavirisAB)return;window.__navAB=1;
var AB=window.NavirisAB;
function corta(u){try{return AB.bloq(new URL(u,location.href).href,location.href)}catch(e){return false}}
var F=window.fetch;if(F)window.fetch=function(i){var u=typeof i==='string'?i:(i&&i.url)||String(i);if(corta(u))return Promise.reject(new TypeError('Failed to fetch'));return F.apply(this,arguments)};
var XP=window.XMLHttpRequest&&XMLHttpRequest.prototype;if(XP){var XO=XP.open;XP.open=function(m,u){var a=Array.prototype.slice.call(arguments);if(corta(String(u)))a[1]='https://0.0.0.0/';return XO.apply(this,a)}}
var SB=navigator.sendBeacon;if(SB)navigator.sendBeacon=function(u){if(corta(String(u)))return false;return SB.apply(navigator,arguments)};
var vc={},vi={},pc=[],pi=[],st=null,css=[],t=0;
function rec(e){if(!e||e.nodeType!==1)return;var c=e.classList;if(c)for(var i=0;i<c.length;i++){var k=c[i];if(!vc[k]){vc[k]=1;pc.push(k)}}var id=e.id;if(id&&typeof id==='string'&&!vi[id]){vi[id]=1;pi.push(id)}}
function scan(r){if(!r||r.nodeType!==1)return;rec(r);var l=r.querySelectorAll('[class],[id]');for(var i=0;i<l.length;i++)rec(l[i])}
function put(){if(!st){st=document.createElement('style');st.id='nav-ab-g'}st.textContent=css.join(' ');var r=document.head||document.documentElement;if(r&&st.parentNode!==r)r.appendChild(st)}
function flush(){t=0;if(!pc.length&&!pi.length)return;var a=pc,b=pi;pc=[];pi=[];var s=AB.sel(location.href,JSON.stringify(a),JSON.stringify(b));
if(s){var p=s.split(',');for(var i=0;i<p.length;i+=40)css.push(p.slice(i,i+40).join(',')+'{display:none!important}');put()}}
function later(){if(!t)t=setTimeout(flush,50)}
new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var m=ms[i];if(m.type==='attributes')rec(m.target);else for(var j=0;j<m.addedNodes.length;j++)scan(m.addedNodes[j])}later()})
.observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['class','id']});
scan(document.documentElement);later();
document.addEventListener('DOMContentLoaded',function(){scan(document.documentElement);flush()});
}catch(e){}})();"""
        /** ¿Suena algo en la página? (no se duerme una pestaña con música o vídeo) */
        private const val JS_SUENA =
            "(function(){return Array.prototype.some.call(document.querySelectorAll('video,audio'),function(m){return !m.paused&&!m.muted})})()"
        /** El vídeo que está sonando, el más grande: «ANCHOxALTO» o vacío. */
        private const val JS_VIDEO =
            "(function(){var b=null,a=0;document.querySelectorAll('video').forEach(function(v){var s=v.clientWidth*v.clientHeight;" +
                "if(!v.paused&&!v.ended&&s>a){a=s;b=v}});return b?((b.videoWidth||16)+'x'+(b.videoHeight||9)):''})()"
        /** Cualquier vídeo de la página, aunque esté en pausa. */
        private const val JS_ALGUN_VIDEO =
            "(function(){var b=null,a=0;document.querySelectorAll('video').forEach(function(v){var s=v.clientWidth*v.clientHeight;" +
                "if(s>a){a=s;b=v}});return b?((b.videoWidth||16)+'x'+(b.videoHeight||9)):''})()"
        /** Minireproductor: el vídeo ocupa toda la ventana mientras dura. */
        private const val JS_PIP_ENTRAR =
            "(function(){var b=null,a=0;document.querySelectorAll('video').forEach(function(v){var s=v.clientWidth*v.clientHeight;" +
                "if((!v.paused||!b)&&s>=a){a=s;b=v}});if(!b)return;b.dataset.navPip=b.getAttribute('style')||'';" +
                "b.setAttribute('style','position:fixed!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;" +
                "max-width:none!important;max-height:none!important;z-index:2147483647!important;background:#000!important;object-fit:contain!important;transform:none!important');" +
                "document.documentElement.style.setProperty('overflow','hidden','important');" +
                // Lo que no es el vídeo ni lo contiene (avisos, cabeceras…) se oculta mientras dura
                "document.documentElement.style.setProperty('background','#000','important');" +
                "for(var n=b;n&&n!==document.documentElement;n=n.parentElement){var p=n.parentElement;if(!p)break;" +
                // Los contenedores del vídeo pierden transform/contain/filter, que atraparían su position:fixed
                "if(!p.hasAttribute('data-nav-pip-anc')){p.setAttribute('data-nav-pip-anc',p.getAttribute('style')||'');" +
                "['transform','contain','filter','will-change','perspective'].forEach(function(k){p.style.setProperty(k,'none','important')});" +
                "p.style.setProperty('background','#000','important')}" +
                "Array.prototype.forEach.call(p.children,function(c){if(c!==n&&!c.hasAttribute('data-nav-pip-oculto')){" +
                "c.setAttribute('data-nav-pip-oculto',c.style.visibility||'');c.style.setProperty('visibility','hidden','important')}})}})()"
        private const val JS_PIP_SALIR =
            "(function(){document.querySelectorAll('video[data-nav-pip]').forEach(function(v){var s=v.dataset.navPip;" +
                "if(s)v.setAttribute('style',s);else v.removeAttribute('style');delete v.dataset.navPip});" +
                "document.querySelectorAll('[data-nav-pip-oculto]').forEach(function(c){var v=c.getAttribute('data-nav-pip-oculto');" +
                "if(v)c.style.visibility=v;else c.style.removeProperty('visibility');c.removeAttribute('data-nav-pip-oculto')});" +
                "document.querySelectorAll('[data-nav-pip-anc]').forEach(function(c){var v=c.getAttribute('data-nav-pip-anc');" +
                "if(v)c.setAttribute('style',v);else c.removeAttribute('style');c.removeAttribute('data-nav-pip-anc')});" +
                "document.documentElement.style.removeProperty('background');" +
                "document.documentElement.style.removeProperty('overflow')})()"
    }
}

