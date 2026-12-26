// Plata al combinar dos equipos, cruces de fondos, presupuesto y tarjeta (T106-T108, T110-T112). Siempre en los dos órdenes y
// contra lo que da un solo equipo. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');
const correr = async (p, fn) => { await p.evaluate(ayudas); return p.evaluate(fn); };

// ── T110: «no cumplido» de un fondo anotado por un equipo atrasado ──
const conFondo = () => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);   // pfCatchUp usa el reloj real
  const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const dias = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${mes}-${String(i + 1).padStart(2, '0')}`, 'done']));
  const base = H.base({ purchaseFunds: [{ id: 'f1', name: 'Viaje', monthlyAmount: 100, accountId: 'a', createdMonth: mes, condition: { type: 'habito', section: 'salud', habitId: 'h1', threshold: 50 } }],
    purchaseFundLog: {}, purchaseFundSpends: [], habitTrackers: { salud: [{ id: 'h1', name: 'Gym', days: dias(3) }] } });
  const marcar = () => { S.habitTrackers.salud[0].days = dias(28); };
  const ver = s => ({ saldo: H.saldo(s), log: s.purchaseFundLog.f1 && s.purchaseFundLog.f1[mes], movs: s.transactions.length });
  return { base, mes, marcar, ver };
};
test.describe('fondos', () => {
  test.beforeEach(async ({ cmPage: p }) => { await p.evaluate(ayudas); await p.evaluate(`window.conFondo = ${conFondo.toString()}`); });

  test('T110: el equipo atrasado anota «no cumplido» y el que tiene las marcas acredita: queda acreditado', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const { base, marcar, ver } = conFondo();
      const A = H.equipo(base, '2026-12-10', () => { marcar(); pfCatchUp(); }), B = H.equipo(base, '2026-12-10', pfCatchUp);
      return { uno: ver(A), atrasado: ver(B), dos: H.dos(base, A, B).map(ver) };
    });
    expect(r.atrasado.log).toEqual({ credited: 0, met: false });
    expect(r.uno.saldo).toBe(900);
    r.dos.forEach(x => expect(x).toEqual(r.uno));
  });

  test('T110: un equipo marca los días y no abre el fondo, el otro anota «no cumplido»: se vuelve a evaluar', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const { base, marcar, ver } = conFondo();
      const A = H.equipo(base, '2026-12-10', marcar), B = H.equipo(base, '2026-12-10', pfCatchUp);
      return { uno: ver(H.equipo(A, '2026-12-10', pfCatchUp)), dos: H.dos(base, A, B).map(ver) };
    });
    r.dos.forEach(x => expect(x).toEqual(r.uno));
  });

  test('T110: lo que la persona forzó o anuló a mano no se reevalúa', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      const { base, mes, marcar, ver } = conFondo();
      const atrasado = H.equipo(base, '2026-12-10', pfCatchUp);
      const forzado = H.equipo(base, '2026-12-10', () => { pfCatchUp(); pfForceCredit('f1', mes); });
      const anulado = H.equipo(base, '2026-12-10', () => { marcar(); pfCatchUp(); pfCancelCredit('f1', mes); });
      const auto = H.equipo(base, '2026-12-10', () => { marcar(); pfCatchUp(); });
      return { forzado: H.dos(base, forzado, atrasado).map(ver), anulado: H.dos(base, anulado, auto).map(ver) };
    });
    r.forzado.forEach(x => expect([x.saldo, x.log.manual, x.movs]).toEqual([900, true, 1]));
    r.anulado.forEach(x => expect([x.saldo, x.log.manual, x.log.credited, x.movs]).toEqual([1000, true, 0, 0]));
  });
});
