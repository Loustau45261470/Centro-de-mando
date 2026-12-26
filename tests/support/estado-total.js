'use strict';
// Estado inventado con TODAS las claves de S, operaciones al azar sobre él y comparación contra un estado «verdad».
// Puro (sin DOM): lo usa la prueba en Node y, inyectado, en la página (window.ET). Datos inventados.
(function () {
  const clon = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const esObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const azar = semilla => { let r = (Math.abs(semilla) % 2147483646) + 1; const f = n => (r = (r * 48271) % 2147483647) % n; f(7); f(7); return f; };
  const DIAS = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
  const MESES = ['2026-11', '2026-12', '2027-01'], SECS = ['vida', 'finanzas', 'salud', 'conocimiento', 'ia'];
  const letras = rnd => 'v' + rnd(1e6).toString(36);

  // ── Catálogo ─────────────────────────────────────────────────────────────
  // Campo: [nombre, generador]. Tipos: T texto, N número, B sí/no.
  const T = rnd => letras(rnd), N = rnd => 1 + rnd(100000), B = rnd => !rnd(2);
  const F = spec => spec.split(' ').map(s => { const [n, t] = s.split(':'); return [n, t === 'N' ? N : t === 'B' ? B : T]; });
  const nuevo = (campos, fijo) => rnd => Object.assign({}, clon(fijo || {}), ...campos.map(([n, g]) => ({ [n]: g(rnd) })));

  const LISTAS = [];   // listas de registros con id: { sec, p: [ruta], campos, fijo }
  const lista = (sec, p, spec, fijo) => LISTAS.push({ sec, p: p.split('.'), campos: F(spec), fijo });
  lista('tareas', 'goalRepeats', 'text priority time', { q: 'ni', byDays: [1], startDate: DIAS[0], skips: [] });
  lista('gym', 'gyms', 'name'); lista('gym', 'exercises', 'name repMin:N repMax:N', { gymId: 's0', unit: 'kg', sets: [] });
  lista('gym', 'routines', 'name icon', { exercises: [] }); lista('gym', 'exerciseLibrary', 'name muscle notes', { archived: false });
  lista('salud', 'bodyWeight', 'value:N unit', { date: DIAS[0] }); lista('salud', 'photos', 'weight:N src', { date: DIAS[0] });
  lista('plata', 'subscriptions', 'name amount:N billingDay:N', { currency: 'ARS', accountId: 's0' });
  lista('plata', 'orders', 'name amount:N arrival deducted:B', { currency: 'ARS', accountId: 's0' });
  lista('plata', 'wishlist', 'name amount:N', { currency: 'ARS' });
  lista('plata', 'accountTypes', 'label icon color cash:B');
  lista('plata', 'cards', 'name limit:N closeDay:N dueDay:N', { openingUsed: 0, payAccountId: 's0' });
  lista('plata', 'cardCharges', 'name amount:N category', { cardId: 's0', date: DIAS[0], mode: 'now1', installments: 1 });
  lista('plata', 'cardPayments', 'amount:N note', { cardId: 's0', date: DIAS[0], accountId: 's0', kind: 'manual', key: 'k' });
  lista('plata', 'cardDues', 'amount:N', { cardId: 's0', due: DIAS[0] });
  lista('plata', 'coverCollections', 'date extraTxnId', { accountId: 's0', toAccountId: 's1', applied: [] });
  lista('plata', 'repartos', 'name amount:N category meses:N', { currency: 'ARS', accountId: 's0', desde: MESES[0], date: DIAS[0] });
  lista('plata', 'seasonals', 'name amount:N month:N category'); lista('plata', 'carteraTx', 'simbolo unidades:N precio:N resultado:N', { fecha: DIAS[0] });
  lista('plata', 'rendimientoFlujos', 'monto:N tipo moneda', { fecha: DIAS[0] });
  lista('plata', 'purchaseFunds', 'name emoji monthlyAmount:N condition', { accountId: 's0', createdMonth: MESES[0] });
  lista('plata', 'purchaseFundSpends', 'desc amount:N', { fundId: 's0', date: DIAS[0] });
  lista('plata', 'finObjectives', 'label real:N expected:N', { date: '10/26' });
  lista('estudio', 'lawMilestones', 'label real:N expected:N', { date: '01/01/26' }); lista('estudio', 'lawPlan', 'subject target');
  lista('estudio', 'cursada', 'titulo fecha hora done:B hechas:N', { tipo: 'tp', materia: 'Materia inventada', subjectId: 's1_1' });
  lista('estudio', 'sgc.finales', 'fecha nota tipo done:B', { subjectId: 's1_1' });
  lista('estudio', 'estudioMaterias', 'nombre anio:N', { subjectId: 's1_1' });
  lista('estudio', 'estudioPaginas', 'titulo texto fecha', { materiaId: 's0' });
  lista('notas', 'notas', 'titulo texto fecha', { categoria: 'x' }); lista('notas', 'notasSalud', 'titulo texto fecha tag', { categoria: 'x' });
  lista('notas', 'frasesPropias', 'texto autor fav:B', { creada: DIAS[0] });
  lista('notas', 'fichero', 'nombre apellido trabajo familia intereses');
  lista('notas', 'mapaIdeas.notes', 'texto editado', { tags: [], links: [], creado: DIAS[0] });
  lista('registros', 'registros', 'nombre pausado:B desde hasta', { frecuencia: { tipo: 'cada', cada: 2, unidad: 'h' }, preguntas: [] });
  lista('registros', 'registroRespuestas', 'actividad pensamiento energia:N', { registroId: 's0', fecha: DIAS[0] });
  lista('registros', 'aprendizajes', 'queHago contexto', { registroId: 's0', fecha: DIAS[0] });
  lista('jarvis', 'jarvisMemory', 'text', { fecha: DIAS[0] }); lista('jarvis', 'capturas', 'text', { fecha: DIAS[0] });
  lista('pomodoro', 'pomodoroHistory', 'minutes:N materia full:B', { date: DIAS[0] });
  lista('planner', 'planRecurring', 'text time dur:N', { byDays: [1] });
  lista('libros', 'libros.items', 'titulo autor estado pt:N cat fin', { notas: [], frases: [], aplicar: [] });
  lista('negocios', 'negocios.items', 'nombre estado', { notas: [], eco: [], vinculo: null });
  lista('negocios', 'negocios.sueltas', 'titulo texto fecha');
  lista('principios', 'principios.principios', 'enunciado porque haz noHagas fuente', { tipo: 'principio', seccion: 'Vida', habitosIds: [] });
  lista('principios', 'principios.categorias', 'nombre', { seccion: 'Vida' });
  lista('principios', 'principios.objetivos', 'texto horizonte estado fecha', { seccion: 'Vida', principiosIds: [], habitosIds: [] });
  SECS.forEach(s => {
    lista('recordatorios', 'reminders.' + s, 'title datetime priority');
    lista('ideas', 'ideas.' + s, 'title description notes');
    lista('habitos', 'habitTrackers.' + s, 'name emoji hora momento', { days: {} });
    lista('habitos', 'habitosArchivados.' + s, 'name emoji', { days: {}, archivadoEl: DIAS[0], orden: 0 });
    lista('objetivos', `monthlyGoals.${s}.2026-12`, 'text done:B');
  });
  ['gym'].forEach(() => lista('gym', 'routineLog.s0', 'vol:N sets:N duration:N', { date: DIAS[0], exSets: {} }));
  lista('estudio', 'lawProgress.years', 'label', { subjects: [] });
  lista('objetivos', 'annualGoals.2026', 'text area why link done:B', { milestones: [] });
  lista('objetivos', 'quarterlyObjectives.periods', 'label note', { flat: false, objectives: [] });
  MESES.forEach(m => { lista('presupuesto', `budgets.${m}.fixed`, 'name category unit v1:N v2:N v3:N'); lista('presupuesto', `budgets.${m}.reserved`, 'name category amount:N'); });
  DIAS.slice(0, 3).forEach(d => { lista('tareas', 'goals.' + d, 'text done:B priority time'); lista('planner', `dayPlan.${d}.tasks`, 'time priority:N text done:B'); });

  // Listas de adentro de un registro (se eligen sobre los dueños que existan en ese equipo).
  const HIJAS = [
    ['libros', 'libros.items', 'notas', 'titulo texto fecha'], ['libros', 'libros.items', 'frases', 'texto pag:N fav:B'], ['libros', 'libros.items', 'aplicar', 'texto ok:B hab tar'],
    ['negocios', 'negocios.items', 'notas', 'titulo texto fecha'], ['negocios', 'negocios.items', 'eco', 'concepto monto:N tipo moneda saldado:B vence'],
    ['objetivos', 'quarterlyObjectives.periods', 'objectives', 'text done:B category'], ['objetivos', 'annualGoals.2026', 'milestones', 'text date done:B'],
    ['gym', 'routines', 'exercises', 'name repMin:N repMax:N'], ['registros', 'registros', 'preguntas', 'texto tipo'], ['estudio', 'lawProgress.years', 'subjects', 'name done:B'],
  ].map(([sec, duenio, campo, spec]) => ({ sec, duenio: duenio.split('.'), campo, campos: F(spec) }));

  // Objetos por clave (fecha, ticker…) con campos.
  const MAPAS = [];
  const mapa = (sec, p, claves, spec, fijo) => MAPAS.push({ sec, p: p.split('.'), claves, campos: F(spec), fijo });
  mapa('salud', 'sleepLog', DIAS, 'bedtime waketime hours:N notes');
  mapa('gym', 'actividadesHechas', ['u1', 'u2', 'u3'], 'clave franja duracionMin:N proposito', { fecha: DIAS[0] });
  mapa('radar', 'radar.reglas', ['AAA', 'BBB', 'CCC'], 'compra:N venta:N'); mapa('radar', 'radar.tesis', ['AAA', 'BBB', 'CCC'], 'texto porque');
  mapa('radar', 'radar.siguiendo', ['AAA', 'BBB', 'CCC'], 'desde nota');
  mapa('cierre', 'monthClosings', MESES, 'cerradoAt totalAntes:N totalDespues:N'); mapa('cierre', 'annualClosings', ['2025', '2026'], 'paso:N descartado:B confirmadoAt');
  mapa('revision', 'revisionSemanal', ['2026-W50', '2026-W51', '2026-W52'], 'hechaEl nota', { promesas: [], movidas: [], archivadas: [] });
  mapa('foco', 'foco.dias', DIAS, 'atencion:N energia:N nota pregunta respuesta');
  mapa('reportes', 'reportes.items', ['2026-W50', '2026-W51', '2026-12'], 'hiceBien hiceMal aprendi mejorarProxima editadoEn');
  mapa('plata', 'txnCategories', ['c1', 'c2', 'c3'], 'label icon color section');
  mapa('plata', 'purchaseFundLog.s0', MESES, 'credited:N met:B');
  mapa('gym', 'planEntreno.fijo.0', ['p1', 'p2', 'p3'], 'o:N franja tipo id', { uid: 'p' }); mapa('gym', 'planEntreno.corridas', ['p1', 'p2', 'p3'], 'desde anulada:B');
  mapa('principios', 'principios.extras', ['q:t4-2026:1', 'q:t4-2026:2'], 'seccion categoriaId padreKey');

  // Objetos clave → valor suelto.
  const HOJAS = [];
  const hoja = (sec, p, claves, gen) => HOJAS.push({ sec, p: p.split('.'), claves, gen: gen || T });
  ['studyCalendar.days', 'workoutCalendar.days', 'financeCalendar.days'].forEach(p => hoja('calendarios', p, DIAS));
  hoja('gym', 'split', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']); hoja('gym', 'planEntreno.pendientes', DIAS);
  hoja('logros', 'achievementLog', ['a1', 'a2', 'a3']); hoja('planner', 'dayPlanner', DIAS);
  hoja('carrera', 'carrera.pick', ['s1', 's2', 's3']); hoja('carrera', 'carrera.regular', ['s1', 's2', 's3']);
  DIAS.slice(0, 3).forEach(d => hoja('planner', `dayPlan.${d}.grid`, ['9', '10', '11'], N));

  // Listas sin id (se combinan como conjunto).
  const CONJUNTOS = [['tareas', 'goalsDismissed.' + DIAS[0]], ['estudio', 'sgc.otros'], ['notas', 'mapaIdeas.suggestionLog'], ['gym', `workoutLog.${DIAS[0]}.s0`], ['gym', `workoutLog.${DIAS[1]}.s0`], ['gym', 'exerciseHistory.s0']]
    .map(([sec, p]) => ({ sec, p: p.split('.') }));
  // Valores sueltos.
  const SUELTOS = [['gym', 'currentGym', T], ['tareas', 'streak.count', N], ['otros', 'historicalDataLoaded', B], ['jarvis', 'agentChat.updatedAt', N],
    ['pomodoro', 'pomodoroRun.min', N], ['gym', 'activeRtnSession.routineId', T], ['notas', 'mapaIdeas.debateMode', B], ['objetivos', 'quarterlyObjectives.activePeriod', T],
    ['reportes', 'reportes.config.hora', T]].map(([sec, p, gen]) => ({ sec, p: p.split('.'), gen }));

  // Claves de S que quedan afuera: migraciones de una sola vez y el índice del archivo anual (lo escribe solo anual.js).
  const AFUERA = ['_archivo', '_habitosBaseCreados', '_libSeeded', '_libMigrated', 'ccSetAtRepair1', 'fixedExpenses', 'fixedExpenseLog', 'dieta'];

  // ── Acceso por ruta (segmento: clave o { id }) ───────────────────────────
  const texto = p => p.map(x => (typeof x === 'object' ? '#' + x.id : x)).join('/');
  const paso = (n, s) => n == null ? undefined : typeof s === 'object' ? (Array.isArray(n) ? n.find(x => x && x.id === s.id) : undefined) : n[s];
  const leer = (o, p) => p.reduce(paso, o);
  function asegurar(o, p) {   // contenedor de p[p.length-1]; null si falta un registro por id
    let n = o;
    for (let i = 0; i < p.length - 1; i++) {
      const s = p[i];
      if (typeof s === 'object') { n = paso(n, s); if (!n) return null; continue; }
      if (n[s] == null) n[s] = typeof p[i + 1] === 'object' ? [] : {};
      n = n[s];
    }
    return n;
  }
  // Aplica la operación. false = no corresponde en este estado (no existe, ya existe).
  function aplicar(o, op) {
    if (op.k === 'multi') { if (!op.ops.every(x => x.k === 'add' ? leer(o, x.p) === undefined : (x.k !== 'del' && x.k !== 'inc') || leer(o, x.p) !== undefined)) return false; op.ops.forEach(x => aplicar(o, x)); return true; }
    if (op.k === 'punto') { o.nwHistory = (o.nwHistory || []).filter(x => x.date !== op.v.date).concat(clon(op.v)); return true; }   // snapshotNW: un punto por día
    const fin = op.p[op.p.length - 1];
    if (op.k === 'mv') {   // mueve el registro a otra lista
      const de = leer(o, op.p.slice(0, -1)), r = de && paso(de, fin); if (!r) return false;
      de.splice(de.indexOf(r), 1); const c = asegurar(o, op.a.concat({ id: r.id })); if (!c) return false; c.push(r); return true;
    }
    if ((op.k === 'del' || op.k === 'inc') && leer(o, op.p) === undefined) return false;
    if (op.k === 'add' && leer(o, op.p) !== undefined) return false;
    if (op.k === 'edit' && leer(o, op.p.slice(0, -1)) === undefined) return false;
    const c = asegurar(o, op.p); if (!c) return false;
    if (op.k === 'del') {
      if (typeof fin === 'object') c.splice(c.findIndex(x => x.id === fin.id), 1); else delete c[fin];
      for (let n = op.p.length - 1; op.poda && n >= op.poda; n--) {   // como la app: un día o bloque vacío se borra
        const v = leer(o, op.p.slice(0, n)); if (v && !Object.keys(v).length) delete leer(o, op.p.slice(0, n - 1))[op.p[n - 1]]; else break;
      }
    } else if (op.k === 'inc') c[fin] += op.d;
    else if (op.k === 'push') (c[fin] || (c[fin] = [])).push(clon(op.v));
    else if (op.k === 'pull') { const l = c[fin] || [], i = l.findIndex(x => JSON.stringify(x) === JSON.stringify(op.v)); if (i < 0) return false; l.splice(i, 1); }
    else if (typeof fin === 'object') c.push(clon(op.v));
    else c[fin] = clon(op.v);
    return true;
  }
  // Rutas que una operación «ocupa»: el otro equipo no puede tocarlas hasta verla (si no, ganar la nube sería correcto).
  // Una tarea de día o un proyecto se reconoce por su id, no por dónde está: mudado y después borrado sigue siendo el mismo que el otro editó.
  const sinLugar = p => { const i = p[0] === 'goals' ? 2 : p[0] === 'proyectos' ? 4 : 0; return i && p[i] && p[i].id ? [p[0], '@'].concat(p.slice(i)) : p; };
  function llaves(op) {
    if (op.k === 'multi') return op.ops.flatMap(llaves);
    if (op.k === 'inc') return [];
    if (op.k === 'mv') return [texto(sinLugar(op.p)) + '/@lugar'];
    if (op.k === 'punto') return [];   // dos puntos del mismo día en los dos equipos no se bloquean (T12)
    if (op.k === 'push' || op.k === 'pull') return [texto(op.p) + '/=' + JSON.stringify(op.v)];
    return [texto(sinLugar(op.p))];
  }
  const chocan = (a, b) => a === b || a.startsWith(b + '/') || b.startsWith(a + '/');

  // ── Estado inicial ───────────────────────────────────────────────────────
  const SEMBRADAS = 3;
  function estadoBase() {
    const s = {}, rnd = azar(4242);
    const poner = (p, v) => { let n = s; p.slice(0, -1).forEach(k => { n = n[k] || (n[k] = {}); }); n[p[p.length - 1]] = v; };
    LISTAS.forEach(l => poner(l.p, Array.from({ length: SEMBRADAS }, (_, i) => Object.assign({ id: l.p.length > 1 ? 's' + i + '_' + l.p.join('-') : 's' + i }, nuevo(l.campos, l.fijo)(rnd)))));
    HIJAS.forEach(h => leer(s, h.duenio).forEach(d => { d[h.campo] = [0, 1].map(i => Object.assign({ id: 's' + i }, nuevo(h.campos)(rnd))); }));
    MAPAS.forEach(m => m.claves.slice(0, 2).forEach(k => poner(m.p.concat(k), nuevo(m.campos, m.fijo)(rnd))));
    HOJAS.forEach(h => h.claves.slice(0, 2).forEach(k => poner(h.p.concat(k), h.gen(rnd))));
    CONJUNTOS.forEach(c => poner(c.p, [{ v: 'base0' }, { v: 'base1' }]));
    SUELTOS.forEach(x => poner(x.p, x.gen(rnd)));
    poner(['accounts'], [0, 1, 2].map(i => ({ id: 's' + i, name: 'Cuenta ' + i, type: 'bank', balance: 1000000, currency: 'ARS', icon: 'x' })));
    poner(['transactions'], []); poner(['moves'], []);
    poner(['txnCategoriesSeeded'], true);   // en false la app vuelve a sembrar y reemplaza las categorías inventadas
    poner(['nwHistory'], [{ date: DIAS[0], value: 1 }]); poner(['accountHistory'], [{ date: DIAS[0], accountId: 's0', balance: 1 }]);
    poner(['_espacioHist'], [{ date: DIAS[0], kb: 1 }]);
    poner(['comidas', 'alimentos'], [0, 1, 2].map(i => ({ id: 's' + i, nombre: 'Alimento ' + i, unidad: 'u', comidas: ['cena'] })));
    poner(['comidas', 'registro', DIAS[0], 'cena', 's0'], { ok: true, cant: 1 });
    const nodo = (id, label, children) => ({ id, label, icon: 'x', open: false, description: '', notes: '', detailOpen: false, done: false, priority: '', dueDate: '', children: children || [] });
    s.proyectos = {}; SECS.forEach(sec => { s.proyectos[sec] = [nodo('c0' + sec, 'Carpeta A ' + sec, [nodo('t0' + sec, 'Tarea base ' + sec)]), nodo('c1' + sec, 'Carpeta B ' + sec)]; });
    return s;
  }

  // ── Generador de operaciones ─────────────────────────────────────────────
  // rol (solo Nivel B): { pre, par } = los dos equipos tocan campos y claves distintos y cada uno borra solo lo suyo.
  function generar(rnd, st, nid, rol) {
    const uno = a => a[rnd(a.length)];
    const campo = cs => { const x = rol ? cs.filter((_, i) => i % 2 === rol.par) : cs; return x.length ? uno(x) : null; };
    const claves = cs => rol ? cs.filter((_, i) => i % 2 === rol.par) : cs;
    const sobreLista = (sec, p, campos, fijo) => {
      const l = leer(st, p) || [], q = rnd(10), id = nid();
      if (q < 3 || !l.length) return { sec, k: 'add', p: p.concat({ id }), v: Object.assign({ id }, nuevo(campos, fijo)(rnd)) };
      const borrables = rol ? l.filter(x => String(x.id).startsWith(rol.pre)) : l;
      if (q < 5 && borrables.length) return { sec, k: 'del', p: p.concat({ id: uno(borrables).id }) };
      const c = campo(campos); if (!c) return null;
      return { sec, k: 'edit', p: p.concat({ id: uno(l).id }, c[0]), v: c[1](rnd) };
    };
    const q = rnd(20);
    if (q < 7) { const l = uno(LISTAS); return sobreLista(l.sec, l.p, l.campos, l.fijo); }
    if (q === 7) { const h = uno(HIJAS), d = leer(st, h.duenio) || []; return d.length ? sobreLista(h.sec, h.duenio.concat({ id: uno(d).id }, h.campo), h.campos) : null; }
    if (q === 8) {
      const m = uno(MAPAS), k = uno(claves(m.claves)), p = m.p.concat(k), hay = leer(st, p);
      if (!hay) return { sec: m.sec, k: 'add', p, v: nuevo(m.campos, m.fijo)(rnd) };
      if (!rol && !rnd(5)) return { sec: m.sec, k: 'del', p };
      const c = campo(m.campos); return c ? { sec: m.sec, k: 'edit', p: p.concat(c[0]), v: c[1](rnd) } : null;
    }
    if (q === 9) { const h = uno(HOJAS), p = h.p.concat(uno(claves(h.claves))); return leer(st, p) !== undefined && !rnd(4) ? { sec: h.sec, k: 'del', p } : { sec: h.sec, k: 'set', p, v: h.gen(rnd) }; }
    if (q === 10) {
      const c = uno(CONJUNTOS), l = leer(st, c.p) || [], mios = rol ? l.filter(x => String(x.v).startsWith(rol.pre)) : l;
      return mios.length && !rnd(3) ? { sec: c.sec, k: 'pull', p: c.p, v: uno(mios) } : { sec: c.sec, k: 'push', p: c.p, v: { v: nid() } };
    }
    if (q === 11) { if (rol) return null; const x = uno(SUELTOS); return { sec: x.sec, k: 'set', p: x.p, v: x.gen(rnd) }; }
    if (q === 12) {   // movimiento: registro + saldo de la cuenta
      const acc = 's' + rnd(3), l = (st.transactions || []).filter(t => !rol || t.id.startsWith(rol.pre));
      if (l.length && !rnd(3)) { const t = uno(l); return { sec: 'plata-movimientos', k: 'multi', ops: [{ k: 'del', p: ['transactions', { id: t.id }] }, { k: 'inc', p: ['accounts', { id: t.accountId }, 'balance'], d: t.type === 'income' ? -t.amount : t.amount }] }; }
      const id = nid(), t = { id, date: uno(DIAS), name: T(rnd), type: rnd(2) ? 'income' : 'expense', amount: 1 + rnd(900), currency: 'ARS', accountId: acc };
      return { sec: 'plata-movimientos', k: 'multi', ops: [{ k: 'add', p: ['transactions', { id }], v: t }, { k: 'inc', p: ['accounts', { id: acc }, 'balance'], d: t.type === 'income' ? t.amount : -t.amount }] };
    }
    if (q === 13) {   // traspaso entre cuentas
      const id = nid(), de = rnd(3), a = (de + 1) % 3, m = 1 + rnd(900);
      return { sec: 'plata-movimientos', k: 'multi', ops: [{ k: 'add', p: ['moves', { id }], v: { id, date: uno(DIAS), from: 's' + de, to: 's' + a, amount: m } }, { k: 'inc', p: ['accounts', { id: 's' + de }, 'balance'], d: -m }, { k: 'inc', p: ['accounts', { id: 's' + a }, 'balance'], d: m }] };
    }
    if (q === 14) { const sec = uno(SECS), h = leer(st, ['habitTrackers', sec]) || []; if (!h.length) return null; const p = ['habitTrackers', sec, { id: uno(h).id }, 'days', uno(claves(DIAS))]; return leer(st, p) && !rnd(3) ? { sec: 'habitos', k: 'del', p } : { sec: 'habitos', k: 'set', p, v: uno(['done', 'partial', 'missed', 'rest']) }; }
    if (q === 15) {   // comidas: destildar lo único del día borra el día (comidas.js)
      const p = ['comidas', 'registro', uno(DIAS.slice(0, 3)), uno(['cena', 'almuerzo']), uno(claves(['s0', 's1', 's2', 's0', 's1', 's2']))];
      return leer(st, p) ? { sec: 'comidas', k: 'del', p, poda: 3, vacia: 1 } : { sec: 'comidas', k: 'set', p, v: { ok: true, cant: 1 + rnd(9) } };
    }
    if (q === 16 || q === 17) {   // árbol de proyectos: alta, baja, edición y mudanza de carpeta
      const sec = uno(SECS), raiz = leer(st, ['proyectos', sec]) || [], carpetas = raiz.filter(n => n.id.startsWith('c'));
      if (!carpetas.length) return null;
      const c = uno(carpetas), base = ['proyectos', sec, { id: c.id }, 'children'], hijos = c.children || [], r = rnd(8), id = nid();
      if (r < 3 || !hijos.length) return { sec: 'proyectos', k: 'add', p: base.concat({ id }), v: { id, label: T(rnd), icon: 'x', description: '', notes: '', done: false, priority: '', dueDate: '', children: [] } };
      const x = uno(hijos), p = base.concat({ id: x.id });
      if (r === 3) return rol && !x.id.startsWith(rol.pre) ? null : { sec: 'proyectos', k: 'del', p };
      if (r === 4) { if (rol) return null; const otra = uno(carpetas.filter(o => o.id !== c.id)); return otra ? { sec: 'proyectos', k: 'mv', p, a: ['proyectos', sec, { id: otra.id }, 'children'] } : null; }
      const f = campo(F('done:B label description dueDate priority')); return f ? { sec: 'proyectos', k: 'edit', p: p.concat(f[0]), v: f[1](rnd) } : null;
    }
    if (q === 18) {   // pasar una tarea a otro día
      if (rol) return null;
      const d = rnd(3), l = leer(st, ['goals', DIAS[d]]) || []; if (!l.length) return null;
      return { sec: 'tareas', k: 'mv', p: ['goals', DIAS[d], { id: uno(l).id }], a: ['goals', DIAS[(d + 1) % 3]] };
    }
    // fotos de patrimonio: un punto por día (snapshotNW)
    if (rol) return null;
    return { sec: 'patrimonio', k: 'punto', p: ['nwHistory'], v: { date: uno(DIAS), value: N(rnd) } };
  }
  // En la verdad un registro que otro equipo mudó (tarea de día, proyecto de carpeta) se busca donde esté ahora, por su id.
  function dondeEsta(v, p) {
    if (!p || (p[0] !== 'goals' && p[0] !== 'proyectos')) return p;
    const i = p[0] === 'goals' ? 2 : 4, x = p[i];
    if (!x || leer(v, p.slice(0, i + 1)) !== undefined) return p;
    if (p[0] === 'goals') { const d = Object.keys(v.goals || {}).find(d => v.goals[d].some(g => g.id === x.id)); return d ? ['goals', d].concat(p.slice(i)) : p; }
    for (const sec of Object.keys(v.proyectos || {})) for (const c of v.proyectos[sec]) if ((c.children || []).some(n => n.id === x.id)) return ['proyectos', sec, { id: c.id }, 'children'].concat(p.slice(i));
    return p;
  }
  function aplicarVerdad(v, op) {
    if (op.k === 'multi') { op.ops.forEach(x => aplicarVerdad(v, x)); return true; }
    if (op.k === 'add') return aplicar(v, op);
    return aplicar(v, Object.assign({}, op, { p: dondeEsta(v, op.p) }));
  }

  // ── Comparación ──────────────────────────────────────────────────────────
  const conIds = a => a.length > 0 && a.every(x => esObj(x) && x.id != null);
  function canon(v) {
    if (Array.isArray(v)) {
      if (!v.length) return undefined;
      const a = v.map(canon);
      return conIds(v) ? a.sort((x, y) => String(x.id).localeCompare(String(y.id))) : a.sort((x, y) => (JSON.stringify(x) < JSON.stringify(y) ? -1 : 1));
    }
    if (esObj(v)) { const o = {}; Object.keys(v).sort().forEach(k => { const x = canon(v[k]); if (x !== undefined && k !== '_savedAt' && k !== '_wid') o[k] = x; }); return Object.keys(o).length ? o : undefined; }
    return v;
  }
  function diferencias(esp, hay, ruta, out) {
    if (JSON.stringify(esp) === JSON.stringify(hay)) return out;
    if (esp === undefined) out.push({ ruta, tipo: 'sobra', hay });
    else if (hay === undefined) out.push({ ruta, tipo: 'falta', esp });
    else if (Array.isArray(esp) && Array.isArray(hay) && conIds(esp) && conIds(hay)) {
      const e = new Map(esp.map(x => [x.id, x])), h = new Map(hay.map(x => [x.id, x]));
      if (h.size !== hay.length) out.push({ ruta, tipo: 'duplicado' });
      new Set([...e.keys(), ...h.keys()]).forEach(id => diferencias(e.get(id), h.get(id), ruta + '/#' + id, out));
    } else if (esObj(esp) && esObj(hay)) new Set([...Object.keys(esp), ...Object.keys(hay)]).forEach(k => diferencias(esp[k], hay[k], ruta ? ruta + '/' + k : k, out));
    else out.push({ ruta, tipo: 'distinto', esp, hay });
    return out;
  }
  // Controles propios, sin mirar la verdad.
  function controles(st, base) {
    const out = [];
    (st.accounts || []).forEach(a => {
      const b = base.accounts.find(x => x.id === a.id); if (!b) return;
      let s = b.balance;
      (st.transactions || []).forEach(t => { if (t.accountId === a.id && !t.pending) s += t.type === 'income' ? t.amount : -t.amount; });
      (st.moves || []).forEach(m => { if (m.from === a.id) s -= m.amount; if (m.to === a.id) s += m.amount; });
      if (s !== a.balance) out.push({ ruta: 'control/saldo/' + a.id, tipo: 'distinto', esp: s, hay: a.balance });
    });
    const dup = (l, ruta) => { if (!Array.isArray(l) || !conIds(l)) return; const v = new Set(); l.forEach(x => { if (v.has(x.id)) out.push({ ruta: 'control/repetido/' + ruta + '/#' + x.id, tipo: 'duplicado' }); v.add(x.id); }); };
    const andar = (n, r) => { if (Array.isArray(n)) { dup(n, r); n.forEach(x => andar(x, r + '/#' + (x && x.id))); } else if (esObj(n)) Object.keys(n).forEach(k => andar(n[k], r ? r + '/' + k : k)); };
    andar(st, '');
    const dias = new Map();
    Object.entries(st.goals || {}).forEach(([d, l]) => (l || []).forEach(g => { if (dias.has(g.id) && dias.get(g.id) !== d) out.push({ ruta: 'control/tarea-en-dos-dias/' + g.id, tipo: 'duplicado' }); dias.set(g.id, d); }));
    const f = (st.nwHistory || []).map(x => x.date); if (new Set(f).size !== f.length) out.push({ ruta: 'control/patrimonio-dos-puntos', tipo: 'duplicado' });
    const c = (st.accountHistory || []).map(x => x.date + '|' + x.accountId); if (new Set(c).size !== c.length) out.push({ ruta: 'control/cuenta-dos-puntos', tipo: 'duplicado' });
    return out;
  }
  const comparar = (verdad, st, base) => diferencias(canon(verdad) || {}, canon(st) || {}, '', []).concat(controles(st, base));
  // Ruta sin ids ni fechas: agrupa las fallas iguales.
  const grupo = d => d.tipo + ' ' + d.ruta.split('/').filter(x => !/^#|^\d{4}-|^s\d$|^[ct]\d(vida|finanzas|salud|conocimiento|ia)$|^(vida|finanzas|salud|conocimiento|ia)$/.test(x)).slice(0, 4).join('/').replace(/(control\/[a-z-]+).*/, '$1');

  const ET = { clon, azar, estadoBase, generar, aplicar, aplicarVerdad, llaves, chocan, texto, leer, canon, comparar, diferencias, grupo, LISTAS, HIJAS, MAPAS, HOJAS, CONJUNTOS, SUELTOS, AFUERA, DIAS, SECS };

  // ── Nivel A: dos equipos y una nube con _mergeStates (se ejecuta en la página) ──
  // Eventos: { t:'op', d, op } · { t:'sync', d, perdido } (perdido = la escritura llegó pero dio error).
  function correr(eventos, base, grabar) {
    const nube = { s: clon(base), ver: 0, visto: new Set() };
    const eq = [0, 1].map(() => ({ s: clon(base), anc: clon(base), visto: new Set(), propio: null }));
    const verdad = clon(base), cambios = [];
    const unir = (a, b) => b.forEach(x => a.add(x));
    const sync = (d, perdido) => {
      const e = eq[d];
      if (e.propio) e.anc = e.propio;   // la escritura propia sin confirmar llegó: es el ancestro, siga vigente o no (_adoptarPropia, _ancestroEnviado)
      e.propio = null;
      const nubeStr = JSON.stringify(nube.s);
      let toSave = e.s;
      if (nubeStr !== JSON.stringify(e.anc)) { toSave = window._mergeStates(e.anc, clon(e.s), JSON.parse(nubeStr)); e.s = clon(toSave); e.anc = JSON.parse(nubeStr); }
      unir(e.visto, nube.visto);
      if (JSON.stringify(toSave) === nubeStr) { e.anc = JSON.parse(nubeStr); return; }
      nube.s = clon(toSave); nube.ver++; unir(nube.visto, e.visto);
      if (perdido) e.propio = clon(toSave); else e.anc = clon(toSave);
    };
    const paso = ev => {
      if (ev.t === 'sync') { sync(ev.d, ev.perdido); return true; }
      const e = eq[ev.d], ll = llaves(ev.op);
      if (cambios.some(c => !e.visto.has(c.n) && c.ll.some(a => ll.some(b => chocan(a, b))))) return false;
      const op = ev.op, enArbol = op.p && op.p[0] === 'goals';
      const completa = enArbol && op.k === 'edit' && op.p[op.p.length - 1] === 'done' && op.v === true && leer(e.s, op.p) === false;
      if (!aplicar(e.s, op)) return false;
      // Regla de la app (T16, solo tareas del día): mudada en un equipo y completada en el otro sin verse, queda DONDE SE COMPLETÓ. La verdad no es
      // «se aplican las dos»: la mudanza se descarta (si vino después) o se deshace (si vino antes).
      const dato = {};
      if (enArbol && op.k === 'mv') Object.assign(dato, { mudado: op.p[op.p.length - 1].id, a: op.a });
      if (completa) Object.assign(dato, { hecho: op.p[op.p.length - 2].id });
      const sinVer = cambios.filter(c => !e.visto.has(c.n));
      if (!(dato.mudado && sinVer.some(c => c.hecho === dato.mudado))) aplicarVerdad(verdad, op);
      const mudanza = dato.hecho && sinVer.find(c => c.mudado === dato.hecho);
      if (mudanza) aplicarVerdad(verdad, { k: 'mv', p: mudanza.a.concat({ id: dato.hecho }), a: op.p.slice(0, -2) });
      const n = cambios.length; cambios.push(Object.assign({ n, ll }, dato)); e.visto.add(n);
      return true;
    };
    eventos.forEach(ev => { const ok = paso(ev); if (grabar && ok) grabar(ev); });
    [0, 1, 0, 1].forEach(d => sync(d, false));
    // El valor del último punto lo recalcula la app con los saldos combinados: acá se comparan los días, y que no se repitan (control).
    const soloDias = s => Object.assign({}, s, { nwHistory: (s.nwHistory || []).map(x => ({ date: x.date })).sort((x, y) => (x.date < y.date ? -1 : 1)), accountHistory: [] });
    const difs = comparar(verdad, nube.s, base).filter(d => !/^(nw|account)History/.test(d.ruta)).concat(comparar(soloDias(verdad), soloDias(nube.s), base).filter(d => /^nwHistory/.test(d.ruta)));
    eq.forEach((e, i) => diferencias(canon(nube.s), canon(e.s), '', []).forEach(x => difs.push({ ruta: x.ruta, tipo: 'equipo' + i + '≠nube' })));
    const orden = s => JSON.stringify(s, (k, v) => (Array.isArray(v) && conIds(v) ? v.map(x => Object.assign({}, x)) : v));
    return { difs, orden: orden(eq[0].s) !== orden(eq[1].s) || (!difs.length && orden(nube.s) !== orden(verdad)) };
  }
  function secuencia(semilla, base) {
    const rnd = azar(semilla), eventos = [];
    let k = 0;
    const sim = [clon(base), clon(base)];   // para elegir blancos que existan (aproximado; correr() descarta lo que no corresponda)
    const vueltas = 2 + rnd(3);
    for (let v = 0; v < vueltas; v++) {
      const n = 3 + rnd(10);
      for (let i = 0; i < n; i++) {
        const d = rnd(2), op = generar(rnd, sim[d], () => 'n' + d + '_' + semilla.toString(36) + '_' + k++);
        if (op && aplicar(sim[d], op)) eventos.push({ t: 'op', d, op });
      }
      const primero = rnd(2);
      [primero, 1 - primero].forEach(d => { if (rnd(5)) { eventos.push({ t: 'sync', d, perdido: semilla % 2 === 0 && !rnd(5) }); } });
      if (rnd(2)) eventos.push({ t: 'sync', d: rnd(2), perdido: false });
    }
    return eventos;
  }
  // Saca eventos mientras la misma falla siga apareciendo.
  function reducir(eventos, base, g) {
    const falla = ev => correr(ev, base).difs.some(d => grupo(d) === g);
    let ev = eventos.slice();
    for (let tam = Math.ceil(ev.length / 2); tam >= 1; tam = Math.floor(tam / 2))
      for (let i = ev.length - tam; i >= 0; i--) { const prueba = ev.slice(0, i).concat(ev.slice(i + tam)); if (falla(prueba)) { ev = prueba; i = Math.min(i, ev.length - tam + 1); } }
    ev = ev.map(e => (e.perdido && falla(ev.map(x => (x === e ? Object.assign({}, e, { perdido: false }) : x))) ? Object.assign({}, e, { perdido: false }) : e));
    return ev;
  }
  const contar = e => e.map(x => x.t === 'sync' ? `sync${x.d}${x.perdido ? '(dio error)' : ''}` : `eq${x.d}:${(x.op.ops || [x.op]).map(o => o.k + ' ' + texto(o.p) + (o.a ? ' → ' + texto(o.a) : '') + (o.k === 'punto' ? '=' + o.v.date : '')).join(' + ')}`).join(' ; ');

  // Fallas ya conocidas (auditoría 24/12/2026): caso MÍNIMO → código T#. Lo que no entra acá hace fallar la corrida.
  const CONOCIDAS = [
  ];
  const conocida = (g, ev) => (CONOCIDAS.find(c => c[2](g, ev) && !ev.some(e => e.perdido)) || [null])[0];

  function nivelA(semillas, opc) {
    const base = estadoBase(), grupos = {}, t0 = Date.now();
    let n = 0, conFalla = 0, orden = 0, ops = 0, msReducir = 0;
    const secciones = {};
    for (const semilla of semillas) {
      if (opc && opc.ms && Date.now() - t0 > opc.ms) break;
      const ev = secuencia(semilla, base), aplicados = [], modo = semilla % 2 ? '' : 'error:';
      const r = correr(ev, base, e => aplicados.push(e)); n++;
      aplicados.forEach(e => { if (e.op) { ops++; secciones[e.op.sec] = (secciones[e.op.sec] || 0) + 1; } });
      if (r.orden) orden++;
      if (!r.difs.length) continue;
      conFalla++;
      const vistos = new Set();
      for (const d of r.difs) {
        const g = grupo(d); if (vistos.has(g)) continue; vistos.add(g);
        const G = grupos[modo + g] || (grupos[modo + g] = { n: 0, reducidas: 0, casos: [] }); G.n++;
        if (G.reducidas >= 3) continue;   // se reducen unas pocas por grupo: alcanza para distinguir causas
        G.reducidas++;
        const t1 = Date.now(), min = reducir(aplicados, base, g); msReducir += Date.now() - t1;
        const t = conocida(g, min), perdido = min.some(e => e.perdido), clave = (t || 'NUEVA') + (perdido ? '+error' : '');
        const det = correr(min, base).difs.find(x => grupo(x) === g);
        if (det && !G.casos.some(c => c.clave === clave)) G.casos.push({ clave, t, semilla, pasos: contar(min), dif: JSON.stringify(det).slice(0, 260) });
      }
    }
    return { n, ops, conFalla, orden, grupos, secciones, ms: Date.now() - t0, msReducir };
  }
  Object.assign(ET, { correr, secuencia, reducir, contar, nivelA, CONOCIDAS });
  if (typeof module !== 'undefined' && module.exports) module.exports = ET; else window.ET = ET;
})();
