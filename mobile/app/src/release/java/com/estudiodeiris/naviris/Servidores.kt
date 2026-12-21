package com.estudiodeiris.naviris

import android.content.Context

/** Los servidores de Naviris. Solo la compilación de pruebas (src/debug) puede apuntar a otros. */
object Servidores {
    const val cuenta = "https://naviris-account.studio-iris2026.workers.dev"
    const val enlace = "https://naviris-enlace.studio-iris2026.workers.dev"
    const val verPrivadas = false
    fun iniciar(@Suppress("UNUSED_PARAMETER") ctx: Context) {}
}
