// Lo que la combinación no pudo conservar se avisa aunque se haya combinado al cerrar la app: sale al abrir, una sola vez. Datos inventados.
'use strict';
const { test, expect, idle, quieto, abrir, ed, pc, base } = require('./support/nube-realista');
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');
const TXT = '«Seguro»: quedó repartido en 6 meses por $88.000. En el otro equipo le habías puesto $90.000.';
const estado = p => p.evaluate(() => JSON.parse(localStorage.getItem('_avisosCombinar') || '[]').map(a => [a.txt, !!a.visto]));

// Este equipo reparte; el otro cambia el monto y llega con el guardado en espera; se combina al ocultar la app (_fbFlush).
async function combinarAlCerrar(p) {
  test.setTimeout(90000);
  await base(p);
  await ed(p, "st.transactions.unshift({id:'g1',date:'2026-12-03',name:'Seguro',type:'expense',amount:88000,currency:'ARS',accountId:'acc-main',category:''}); st.accounts.find(a=>a.id==='acc-main').balance-=88000;");
  await quieto(p);
  const saldo = await p.evaluate(() => S.accounts.find(a => a.id === 'acc-main').balance);
  await p.evaluate(() => {
    const t = S.transactions.find(x => x.id === 'g1'); S.transactions = S.transactions.filter(x => x !== t); S.accounts.find(a => a.id === 'acc-main').balance += t.amount;
    _repCreate({ date: t.date, name: t.name, amount: t.amount, accountId: t.accountId, category: '', desde: '2026-12', meses: 6, vieneDe: ['g1'] }); saveState();
  });
  await pc(p, "const t=st.transactions.find(x=>x.id==='g1'); t.amount=90000; st.accounts.find(a=>a.id==='acc-main').balance-=2000;");
  await p.waitForTimeout(300);
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); _fbFlush(); });
  await idle(p);
  const r = await p.evaluate(() => ({ saldo: S.accounts.find(a => a.id === 'acc-main').balance, rep: S.repartos.filter(r => r.name === 'Seguro').map(r => r.amount), original: S.transactions.some(t => t.id === 'g1') }));
  expect(r).toEqual({ saldo, rep: [88000], original: false });
}

test('combinado al cerrar: el aviso sale al abrir, una sola vez, y queda en el diagnóstico', async ({ cmPage: p }) => {
  await combinarAlCerrar(p);
  expect(await estado(p)).toEqual([[TXT, false]]);
  await expect(p.locator('#toast')).not.toContainText(TXT);
  await abrir(p);
  await expect(p.locator('#toast')).toContainText(TXT);
  await expect.poll(() => estado(p), { timeout: 10000 }).toEqual([[TXT, true]]);
  const ev = await p.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents')).filter(e => e.tipo === 'dato-descartado'));
  expect(ev).toHaveLength(1); expect(ev[0].campos).toEqual(['amount']); expect(JSON.stringify(ev)).not.toMatch(/90000|Seguro/);   // el diagnóstico se copia y se pega: sin montos ni nombres
  await abrir(p); await p.waitForTimeout(1500);
  await expect(p.locator('#toast')).not.toContainText(TXT);
});

test('si la app se cierra apenas sale el aviso, vuelve a salir al abrir', async ({ cmPage: p }) => {
  await combinarAlCerrar(p);
  await abrir(p, 0);
  await expect(p.locator('#toast')).toContainText(TXT);
  await abrir(p, 0);
  await expect(p.locator('#toast')).toContainText(TXT);
});
