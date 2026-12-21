package com.estudiodeiris.naviris

import android.Manifest
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.estudiodeiris.naviris.Piezas.JUSTO
import com.estudiodeiris.naviris.Piezas.LLENO
import com.estudiodeiris.naviris.Piezas.color
import com.estudiodeiris.naviris.Piezas.dp
import com.estudiodeiris.naviris.Piezas.lp
import com.google.zxing.BarcodeFormat
import com.google.zxing.ResultPoint
import com.journeyapps.barcodescanner.BarcodeCallback
import com.journeyapps.barcodescanner.BarcodeResult
import com.journeyapps.barcodescanner.BarcodeView
import com.journeyapps.barcodescanner.DefaultDecoderFactory
import com.journeyapps.barcodescanner.Size

/**
 * Unir este móvil con un ordenador: escaneando su código, pegándolo o abriendo naviris://vincular
 * desde la cámara del teléfono. Nunca se une nada sin confirmarlo: ese enlace lo puede lanzar
 * cualquier app. Si vino de fuera se enseña además de qué cuenta es ANTES de entrar en ella.
 */
class VincularActivity : AppCompatActivity() {

    private lateinit var raiz: FrameLayout
    private var camara: BarcodeView? = null
    private var deFuera = false
    private var vinculo: Vinculo? = null
    private var canje: Enlace.Canje? = null
    private var luz = false

    private val permiso = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) escaner() else sinCamara() }

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        raiz = FrameLayout(this).apply { fitsSystemWindows = false }
        setContentView(raiz)
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT; window.navigationBarColor = Color.TRANSPARENT
        Enlace.cargar {}
        empieza(intent)
    }

    override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); canje?.let { Enlace.rechaza(it) }; canje = null; empieza(i) }

    private fun empieza(i: Intent) {
        val enlace = i.dataString
        when {
            enlace != null -> { deFuera = true; vinculo = Vinculo.lee(enlace); if (vinculo == null) fallo("Ese código no es de Naviris", "Saca uno nuevo en el ordenador y escanéalo desde aquí.") else confirma() }
            i.getBooleanExtra("pegar", false) -> pega()
            else -> pideCamara()
        }
    }

    override fun onResume() { super.onResume(); camara?.resume() }
    override fun onPause() { camara?.pause(); super.onPause() }
    override fun onDestroy() { if (isFinishing) canje?.let { Enlace.rechaza(it) }; super.onDestroy() }

    private fun cambia(v: View) {
        camara?.pause(); camara = null
        raiz.removeAllViews(); raiz.addView(v)
        v.alpha = 0f; v.animate().alpha(1f).setDuration(200).start()
        val oscura = v.tag == "camara"
        androidx.core.view.WindowCompat.getInsetsController(window, raiz).apply {
            val claro = resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK != android.content.res.Configuration.UI_MODE_NIGHT_YES
            isAppearanceLightStatusBars = claro && !oscura; isAppearanceLightNavigationBars = claro && !oscura
        }
        androidx.core.view.ViewCompat.requestApplyInsets(raiz)
    }

    private fun conMargenes(v: View) {
        val (i, a, d, b) = listOf(v.paddingLeft, v.paddingTop, v.paddingRight, v.paddingBottom)
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(v) { x, ins ->
            val s = ins.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars() or androidx.core.view.WindowInsetsCompat.Type.displayCutout())
            x.setPadding(i + s.left, a + s.top, d + s.right, b + s.bottom); ins
        }
    }

    // ---------- Cámara ----------

    private fun pideCamara() {
        if (!packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) { sinCamara(); return }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) escaner() else permiso.launch(Manifest.permission.CAMERA)
    }

    private fun escaner() {
        val caja = FrameLayout(this).apply { setBackgroundColor(Color.BLACK); tag = "camara" }
        val lado = (minOf(resources.displayMetrics.widthPixels, resources.displayMetrics.heightPixels) * .7f).toInt()
        val cam = BarcodeView(this).apply {
            decoderFactory = DefaultDecoderFactory(listOf(BarcodeFormat.QR_CODE)); framingRectSize = Size(lado, lado); cameraSettings.isAutoFocusEnabled = true
            decodeContinuous(object : BarcodeCallback {
                private var malo = ""
                override fun barcodeResult(r: BarcodeResult) {
                    val v = Vinculo.lee(r.text)
                    if (v == null) { if (malo != r.text) { malo = r.text; Avisos.breve("Ese código no es de Naviris") }; return }
                    stopDecoding(); Piezas.vibra(raiz); deFuera = false; vinculo = v; confirma()
                }
                override fun possibleResultPoints(p: List<ResultPoint>) {}
            })
        }
        caja.addView(cam, FrameLayout.LayoutParams(LLENO, LLENO))
        caja.addView(Marco(this, lado), FrameLayout.LayoutParams(LLENO, LLENO))
        val encima = Piezas.columna(this).apply { setPadding(dp(8), dp(6), dp(8), dp(20)) }
        encima.addView(Piezas.filaDe(this).apply {
            addView(redondoBlanco(R.drawable.ic_cerrar, "Cerrar") { finish() }, lp(dp(48), dp(48)))
            addView(View(this@VincularActivity), lp(0, 1, 1f))
            if (packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)) addView(redondoBlanco(R.drawable.ic_linterna, "Linterna") { luz = !luz; cam.setTorch(luz) }, lp(dp(48), dp(48)))
        })
        encima.addView(blanco("Apunta al código\ndel ordenador", 25f, true), lp(arriba = dp(18), ini = dp(16), fin = dp(16)))
        encima.addView(View(this), lp(LLENO, 0, 1f))
        encima.addView(blanco("En Naviris del ordenador: Mis aparatos → Mostrar el código", 14f, false), lp(ini = dp(24), fin = dp(24), abajo = dp(16)))
        encima.addView(Piezas.filaDe(this).apply {
            gravity = Gravity.CENTER; minimumHeight = dp(54); background = Piezas.tocable(this@VincularActivity, Piezas.fondo(this@VincularActivity, 0x33FFFFFF, 18), 18)
            addView(Piezas.icono(this@VincularActivity, R.drawable.ic_pegar).apply { imageTintList = android.content.res.ColorStateList.valueOf(Color.WHITE) }, lp(dp(22), dp(22), fin = dp(10)))
            addView(blanco("Pegar el código", 15.5f, true).apply { gravity = Gravity.CENTER }, lp(JUSTO, JUSTO))
            contentDescription = "Pegar el código"; Piezas.hunde(this); setOnClickListener { pega() }
        }, lp(ini = dp(12), fin = dp(12)))
        conMargenes(encima)
        caja.addView(encima, FrameLayout.LayoutParams(LLENO, LLENO))
        cambia(caja)
        camara = cam; cam.resume()
    }

    private fun blanco(t: String, s: Float, n: Boolean) = Piezas.texto(this, t, s, negrita = n).apply { setTextColor(Color.WHITE); gravity = Gravity.CENTER; setLineSpacing(0f, 1.1f) }
    private fun redondoBlanco(i: Int, t: String, f: () -> Unit) = Piezas.redondo(this, i, t) { f() }.apply { Piezas.iconoDe(this).imageTintList = android.content.res.ColorStateList.valueOf(Color.WHITE) }

    private fun sinCamara() = pantalla(R.drawable.ic_qr, "Sin la cámara no se puede escanear", "Dale permiso, o copia el código en el ordenador y pégalo aquí. También vale la cámara normal de tu teléfono: apunta al código y toca el enlace.",
        "Pegar el código" to { pega() }, "Ajustes de la app" to { try { startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:$packageName"))) } catch (e: Exception) {} })

    /** El hueco por donde se lee, con las esquinas redondas y lo demás oscurecido. */
    private class Marco(c: Context, val lado: Int) : View(c) {
        private val p = Paint(Paint.ANTI_ALIAS_FLAG); private val r = RectF(); private val camino = android.graphics.Path()
        override fun onDraw(k: Canvas) {
            val ra = context.dp(28).toFloat()
            r.set((width - lado) / 2f, (height - lado) / 2f, (width + lado) / 2f, (height + lado) / 2f)
            camino.reset(); camino.fillType = android.graphics.Path.FillType.EVEN_ODD; camino.addRect(0f, 0f, width.toFloat(), height.toFloat(), android.graphics.Path.Direction.CW); camino.addRoundRect(r, ra, ra, android.graphics.Path.Direction.CW)
            p.style = Paint.Style.FILL; p.color = 0xA6000000.toInt(); k.drawPath(camino, p)
            p.style = Paint.Style.STROKE; p.color = Color.WHITE; p.strokeWidth = context.dp(3).toFloat(); k.drawRoundRect(r, ra, ra, p)
        }
    }

    // ---------- Pegar ----------

    private fun pega() {
        val t = (getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip?.getItemAt(0)?.coerceToText(this)?.toString()
        // En Android el portapapeles solo se lee con la ventana delante: si aún no lo está, luego
        if (t == null && !hasWindowFocus()) { raiz.postDelayed({ if (hasWindowFocus()) pega2() else fallo("No hay ningún código copiado", COPIA) }, 500); return }
        usa(t)
    }
    private fun pega2() = usa((getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).primaryClip?.getItemAt(0)?.coerceToText(this)?.toString())
    private fun usa(t: String?) {
        val v = Vinculo.lee(t)
        if (v == null) { fallo("No hay ningún código copiado", COPIA); return }
        deFuera = false; vinculo = v; confirma()
    }

    // ---------- Confirmar y unir ----------

    private fun pantalla(ico: Int?, titulo: String, texto: String, si: Pair<String, () -> Unit>?, no: Pair<String, () -> Unit>?, medio: View? = null) {
        val c = Piezas.columna(this).apply { setBackgroundColor(color(R.color.bg)); setPadding(dp(24), dp(24), dp(24), dp(20)) }
        c.addView(View(this), lp(LLENO, 0, 1f))
        if (ico != null) c.addView(FrameLayout(this).apply { background = Piezas.fondo(this@VincularActivity, color(R.color.bg3), 22); addView(Piezas.icono(this@VincularActivity, ico), FrameLayout.LayoutParams(dp(34), dp(34), Gravity.CENTER)) }, lp(dp(72), dp(72), abajo = dp(24)))
        c.addView(Piezas.texto(this, titulo, 27f, negrita = true).apply { setLineSpacing(0f, 1.05f); androidx.core.view.ViewCompat.setAccessibilityHeading(this, true) })
        c.addView(Piezas.texto(this, texto, 15.5f, R.color.muted).apply { setLineSpacing(0f, 1.25f) }, lp(arriba = dp(12)))
        if (medio != null) c.addView(medio, lp(arriba = dp(20)))
        c.addView(View(this), lp(LLENO, 0, 1f))
        if (si != null) c.addView(Piezas.boton(this, si.first, alTocar = si.second).apply {
            // Con otra ventana encima no se acepta: nadie puede hacerte confirmar sin verlo
            filterTouchesWhenObscured = true
        })
        if (no != null) c.addView(Piezas.boton(this, no.first, null, false, no.second), lp(arriba = dp(10)))
        conMargenes(c); cambia(c)
    }

    private fun nota(t: String) = Piezas.filaDe(this).apply {
        background = Piezas.fondo(this@VincularActivity, color(R.color.bg2), 18, color(R.color.line)); setPadding(dp(16), dp(14), dp(16), dp(14))
        addView(Piezas.icono(this@VincularActivity, R.drawable.ic_aviso, R.color.danger), lp(dp(22), dp(22), fin = dp(14)))
        addView(Piezas.texto(this@VincularActivity, t, 14f).apply { setLineSpacing(0f, 1.2f) }, lp(0, JUSTO, 1f))
    }

    private fun confirma() {
        val otra = if (Cuenta.sesion && Cuenta.email != null) " Ahora estás en ${Cuenta.email}." else ""
        pantalla(R.drawable.ic_aparatos, "¿Unir este móvil con ese ordenador?", "Cada uno verá las pestañas abiertas del otro y podrán mandarse cosas. Aquí entrarás en la misma cuenta de Naviris.$otra",
            "Unir" to { une() }, "Cancelar" to { finish() },
            if (deFuera) nota("Sigue solo si acabas de escanear el código de TU ordenador. Si este enlace te llegó por un mensaje o una web, cancela.") else null)
    }

    private fun espera(t: String) = pantalla(null, t, "Un momento.", null, null, ProgressBar(this).apply { indeterminateTintList = android.content.res.ColorStateList.valueOf(color(R.color.accent)) }.let { b -> FrameLayout(this).apply { addView(b, FrameLayout.LayoutParams(dp(40), dp(40))) } })

    private fun une() {
        val v = vinculo ?: return
        espera("Uniendo…")
        Enlace.canjea(v, !deFuera) { c, error ->
            if (isDestroyed) { if (c != null) Enlace.rechaza(c); return@canjea }
            when {
                c == null -> fallo("No se pudo unir", error ?: "")
                deFuera -> { canje = c; pantalla(R.drawable.ic_cuenta, "¿Es tu cuenta?", "Este móvil va a entrar en:", "Sí, es la mía" to { acepta(c) }, "No, cancelar" to { finish() },
                    Piezas.texto(this, c.email, 18f, negrita = true).apply { background = Piezas.fondo(this@VincularActivity, color(R.color.bg2), 18, color(R.color.line)); setPadding(dp(18), dp(16), dp(18), dp(16)) }) }
                else -> acepta(c)
            }
        }
    }

    private fun acepta(c: Enlace.Canje) {
        canje = null
        espera("Uniendo…")
        Enlace.acepta(c) {
            Piezas.vibra(raiz)
            startActivity(Intent(this, AparatosActivity::class.java).putExtra("nuevo", true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP))
            finish()
        }
    }

    private fun fallo(t: String, x: String) = pantalla(R.drawable.ic_aviso, t, x, "Escanear" to { pideCamara() }, "Cerrar" to { finish() })

    companion object { private const val COPIA = "En el ordenador abre Mis aparatos y pulsa «Copiar para otro ordenador». Pásate ese texto al móvil, cópialo y vuelve aquí antes de 3 minutos." }
}
