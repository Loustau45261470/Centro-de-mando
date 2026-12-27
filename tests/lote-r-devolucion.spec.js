// Borrar «con devolución» una compra pagada desde dos cuentas, con una ya eliminada: lo de la cuenta que existe vuelve a ella y el resto queda a
// favor en la tarjeta, como dice el mensaje, y baja una sola vez el resumen siguiente. Con las funciones y la ventana reales. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');
const { ayudas } = require('./support/plata');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');

const propias = () => {
  const cuenta = (id, name, balance) => ({ id, name, type: 'bank', balance, currency: 'ARS' });
  const clon = o => JSON.parse(JSON.stringify(o));
  window.D = {
    // c1 = 400 en 2 cuotas y c0 = 300 en 3: diciembre (300) sale de «a»; enero (300), de «b».
    hasta: (pago, arranque, existe) => {
      const s = H.base({ accounts: [cuenta('a', 'Banco', 300), cuenta('b', 'Billetera', 300), cuenta('z', 'Otra', 5000)] });
      if (arranque) Object.assign(s.cards[0], { resetAt: Date.parse('2026-11-01T12:00:00Z'), resetDay: '2026-11-01' });
      const compra = (id, amount, installments, name) => ({ id, cardId: 'v', date: '2026-11-15', amount, mode: 'nowInst', installments, category: '', name });
      s.cardCharges = [compra('c1', 400, 2, 'Tele'), compra('c0', 300, 3, 'Otra compra')];
      const pagar = (mes, id) => {
        if (pago === 'Cuotas') { H.fecha(mes + '-28'); CMCuotas.toggle('c0', null); }
        if (pago !== 'a mano' && pago !== 'por adelantado') return;
        H.fecha(mes + (pago === 'a mano' ? '-28' : '-20'));
        openCardPaymentModal('v');
        document.getElementById('ccPayAmount').value = '300';
        document.getElementById('ccPayAccount').value = id;
        saveCardPayment();
      };
      return H.equipo(s, '2026-11-15', () => {
        cardsCatchUp();
        pagar('2026-11', 'a');
        H.fecha('2026-12-10'); cardsCatchUp();
        S.cards[0].payAccountId = 'b';
        pagar('2026-12', 'b');
        H.fecha('2027-01-10'); cardsCatchUp();
        S.cards[0].payAccountId = 'z';
        if (!existe) deleteAccount('a');
      });
    },
    // Borra c1 y toca «Vuelve a la cuenta» en la ventana. Devuelve el estado y el mensaje.
    borrar: s => {
      const antes = window.showToast;
      let t = '';
      window.showToast = x => { t = x; };
      const r = H.equipo(s, '2027-01-11', () => {
        deleteCardCharge('c1');
        const boton = document.getElementById('ccDelCuenta');
        if (!document.getElementById('modal-cc-borrar').classList.contains('open') || boton.style.display === 'none') throw new Error('sin la opción de devolver');
        boton.click();
      });
      window.showToast = antes;
      return { s: r, t };
    },
    // Compras nuevas de 500 (vence en febrero) y 700 (marzo).
    seguir: s => {
      const nueva = (id, date, amount) => S.cardCharges.push({ id, cardId: 'v', date, amount, mode: 'now1', category: '', name: id });
      const r = H.equipo(s, '2027-01-12', () => {
        nueva('n1', '2027-01-12', 500); H.fecha('2027-02-10'); cardsCatchUp();
        nueva('n2', '2027-02-15', 700); H.fecha('2027-03-10'); cardsCatchUp();
      });
      const cobra = mes => r.cardPayments.filter(p => p.key === `auto:v:2027-${mes}-10`).reduce((q, p) => q + p.amount, 0);
      S = clon(r);
      return { saldos: r.accounts.map(a => a.id + ' ' + a.balance).join(', '), febrero: cobra('02'), marzo: cobra('03'), usado: cardUsed(S.cards[0]), aviso: _ccChequeo(S.cards[0]) };
    },
  };
};
test.beforeEach(async ({ cmPage: p }) => { await p.evaluate(ayudas); await p.evaluate(propias); });

// A mano se devuelve primero el pago más nuevo: 300 vuelven a «b» y 100 (del pago de «a») quedan a favor.
const casos = { Cuotas: [200, 200], débito: [200, 200], 'a mano': [300, 100], 'por adelantado': [300, 100] };
for (const arranque of [false, true]) {
  for (const [pago, [vuelve, favor]] of Object.entries(casos)) {
    const con = `${pago}, ${arranque ? 'con' : 'sin'} arranque`;
    test(`una cuenta eliminada (${con}): lo que no puede volver queda a favor y se descuenta una vez`, async ({ cmPage: p }) => {
      const r = await p.evaluate(([pago, arranque]) => { const b = D.borrar(D.hasta(pago, arranque, false)); return { t: b.t, ...D.seguir(b.s) }; }, [pago, arranque]);
      expect(r).toEqual({
        t: `Compra borrada: $${vuelve} volvieron a tu cuenta y $${favor} quedaron a favor en la tarjeta`,
        saldos: `b ${vuelve}, z ${5000 - (600 - favor) - 700}`, febrero: 600 - favor, marzo: 700, usado: 0, aviso: '',
      });
    });
    test(`las dos cuentas existen (${con}): todo vuelve, como siempre`, async ({ cmPage: p }) => {
      const r = await p.evaluate(([pago, arranque]) => { const b = D.borrar(D.hasta(pago, arranque, true)); return { t: b.t, favor: b.s.cardPayments.some(x => x.favor), ...D.seguir(b.s) }; }, [pago, arranque]);
      expect(r).toEqual({
        t: 'Compra borrada: $400 volvieron a tu cuenta', favor: false,
        saldos: vuelve === 200 ? 'a 200, b 200, z 3700' : 'a 100, b 300, z 3700', febrero: 600, marzo: 700, usado: 0, aviso: '',
      });
    });
  }
}

for (const otro of ['anota un gasto', 'borra la misma compra']) {
  test(`dos equipos: uno la borra con devolución y el otro ${otro}: queda a favor una sola vez, en los dos órdenes`, async ({ cmPage: p }) => {
    const r = await p.evaluate(otro => {
      const base = D.hasta('débito', false, false), A = D.borrar(base).s;
      const anotar = () => {
        S.transactions.unshift({ id: 'g', date: '2027-01-11', name: 'Café', type: 'expense', amount: 10, currency: 'ARS', accountId: 'z', category: '' });
        S.accounts.find(a => a.id === 'z').balance -= 10;
      };
      const B = otro === 'anota un gasto' ? H.equipo(base, '2027-01-11', anotar) : D.borrar(base).s;
      const m = H.dos(base, A, B);
      return m.concat(H.dos(base, m[0], A), H.dos(base, m[1], B)).map(D.seguir);
    }, otro);
    r.forEach(x => expect(x).toEqual({ saldos: `b 200, z ${otro === 'anota un gasto' ? 3890 : 3900}`, febrero: 400, marzo: 700, usado: 0, aviso: '' }));
  });
}
