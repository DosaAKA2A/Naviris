/* Corre en cada página y cada marco de la ventana con Tor, antes que nada suyo (lo
   registra sesiones.js). Quita las piezas del navegador que hablan por su cuenta con la
   red o con aparatos: aquí no existen, como WebRTC en la ventana con Tor de Brave.
   Es la última capa, no la única: sin esto tampoco saldrían (ver modo.js).
   navigator.connection se queda: un Chrome la tiene, sus trabajadores la seguían
   enseñando y quitarla solo en la página es lo que cantaba. */
'use strict';
const { contextBridge } = require('electron');
try {
  contextBridge.executeInMainWorld({
    func: () => {
      const FUERA = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate', 'RTCIceTransport', 'RTCDtlsTransport', 'RTCSctpTransport', 'RTCCertificate', 'RTCRtpSender', 'RTCRtpReceiver', 'RTCRtpTransceiver', 'RTCStatsReport', 'RTCTrackEvent', 'RTCDTMFSender', 'RTCError', 'RTCErrorEvent', 'RTCDataChannelEvent', 'RTCPeerConnectionIceEvent', 'RTCPeerConnectionIceErrorEvent', 'RTCDTMFToneChangeEvent', 'RTCEncodedAudioFrame', 'RTCEncodedVideoFrame', 'RTCRtpScriptTransform',
        'WebTransport', 'WebTransportBidirectionalStream', 'WebTransportDatagramDuplexStream', 'WebTransportError', 'PresentationRequest', 'Presentation', 'PresentationAvailability', 'PresentationConnection', 'PresentationConnectionList', 'RemotePlayback', 'TCPSocket', 'UDPSocket', 'TCPServerSocket', 'IdentityCredential'];
      for (const n of FUERA) { try { delete window[n]; } catch { /* no estaba */ } }
      for (const n of ['bluetooth', 'usb', 'serial', 'hid', 'presentation', 'getBattery', 'joinAdInterestGroup', 'runAdAuction']) { try { delete Navigator.prototype[n]; } catch { /* no estaba */ } }
    }
  });
} catch { /* documentos sin mundo propio: quedan las demás capas */ }
