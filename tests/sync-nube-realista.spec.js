// Arranques sin señal, cachés viejas y lecturas engañosas contra una nube simulada realista (casos de la verificación ciega del 24/12/2026).
'use strict';
const { test, expect, abrir, quieto, ed, pc, nube, ve, ss, senal, evs, base, cacheVieja, idle } = require('./support/nube-realista');
test.describe.configure({ timeout: 150000 });
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');
const log = async (t, p, x) => console.log('[' + t + '] nube=' + await nube(p) + ' | ve=' + await ve(p) + (x ? ' | ' + x : '') + '\n    ' + await evs(p));
const fin = async (p, t, esp) => { await log(t, p); expect.soft(await nube(p), 'nube').toBe(esp); expect.soft(await ve(p), 'pantalla').toBe(esp); };
const ALTA = "st.cardPayments.push(P('n'+a,a))";
test('S0 control: la simulacion guarda y la caché queda vieja', async ({ cmPage: p }) => {
  await cacheVieja(p); const c = await p.evaluate(async () => JSON.parse(await _docStateRaw(JSON.parse(sessionStorage.getItem('__cac')))).cardPayments.map(x => x.id).join());
  expect(c).toBe('p1,p2'); await fin(p, 'S0', 'p1:100,p2:200,p3:300');
});
for (const pc1 of [0, 1]) for (const pend of [0, 1]) for (const ms of [0, 2000, 4000]) test(`C1 recarga pc=${pc1} pend=${pend} cierre=${ms}`, async ({ cmPage: p }) => {
  await cacheVieja(p); let e = ['p1:100', 'p2:777', 'n9:9'];
  if (pend) { await senal(p, false); await ed(p, ALTA, 5); e.push('n5:5'); }
  if (pc1) { await pc(p, "st.cardPayments.push(P('w1',1))"); e.push('w1:1'); }
  await ss(p, '__red', 'no'); await abrir(p); const v = await ve(p); expect.soft(v, 'arranque sin señal').toBe('p1:100,p2:200,p3:300'.replace(/^/, pend ? 'n5:5,' : ''));
  await ed(p, "st.cardPayments=st.cardPayments.filter(x=>x.id!=='p3');st.cardPayments.find(x=>x.id==='p2').amount=777;st.cardPayments.push(P('n9',9))"); await p.waitForTimeout(ms);
  await abrir(p, 100); await abrir(p, 2700); expect.soft((await ve(p)), 'tras 2 arranques').toContain('p2:777');
  await ss(p, '__red', ''); await ss(p, '__sordo', null); await abrir(p); await quieto(p); await fin(p, `C1 pc${pc1} pend${pend} ${ms}`, e.sort().join());
});
for (const pc1 of [0, 1]) for (const edita of [0, 1]) test(`C1b/C6 vuelve la señal sin recargar pc=${pc1} edita=${edita}`, async ({ cmPage: p }) => {
  await cacheVieja(p); await ss(p, '__red', 'no'); await abrir(p, 600); const e = ['p1:100', 'p2:200']; if (!edita) e.push('p3:300');
  expect.soft(await ve(p)).toBe('p1:100,p2:200,p3:300');
  if (edita) { await ed(p, "st.cardPayments=st.cardPayments.filter(x=>x.id!=='p3');st.cardPayments.push(P('n1',1))"); await p.waitForTimeout(2600); e.push('n1:1'); }
  if (pc1) { await pc(p, "st.cardPayments.push(P('w1',1))"); e.push('w1:1'); }
  await ss(p, '__sordo', null); await senal(p, true); await quieto(p); await fin(p, `C1b pc${pc1} ed${edita}`, e.sort().join());
  await pc(p, "st.cardPayments.push(P('w2',2))"); e.push('w2:2'); await p.waitForTimeout(500); await fin(p, 'C6 onSnapshot', e.sort().join());
  await ss(p, '__sordo', '1'); await pc(p, "st.cardPayments.push(P('w3',3))"); e.push('w3:3'); await p.evaluate(() => _syncOnFocus()); await p.waitForTimeout(400); await fin(p, 'C6 foco', e.sort().join());
  await ed(p, ALTA, 7); e.push('n7:7'); await quieto(p); await fin(p, 'C6 guarda', e.sort().join());
});
for (const edita of [0, 1]) for (const rec of [0, 1]) test(`C2 caché más nueva que la local edita=${edita} recarga=${rec}`, async ({ cmPage: p }) => {
  await base(p); // la app cerrada recibe en la caché la version de la PC que nunca aplicó
  await pc(p, "st.cardPayments=st.cardPayments.filter(x=>x.id!=='p1');st.cardPayments.find(x=>x.id==='p2').amount=222;st.cardPayments.push(P('w1',1))");
  await p.evaluate(() => { sessionStorage.setItem('__cac', sessionStorage.getItem('__srv')); sessionStorage.setItem('__red', 'no'); });
  await abrir(p, 500); const e = ['p2:222', 'w1:1']; console.log('[C2 sin señal] ve=' + await ve(p));
  if (edita) { await ed(p, ALTA, 4); e.push('n4:4'); await p.waitForTimeout(500); }
  if (rec) { await ss(p, '__red', ''); await abrir(p); } else await senal(p, true);
  await quieto(p); await fin(p, `C2 ed${edita} rec${rec}`, e.sort().join());
});
for (const [t, f] of [['vacia', () => localStorage.removeItem('lifedash_v2')], ['{}', () => localStorage.setItem('lifedash_v2', '{}')], ['ilegible', () => localStorage.setItem('lifedash_v2', localStorage.getItem('lifedash_v2').slice(0, 900))], ['recortada30', 0.3], ['recortada70', 0.7]])
  for (const pend of [0, 1]) test(`C3 local ${t} pend=${pend}`, async ({ cmPage: p }) => {
    await cacheVieja(p); await ss(p, '__red', 'no');
    if (typeof f === 'function') await p.evaluate(f); else await p.evaluate(f => { const o = JSON.parse(localStorage.getItem('lifedash_v2')), t = JSON.stringify(o).length; for (const k of ['cardPayments', ...Object.keys(o)]) { if (JSON.stringify(o).length <= t * f && !o.cardPayments) break; if (k === 'cardPayments' || JSON.stringify(o).length > t * f) delete o[k]; } localStorage.setItem('lifedash_v2', JSON.stringify(o)); }, f);
    await p.evaluate(x => x ? localStorage.setItem('_pendingCloudSave', '1') : localStorage.removeItem('_pendingCloudSave'), pend);
    const crudo = await p.evaluate(() => localStorage.getItem('lifedash_v2')); await p.addInitScript(([c]) => { if (!sessionStorage.getItem('__una')) { sessionStorage.setItem('__una', '1'); if (c == null) localStorage.removeItem('lifedash_v2'); else localStorage.setItem('lifedash_v2', c); } }, [crudo]);
    await abrir(p); const v = await ve(p); await ed(p, "(st.cardPayments=st.cardPayments||[]).push(P('n1',1))"); await p.waitForTimeout(2300);
    await ss(p, '__red', ''); await abrir(p); await quieto(p); await log(`C3 ${t} pend${pend}`, p, 'arranque ve=' + v); const n = await nube(p); for (const x of ['p1:100', 'p2:200', 'p3:300', 'n1:1']) expect.soft(n).toContain(x);
  });
for (const pend of [0, 1]) for (const pc1 of [0, 1]) for (const modo of ['recarga', 'sin-recarga', 'miente-siempre']) test(`C4 lectura vieja fromCache=false pend=${pend} pc=${pc1} ${modo}`, async ({ cmPage: p }) => {
  await cacheVieja(p); const e = ['p1:100', 'p2:200', 'p3:300', 'n1:1'];
  if (pend) { await senal(p, false); await ed(p, ALTA, 5); e.push('n5:5'); }
  if (pc1) { await pc(p, "st.cardPayments.push(P('w1',1))"); e.push('w1:1'); }
  await ss(p, '__red', ''); await ss(p, '__txno', '1'); await ss(p, '__miente', '1'); await abrir(p, 500); const v = await ve(p);
  await ed(p, ALTA, 1); await p.waitForTimeout(2400);
  await ss(p, '__txno', null); if (modo !== 'miente-siempre') { await ss(p, '__miente', null); await ss(p, '__sordo', null); }
  if (modo === 'recarga') await abrir(p); else { await senal(p, true); if (modo === 'miente-siempre') await ed(p, "st.notas=(st.notas||[]).concat({id:'z',categoria:'x',titulo:'z',texto:'x',fecha:'2026-12-22'})"); }
  await quieto(p); await log(`C4 pend${pend} pc${pc1} ${modo}`, p, 'arranque ve=' + v); expect.soft(await nube(p), 'nube').toBe(e.sort().join());
});
for (const rec of [0, 1]) test('D1 la PC corrige p2 y borra p3; el celu, sin señal, solo agrega n1. recarga=' + rec, async ({ cmPage: p }) => {
  await base(p); await ss(p, '__sordo', '1'); await ed(p, "st.cardPayments.find(x=>x.id==='p2').amount=300;st.cardPayments.push(P('p3',3))"); await quieto(p);
  await ss(p, '__red', 'no'); await abrir(p, 300); const v = await ve(p);
  await pc(p, "st.cardPayments=st.cardPayments.filter(x=>x.id!=='p3');st.cardPayments.find(x=>x.id==='p2').amount=500");
  await ed(p, "st.cardPayments.push(P('n1',1))"); await p.waitForTimeout(2500); await ss(p, '__sordo', null);
  if (rec) { await ss(p, '__red', ''); await abrir(p); } else await senal(p, true); await quieto(p); await log('D1 rec' + rec, p, 'sin señal ve=' + v);
  expect.soft(await nube(p)).toBe('n1:1,p1:100,p2:500');
});
for (const conSenal of [1, 0]) test('D2 lectura vieja fromCache=false; la ultima version la trajo la PC y ya estaba aplicada. listener=' + conSenal, async ({ cmPage: p }) => {
  await base(p); await ss(p, '__sordo', '1'); await pc(p, "st.cardPayments.push(P('p3',3))"); await p.evaluate(() => _syncOnFocus()); await p.waitForTimeout(500);
  expect(await ve(p)).toBe('p1:100,p2:200,p3:3');
  await ss(p, '__txno', '1'); await ss(p, '__miente', '1'); await abrir(p, 300); const v = await ve(p); await ss(p, '__txno', null); await ss(p, '__miente', null); if (conSenal) await ss(p, '__sordo', null);
  await ed(p, "st.cardPayments.push(P('n1',1))"); await quieto(p); await log('D2 ' + conSenal, p, 'arranque ve=' + v); expect.soft(await nube(p)).toBe('n1:1,p1:100,p2:200,p3:3');
});
test('D3 caché intermedia nunca vista: arranque sin señal, sin editar; vuelve la señal; edita', async ({ cmPage: p }) => {
  await base(p); await ss(p, '__sordo', '1'); await pc(p, "st.cardPayments.push(P('m1',1))"); await p.evaluate(() => sessionStorage.setItem('__cac', sessionStorage.getItem('__srv')));   // llegó a la caché con la app cerrándose
  await pc(p, "st.cardPayments.push(P('p3',3))"); await abrir(p, 0); const v0 = await ve(p); await p.waitForTimeout(3000);
  await ss(p, '__red', 'no'); await abrir(p, 500); const v = await ve(p); await ss(p, '__sordo', null); await senal(p, true); await p.waitForTimeout(800); const v2 = await ve(p);
  await ed(p, "st.cardPayments.push(P('n1',1))"); await quieto(p); await log('D3', p, `con señal=${v0} sin señal=${v} vuelve=${v2}`); expect.soft(v).toBe(v0); expect.soft(await nube(p)).toBe('m1:1,n1:1,p1:100,p2:200,p3:3');
});
for (const propio of [0, 1]) test('D4 la caché trae una version de la PC nunca mostrada y mas vieja que la nube: no pisa lo leido. cambio propio=' + propio, async ({ cmPage: p }) => {
  await base(p); await ss(p, '__sordo', '1'); await pc(p, "st.cardPayments.push(P('m1',1))"); await p.evaluate(() => sessionStorage.setItem('__cac', sessionStorage.getItem('__srv')));
  await pc(p, "st.cardPayments=st.cardPayments.filter(x=>x.id!=='m1');st.cardPayments.push(P('p3',3))");
  if (propio) await ed(p, "st.cardPayments.find(x=>x.id==='p1').amount=150");
  const p1 = propio ? 'p1:150' : 'p1:100';
  await abrir(p, 1500); expect.soft(await ve(p), 'pantalla al abrir').toBe(p1 + ',p2:200,p3:3');
  await quieto(p); await ed(p, "st.cardPayments.push(P('n1',1))"); await quieto(p); await log('D4 ' + propio, p, '');
  expect.soft(await nube(p), 'nube').toBe('n1:1,' + p1 + ',p2:200,p3:3'); expect.soft(await ve(p), 'pantalla').toBe('n1:1,' + p1 + ',p2:200,p3:3');
});
test('D5 tras combinar sin poder subir, corregir un registro no cambia el ancestro y la correccion llega a la nube', async ({ cmPage: p }) => {
  await base(p); await ed(p, "st.cardPayments.push(P('n1',1))"); await pc(p, "st.cardPayments.push(P('w1',1))"); await ss(p, '__txno', '1'); await p.waitForTimeout(3500);
  await ed(p, "st.cardPayments.find(x=>x.id==='p1').amount=150");
  expect.soft(await p.evaluate(() => _lastSyncedState.cardPayments.find(x => x.id === 'p1').amount), 'ancestro').toBe(100);
  await ss(p, '__txno', null); await quieto(p); await log('D5', p, ''); expect.soft(await nube(p)).toBe('n1:1,p1:150,p2:200,w1:1'); expect.soft(await ve(p)).toBe('n1:1,p1:150,p2:200,w1:1');
});
test('D6 la caché ya bajó lo de la PC, se abre sin señal: al volver la señal aparece solo', async ({ cmPage: p }) => {
  await base(p); await ss(p, '__sordo', '1'); await pc(p, "st.cardPayments.push(P('w1',1))"); await p.evaluate(() => sessionStorage.setItem('__cac', sessionStorage.getItem('__srv')));
  await ss(p, '__sordo', null); await ss(p, '__red', 'no'); await abrir(p, 800); await senal(p, true);
  await expect.poll(() => ve(p), { timeout: 8000 }).toBe('p1:100,p2:200,w1:1');
});
