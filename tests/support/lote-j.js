// Lote J (dos equipos): llega() simula que lo del otro equipo entra mientras acá hay algo abierto. Igual que en sesion-series-id.spec.js.
'use strict';
const llega = (page, cambio, extra) => page.evaluate(([f, x]) => {
  clearTimeout(_fbSaveTid); window._fbSave = () => {};
  const o = JSON.parse(JSON.stringify(S)); (0, eval)('(' + f + ')')(o, x); _applyRemoteState(JSON.stringify(o), Date.now());
}, [String(cambio), extra === undefined ? null : extra]);
// Junta los avisos que muestra la app.
const avisos = (page) => page.evaluate(() => { window.__t = []; const o = showToast; window.showToast = (m, ...r) => { __t.push(m); return o(m, ...r); }; });
const dichos = (page) => page.evaluate(() => __t.join(' | '));
module.exports = { llega, avisos, dichos };
