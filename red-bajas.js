'use strict';
// ════════════════════════════════════════════════════════════════════════
// RED DE BAJAS — «nada se borra de la nube si no lo borraste en este equipo».
//
// Regla fija, sin IA ni servicios externos. Archivo puro (sin DOM, sin S global):
// lo usa app.js como window.CMRedBajas y las pruebas con require().
//
//   · libro de bajas  → anotar(): lo que estaba en el guardado anterior y ya no está en S = borrado acá.
//   · la red          → faltantes(): está en la nube, no está en lo que se va a subir y nadie lo borró acá.
//                       reponer(): lo devuelve a su lista, en la posición de la nube.
//
// Clave de baja: 'clave|id'; si el grupo o el padre definen el lugar, 'clave|padre|id' (rutina, libro, negocio, mes, trimestre).
// Tareas del día y proyectos: 'clave|id' a secas, porque cambiar de día, de carpeta o de sección no es borrar.
// ════════════════════════════════════════════════════════════════════════

const CMRedBajas = (() => {
  // Listas protegidas: arrays de registros con `id` en la raíz del estado (o en RUTAS), o un objeto de listas { grupo: [] }.
  // `cursada` lleva la sección en la clave (`cursada.<nombre>`); `routineLog` la rutina delante del id, `monthlyGoals` sección y
  // mes, y las metas trimestrales su período. En tareas, proyectos (árbol), recordatorios, hábitos y metas del año no: mover,
  // archivar o cambiar de año no es borrar. Ítems sin id: se ignoran. Una lista con tope automático no puede entrar: lo que el tope saca volvería siempre.
  // PRINCIPALES (plata y cursada): el vigilante nunca les saca la copia para hacerle lugar a las demás.
  const PRINCIPALES = ['cardPayments', 'cardCharges', 'cardDues', 'cards', 'accounts', 'accountTypes', 'transactions', 'moves',
    'subscriptions', 'orders', 'repartos', 'carteraTx', 'coverCollections', 'finObjectives', 'cursada', 'negocios', 'negociosEco',
    'purchaseFunds', 'purchaseFundSpends', 'rendimientoFlujos'];
  const COLECCIONES = PRINCIPALES.concat(['notas', 'notasSalud', 'estudioMaterias', 'estudioPaginas', 'goalRepeats', 'planRecurring',
    'frasesPropias', 'registros', 'registroRespuestas', 'aprendizajes', 'wishlist', 'fichero', 'lawPlan', 'reminders', 'habitTrackers',
    'annualGoals', 'routineLog', 'libros', 'librosNotas', 'librosFrases', 'librosAplicar', 'negociosSueltas', 'negociosNotas',
    'principios', 'principiosObjetivos', 'finales', 'ideas', 'goals', 'proyectos', 'monthlyGoals', 'qPeriodos', 'quarterlyObjectives',
    'seasonals', 'routines', 'alimentos', 'suplementos', 'capturas', 'jarvisMemory', 'sesionesEntreno']);   // red-bajas-jarvis: dejaron de tener tope (T47)
  // Listas que no cuelgan de la raíz con el nombre de su clave.
  const RUTAS = { libros: ['libros', 'items'], negocios: ['negocios', 'items'], negociosSueltas: ['negocios', 'sueltas'],
    principios: ['principios', 'principios'], principiosObjetivos: ['principios', 'objetivos'], finales: ['sgc', 'finales'], ideas: ['mapaIdeas', 'notes'],
    qPeriodos: ['quarterlyObjectives', 'periods'], alimentos: ['comidas', 'alimentos'],
    suplementos: ['suplementos', 'items'] };
  // Listas de adentro de cada registro, { campo: clave }. PADRE es lo mismo al revés.
  const HIJAS = { libros: { notas: 'librosNotas', frases: 'librosFrases', aplicar: 'librosAplicar' }, negocios: { notas: 'negociosNotas', eco: 'negociosEco' },
    qPeriodos: { objectives: 'quarterlyObjectives' } };
  const PADRE = {};
  Object.keys(HIJAS).forEach(p => Object.values(HIJAS[p]).forEach(h => { PADRE[h] = p; }));
  // Los archivados comparten clave con los hábitos vivos (van después: con un id en los dos lados manda el vivo).
  const ALIAS = { habitosArchivados: 'habitTrackers' };
  const RAICES = COLECCIONES.concat(Object.keys(ALIAS));
  const POR_SECCION = ['cursada', 'reminders', 'habitTrackers', 'habitosArchivados', 'annualGoals', 'routineLog', 'goals'];
  // Carpetas que workspace.js arma de fábrica, con id al azar en cada equipo (solo importa si están vacías).
  const DE_FABRICA = ['Proyectos personales', 'Proyectos financieros', 'Proyectos de salud', 'Proyectos de estudio', 'Proyectos de IA'];
  // Registros de muestra que initRoutines vuelve a insertar con el mismo id: no se protegen ni se anotan.
  const DE_MUESTRA = /^log_(push|pull|legs)_ref$/;
  const NOMBRES = {
    cardPayments: ['pago de tarjeta', 'pagos de tarjeta'], cardCharges: ['compra con tarjeta', 'compras con tarjeta'],
    cardDues: ['vencimiento de tarjeta', 'vencimientos de tarjeta'], cards: ['tarjeta', 'tarjetas'], accounts: ['cuenta', 'cuentas'],
    accountTypes: ['tipo de cuenta', 'tipos de cuenta'], transactions: ['movimiento', 'movimientos'],
    moves: ['traspaso entre cuentas', 'traspasos entre cuentas'], subscriptions: ['suscripción', 'suscripciones'],
    orders: ['pedido', 'pedidos'], repartos: ['gasto repartido', 'gastos repartidos'], carteraTx: ['venta de cartera', 'ventas de cartera'],
    coverCollections: ['cobro de compra cubierta', 'cobros de compras cubiertas'],
    finObjectives: ['objetivo financiero', 'objetivos financieros'], cursada: ['ítem de cursada', 'ítems de cursada'],
    notas: ['nota', 'notas'], notasSalud: ['nota de salud', 'notas de salud'], estudioMaterias: ['materia de estudio', 'materias de estudio'],
    estudioPaginas: ['página de estudio', 'páginas de estudio'], goalRepeats: ['tarea que se repite', 'tareas que se repiten'],
    planRecurring: ['actividad que se repite', 'actividades que se repiten'], frasesPropias: ['frase propia', 'frases propias'],
    registros: ['formulario de Registros', 'formularios de Registros'], registroRespuestas: ['respuesta de Registros', 'respuestas de Registros'],
    aprendizajes: ['aprendizaje', 'aprendizajes'], wishlist: ['objetivo de compra', 'objetivos de compra'],
    fichero: ['persona del fichero', 'personas del fichero'], lawPlan: ['materia del plan', 'materias del plan'],
    reminders: ['recordatorio', 'recordatorios'], habitTrackers: ['hábito', 'hábitos'],
    annualGoals: ['meta del año', 'metas del año'], routineLog: ['sesión de entrenamiento', 'sesiones de entrenamiento'],
    libros: ['libro', 'libros'], librosNotas: ['nota de libro', 'notas de libros'], librosFrases: ['frase de libro', 'frases de libros'],
    librosAplicar: ['pendiente de libro', 'pendientes de libros'], negocios: ['negocio', 'negocios'],
    negociosEco: ['movimiento de negocio', 'movimientos de negocios'], negociosNotas: ['nota de negocio', 'notas de negocios'],
    negociosSueltas: ['idea suelta de negocios', 'ideas sueltas de negocios'], principios: ['principio', 'principios'],
    principiosObjetivos: ['objetivo de Principios', 'objetivos de Principios'], finales: ['final', 'finales'], ideas: ['idea del mapa', 'ideas del mapa'],
    goals: ['tarea del día', 'tareas del día'], proyectos: ['proyecto o tarea de proyecto', 'proyectos o tareas de proyecto'],
    monthlyGoals: ['meta del mes', 'metas del mes'], qPeriodos: ['trimestre de metas', 'trimestres de metas'],
    quarterlyObjectives: ['meta trimestral', 'metas trimestrales'],
    purchaseFunds: ['fondo de compra', 'fondos de compra'], purchaseFundSpends: ['compra de un fondo', 'compras de fondos'],
    rendimientoFlujos: ['aporte, retiro o cobro de inversiones', 'aportes, retiros o cobros de inversiones'],
    seasonals: ['gasto estacional', 'gastos estacionales'], routines: ['rutina', 'rutinas'], alimentos: ['alimento', 'alimentos'], suplementos: ['suplemento', 'suplementos'],
    capturas: ['idea capturada con JARVIS', 'ideas capturadas con JARVIS'], jarvisMemory: ['recuerdo de JARVIS', 'recuerdos de JARVIS'],
    sesionesEntreno: ['registro de entrenamiento', 'registros de entrenamiento'],
  };
  const DIAS_LIBRO = 30;

  const esObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const conId = x => esObj(x) && x.id != null && x.id !== '';
  // Los trimestres viejos 'q2-2026' pasan a 't2-2026' (app.js _migrateQToT): la clave no cambia con el renombre.
  const idDe = (clave, x) => (clave === 'qPeriodos' ? String(x.id).replace(/^q(?=\d-)/, 't') : String(x.id));

  // [clave, lista, ruta, lo que va delante del id, 'raíz.grupo' si la clave no lo dice] de cada lista protegida, padres primero.
  function listas(estado) {
    const out = [];
    if (!esObj(estado)) return out;
    const sumar = (clave, lista, ruta, pre, en) => {
      out.push([clave, lista, ruta, pre, en]);
      const hijas = HIJAS[clave];
      if (hijas) lista.forEach(x => {
        if (!conId(x)) return;
        const id = idDe(clave, x);
        Object.keys(hijas).forEach(c => { if (Array.isArray(x[c])) sumar(hijas[c], x[c], ruta.concat({ id, clave }, c), id + '|'); });
      });
    };
    // Árbol de proyectos: la lista de cada carpeta, después de la de su carpeta. Los hijos se ubican por el id del padre, esté donde esté.
    const arbol = (lista, ruta, en) => {
      const tab = en.split('.', 2).join('.');
      out.push(['proyectos', lista, ruta, '', en]);
      lista.forEach(x => {
        if (conId(x) && Array.isArray(x.children) && x.children.length) arbol(x.children, ['proyectos', { nodo: String(x.id) }], tab + '.' + x.id);
      });
    };
    RAICES.forEach(k => {
      const ruta = RUTAS[k] || [k], v = ruta.reduce((o, p) => (o == null ? undefined : o[p]), estado), clave = ALIAS[k] || k;
      if (k === 'proyectos') { if (esObj(v)) Object.keys(v).forEach(t => { if (Array.isArray(v[t])) arbol(v[t], [k, t], k + '.' + t); }); }
      else if (k === 'monthlyGoals') {
        if (esObj(v)) Object.keys(v).forEach(s => {
          if (esObj(v[s])) Object.keys(v[s]).forEach(m => { if (Array.isArray(v[s][m])) sumar(k, v[s][m], [k, s, m], s + '|' + m + '|'); });
        });
      }
      else if (Array.isArray(v)) sumar(clave, v, ruta, '');
      else if (POR_SECCION.includes(k) && esObj(v)) Object.keys(v).forEach(s => {
        if (!Array.isArray(v[s])) return;
        if (k === 'cursada') sumar(k + '.' + s, v[s], [k, s], '');
        else if (k === 'routineLog') sumar(k, v[s], [k, s], s + '|');
        else sumar(clave, v[s], [k, s], '', k + '.' + s);
      });
    });
    return out;
  }

  // 'clave|id' → 'raíz.grupo' de lo que no lo lleva en la clave (recordatorios, hábitos, metas del año, tareas del día) y
  // 'proyectos.sección[.id del padre]' de los proyectos: para reponerlo donde estaba.
  function rutas(estado) {
    const out = {};
    listas(estado).forEach(([clave, lista, , , en]) => lista.forEach(x => {
      if (!en || !conId(x)) return;
      const k = clave + '|' + x.id;
      if (!out[k]) out[k] = en;
    }));
    return out;
  }

  // Clave del libro, negocio, trimestre o carpeta que contiene a `k`; null si no está dentro de ninguno. En proyectos el padre no
  // está en la clave: sale de `en` (ver rutas).
  function padre(k, en) {
    const [clave, id] = String(k).split('|');
    if (clave !== 'proyectos') return PADRE[clave] ? PADRE[clave] + '|' + id : null;
    const p = String(en || '').split('.').slice(2).join('.');
    return p ? 'proyectos|' + p : null;
  }

  const esPrincipal = k => PRINCIPALES.includes(String(k).split('|')[0].split('.')[0]);

  // Nombre legible de un registro (panel y vigilante); en los textos largos, las primeras palabras. '' si no tiene.
  function titulo(r) {
    const x = r || {};
    const t = [x.name, x.title, x.titulo, x.label, x.desc, x.concept, x.nombre && [x.nombre, x.apellido].filter(Boolean).join(' '), x.simbolo,
      x.subject, x.text, x.texto, x.concepto, x.enunciado, x.materia, x.queHago, x.actividad, x.pensamiento, x.suceso, x.contexto, x.note].find(v => typeof v === 'string' && v.trim());
    return t ? t.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  }

  // Libros, negocios, trimestres y carpetas: el registro va con lo de adentro vacío (cada cosa de adentro tiene su propia clave).
  function solo(clave, x) {
    if (clave === 'proyectos') return Array.isArray(x.children) && x.children.length ? Object.assign({}, x, { children: [] }) : x;
    if (!HIJAS[clave]) return x;
    const out = Object.assign({}, x);
    Object.keys(HIJAS[clave]).forEach(c => { if (Array.isArray(out[c])) out[c] = []; });
    return out;
  }

  // Map 'clave|id' → registro. Ids repetidos: queda el primero.
  function ids(estado) {
    const out = new Map();
    listas(estado).forEach(([clave, lista, , pre]) => lista.forEach(x => {
      if (!conId(x) || (clave === 'routineLog' && DE_MUESTRA.test(x.id))) return;
      const k = clave + '|' + pre + idDe(clave, x);
      if (out.has(k)) return;
      // La copia de un fondo lleva sus meses (`_log`), para que también vuelvan si se recupera desde el panel (ver armar).
      const log = clave === 'purchaseFunds' && estado.purchaseFundLog && estado.purchaseFundLog[x.id];
      out.set(k, log ? Object.assign({}, x, { _log: log }) : solo(clave, x));
    }));
    return out;
  }

  // Libro de bajas { 'clave|id': ts }. `previos` = ids del guardado anterior (null: todavía no hay con qué comparar).
  // Un id que vuelve a existir (deshacer, recrear) sale del libro; las entradas de más de 30 días se limpian.
  function anotar(bajas, previos, actuales, ahora) {
    const out = Object.assign({}, bajas);
    let cambio = false;
    if (previos) for (const k of previos.keys()) if (!actuales.has(k)) { out[k] = ahora; cambio = true; }
    Object.keys(out).forEach(k => {
      if (actuales.has(k) || !(ahora - out[k] <= DIAS_LIBRO * 864e5)) { delete out[k]; cambio = true; }
    });
    return { bajas: out, cambio };
  }

  // Carpeta de fábrica sin tocar que falta porque `estado` tiene la suya (mismo nombre, otro id): no se perdió nada.
  // `en`: rutas() del estado donde estaba; con algo adentro nunca cuenta como repetida.
  function fabricaRepetida(k, reg, estado, en) {
    if (!k.startsWith('proyectos|') || !esObj(reg) || !DE_FABRICA.includes(reg.label) || reg.description || reg.notes) return false;
    return Object.values((estado && estado.proyectos) || {}).some(t => Array.isArray(t) && t.some(n => n && n.label === reg.label))
      && !Object.keys(en).some(x => padre(x, en[x]) === k);
  }

  // Lo que está en la nube, no está en aGuardar y no figura en el libro de bajas. Lo de adentro de un libro, negocio, trimestre
  // o carpeta borrado acá tampoco cuenta, aunque lo haya sumado otro equipo.
  function faltantes(nube, aGuardar, bajas) {
    const hay = ids(aGuardar), libro = bajas || {}, out = [];
    const borrado = k => Object.prototype.hasOwnProperty.call(libro, k);
    let en = null;   // solo si falta algún proyecto
    ids(nube).forEach((reg, k) => {
      if (hay.has(k) || borrado(k)) return;
      const i = k.indexOf('|'), clave = k.slice(0, i);
      // Compra de un fondo borrado acá (la sumó otro equipo): tampoco vuelve.
      if (clave === 'purchaseFundSpends' && !hay.has('purchaseFunds|' + reg.fundId) && borrado('purchaseFunds|' + reg.fundId)) return;
      if (clave === 'proyectos' && !en) en = rutas(nube);
      // Se sube hasta el primer contenedor que sigue estando.
      for (let p = padre(k, en && en[k]); p && !hay.has(p); p = padre(p, en && en[p])) if (borrado(p)) return;
      if (clave === 'proyectos' && fabricaRepetida(k, reg, aGuardar, en)) return;
      out.push({ k, clave, id: k.slice(i + 1), reg });
    });
    return out;
  }

  // Registro que vuelve. Lo de adentro, solo si también se pidió: lo borrado a propósito no está entre los faltantes.
  // Una carpeta vuelve vacía: sus hijos pedidos entran después, cada uno como un faltante más.
  function entero(clave, x, pedidos) {
    const out = JSON.parse(JSON.stringify(clave === 'proyectos' ? solo(clave, x) : x));
    Object.entries(HIJAS[clave] || {}).forEach(([c, hija]) => {
      if (Array.isArray(out[c])) out[c] = out[c].filter(h => !conId(h) || pedidos.has(hija + '|' + idDe(clave, x) + '|' + h.id));
    });
    return out;
  }

  // Lista de nodos con los hijos del nodo `id` cambiados por fn, esté a la profundidad que esté; la misma lista si no está.
  function enNodo(lista, id, fn) {
    if (!Array.isArray(lista)) return lista;
    for (let i = 0; i < lista.length; i++) {
      const x = lista[i];
      if (!esObj(x)) continue;
      const h = conId(x) && String(x.id) === id ? cambiar(x.children, [], fn) : enNodo(x.children, id, fn);
      if (h !== x.children) { const out = lista.slice(); out[i] = Object.assign({}, x, { children: h }); return out; }
    }
    return lista;
  }

  // `nodo` con la lista de `ruta` cambiada por fn(lista) (null = sin cambios), copiando solo las ramas tocadas. El mismo `nodo`
  // si la forma es inesperada (no se pisa) o el libro o negocio de la ruta no está.
  function cambiar(nodo, ruta, fn) {
    if (!ruta.length) return nodo != null && !Array.isArray(nodo) ? nodo : fn(nodo || []) || nodo;
    const [paso, ...resto] = ruta;
    if (paso.nodo !== undefined) {   // hijos de una carpeta, en la sección donde esté
      for (const t in nodo) {
        const v = enNodo(nodo[t], paso.nodo, fn);
        if (v !== nodo[t]) return Object.assign({}, nodo, { [t]: v });
      }
      return nodo;
    }
    if (typeof paso === 'object') {
      const i = Array.isArray(nodo) ? nodo.findIndex(x => conId(x) && idDe(paso.clave, x) === paso.id) : -1;
      if (i < 0) return nodo;
      const v = cambiar(nodo[i], resto, fn);
      if (v === nodo[i]) return nodo;
      const out = nodo.slice(); out[i] = v;
      return out;
    }
    if (nodo != null && !esObj(nodo)) return nodo;
    const antes = nodo ? nodo[paso] : undefined, v = cambiar(antes, resto, fn);
    return v === antes ? nodo : Object.assign({}, nodo, { [paso]: v });
  }

  // Copia de aGuardar con los faltantes devueltos a la lista (sección, libro…) donde están en la nube, detrás del mismo vecino.
  // No muta las entradas.
  function reponer(aGuardar, nube, faltan) {
    if (!faltan || !faltan.length) return aGuardar;
    const pedidos = new Set(faltan.map(f => f.k));
    let out = aGuardar;
    listas(nube).forEach(([clave, de, ruta, pre]) => {
      if (!de.some(x => conId(x) && pedidos.has(clave + '|' + pre + idDe(clave, x)))) return;
      out = cambiar(out, ruta, res => {
        const presentes = new Set(res.filter(conId).map(x => idDe(clave, x)));
        const detras = new Map();   // id del vecino presente (null = al principio) → registros a insertar
        let vecino = null;
        de.forEach(x => {
          if (!conId(x)) return;
          const id = idDe(clave, x);
          if (presentes.has(id)) { vecino = id; return; }
          if (!pedidos.delete(clave + '|' + pre + id)) return;   // no pedido, o ya repuesto (id repetido en la nube)
          if (!detras.has(vecino)) detras.set(vecino, []);
          detras.get(vecino).push(entero(clave, x, pedidos));
        });
        if (!detras.size) return null;
        const final = (detras.get(null) || []).slice();
        res.forEach(x => {
          final.push(x);
          const id = conId(x) ? idDe(clave, x) : null;
          if (id !== null && detras.has(id)) { final.push(...detras.get(id)); detras.delete(id); }
        });
        return final;
      });
    });
    // El fondo vuelve con sus meses ya evaluados: sin ellos pfCatchUp los evaluaría de nuevo y podría volver a debitar.
    faltan.forEach(f => {
      const de = f.clave === 'purchaseFunds' && nube.purchaseFundLog && nube.purchaseFundLog[f.id];
      if (!de) return;
      const log = out.purchaseFundLog || {};
      out = Object.assign({}, out, { purchaseFundLog: Object.assign({}, log, { [f.id]: Object.assign(JSON.parse(JSON.stringify(de)), log[f.id]) }) });
    });
    return out;
  }

  // Árbol con los proyectos de `entradas`, cada uno bajo su padre; el padre que no viene queda como hueco con su id.
  function armarArbol(entradas) {
    const nodos = new Map(), tabs = {}, propios = new Set(entradas.map(([k]) => k.slice(k.indexOf('|') + 1)));
    const nodo = id => nodos.get(id) || nodos.set(id, { id, children: [] }).get(id);
    const raiz = tab => tabs[tab] || (tabs[tab] = []);
    entradas.forEach(([k, reg, en]) => {
      if (!en) return;
      const id = k.slice(k.indexOf('|') + 1), tab = en.split('.')[1], p = padre(k, en), n = nodo(id);
      Object.assign(n, JSON.parse(JSON.stringify(reg)), { children: n.children });
      if (!p) { raiz(tab).push(n); return; }
      const pid = p.slice(p.indexOf('|') + 1);
      if (!nodos.has(pid) && !propios.has(pid)) raiz(tab).push(nodo(pid));
      nodo(pid).children.push(n);
    });
    return tabs;
  }

  // Estado con solo esos registros en su lugar, para devolverlos con reponer(). entradas: [[clave de baja, registro, 'raíz.grupo']].
  // El libro o negocio que no viene en las entradas queda como hueco con su id (no hay que pedirlo).
  function armar(entradas) {
    const out = {};
    const listaEn = ruta => {
      const o = ruta.slice(0, -1).reduce((n, p) => n[p] || (n[p] = {}), out), fin = ruta[ruta.length - 1];
      return o[fin] || (o[fin] = []);
    };
    const esArbol = e => e[0].startsWith('proyectos|'), arbol = entradas.filter(esArbol);
    if (arbol.length) out.proyectos = armarArbol(arbol);
    entradas.filter(e => !esArbol(e)).sort((a, b) => !!padre(a[0]) - !!padre(b[0])).forEach(([k, reg, en]) => {   // padres primero
      const partes = k.split('|'), [clave, id] = partes, copia = JSON.parse(JSON.stringify(reg)), p = PADRE[clave];
      if (clave === 'purchaseFunds' && copia._log) { (out.purchaseFundLog || (out.purchaseFundLog = {}))[id] = copia._log; delete copia._log; }
      const enClave = clave === 'routineLog' || clave === 'monthlyGoals';   // la lista sale de la propia clave
      if (!p) { listaEn(enClave ? partes.slice(0, -1) : en ? en.split('.') : RUTAS[clave] || clave.split('.')).push(copia); return; }
      const lista = listaEn(RUTAS[p]), campo = Object.keys(HIJAS[p]).find(c => HIJAS[p][c] === clave);
      let duenio = lista.find(x => String(x.id) === id);
      if (!duenio) lista.push(duenio = { id });
      (duenio[campo] || (duenio[campo] = [])).push(copia);
    });
    return out;
  }

  // «1 pago de tarjeta, 2 compras con tarjeta» a partir de las claves 'clave|id' (solo conteos).
  function resumen(claves) {
    const n = new Map();
    (claves || []).forEach(k => { const c = String(k).split('|')[0].split('.')[0]; n.set(c, (n.get(c) || 0) + 1); });
    return [...n].map(([c, q]) => q + ' ' + (NOMBRES[c] ? NOMBRES[c][q === 1 ? 0 : 1] : c)).join(', ');
  }

  return { COLECCIONES, DIAS_LIBRO, ids, rutas, padre, esPrincipal, titulo, anotar, fabricaRepetida, faltantes, reponer, armar, resumen };
})();

if (typeof window !== 'undefined') window.CMRedBajas = CMRedBajas;
if (typeof module !== 'undefined' && module.exports) module.exports = CMRedBajas;
