// Fallas menores de sincronización entre dos equipos. Datos inventados.
'use strict';
const { test, expect } = require('./support/fixtures');

test.beforeEach(async ({ cmPage: page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'una sola vez alcanza');
  await page.clock.setFixedTime(new Date(2026, 11, 3, 23, 41));
  await page.evaluate(() => {
    const clon = (o) => JSON.parse(JSON.stringify(o));
    const toasts = [];
    window.saveState = () => {}; window.confirm = () => true; window.showToast = (m) => toasts.push(String(m));
    window.T = {
      toasts, clon,
      // Dos equipos que parten de lo mismo y combinan sin haberse visto.
      dos(a, b) {
        const base = clon(S), equipo = (f) => { S = clon(base); f(); return clon(S); };
        const x = equipo(a), y = equipo(b);
        return { base, x, y, xy: clon(_mergeStates(clon(base), clon(x), clon(y))), yx: clon(_mergeStates(clon(base), clon(y), clon(x))) };
      },
      // Llega lo del otro equipo con la ventana abierta acá.
      remoto(cambio) { const base = clon(S), otro = clon(S); (0, eval)('(' + cambio + ')')(otro); S = clon(_mergeStates(base, clon(S), otro)); },
    };
  });
});
test.afterEach(async ({ consoleErrors }) => { expect(consoleErrors).toEqual([]); });

// ── T34: cierre del día hecho en los dos equipos ──
// Lo mismo que hace Foco.guardarDia: DEBO → metas de mañana + registro del día. Un renglón es { texto, hora?, goalId? } o el texto solo.
const PREPARAR_CIERRE = () => {
  S.goals = {}; S.foco = { dias: {}, pantalla: {}, chequeos: [], config: { horas: [] } };
  const DIA = '2026-12-03', MAN = '2026-12-04', vacio = T.clon(S);
  window.cierre = (renglones, previos = []) => {
    const debo = foSincronizarDebo(S, MAN, renglones.map((t) => Object.assign({ hora: '', goalId: '' }, typeof t === 'string' ? { texto: t } : t)), previos, uid);
    foGuardarDia(S.foco, DIA, 4, 4, '', { debo });
    return debo;
  };
  // Corrige el primer renglón como la ventana: conserva el goalId y manda el cierre anterior.
  window.corregir = (antes, texto) => cierre([Object.assign({}, antes[0], { texto })].concat(antes.slice(1)), antes);
  window.meta = (i = 0) => S.goals[MAN][i];
  // Metas («06:» = quedó en otro día, [x] hecha, @hora, !prioridad distinta de la del cierre) y renglones del registro («?» = apunta a una meta que no está).
  window.ver = (s) => {
    const todas = Object.keys(s.goals).sort().flatMap((f) => s.goals[f].map((g) => ({ f, g })));
    const metas = todas.map(({ f, g }) => (f === MAN ? '' : f.slice(8) + ':') + g.text + (g.done ? '[x]' : '') + (g.time ? '@' + g.time : '') + (g.priority === 'high' ? '' : '!' + g.priority)).sort().join(' ; ');
    const registro = ((s.foco.dias[DIA] || {}).debo || []).map((x) => (todas.some(({ g }) => g.id === x.goalId) ? '' : '?') + x.texto + (x.hora ? '@' + x.hora : '')).sort().join(' ; ');
    return metas + ' | ' + registro;
  };
  // Los dos parten de lo mismo y ninguno vio al otro. Primero publica uno; el otro combina, pasa por la red de bajas y publica; el primero
  // combina lo que recibe. Devuelve lo que ven los dos, en los dos sentidos. `despues`: el primero toca algo antes de recibir la combinación.
  window.dosEquipos = (a, b, despues) => {
    S = T.clon(vacio);
    const m = T.dos(a, b), une = (p, l, c) => T.clon(_mergeStates(T.clon(p), T.clon(l), T.clon(c)));
    const llano = (s) => ver(s).toLowerCase().replace(/ +/g, ' ').split(' | ').map((p) => p.split(' ; ').sort().join(' ; ')).join(' | ');
    const ida = (uno, otro) => {
      const junto = une(m.base, otro, uno), red = _redDeBajas(T.clon(uno), T.clon(junto), 'prueba');
      let suyo = uno;
      if (despues) { S = T.clon(uno); _bajasRetomar(); despues(); _bajasAnotar(); suyo = T.clon(S); }
      const final = une(uno, suyo, junto), n = JSON.stringify(final);
      const fijo = [une(junto, junto, final), une(m.base, final, final)].concat(despues ? [] : [une(m.base, otro, final), une(m.base, junto, uno), une(m.base, final, otro)].map((x) => (llano(x) === llano(final) ? final : x))).every((x) => JSON.stringify(x) === n);
      return ver(final) + (red ? ' RED' : '') + (fijo ? '' : ' CAMBIA') + (_redDeBajas(T.clon(junto), T.clon(final), 'prueba') ? ' RED2' : '');
    };
    return { ganaA: ida(m.x, m.y), ganaB: ida(m.y, m.x) };
  };
};
const igual = (v) => ({ ganaA: v, ganaB: v });

test('T34a: el mismo cierre en los dos equipos deja cada DEBO una sola vez', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => {
    const corto = (x) => ({ ganaA: x.ganaA.toLowerCase(), ganaB: x.ganaB.toLowerCase() });
    return {
      mismo: dosEquipos(() => cierre(['Informe', 'Gym']), () => cierre(['Informe', 'Gym'])),
      escrito: corto(dosEquipos(() => cierre(['Entregar  informe', 'Gym']), () => cierre(['GYM', 'entregar Informe']))),
      hora: dosEquipos(() => cierre([{ texto: 'Gym', hora: '08:30' }]), () => cierre(['Gym'])),
      datos: dosEquipos(() => { cierre(['Gym']); meta().done = true; }, () => { cierre(['Gym']); meta().priority = 'low'; meta().time = '09:00'; }),
      unaEnComun: dosEquipos(() => cierre(['Gym', 'Leer']), () => cierre(['Llamar', 'Gym'])),
    };
  });
  expect(r).toEqual({ mismo: igual('Gym ; Informe | Gym ; Informe'), escrito: { ganaA: 'entregar  informe ; gym | entregar  informe ; gym', ganaB: 'gym ; entregar informe | gym ; entregar informe' },
    hora: igual('Gym@08:30 | Gym@08:30'), datos: igual('Gym[x]@09:00!low | Gym'), unaEnComun: igual('Gym ; Leer ; Llamar | Gym ; Leer ; Llamar') });
});

test('T34a: lo que el otro equipo toca antes de recibir la combinación no trae de vuelta la repetida', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => {
    const c = () => cierre(['Gym']), con = (f) => dosEquipos(c, c, f);
    return { hecha: con(() => { meta().done = true; }), hora: con(() => { meta().time = '10:00'; }), texto: con(() => { meta().text = 'Correr'; }), borrada: con(() => { S.goals['2026-12-04'] = []; }),
      corregida: con(() => corregir(S.foco.dias['2026-12-03'].debo, 'Correr')) };
  });
  expect(r).toEqual({ hecha: igual('Gym[x] | Gym'), hora: igual('Gym@10:00 | Gym'), texto: igual('Correr | Gym'), borrada: igual(' | ?Gym'), corregida: igual('Correr | Correr') });
});

test('T34b/c: con textos distintos no se une nada, aunque el cierre haya empezado igual', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => ({
    corrige: dosEquipos(() => corregir(cierre(['Pagar alquiler']), 'Llamar al contador'), () => cierre(['Pagar alquiler'])),
    distinto: dosEquipos(() => corregir(cierre(['Gym']), 'Correr'), () => corregir(cierre(['Gym']), 'Nadar')),
    renombra: dosEquipos(() => { cierre(['Gym']); meta().text = 'Llamar a Juan'; }, () => cierre(['Gym'])),
    otroDia: dosEquipos(() => { cierre(['Gym']); S.goals['2026-12-06'] = S.goals['2026-12-04'].splice(0); }, () => cierre(['Gym'])),
  }));
  expect(r).toEqual({ corrige: igual('Llamar al contador ; Pagar alquiler | Llamar al contador ; Pagar alquiler'), distinto: igual('Correr ; Nadar | Correr ; Nadar'),
    renombra: igual('Gym ; Llamar a Juan | Gym ; Gym'), otroDia: igual('06:Gym ; Gym | Gym ; Gym') });
});

test('T34: dos iguales anotadas a propósito en un equipo siguen siendo dos, y lo que no creó el cierre no se une', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => {
    const dobles = () => { const d = cierre(['Correr', 'Gym']); corregir(d, 'Gym'); };
    return { dobles: dosEquipos(dobles, () => cierre(['Leer'])), contraUna: dosEquipos(dobles, () => cierre(['Gym'])), lasDos: dosEquipos(dobles, dobles),
      aMano: dosEquipos(() => { S.goals['2026-12-04'] = [{ id: 'mano', text: 'Gym', done: false, priority: 'high', time: null }]; }, () => cierre(['Gym'])),
      archivada: dosEquipos(() => { cierre(['Gym']); meta().archived = true; }, () => cierre(['Gym'])) };
  });
  expect(r).toEqual({ dobles: igual('Gym ; Gym ; Leer | Gym ; Gym ; Leer'), contraUna: igual('Gym ; Gym | Gym ; Gym'), lasDos: igual('Gym ; Gym | Gym ; Gym'), aMano: igual('Gym ; Gym | Gym'), archivada: igual('Gym ; Gym | Gym ; Gym') });
});

test('T34d: DEBO ya sincronizada, uno le corrige el texto y el otro la toca sin verlo', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => {
    const con = (otro) => {
      S.goals = {}; S.foco.dias = {};
      const ya = cierre(['Gym']), m = T.dos(() => corregir(ya, 'Correr'), otro), v = (s) => ver(s).split(' | ')[0];
      return [v(m.xy), v(m.yx)].join(' / ');
    };
    return { hecha: con(() => { meta().done = true; }), prioridad: con(() => { meta().priority = 'low'; }),
      dia: con(() => { S.goals['2026-12-06'] = S.goals['2026-12-04'].splice(0); }), hora: con(() => { meta().time = '10:00'; }), nada: con(() => {}) };
  });
  if (process.env.VER) console.log('T34d ' + JSON.stringify(r));
  expect(r).toEqual({ hecha: 'Correr[x] / Correr[x]', prioridad: 'Correr!low / Correr!low', dia: '06:Correr / 06:Correr', hora: 'Correr@10:00 / Correr@10:00', nada: 'Correr / Correr' });
});

test('T34: si unir las DEBO falla, queda lo combinado sin ese paso', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => {
    const m = T.dos(() => cierre(['Gym']), () => { cierre(['Gym']); S.foco.dias['2026-12-01'] = { debo: 7 }; });
    m.x.foco.dias['2026-12-01'] = { debo: 7 };   // registro ilegible en los dos: el paso falla
    return ver(_mergeStates(m.base, m.x, m.y));
  });
  expect(r).toBe('Gym ; Gym | Gym ; Gym');
});

test('T34: ventana del cierre abierta con la DEBO repetida: cambiarle la hora usa la que quedó y no pierde lo del otro equipo', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => {
    const base = T.clon(S);
    cierre(['Gym']); const otro = T.clon(S); otro.goals['2026-12-04'][0].id = 'delotro'; otro.foco.dias['2026-12-03'].debo[0].goalId = 'delotro'; otro.goals['2026-12-04'][0].priority = 'low';
    const dr = _foDraftHoy(); dr.debo[0].hora = '07:00';
    S = T.clon(_mergeStates(base, T.clon(S), otro));
    Foco.guardarDia();
    return { ver: ver(S), id: S.goals['2026-12-04'].map((g) => g.id) };
  });
  expect(r).toEqual({ ver: 'Gym@07:00!low | Gym@07:00', id: ['delotro'] });
});

test('T34: dos renglones con la misma meta y distinto texto se ven los dos y ninguno se pisa', async ({ cmPage: page }) => {
  await page.evaluate(PREPARAR_CIERRE);
  const r = await page.evaluate(() => {
    // DEBO ya sincronizada que cada equipo corrigió distinto: el registro combinado trae las dos versiones con el mismo goalId.
    S.goals['2026-12-04'] = [{ id: 'abc123', text: 'Correr', done: false, debo: true }];
    foGuardarDia(S.foco, '2026-12-03', 4, 4, '', { debo: [{ texto: 'Correr', hora: '', goalId: 'abc123' }, { texto: 'Correr', hora: '09:00', goalId: 'abc123' }, { texto: 'Nadar', hora: '', goalId: 'abc123' }] });
    const ventana = _foCampos('2026-12-03').debo;
    cierre(ventana.filter((x) => x.texto), ventana);
    return { ventana: ventana.map((x) => x.texto), metas: S.goals['2026-12-04'].map((g) => g.text), distintas: new Set(S.foco.dias['2026-12-03'].debo.map((x) => x.goalId)).size };
  });
  expect(r).toEqual({ ventana: ['Correr', 'Nadar', ''], metas: ['Correr', 'Nadar'], distintas: 2 });
});

// ── T35: «Editar alimento» abierto mientras llega un cambio del otro equipo ──
const PREPARAR_ALIMENTO = async (page) => {
  await page.evaluate(() => {
    S.comidas = { alimentos: [{ id: 'a1', nombre: 'Avena', unidad: 'g', sana: true, comidas: ['desayuno'] }], registro: {} };
    comAbrirAlimento('a1');
  });
  await expect(page.locator('#modal-comida-alimento')).toHaveClass(/open/);
};
const alimentos = (page) => page.evaluate(() => T.clon(S.comidas.alimentos));

test('T35: guardar escribe solo lo cambiado en la ventana', async ({ cmPage: page }) => {
  await PREPARAR_ALIMENTO(page);
  await page.locator('#comAlimComidas .com-chip[data-v="cena"]').click();
  await page.evaluate(() => T.remoto((s) => Object.assign(s.comidas.alimentos[0], { nombre: 'Avena integral', unidad: 'u', sana: false, comidas: ['desayuno', 'merienda'] })));
  await page.evaluate(() => comGuardarAlimento());
  const [a] = await alimentos(page);
  expect({ ...a, comidas: [...a.comidas].sort() }).toEqual({ id: 'a1', nombre: 'Avena integral', unidad: 'u', sana: false, comidas: ['cena', 'desayuno', 'merienda'] });
  await expect(page.locator('#modal-comida-alimento')).not.toHaveClass(/open/);
});

test('T35: si se borró en el otro equipo, avisa y la ventana queda abierta', async ({ cmPage: page }) => {
  await PREPARAR_ALIMENTO(page);
  await page.locator('#comAlimNombre').fill('Avena fina');
  await page.evaluate(() => T.remoto((s) => { s.comidas.alimentos = []; }));
  await page.evaluate(() => comGuardarAlimento());
  expect(await alimentos(page)).toEqual([]);
  expect(await page.evaluate(() => T.toasts)).toContain('Este alimento se borró en el otro equipo');
  await expect(page.locator('#modal-comida-alimento')).toHaveClass(/open/);
  await expect(page.locator('#comAlimNombre')).toHaveValue('Avena fina');
});

// ── T38: peso cargado por voz en los dos equipos el mismo día ──
test('T38: el peso dictado en los dos equipos deja un solo registro del día', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const dia = (s) => s.bodyWeight.filter((e) => e.date === getActiveDate()).map((e) => [e.id, e.value]);
    const decir = (v) => () => JARVIS_BRAIN.execute('log_bodyweight', { value: v });
    S.bodyWeight = [];
    const hoy = getActiveDate();   // _today() de JARVIS
    const nuevo = T.dos(decir(80), decir(81));
    S.bodyWeight = [{ id: 'viejo1', date: hoy, value: 79, unit: 'kg' }];
    const viejo = T.dos(decir(80), decir(81));
    return { nuevo: [dia(nuevo.xy), dia(nuevo.yx)].map((l) => l.length), viejo: [dia(viejo.xy), dia(viejo.yx)].map((l) => l.map((e) => e[0])) };
  });
  expect(r.nuevo).toEqual([1, 1]);
  expect(r.viejo, 'el registro viejo con id al azar sigue siendo el del día').toEqual([['viejo1'], ['viejo1']]);
});

// ── T38b: peso en unidades distintas ──
test('T38b: con el peso de hoy ya cargado en kg, dictar en libras no mezcla el número de uno con la unidad del otro', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const dia = (s) => s.bodyWeight.filter((e) => e.date === getActiveDate()).map((e) => [e.value, e.unit]);
    const decir = (value, unit) => () => JARVIS_BRAIN.execute('log_bodyweight', { value, unit });
    S.bodyWeight = [{ id: 'viejo1', date: getActiveDate(), value: 80, unit: 'kg' }];
    const m = T.dos(decir(176, 'lb'), decir(81, 'kg'));
    const dicho = JARVIS_BRAIN.auditLog().some((e) => e.desc === 'Registró peso: 176lb');
    S.bodyWeight = [{ id: 'viejo2', date: getActiveDate(), value: 176, unit: 'lb' }];
    const n = T.dos(decir(81, 'kg'), decir(180, 'lb'));
    return { x: dia(m.x), xy: dia(m.xy), yx: dia(m.yx), dicho, lx: dia(n.x), lxy: dia(n.xy), lyx: dia(n.yx) };
  });
  expect(r).toEqual({ x: [[79.8, 'kg']], xy: [[81, 'kg']], yx: [[79.8, 'kg']], dicho: true, lx: [[178.6, 'lb']], lxy: [[180, 'lb']], lyx: [[178.6, 'lb']] });
});

test('T38b: dictado sin unidad, el peso está en la unidad del registro de hoy', async ({ cmPage: page }) => {
  const r = await page.evaluate(() => {
    const con = (reg, value, unit) => {
      S.bodyWeight = reg ? [Object.assign({ id: 'w1', date: getActiveDate() }, reg)] : [];
      JARVIS_BRAIN.execute('log_bodyweight', { value, unit });
      const e = S.bodyWeight.find((x) => x.date === getActiveDate());
      return e.value + ' ' + e.unit;
    };
    const lb = con({ value: 180, unit: 'lb' }, 176), dicho = JARVIS_BRAIN.auditLog().some((e) => e.desc === 'Registró peso: 176lb');
    return { lb, dicho, kg: con({ value: 80, unit: 'kg' }, 81), sinRegistro: con(null, 81), kgDicho: con({ value: 180, unit: 'lb' }, 80, 'kg') };
  });
  expect(r).toEqual({ lb: '176 lb', dicho: true, kg: '81 kg', sinRegistro: '81 kg', kgDicho: '176.4 lb' });
});
