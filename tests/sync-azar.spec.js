// Buscador de errores: dos equipos editando al azar con cortes de señal, cierres y lecturas viejas. SEM=1,2,3 elige semillas; MIENTE=0 saca las lecturas engañosas.
'use strict';
const { test, expect, abrir, quieto, ed, pc, nube, ve, ss, senal, evs, base } = require('./support/nube-realista');
// TRAZA=1 muestra, después de cada paso, qué hay en la nube, la caché, la pantalla, la copia local, el ancestro y los eventos nuevos.
const traza = async (p, t) => console.log('## ' + t + '\n' + await p.evaluate(async () => {
  const g = o => (o && o.cardPayments || []).map(x => x.id + ':' + x.amount).sort().join(), j = s => { try { return g(JSON.parse(s)); } catch (e) { return '?'; } }, d = k => JSON.parse(sessionStorage.getItem(k) || 'null');
  const ev = JSON.parse(localStorage.getItem('_syncEvents') || '[]'), u = +(sessionStorage.getItem('__ult') || 0), nuevos = ev.filter(e => e.ts > u).reverse(); if (ev[0]) sessionStorage.setItem('__ult', ev[0].ts);
  return `  nube=${j(await _docStateRaw(d('__srv')))} wid=${d('__srv')._wid.slice(-5)}\n  cache=${d('__cac') ? j(await _docStateRaw(d('__cac'))) + ' wid=' + d('__cac')._wid.slice(-5) : '-'}\n  ve=${g(S)}\n  local=${j(localStorage.getItem('lifedash_v2'))}\n  anc=${j(_lsLeerBase())} anc-mem=${g(_lastSyncedState)} meta=${(localStorage.getItem('_syncMeta') || '').slice(-32)} pend=${localStorage.getItem('_pendingCloudSave')}\n  ${nuevos.map(e => e.tipo + ':' + (e.res || e.rama || e.src || '')).join(' ')}`;
}));
test.skip(({ isMobile }) => isMobile, 'lógica de datos: alcanza con escritorio');
// Cada equipo toca solo registros propios. Modelo exacto del resultado final. MIENTE=1 agrega lecturas viejas fromCache=false.
for (const semilla of (process.env.SEM || '11,58,101,1345448350,1137295180,1607601125').split(',').map(Number)) test('F azar ' + semilla, async ({ cmPage: p }) => {
  test.setTimeout(200000); let r = semilla; const rnd = n => (r = (r * 48271) % 2147483647) % n;
  await base(p); const m = new Map([['p1', 100], ['p2', 200]]), tr = []; let k = 0;
  const op = pre => { const mias = [...m.keys()].filter(x => (x[0] === 'w') === (pre === 'w')), o = mias.length ? rnd(3) : 0, id = o ? mias[rnd(mias.length)] : pre + k++, v = rnd(9999); if (o === 1) m.delete(id); else m.set(id, v); tr.push(pre + '+-~'[o] + id); return ["const e=(st.cardPayments||[]).find(x=>x.id===a[1]);if(a[0]===1)st.cardPayments=st.cardPayments.filter(x=>x.id!==a[1]);else if(e)e.amount=a[2];else st.cardPayments.push(P(a[1],a[2]))", [o, id, v]]; };
  for (let i = 0; i < 16; i++) {
    const q = rnd(8);
    if (q === 0) { const s = rnd(2); tr.push('señal' + s); await senal(p, !!s); await p.waitForTimeout(150); }
    else if (q === 1) { const s = rnd(2); tr.push('sordo' + s); await ss(p, '__sordo', s ? '1' : null); }
    else if (q === 2) { await pc(p, ...op('w')); await p.waitForTimeout(80); }
    else if (q <= 4) { await ed(p, ...op('c')); await p.waitForTimeout([0, 800, 2700][rnd(3)]); }
    else { const s = rnd(2), w = [0, 100, 600, 2700][rnd(4)]; if (process.env.MIENTE !== '0') { const t = rnd(3) === 0; await ss(p, '__miente', t ? '1' : null); await ss(p, '__txno', t ? '1' : null); tr.push('miente' + +t); } tr.push('abre' + (s ? 'Con' : 'Sin') + w); await ss(p, '__red', s ? '' : 'no'); await abrir(p, w); }
    if (process.env.TRAZA) await traza(p, tr[tr.length - 1]);
  }
  for (const c of ['__miente', '__txno', '__sordo']) await ss(p, c, null);
  if (rnd(2)) { tr.push('fin-señal'); await senal(p, true); } else { tr.push('fin-recarga'); await ss(p, '__red', ''); await abrir(p); }
  await quieto(p); const e = [...m].map(x => x.join(':')).sort().join(), n = await nube(p), v = await ve(p);
  console.log(`[F${semilla}] ${n === e && v === e ? 'OK' : 'MAL'} esp=${e} nube=${n} ve=${v} | ${tr.join(' ')}`); expect.soft(n, 'nube').toBe(e); expect.soft(v, 'pantalla').toBe(e);
});
