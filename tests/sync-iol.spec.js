// Cuenta «Efectivo IOL» creada por el sync de cartera en dos equipos antes de sincronizar. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const VIEJA = '2026-12-25T10:00:00Z';
const NUEVA = '2026-12-25T15:00:00Z';

function ayudas() {
  const clon = o => JSON.parse(JSON.stringify(o));
  window._syncEv = () => {}; window.showToast = () => {};
  const H = { clon };
  const poner = e => { S.accounts = clon(e.accounts); S.nwHistory = clon(e.nwHistory); S.accountHistory = clon(e.accountHistory); };
  const foto = () => clon({ accounts: S.accounts, nwHistory: S.nwHistory, accountHistory: S.accountHistory });
  H.base = extra => ({ accounts: [{ id: 'u', name: 'Ualá', type: 'bank', balance: 300, currency: 'ARS' }].concat(extra || []), nwHistory: [], accountHistory: [] });
  // Un equipo: parte de `estado` y recibe la respuesta de cartera.
  H.leer = (estado, efectivo, gen) => { poner(estado); syncCuentasDesdeCartera({ efectivoARS: efectivo }, gen); return foto(); };
  H.combinar = (base, local, nube) => _mergeStates(clon(base), clon(local), clon(nube));
  H.iol = e => e.accounts.filter(a => a.fuente === 'cartera:efectivo');
  H.patrimonio = e => { poner(e); return calcNetWorth(); };
  H.ver = e => ({ cuentas: H.iol(e).length, saldos: H.iol(e).map(a => a.balance), patrimonio: H.patrimonio(e) });
  window.H = H;
}
const correr = async (p, fn, arg) => { await p.evaluate(ayudas); return p.evaluate(fn, arg); };

test('los dos la crean antes de sincronizar: queda una sola y se cuenta una vez', async ({ cmPage: p }) => {
  const r = await correr(p, ([vieja, nueva]) => {
    const b = H.base(), x = H.leer(b, 1000, vieja), y = H.leer(b, 1500, nueva);
    return [H.combinar(b, x, y), H.combinar(b, y, x)].map(m => {
      const v = H.ver(m);
      return { cuentas: v.cuentas, unaVez: v.patrimonio === 300 + v.saldos[0] };
    });
  }, [VIEJA, NUEVA]);
  expect(r).toEqual([{ cuentas: 1, unaVez: true }, { cuentas: 1, unaVez: true }]);
});

// PENDIENTE (app.js, _saldosCombinar): sin la cuenta en el ancestro gana la nube, aunque su lectura sea más vieja.
// La próxima lectura de cartera lo corrige. Cuando se arregle app.js, sacar el test.fail.
test('los dos la crean: queda el saldo de la lectura más nueva', async ({ cmPage: p }) => {
  test.fail();
  const r = await correr(p, ([vieja, nueva]) => {
    const b = H.base(), x = H.leer(b, 1000, vieja), y = H.leer(b, 1500, nueva);
    return [H.combinar(b, x, y), H.combinar(b, y, x)].map(m => H.ver(m));
  }, [VIEJA, NUEVA]);
  const esperado = { cuentas: 1, saldos: [1500], patrimonio: 1800 };
  expect(r).toEqual([esperado, esperado]);
});

test('volver a combinar no cambia nada y la lectura siguiente deja el saldo nuevo', async ({ cmPage: p }) => {
  const r = await correr(p, ([vieja, nueva]) => {
    const b = H.base(), x = H.leer(b, 1000, vieja), y = H.leer(b, 1500, nueva);
    const m = H.combinar(b, y, x);   // la nube tenía la lectura vieja
    const otra = [H.combinar(b, y, m), H.combinar(m, m, m), H.combinar(b, m, m)].map(o => H.ver(o));
    return { m: H.ver(m), otra, despues: H.ver(H.leer(m, 1500, nueva)) };
  }, [VIEJA, NUEVA]);
  r.otra.forEach(o => expect(o).toEqual(r.m));
  expect(r.despues).toEqual({ cuentas: 1, saldos: [1500], patrimonio: 1800 });
});

test('un equipo ya la tiene (sincronizada o recién creada) y el otro no: queda una', async ({ cmPage: p }) => {
  const r = await correr(p, ([vieja, nueva]) => {
    const b = H.base(), con = H.leer(b, 1000, vieja), sin = H.clon(b);
    const conVieja = H.base([{ id: 'idviejo', name: 'Efectivo IOL', type: 'invest', balance: 900, currency: 'ARS', fuente: 'cartera:efectivo', carteraGen: vieja }]);
    const releida = H.leer(conVieja, 1500, nueva);
    return {
      nueva: [H.combinar(b, con, sin), H.combinar(b, sin, con)].map(m => H.ver(m)),
      vieja: [H.combinar(conVieja, releida, conVieja), H.combinar(conVieja, conVieja, releida)].map(m => ({ ...H.ver(m), id: H.iol(m)[0].id })),
    };
  }, [VIEJA, NUEVA]);
  r.nueva.forEach(v => expect(v).toEqual({ cuentas: 1, saldos: [1000], patrimonio: 1300 }));
  r.vieja.forEach(v => expect(v).toEqual({ cuentas: 1, saldos: [1500], patrimonio: 1800, id: 'idviejo' }));
});

test('borrada por el usuario y recreada en los dos: queda una', async ({ cmPage: p }) => {
  const r = await correr(p, ([vieja, nueva]) => {
    const vacio = H.base(), con = H.leer(vacio, 1000, vieja);
    const borrar = e => Object.assign(H.clon(e), { accounts: e.accounts.filter(a => a.fuente !== 'cartera:efectivo') });
    // El borrado ya estaba sincronizado: los dos la recrean.
    const sin = borrar(con), x = H.leer(sin, 1000, vieja), y = H.leer(sin, 1500, nueva);
    // Uno la borra y la recrea sin sincronizar mientras el otro la actualiza.
    const recreada = H.leer(borrar(con), 1500, nueva), actualizada = H.leer(con, 1200, nueva);
    return [H.combinar(sin, x, y), H.combinar(sin, y, x), H.combinar(con, recreada, actualizada), H.combinar(con, actualizada, recreada)].map(m => H.ver(m).cuentas);
  }, [VIEJA, NUEVA]);
  expect(r).toEqual([1, 1, 1, 1]);
});

test('los dos la tienen y leen montos distintos: queda la lectura más nueva, sin sumar', async ({ cmPage: p }) => {
  const r = await correr(p, ([vieja, nueva]) => {
    const b = H.base([{ id: 'idviejo', name: 'Efectivo IOL', type: 'invest', balance: 900, currency: 'ARS', fuente: 'cartera:efectivo', carteraGen: '2026-12-24T15:00:00Z' }]);
    const x = H.leer(b, 1000, vieja), y = H.leer(b, 1500, nueva);
    return [H.combinar(b, x, y), H.combinar(b, y, x)].map(m => H.ver(m));
  }, [VIEJA, NUEVA]);
  r.forEach(v => expect(v).toEqual({ cuentas: 1, saldos: [1500], patrimonio: 1800 }));
});

// PENDIENTE (app.js): un equipo con la versión anterior la crea con id al azar y el otro todavía no la recibió.
test('creada con id viejo en un equipo y sin recibir en el otro: queda una', async ({ cmPage: p }) => {
  test.fail();
  const r = await correr(p, ([vieja, nueva]) => {
    const b = H.base();
    const anterior = H.base([{ id: 'idazar', name: 'Efectivo IOL', type: 'invest', balance: 1000, currency: 'ARS', fuente: 'cartera:efectivo', carteraGen: vieja }]);
    return H.ver(H.combinar(b, H.leer(b, 1500, nueva), anterior)).cuentas;
  }, [VIEJA, NUEVA]);
  expect(r).toBe(1);
});
