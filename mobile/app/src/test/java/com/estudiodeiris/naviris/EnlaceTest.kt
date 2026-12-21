package com.estudiodeiris.naviris

import org.junit.Assert.*
import org.junit.Test

/** Lo que se puede comprobar sin móvil: ./gradlew testDebugUnitTest */
class EnlaceTest {
    private val clave = ByteArray(32) { it.toByte() }
    // Hecho con el crypto de Node, el mismo que usa el escritorio
    private val deNode = "BwcHBwcHBwcHBwcHdEjNflUto5G+6XyirHOMuZt+3hZLRuB13lnCaSS/8aoFOb0bqNW9kNiQBfQYA2UKcJQ="

    @Test fun abreLoQueCifraElEscritorio() = assertEquals("Señal ✓ añ", CifradoEnlace.abre(clave, "pc-1", "msg", deNode)!!.getString("x"))
    @Test fun cifraIgualQueElEscritorio() = assertEquals(deNode, CifradoEnlace.cifra(clave, "pc-1", "msg", "{\"k\":\"texto\",\"x\":\"Señal ✓ añ\"}", ByteArray(12) { 7 }))
    @Test fun noAbreLoTocado() {
        assertNull(CifradoEnlace.abre(clave, "otro", "msg", deNode))
        assertNull(CifradoEnlace.abre(clave, "pc-1", "estado", deNode))
        assertNull(CifradoEnlace.abre(ByteArray(32), "pc-1", "msg", deNode))
        assertNull(CifradoEnlace.abre(clave, "pc-1", "msg", deNode.replaceRange(30, 31, if (deNode[30] == 'A') "B" else "A")))
        assertNull(CifradoEnlace.abre(clave, "pc-1", "msg", "AAAA")); assertNull(CifradoEnlace.abre(clave, "pc-1", "msg", null))
    }

    @Test fun codigoDelQr() {
        val c = "0123456789abcdef0123456789abcdef"; val k = "A".repeat(43)
        assertEquals(c, Vinculo.lee(" naviris://vincular?c=$c&k=$k ")!!.codigo)
        for (malo in listOf(null, "", "https://vincular?c=$c&k=$k", "naviris://vincular?c=$c", "naviris://vincular?c=${c}0&k=$k", "naviris://vincular?c=$c&k=$k&x=1")) assertNull(malo, Vinculo.lee(malo))
    }

    @Test fun soloWebs() {
        assertTrue(Protocolo.esWeb("https://a.es/x?y#z"))
        for (malo in listOf("javascript:alert(1)", "file:///data", "intent://x", "https://", "naviris://vincular", "https://a b.es")) assertFalse(malo, Protocolo.esWeb(malo))
    }

    @Test fun nombresDeArchivo() {
        for (malo in listOf("../../a.txt", "C:\\x\\a.txt", "a/b.txt", "..", "", ".oculto", "foto\u202Egpj.exe", "x".repeat(400) + ".pdf")) {
            val n = Protocolo.nombreLimpio(malo)
            assertTrue("$malo -> $n", n.isNotBlank() && n.length <= 200 && !n.startsWith(".") && n.none { it in "/\\:*?\"<>|\u202E" || it < ' ' })
        }
        assertEquals("informe 2026.pdf", Protocolo.nombreLimpio("informe 2026.pdf"))
    }

    @Test fun enlacesLimpios() {
        assertEquals("https://a.es/p?id=7#s", EnlacesLimpios.limpia("https://a.es/p?utm_source=x&id=7&fbclid=9#s"))
        assertEquals("https://a.es/p", EnlacesLimpios.limpia("https://a.es/p?gclid=9"))
        assertEquals("https://youtu.be/abc?t=30", EnlacesLimpios.limpia("https://youtu.be/abc?si=zz&t=30"))
        assertEquals("https://a.es/?si=1&t=2", EnlacesLimpios.limpia("https://a.es/?si=1&t=2"))
    }

    @Test fun httpsPrimero() {
        assertTrue(HttpsPrimero.sube("http://example.com/x"))
        for (casa in listOf("https://example.com", "http://192.168.1.1/", "http://router.local", "http://localhost:3000", "http://a.com:8080/", "http://u@a.com")) assertFalse(casa, HttpsPrimero.sube(casa))
    }

    @Test fun peligrosEnAscii() { assertEquals("xn--discrd-zxa.com", Peligros.normaliza("Discörd.com.")); assertEquals("", Peligros.normaliza("no vale")) }
}
