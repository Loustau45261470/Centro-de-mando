'use strict';
const { test, expect, idle, quieto, ss, ed, pc, nube, base, ve } = require('./support/nube-realista');
// T28: la caché quedó en una versión del otro equipo que llegó con un guardado en espera (ignorada, sin marcar como vista)
for (const caso of ['editar', 'alta', 'borrar']) test('cierre con la caché en una versión ajena no vista: ' + caso, async ({ cmPage: p }) => {
  test.setTimeout(60000);
  await base(p);
  await ed(p, "st.cardPayments.find(x=>x.id==='p1').amount=111");          // guardado en espera
  await pc(p, "st.cardPayments.push(P('w1',1))"); await p.waitForTimeout(300);  // llega el aviso: no se aplica
  await ss(p, '__sordo', '1');
  await pc(p, "st.cardPayments.push(P('w2',2))");                          // el otro equipo guarda otra vez; el aviso no llega
  await p.waitForTimeout(2600); await idle(p);
  expect(await nube(p)).toBe('p1:111,p2:200,w1:1,w2:2');
  await p.evaluate(() => localStorage.removeItem('_syncEvents'));
  const [c, fin] = { editar: ["st.cardPayments.find(x=>x.id==='p1').amount=222", 'p1:222,p2:200,w1:1,w2:2'],
    alta: ["st.cardPayments.push(P('p3',300))", 'p1:111,p2:200,p3:300,w1:1,w2:2'],
    borrar: ["st.cardPayments=st.cardPayments.filter(x=>x.id!=='p2')", 'p1:111,w1:1,w2:2'] }[caso];
  await ed(p, c); await p.evaluate(() => _fbFlush()); await idle(p);
  await quieto(p);
  expect(await nube(p)).toBe(fin); expect(await ve(p)).toBe(fin);
});
