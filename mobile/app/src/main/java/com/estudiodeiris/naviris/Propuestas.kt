package com.estudiodeiris.naviris

import android.text.TextUtils
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Filter
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.estudiodeiris.naviris.Piezas.dp
import com.estudiodeiris.naviris.Piezas.lp

/**
 * Lo que propone la barra al escribir: las pestañas que ya tienes abiertas aquí y en el ordenador,
 * marcadores, visitas y, si se quiere, el buscador.
 */
internal class Propuestas(private val a: MainActivity) : ArrayAdapter<Propuestas.Una>(a, 0, ArrayList<Una>()) {
    /** [pestana]: la de aquí a la que se cambia en vez de abrir otra. */
    class Una(val icono: Int, val titulo: String, val url: String, val detalle: String?, val pestana: Tab? = null)

    // Se apuntan al tocar la barra: el filtro corre en otro hilo y no puede mirar las pestañas
    @Volatile private var abiertas: List<Una> = emptyList()
    @Volatile private var privada = false

    fun alEmpezar() {
        privada = a.tab.privada
        val aqui = a.tabs.filter { it !== a.tab && it.privada == privada && it.url?.startsWith("http") == true }
            .map { Una(R.drawable.ic_pestana, it.title.ifBlank { it.url!! }, it.url!!, "Ya la tienes abierta", it) }
        val alli = Enlace.aparatos.values.filter { it.esPc }.flatMap { p -> p.pestanas.map { Una(R.drawable.ic_ordenador, it.titulo, it.url, "Abierta en ${p.nombre}") } }
        abiertas = aqui + alli
    }

    override fun getView(i: Int, vieja: View?, padre: ViewGroup): View {
        val f = vieja as? LinearLayout ?: Piezas.filaDe(a).apply {
            setPadding(a.dp(18), a.dp(8), a.dp(18), a.dp(8)); minimumHeight = a.dp(52); layoutParams = ViewGroup.LayoutParams(Piezas.LLENO, Piezas.JUSTO)
            addView(Piezas.icono(a, R.drawable.ic_buscar, R.color.muted), lp(a.dp(20), a.dp(20), fin = a.dp(16)))
            addView(Piezas.columna(a).apply {
                addView(Piezas.texto(a, "", 15f, lineas = 1).apply { ellipsize = TextUtils.TruncateAt.END })
                addView(Piezas.texto(a, "", 12.5f, R.color.muted, lineas = 1).apply { ellipsize = TextUtils.TruncateAt.END })
            }, lp(0, Piezas.JUSTO, 1f))
        }
        val u = getItem(i)!!; val c = f.getChildAt(1) as LinearLayout
        (f.getChildAt(0) as ImageView).setImageResource(u.icono)
        (c.getChildAt(0) as TextView).text = u.titulo
        (c.getChildAt(1) as TextView).apply { text = u.detalle; visibility = if (u.detalle == null) View.GONE else View.VISIBLE }
        return f
    }

    override fun getFilter(): Filter = filtro
    private val filtro = object : Filter() {
        // Corre en un hilo aparte: se puede preguntar al buscador sin congelar la barra
        override fun performFiltering(c: CharSequence?): FilterResults {
            val q = c?.toString()?.trim() ?: ""; val ql = q.lowercase(); val conRed = a.sugerenciasOnline && !privada
            val r = ArrayList<Una>(); val vistas = HashSet<String>()
            fun pon(u: Una) { if (vistas.add(u.url)) r.add(u) }
            if (ql.isNotEmpty()) abiertas.filter { it.titulo.lowercase().contains(ql) || it.url.lowercase().contains(ql) }.take(3).forEach(::pon)
            val guardadas = Historial.sugeridas
            (if (ql.isEmpty()) guardadas.take(8) else guardadas.filter { it.lowercase().contains(ql) }.take(if (conRed) 4 else 8)).forEach { s ->
                val t = s.substringBefore('\n'); val u = s.substringAfterLast('\n'); val marcador = t.startsWith("★ ")
                pon(Una(if (marcador) R.drawable.ic_marcadores else R.drawable.ic_historial, t.removePrefix("★ "), u, Protocolo.sitio(u)))
            }
            if (conRed && q.length >= 2 && !q.contains("://") && !(q.contains('.') && !q.contains(' ')))
                for (s in Sugerencias.de(q, a.buscador)) pon(Una(R.drawable.ic_buscar, s, a.urlDeBusqueda(s), null))
            return FilterResults().apply { values = r; count = r.size }
        }
        @Suppress("UNCHECKED_CAST")
        override fun publishResults(c: CharSequence?, r: FilterResults) {
            setNotifyOnChange(false); clear(); addAll(r.values as? List<Una> ?: emptyList())
            if (r.count > 0) notifyDataSetChanged() else notifyDataSetInvalidated()
        }
        override fun convertResultToString(v: Any?): CharSequence = (v as? Una)?.let { if (it.icono == R.drawable.ic_buscar) it.titulo else it.url } ?: ""
    }
}
