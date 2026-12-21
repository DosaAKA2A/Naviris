package com.estudiodeiris.naviris

import android.app.Application

/** Lo mínimo al nacer el proceso: nada de disco ni de red aquí, que retrasaría la primera pantalla. */
class NavirisApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Servidores.iniciar(this)
        Llavero.iniciar(this)
        Privadas.iniciar(this)
        Archivos.iniciar(this)
        Avisos.iniciar(this)
        Enlace.iniciar(this)
    }
}
