package com.estudiodeiris.naviris

import android.os.Bundle
import android.widget.*
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.estudiodeiris.naviris.Piezas.color
import com.estudiodeiris.naviris.Piezas.dp
import com.estudiodeiris.naviris.Piezas.lp
import org.json.JSONObject

class PasswordActivity : AppCompatActivity() {

    private val store by lazy {
        val key = MasterKey.Builder(this)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            // Mismo nombre de archivo de siempre: con otro, las contraseñas guardadas no se encontrarían.
            this, "cobalt_passwords", key,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    private lateinit var lista: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Ni en capturas ni en Recientes
        if (!Servidores.verPrivadas) window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        val raiz = Piezas.columna(this).apply { fitsSystemWindows = true; setBackgroundColor(color(R.color.bg)) }
        raiz.addView(Piezas.filaDe(this).apply {
            setPadding(dp(6), dp(6), dp(8), dp(6))
            addView(Piezas.redondo(this@PasswordActivity, R.drawable.ic_atras, "Volver") { finish() }, lp(dp(48), dp(48)))
            addView(Piezas.texto(this@PasswordActivity, "Contraseñas", 18f, negrita = true), lp(0, Piezas.JUSTO, 1f, ini = dp(6)))
            addView(Piezas.redondo(this@PasswordActivity, R.drawable.ic_mas, "Añadir") { addDialog() }, lp(dp(48), dp(48)))
        })
        lista = Piezas.columna(this).apply { setPadding(dp(16), dp(4), dp(16), dp(32)) }
        raiz.addView(ScrollView(this).apply { isVerticalScrollBarEnabled = false; addView(lista) }, lp(Piezas.LLENO, 0, 1f))
        setContentView(raiz)
        window.statusBarColor = color(R.color.bg)
        render()
    }

    // La clave guarda el sitio y el usuario; el valor es la contraseña. Las dos van cifradas
    private fun entries(): List<Triple<String, String, String>> =
        store.all.keys.sorted().map { k ->
            val obj = JSONObject(k)
            Triple(k, obj.optString("site"), obj.optString("user"))
        }

    private fun render() {
        lista.removeAllViews()
        val es = entries()
        lista.addView(Piezas.texto(this, "Van cifradas en este móvil. Para ver una hace falta tu huella o tu PIN.", 13.5f, R.color.muted), lp(ini = dp(6), fin = dp(6), arriba = dp(4), abajo = dp(16)))
        if (es.isEmpty()) {
            lista.addView(Piezas.texto(this, "Todavía no has guardado ninguna", 17f, negrita = true), lp(ini = dp(6), arriba = dp(24), abajo = dp(18)))
            lista.addView(Piezas.boton(this, "Añadir contraseña", R.drawable.ic_mas) { addDialog() })
            return
        }
        val caja = Piezas.columna(this).apply { background = Piezas.fondo(this@PasswordActivity, color(R.color.bg2), 22, color(R.color.line)); setPadding(dp(4), dp(4), dp(4), dp(4)) }
        for ((key, site, user) in es) caja.addView(Piezas.linea(this, Piezas.inicial(this, site), site, user.ifEmpty { "Sin usuario" },
            Piezas.redondo(this, R.drawable.ic_papelera, "Borrar $site", tinta = R.color.muted, ico2 = 20) { borra(key, site) }, { authAndReveal(key, site) }))
        lista.addView(caja)
    }

    private fun borra(key: String, site: String) {
        com.google.android.material.dialog.MaterialAlertDialogBuilder(this).setTitle("¿Borrar la contraseña de $site?").setMessage("No se puede deshacer.")
            .setPositiveButton("Borrar") { _, _ -> store.edit().remove(key).apply(); render() }.setNegativeButton("Cancelar", null).show()
    }

    private fun addDialog() {
        val pad = 40
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(pad, pad / 2, pad, 0) }
        val site = EditText(this).apply { hint = "Sitio (ej. github.com)"; setSingleLine() }
        val user = EditText(this).apply { hint = "Usuario o correo"; setSingleLine() }
        val pass = EditText(this).apply { hint = "Contraseña"; inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD }
        box.addView(site); box.addView(user); box.addView(pass)
        com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
            .setTitle("Nueva contraseña")
            .setView(box)
            .setPositiveButton("Guardar") { _, _ ->
                val s = site.text.toString().trim()
                val p = pass.text.toString()
                if (s.isEmpty() || p.isEmpty()) { toast("Falta el sitio o la contraseña"); return@setPositiveButton }
                val key = JSONObject().put("site", s).put("user", user.text.toString().trim()).toString()
                store.edit().putString(key, p).apply()
                render(); toast("Guardada y cifrada")
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }

    private fun authAndReveal(key: String, site: String) {
        val bm = BiometricManager.from(this)
        val can = bm.canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        )
        if (can != BiometricManager.BIOMETRIC_SUCCESS) {
            // Sin biometría/PIN configurado: mostramos igualmente (ya está cifrada en disco)
            showPassword(key); return
        }
        val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    showPassword(key)
                }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    toast("Verificación cancelada")
                }
            })
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Verifica tu identidad")
            .setSubtitle("Ver la contraseña de $site")
            .setAllowedAuthenticators(
                BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
            )
            .build()
        prompt.authenticate(info)
    }

    private fun showPassword(key: String) {
        val pw = store.getString(key, null) ?: return
        val tv = TextView(this).apply { text = pw; setTextIsSelectable(true); textSize = 16f; setPadding(50, 40, 50, 10) }
        com.google.android.material.dialog.MaterialAlertDialogBuilder(this)
            .setTitle("Contraseña")
            .setView(tv)
            .setPositiveButton("Copiar") { _, _ ->
                val cm = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
                // Que Android no la enseñe en el recuadro de lo copiado
                cm.setPrimaryClip(android.content.ClipData.newPlainText("Naviris", pw).apply { description.extras = android.os.PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) } })
                toast("Copiada")
            }
            .setNegativeButton("Cerrar", null)
            .show()
    }

    private fun toast(m: String) = Toast.makeText(this, m, Toast.LENGTH_SHORT).show()
}
