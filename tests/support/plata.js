// Ayudas de las pruebas de plata con dos equipos: corre funciones reales de la app sobre copias del estado. Se inyecta en la página.
'use strict';
function ayudas() {
  const clon = o => JSON.parse(JSON.stringify(o));
  window._syncEv = () => {}; window.showToast = () => {}; window.confirm = () => true;
  window.saveState = () => {}; window.renderFinanzasTab = () => {}; window.snapshotNW = () => {};
  let hoy = '2026-11-20'; window.getActiveDate = () => hoy;
  const H = {};
  H.base = extra => Object.assign({
    accounts: [{ id: 'a', name: 'Banco', type: 'bank', balance: 1000, currency: 'ARS' }],
    cards: [{ id: 'v', name: 'Visa', limit: 1000000, closeDay: 27, dueDay: 10, openingUsed: 0, payAccountId: 'a' }],
    cardCharges: [], cardDues: [], cardPayments: [], transactions: [], moves: [], repartos: [], coverCollections: [], txnCategories: {}, ccSetAtRepair1: true,
  }, extra);
  // Un equipo: parte de `estado`, con su fecha, hace `accion` y devuelve su copia.
  H.equipo = (estado, fecha, accion) => { S = clon(estado); hoy = fecha; accion(); return clon(S); };
  H.dos = (base, a, b) => [_mergeStates(clon(base), clon(a), clon(b)), _mergeStates(clon(base), clon(b), clon(a))];
  H.saldo = s => s.accounts.find(x => x.id === 'a').balance;
  H.resumen = s => ({ saldos: Object.fromEntries(s.accounts.map(a => [a.id, a.balance])), pagos: s.cardPayments.map(x => x.key + ' ' + x.amount).sort(), movs: s.transactions.map(t => t.id + ' ' + t.amount).sort() });
  H.pagarResumen = monto => () => {
    openCardPaymentModal('v');
    document.getElementById('ccPayAmount').value = String(monto);
    document.getElementById('ccPayAccount').value = 'a';
    saveCardPayment();
  };
  H.fecha = f => { hoy = f; };
  window.H = H;
}
module.exports = { ayudas };
