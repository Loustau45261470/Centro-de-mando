// T9: un proyecto (o carpeta, con toda su rama) movido en un equipo y tocado en el otro quedaba en dos lugares (la combinación
// trabaja lista por lista). Queda uno solo, con los cambios de los dos, y no se pierde nada. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

// Árboles cortos: n('a', [hijos], {campos}). ver(): 'sección/padre/hijo' de cada nodo, ordenado.
const AYUDA = `
  window.n = (id, children, mas) => Object.assign({ id, label: id, done: false, notes: '', children: children || [] }, mas);
  window.ver = p => { const out = []; const ir = (l, ruta) => (l || []).forEach(x => { const r = ruta + '/' + x.id; out.push(r + (x.label !== x.id ? '=' + x.label : '') + (x.done ? ' ✓' : '')); ir(x.children, r); }); Object.keys(p).forEach(t => ir(p[t], t)); return out.sort(); };
  window.m = (b, l, c) => ver(_mergeStates({ proyectos: b }, { proyectos: l }, { proyectos: c }).proyectos);
  window.dos = (b, l, c) => [m(b, l, c), m(b, c, l)];
`;

test.beforeEach(async ({ cmPage: page }) => { await page.addScriptTag({ content: AYUDA }); });

test('mover un proyecto y tocarlo en el otro equipo deja uno solo, con los cambios de los dos', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(() => {
    const base = () => ({ vida: [n('A', [n('x', [n('h')])]), n('B')], salud: [n('S')] });
    const movido = { vida: [n('A'), n('B', [n('x', [n('h')])])], salud: [n('S')] };   // x: de A a B
    const aSalud = { vida: [n('A'), n('B')], salud: [n('S', [n('x', [n('h')])])] };   // x: a otra sección
    const editado = { vida: [n('A', [n('x', [n('h', [], { label: 'H2' }), n('nuevo')], { label: 'X2' })]), n('B')], salud: [n('S')] };
    const sinH = { vida: [n('A', [n('x', [], { label: 'X2' })]), n('B')], salud: [n('S')] };
    return {
      carpeta: dos(base(), movido, editado),
      seccion: dos(base(), aSalud, editado),
      borroHijo: dos(base(), movido, sinH),
      dosMovidos: m(base(), movido, { vida: [n('A'), n('B')], salud: [n('S', [n('x', [n('h')], { label: 'X2' })])] }),
      mismoDestino: dos(base(), { vida: [n('A'), n('B', [n('x', [n('h')], { label: 'X2' })])], salud: [n('S')] },
        { vida: [n('A'), n('B', [n('x', [n('h')], { done: true })])], salud: [n('S')] }),
      hecho: dos(base(), movido, { vida: [n('A', [n('x', [n('h')], { done: true })]), n('B')], salud: [n('S')] }),
      seSacaUnHijo: dos(base(), movido, { vida: [n('A', [n('x', [], { label: 'X2' })]), n('B'), n('h')], salud: [n('S')] }),
    };
  });
  const enB = ['salud/S', 'vida/A', 'vida/B', 'vida/B/x=X2', 'vida/B/x/h=H2', 'vida/B/x/nuevo'].sort();
  expect(r.carpeta).toEqual([enB, enB]);
  const enS = ['salud/S', 'salud/S/x=X2', 'salud/S/x/h=H2', 'salud/S/x/nuevo', 'vida/A', 'vida/B'].sort();
  expect(r.seccion).toEqual([enS, enS]);
  const sinH = ['salud/S', 'vida/A', 'vida/B', 'vida/B/x=X2'].sort();
  expect(r.borroHijo, 'lo borrado adentro sigue borrado').toEqual([sinH, sinH]);
  expect(r.dosMovidos, 'los dos lo movieron: donde dice la nube').toEqual(['salud/S', 'salud/S/x=X2', 'salud/S/x/h', 'vida/A', 'vida/B'].sort());
  const juntos = ['salud/S', 'vida/A', 'vida/B', 'vida/B/x=X2 ✓', 'vida/B/x/h'].sort();
  expect(r.mismoDestino).toEqual([juntos, juntos]);
  const hecho = ['salud/S', 'vida/A', 'vida/B', 'vida/B/x ✓', 'vida/B/x/h'].sort();
  expect(r.hecho, 'completado en uno y movido en el otro: en la carpeta nueva y hecho').toEqual([hecho, hecho]);
  const suelto = ['salud/S', 'vida/A', 'vida/B', 'vida/B/x=X2', 'vida/h'].sort();
  expect(r.seSacaUnHijo).toEqual([suelto, suelto]);
  expect(consoleErrors).toEqual([]);
});

test('carpeta destino u origen borrada, o borrado en el otro equipo: no se pierde nada', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(() => {
    const base = () => ({ vida: [n('A', [n('x', [n('h')]), n('a2')]), n('B', [n('b2')])] });
    const movido = { vida: [n('A', [n('a2')]), n('B', [n('b2'), n('x', [n('h')])])] };
    const sinB = x => ({ vida: [n('A', [n('x', [n('h')], x), n('a2')])] });
    const sinA = x => ({ vida: [n('B', [n('b2'), n('x', [n('h')], x)])] });
    return {
      destinoBorrado: dos(base(), movido, sinB()),
      destinoBorradoYEditado: dos(base(), movido, sinB({ label: 'X2' })),
      // la carpeta destino se borró y la que la contiene también
      abuelo: dos({ vida: [n('x'), n('G', [n('D')])] }, { vida: [n('G', [n('D', [n('x')])])] }, { vida: [n('x', [], { label: 'X2' })] }),
      origenBorrado: dos(base(), sinA(), sinB({ label: 'X2' }) && { vida: [n('A', [n('x', [n('h')], { label: 'X2' }), n('a2')]), n('B', [n('b2')])] }),
      movidoYBorrado: dos(base(), movido, { vida: [n('A', [n('a2')]), n('B', [n('b2')])] }),
    };
  });
  const enB = ['vida/A', 'vida/A/a2', 'vida/B', 'vida/B/b2', 'vida/B/x', 'vida/B/x/h'].sort();
  expect(r.destinoBorrado).toEqual([enB, enB]);
  const enB2 = enB.map(s => s.replace('vida/B/x', 'vida/B/x=X2').replace('=X2/h', '/h')).sort();
  expect(r.destinoBorradoYEditado).toEqual([enB2, enB2]);
  const ab = ['vida/G', 'vida/G/D', 'vida/G/D/x=X2'];
  expect(r.abuelo).toEqual([ab, ab]);
  const sinOrigen = ['vida/A', 'vida/A/a2', 'vida/B', 'vida/B/b2', 'vida/B/x=X2', 'vida/B/x/h'].sort();
  expect(r.origenBorrado, 'la carpeta de origen borrada vuelve porque el otro editó adentro (como antes), sin el movido').toEqual([sinOrigen, sinOrigen]);
  expect(r.movidoYBorrado, 'mover es editar: le gana al borrado').toEqual([enB, enB]);
  expect(consoleErrors).toEqual([]);
});

test('cada equipo mete una carpeta dentro de la otra: sin ciclo y sin perder nada', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(() => {
    const base = { vida: [n('X', [n('x1')]), n('Y', [n('y1')])] };
    const xEnY = { vida: [n('Y', [n('y1'), n('X', [n('x1')])])] };
    const yEnX = { vida: [n('X', [n('x1'), n('Y', [n('y1')])])] };
    const tres = { vida: [n('X', [n('x1')]), n('Y', [n('y1')]), n('Z')] };
    return {
      directo: [m(base, xEnY, yEnX), m(base, yEnX, xEnY)],
      hondo: m(base, { vida: [n('Y', [n('y1', [n('X', [n('x1')])])])] }, { vida: [n('X', [n('x1', [n('Y', [n('y1')])])])] }),
      tres: m(tres, { vida: [n('Y', [n('y1'), n('X', [n('x1')])]), n('Z')] }, { vida: [n('X', [n('x1')]), n('Z', [n('Y', [n('y1')])])] }),
      tresCiclo: m(tres, { vida: [n('Y', [n('y1'), n('X', [n('x1')])]), n('Z')] }, { vida: [n('X', [n('x1'), n('Z', [n('Y', [n('y1')])])])] }),
      carpetaNueva: m(base, { vida: [n('Y', [n('y1'), n('W', [n('X', [n('x1')])])])] }, yEnX),
    };
  });
  expect(r.directo, 'queda como dice la nube').toEqual([['vida/X', 'vida/X/Y', 'vida/X/Y/y1', 'vida/X/x1'], ['vida/Y', 'vida/Y/X', 'vida/Y/X/x1', 'vida/Y/y1']]);
  expect(r.hondo).toEqual(['vida/X', 'vida/X/x1', 'vida/X/x1/Y', 'vida/X/x1/Y/y1']);
  expect(r.tres).toEqual(['vida/Z', 'vida/Z/Y', 'vida/Z/Y/X', 'vida/Z/Y/X/x1', 'vida/Z/Y/y1']);
  const ids = l => l.map(s => s.split('/').pop()).sort();
  expect(ids(r.tresCiclo)).toEqual(['X', 'Y', 'Z', 'x1', 'y1']);
  expect(ids(r.carpetaNueva)).toEqual(['W', 'X', 'Y', 'x1', 'y1']);
  expect(consoleErrors).toEqual([]);
});

test('lo repetido de antes no se toca, no muta las entradas y sin mudanzas queda igual que antes', async ({ cmPage: page, consoleErrors }) => {
  const r = await page.evaluate(() => {
    const congelar = o => { Object.values(o).forEach(v => v && typeof v === 'object' && congelar(v)); return Object.freeze(o); };
    const base = () => ({ vida: [n('A', [n('x')]), n('B')], ia: null });
    const rep = { vida: [n('A', [n('x')]), n('B', [n('x')])], ia: null };
    const l = congelar({ vida: [n('A'), n('B', [n('x')])], ia: null }), c = congelar({ vida: [n('A', [n('x', [], { label: 'X2' })]), n('B')], ia: null });
    const b = congelar(base());
    const json = o => JSON.stringify(o);
    const l2 = { vida: [n('A', [n('x', [], { label: 'L' }), n('l')]), n('B')], ia: [n('i')] }, c2 = { vida: [n('A', [n('x', [], { done: true })]), n('B', [n('c')])], ia: null };
    const r1 = _mergeStates({ proyectos: b }, { proyectos: l }, { proyectos: c });
    return {
      rep: [json(_mergeStates({ proyectos: rep }, { proyectos: { vida: [n('A', [n('x')]), n('B', [n('x')], { label: 'B2' })], ia: null } }, { proyectos: { vida: [n('A', [n('x', [], { label: 'X2' })]), n('B', [n('x')])], ia: null } }).proyectos),
        json(_merge3(rep, { vida: [n('A', [n('x')]), n('B', [n('x')], { label: 'B2' })], ia: null }, { vida: [n('A', [n('x', [], { label: 'X2' })]), n('B', [n('x')])], ia: null }, 'proyectos'))],
      sin: [json(_mergeStates({ proyectos: base() }, { proyectos: l2 }, { proyectos: c2 }).proyectos), json(_merge3(base(), l2, c2, 'proyectos'))],
      repetir: [ver(r1.proyectos), ver(_mergeStates({ proyectos: b }, r1, { proyectos: c }).proyectos)],
      seccionNueva: m({ vida: [n('A', [n('x')])], ia: null }, { vida: [n('A')], ia: [n('x')] }, { vida: [n('A', [n('x', [], { label: 'X2' })])], ia: null }),
      notas: (() => { const mk = (v, notes) => ({ vida: v === 'A' ? [n('A', [n('x', [], { notes })]), n('B')] : [n('A'), n('B', [n('x', [], { notes })])] });
        const out = _mergeStates({ proyectos: mk('A', 'uno') }, { proyectos: mk('B', 'uno\nde acá') }, { proyectos: mk('A', 'uno\nde allá') }).proyectos;
        return out.vida[1].children[0].notes.split('\n').sort(); })(),
    };
  });
  expect(r.rep[0]).toBe(r.rep[1]);
  expect(r.sin[0]).toBe(r.sin[1]);
  expect(r.repetir[0]).toEqual(['vida/A', 'vida/B', 'vida/B/x=X2']);
  expect(r.repetir[1]).toEqual(r.repetir[0]);
  expect(r.seccionNueva).toEqual(['ia/x=X2', 'vida/A']);
  expect(r.notas).toEqual(['de acá', 'de allá', 'uno']);
  expect(consoleErrors).toEqual([]);
});

// Árboles al azar movidos en los dos equipos a la vez. Lo que tiene que valer siempre.
test('miles de mudanzas al azar: ningún id repetido ni perdido, los cambios de uno solo quedan y repetir no cambia nada', async ({ cmPage: page, consoleErrors }) => {
  test.setTimeout(3 * 60000);
  const r = await page.evaluate(() => {
    let s = 7;
    const rnd = k => (s = (s * 48271) % 2147483647) % k;
    const clon = o => JSON.parse(JSON.stringify(o));
    const todos = p => { const out = []; const ir = (l, padre) => (l || []).forEach(x => { out.push({ x, l, padre }); ir(x.children, x.id); }); Object.keys(p).forEach(t => ir(p[t], t)); return out; };
    const fallas = [];
    let casos = 0;
    for (let caso = 0; caso < 4000 && fallas.length < 3; caso++) {
      s = 1000 + caso * 7919;
      const base = { vida: [], salud: [] };
      for (let i = 0; i < 3 + rnd(6); i++) { const hay = todos(base); const l = !hay.length || !rnd(4) ? base[rnd(2) ? 'vida' : 'salud'] : hay[rnd(hay.length)].x.children; l.push(n('n' + i)); }
      const tocar = lado => {
        const p = clon(base), borrados = new Set();
        for (let k = 0; k < 1 + rnd(4); k++) {
          const hay = todos(p); if (!hay.length) break;
          const uno = hay[rnd(hay.length)], q = rnd(10);
          if (q < 5) {   // mover a otra carpeta o a otra sección
            const propios = new Set([uno.x.id, ...todos({ a: uno.x.children }).map(y => y.x.id)]);
            const dest = [p.vida, p.salud, ...hay.filter(y => !propios.has(y.x.id)).map(y => y.x.children)];
            uno.l.splice(uno.l.indexOf(uno.x), 1); dest[rnd(dest.length)].push(uno.x);
          } else if (q < 7) uno.x.label = lado + k;
          else if (q === 7) uno.x.children.push(n(lado + 'nuevo' + k));
          else if (q === 8) { uno.l.splice(uno.l.indexOf(uno.x), 1); [uno.x, ...todos({ a: uno.x.children }).map(y => y.x)].forEach(y => borrados.add(y.id)); }
          else uno.x.notes = lado + k;
        }
        return { p, borrados };
      };
      const L = tocar('l'), C = tocar('c');
      casos++;
      const combinar = (l, c) => _mergeStates({ proyectos: clon(base) }, { proyectos: clon(l) }, { proyectos: clon(c) }).proyectos;
      const mal = (que, extra) => fallas.push({ caso, que, extra, base: ver(base), local: ver(L.p), nube: ver(C.p) });
      let out;
      try { out = combinar(L.p, C.p); } catch (e) { mal('error', String(e)); continue; }
      const mapa = p => new Map(todos(p).map(y => [y.x.id, y]));
      const mB = mapa(base), mL = mapa(L.p), mC = mapa(C.p), mO = mapa(out), ids = todos(out).map(y => y.x.id);
      if (new Set(ids).size !== ids.length) { mal('repetido', ver(out)); continue; }
      new Set([...mL.keys(), ...mC.keys()]).forEach(id => {
        const l = mL.get(id), c = mC.get(id), b = mB.get(id), o = mO.get(id);
        if (((l && c) || !b) && !o) mal('perdido ' + id, ver(out));
        if (l && c && b && o) ['label', 'notes'].forEach(k => { if (l.x[k] !== b.x[k] && c.x[k] === b.x[k] && o.x[k] !== l.x[k]) mal('cambio ' + k + ' de ' + id, ver(out)); if (c.x[k] !== b.x[k] && l.x[k] === b.x[k] && o.x[k] !== c.x[k]) mal('cambio ' + k + ' de ' + id, ver(out)); });
      });
      if (JSON.stringify(ver(combinar(out, C.p))) !== JSON.stringify(ver(out))) mal('repetir', [ver(out), ver(combinar(out, C.p))]);
    }
    return { casos, fallas };
  });
  expect(r.fallas).toEqual([]);
  expect(r.casos).toBe(4000);
  expect(consoleErrors).toEqual([]);
});

test('si acomodar lo movido falla, la sync sigue con la combinación de siempre', async ({ cmPage: p }) => {
  const r = await p.evaluate(() => {
    const n = (id, children) => ({ id, label: id, children: children || [] }), ev = [];
    const b = { proyectos: { vida: [n('A', [n('x')]), n('B')] } }, l = { proyectos: { vida: [n('A'), n('B', [n('x')])] } }, c = JSON.parse(JSON.stringify(b));
    c.proyectos.vida[0].children[0].label = 'X2';
    window._syncEv = t => ev.push(t); window._lugares = () => { throw new Error('prueba'); };
    const m = _mergeStates(b, l, c);
    return { ev, hayX: JSON.stringify(m).includes('X2') };
  });
  expect(r).toEqual({ ev: ['movidos-sin-acomodar'], hayX: true });
});
