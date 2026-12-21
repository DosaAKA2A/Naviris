package com.estudiodeiris.naviris

import android.graphics.Bitmap
import android.net.Uri
import android.os.SystemClock
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * Qué suena en cada pestaña y cómo manejarlo. Cada documento (también los reproductores
 * metidos en un marco) avisa cuando algo cambia: no hay que ir preguntando a la página.
 * De aquí salen los controles de la notificación, el minireproductor y el mando a distancia.
 *
 * Una web solo puede contar cómo va SU video; lo que manda se recorta y se trata como texto.
 */
class Medio(val web: WebView, private val marco: JavaScriptReplyProxy) {
    var titulo = ""; var artista = ""; var arte = ""
    var pos = 0.0; var dur = 0.0; var vol = 1.0
    var pausa = true; var mudo = false
    var ancho = 0; var alto = 0
    /** Ya sonó con volumen alguna vez: los videos mudos de adorno no cuentan. */
    var sono = false
    var medido = 0L
    var toco = 0L

    fun ahora(): Double {
        val p = if (pausa) pos else pos + (SystemClock.elapsedRealtime() - medido) / 1000.0
        return if (dur > 0) p.coerceIn(0.0, dur) else p
    }

    /** a = play, pausa, salta (±s), ir (s), vol (0-1), mudo (sí/no). */
    fun manda(a: String, v: Any? = null) {
        try { marco.postMessage(JSONObject().put("a", a).put("v", v ?: JSONObject.NULL).toString()) } catch (e: Exception) { /* ese documento ya no está */ }
    }

    val suena get() = !pausa && !mudo && vol > 0
    /** Avisos sonoros de un segundo no son «algo sonando». */
    val vale get() = sono && (dur <= 0 || dur >= 8)
}

object Medios {
    val sirve by lazy {
        WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
    }
    private val porWeb = HashMap<WebView, LinkedHashMap<JavaScriptReplyProxy, Medio>>()
    /** Se llama (hilo principal) cuando cambia algo de lo que suena en esa pestaña. */
    var alCambiar: ((WebView, Medio?) -> Unit)? = null

    fun poner(w: WebView) {
        if (!sirve) return
        try {
            WebViewCompat.addWebMessageListener(w, "NavirisMedio", setOf("*")) { v, m, _, _, marco -> llega(v, m, marco) }
            WebViewCompat.addDocumentStartJavaScript(w, JS, setOf("*"))
        } catch (e: Exception) { /* WebView sin soporte: esa pestaña va sin mando */ }
    }

    private fun llega(w: WebView, m: WebMessageCompat, marco: JavaScriptReplyProxy) {
        val t = m.data ?: return
        if (t.length > 6000) return
        val o = try { JSONObject(t) } catch (e: Exception) { return }
        val lista = porWeb.getOrPut(w) { LinkedHashMap() }
        if (o.optBoolean("fin")) { if (lista.remove(marco) != null) alCambiar?.invoke(w, de(w)); return }
        if (lista.size > 12 && marco !in lista) lista.remove(lista.keys.first())
        val x = lista.getOrPut(marco) { Medio(w, marco) }
        x.titulo = Protocolo.corto(o.opt("t"), 200); x.artista = Protocolo.corto(o.opt("ar"), 100)
        x.arte = o.optString("im").takeIf { it.startsWith("https://") && it.length < 2000 } ?: ""
        x.pos = Protocolo.posicion(o, "p"); x.dur = Protocolo.posicion(o, "d")
        x.vol = o.optDouble("v", 1.0).let { if (it.isNaN()) 1.0 else it.coerceIn(0.0, 1.0) }
        x.pausa = o.optBoolean("z", true); x.mudo = o.optBoolean("m")
        x.ancho = o.optInt("w").coerceIn(0, 10000); x.alto = o.optInt("h").coerceIn(0, 10000)
        x.medido = SystemClock.elapsedRealtime(); if (!x.pausa) x.toco = x.medido
        if (x.suena) x.sono = true
        alCambiar?.invoke(w, de(w))
    }

    /** Lo que manda en esa pestaña: lo que suena; si no, lo último que sonó. */
    fun de(w: WebView?): Medio? = w?.let { porWeb[it] }?.values?.let { l ->
        l.filter { it.vale }.maxWithOrNull(compareBy<Medio> { it.suena }.thenBy { !it.pausa }.thenBy { it.toco })
    }

    /** El video que se ve en esa pestaña y no está parado (también los mudos), para el minireproductor. */
    fun video(w: WebView?): Medio? = w?.let { porWeb[it] }?.values?.filter { !it.pausa && it.ancho > 0 }?.maxByOrNull { it.toco }

    /** Cualquiera, aunque aún no haya sonado (para poner en su segundo un video que acaba de abrirse). */
    fun alguno(w: WebView?): Medio? = w?.let { porWeb[it] }?.values?.maxWithOrNull(compareBy<Medio> { it.dur > 60 }.thenBy { it.ancho * it.alto }.thenBy { it.toco })

    fun suena(w: WebView) = porWeb[w]?.values?.any { it.suena } == true

    fun olvida(w: WebView) { if (porWeb.remove(w)?.isNotEmpty() == true) alCambiar?.invoke(w, null) }

    /* En cada documento, antes que nada. Sigue a todos los <video> y <audio> (también los que
       la web crea sin ponerlos en la página) y cuenta cómo va el que manda. Entre aviso y aviso
       la posición la calcula la app: no se mandan los «timeupdate». */
    private const val JS = """(function(){try{
var P=window.NavirisMedio;if(!P||window.__navM)return;Object.defineProperty(window,'__navM',{value:1});
var L=[],A=null,U='',T=0,D=document,E=HTMLMediaElement.prototype;
function pon(m){if(L.indexOf(m)<0){L.push(m);if(L.length>30)L.shift();EV.forEach(function(e){m.addEventListener(e,oye,{passive:true})})}}
var EV=['play','playing','pause','ended','seeked','volumechange','durationchange','emptied','waiting','ratechange','resize'];
function area(m){return m.videoWidth?m.clientWidth*m.clientHeight:0}
function oye(e){var m=e.currentTarget||e.target;if((e.type==='play'||e.type==='playing')&&(!A||A===m||A.paused||A.muted||(!m.muted&&area(m)>=area(A))))A=m;else if(!A)A=m;if(m===A)luego()}
function luego(){if(!T)T=setTimeout(di,120)}
function n(x){return isFinite(x)&&x>0?Math.round(x*100)/100:0}
function di(){T=0;var m=A;if(!m)return;
if(!m.currentSrc&&!m.srcObject&&m.readyState===0){if(U!=='x'){U='x';P.postMessage('{"fin":true}')}A=null;return}
var g=navigator.mediaSession&&navigator.mediaSession.metadata,im='';
if(g&&g.artwork&&g.artwork.length)im=g.artwork[g.artwork.length-1].src;
if(!im){var o=D.querySelector('meta[property="og:image"]');im=(o&&o.content)||m.poster||''}
var s=JSON.stringify({t:String((g&&g.title)||(window.top===window?D.title:'')||'').slice(0,200),ar:String((g&&g.artist)||'').slice(0,100),im:im.slice(0,2000),
p:n(m.currentTime),d:n(m.duration),v:m.volume,z:m.paused||m.ended||m.readyState<3&&!m.currentTime,m:m.muted,w:m.videoWidth|0,h:m.videoHeight|0});
if(s!==U){U=s;P.postMessage(s)}}
['play','playing','volumechange','loadedmetadata'].forEach(function(e){D.addEventListener(e,function(x){var m=x.target;if(m&&m.tagName&&/^(VIDEO|AUDIO)$/.test(m.tagName)){var y=L.indexOf(m)<0;pon(m);if(y&&!m.paused)oye({type:'play',target:m});else if(!A||A.paused&&area(m)>area(A)){A=m;luego()}}},{capture:true,passive:true})});
var pl=E.play;E.play=function(){pon(this);return pl.apply(this,arguments)};
P.onmessage=function(e){try{var o=JSON.parse(e.data),m=A,v=o.v;if(!m)return;
if(o.a==='play')pl.call(m);else if(o.a==='pausa')m.pause();
else if(o.a==='salta'||o.a==='ir'){var t=o.a==='ir'?v:m.currentTime+v;if(isFinite(m.duration))t=Math.min(t,m.duration-.2);m.currentTime=Math.max(0,t)}
else if(o.a==='vol'){m.volume=Math.min(1,Math.max(0,v));if(v>0)m.muted=false}
else if(o.a==='mudo')m.muted=!!v;
luego()}catch(x){}};
setInterval(function(){if(A&&!A.paused)di()},15000);
addEventListener('pagehide',function(){try{P.postMessage('{"fin":true}')}catch(x){}});
addEventListener('pageshow',function(e){if(e.persisted){U='';luego()}});
}catch(e){}})();"""
}
