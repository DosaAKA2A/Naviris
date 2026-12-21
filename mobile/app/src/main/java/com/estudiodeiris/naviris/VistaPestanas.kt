package com.estudiodeiris.naviris

import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.ItemTouchHelper
import androidx.recyclerview.widget.RecyclerView
import com.estudiodeiris.naviris.Piezas.JUSTO
import com.estudiodeiris.naviris.Piezas.LLENO
import com.estudiodeiris.naviris.Piezas.color
import com.estudiodeiris.naviris.Piezas.dp
import com.estudiodeiris.naviris.Piezas.lp
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog

/**
 * Todas las pestañas en tarjetas con su foto. Se busca entre ellas por título o dirección, se
 * cierran deslizando, y «Cerrar todas» se puede deshacer.
 */
internal class VistaPestanas(private val a: MainActivity) {
    private var filtro = ""
    private var lista = a.tabs.toList()
    private lateinit var d: BottomSheetDialog
    private lateinit var titulo: TextView
    private lateinit var nada: TextView

    private fun visibles() = a.tabs.filter { filtro.isEmpty() || it.title.contains(filtro, true) || (it.url ?: "").contains(filtro, true) }

    fun mostrar() {
        d = BottomSheetDialog(a)
        val col = Piezas.columna(a).apply {
            background = Piezas.fondo(a, a.color(R.color.bg2), 24); setPadding(0, a.dp(10), 0, 0)
            addView(View(a).apply { setBackgroundResource(R.drawable.asa) }, lp(a.dp(36), a.dp(4), abajo = a.dp(8)).apply { gravity = Gravity.CENTER_HORIZONTAL })
        }
        titulo = Piezas.texto(a, "", 18f, negrita = true)
        col.addView(Piezas.filaDe(a).apply {
            setPadding(a.dp(22), 0, a.dp(12), a.dp(8)); addView(titulo, lp(0, JUSTO, 1f))
            addView(Piezas.redondo(a, R.drawable.ic_papelera, "Cerrar todas", tinta = R.color.muted) { d.dismiss(); a.cerrarTodas() }, lp(a.dp(48), a.dp(48)))
            addView(Piezas.redondo(a, R.drawable.ic_privado, "Pestaña privada", tinta = R.color.muted) { d.dismiss(); a.nuevaPrivada() }, lp(a.dp(48), a.dp(48)))
            addView(Piezas.redondo(a, R.drawable.ic_mas, "Pestaña nueva", relleno = R.color.accent, tinta = R.color.bg) { d.dismiss(); a.newTab(MainActivity.HOME) }, lp(a.dp(48), a.dp(48), ini = a.dp(6), fin = a.dp(6)))
        })
        val rv = RecyclerView(a)
        val ad = Tarjetas()
        // Con pocas no hace falta buscar
        if (a.tabs.size >= 5) col.addView(EditText(a).apply {
            hint = "Buscar entre las pestañas"; setSingleLine(true); textSize = 15f; background = Piezas.fondo(a, a.color(R.color.bg3), 22); setPadding(a.dp(18), 0, a.dp(18), 0)
            setTextColor(a.color(R.color.text)); setHintTextColor(a.color(R.color.muted)); imeOptions = EditorInfo.IME_ACTION_SEARCH or EditorInfo.IME_FLAG_NO_EXTRACT_UI
            addTextChangedListener(object : TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, x: Int, b: Int, c: Int) {}
                override fun onTextChanged(s: CharSequence?, x: Int, b: Int, c: Int) {}
                override fun afterTextChanged(s: Editable?) { filtro = s.toString().trim(); ad.alDia() }
            })
        }, lp(LLENO, a.dp(46), ini = a.dp(18), fin = a.dp(18), abajo = a.dp(8)))
        nada = Piezas.texto(a, "Ninguna pestaña con ese nombre", 15f, R.color.muted).apply { gravity = Gravity.CENTER; visibility = View.GONE; setPadding(0, a.dp(40), 0, 0) }
        col.addView(nada)
        rv.layoutManager = GridLayoutManager(a, if (a.resources.configuration.screenWidthDp >= 600) 3 else 2)
        rv.adapter = ad; rv.clipToPadding = false; rv.setPadding(a.dp(10), 0, a.dp(10), a.dp(24)); rv.setHasFixedSize(true)
        // Deslizar una tarjeta hacia un lado la cierra
        ItemTouchHelper(object : ItemTouchHelper.SimpleCallback(0, ItemTouchHelper.LEFT or ItemTouchHelper.RIGHT) {
            override fun onMove(r: RecyclerView, x: RecyclerView.ViewHolder, b: RecyclerView.ViewHolder) = false
            override fun onSwiped(h: RecyclerView.ViewHolder, dir: Int) { lista.getOrNull(h.bindingAdapterPosition)?.let { cierra(it, ad) } }
        }).attachToRecyclerView(rv)
        col.addView(rv, lp(LLENO, 0, 1f))
        pintaTitulo()
        d.setContentView(col)
        d.setOnShowListener {
            d.findViewById<View>(com.google.android.material.R.id.design_bottom_sheet)?.let { s ->
                s.setBackgroundColor(0); s.layoutParams = s.layoutParams.apply { height = LLENO }
                BottomSheetBehavior.from(s).apply { skipCollapsed = true; state = BottomSheetBehavior.STATE_EXPANDED }
            }
        }
        if (a.tab.privada && !Servidores.verPrivadas) d.window?.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        d.window?.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN)
        rv.scrollToPosition(lista.indexOf(a.tab).coerceAtLeast(0))
        d.show()
    }

    private fun pintaTitulo() {
        val p = a.tabs.count { it.privada }
        titulo.text = (if (a.tabs.size == 1) "1 pestaña" else "${a.tabs.size} pestañas") + if (p > 0) " · $p privada" + (if (p > 1) "s" else "") else ""
    }

    private fun cierra(t: Tab, ad: Tarjetas) {
        val i = a.tabs.indexOf(t); if (i < 0) return
        val ultima = a.tabs.size == 1
        a.closeTab(i)
        if (ultima) d.dismiss() else { ad.alDia(); pintaTitulo() }
    }

    private inner class Tarjetas : RecyclerView.Adapter<RecyclerView.ViewHolder>() {
        fun alDia() {
            val antes = lista; val ahora = visibles(); lista = ahora
            DiffUtil.calculateDiff(object : DiffUtil.Callback() {
                override fun getOldListSize() = antes.size
                override fun getNewListSize() = ahora.size
                override fun areItemsTheSame(o: Int, n: Int) = antes[o] === ahora[n]
                override fun areContentsTheSame(o: Int, n: Int) = false
            }, false).dispatchUpdatesTo(this)
            nada.visibility = if (ahora.isEmpty()) View.VISIBLE else View.GONE
        }
        override fun getItemCount() = lista.size
        override fun onCreateViewHolder(p: ViewGroup, vt: Int) = object : RecyclerView.ViewHolder(LayoutInflater.from(p.context).inflate(R.layout.tarjeta_pestana, p, false)) {}
        override fun onBindViewHolder(h: RecyclerView.ViewHolder, pos: Int) {
            val t = lista[pos]; val v = h.itemView; val u = t.url; val inicio = u == null || MainActivity.esInicio(u)
            v.setBackgroundResource(if (t === a.tab) R.drawable.tarjeta_activa else R.drawable.tarjeta)
            v.backgroundTintList = null
            v.findViewById<TextView>(R.id.tTitulo).text = if (t.peligro != null) "Enlace peligroso" else if (inicio) (if (t.privada) "Pestaña privada" else "Nueva pestaña") else t.title.ifBlank { u }
            v.findViewById<TextView>(R.id.tSitio).text = (if (inicio) "Inicio" else Protocolo.sitio(u!!)) + when {
                t.vista?.let { Medios.suena(it) } == true -> " · sonando"; t.privada -> " · privada"; t.dormida -> " · dormida"; else -> "" }
            v.findViewById<ImageView>(R.id.tFoto).apply { if (t.miniatura != null) setImageBitmap(t.miniatura) else setImageDrawable(null) }
            v.findViewById<TextView>(R.id.tInicial).text = if (t.miniatura != null) "" else if (inicio) "N" else Protocolo.sitio(u!!).take(1).uppercase()
            v.setOnClickListener { d.dismiss(); a.switchTab(a.tabs.indexOf(t)) }
            v.findViewById<View>(R.id.tCerrar).setOnClickListener { cierra(t, this) }
        }
    }
}
