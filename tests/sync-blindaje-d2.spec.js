// Blindaje de sync, bloque D2 (menores). Puntos: 5 (redibujo diferido con foco en un campo), 3 (conflictos visibles en el merge),
// 4 (puntaje del modo juego: combinar en vez de pisar). El punto 2 (carrera al ceder ventana) está en ventana-unica.spec.js.
'use strict';
const { test, expect } = require('./support/fixtures');

const eventos = p => p.evaluate(() => JSON.parse(localStorage.getItem('_syncEvents') || '[]').map(e => e.tipo));

test.describe('D2-5: dato remoto no borra lo que se está escribiendo', () => {
  test('con foco en un campo de texto, lo remoto se aplica a S pero el redibujo espera al blur (una sola vez)', async ({ cmPage: p }) => {
    // Campo visible en una zona que el redibujo reconstruye: el espía borra la zona (como lo hace un render real que rehace el HTML) y llama al original.
    await p.evaluate(() => {
      const z = document.createElement('div'); z.id = 'zz-zona'; z.style.cssText = 'position:fixed;top:80px;left:80px;z-index:99999;background:#fff;padding:8px';
      const i = document.createElement('input'); i.type = 'text'; i.id = 'zz-escribiendo'; z.appendChild(i); document.body.appendChild(z);
      window.__rr = 0; const o = _reRenderAll;
      _reRenderAll = function () { window.__rr++; const zz = document.getElementById('zz-zona'); if (zz) zz.replaceChildren(); return o.apply(this, arguments); };
      localStorage.setItem('_syncEvents', '[]');
    });
    const campo = p.locator('#zz-escribiendo');
    await campo.focus();
    await campo.fill('texto a medio escribir');
    // llegan dos estados remotos seguidos mientras se escribe
    await p.evaluate(() => {
      _applyRemoteState(JSON.stringify(Object.assign({}, S, { notaRemota: 1 })), Date.now());
      _applyRemoteState(JSON.stringify(Object.assign({}, S, { notaRemota: 2 })), Date.now() + 1);
    });
    expect(await p.evaluate(() => S.notaRemota), 'S sí se aplica').toBe(2);
    expect(await p.evaluate(() => window.__rr), 'no se redibujó mientras había foco').toBe(0);
    await expect(campo).toHaveValue('texto a medio escribir');
    expect(await p.evaluate(() => document.activeElement && document.activeElement.id)).toBe('zz-escribiendo');
    expect((await eventos(p)).filter(t => t === 'redibujo-diferido').length).toBeGreaterThanOrEqual(1);
    // al salir del campo se redibuja con lo remoto, una sola vez
    await p.evaluate(() => document.activeElement.blur());
    await expect.poll(() => p.evaluate(() => window.__rr)).toBe(1);
    await expect(campo).toHaveCount(0);   // el redibujo reconstruyó la lista
    await p.waitForTimeout(300);
    expect(await p.evaluate(() => window.__rr), 'una sola vez').toBe(1);
  });

  test('sin foco en un campo editable el redibujo es inmediato (como siempre)', async ({ cmPage: p }) => {
    await p.evaluate(() => { document.activeElement && document.activeElement.blur(); window.__rr = 0; const o = _reRenderAll; _reRenderAll = function () { window.__rr++; return o.apply(this, arguments); }; });
    await p.evaluate(() => _applyRemoteState(JSON.stringify(Object.assign({}, S, { notaRemota: 3 })), Date.now()));
    expect(await p.evaluate(() => window.__rr)).toBe(1);
    expect(await eventos(p)).not.toContain('redibujo-diferido');
  });
});

test.describe('D2-3: conflictos visibles (solo visibilidad: gana la nube como siempre)', () => {
  test('mismo dato cambiado distinto en los dos equipos: evento «conflicto» con la clave y el resultado no cambia', async ({ cmPage: p }) => {
    const r = await p.evaluate(() => {
      localStorage.setItem('_syncEvents', '[]');
      const base = { nota: 'a', otra: 1, anidado: { campo: 'x', solo: 1 }, lista: [{ id: 'i1', t: 'a' }] };
      const local = { nota: 'b', otra: 2, anidado: { campo: 'y', solo: 1 }, lista: [{ id: 'i1', t: 'L' }] };
      const nube = { nota: 'c', otra: 1, anidado: { campo: 'z', solo: 1 }, lista: [{ id: 'i1', t: 'N' }] };
      const out = _mergeStates(base, local, nube);
      return { out, ev: JSON.parse(localStorage.getItem('_syncEvents')).filter(e => e.tipo === 'conflicto').map(e => e.clave).sort() };
    });
    expect(r.out.nota, 'gana la nube (igual que antes)').toBe('c');
    expect(r.out.otra, 'solo cambió local: gana local (sin conflicto)').toBe(2);
    expect(r.out.anidado.campo).toBe('z');
    expect(r.out.lista[0].t).toBe('N');
    expect(r.ev).toEqual(['anidado.campo', 'lista.i1.t', 'nota']);
  });

  test('sin choque no se registra nada', async ({ cmPage: p }) => {
    const ev = await p.evaluate(() => {
      localStorage.setItem('_syncEvents', '[]');
      _mergeStates({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, b: 3 });
      _mergeStates({ a: 1 }, { a: 2 }, { a: 2 });   // los dos cambiaron igual: no es choque
      return JSON.parse(localStorage.getItem('_syncEvents')).filter(e => e.tipo === 'conflicto').length;
    });
    expect(ev).toBe(0);
  });

  test('el diagnóstico lo muestra en lenguaje legible', async ({ cmPage: p }) => {
    await p.evaluate(() => { localStorage.setItem('_syncEvents', '[]'); _mergeStates({ goals: { x: 1 } }, { goals: { x: 2 } }, { goals: { x: 3 } }); CMSyncDiag.open(); });
    await expect(p.locator('#sdiag-overlay.open .sdiag-eventos')).toContainText('Choque: metas.x cambió en los dos equipos; quedó lo de la nube');
  });
});

test.describe('D2-4: puntaje del modo juego (appdata/playerstate) — combinar, no pisar', () => {
  // GM de un equipo: logros, vínculos manuales, claims del árbol y snapshots son estado propio; skills/cats/misiones se recalculan de S.
  const gmA = () => ({ nivel_general: 3, ultima_actualizacion: '2026-12-10', cats: { fisico: { xp: 500, nivel: 5 } }, skills: { combate: { xp: 300, nivel: 4 } }, dia_perfecto_count: 9,
    logros: { l1: { desbloqueado: true, progreso: 10, meta: 10, fecha: '2026-12-09' }, l2: { desbloqueado: false, progreso: 3, meta: 10, fecha: null } },
    espiritu_vinculos_log: { '2026-12-10': { mision: true } }, tree: { unlocked: ['n1'], claimed: ['c1'] }, snapshots: [{ fecha: '2026-11-02', cats: { fisico: 4 } }],
    config: { animaciones: false, voz_jarvis_levelup: false } });
  const gmB = () => ({ nivel_general: 2, ultima_actualizacion: '2026-12-12', cats: { fisico: { xp: 400, nivel: 4 }, mente: { xp: 90, nivel: 2 } }, skills: { combate: { xp: 350, nivel: 4 } }, dia_perfecto_count: 7,
    logros: { l1: { desbloqueado: false, progreso: 8, meta: 10, fecha: null }, l2: { desbloqueado: true, progreso: 10, meta: 10, fecha: '2026-12-11' } },
    espiritu_vinculos_log: { '2026-12-10': { lectura: true }, '2026-12-11': { reflexion: true } }, tree: { unlocked: ['n2'], claimed: ['c2'] }, snapshots: [{ fecha: '2026-12-01', cats: { fisico: 5 } }],
    config: { animaciones: true, voz_jarvis_levelup: true } });

  async function cargar(p, { local, nube, pendiente }) {
    return p.evaluate(async ([l, n, pend]) => {
      localStorage.setItem(_GM_KEY, JSON.stringify(l));
      if (pend) localStorage.setItem('_gmPending', '1'); else localStorage.removeItem('_gmPending');
      window._GM_DOC = () => ({ get: async () => ({ exists: true, data: () => ({ state: JSON.stringify(n) }) }), set: () => Promise.resolve() });
      GM = null; await gmLoad(); return GM;
    }, [local, nube, !!pendiente]);
  }

  test('con cambios propios sin subir: unión de logros/vínculos/claims/snapshots y XP al máximo', async ({ cmPage: p }) => {
    const g = await cargar(p, { local: gmA(), nube: gmB(), pendiente: true });
    expect(g.logros.l1.desbloqueado && g.logros.l2.desbloqueado, 'lo desbloqueado en cualquiera queda desbloqueado').toBe(true);
    expect(g.logros.l1.fecha).toBe('2026-12-09'); expect(g.logros.l2.fecha).toBe('2026-12-11');
    expect(g.espiritu_vinculos_log['2026-12-10']).toEqual({ mision: true, lectura: true });
    expect(g.espiritu_vinculos_log['2026-12-11']).toEqual({ reflexion: true });
    expect([...g.tree.claimed].sort()).toEqual(['c1', 'c2']); expect([...g.tree.unlocked].sort()).toEqual(['n1', 'n2']);
    expect(g.snapshots.map(s => s.fecha)).toEqual(['2026-11-02', '2026-12-01']);
    expect(g.cats.fisico.xp).toBe(500); expect(g.cats.mente.xp).toBe(90); expect(g.skills.combate.xp).toBe(350);
    expect(g.dia_perfecto_count).toBe(9); expect(g.ultima_actualizacion).toBe('2026-12-12');
    expect(g.config.animaciones, 'config: lo local gana').toBe(false);
  });

  test('sin cambios propios pendientes: gana la nube, como siempre', async ({ cmPage: p }) => {
    const g = await cargar(p, { local: gmA(), nube: gmB(), pendiente: false });
    expect(g.logros.l1.desbloqueado).toBe(false);
    expect(g.cats.fisico.xp).toBe(400);
    expect(g.espiritu_vinculos_log['2026-12-10']).toEqual({ lectura: true });
  });

  test('gmSave marca pendiente y la marca se borra cuando la nube confirma', async ({ cmPage: p }) => {
    const r = await p.evaluate(async () => {
      await gmLoad();   // gmSave sube por transacción y necesita el modo juego cargado
      let ok; const tx = _db.runTransaction.bind(_db);
      _db.runTransaction = fn => tx(fn).then(() => new Promise(res => { ok = res; }));   // confirma recién con ok()
      gmSave();
      const marcada = localStorage.getItem('_gmPending');
      await new Promise(r => setTimeout(r, 1800));   // pasa el debounce de 1,5 s: el set queda en vuelo
      const enVuelo = localStorage.getItem('_gmPending');
      ok(); await new Promise(r => setTimeout(r, 50));
      return { marcada, enVuelo, final: localStorage.getItem('_gmPending') };
    });
    expect(r).toEqual({ marcada: '1', enVuelo: '1', final: null });
  });
});
