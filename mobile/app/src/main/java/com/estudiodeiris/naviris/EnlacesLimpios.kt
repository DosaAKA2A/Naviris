package com.estudiodeiris.naviris

/**
 * Quita de las direcciones lo que solo sirve para seguirte (utm_…, fbclid, gclid…): al abrir
 * un enlace, al compartirlo y al enviarlo al ordenador. Lo demás de la dirección no se toca.
 */
object EnlacesLimpios {
    private val SIEMPRE = setOf(
        "fbclid", "gclid", "gclsrc", "dclid", "gbraid", "wbraid", "msclkid", "yclid", "ysclid", "twclid", "ttclid", "li_fat_id",
        "igshid", "mc_cid", "mc_eid", "mkt_tok", "_hsenc", "_hsmi", "__hssc", "__hstc", "__hsfp", "hsctatracking",
        "oly_anon_id", "oly_enc_id", "vero_id", "vero_conv", "wickedid", "rb_clickid", "s_cid", "ml_subscriber", "ml_subscriber_hash",
        "_openstat", "at_medium", "at_campaign", "fb_action_ids", "fb_action_types", "fb_source", "ga_source", "ga_medium",
        "ga_campaign", "ga_term", "ga_content", "epik", "srsltid", "irclickid", "irgwc", "sc_cid", "guce_referrer", "guce_referrer_sig"
    )
    private val PREFIJOS = listOf("utm_", "mtm_", "pk_", "hsa_", "stm_", "__cft__")
    /** Los que en otras webs significan otra cosa: solo se quitan en la suya. */
    private val POR_SITIO = mapOf(
        "youtube.com" to setOf("si", "pp", "feature"), "youtu.be" to setOf("si", "feature"),
        "instagram.com" to setOf("igsh", "ig_rid"), "x.com" to setOf("s", "t", "ref_src", "ref_url"), "twitter.com" to setOf("s", "t", "ref_src", "ref_url"),
        "spotify.com" to setOf("si", "nd", "context"), "tiktok.com" to setOf("_r", "_t", "is_from_webapp", "sender_device", "share_app_id", "share_link_id", "web_id"),
        "facebook.com" to setOf("__tn__", "mibextid", "rdid"), "linkedin.com" to setOf("trk", "trackingid", "lipi"),
        "aliexpress.com" to setOf("spm", "scm", "algo_pvid", "algo_exp_id", "pvid"), "reddit.com" to setOf("share_id", "rdt")
    )
    private fun esAmazon(h: String) = Regex("(^|\\.)amazon\\.[a-z.]{2,6}$").containsMatchIn(h)
    private val AMAZON = setOf("pd_rd_i", "pd_rd_r", "pd_rd_w", "pd_rd_wg", "pf_rd_p", "pf_rd_r", "pf_rd_s", "pf_rd_t", "pf_rd_i", "pf_rd_m", "ref_", "qid", "sr", "crid", "sprefix")

    fun limpia(url: String): String {
        val q = url.indexOf('?')
        if (q < 0 || !url.startsWith("http")) return url
        val almohadilla = url.indexOf('#', 0)
        if (almohadilla in 0 until q) return url
        val fin = if (almohadilla < 0) url.length else almohadilla
        val host = Protocolo.sitio(url).lowercase()
        val delSitio = POR_SITIO.entries.firstOrNull { host == it.key || host.endsWith("." + it.key) }?.value ?: if (esAmazon(host)) AMAZON else emptySet()
        val antes = url.substring(q + 1, fin).split('&')
        val quedan = antes.filter { p ->
            val k = p.substringBefore('=').lowercase()
            !(k in SIEMPRE || k in delSitio || PREFIJOS.any { k.startsWith(it) })
        }
        if (quedan.size == antes.size) return url
        return url.substring(0, q) + (if (quedan.isEmpty()) "" else "?" + quedan.joinToString("&")) + url.substring(fin)
    }
}

/** Qué direcciones http se prueban antes en https: las de internet, no las de tu casa. */
object HttpsPrimero {
    fun sube(url: String): Boolean {
        if (!url.startsWith("http://")) return false
        val a = url.substring(7).takeWhile { it != '/' && it != '?' && it != '#' }
        if (a.contains('@') || a.contains(':') && !a.endsWith(":80")) return false
        val h = a.substringBefore(':').lowercase()
        if (!h.contains('.') || h.startsWith("[") || h.all { it.isDigit() || it == '.' }) return false
        return listOf(".local", ".lan", ".home", ".internal", ".localhost", ".test", ".onion", ".arpa").none { h.endsWith(it) }
    }
}
