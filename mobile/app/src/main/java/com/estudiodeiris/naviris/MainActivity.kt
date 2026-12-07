package com.estudiodeiris.naviris

import android.Manifest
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
import android.content.res.ColorStateList
import android.content.res.Configuration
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
import android.text.TextWatcher
import android.util.Rational
import android.view.KeyEvent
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
import androidx.appcompat.widget.PopupMenu
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.os.BundleCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.ScriptHandler
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.google.android.material.snackbar.Snackbar
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

class MainActivity : AppCompatActivity() {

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
        var scriptGeneral: ScriptHandler? = null
    }

    private lateinit var container: FrameLayout
    private lateinit var barra: View
    private lateinit var urlBar: AutoCompleteTextView
    private lateinit var progress: ProgressBar
    private lateinit var btnTabs: Button
    private lateinit var btnBookmark: ImageButton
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

    override fun onCreate(savedInstanceState: Bundle?) {
        aplicarTema()
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        container = findViewById(R.id.webContainer)
        barra = findViewById(R.id.barra)
        urlBar = findViewById(R.id.urlBar)
        progress = findViewById(R.id.progress)
        btnTabs = findViewById(R.id.btnTabs)
        btnBookmark = findViewById(R.id.btnBookmark)
        findBar = findViewById(R.id.findBar)
        findInput = findViewById(R.id.findInput)
        findCount = findViewById(R.id.findCount)
        adblock = prefs.getBoolean("adblock", true)
        buscador = prefs.getString("buscador", "google")!!.takeIf { it in BUSCADORES } ?: "google"
        sugerenciasOnline = prefs.getBoolean("sugerencias", true)

        findViewById<ImageButton>(R.id.btnBack).setOnClickListener { if (web.canGoBack()) web.goBack() }
        findViewById<ImageButton>(R.id.btnFwd).setOnClickListener { if (web.canGoForward()) web.goForward() }
        findViewById<ImageButton>(R.id.btnReload).setOnClickListener { web.reload() }
        findViewById<ImageButton>(R.id.btnMenu).setOnClickListener { showMenu(it) }
        btnTabs.setOnClickListener { showTabs() }
        btnBookmark.setOnClickListener { toggleBookmark() }
        btnBookmark.setOnLongClickListener { showBookmarks(); true }

        urlBar.setOnEditorActionListener { _, actionId, event ->
            if (actionId == EditorInfo.IME_ACTION_GO || event?.keyCode == KeyEvent.KEYCODE_ENTER) {
                go(urlBar.text.toString()); true
            } else false
        }
        // Sugerencias: historial + marcadores y, si se quiere, las del buscador elegido
        refreshSuggestions()
        urlBar.setOnItemClickListener { parent, _, pos, _ ->
            val url = (parent.getItemAtPosition(pos) as? String ?: "").substringAfterLast('\n')
            urlBar.dismissDropDown()
            if (url.isNotBlank()) { web.loadUrl(url); hideKeyboard(); web.requestFocus() }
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

        // Bloqueador: monta las listas guardadas y las refresca si tienen más de un día
        Adblock.iniciar(this) { runOnUiThread { tabs.forEach { registrarCssGeneral(it) } } }

        val guardadas = savedInstanceState?.let { BundleCompat.getParcelableArrayList(it, "pestanas", Bundle::class.java) }
        if (!guardadas.isNullOrEmpty()) {
            restaurarPestanas(guardadas, savedInstanceState!!.getInt("actual", 0))
        } else {
            val data = intent?.data?.toString()
            newTab(if (!data.isNullOrBlank()) data else HOME)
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
        if (!data.isNullOrBlank()) newTab(data)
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
    }

    override fun onPause() {
        super.onPause()
        enPrimerPlano = false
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

    // ---------- Tema ----------

    private fun aplicarTema() {
        val modo = when (prefs.getString("tema", "sistema")) {
            "claro" -> AppCompatDelegate.MODE_NIGHT_NO
            "oscuro" -> AppCompatDelegate.MODE_NIGHT_YES
            else -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
        }
        if (AppCompatDelegate.getDefaultNightMode() != modo) AppCompatDelegate.setDefaultNightMode(modo)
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

    private fun crearWebView(): NavWebView = NavWebView(this).apply {
        layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
    }

    private fun newTab(url: String) {
        val t = crearPestana()
        switchTab(tabs.size - 1)
        t.web.loadUrl(url)
        // Pestaña nueva → el foco va directo a la barra, como en el escritorio
        if (url == HOME) urlBar.post {
            urlBar.requestFocus()
            (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager)
                .showSoftInput(urlBar, InputMethodManager.SHOW_IMPLICIT)
        }
    }

    private fun switchTab(index: Int) {
        if (index !in tabs.indices) return
        current = index
        val t = tabs[index]
        if (t.dormida) despertar(t)
        t.ultimoUso = System.currentTimeMillis()
        for ((i, x) in tabs.withIndex()) x.web.visibility = if (i == index) View.VISIBLE else View.GONE
        val url = web.url ?: t.urlDormida
        urlBar.setText(if (url == null || url == HOME) "" else url)
        progress.visibility = View.GONE
        videoAncho = 0; videoAlto = 0
        closeFindBar()
        updateTabsBtn()
        updateBookmarkBtn()
    }

    private fun closeTab(index: Int) {
        if (index !in tabs.indices) return
        val t = tabs.removeAt(index)
        container.removeView(t.web)
        porWeb.remove(t.web)
        t.web.destroy()
        if (tabs.isEmpty()) { newTab(HOME); return }
        switchTab(if (index <= current && current > 0) current - 1 else current.coerceAtMost(tabs.size - 1))
    }

    private fun updateTabsBtn() { btnTabs.text = tabs.size.toString() }

    private fun showTabs() {
        val labels = tabs.mapIndexed { i, t ->
            (if (i == current) "● " else "") + (if (t.dormida) "☾ " else "") +
                (t.title.ifBlank { t.web.url ?: t.urlDormida ?: "Nueva pestaña" })
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Pestañas")
            .setItems(labels) { _, i -> switchTab(i) }
            .setPositiveButton("Nueva pestaña") { _, _ -> newTab(HOME) }
            .setNeutralButton("Cerrar actual") { _, _ -> closeTab(current) }
            .setNegativeButton("Cancelar", null)
            .show()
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
                if (r != "true" && tabs.indexOf(t) != current && !t.dormida) dormir(t)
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
            if (ahora - ultimaRevisionSueno > 60_000L) { ultimaRevisionSueno = ahora; revisarSueno() }
            handler.postDelayed(this, 2000)
        }
    }

    // ---------- WebView ----------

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
        registrarCssGeneral(t)

        wv.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                if (!adblock || request.isForMainFrame) return null
                val u = request.url
                val scheme = u.scheme ?: return null
                if (scheme != "http" && scheme != "https") return null
                val host = u.host ?: return null
                val tt = porWeb[view]
                val bq = Adblock.bloquear(u.toString(), host, tt?.hostPagina ?: "")
                if (bq) {
                    tt?.bloqueados?.incrementAndGet()
                    // Sin cuerpo: el WebView la da como «no encontrada» (404) y la web no carga el anuncio
                    return WebResourceResponse("text/plain", "utf-8", null)
                }
                return null
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url.toString()
                // Enlaces propios del hub (esquema propio en vez de exponer un JavascriptInterface
                // al que podría llamar cualquier web abierta en el navegador)
                if (url.startsWith("naviris://update")) { checkUpdate(false); return true }
                if (url.startsWith("naviris://buscar")) {
                    val q = request.url.getQueryParameter("q") ?: ""
                    if (q.isNotBlank()) view.loadUrl(urlDeBusqueda(q))
                    return true
                }
                if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("file://")) return false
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

            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                val tt = view?.let { porWeb[it] }
                tt?.hostPagina = url?.let { Uri.parse(it).host } ?: ""
                tt?.bloqueados?.set(0)
                if (view == tabs.getOrNull(current)?.web && url != null && url != HOME) urlBar.setText(url)
                if (view == tabs.getOrNull(current)?.web) updateBookmarkBtn()
            }

            override fun onPageCommitVisible(view: WebView, url: String?) { inyectarCss(view, url) }

            override fun onPageFinished(view: WebView?, url: String?) {
                recordHistory(url, view?.title)
                if (view == tabs.getOrNull(current)?.web) updateBookmarkBtn()
                if (view != null) inyectarCss(view, url)
                // La versión y el buscador elegido se pintan en el hub
                if (url == HOME) view?.evaluateJavascript(
                    "(function(){var e=document.getElementById('ver');if(e)e.textContent='Naviris ${appVersion()}';" +
                        "var i=document.querySelector('input[name=q]');if(i)i.placeholder='Buscar en ${BUSCADORES[buscador]!!.first}';})()", null
                )
                if (adblock && (url ?: "").contains("youtube.com")) {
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
                progress.progress = newProgress
                progress.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }

            override fun onReceivedTitle(view: WebView?, title: String?) {
                if (!title.isNullOrBlank()) { t.title = title }
            }

            // Ventanas nuevas: con un toque (enlaces «abrir en otra pestaña») van a una pestaña;
            // las que abre la web sola se bloquean, como en el escritorio
            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
                val host = porWeb[view]?.hostPagina ?: ""
                if (!isUserGesture && host !in emergentesPermitidas()) { avisoEmergente(host); return false }
                val nueva = crearPestana()
                switchTab(tabs.size - 1)
                (resultMsg.obj as WebView.WebViewTransport).webView = nueva.web
                resultMsg.sendToTarget()
                return true
            }

            override fun onCloseWindow(window: WebView) {
                val i = tabs.indexOfFirst { it.web == window }
                if (i >= 0) closeTab(i)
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

    // ---------- Bloqueador: CSS que esconde los huecos de anuncios ----------

    /** El CSS general entra al empezar cada documento (también en iframes), antes de pintar nada. */
    private fun registrarCssGeneral(t: Tab) {
        if (!adblock || t.scriptGeneral != null || !Adblock.listo) return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
        val js = Adblock.jsEstilo("nav-ab-g", Adblock.cssGeneral())
        if (js.isEmpty()) return
        try { t.scriptGeneral = WebViewCompat.addDocumentStartJavaScript(t.web, js, setOf("*")) } catch (e: Exception) {}
    }

    private fun quitarCssGeneral() {
        tabs.forEach { t -> try { t.scriptGeneral?.remove() } catch (e: Exception) {}; t.scriptGeneral = null }
    }

    private fun inyectarCss(view: WebView, url: String?) {
        if (!adblock || !Adblock.listo || url == null || !url.startsWith("http")) return
        val host = Uri.parse(url).host ?: return
        val t = porWeb[view]
        if (t?.scriptGeneral == null) {
            val g = Adblock.jsEstilo("nav-ab-g", Adblock.cssGeneral())
            if (g.isNotEmpty()) view.evaluateJavascript(g, null)
        }
        val d = Adblock.jsEstilo("nav-ab-d", Adblock.cssDe(host))
        if (d.isNotEmpty()) view.evaluateJavascript(d, null)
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
        web.loadUrl(url)
        hideKeyboard()
        web.requestFocus()
    }

    // ---------- Ventanas emergentes ----------

    private fun emergentesPermitidas(): Set<String> = prefs.getStringSet("emergentes", emptySet())!!
    private var ultimoAvisoEmergente = ""

    private fun avisoEmergente(host: String) {
        if (host.isEmpty() || ultimoAvisoEmergente == host) return
        ultimoAvisoEmergente = host
        Snackbar.make(container, "Ventana emergente bloqueada", Snackbar.LENGTH_LONG)
            .setAction("Permitir en este sitio") {
                prefs.edit().putStringSet("emergentes", emergentesPermitidas() + host).apply()
                toast("Ventanas permitidas en $host")
            }.show()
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

    // ---------- Menú ----------

    private fun showMenu(anchor: View) {
        val pm = PopupMenu(this, anchor)
        pm.menu.add("Inicio")
        pm.menu.add("Nueva pestaña")
        pm.menu.add("Marcadores")
        pm.menu.add("Historial")
        pm.menu.add("Descargas")
        pm.menu.add("Rat Tool — descargar vídeo")
        pm.menu.add("Minireproductor")
        pm.menu.add("Traducir página")
        pm.menu.add("Contraseñas")
        pm.menu.add("Buscar en página")
        pm.menu.add(if (tab.desktopMode) "Modo escritorio: ON" else "Modo escritorio: OFF")
        val n = tab.bloqueados.get()
        pm.menu.add(if (adblock) "Bloqueo de anuncios: ON" + (if (n > 0) " · $n en esta página" else "") else "Bloqueo de anuncios: OFF")
        pm.menu.add("Compartir")
        pm.menu.add("Ajustes")
        // La versión va en el propio texto: así se ve cuál tienes sin entrar en «Acerca de»
        pm.menu.add("Buscar actualización · tienes la ${appVersion()}")
        pm.menu.add("Acerca de Naviris")
        pm.setOnMenuItemClickListener { item ->
            val title = item.title.toString()
            when {
                title == "Inicio" -> web.loadUrl(HOME)
                title == "Nueva pestaña" -> newTab(HOME)
                title == "Marcadores" -> showBookmarks()
                title == "Historial" -> showHistory()
                title == "Descargas" -> showDownloads()
                title.startsWith("Rat Tool") -> openRatTool()
                title == "Minireproductor" -> entrarMinireproductor(true)
                title == "Traducir página" -> traducirPagina()
                title == "Contraseñas" -> startActivity(Intent(this, PasswordActivity::class.java))
                title == "Buscar en página" -> openFindBar()
                title.startsWith("Modo escritorio") -> toggleDesktopMode()
                title.startsWith("Bloqueo") -> cambiarBloqueador(!adblock)
                title == "Compartir" -> shareUrl()
                title == "Ajustes" -> showAjustes()
                title.startsWith("Buscar actualización") -> checkUpdate(false)
                title.startsWith("Acerca de") -> showAbout()
            }
            true
        }
        pm.show()
    }

    private fun cambiarBloqueador(on: Boolean) {
        adblock = on
        prefs.edit().putBoolean("adblock", adblock).apply()
        if (on) tabs.forEach { registrarCssGeneral(it) } else quitarCssGeneral()
        toast(if (adblock) "Bloqueador activado" else "Bloqueador desactivado")
        web.reload()
    }

    // ---------- Ajustes ----------

    private fun siNo(b: Boolean) = if (b) "Sí" else "No"

    private fun showAjustes() {
        val tema = when (prefs.getString("tema", "sistema")) { "claro" -> "Claro"; "oscuro" -> "Oscuro"; else -> "Como el sistema" }
        val dormirMin = prefs.getInt("dormirMin", 15)
        val fechaListas = Adblock.actualizado(this).let {
            if (it == 0L) "sin bajar aún" else java.text.SimpleDateFormat("dd/MM HH:mm", java.util.Locale("es")).format(java.util.Date(it))
        }
        val items = arrayOf(
            "Tema: $tema",
            "Buscador: ${BUSCADORES[buscador]!!.first}",
            "Sugerencias del buscador al escribir: ${siNo(sugerenciasOnline)}",
            "Dormir pestañas sin usar: " + if (dormirMin <= 0) "Nunca" else "tras $dormirMin min",
            "Minireproductor al salir con un vídeo: ${siNo(prefs.getBoolean("pipAuto", true))}",
            "Oscurecer las webs en modo oscuro: ${siNo(prefs.getBoolean("oscurecerWebs", false))}",
            "Bloqueador: ${"%,d".format(Adblock.reglas).replace(',', '.')} reglas · listas del $fechaListas (tocar para actualizar)",
            "Borrar permisos y ventanas permitidas de los sitios"
        )
        AlertDialog.Builder(this)
            .setTitle("Ajustes")
            .setItems(items) { _, i ->
                when (i) {
                    0 -> elegir("Tema", listOf("sistema" to "Como el sistema", "claro" to "Claro", "oscuro" to "Oscuro"),
                        prefs.getString("tema", "sistema")!!) { v -> prefs.edit().putString("tema", v).apply(); aplicarTema() }
                    1 -> elegir("Buscador", BUSCADORES.map { it.key to it.value.first }, buscador) { v ->
                        buscador = v; prefs.edit().putString("buscador", v).apply(); showAjustes()
                    }
                    2 -> { sugerenciasOnline = !sugerenciasOnline; prefs.edit().putBoolean("sugerencias", sugerenciasOnline).apply(); showAjustes() }
                    3 -> elegir("Dormir pestañas sin usar", listOf("15" to "Tras 15 min", "30" to "Tras 30 min", "60" to "Tras 1 hora", "0" to "Nunca"),
                        dormirMin.toString()) { v -> prefs.edit().putInt("dormirMin", v.toInt()).apply(); showAjustes() }
                    4 -> { prefs.edit().putBoolean("pipAuto", !prefs.getBoolean("pipAuto", true)).apply(); actualizarPipAuto(); showAjustes() }
                    5 -> {
                        prefs.edit().putBoolean("oscurecerWebs", !prefs.getBoolean("oscurecerWebs", false)).apply()
                        tabs.forEach { aplicarOscurecer(it.web) }
                        if (!WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING))
                            toast("Tu versión de WebView no lo permite: actualiza «Android System WebView»")
                        showAjustes()
                    }
                    6 -> {
                        toast("Actualizando las listas del bloqueador…")
                        Adblock.iniciar(this, forzar = true) {
                            runOnUiThread {
                                quitarCssGeneral(); tabs.forEach { registrarCssGeneral(it) }
                                toast("Bloqueador al día: ${Adblock.reglas} reglas")
                            }
                        }
                    }
                    7 -> AlertDialog.Builder(this)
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
            }
            .setNegativeButton("Cerrar", null)
            .show()
    }

    private fun elegir(titulo: String, opciones: List<Pair<String, String>>, actual: String, alElegir: (String) -> Unit) {
        val idx = opciones.indexOfFirst { it.first == actual }
        AlertDialog.Builder(this)
            .setTitle(titulo)
            .setSingleChoiceItems(opciones.map { it.second }.toTypedArray(), idx) { d, i -> d.dismiss(); alElegir(opciones[i].first) }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    // ---------- Marcadores (mismo ciclo que el escritorio: vacío → lleno → quitar en rojo) ----------

    private fun currentBookmarkable(): String? {
        val u = web.url
        return if (u == null || u == HOME || u.startsWith("file://")) null else u
    }

    private fun isBookmarked(url: String) = prefs.getStringSet("bookmarks", emptySet())!!.contains(url)

    private fun updateBookmarkBtn() {
        val u = currentBookmarkable()
        val saved = u != null && isBookmarked(u)
        btnBookmark.setImageResource(if (saved) R.drawable.ic_bookmark_added else R.drawable.ic_bookmark_add)
        btnBookmark.imageTintList = ColorStateList.valueOf(getColor(if (saved) R.color.accent else R.color.muted))
    }

    private fun toggleBookmark() {
        val u = currentBookmarkable() ?: run { toast("Abre una página primero"); return }
        val set = prefs.getStringSet("bookmarks", emptySet())!!.toMutableSet()
        if (set.contains(u)) {
            btnBookmark.setImageResource(R.drawable.ic_bookmark_remove)
            btnBookmark.imageTintList = ColorStateList.valueOf(getColor(R.color.danger))
            AlertDialog.Builder(this)
                .setTitle("Quitar marcador")
                .setMessage(u)
                .setPositiveButton("Quitar") { _, _ ->
                    set.remove(u)
                    prefs.edit().putStringSet("bookmarks", set).apply()
                    toast("Marcador quitado"); refreshSuggestions(); updateBookmarkBtn()
                }
                .setNegativeButton("Cancelar") { _, _ -> updateBookmarkBtn() }
                .setOnCancelListener { updateBookmarkBtn() }
                .show()
        } else {
            set.add(u)
            prefs.edit().putStringSet("bookmarks", set).apply()
            toast("Marcador guardado"); refreshSuggestions(); updateBookmarkBtn()
        }
    }

    private fun showBookmarks() {
        val urls = prefs.getStringSet("bookmarks", emptySet())!!.toList()
        if (urls.isEmpty()) { toast("No tienes marcadores"); return }
        val labels = urls.map { Uri.parse(it).host ?: it }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("Marcadores")
            .setItems(labels) { _, i -> web.loadUrl(urls[i]) }
            .setNeutralButton("Eliminar…") { _, _ -> deleteBookmarks(urls, labels) }
            .setNegativeButton("Cerrar", null)
            .show()
    }

    private fun deleteBookmarks(urls: List<String>, labels: Array<String>) {
        val checked = BooleanArray(urls.size)
        AlertDialog.Builder(this)
            .setTitle("Eliminar marcadores")
            .setMultiChoiceItems(labels, checked) { _, i, on -> checked[i] = on }
            .setPositiveButton("Eliminar") { _, _ ->
                val keep = urls.filterIndexed { i, _ -> !checked[i] }.toSet()
                prefs.edit().putStringSet("bookmarks", keep).apply()
                toast("Marcadores actualizados")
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
        for (u in prefs.getStringSet("bookmarks", emptySet())!!) items.add("★ ${Uri.parse(u).host ?: u}\n$u")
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
        val urls = ArrayList<String>(arr.length())
        val labels = ArrayList<String>(arr.length())
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            urls.add(o.optString("url"))
            val host = Uri.parse(o.optString("url")).host ?: ""
            labels.add(o.optString("title").ifBlank { o.optString("url") } + if (host.isNotEmpty()) "\n$host" else "")
        }
        AlertDialog.Builder(this)
            .setTitle("Historial")
            .setItems(labels.toTypedArray()) { _, i -> web.loadUrl(urls[i]) }
            .setNeutralButton("Borrar historial") { _, _ ->
                prefs.edit().remove("history").apply()
                toast("Historial borrado")
            }
            .setNegativeButton("Cerrar", null)
            .show()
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
        findViewById<Button>(R.id.findNext).setOnClickListener { web.findNext(true) }
        findViewById<Button>(R.id.findPrev).setOnClickListener { web.findNext(false) }
        findViewById<Button>(R.id.findClose).setOnClickListener { closeFindBar() }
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
