'use strict';
// ════════════════════════════════════════════════════════════════════════
// VIGILANTE, lado app: sube el libro de bajas de ESTE equipo a appdata/vigia_bajas_<equipo>, para que el vigilante de la
// nube (vigia-nube.js, en el cron) sepa qué desapareció a propósito. Va aparte del guardado: no toca S, nadie lo espera y
// ningún error sale de acá.
// ════════════════════════════════════════════════════════════════════════

const CMVigiaBajas = (() => {
  // Último libro que el servidor confirmó ('' = hay un envío sin confirmar; sin clave = nunca se subió, igual que vacío).
  const SUBIDO_K = '_vigiaSubido';
  let tid = null, envio = 0;

  function enviar() {
    tid = null;
    try {
      if (window._ventanaEspera || !_auth.currentUser) return;
      const b = _bajasLeer(), libro = JSON.stringify(b), previo = localStorage.getItem(SUBIDO_K);
      if (libro === (previo === null ? '{}' : previo)) return;
      const n = ++envio;
      localStorage.setItem(SUBIDO_K, '');   // si se corta acá, el próximo arranque lo vuelve a subir
      // set SIN merge: el documento se reemplaza entero, así una baja deshecha también sale.
      _db.collection('appdata').doc('vigia_bajas_' + _pushDeviceId()).set({ b, at: Date.now() })
        .then(() => { if (n === envio) localStorage.setItem(SUBIDO_K, libro); })
        .catch(() => {});   // queda sin confirmar: se reintenta al volver la señal o al arrancar
    } catch (e) {}
  }
  function subir(ms) { if (!tid) tid = setTimeout(enviar, ms || 0); }

  try {
    window.addEventListener('online', () => subir(1000));
    _auth.onAuthStateChanged(u => { if (u) setTimeout(enviar, 5000); });   // margen para que ventana-unica.js resuelva
  } catch (e) {}

  return { subir };
})();

window.CMVigiaBajas = CMVigiaBajas;
