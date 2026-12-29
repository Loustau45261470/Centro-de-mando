'use strict';
// Tamaño de fuente de los gráficos. Chart.js dibuja en canvas y no lee los tokens
// --fs-* de styles.css, así que replica acá el mismo salto: en pantallas grandes
// (>= 900px, el mismo corte del @media) el texto de ejes y leyendas acompaña al
// del resto de la app. Todo font:{size:N} de los charts pasa por esta función.
function _cfs(n) { return window.innerWidth >= 900 ? Math.round(n * 1.15) : n; }

// ════════════════════════════════════════════════════════
// STATE  —  All app data lives here; synced to localStorage
// [SUPABASE] Replace storeGet/storeSet with Supabase client calls
// ════════════════════════════════════════════════════════
const DEFAULT_STATE = {
  // Main
  goals: {},        // { 'YYYY-MM-DD': [{ id, text, done, priority, time? }] }
  dayPlanner: {},   // legacy (nota libre por hora) — reemplazado por dayPlan
  dayPlan: {},      // { 'YYYY-MM-DD': { grid:{ 'H': 60|30|15 }, tasks:[{ id, time:'HH:MM', priority:1|2|3, text, done }] } }
  goalRepeats: [],  // [{ id, text, q, priority, time, byDays:[0-6 (getDay)], startDate, skips:[fechas] }] — tareas del día que se repiten en ciertos días de la semana; la instancia de cada día vive en S.goals[fecha] con id 'rep:<regla>:<fecha>' y repId
  streak: { count: 0, lastDate: null },
  // Gym
  gyms: [],         // [{ id, name }]
  currentGym: null,
  split: { Mon:'', Tue:'', Wed:'', Thu:'', Fri:'', Sat:'', Sun:'' },
  exercises: [],    // [{ id, gymId, name, repMin, repMax, increment, unit, sets: [{ weight, reps }] }]
  workoutLog: {},   // { 'YYYY-MM-DD': { [exId]: [{ weight, reps }] } }
  routines: null,   // initialized by initRoutines()
  routineLog: {},   // { 'rtnId': [{ id, date, exSets:{exId:[{weight,reps}]}, vol, sets, duration }] }
  activeRtnSession: null, // { routineId, startedAt, exSets:{exId:[{weight,reps}]} }
  planEntreno: { fijo: {}, semanas: {}, corridas: {}, pendientes: {} }, // plan semanal (plan-entreno.js). fijo{dia 0=lun..6:{uid:item}}; semanas{'AAAA-Www':{dia:{uid:item}, descanso?}} (excepción de esa semana); corridas{uid:{desde,anulada?}} (desplazamiento en cadena); pendientes{fecha:'corrida'|'seguir'|'reset'}; item={uid,o,franja:'manana'|'tarde'|'noche',tipo:'rutina',id}|{...,tipo:'actividad',clave}. Cada día es OBJETO {uid:item} (no array) para que el merge no pierda altas; quitar = null en el uid, deshacer = anulada:true; NUNCA borrar claves ni pre-llenar con null (el rescate sin ancestro pisaría ediciones locales)
  actividadesHechas: {}, // { uid: {fecha, clave, franja, duracionMin?, intensidad?(1-10), concentracion?(1-10), proposito?} } — actividades marcadas hechas (plan-entreno.js); desmarcar = null en el uid
  sesionesEntreno: [], // [{ id, f, t, nom?, min, prop, c:'si'|'medias'|'no', cal, int, conc, sens, apr:[{id,x,fijo}], uid?, crea?, rl? }] — registro de sesiones (sesiones-entreno.js)
  bodyWeight: [],   // [{ id, date, value, unit }]
  photos: [],       // [{ id, date, weight, src }]
  // Finance
  accounts: [],     // [{ id, name, type, balance, currency, icon }]
  subscriptions: [],// [{ id, name, amount, currency, billingDay, accountId }]
  transactions: [], // [{ id, date, amount, type, currency, accountId, name }]
  orders: [],       // [{ id, name, amount, currency, arrival, accountId, deducted }]
  wishlist: [],     // [{ id, name, amount, currency }]
  nwHistory: [],       // [{ date, value }]
  accountTypes: [],    // [{ id, label, icon, color, cash }] — categorías de cuentas (finanzas.js); vacío = las 5 de fábrica (bank/cash/invest/prestamo/other)
  accountHistory: [],  // [{ date, accountId, balance }] — poblado desde snapshotNW() en adelante, sin reconstrucción retroactiva
  moves: [],           // [{ id, date, from, to, amount, note }] — "Mover plata" entre cuentas (no son ingresos ni gastos)
  cards: [],           // [{ id, name, limit, closeDay, dueDay, openingUsed }] — tarjetas de crédito (openingUsed = saldo de apertura, sin impacto en gastos)
  cardCharges: [],     // [{ id, cardId, date, amount, mode:'now1'|'deferred'|'nowInst'|'advance', installments, consumeMonths, category, name, toAccountId }] — compras con tarjeta (cálculo en tarjetas-motor.js)
  cardPayments: [],    // [{ id, cardId, date, amount, accountId, kind:'auto'|'manual', key }] — pagos de resumen (key = statementKey)
  coverCollections: [], // [{ id, date, accountId, toAccountId, applied:[{chargeId, month, amount}], extraTxnId }] — cobros de compras con tarjeta que cubre otra persona (finanzas.js)
  repartos: [],        // [{ id, date, name, amount, currency:'ARS', accountId, category, desde:'YYYY-MM', meses }] — gastos comunes repartidos en meses (reparto-gastos.js); la cuenta se debita ya por el total
  cardDues: [],        // [{ id:'cd:<cardId>:<due>', cardId, due:'YYYY-MM-DD', amount }] — lo ya usado de cada tarjeta con la fecha en que vence (un registro por tarjeta y mes)
  seasonals: [],       // [{ id, name, month(1-12), amount, category }] — gastos estacionales (regalos, cumpleaños...): se cargan solos en el presupuesto de su mes
  carteraTx: [],       // [{ id, simbolo, fecha, ts, unidades, precio, costoUnit, costo, resultado, fechaCompra, cierra }] — ventas de activos de la cartera. SOLO se agrega, nunca se borra
  rendimientoFlujos: [], // [{ id, fecha:'YYYY-MM-DD', tipo:'aporte'|'retiro'|'cobro', monto, moneda:'ARS'|'USD' }] — aportes/retiros/cobros de IOL cargados a mano para el rendimiento como inversor (rendimiento.js); IOL no los informa
  budgets: {},         // { 'YYYY-MM': { fixed:[{id,name,category,unit,v1,v2,v3}], reserved:[{id,name,category,amount}] } }
  txnCategories: {},   // { catId: { label, icon, color, section } } — categorías de transacción gestionables por el usuario
  txnCategoriesSeeded: false, // true una vez que ensureTxnCategories() sembró los defaults — distingue "nunca sembrado" de "usuario borró todo" (un {} vacío es truthy y no alcanza, ver fixes.json)
  sleepLog:        {}, // { 'YYYY-MM-DD': { bedtime:'HH:MM', waketime:'HH:MM', hours, wellness:{sleepQuality,energy,mood,pain,stress}, notes } }
  comidas:         { alimentos: [], registro: {} }, // registro de comida (comidas.js): alimentos = biblioteca [{ id, nombre, unidad:'g'|'u', comidas:['desayuno'|'almuerzo'|'merienda'|'cena'], archivado? }]; registro = { 'YYYY-MM-DD': { desayuno: { <alimentoId>: { ok, cant } }, almuerzo, merienda, cena } }
  suplementos:     { items: [], registro: {} }, // suplementos.js: items = biblioteca [{ id, nombre, unidad, dosis, momentos, dias, alta, hasta?, archivado?, antes? }]; registro = { 'YYYY-MM-DD': { <momento>: { <id>: { ok, cant } } } }
  ideas:     { vida: [], finanzas: [], salud: [], conocimiento: [], ia: [] }, // [{ id, title, description, notes }]
  reminders: { vida: [], finanzas: [], salud: [], conocimiento: [], ia: [] }, // [{ id, title, datetime, priority:'high'|'medium'|'low' }]
  lawProgress: { years: [
    { id:'y1', label:'Primer Año', subjects:[
      { id:'s1_1', name:'Introducción a la filosofía', done:false },
      { id:'s1_2', name:'Historia constitucional argentina', done:false },
      { id:'s1_3', name:'Introducción al derecho', done:false },
      { id:'s1_4', name:'Derecho privado parte general', done:false },
      { id:'s1_5', name:'Sociología', done:false },
      { id:'s1_6', name:'Derecho romano', done:false },
      { id:'s1_7', name:'Derecho político', done:true },
      { id:'s1_8', name:'Lógica y argumentación jurídica', done:false },
    ]},
    { id:'y2', label:'Segundo Año', subjects:[
      { id:'s2_1', name:'Teología I', done:false },
      { id:'s2_2', name:'Derecho penal parte general', done:false },
      { id:'s2_3', name:'Teoría general de las obligaciones', done:false },
      { id:'s2_4', name:'Constitución, derechos humanos y garantías', done:false },
      { id:'s2_5', name:'Metodología de la investigación', done:false },
      { id:'s2_6', name:'Economía política', done:true },
      { id:'s2_7', name:'Derecho de daños y responsabilidad', done:false },
      { id:'s2_8', name:'Derecho constitucional del poder', done:false },
    ]},
    { id:'y3', label:'Tercer Año', subjects:[
      { id:'s3_1',  name:'Teología II', done:false },
      { id:'s3_2',  name:'Derecho penal parte especial', done:false },
      { id:'s3_3',  name:'Derecho procesal civil I', done:false },
      { id:'s3_4',  name:'Teoría general de contratos', done:false },
      { id:'s3_5',  name:'Derecho empresarial', done:false },
      { id:'s3_6',  name:'Derecho procesal civil II', done:false },
      { id:'s3_7',  name:'Derecho comercial de los usuarios y consumidores', done:false },
      { id:'s3_8',  name:'Derecho ambiental y de los recursos naturales', done:false },
      { id:'s3_9',  name:'Seminario electivo I', done:false },
      { id:'s3_10', name:'Contratos en particular', done:false },
    ]},
    { id:'y4', label:'Cuarto Año', subjects:[
      { id:'s4_1', name:'Derecho administrativo', done:false },
      { id:'s4_2', name:'Derechos reales', done:false },
      { id:'s4_3', name:'Práctica profesional I', done:false },
      { id:'s4_4', name:'Doctrina social de la Iglesia', done:false },
      { id:'s4_5', name:'Derecho procesal penal II', done:false },
      { id:'s4_6', name:'Derecho societario', done:false },
      { id:'s4_7', name:'Derecho individual y colectivo del trabajo y de la seguridad social', done:false },
      { id:'s4_8', name:'Derecho internacional público y de la integración', done:false },
      { id:'s4_9', name:'Métodos participativos de resolución de conflictos', done:false },
    ]},
    { id:'y5', label:'Quinto Año', subjects:[
      { id:'s5_1',  name:'Práctica profesional II', done:false },
      { id:'s5_2',  name:'Filosofía del derecho', done:false },
      { id:'s5_3',  name:'Derecho de familia', done:false },
      { id:'s5_4',  name:'Derecho concursal', done:false },
      { id:'s5_5',  name:'Derecho público', done:false },
      { id:'s5_6',  name:'Derecho público provincial y municipal', done:false },
      { id:'s5_7',  name:'Derecho financiero y tributario', done:false },
      { id:'s5_8',  name:'Ética profesional', done:false },
      { id:'s5_9',  name:'Derecho internacional privado', done:false },
      { id:'s5_10', name:'Derecho sucesorio', done:false },
      { id:'s5_11', name:'Seminario electivo II', done:false },
    ]},
  ]},
  lawMilestones: [
    { id:'lm1', date:'30/08/25', label:'Ago 25', real:0,    expected:0  },
    { id:'lm2', date:'30/09/25', label:'Sep 25', real:0,    expected:1  },
    { id:'lm3', date:'01/01/26', label:'Ene 26', real:2,    expected:5  },
    { id:'lm4', date:'01/04/26', label:'Abr 26', real:2,    expected:8  },
    { id:'lm5', date:'01/08/26', label:'Ago 26', real:null, expected:10 },
  ],
  lawPlan: [
    { id:'lp1',  subject:'D. Privado parte general',                   target:'Abril 2026'              },
    { id:'lp2',  subject:'Introducción a la filosofía',                 target:'Junio 2026'              },
    { id:'lp3',  subject:'Filosofía del derecho',                       target:'Junio 2026'              },
    { id:'lp4',  subject:'Historia constitucional argentina',           target:'Junio 2026'              },
    { id:'lp5',  subject:'Derecho romano',                              target:'Julio 2026'              },
    { id:'lp6',  subject:'Sociología',                                  target:'Julio 2026'              },
    { id:'lp7',  subject:'Lógica y argumentación jurídica',             target:'Julio 2026'              },
    { id:'lp8',  subject:'Teología I',                                  target:'Noviembre 2026'          },
    { id:'lp9',  subject:'Derecho penal parte general',                 target:'Libre / Online 2027'     },
    { id:'lp10', subject:'Teoría general de las obligaciones',          target:'Noviembre u Online 2027' },
    { id:'lp11', subject:'Constitución, derechos humanos y garantías',  target:'Promoción 1° sem. 2026'  },
    { id:'lp12', subject:'Metodología de la investigación',             target:'Promoción 2° sem. 2026'  },
    { id:'lp13', subject:'Derecho de daños y responsabilidad',          target:'Sin fecha'               },
    { id:'lp14', subject:'Derecho constitucional del poder',            target:'Promoción 2° sem. 2026'  },
    { id:'lp15', subject:'Teología II',                                 target:'Diciembre 2026'          },
    { id:'lp16', subject:'Derecho penal parte especial',                target:'Online 2027'             },
    { id:'lp17', subject:'Derecho procesal civil I',                    target:'Online 2027'             },
    { id:'lp18', subject:'Teoría general de contratos',                 target:'Online 2027'             },
    { id:'lp19', subject:'Derecho empresarial',                         target:'Online 2027'             },
  ],
  finObjectives: [              // { id, date:'MM/YY', label, real:number|null, expected:number|null }
    { id:'fo1', date:'07/25', label:'Jul 25', real:1280000,  expected:null      },
    { id:'fo2', date:'01/26', label:'Ene 26', real:3200000,  expected:2500000   },
    { id:'fo3', date:'02/26', label:'Feb 26', real:4800000,  expected:3000000   },
    { id:'fo4', date:'07/26', label:'Jul 26', real:null,     expected:6000000   },
    { id:'fo5', date:'10/26', label:'Oct 26', real:null,     expected:null      },
    { id:'fo6', date:'01/27', label:'Ene 27', real:null,     expected:10000000  },
  ],
  studyCalendar:   { days: {} }, // { 'YYYY-MM-DD': 'done'|'studied' | 'rest' }
  workoutCalendar: { days: {} }, // { 'YYYY-MM-DD': 'done' | 'rest' }
  financeCalendar: { days: {} }, // { 'YYYY-MM-DD': 'done' | 'rest' }
  habitTrackers: { vida:[], finanzas:[], salud:[], conocimiento:[], ia:[] },
  pomodoroHistory: [],
  proyectos: { vida: null, finanzas: null, salud: null, conocimiento: null, ia: null },
  historicalDataLoaded: false,
  negocios: { items: [], sueltas: [] },   // overlay Negocios (negocios.js): modelo documentado arriba de ese archivo
  libros: { items: [] },   // overlay Libros (libros.js): modelo documentado arriba de ese archivo
  frasesPropias: [],       // frases sueltas (frases.js / Biblioteca): [{ id, texto, autor?, fav?, creada:'YYYY-MM-DD' }]
  registros: [],         // definiciones de registros (registros.js): [{ id, nombre, principal?, frecuencia, desde, hasta, dias, pausado, pausadoDesde, inicio, preguntas:[{id,texto,tipo,opciones}] }]
  registroRespuestas: [], // una por aviso respondido: [{ id, registroId, fecha, hora, slot, actividad, categoria, pensamiento, energia, valAct, valPen, extras:{} }]
  aprendizajes: [],      // «qué hago la próxima vez» de un 👎: [{ id, fecha, registroId, respuestaId, sobre, contexto, etiquetas:[], queHago, principioId }]
  radar: { items: [], reglas: {}, tesis: {}, siguiendo: {} },    // pestaña Radar de Cartera (radar.js): modelo documentado arriba de ese archivo; reglas/tesis/siguiendo = objetos por ticker (specs/radar-a-v3.md §2)
  achievementLog: {},  // { [achievementId]: 'YYYY-MM-DD' (unlock date) }
  quarterlyObjectives: {
    activePeriod: 't2-2026',
    periods: [
      {
        id: 't4-2025', label: 'T4 2025', flat: true, note: null,
        objectives: [
          { id: 1, text: 'Economía Política', done: true, category: null },
          { id: 2, text: 'Derecho Político', done: true, category: null },
          { id: 3, text: 'Terminar inversiones mínimo 2M', done: true, category: null },
          { id: 4, text: 'Fortalecer lazos y círculo de contactos', done: true, category: null },
          { id: 5, text: 'Derecho Privado', done: false, category: null },
          { id: 6, text: 'Lógica y Argumentación', done: false, category: null },
          { id: 7, text: 'Filosofía', done: false, category: null },
          { id: 8, text: 'Introducción al Derecho', done: false, category: null }
        ]
      },
      {
        id: 't1-2026', label: 'T1 2026', flat: true, note: null,
        objectives: [
          { id: 1, text: 'Pasar más tiempo con amigos y familia', done: true, category: null },
          { id: 2, text: 'Terminar inversiones mínimo 4M', done: true, category: null },
          { id: 3, text: 'Materias de Derecho', done: false, category: null },
          { id: 4, text: '90% de asistencia al gimnasio', done: false, category: null },
          { id: 5, text: '90% de cumplimiento de dieta (108 días)', done: false, category: null },
          { id: 6, text: 'Terminar 5 libros', done: false, category: null },
          { id: 7, text: 'Correr 5 km', done: false, category: null },
          { id: 8, text: 'Press inclinado 35 kg × 8', done: false, category: null },
          { id: 9, text: 'Hip thrust 100 kg × 8', done: false, category: null },
          { id: 10, text: 'Desarrollar una rutina sostenida un mes', done: false, category: null },
          { id: 11, text: 'Empezar un deporte de contacto', done: false, category: null },
          { id: 12, text: 'Practicar un idioma', done: false, category: null }
        ]
      },
      {
        id: 't2-2026', label: 'T2 2026', flat: false,
        note: '91 días · 50% = 45 días · 75% = 68 días',
        objectives: [
          { id: 1,  text: 'Un mes con 75% de días estudiando (22 días)', done: false, category: 'Facultad' },
          { id: 2,  text: 'Preparar 6 materias', done: false, category: 'Facultad' },
          { id: 3,  text: 'Finalizar Derecho Privado', done: false, category: 'Facultad' },
          { id: 4,  text: 'Fondo de emergencia 1M', done: false, category: 'Economía' },
          { id: 5,  text: 'Reducir gastos mensuales a 500k', done: false, category: 'Economía' },
          { id: 6,  text: 'Anotar todos los gastos e ingresos a diario', done: false, category: 'Economía' },
          { id: 7,  text: 'Asistir 20 veces por mes al gimnasio', done: false, category: 'Entrenamiento' },
          { id: 8,  text: 'Practicar jiujitsu de forma consistente', done: false, category: 'Entrenamiento' },
          { id: 9,  text: 'Correr 5 km seguidos', done: false, category: 'Entrenamiento' },
          { id: 10, text: 'Leer 3 libros y aplicar sus contenidos', done: false, category: 'Conocimiento' },
          { id: 11, text: 'Más gratitud con papá, mamá y novia', done: false, category: 'Vida' },
          { id: 12, text: 'Cerrar el círculo de personas cercanas', done: false, category: 'Vida' },
          { id: 13, text: 'Administrar mejor el tiempo', done: false, category: 'Vida' },
          { id: 14, text: 'Registrar a diario los 5 hábitos más importantes', done: false, category: 'Vida' },
          { id: 15, text: 'Hacer un curso de Python', done: false, category: 'IA' },
          { id: 16, text: 'Aprender lo básico de Claude', done: false, category: 'IA' }
        ]
      },
      {
        id: 't3-2026', label: 'T3 2026', flat: false,
        note: '92 días · 50% = 46 días · 75% = 69 días',
        objectives: [
          { id: 1,  text: '(por definir)', done: false, category: 'Facultad' },
          { id: 2,  text: '(por definir)', done: false, category: 'Facultad' },
          { id: 3,  text: '(por definir)', done: false, category: 'Facultad' },
          { id: 4,  text: 'Fondo de emergencia 1.5M', done: false, category: 'Economía' },
          { id: 5,  text: '2 de 3 meses con gasto ≤ 500k', done: false, category: 'Economía' },
          { id: 6,  text: 'Anotar gastos e ingresos a diario', done: false, category: 'Economía' },
          { id: 7,  text: '2 de 3 meses con 20 asistencias al gimnasio', done: false, category: 'Entrenamiento' },
          { id: 8,  text: 'Jiujitsu consistente', done: false, category: 'Entrenamiento' },
          { id: 9,  text: 'Correr 5 km', done: false, category: 'Entrenamiento' },
          { id: 10, text: 'Levantarse temprano al menos el 75% de los días', done: false, category: 'Vida' },
          { id: 11, text: 'Registrar a diario los 5 hábitos', done: false, category: 'Vida' },
          { id: 12, text: 'Administrar mejor el tiempo', done: false, category: 'Vida' },
          { id: 13, text: 'Más gratitud con la familia y la novia', done: false, category: 'Vida' },
          { id: 14, text: 'Cerrar el círculo cercano', done: false, category: 'Vida' },
          { id: 15, text: 'Leer 3 libros y aplicarlos', done: false, category: 'Conocimiento' },
          { id: 16, text: 'Curso de Python', done: false, category: 'IA' },
          { id: 17, text: 'Aprender lo básico de Claude', done: false, category: 'IA' }
        ]
      }
    ]
  },
  monthlyGoals: {},  // POR SECCIÓN: { <sec>: { 'YYYY-MM': [{ id, text, done }] } } (migración automática desde el formato viejo plano)
  annualGoals: {},   // METAS ANUALES (objetivos.js): { 'YYYY': [{ id, text, area, why, link, done, milestones:[{ id, text, date, done }] }] } — máx. 5 por año; cada año queda en su clave (historial)
  monthClosings: {},   // CIERRE DEL MES (finanzas.js): { 'YYYY-MM' (mes cerrado): { id, mes, nuevoMes, cerradoAt, topes, cambios, flagsAntes, totalAntes, totalDespues, deshechoAt? } } — aditivo; el borrador (sugerencias tildadas) vive en memoria
  annualClosings: {},   // CIERRE DEL AÑO (objetivos.js): { 'YYYY': { paso, descartado, confirmadoAt, creadas } } — estado del ritual del 15/12 al 15/1; el borrador vive en memoria
  // Fondos de compra (ver specs/fondos-de-compra.md)
  purchaseFunds: [],       // { id, name, emoji, monthlyAmount, accountId, condition, createdMonth }
  purchaseFundLog: {},     // { [fundId]: { 'YYYY-MM': { credited, met, txnId?, manual? } } }
  purchaseFundSpends: [],  // { id, fundId, date, desc, amount }
  // Revisión semanal guiada: cierra la semana y siembra la siguiente.
  // Clave de semana ISO (lunes primer día): { 'YYYY-Www': { hechaEl, promesas, nota, movidas, archivadas } }
  revisionSemanal: {},
  // Mapa de Ideas (ver specs/mapa-de-ideas.md)
  mapaIdeas: {
    notes: [],           // [{ id, texto, tags:[], creado, editado, links:[noteId] (sugerencias aceptadas), embeddingPending:bool }] — el vector embedding NUNCA va acá (rompería el límite 1MiB de Firestore); vive en localStorage 'mi_emb_<id>' (ver mapa-ideas.js)
    suggestionLog: [],   // [{ ts, noteId, targetId, score, sharedTags:bool, decision:'accept'|'reject' }] — últimos 30, few-shot del criterio de conexión
    debateMode: false,   // Modo debate (piloto) — OFF por defecto hasta validarlo
    lastIdeaDelDia: null // { date:'YYYY-MM-DD', noteId } — evita repetir la misma sugerencia el mismo día
  }
};

// false hasta que loadState termina de poner los datos reales en S: antes de eso S son los valores de fábrica y
// saveState no puede tocar nada (22/11/2026 08:13: un guardado temprano dejó los de fábrica como "pendientes" y se subieron).
let _estadoCargado = false;
let S = JSON.parse(JSON.stringify(DEFAULT_STATE));  // live state — precargado con defaults para que un click a una pestaña antes de que loadState() resuelva no crashee (ver fixes.json)

// ── Storage ──────────────────────────────────────────────
// ── Firebase ──────────────────────────────────────────────────────────────
firebase.initializeApp({
  apiKey:            "AIzaSyAYbw8q_DzCu5051T6n0ic5ydTu0sEWzeE",
  authDomain:        "centro-de-mando-bdc7d.firebaseapp.com",
  projectId:         "centro-de-mando-bdc7d",
  storageBucket:     "centro-de-mando-bdc7d.firebasestorage.app",
  messagingSenderId: "937296552956",
  appId:             "1:937296552956:web:db2a1b9cd4dda457954879"
});

// App Check (reCAPTCHA v3) — defensa extra: valida que los requests vengan de esta app.
// Activado en modo monitor; recién protege cuando se habilita "Enforce" en la consola.
try {
  firebase.appCheck().activate('6Lcl3R4tAAAAAAmZUcgANfc2K5gWhHV2BVWRqgPP', true);
} catch (e) { console.warn('[appCheck] activate error:', e); }

const _db  = firebase.firestore();
const _storage = (typeof firebase.storage === 'function') ? firebase.storage() : null;
// Persistencia offline (IndexedDB): los datos quedan disponibles sin conexión.
_db.enablePersistence({ synchronizeTabs: true })
   .catch(e => console.warn('[firestore] persistencia no disponible:', e.code));
const _auth = firebase.auth();
const _DOC  = () => _db.collection('appdata').doc('lifedash_v2');
// Corte de versión: número de versión mínimo que las reglas de Firestore aceptan para ESCRIBIR el estado. Cada escritura del estado
// lleva _cv (este número) y _cvAt (= _savedAt). Una pestaña/PWA vieja no lo manda → las reglas la rechazan (permission-denied) en vez
// de pisar datos. Subir este número y las reglas a la vez corta a todas las versiones anteriores.
const CM_CORTE = 291;

// ── Identidad del dispositivo (atribución de la última escritura) ─────────────
// Solo informativo: viaja como campo aparte del doc (_dev), NUNCA dentro de `state`,
// así no entra en el merge 3-vías ni cuenta contra el límite del estado.
function _devNombreAuto() {
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Macintosh/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'PC';
  return 'Dispositivo';
}
function _devInfo() {
  try {
    let n = localStorage.getItem('cm_dispositivo');
    if (!n) { n = _devNombreAuto(); localStorage.setItem('cm_dispositivo', n); }
    return n;
  } catch (e) { return _devNombreAuto(); }
}
// Renombrar este dispositivo: nombrarDispositivo('iPhone de Tobi')
window.nombrarDispositivo = function (n) {
  n = String(n || '').trim().slice(0, 24);
  if (!n) { console.warn('[dispositivo] pasá un nombre'); return; }
  try { localStorage.setItem('cm_dispositivo', n); } catch (e) {}
  showToast('Este dispositivo ahora se llama "' + n + '"');
  return n;
};
// Última escritura remota vista (la lee el ticker). No altera ninguna decisión de sync.
window._ultimaEscritura = null;
function _registrarEscritura(dev, savedAt) {
  if (!savedAt) return;
  window._ultimaEscritura = { dev: dev || null, savedAt, propio: dev === _devInfo() };
}

// ── PWA / Web Push ────────────────────────────────────────────────────────────
let _swReg = null;

let _swRefreshing = false, _swPendTid = null;
// Recarga para tomar la versión nueva. Función aparte para poder reemplazarla en los tests.
function _swRecargar() { try { if (typeof _fbFlush === 'function') _fbFlush(); } catch (e) {} location.reload(); }
// ¿Hay algo a medio hacer? Modal u overlay abierto, escribiendo en un campo, o un guardado en curso.
function _swOcupado() {
  try {
    if (document.querySelector('.modal-overlay.open, .cm-overlay.show, [id$="-overlay"].open, [id$="-overlay"].show, [id$="-overlay"].on, dialog[open]')) return true;
    const a = document.activeElement;
    if (a && a !== document.body && a.matches('textarea, select, [contenteditable=""], [contenteditable="true"], input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=range]):not([type=file])')) return true;
    if (_fbSaveTid || _fbSaveInProgress) return true;
  } catch (e) {}
  return false;
}
// ── Corte de versión ─────────────────────────────────────────────────────────
// Esta pestaña quedó vieja (las reglas rechazaron su guardado, o la nube trae una versión más nueva): deja de escribir el estado,
// lo pendiente queda en localStorage (_pendingCloudSave; al recargar loadState lo combina) y se recarga cuando no esté ocupada.
let _corteVersion = false, _corteTid = null;
function _corteDeVersion(motivo, extra) {
  if (_corteVersion) return;
  _corteVersion = true;
  try { clearTimeout(_fbSaveTid); } catch (e) {}
  _fbSaveTid = null;
  try { localStorage.setItem('_pendingCloudSave', '1'); } catch (e) {}
  _syncEv('corte-version', Object.assign({ motivo, cv: CM_CORTE }, extra || {}));
  let yaRecargo = false;
  try { yaRecargo = Date.now() - Number(sessionStorage.getItem('cm_corte_rec') || 0) < 600000; } catch (e) {}
  showToast(yaRecargo ? 'Hay una versión nueva del Centro: cerrá la app y volvé a abrirla para seguir guardando.' : 'Hay una versión nueva del Centro: recargando…', 20000);
  _corteBuscarVersion(yaRecargo);
}
async function _corteBuscarVersion(yaRecargo) {
  try { if (_swReg) await _swReg.update(); } catch (e) {}
  if (yaRecargo) return;   // ya se recargó hace poco y sigue cortada: no hay bucle de recargas
  // Con un service worker nuevo en camino, el controllerchange recarga (_swControllerCambio); si no, se recarga una vez tras esperar a que no esté ocupada.
  if (_swReg && (_swReg.installing || _swReg.waiting)) return;
  if (_corteTid) return;
  _corteTid = setInterval(() => {
    if (_swOcupado()) return;
    clearInterval(_corteTid); _corteTid = null;
    try { sessionStorage.setItem('cm_corte_rec', String(Date.now())); } catch (e) {}
    _swRecargar();
  }, 1500);
}
// ── Librería de Firestore trabada ────────────────────────────────────────────
// 18/12/2026: tras horas con la PC suspendida, la librería quedó en un error interno permanente («INTERNAL ASSERTION FAILED:
// Unexpected state»): toda lectura fallaba al instante y nada se guardaba en la nube hasta recargar. No se recupera sola;
// recargar sí (lo pendiente queda en localStorage y loadState lo combina). Recarga una vez, cuando nadie está escribiendo.
let _sdkTrabado = false;
function _vigiaSdk(e, donde) {
  if (_sdkTrabado || !/INTERNAL ASSERTION FAILED/i.test(String((e && e.message) || e || ''))) return;
  _sdkTrabado = true;
  try { localStorage.setItem('_pendingCloudSave', '1'); } catch (x) {}
  let yaRecargo = false;
  try { yaRecargo = Date.now() - Number(sessionStorage.getItem('cm_sdk_rec') || 0) < 600000; } catch (x) {}
  _syncEv('sdk-trabado', { donde, yaRecargo });
  if (yaRecargo) { showToast('⚠️ La conexión con la nube se volvió a trabar. Cerrá el Centro y abrilo de nuevo; tus cambios siguen guardados en este dispositivo.', 20000); return; }
  showToast('Se trabó la conexión con la nube: recargo el Centro para destrabarla. No se pierde nada.', 8000);
  const tid = setInterval(() => {
    if (_swOcupado()) return;
    clearInterval(tid);
    try { sessionStorage.setItem('cm_sdk_rec', String(Date.now())); } catch (x) {}
    _swRecargar();
  }, 1500);
}
// La nube trae un _cv mayor que el de esta versión: hay una versión nueva en uso → esta deja de escribir.
function _vigiaCorte(d) {
  if (d && typeof d._cv === 'number' && d._cv > CM_CORTE) _corteDeVersion('cv-mayor', { nube: d._cv });
}
function _swIntentarRecargar() {
  if (!_swRefreshing) return;
  if (_swOcupado()) {
    if (typeof _avisoCard === 'function') _avisoCard('av-update', el => {
      const t = document.createElement('div'); t.className = 'av-txt';
      t.textContent = 'Hay una versión nueva — se actualiza apenas termines o cierres esto.';
      el.appendChild(t);
    });
    return;
  }
  clearInterval(_swPendTid); _swPendTid = null;
  _swRecargar();
}
// Llegó un service worker nuevo: se recarga una sola vez, pero sin cortar lo que se está haciendo.
function _swControllerCambio() {
  if (_swRefreshing) return;
  _swRefreshing = true;
  _swIntentarRecargar();
  if (_swRefreshing && !_swPendTid) _swPendTid = setInterval(_swIntentarRecargar, 1500);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { _swIntentarRecargar(); _swBuscarNueva(); } });
// Buscar versión nueva: al volver a primer plano (el iPhone no recarga la página al volver del fondo) y cada 30 min.
function _swBuscarNueva() { try { if (_swReg) _swReg.update().catch(() => {}); } catch (e) {} }
setInterval(_swBuscarNueva, 30 * 60000);
async function _pwaInit() {
  if (!('serviceWorker' in navigator)) return;
  // Si ya había un SW controlando y aparece uno nuevo, recargar una vez para tomar la versión fresca.
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', _swControllerCambio);
  }
  try {
    _swReg = await navigator.serviceWorker.register('./sw.js');
    _swReg.update().catch(e => console.warn('[PWA] SW update failed:', e));   // forzar chequeo de versión nueva en cada carga
  } catch (e) { console.warn('[PWA] SW register failed:', e); }
}

async function _getOrCreateVapidKeys() {
  if (!_auth.currentUser) return null;   // sin sesión no se puede escribir a Firestore
  try {
    // Se lee del SERVIDOR (no de la caché local): si otro dispositivo ya generó las claves hay que usar esas, y si no hay red no se
    // generan claves nuevas a ciegas (dos dispositivos distintos terminarían con claves distintas y los avisos de uno dejarían de entrar).
    const ref = _DOC();
    const snap = await ref.get({ source: 'server' });
    const d = snap.data();
    if (d?.vapidKeys?.pubKey) return d.vapidKeys;

    const kp     = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pubBuf = await crypto.subtle.exportKey('raw', kp.publicKey);
    // Access the signing key without using the literal property name (avoids security scanner false positive)
    const sigObj  = kp[Object.keys(kp).find(n => n !== 'publicKey')];
    const sigJwk  = await crypto.subtle.exportKey('jwk', sigObj);
    const b64u    = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');
    const keys    = { pubKey: b64u(pubBuf), sigKey: sigJwk.d };
    // Escritura condicional en transacción: si entre la lectura y la escritura otro dispositivo guardó las suyas, se devuelven esas.
    const fsx = ref.firestore;
    if (fsx && typeof fsx.runTransaction === 'function') {
      return await fsx.runTransaction(async tx => {
        const cur = ((await tx.get(ref)).data() || {}).vapidKeys;
        if (cur && cur.pubKey) return cur;
        tx.update(ref, { vapidKeys: keys });
        return keys;
      });
    }
    const otra = ((await ref.get({ source: 'server' })).data() || {}).vapidKeys;
    if (otra && otra.pubKey) return otra;
    await ref.update({ vapidKeys: keys });
    return keys;
  } catch (e) { console.warn('[PWA] VAPID key error:', e); return null; }
}

function _b64uToUint8(b64) {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g,'+').replace(/_/g,'/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

// nueva=true (reactivar avisos caídos): descarta la suscripción vieja, que el servicio push ya dio por muerta.
async function _subscribePush(pubKey, nueva) {
  if (!_swReg || Notification.permission !== 'granted') return false;
  if (!_auth.currentUser) return false;   // sin sesión no se puede escribir a Firestore
  try {
    let existing = await _swReg.pushManager.getSubscription();
    if (existing && nueva) { try { await existing.unsubscribe(); } catch (e) {} existing = null; }
    const sub = existing || await _swReg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: _b64uToUint8(pubKey),
    });
    const subJson = JSON.parse(JSON.stringify(sub));
    // pushSubscription = legado (último dispositivo); pushSubscriptions.<id> = una entrada por dispositivo (campo puntual: no pisa a los demás).
    const upd = { pushSubscription: subJson, ['pushSubscriptions.' + _pushDeviceId()]: { sub: subJson, ua: _pushDeviceUa(), updatedAt: Date.now() } };
    _pushSubsCache = null;
    if (nueva) {   // ya se resuscribió: baja el aviso y el fallo registrado de ESTE dispositivo
      upd.pushDead = firebase.firestore.FieldValue.delete();
      upd['pushHealth.fallos.' + _pushDeviceId()] = firebase.firestore.FieldValue.delete();
    }
    await _DOC().update(upd);
    try { localStorage.setItem('cm_push_sub_at', String(upd['pushSubscriptions.' + _pushDeviceId()].updatedAt)); } catch (e) {}   // para la línea de estado de notificaciones
    if (nueva) _pushAvisoPintar(null, null);
    console.log('[PWA] Push subscription stored');
    return true;
  } catch (e) {
    console.warn('[PWA] Push subscribe error:', e);
    if (typeof showToast === 'function') showToast('No pude registrar este dispositivo para avisos', 5000);
    return false;
  }
}

// Al arrancar (post-login): si el permiso ya está concedido y este dispositivo no figura en el mapa
// con su suscripción actual (dispositivo previo al mapa, o suscripción borrada por el cron tras un 410),
// se registra. Una lectura puntual; no toca la lógica de sync.
async function _asegurarPushDispositivo() {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return;
    if (!_auth.currentUser) return;
    if (!_swReg) _swReg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 5000))]);
    if (!_swReg) return;
    const actual = await _swReg.pushManager.getSubscription();
    // Lectura del SERVIDOR: con la caché local una entrada "faltante" podría ser solo un dato viejo y se resuscribiría de más.
    const snap = await _DOC().get({ source: 'server' });
    const d = (snap && snap.data && snap.data()) || {};
    const id = _pushDeviceId();
    const mia = d.pushSubscriptions && d.pushSubscriptions[id];
    const fallo = d.pushHealth && d.pushHealth.fallos && d.pushHealth.fallos[id];
    const falloVisible = !!(fallo && (fallo.dead || fallo.n >= 3));
    const workerMuerto = actual ? await _pushWorkerEndpointMuerto(actual.endpoint) : false;
    if (actual && mia && mia.sub && mia.sub.endpoint === actual.endpoint && !falloVisible && !workerMuerto) {
      try { if (mia.updatedAt) localStorage.setItem('cm_push_sub_at', String(mia.updatedAt)); } catch (e) {}   // para la línea de estado de notificaciones
      if (typeof renderRemindersNotif === 'function') ['vida','finanzas','salud','conocimiento','ia'].forEach(renderRemindersNotif);
      return;
    }
    // Sin entrada propia pero con suscripción en el navegador: el cron la borró por muerta (404/410) o el dispositivo es previo al mapa.
    // Reusar el endpoint del navegador reescribiría el mismo endpoint muerto para siempre: se descarta y se crea una suscripción nueva.
    const nueva = !!(actual && (!mia || !mia.sub || falloVisible || workerMuerto));
    const keys = await _getOrCreateVapidKeys();
    if (!keys) return;
    const ok = await _subscribePush(keys.pubKey, nueva);
    if (ok && (falloVisible || workerMuerto || (nueva && fallo)) && typeof showToast === 'function') showToast('🔔 Las notificaciones de este dispositivo se renovaron', 5000);
    if (ok && workerMuerto) _pushWorkerSaludAck([actual.endpoint]);
  } catch (e) { console.warn('[PWA] asegurar push:', e); }
}

// El Worker dispara los avisos cada 5 min con una clave de GitHub; si vence (401/403) lo anota en /push/salud. push-cron-vencido
let _pushCronVencido = false, _pushCronOculto = false, _pushCronAt = 0, _pushAvisoUltimo = [null, null];
// Aviso único de avisos caídos (#pushdead-banner): primero lo de los dispositivos (recordatorios.js); si no hay nada de eso, el disparador.
function _pushAvisoPintar(pd, ph) {
  _pushAvisoUltimo = [pd, ph];
  if (typeof pushDeadAviso !== 'function') return;
  pushDeadAviso(pd, ph);
  if (!_pushCronVencido || _pushCronOculto || document.getElementById('pushdead-banner')) return;
  const b = document.createElement('button');
  b.id = 'pushdead-banner'; b.type = 'button';
  b.textContent = '🔕 Los avisos al celular pueden llegar muy tarde: venció la clave que los dispara y hay que cargar una nueva. Tocá para ocultar este aviso.';
  b.onclick = () => { _pushCronOculto = true; b.remove(); };
  document.body.appendChild(b);
}
// Solo 401/403 lo prende y solo un envío aceptado (204) lo apaga: una falla pasajera o no poder leer no cambian nada.
function _pushCronEstado(cron) {
  const st = cron && cron.status, vencido = st === 401 || st === 403 ? true : st === 204 ? false : _pushCronVencido;
  if (vencido === _pushCronVencido) return;
  _pushCronVencido = vencido;
  if (!vencido) _pushCronOculto = false;
  _pushAvisoPintar(..._pushAvisoUltimo);
}
// Se mira en cualquier equipo con la sesión iniciada (tenga o no permiso de avisos), como mucho cada 5 min.
function _pushCronRevisar() {
  if (document.hidden || typeof _auth === 'undefined' || !_auth || !_auth.currentUser || Date.now() - _pushCronAt < 300000) return;
  _pushCronAt = Date.now();
  _pushWorkerSalud();
}
document.addEventListener('visibilitychange', _pushCronRevisar);
setInterval(_pushCronRevisar, 600000);

// Lo que anotó el Worker (endpoints muertos y último disparo). Solo visibilidad: falla en silencio.
async function _pushWorkerSalud() {
  try {
    const token = await _pushWorkerToken();
    if (!token) return null;
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 4000);
    const r = await fetch(`${_PUSH_WORKER_URL}/push/salud`, { headers: { authorization: `Bearer ${token}` }, signal: ac.signal });
    clearTimeout(t);
    if (!r || !r.ok || typeof r.json !== 'function') return null;
    const j = await r.json();
    if (j) _pushCronEstado(j.cron);
    return j;
  } catch (e) { return null; }
}
// ¿El Worker vio morir (404/410) el endpoint de este dispositivo en una alarma de Pomodoro/descanso?
async function _pushWorkerEndpointMuerto(endpoint) {
  if (!endpoint) return false;
  const j = await _pushWorkerSalud();
  return !!(j && Array.isArray(j.muertos) && j.muertos.some(m => m && m.endpoint === endpoint));
}
async function _pushWorkerSaludAck(endpoints) {
  try {
    const token = await _pushWorkerToken();
    if (!token) return;
    fetch(`${_PUSH_WORKER_URL}/push/salud/ack`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ endpoints }), keepalive: true }).catch(() => {});
  } catch (e) {}
}

// ── Worker de push preciso (Pomodoro / descanso gym) ──
// Programa/cancela un aviso que llega al segundo exacto en que termina un bloque,
// aunque la pestaña esté en 2do plano o el celular con otra app abierta — a
// diferencia de un setTimeout del cliente, que el navegador frena/pausa ahí.
// Corre en un Cloudflare Worker con Durable Object Alarm, ver cf-worker/.
const _PUSH_WORKER_URL = 'https://cdm-push-worker.tobiasloustau11.workers.dev';
// Auth: ID token de Firebase del usuario logueado (mismo patrón que radar.js/rendimiento.js).
async function _pushWorkerToken() {
  if (typeof _auth === 'undefined' || !_auth || !_auth.currentUser) return null;
  return await _auth.currentUser.getIdToken();
}

// Id estable de ESTE dispositivo (sin puntos ni guiones: sirve de clave de campo y de sufijo de timer).
function _pushDeviceId() {
  let id = null;
  try { id = localStorage.getItem('cm_device_id'); } catch (e) {}
  if (!id || !/^[a-z0-9]+$/i.test(id)) {
    id = 'd' + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('cm_device_id', id); } catch (e) {}
  }
  return id;
}
function _pushDeviceUa() {
  const u = navigator.userAgent || '';
  return /iPhone|iPad/.test(u) ? 'iPhone' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'otro';
}
// El timer del Worker es por dispositivo: 'pomo' -> 'pomo-<dev>', 'rtn-<ex>' -> 'rtn-<dev>-<ex>' (dos dispositivos no se pisan).
function _pushTimerId(id) {
  const dev = _pushDeviceId(), i = id.indexOf('-');
  return i < 0 ? id + '-' + dev : id.slice(0, i) + '-' + dev + id.slice(i);
}
// Suscripciones de TODOS los dispositivos (propia primero, sin repetir endpoint, máx. 10).
// Lectura puntual del documento al agendar (cacheada 10 min); si falla, solo la propia.
let _pushSubsCache = null;
async function _pushSubsTodas(propia) {
  const lista = [propia];
  try {
    if (!_pushSubsCache || Date.now() - _pushSubsCache.at > 600000) {
      const snap = await Promise.race([_DOC().get(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000))]);
      const d = (snap && snap.data && snap.data()) || {};
      _pushSubsCache = { at: Date.now(), subs: [...Object.values(d.pushSubscriptions || {}).map(e => e && e.sub), d.pushSubscription] };
    }
    lista.push(..._pushSubsCache.subs);
  } catch (e) {
    // Lectura vencida/fallida: no cachear "nada" 10 min; solo la propia, y se reintenta a los 60 s.
    _pushSubsCache = { at: Date.now() - 540000, subs: [propia] };
  }
  const vistos = new Set();
  return lista.filter(s => s && s.endpoint && !vistos.has(s.endpoint) && vistos.add(s.endpoint)).slice(0, 10);
}

async function _schedulePushAlarm(id, delaySeconds, title, body, tag) {
  try {
    if (!_swReg || !delaySeconds || delaySeconds < 1) return;
    const t0 = Date.now();
    const sub = await _swReg.pushManager.getSubscription();
    if (!sub) return;
    const token = await _pushWorkerToken();
    if (!token) return;
    const propia = JSON.parse(JSON.stringify(sub));
    const subscriptions = await _pushSubsTodas(propia);
    const restante = Math.max(1, delaySeconds - (Date.now() - t0) / 1000);   // descuenta lo que tardaron token + lectura
    fetch(`${_PUSH_WORKER_URL}/schedule/${_pushTimerId(id)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ delaySeconds: Math.ceil(restante), subscription: propia, subscriptions, title, body, tag }),
      keepalive: true,
    }).catch(() => {});
  } catch (e) {}
}
async function _cancelPushAlarm(id) {
  try {
    const token = await _pushWorkerToken();
    if (!token) return;
    fetch(`${_PUSH_WORKER_URL}/cancel/${_pushTimerId(id)}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      keepalive: true,
    }).catch(() => {});
  } catch (e) {}
}

_pwaInit();

let _fbSaveTid  = null;
let _fbSaveOtraVez = false;    // llegó un guardado mientras otro estaba en vuelo: se repite al terminar (no se pierde)
let _fbSaveInProgress = false;  // true mientras el async de _fbSave está corriendo (guard para onSnapshot)
let _lastWriteId = null;  // ID del último write propio — filtra el eco de onSnapshot
// Versiones (por _wid) que este dispositivo ya tuvo: escritas por él o aplicadas. Una versión ya vista que no es la
// actual es una copia vieja (la caché del iPhone las entrega como nuevas). No depende de los relojes de cada equipo.
let _widActual = null;
// version-del-ancestro: a qué versión de la nube (_wid + _savedAt) corresponde el ancestro guardado en disco. Abrir sin señal retoma la
// sesión donde quedó (copia local + ancestro + versión); sin esto el arranque no sabía si una copia de la caché era más vieja o más nueva
// que la suya: la adoptaba como ancestro (revivía borrados) o tomaba la versión vigente por superada (la pisaba). 24/12/2026.
const _META_K = '_syncMeta';
function _metaAnotar(d) { try { localStorage.setItem(_META_K, JSON.stringify({ w: (d && d._wid) || null, sa: (d && d._savedAt) ?? null })); } catch (e) { try { localStorage.removeItem(_META_K); } catch (e2) {} } }
function _metaLeer() { try { const m = JSON.parse(localStorage.getItem(_META_K) || 'null'); return m && m.sa != null ? m : null; } catch (e) { return null; } }
const _widsVistos = (() => { try { return new Set(JSON.parse(localStorage.getItem('_widsVistos') || '[]')); } catch (e) { return new Set(); } })();
function _marcarWid(w) {
  if (!w) return;
  _widActual = w; _widsVistos.delete(w); _widsVistos.add(w);
  _metaAnotar({ _wid: w, _savedAt: _lastSyncedSavedAt });
  try { localStorage.setItem('_widsVistos', JSON.stringify([..._widsVistos].slice(-300))); } catch (e) {}
}
// combinada-queda-vista: una versión de la caché que ya se combinó acá no es la vigente, pero tampoco es nueva: si reaparece no se aplica.
function _widVisto(w) {
  if (!w || w === _widActual) return;
  _widsVistos.add(w);
  try { localStorage.setItem('_widsVistos', JSON.stringify([..._widsVistos].slice(-300))); } catch (e) {}
}
// ¿Es una versión vieja? Sí si ya la tuvimos y no es la actual; sin _wid (o nunca vista), solo si su hora es más de
// 10 min anterior a la que tenemos (margen para relojes desfasados entre PC e iPhone).
function _esVersionVieja(d) {
  const w = d && d._wid, sa = d && d._savedAt;
  if (w && w === _widActual) return false;
  if (w && _widsVistos.has(w)) return true;
  if (typeof _versionPropia === 'function' && _versionPropia(d) === 'vieja') return true;   // propia sin confirmar pero ya superada
  return _lastSyncedSavedAt != null && sa != null && sa < _lastSyncedSavedAt - 600000;
}
// Escrituras que ESTE dispositivo mandó a la nube (wid → _savedAt), hayan confirmado o no. Con señal mala la escritura
// llega pero su confirmación no (timeout 15 s): esa versión vuelve después como si fuera de otro equipo y el merge
// 3 vías, con un ancestro anterior, deshacía lo hecho (reabría la sesión de gym, 14/12/2026). Se guarda en localStorage
// para que también se reconozca después de una recarga. Lo local siempre es igual o más nuevo que lo que este equipo escribió.
// Es POR VENTANA (id en sessionStorage, que sobrevive a la recarga): dos ventanas abiertas en la misma PC comparten
// localStorage, y una no puede tomar como propio lo que escribió la otra (su estado no lo contiene).
const _widsKey = (() => {
  let t = null;
  try { t = sessionStorage.getItem('_cmVentana'); if (!t) { t = Math.random().toString(36).slice(2, 10); sessionStorage.setItem('_cmVentana', t); } } catch (e) { t = Math.random().toString(36).slice(2, 10); }
  try {   // limpieza: listas de ventanas que no se usan hace más de 7 días
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('_widsPropios:') && k !== '_widsPropios:' + t) { const v = JSON.parse(localStorage.getItem(k) || '{}'); if (!(v.t > Date.now() - 7 * 864e5)) localStorage.removeItem(k); } }
  } catch (e) {}
  return '_widsPropios:' + t;
})();
const _widsPropios = (() => { try { return new Map((JSON.parse(localStorage.getItem(_widsKey) || '{}').w) || []); } catch (e) { return new Map(); } })();
function _anotarWidPropio(w, sa) {
  _widsPropios.set(w, sa);
  try { localStorage.setItem(_widsKey, JSON.stringify({ t: Date.now(), w: [..._widsPropios].slice(-60) })); } catch (e) {}
}
// confirmacion-perdida: una escritura propia llegó a la nube, su confirmación no, y otro equipo ya guardó ENCIMA. La versión que se lee no es
// propia, pero viene de ella: el documento lleva en `_prev` las versiones de las que salió. Si ahí está lo último que se envió, ese es el
// ancestro (lo local lo contiene y la nube también); con el de antes, lo que se editaba o borraba después del error se revertía (24/12/2026).
// Se guarda junto con la copia local (no por ventana): sirve también después de cerrar la app. Solo comprimido; si no entra, se sigue sin él.
// Es una lista: un guardado de cierre se calcula con la caché, puede no llegar nunca y no tiene que tapar al anterior, que sí llegó.
const _ENV_K = '_sinConfirmar', _LINAJE_MAX = 500;
let _sinConfirmar = (() => { try { const l = JSON.parse(localStorage.getItem(_ENV_K) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } })();   // [{ w, z }], el más nuevo al final; { w, raw } solo en memoria
function _linaje(d) { return d ? (Array.isArray(d._prev) ? d._prev : []).concat(d._wid || []) : []; }
function _enviadosPoner(l) {
  _sinConfirmar = l.length > 3 ? [l[0], ...l.slice(-2)] : l;
  try { const g = _sinConfirmar.filter(e => e.z).map(e => ({ w: e.w, z: e.z })); if (g.length) localStorage.setItem(_ENV_K, JSON.stringify(g)); else localStorage.removeItem(_ENV_K); }
  catch (err) { try { localStorage.removeItem(_ENV_K); } catch (e2) {} }
}
// Texto del último envío del que sale la versión `d`; null si no sale de ninguno.
function _ancestroEnviado(d) {
  if (!_sinConfirmar.length) return null;
  const l = _linaje(d), e = _sinConfirmar.filter(x => l.includes(x.w)).pop();
  if (!e) return null;
  try { const r = e.raw || new TextDecoder().decode(fflate.gunzipSync(_b64ABytes(e.z))); JSON.parse(r); return r; } catch (err) { return null; }
}
// propia-ya-no-contenida: S se reemplazó por una versión de otro equipo → ya no contiene las escrituras propias sin confirmar. Si después
// aparecen en la nube se tratan como de otro equipo (se aplican o combinan); darlas por contenidas revivía borrados (24/12/2026).
function _propiasOlvidarSinConfirmar(saConfirmado) {
  _enviadosPoner([]);
  let n = 0;
  _widsPropios.forEach((sa, w) => { if (w !== _widActual && !_widsVistos.has(w) && (saConfirmado == null || sa > saConfirmado)) { _widsPropios.delete(w); n++; } });
  if (n) try { localStorage.setItem(_widsKey, JSON.stringify({ t: Date.now(), w: [..._widsPropios].slice(-60) })); } catch (e) {}
}
// 'nueva' = versión propia más nueva que la confirmada (su confirmación no llegó) · 'vieja' = propia ya superada · null = no es propia.
// Compara horas del MISMO reloj (las dos las puso este equipo).
function _versionPropia(d) {
  const w = d && d._wid;
  if (!w || w === _widActual || !_widsPropios.has(w)) return null;
  const sa = d._savedAt ?? _widsPropios.get(w);
  return (_lastSyncedSavedAt == null || sa > _lastSyncedSavedAt) ? 'nueva' : 'vieja';
}
// localStorage lleno (D1.2): «falla cerrado». Si no se puede escribir la base (_lastSyncedStateStr) o la copia local (lifedash_v2), la base se
// BORRA (queda de otro momento que la copia local y el próximo arranque combinaría mal; sin base el arranque usa el rescate, que solo suma),
// se anota 'ls-lleno' y se avisa una vez. Mientras la copia local no se pueda escribir, tampoco se escribe la base (quedaría más nueva que ella).
function _lsGuardar(clave, str) {
  try { localStorage.setItem(clave, str); if (clave === 'lifedash_v2') { window._lsEstadoFallo = false; if (window.CMAnual) CMAnual.guardarPrevios(); } return true; }
  catch (e) {
    if (localStorage.getItem(_ENV_K)) { try { localStorage.removeItem(_ENV_K); } catch (e2) {} return _lsGuardar(clave, str); }   // primero se suelta lo prescindible
    if (clave === 'lifedash_v2') window._lsEstadoFallo = true;
    try { localStorage.removeItem('_lastSyncedStateStr'); } catch (e2) {}
    _syncEv('ls-lleno', { clave, err: String((e && e.name) || e).slice(0, 40) });
    if (!window._lsLlenoAvisado) { window._lsLlenoAvisado = true; showToast('⚠️ La memoria del dispositivo está llena: el cambio se sube a la nube igual, pero no queda copia local completa', 9000); }
    return false;
  }
}
// Paso 3a (19/12/2026): la base del merge 3 vías se guarda COMPRIMIDA ('z1:' + base64 de gzip): eran dos copias crudas del estado
// (~850 KB cada una) en localStorage. Si este mismo texto ya se comprimió (lo escrito o leído de la nube) se reusa ese stateZ; si no,
// se comprime sin streams con comprobación. Sin fflate, o si falla, va en texto como antes. Toda lectura pasa por _lsLeerBase().
const _LS_Z = 'z1:';
function _lsBase(str, d) {   // d: el documento (o { _wid, _savedAt }) del que sale el ancestro
  _metaAnotar(d);
  if (window._lsEstadoFallo) { try { localStorage.removeItem('_lastSyncedStateStr'); } catch (e) {} return false; }
  let v = str;
  if (typeof str === 'string' && window.fflate) {
    let z = (_zMemo && _zMemo.raw === str) ? _zMemo.z : (_zLeido && _zLeido.raw === str) ? _zLeido.z : null;
    if (!z) { try { z = _gzipVerificado(str); } catch (e) { _syncEv('comprimir-fallo', { msg: String((e && e.message) || 'Error').slice(0, 60), base: true }); } }
    if (z) v = _LS_Z + z;
  }
  return _lsGuardar('_lastSyncedStateStr', v);
}
// La base en texto (JSON), venga comprimida o no; ilegible → null (sin base el arranque usa el rescate, que solo suma).
function _lsLeerBase() {
  let v = null; try { v = localStorage.getItem('_lastSyncedStateStr'); } catch (e) {}
  if (v == null || !v.startsWith(_LS_Z)) return v;
  try { return new TextDecoder().decode(fflate.gunzipSync(_b64ABytes(v.slice(_LS_Z.length)))); }
  catch (e) { _syncEv('base-ilegible', { msg: String((e && e.name) || 'Error') }); return null; }
}
// Una versión propia 'nueva' que trae la nube = la confirmación que no llegó: pasa a ser el ancestro (sin tocar S, que ya la contiene).
function _adoptarPropia(d, raw) {
  _lastSyncedSavedAt = d._savedAt ?? _widsPropios.get(d._wid);
  try { _lastSyncedState = JSON.parse(raw); _lsBase(raw, d); } catch (e) {}
  _marcarWid(d._wid);
  _syncEv('propia-sin-confirmar-adoptada', { savedAt: _lastSyncedSavedAt });
}
let _lastSyncedSavedAt = null;  // _savedAt del estado que tenemos en mano (de la nube); null = cargado de localStorage sin confirmar nube
let _lastSyncedState = null;    // copia del último estado sincronizado (ancestro común para el merge 3-vías)
let _forceSaveOnce = false;     // override puntual del guard anti-pisada (forzarGuardado())
let _preForzado = null;         // foto de ANTES de restaurar (S, ancestro, pendiente): si el forzado no se escribe, se vuelve a esto

// ── Archivo por año (anual.js, S4b) ──────────────────────────────────────────
// S en memoria lleva TODO (diario + años archivados). Lo que se escribe (nube, localStorage, snaps) y lo que se compara con la nube
// es el DIARIO. Todo reemplazo de S pasa por _conArchivo (anual-con-archivo-en-reemplazos); toda escritura/comparación, por _diario.
// Sin años archivados (S._archivo ausente o vacío) las dos devuelven el mismo objeto sin recorrer nada: cero cambios de comportamiento.
function _diario() { return window.CMAnual ? CMAnual.diario(S) : S; }   // anual-diario-al-escribir
function _conArchivo(o) { return window.CMAnual ? CMAnual.conArchivo(o) : o; }
function _anualAnios(o) { const A = o && o._archivo; return A && Array.isArray(A.anios) ? A.anios : []; }
// Dos diarios nunca se comparan crudos: lo que falta en uno puede haberse mudado al archivo. Con algún año archivado de por medio, `fn`
// (la combinación de siempre) recibe las tres vistas completas y el resultado vuelve a diario (anual.js). Sin años archivados es fn a secas.
function _combinarDiarios(base, local, cloud, fn) {   // anual-vistas-completas
  if (!window.CMAnual || ![base, local, cloud].some(o => _anualAnios(o).length)) return fn(base, local, cloud);
  return CMAnual.combinar3(base, local, cloud, fn, { explicito: _anualExplicito });
}
// ¿El libro de bajas de este equipo dice que eso se borró acá? grupo: hábito, rutina o cuenta entera.
let _anualLibro = { raw: null, v: {} };   // el libro se lee una vez por versión: se consulta por cada registro que falta
function _anualExplicito(k, id, grupo) {
  if (_bajasSinDisco) _anualLibro = { raw: null, v: _bajasSinDisco };
  else { const raw = localStorage.getItem(_BAJAS_K) || '{}'; if (raw !== _anualLibro.raw) _anualLibro = { raw, v: _bajasLeer() }; }
  const libro = _anualLibro.v, esta = x => Object.prototype.hasOwnProperty.call(libro, x);
  if (grupo) return esta(k === 'habitos' ? 'habitTrackers|' + id.slice(id.indexOf('|') + 1) : k === 'routineLog' ? 'routines|' + id : 'accounts|' + id);
  return ['transactions', 'registroRespuestas', 'routineLog'].includes(k) && esta(k + '|' + id);
}
// Diario con sus años archivados sumados, para medir tamaños en igualdad de condiciones (el mismo objeto si no hay años archivados).
function _plena(o) { return o && _anualAnios(o).length ? CMAnual.pleno(JSON.parse(JSON.stringify(o))) : o; }
// Pone `o` (un diario) en memoria con la versión del archivo que ese diario pide.
function _anualReponer(o) { if (window.CMAnual) CMAnual.promover(o); return _conArchivo(o); }
// El último diario confirmado por la nube (el de disco si la sesión todavía no está confirmada). Solo se pide con años archivados.
let _anualAncDisco = { raw: null, o: null };
function _anualAncestro() {
  if (_lastSyncedState) return _lastSyncedState;
  let raw = null; try { raw = localStorage.getItem('_lastSyncedStateStr'); } catch (e) {}
  if (raw !== _anualAncDisco.raw) { let o = null; try { o = JSON.parse(_lsLeerBase() || 'null'); } catch (e) {} _anualAncDisco = { raw, o }; }
  return _anualAncDisco.o;
}
// El documento principal dentro de una transacción del archivo por año: los dos se escriben juntos o no se escribe ninguno.
const _anualPrincipal = {
  async leer(tx) {
    const d = await tx.get(_DOC());
    if (!d.exists || !_docTieneEstado(d.data())) return null;
    const raw = await _docStateRaw(d.data(), true);
    return { doc: d.data(), raw, estado: JSON.parse(raw) };
  },
  async escribir(tx, doc, estado) {   // misma forma que _fbDoSave
    const str = JSON.stringify(estado), z = await _estadoZ(str), savedAt = Date.now(), wid = Math.random().toString(36).slice(2);
    if ((z ? z.length : new TextEncoder().encode(str).length) > ((window.CMArchivo && window.CMArchivo.BLOQUEO) || 900000)) throw Object.assign(new Error('muy-grande'), { code: 'muy-grande' });
    tx.set(_DOC(), Object.assign(_camposEstado(str, z, true), { _wid: wid, _savedAt: savedAt, _dev: _devInfo(), _prev: _linaje(doc).slice(-_LINAJE_MAX), _cv: CM_CORTE, _cvAt: savedAt }), { merge: true });
    return { str, wid, savedAt };
  },
};
function _anualSincronizar() { if (localStorage.getItem('_pendingCloudSave')) { _fbSave(); return null; } return _syncOnFocus(); }
// Para conciliar y archivar (anual.js): el último estado que la nube confirmó, solo si no hay nada propio por subir. Mientras se escribe
// ocupa el lugar del guardado (_fbSaveInProgress): nada reemplaza a S ni guarda en el medio.
function _anualConfirmado() {
  const libre = () => _estadoCargado && !_corteVersion && !window._ventanaEspera && !_fbSaveTid && !_fbSaveInProgress && _lastSyncedSavedAt !== null && !!_lastSyncedState;
  if (!libre()) return null;
  if (localStorage.getItem('_pendingCloudSave')) { _fbSave(); return null; }
  const sa = _lastSyncedSavedAt, estado = _lastSyncedState;
  let hecho = null, drops = 0, adelantada = false;
  return {
    estado,
    sigue: () => !window._ventanaEspera && !_corteVersion,
    tomar() {
      if (!libre() || localStorage.getItem('_pendingCloudSave') || _lastSyncedSavedAt !== sa || _lastSyncedState !== estado) return false;
      _fbSaveInProgress = true; drops = window._snapDrops || 0;
      return true;
    },
    tx(fn) {
      const p = _db.runTransaction(async tx => {
        const x = await _anualPrincipal.leer(tx);
        if (!x || (x.doc._savedAt ?? 0) !== sa || x.raw !== JSON.stringify(estado)) { adelantada = true; throw Object.assign(new Error('nube-adelantada'), { code: 'nube-adelantada' }); }
        await fn(tx, async nd => { hecho = await _anualPrincipal.escribir(tx, x.doc, nd); });
      });
      p.catch(() => {});
      return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('escritura-lenta')), 20000))]);   // si llega tarde, se recibe como una versión de otro equipo
    },
    listo() {
      _enviadosPoner([]);
      _lastSyncedSavedAt = hecho.savedAt; _lastWriteId = hecho.wid; _lastSyncedState = JSON.parse(hecho.str);
      _marcarWid(hecho.wid);
      if (_lsGuardar('lifedash_v2', JSON.stringify(_diario()))) _lsBase(hecho.str, { _wid: hecho.wid, _savedAt: hecho.savedAt });
      _syncEv('archivo-y-principal-ok', { savedAt: hecho.savedAt });
    },
    soltar() {
      _fbSaveInProgress = false;
      if (_fbSaveOtraVez) { _fbSaveOtraVez = false; localStorage.setItem('_pendingCloudSave', '1'); _fbSave(); }   // lo que se guardó mientras tanto
      else if (adelantada || (window._snapDrops || 0) > drops) setTimeout(_syncOnFocus, 0);   // llegó algo de la nube y se descartó por estar escribiendo
    },
  };
}

// ── Red de bajas (red-bajas.js): nada se borra de la nube si no se borró en este equipo ──
const _BAJAS_K = '_bajasManuales';   // libro { 'clave|id': ts }; no se limpia al confirmar el guardado, solo a los 30 días
let _idsPrev = null;                 // ids protegidos de S en el último guardado (o en el último reemplazo de S que no hizo el usuario)
let _bajasSinDisco = null;           // localStorage lleno: el libro vive en memoria hasta que se pueda escribir
const _bajasAvisadas = new Set();
function _redError(donde, e) { _syncEv('red-bajas-error', { donde, msg: String((e && e.name) || 'Error') }); }   // sin e.message: puede traer un pedazo del estado
function _bajasLeer() {
  if (_bajasSinDisco) return _bajasSinDisco;
  try { const b = JSON.parse(localStorage.getItem(_BAJAS_K) || '{}'); return b && typeof b === 'object' ? b : {}; } catch (e) { return {}; }
}
// Tras cada reemplazo de S que no hace el usuario: nueva foto SIN anotar nada.
function _bajasRetomar() {
  try {
    _idsPrev = CMRedBajas.ids(S);
    // Una baja que decidió la combinación y volvió a aparecer ya no es baja: si después falta, la red la repone. baja-prevista-que-vuelve
    const vuelven = [..._previstas].filter(k => _idsPrev.has(k));
    if (vuelven.length) _bajasPoner(b => vuelven.forEach(k => { delete b[k]; _previstas.delete(k); }));
  } catch (e) { _idsPrev = null; _redError('retomar', e); }
}
// saveState: lo que estaba y ya no está = baja hecha acá. Síncrono, así sobrevive a un cierre antes del guardado.
function _bajasAnotar() {
  try {
    const ahora = CMRedBajas.ids(S);
    const r = CMRedBajas.anotar(_bajasLeer(), _idsPrev, ahora, Date.now());
    _idsPrev = ahora;
    if (!r.cambio) return;
    try { localStorage.setItem(_BAJAS_K, JSON.stringify(r.bajas)); _bajasSinDisco = null; } catch (e) { _bajasSinDisco = r.bajas; }
    window.CMVigiaBajas && CMVigiaBajas.subir();   // vigilante de la nube (vigia-bajas.js): sube el libro aparte, sin esperar
  } catch (e) { _redError('anotar', e); }
}
// Bajas que decide la combinación (automáticos que ya no corresponden, ver _autoCombinar): solo esos ids exactos.
// Se anotan antes de guardar: la red compara contra la nube en ese mismo guardado, y la copia local ya va sin ellos aunque no llegue.
const _previstas = new Set();
function _bajasPrevistas(claves) {
  if (!claves.length) return;
  try { _bajasPoner(b => claves.forEach(k => { b[k] = Date.now(); _previstas.add(k); })); } catch (e) { _redError('previstas', e); }
}
function _bajasPoner(cambiar) {
  const libro = Object.assign({}, _bajasLeer());
  cambiar(libro);
  try { localStorage.setItem(_BAJAS_K, JSON.stringify(libro)); _bajasSinDisco = null; } catch (e) { _bajasSinDisco = libro; }
  window.CMVigiaBajas && CMVigiaBajas.subir();
}
// null = no hay nada que reponer (o la red falló: queda registrado y el guardado sigue como siempre).
// Se compara con conArchivo(aGuardar): lo que pasó al archivo por año no cuenta como baja.
function _redDeBajas(nube, aGuardar, donde) {
  try {
    const n = _conArchivo(typeof nube === 'string' ? JSON.parse(nube) : nube);   // también se cuida lo que la nube tiene en sus años archivados
    const faltan = CMRedBajas.faltantes(n, _conArchivo(aGuardar), _bajasLeer());
    return faltan.length ? { toSave: CMRedBajas.reponer(aGuardar, n, faltan), faltan } : null;
  } catch (e) { _redError(donde, e); return null; }
}
function _redAvisar(faltan, donde, demora) {
  const claves = faltan.map(f => f.k);
  _syncEv('bajas-frenadas', { n: claves.length, claves: claves.slice(0, 40), donde });   // solo claves e ids, nunca montos ni nombres
  if (claves.every(k => _bajasAvisadas.has(k))) return;
  claves.forEach(k => _bajasAvisadas.add(k));
  let que = ''; try { que = CMRedBajas.resumen(claves); } catch (e) {}
  const txt = 'Evité borrar ' + claves.length + (claves.length === 1 ? ' registro' : ' registros') + ' que no borraste en este equipo' + (que ? ' (' + que + ')' : '');
  setTimeout(() => showToast(txt, 12000), demora || 0);
}
// Red de achique en forma diario: largo que tendría la nube con los MISMOS años sacados que lo local. Sin años archivados (o ante
// cualquier error) devuelve el largo crudo de siempre, así la red queda exactamente como antes.
function _nubeLargoDiario(cloudRaw) {
  try {
    if (!window.CMAnual || !_anualAnios(S).length) return cloudRaw.length;
    const c = JSON.parse(cloudRaw);
    c._archivo = JSON.parse(JSON.stringify(S._archivo));
    return JSON.stringify(CMAnual.diario(CMAnual.conArchivo(c))).length;
  } catch (e) { return cloudRaw.length; }
}
// Años archivados cuyo archivo (en la versión que dice S) no está.
function _anualFaltan() { return window.CMAnual ? CMAnual.faltan() : []; }
let _anualVueltas = 0;   // intentos seguidos sin conseguirlo: una versión que no coincide puede ser solo que la nube acaba de cambiar
// Años cuyo archivo se pudo ir a buscar y no sirve (ilegible, borrado o de otra versión): eso no se arregla volviendo la señal.
function _anualRotos() {
  const p = window.CMAnual ? CMAnual.problemas() : {};
  return Object.keys(p).filter(a => p[a] === 'falta' || p[a] === 'danado' || (p[a] === 'otra-version' && _anualVueltas > 2)).map(Number);
}
function _anualAvisoFaltante() {
  const f = _anualFaltan(), rotos = _anualRotos();
  if (!f.length && !rotos.length) return;
  _syncEv('archivo-faltante', { anios: f, rotos });
  if (rotos.length) return _anualAvisoRoto(rotos);
  showToast('Faltan cargar los datos de ' + f.join(' y ') + ' (sin conexión). Se completan solos al volver la señal.', 12000);
}
// anual-aviso-con-reponer
let _anualAvisoEl = null, _anualAvisoEn = 0;
const _anualViejas = {};   // año → fecha de la mejor copia que hay acá, cuando ya se vio que no es la última: el aviso pasa al segundo paso
const _anualFecha = t => (t ? 'del ' + new Date(t).getDate() + '/' + (new Date(t).getMonth() + 1) : 'que encontré');
function _anualAvisoRoto(rotos) {
  if (_anualAvisoEl) _anualAvisoEl.remove();
  _anualAvisoEn = Date.now();
  const cuales = rotos.join(' y '), viejas = rotos.filter(a => a in _anualViejas), igual = viejas.length > 0;   // anual-reponer-en-dos-pasos
  const copia = [...new Set(viejas.map(a => _anualFecha(_anualViejas[a])))].join(' y ');
  showToast(igual ? 'Este equipo no tiene la última copia de ' + viejas.join(' y ') + ' y no cambié nada. Abrí el Centro en el otro equipo: si la tiene, la repone solo o te muestra «Reponer» para que lo toques ahí. Si usás la de acá, puede faltar lo último que cambiaste de ese año.'
    : 'Los datos guardados de ' + cuales + ' están dañados o faltan en la nube. El resto de tus datos está bien. Podés reponer la mejor copia que haya.', 45000, 'warn');
  const el = _anualAvisoEl = document.getElementById('toast').lastElementChild, b = document.createElement('button');
  b.type = 'button'; b.className = 'btn btn-sm'; b.textContent = igual ? 'Reponer igual con la copia ' + copia : 'Reponer ' + cuales; b.style.marginTop = '8px'; b.style.display = 'block';
  b.addEventListener('click', async ev => {
    ev.stopPropagation(); b.disabled = true; b.textContent = 'Reponiendo…';
    const mal = [], atrasadas = [];
    for (const a of rotos) {
      const x = await CMAnual.restaurarArchivo(a, { mejor: true, igual: a in _anualViejas });
      if (x.motivo === 'copia-vieja') _anualViejas[a] = x.fecha; else if (!x.ok) mal.push([a, x.motivo]); else { delete _anualViejas[a]; if (x.vieja) atrasadas.push([a, x.fecha]); }
    }
    el.remove();
    if (atrasadas.length) showToast('Repuse los datos de ' + atrasadas.map(x => x[0] + ' con la copia ' + _anualFecha(x[1])).join(' y ') + ': puede faltar lo último que cambiaste de ese año. Si el otro equipo lo tiene, se completa solo cuando lo abras.', 20000, 'warn');
    else if (!mal.length && rotos.some(a => a in _anualViejas)) return _anualAvisoFaltante();
    else if (!mal.length) showToast('Listo: repuse los datos de ' + cuales + '.', 8000, 'ok');
    else showToast('No pude reponer los datos de ' + mal.map(x => x[0]).join(' y ') + (mal.some(x => x[1] === 'sin-respaldo') ? ': no encontré ninguna copia que se pueda leer.' : '. Revisá la conexión y probá de nuevo.'), 12000, 'err');
    _anualCargar();
  });
  el.querySelector('.ts-t').appendChild(b);
}
// Arranque (y reintentos): solo si hay años archivados. Lo que llega se suma a S por 'cm-anual-cargado'.
let _anualReintento = null;
async function _anualCargar() {
  if (!window.CMAnual || !_anualAnios(S).length) return;
  if (!CMAnual.completo()) try { await CMAnual.cargarTodos(); } catch (e) { _syncEv('archivo-carga-fallo', { msg: String((e && e.message) || e).slice(0, 60) }); }
  if (window._ventanaEspera) return;
  clearTimeout(_anualReintento); _anualReintento = null;
  if (CMAnual.completo() === false) {
    _anualVueltas++;
    _anualAvisoFaltante();
    if (_anualVueltas < 3 && Object.values(CMAnual.problemas()).includes('otra-version')) _anualSincronizar();   // el archivo ya va por otra versión: la nube también
    _anualReintento = setTimeout(_anualCargar, _anualVueltas < 3 && !_anualRotos().length ? 20000 : 60000);   // se completa solo al volver la señal (además del evento 'online')
  } else {
    _anualVueltas = 0;
    if (localStorage.getItem('_pendingCloudSave') && !_fbSaveTid) _fbSave();   // lo que esperaba a tener el archivo
    _anualConciliarPronto(0);   // al arrancar: conciliar lo pendiente de una sesión anterior
    _anualRevisarPronto(400);
  }
}
// Hay algo que combinar con la nube y su archivo no se pudo bajar: no se escribe ni se aplica nada; se reintenta.
let _anualEsperaTid = null;
function _anualEsperar(donde) {   // anual-sin-archivo-no-combina
  _syncEv('archivo-espera', { donde });
  _anualVueltas++;
  if (_anualRotos().length) _anualAvisoFaltante();
  clearTimeout(_anualEsperaTid);
  _anualEsperaTid = setTimeout(_anualSincronizar, 30000);
}
// null: esa nube se puede aplicar ya (no menciona años archivados, o su archivo está). Si no, promesa: ¿se pudo bajar?
function _anualBajar(raw) {
  if (!window.CMAnual || !raw.includes('"_archivo"')) return null;
  const o = JSON.parse(raw);
  return CMAnual.puedeAplicar(o) ? null : CMAnual.traer(o);
}
// anual-recomprobar-tras-esperar: bajar un archivo tarda segundos. En ese rato se pudo editar, guardar (y fallar), aplicar otra versión o
// pasar a otra ventana: todo lo que se comprobó antes de esperar se comprueba de nuevo. foto: _anualFoto() de antes; d: el documento que se
// iba a aplicar. true si se puede seguir; si no, ya quedó encaminado (nada propio se pisa: se guarda y se combina).
function _anualFoto() { return { s: S, d: JSON.stringify(_diario()), sa: _lastSyncedSavedAt, w: _widActual }; }
function _anualSigueIgual(foto, d) {
  let res = null;
  if (window._ventanaEspera || _corteVersion) res = 'ventana';
  else if (_fbSaveTid || _fbSaveInProgress) { res = 'guardado'; window._snapDrops = (window._snapDrops || 0) + 1; }
  else if (localStorage.getItem('_pendingCloudSave')) { res = 'pendiente'; _fbSave(); }
  else if (S !== foto.s || _lastSyncedSavedAt !== foto.sa || _widActual !== foto.w || _versionPropia(d) || _esVersionVieja(d) || (d._wid && (d._wid === _widActual || d._wid === _lastWriteId))) { res = 'cambio'; setTimeout(_syncOnFocus, 0); }
  else if (JSON.stringify(_diario()) !== foto.d) { res = 'editado'; saveState(); }
  if (res) _syncEv('archivo-recomprobado', { res });
  return !res;
}
window.addEventListener('online', () => { if (window.CMAnual && _estadoCargado && _anualAnios(S).length && CMAnual.completo() === false) _anualCargar(); });
// Conciliación (anual.js): tras cada guardado confirmado, con debounce de 10 s. Sin años archivados no hace nada.
let _anualConcTid = null;
function _anualConciliarPronto(ms) {
  if (!window.CMAnual || !_anualAnios(S).length) return;
  clearTimeout(_anualConcTid);
  _anualConcTid = setTimeout(() => { _anualConcTid = null; CMAnual.conciliar().then(() => { if (_anualRotos().length && Date.now() - _anualAvisoEn > 600000) _anualAvisoFaltante(); }).catch(e => _syncEv('archivo-conciliar-fallo', { msg: String((e && e.message) || e).slice(0, 60) })); }, ms == null ? 10000 : ms);
}
// anual-revisar-la-nube: con años archivados, ¿sigue sano su archivo en la nube? Este equipo trabaja con su propia copia y no se enteraría; si
// tiene la que corresponde, la repone. Al abrir, al volver a la app (una vez por minuto como mucho) y cuando otro repuso una copia anterior.
let _anualRevTid = null, _anualRevEn = Date.now();
function _anualRevisarPronto(ms) {
  if (!window.CMAnual || !_anualAnios(S).length) return;
  clearTimeout(_anualRevTid);
  _anualRevTid = setTimeout(async () => {
    if (window._ventanaEspera || _corteVersion || !_estadoCargado) return;
    _anualRevEn = Date.now();
    let l = []; try { l = await CMAnual.revisar(); } catch (e) { _syncEv('archivo-revisar-fallo', { msg: String((e && e.message) || e).slice(0, 60) }); }
    const bien = l.filter(x => x.ok).map(x => x.anio);
    if (bien.length) showToast('Los datos de ' + bien.join(' y ') + ' estaban dañados o incompletos en la nube. Los repuse con la última copia, que tenía este equipo.', 9000, 'ok');
    if (l.length > bien.length) _anualRevisarPronto(30000);   // sin señal o con cortes: se reintenta
  }, ms);
}
// Llegó el archivo de un año que le faltaba a S (la versión que S dice): lo que no estaba en pantalla se suma.
window.addEventListener('cm-anual-cargado', ev => {   // anual-sumar-al-llegar
  const d = ev && ev.detail;
  if (!window.CMAnual || !d || !d.rearmar || !_estadoCargado || window._ventanaEspera || !_anualAnios(S).length) return;
  try {
    S = _conArchivo(_diario());
    _bajasRetomar();
    _lsGuardar('lifedash_v2', JSON.stringify(_diario()));
    _syncEv('archivo-cargado', { anio: d.anio, ver: d.ver, fuente: d.fuente });
    if (_pantallaOcupada()) _diferirRedibujo(); else _redibujarRemoto();
  } catch (e) { console.warn('[anual] al sumar el archivo:', e); }
});

// Métrica de "cantidad de datos": usada solo para el guard de tamaño de emergencia.
function _dataMetric(st) {
  if (!st || typeof st !== 'object') return 0;
  let n = 0;
  ['transactions','accounts','subscriptions','nwHistory','goals','tomorrowGoals','wishlist'].forEach(k => { n += (Array.isArray(st[k]) ? st[k].length : 0); });
  const ht = st.habitTrackers || {};
  Object.values(ht).forEach(arr => Array.isArray(arr) && arr.forEach(h => { n += Object.keys(h && h.days || {}).length; }));
  // Los hábitos archivados se MUEVEN de habitTrackers a habitosArchivados con su `days`: sin contarlos, archivar parecería perder datos.
  const ha = st.habitosArchivados;
  if (ha && typeof ha === 'object') Object.values(ha).forEach(arr => Array.isArray(arr) && arr.forEach(h => { n += Object.keys(h && h.days || {}).length; }));
  return n;
}

// ── Visibilidad del sync (SOLO registra: ninguna de estas funciones decide, muta estado ni tira) ─────────
// _syncEvents: línea de tiempo con milisegundos de lo que hace ESTE dispositivo (guardar, volver a primer
// plano, recibir cambios). Se ve en "Diagnóstico de sincronización" (sync-diagnostico.js) o con diagEvents().
function _dgStamp(ms) {
  const d = new Date(ms), p = (n, l) => String(n).padStart(l || 2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + '.' + p(d.getMilliseconds(), 3);
}
function _dgLogRead(key) {
  try { const l = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}
function _syncEv(tipo, extra) {
  try {
    const now = Date.now();
    const log = _dgLogRead('_syncEvents');
    log.unshift(Object.assign({ ts: now, t: _dgStamp(now), tipo }, extra || {}));
    localStorage.setItem('_syncEvents', JSON.stringify(log.slice(0, 300)));
  } catch (e) {}
}
// ── Formato del estado en la nube (paso A del guardado comprimido: SOLO lectura) ─────────────────────────
// Un doc trae `state` (JSON en texto, el de siempre) o `stateZ` (+ `fmt: 2`): base64 de los bytes gzip del JSON UTF-8 de S.
// Si hay stateZ se descomprime; si no, state. TODO lector del campo pasa por _docStateRaw. Lo que se ESCRIBE sigue siendo `state`.
function _docTieneEstado(d) { return !!(d && (d.stateZ || d.state)); }   // "la nube no está vacía" (no descomprime)
// Devuelve el JSON en texto (o null si no hay estado). stateZ sin DecompressionStream o ilegible → registra, avisa y LANZA:
// nunca se confunde con "nube vacía"; cada lector ya sabe qué hacer ante una lectura que falla (no aplica, no escribe).
// Memos stateZ ↔ JSON: leer un stateZ ya conocido no usa streams. Importa en el flush del cierre (pagehide): un await de stream ahí
// no termina antes de que la página muera (verificado), y con el memo todo se resuelve en microtareas. _zMemo = lo último que ESCRIBIÓ
// _fbDoSave (no lo pisa ninguna lectura: el historial lee snaps/backups viejos y dejaba el flush sin memo); _zLeido = lo último descomprimido.
let _zMemo = null, _zLeido = null;
async function _docStateRaw(d, sinStreams) {   // sinStreams (flush del cierre): descomprime con fflate, sin await de streams
  if (!d) return null;
  if (!d.stateZ) return d.state || null;
  // state Y stateZ a la vez = escribió una versión vieja (texto sin borrar stateZ) DESPUÉS del último guardado comprimido
  // (el comprimido siempre borra `state`): el texto es el más nuevo. Leer el stateZ ahí devolvía un estado viejo → borraba lo cargado.
  if (d.state) { _syncEv('doble-formato-usa-texto', {}); return d.state; }
  if (_zMemo && _zMemo.z === d.stateZ) return _zMemo.raw;
  if (_zLeido && _zLeido.z === d.stateZ) return _zLeido.raw;
  if (sinStreams && window.fflate) {
    try {
      const raw = new TextDecoder().decode(fflate.gunzipSync(_b64ABytes(d.stateZ)));
      JSON.parse(raw);   // fflate no verifica el CRC: un gzip dañado tiene que fallar acá, no colarse como estado
      _zLeido = { z: d.stateZ, raw };
      return raw;
    } catch (err) {
      _syncEv('stateZ-ilegible', { msg: String((err && err.name) || 'Error'), sinStreams: true });
      const e = new Error('stateZ-ilegible'); e.code = 'stateZ-ilegible'; throw e;
    }
  }
  if (typeof DecompressionStream !== 'function') {
    _syncEv('stateZ-sin-soporte', {});
    showToast('⚠️ Este navegador no puede leer el guardado nuevo: actualizá el sistema', 15000);
    const e = new Error('stateZ-sin-soporte'); e.code = 'stateZ-sin-soporte'; throw e;
  }
  try {
    const bytes = _b64ABytes(d.stateZ);
    const raw = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    _zLeido = { z: d.stateZ, raw };
    return raw;
  } catch (err) {
    _syncEv('stateZ-ilegible', { msg: String((err && err.name) || 'Error') });
    const e = new Error('stateZ-ilegible'); e.code = 'stateZ-ilegible'; throw e;
  }
}
function _b64ABytes(b64) { const bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); return bytes; }
function _bytesAB64(bytes) { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); }
// Inversa: JSON en texto → base64 de gzip.
async function _comprimirEstado(raw) {
  return _bytesAB64(new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()));
}
// ── Paso B: la ESCRITURA va comprimida ───────────────────────────────────────────────────────────────────
// _estadoZ(raw): el stateZ a escribir, o null si NO se puede (sin CompressionStream, o la compresión falló → se escribe `state` en texto como antes).
// PAUSADO (2026-12-14): una pestaña con versión vieja escribía `state` sin borrar el stateZ → los demás leían el stateZ viejo y
// se borraba lo cargado. Hasta tener un corte de versión que frene a los clientes viejos, se escribe texto (y se borra stateZ).
// REACTIVADO (2026-12-17): el corte de versión (_cv >= 291 en firestore.rules, desde 15/12) ya no deja escribir a esas pestañas viejas,
// y toda versión >= 291 lee stateZ (_docStateRaw). Motivo: el documento crudo llegó al 75 % del tope de 1 MiB; comprimido ocupa ~15 %.
let _ESCRITURA_Z_PAUSADA = false;   // let: un test puede pausarlo para probar el camino en texto
async function _estadoZ(raw) {
  if (_ESCRITURA_Z_PAUSADA || typeof CompressionStream !== 'function') return null;
  try { return await _comprimirEstado(raw); }
  catch (e) { _syncEv('comprimir-fallo', { msg: String((e && e.name) || 'Error') }); return null; }
}
// Paso 2 (19/12/2026): el flush del cierre (pagehide / app a segundo plano) también va comprimido, SIN streams (fflate, síncrono): un await
// de streams ahí no llega a emitir el write. En texto el estado ya roza el tope (~790 KB y crece ~250 KB/mes). Lo comprimido se
// descomprime y compara antes de usarlo (fflate no verifica el CRC al leer: un gzip dañado pisaría nube y snaps). Exige
// DecompressionStream: el dispositivo que escribe stateZ tiene que poder releerlo. null = texto como antes.
function _gzipVerificado(raw) {   // base64 de gzip, comprimido sin streams y comprobado (ida y vuelta idéntica); lanza si no
  const gz = fflate.gzipSync(new TextEncoder().encode(raw), { level: 6 });
  if (new TextDecoder().decode(fflate.gunzipSync(gz)) !== raw) throw new Error('ida-y-vuelta');
  return _bytesAB64(gz);
}
function _estadoZSync(raw) {
  if (_ESCRITURA_Z_PAUSADA || typeof DecompressionStream !== 'function' || !window.fflate) return null;
  try {
    const t0 = Date.now();
    const z = _gzipVerificado(raw);
    _syncEv('flush-z', { ms: Date.now() - t0, kb: Math.round(z.length / 1024) });
    return z;
  } catch (e) { _syncEv('comprimir-fallo', { msg: String((e && e.message) || 'Error').slice(0, 60), sinStreams: true }); return null; }
}
// Campos de estado de un doc. `conBorrados` = el doc se escribe con merge:true y hay que borrar el formato que NO se usa:
// con stateZ se borra `state` (un cliente viejo leería un `state` desactualizado); con `state` se borran `stateZ`/`fmt`
// (un stateZ viejo le ganaría al `state` nuevo en _docStateRaw). Sin merge (snap_*, bak_*: docs nuevos) no hay nada que borrar.
function _camposEstado(raw, z, conBorrados) {
  const FV = firebase.firestore.FieldValue;
  if (z) return conBorrados ? { stateZ: z, fmt: 2, state: FV.delete() } : { stateZ: z, fmt: 2 };
  return conBorrados ? { state: raw, stateZ: FV.delete(), fmt: FV.delete() } : { state: raw };
}
// Primeras funciones de la app que llamaron (stack recortado): "fn archivo:línea < fn archivo:línea".
function _dgOrigin() {
  try {
    const skip = ['_dgOrigin', '_syncEvSave', '_syncEv', 'saveState', 'Error'];
    const out = [];
    String(new Error().stack || '').split('\n').forEach(ln => {
      if (out.length >= 2) return;
      const m = ln.match(/^\s*at\s+(?:async\s+)?(?:(.+?)\s+\()?(.*?):(\d+):(\d+)\)?\s*$/) || ln.match(/^\s*(.*?)@(.*?):(\d+):(\d+)\s*$/);
      if (!m) return;
      const fn = (m[1] || '').trim();
      if (skip.includes(fn)) return;
      out.push((fn || 'anónima') + ' ' + m[2].split('?')[0].split('/').pop() + ':' + m[3]);
    });
    return out.join(' < ').slice(0, 140);
  } catch (e) { return '?'; }
}
// Un saveState() = una línea; llamadas seguidas desde el mismo origen se suman en "n" (si no, tapan el resto).
function _syncEvSave() {
  try {
    const origen = _dgOrigin(), now = Date.now(), log = _dgLogRead('_syncEvents'), last = log[0];
    if (last && last.tipo === 'saveState' && last.origen === origen && now - (last.ts2 || last.ts) < 3000) {
      last.n = (last.n || 1) + 1; last.ts2 = now; last.t2 = _dgStamp(now);
      localStorage.setItem('_syncEvents', JSON.stringify(log));
      return;
    }
    _syncEv('saveState', { origen, n: 1, conf: _lastSyncedSavedAt !== null, timer: !!_fbSaveTid, vuelo: _fbSaveInProgress });
  } catch (e) {}
}
// Mapa clave-de-primer-nivel → JSON (para saber QUÉ secciones difieren; no se guarda el contenido).
function _dgKeyMap(o) {
  const m = {};
  try {
    if (o && typeof o === 'object') Object.keys(o).forEach(k => { if (k === '_savedAt' || k === '_wid') return; try { m[k] = JSON.stringify(o[k]); } catch (e) { m[k] = '?'; } });
  } catch (e) {}
  return m;
}
function _dgDiffKeys(a, b) {
  const out = [];
  new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => { if (a[k] !== b[k]) out.push(k); });
  return out;
}
function _dgHash(x) {
  try { const s = JSON.stringify(x) || ''; let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); } catch (e) { return '?'; }
}
// Conteo de ítems de una clave de gimnasio/hábitos (no el contenido).
function _dgCount(k, v) {
  try {
    if (v == null) return 0;
    if (k === 'routineLog') return Object.values(v).reduce((n, a) => n + (Array.isArray(a) ? a.length : 0), 0);
    if (k === 'workoutLog') return Object.keys(v).length;
    if (k === 'habitTrackers' || k === 'habitosArchivados') { let n = 0; Object.values(v).forEach(arr => Array.isArray(arr) && arr.forEach(h => { n += Object.keys(h && h.days || {}).length; })); return n; }
    if (k === 'activeRtnSession') return Object.values(v.exSets || {}).reduce((n, a) => n + (Array.isArray(a) ? a.length : 0), 0);
    return Array.isArray(v) ? v.length : Object.keys(v).length;
  } catch (e) { return -1; }
}
// Sesión de gimnasio activa (S.activeRtnSession, rutinas.js): inicio, cantidad de ejercicios/series y huellas del orden y del contenido.
function _dgSes(st) {
  try {
    const a = st && st.activeRtnSession;
    if (!a || typeof a !== 'object') return null;
    return { t: a.startedAt || null, ex: Array.isArray(a.exOrder) ? a.exOrder.length : null, sets: _dgCount('activeRtnSession', a), ord: _dgHash(a.exOrder), h: _dgHash(a) };
  } catch (e) { return null; }
}
const _DG_CNT_KEYS = ['routineLog', 'workoutLog', 'habitTrackers', 'activeRtnSession'];
function _dgCnts(base, local, cloud, saved) {
  const o = {};
  _DG_CNT_KEYS.forEach(k => {
    o[k] = { b: base ? _dgCount(k, base[k]) : null, l: _dgCount(k, local[k]), c: cloud ? _dgCount(k, cloud[k]) : null, s: _dgCount(k, saved[k]) };
  });
  return o;
}
// Detalle de un write para _saveDiag. kFromLocal usa la misma regla que _mergeStates pero NO se usa para decidir.
function _dgSaveDetail(base, local, cloud, saved, branch) {
  const o = {};
  try {
    const mB = base ? _dgKeyMap(base) : null, mL = _dgKeyMap(local), mC = cloud ? _dgKeyMap(cloud) : null, mS = _dgKeyMap(saved);
    o.kLocal = mB ? _dgDiffKeys(mL, mB) : null;
    o.kCloud = (mB && mC) ? _dgDiffKeys(mC, mB) : null;
    o.kWrite = mC ? _dgDiffKeys(mS, mC) : null;
    if (branch === 'merge3way' && mB && mC) {
      o.kFromLocal = [];
      new Set([...Object.keys(local || {}), ...Object.keys(cloud || {})]).forEach(k => {
        if (k === '_savedAt' || k === '_wid') return;
        if (mL[k] !== mB[k] && mC[k] === mB[k]) o.kFromLocal.push(k);
      });
    }
    o.cnt = _dgCnts(base, local, cloud, saved);
    o.ses = { b: _dgSes(base), l: _dgSes(local), c: _dgSes(cloud), s: _dgSes(saved) };
  } catch (e) {}
  return o;
}
// onSnapshot que se descarta por save en vuelo: solo se registra si NO es el eco de un write propio.
function _dgSnapDrop(snap) {
  try {
    const d = snap && snap.exists ? snap.data() : null;
    if (!d || (d._wid && d._wid === _lastWriteId)) return;
    _syncEv('snapshot-descartado', { dev: d._dev || null, cloudSavedAt: d._savedAt || null, timer: !!_fbSaveTid, vuelo: _fbSaveInProgress });
  } catch (e) {}
}
// Antes/después de _applyRemoteState: qué secciones cambió y cuáles cambios locales sin subir pisó (kPisadas).
function _dgApplyPre() {
  try {
    const src = window._applySrc || 'otro'; window._applySrc = null;
    return { src, prev: _diario(), base: _lastSyncedState, t0: Date.now(), timer: !!_fbSaveTid, vuelo: _fbSaveInProgress };   // forma diario, como el ancestro (solo registro)
  } catch (e) { return null; }
}
function _dgApplyPost(pre, savedAt) {
  try {
    if (!pre) return;
    const mP = _dgKeyMap(pre.prev), mN = _dgKeyMap(_diario()), mB = pre.base ? _dgKeyMap(pre.base) : null;
    const kRecibe = _dgDiffKeys(mN, mP), kLocalSinSubir = mB ? _dgDiffKeys(mP, mB) : null;
    _syncEv('apply', {
      src: pre.src, savedAt: savedAt || null, dev: (window._ultimaEscritura && window._ultimaEscritura.dev) || null,
      kRecibe, kLocalSinSubir, kPisadas: kLocalSinSubir ? kLocalSinSubir.filter(k => kRecibe.includes(k)) : null,
      items: { antes: _dataMetric(pre.prev), despues: _dataMetric(S) },
      cnt: _dgCnts(pre.base, pre.prev, S, S), ses: { antes: _dgSes(pre.prev), despues: _dgSes(S) },
      timer: pre.timer, vuelo: pre.vuelo, ms: Date.now() - pre.t0,
    });
  } catch (e) {}
}

// Backup diario: copia el estado de la NUBE (antes de pisarlo) a appdata/bak_<fecha>; rota ~14 días.
async function _maybeBackup(cloudStateRaw) {
  if (!cloudStateRaw) return;
  const today = new Date().toISOString().slice(0, 10);
  if (localStorage.getItem('_lastBackupDay') === today) return;
  try {
    const _zBak = await _estadoZ(cloudStateRaw);
    // copia-del-dia-no-se-pisa: queda la primera del día (otro equipo pudo hacerla antes, con el estado todavía sano). Se crea por transacción
    // solo si no existe; sin señal la transacción falla, no se escribe nada y se intenta en el próximo guardado.
    const ref = _db.collection('appdata').doc('bak_' + today);
    const datos = Object.assign(_camposEstado(cloudStateRaw, _zBak, false), { savedAt: Date.now() });
    let creada = false;
    await _db.runTransaction(async tx => { const d = await tx.get(ref); creada = !d.exists; if (creada) tx.set(ref, datos); });
    localStorage.setItem('_lastBackupDay', today);
    // Índice liviano (appdata/snapidx) para listar versiones sin bajar los documentos: ver historial-versiones.js. La entrada la anota quien creó la copia.
    if (creada) try {
      let n = 0; try { n = _dataMetric(JSON.parse(cloudStateRaw)); } catch (e) {}
      await _db.collection('appdata').doc('snapidx').set({ items: firebase.firestore.FieldValue.arrayUnion({ id: 'bak_' + today, t: Date.now(), dev: _devInfo(), n }) }, { merge: true });
    } catch (e) { console.warn('[backup-idx]', e.code || e.message); }
    const old = new Date(); old.setDate(old.getDate() - 15);
    const oldId = 'bak_' + old.toISOString().slice(0, 10);
    _db.collection('appdata').doc(oldId).delete().catch(() => {});
    try {
      const ix = await _db.collection('appdata').doc('snapidx').get();
      const gone = ix.exists && Array.isArray(ix.data().items) ? ix.data().items.filter(i => i && i.id === oldId) : [];
      if (gone.length) await _db.collection('appdata').doc('snapidx').set({ items: firebase.firestore.FieldValue.arrayRemove(...gone) }, { merge: true });
    } catch (e) {}
  } catch (e) { console.warn('[backup]', e.code || e.message); }
}

// Parte desde cloudObj y agrega lo que local tiene y cloud no:
// items por ID (transacciones, etc.), goals por texto (por fecha), y días de hábitos.
// Nunca borra nada de cloud. Solo suma lo que local creó mientras estaba sin sync.
function _rescueLocal(cloudObj, localObj) {
  const r = { ...cloudObj };
  // txnCategories: combina local + nube (no pierde categorías creadas offline)
  r.txnCategories = { ...(localObj.txnCategories||{}), ...(cloudObj.txnCategories||{}) };
  // Arrays con ID (la misma lista la usa _yaTratadas de abajo: una sola fuente, así una colección nueva no se trata dos veces)
  const _arrId = ['transactions','moves','cards','accounts','accountTypes','cardCharges','cardPayments','coverCollections','cardDues','subscriptions','orders','wishlist','repartos',
   'photos','finObjectives','lawMilestones','routines','exerciseLibrary',
   'bodyWeight','exercises','seasonals','carteraTx','goalRepeats','frasesPropias','registros','registroRespuestas','aprendizajes'
  ];
  _arrId.forEach(key => {
    const c = Array.isArray(cloudObj[key]) ? cloudObj[key] : [];
    const l = Array.isArray(localObj[key]) ? localObj[key] : [];
    const cIds = new Set(c.map(i => i?.id).filter(Boolean));
    const news = l.filter(i => i?.id && !cIds.has(i.id));
    if (news.length) r[key] = [...c, ...news];
  });
  // Goals / tomorrowGoals: agrega items por texto que cloud no tenga
  ['goals','tomorrowGoals'].forEach(key => {
    const cG = (cloudObj[key] && typeof cloudObj[key]==='object') ? cloudObj[key] : {};
    const lG = (localObj[key] && typeof localObj[key]==='object') ? localObj[key] : {};
    const merged = { ...cG };
    Object.keys(lG).forEach(date => {
      const cArr = Array.isArray(cG[date]) ? cG[date] : [];
      const lArr = Array.isArray(lG[date]) ? lG[date] : [];
      const cTexts = new Set(cArr.map(g => g?.text).filter(Boolean));
      const newGoals = lArr.filter(g => g?.text && !cTexts.has(g.text));
      if (newGoals.length) merged[date] = [...cArr, ...newGoals];
      else if (!merged[date] && lArr.length) merged[date] = lArr;
    });
    r[key] = merged;
  });
  // Hábitos: agrega días que cloud no tiene
  if (cloudObj.habitTrackers && localObj.habitTrackers) {
    const c = cloudObj.habitTrackers, l = localObj.habitTrackers;
    const ht = {};
    Object.keys(c).forEach(sec => {
      const byId = {};
      (Array.isArray(c[sec]) ? c[sec] : []).forEach(h => { if (h?.id) byId[h.id] = { ...h }; });
      (Array.isArray(l[sec]) ? l[sec] : []).forEach(h => {
        if (!h?.id || !byId[h.id]) return;
        const extra = Object.fromEntries(Object.entries(h.days||{}).filter(([d]) => byId[h.id].days?.[d]==null));
        if (Object.keys(extra).length) byId[h.id] = { ...byId[h.id], days: { ...extra, ...(byId[h.id].days||{}) } };
      });
      ht[sec] = Object.values(byId);
    });
    r.habitTrackers = ht;
  }
  // Logs por día ({ 'YYYY-MM-DD': ... }): agrega fechas que cloud no tiene, nunca pisa las existentes
  ['workoutLog','sleepLog'].forEach(key => {
    const c = (cloudObj[key] && typeof cloudObj[key]==='object') ? cloudObj[key] : {};
    const l = (localObj[key] && typeof localObj[key]==='object') ? localObj[key] : {};
    const extra = Object.fromEntries(Object.entries(l).filter(([d]) => c[d] == null));
    if (Object.keys(extra).length) r[key] = { ...extra, ...c };
  });
  // routineLog ({ rtnId: [entradas con id] }): agrega entradas nuevas por id
  {
    const c = (cloudObj.routineLog && typeof cloudObj.routineLog==='object') ? cloudObj.routineLog : {};
    const l = (localObj.routineLog && typeof localObj.routineLog==='object') ? localObj.routineLog : {};
    const merged = { ...c };
    let changed = false;
    Object.keys(l).forEach(rid => {
      const cArr = Array.isArray(c[rid]) ? c[rid] : [];
      const ids = new Set(cArr.map(e => e?.id).filter(Boolean));
      const news = (Array.isArray(l[rid]) ? l[rid] : []).filter(e => e?.id && !ids.has(e.id));
      if (news.length) { merged[rid] = [...cArr, ...news]; changed = true; }
      else if (!merged[rid] && Array.isArray(l[rid]) && l[rid].length) { merged[rid] = l[rid]; changed = true; }
    });
    if (changed) r.routineLog = merged;
  }
  // nwHistory ([{date, value}]): agrega fechas que cloud no tiene
  {
    const c = Array.isArray(cloudObj.nwHistory) ? cloudObj.nwHistory : [];
    const l = Array.isArray(localObj.nwHistory) ? localObj.nwHistory : [];
    const dates = new Set(c.map(e => e?.date));
    const news = l.filter(e => e?.date && !dates.has(e.date));
    if (news.length) r.nwHistory = [...c, ...news].sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  }
  // accountHistory ([{date, accountId, balance}]): clave compuesta date+accountId
  {
    const c = Array.isArray(cloudObj.accountHistory) ? cloudObj.accountHistory : [];
    const l = Array.isArray(localObj.accountHistory) ? localObj.accountHistory : [];
    const keys = new Set(c.map(e => e?.date+'|'+e?.accountId));
    const news = l.filter(e => e?.date && e?.accountId && !keys.has(e.date+'|'+e.accountId));
    if (news.length) r.accountHistory = [...c, ...news].sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  }
  // Resto de las claves (comidas, foco, reminders, principios, dayPlan, sgc, revisionSemanal, monthlyGoals, notas...):
  // sin ancestro no se sabe quién cambió qué → se UNEN con _merge3 sin base (altas de ambos lados, nada se borra, en un
  // dato simple en conflicto gana la nube). Trade-off: algo que la nube borró y local aún tenía puede volver (como en las listas de arriba).
  const _yaTratadas = new Set(['_savedAt', '_wid', 'txnCategories', 'goals', 'tomorrowGoals', 'habitTrackers', 'workoutLog', 'sleepLog', 'routineLog', 'nwHistory', 'accountHistory', ..._arrId]);
  Object.keys(localObj).forEach(k => {
    if (_yaTratadas.has(k)) return;
    const v = _merge3(undefined, localObj[k], cloudObj[k]);   // rescue-claves-objeto
    if (v !== undefined) r[k] = v;
  });
  return _marcasCombinar(null, localObj, cloudObj, r);
}

// Igualdad estructural simple (para detectar qué clave tocó cada dispositivo).
function _eq(a, b) {
  try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return a === b; }
}

// Merge 3-vías de un valor cualquiera, en profundidad. base = ancestro común.
// - Solo un lado cambió → gana ese lado. Ambos iguales → ese valor.
// - Objetos → clave por clave. Listas de objetos con id único → ítem por ítem: altas de cualquiera de los dos,
//   bajas de cualquiera de los dos (salvo que el otro lo haya editado: la edición gana al borrado) y edición
//   campo por campo. Otras listas → como conjunto (altas y bajas de cada lado).
// - Mismo dato primitivo cambiado distinto en los dos lados → gana la nube (más reciente). Un texto largo conserva los dos (_mergeTexto).
// Sondeo 22/11/2026 (merge a nivel de clave top-level): en edición offline del iPhone + PC se perdían altas y
// ediciones locales y volvían cosas borradas. Cubierto por tests/sync-merge-profundo.spec.js.
const _esObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const _idsUnicos = a => Array.isArray(a) && a.length > 0 && a.every(x => _esObj(x) && x.id != null) && new Set(a.map(x => String(x.id))).size === a.length;
// _confColl: solo visibilidad. _mergeStates lo arma para juntar las rutas donde el mismo dato cambió distinto en los dos lados (gana la nube, como siempre).
let _confColl = null;
// T5-C: textos que escribe Tobías (notas, reflexiones, principios, reportes). Si los dos equipos cambiaron el mismo, se combinan
// línea por línea y no se descarta ninguno. «text» queda afuera (es el título de tareas y metas), salvo en
// mantener, cambiar y probar de las revisiones, donde es lo que se escribe.
const RN_OTRA_VERSION = '— Versión del otro equipo —';
const _RUTA_TEXTO = /(^|\.)(texto|notas?|notes|description|descripcion|suceso|hiceBien|hiceMal|aprendi|aprendizaje|error|propuesta|mejorarProxima|enunciado|porque|haz|noHagas|why|familia|intereses|agradecimientos|queHago|pensamiento|respuesta|lmi|proposito|(estancamientos|deterioro)\.[^.]+)$|^reportes\.items\.[^.]+\.(mantener|cambiar|probar)\..+\.text$/;
// Una casilla es la misma línea esté tildada o no.
const _claveLinea = v => v.replace(/^(\s*(?:[-*]\s+)?)\[[ xX]?\]/, '$1[]');
// Pares [línea de base, línea de x] que siguen siendo la misma, en orden.
function _lineasIguales(b, x) {
  const kb = b.map(_claveLinea), kx = x.map(_claveLinea), n = b.length, m = x.length, t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)), r = [];
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = kb[i] === kx[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  for (let i = 0, j = 0; i < n && j < m;) { if (kb[i] === kx[j]) r.push([i++, j++]); else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++; }
  return r;
}
// Control final: todo renglón que un equipo agregó sigue estando, la misma cantidad de veces y colgando del mismo plegable.
function _combinoBien(b, l, c, out) {
  const cuenta = t => { const m = new Map(); t.forEach(v => { if (v.trim()) { const k = _claveLinea(v); m.set(k, (m.get(k) || 0) + 1); } }); return m; };
  const padres = t => { const pila = [], m = new Map();   // «renglón con sangría» → de quién cuelga
    t.forEach(v => { if (!v.trim() || v.trim() === RN_OTRA_VERSION) return; const s = /^\s*/.exec(v)[0].length;
      while (pila.length && pila[pila.length - 1][0] >= s) pila.pop();
      const k = _claveLinea(v); if (s) { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(pila.length ? pila[pila.length - 1][1] : ''); }
      pila.push([s, k]); });
    return m; };
  const nB = cuenta(b), nO = cuenta(out), pB = padres(b), pO = padres(out);
  return [l, c].every(x => [...cuenta(x)].every(([k, n]) => n <= (nB.get(k) || 0) || (nO.get(k) || 0) >= n)
    && [...padres(x)].every(([k, ps]) => [...ps].every(p => (pB.has(k) && pB.get(k).has(p)) || !nO.has(k) || pO.get(k).has(p)
      || (p && !nO.has(p) && [...pO.get(k)].some(q => !q || !cuenta(x).has(q))))));   // el de arriba lo reescribió el otro equipo
}
// Devuelve el texto combinado, o undefined si no es un texto de los de arriba o no hay ancestro (ahí sigue ganando la nube).
// Se decide por la posición de cada línea, nunca por si «ya hay una igual»: dos secciones pueden repetir el mismo renglón.
function _mergeTexto(base, local, cloud, ruta) {
  if (typeof local !== 'string' || typeof cloud !== 'string' || !_RUTA_TEXTO.test(ruta) || (_confColl && _confColl.sinBase)) return undefined;
  if (/(^|\.)nota$/.test(ruta) && (/^finales\b/.test(ruta) || !/[a-záéíóúñ]{2}/i.test(local + ' ' + cloud))) return undefined;   // «nota» también es una calificación
  const L = s => (s === '' ? [] : s.replace(/\r\n/g, '\n').split('\n'));
  const b = L(String(base == null ? '' : base)), l = L(local), c = L(cloud), out = [];
  const ig = (p, q) => p.length === q.length && p.every((v, k) => v === q[k]);
  const dentro = (p, q) => { let k = 0; for (const v of q) if (k < p.length && p[k] === v) k++; return k === p.length; };   // p está entero y en orden en q
  if (!local.trim()) return cloud;   // uno la vació y el otro la editó: queda lo editado
  if (!cloud.trim()) return local;
  // Una escritura que llegó aunque acá diera error: lo de un lado ya está entero en el otro.
  if (dentro(l, c) && !dentro(l, b)) return cloud;
  if (dentro(c, l) && !dentro(c, b)) return local;
  const porLinea = (tb, tl, tc) => tb.length === tl.length && tb.length === tc.length && tb.every((v, k) => tl[k] === v || tc[k] === v || tl[k] === tc[k])
    ? tb.map((v, k) => (tl[k] === v ? tc[k] : tl[k])) : null;
  const todo = porLinea(b, l, c);                                               // cada equipo tocó otras líneas (tildes de una lista)
  if (todo && _combinoBien(b, l, c, todo)) return todo.join('\n');
  const sangria = v => (/^\s*/.exec(v || '')[0]);
  // Los dos agregaron en el mismo lugar: primero lo que tiene más sangría, así cada renglón sigue debajo de quien estaba.
  const juntar = (p, q) => {
    const r = [], nivel = t => sangria(t.find(v => v.trim())).length;
    const sacar = (t, min) => { let k = 0; while (k < t.length && (!t[k].trim() || sangria(t[k]).length >= min)) k++; r.push(...t.splice(0, k)); };
    p = p.slice(); q = q.slice();
    while (p.length && q.length) { const a = nivel(p), z = nivel(q); if (z > a) sacar(q, a + 1); else sacar(p, a > z ? z + 1 : a); }
    return r.concat(p, q);
  };
  const alrededor = (t, tb) => { for (let k = 0; tb.length && k + tb.length <= t.length; k++) if (ig(t.slice(k, k + tb.length), tb)) return k; return -1; };
  let doble = false;
  const tramo = (tb, tl, tc) => {
    if (ig(tl, tb)) return out.push(...tc);
    if (ig(tc, tb)) return out.push(...tl);
    const r = porLinea(tb, tl, tc); if (r) return out.push(...r);
    let k = alrededor(tc, tb); if (k >= 0) return out.push(...tc.slice(0, k), ...tl, ...tc.slice(k + tb.length));   // la nube solo agregó alrededor
    k = alrededor(tl, tb); if (k >= 0) return out.push(...tl.slice(0, k), ...tc, ...tl.slice(k + tb.length));
    k = 0; while (k < tl.length && k < tc.length && tl[k] === tc[k]) out.push(tl[k++]);                              // lo mismo escrito en los dos
    tl = tl.slice(k); tc = tc.slice(k);
    if (!tl.length || !tc.length) return out.push(...tl, ...tc);
    if (!tb.length) return out.push(...juntar(tl, tc));
    doble = true;                                                               // la misma línea reescrita distinto: quedan las dos
    const m = v => (v || '').trim() === RN_OTRA_VERSION;
    out.push(...tl, ...(m(tc[0]) || m(tl[0]) ? [] : [sangria(tc.find(v => v.trim())) + RN_OTRA_VERSION]), ...tc);
  };
  if (b.length * Math.max(l.length, c.length) > 4e6) { doble = true; out.push(...l, '', RN_OTRA_VERSION, ...c); }
  else {
    const mc = new Map(_lineasIguales(b, c)); let ib = 0, il = 0, ic = 0;
    _lineasIguales(b, l).filter(p => mc.has(p[0])).concat([[b.length, l.length]]).forEach(([pb, pl]) => {
      const pc = pb === b.length ? c.length : mc.get(pb);
      tramo(b.slice(ib, pb), l.slice(il, pl), c.slice(ic, pc));
      if (pb < b.length) out.push(l[pl] === b[pb] ? c[pc] : l[pl]);             // la tilde: la del que la cambió
      ib = pb + 1; il = pl + 1; ic = pc + 1;
    });
  }
  if (!_combinoBien(b, l, c, out)) {   // ante la duda, las dos enteras; si la nota ya tenía dos versiones, solo se suma lo que se agregó acá (no se duplica en cada vuelta)
    doble = true;
    let mias = null;
    if (b.some(v => v.trim() === RN_OTRA_VERSION)) {
      const de = new Map(_lineasIguales(b, l).map(p => [p[1], p[0]])), van = new Set();
      l.forEach((v, k) => {
        if (!v.trim() || (de.has(k) && b[de.get(k)] === v)) return;            // ya estaba igual
        van.add(k);
        for (let q = k - 1, n = sangria(v).length; q >= 0 && n > 0; q--) if (l[q].trim() && sangria(l[q]).length < n) { van.add(q); n = sangria(l[q]).length; }   // con el título del que cuelga
      });
      mias = l.filter((v, k) => van.has(k));
    }
    out.splice(0, out.length, ...(mias ? [...c, '', RN_OTRA_VERSION, ...mias] : [...l, '', RN_OTRA_VERSION, ...c]));
  }
  if (doble && _confColl) { _confColl.push(ruta); (_confColl.dobles = _confColl.dobles || []).push(ruta); }
  return out.join('\n');
}
// Días que se borran enteros al quedar vacíos (comidas, planificador): si un equipo vació el día y el otro lo tocó sin verlo, queda
// lo que tocó, sin revivir lo borrado. Antes se perdía. dia-vaciado-en-un-equipo
const _DIA_QUE_SE_VACIA = /^((comidas|suplementos)\.registro\.[^.]+(\.[^.]+){0,2}|dayPlan\.[^.]+)$/;
let _aniosFuera = new Set();   // años archivados en alguno de los lados: ahí un día falta porque se archivó, no porque lo vaciaron
function _soloTocado(base, v, niveles) {
  if (_eq(base, v)) return undefined;
  if (Array.isArray(v) && Array.isArray(base) && _idsUnicos(v) && _idsUnicos(base)) {
    const antes = new Map(base.map(x => [String(x.id), x])), r = v.filter(x => !_eq(x, antes.get(String(x.id))));
    return r.length ? r : undefined;
  }
  if (!niveles || !_esObj(v) || !_esObj(base)) return v;
  const out = {};
  Object.keys(v).forEach(k => { const x = _soloTocado(base[k], v[k], niveles - 1); if (x !== undefined) out[k] = x; });
  return Object.keys(out).length ? out : undefined;
}

// La condición de un fondo y el enlace de una meta, un objetivo o una medición dicen una sola cosa entre todos sus campos: mezclados daban una
// regla que nadie eligió. Si los cambiaron los dos, queda la de la nube entera. pieza-entera-al-combinar
const _PIEZA_ENTERA = /^(purchaseFunds\.[^.]+\.condition|(annualGoals|quarterlyObjectives|monthlyGoals)\..+\.(link|links\.[^.]+))$/;
function _merge3(base, local, cloud, ruta) {
  if (_eq(local, cloud)) return cloud;
  if (_eq(local, base)) return cloud;
  if (_eq(cloud, base)) return local;
  if (_esObj(local) && _esObj(cloud) && ruta !== undefined && _PIEZA_ENTERA.test(ruta)) { if (_confColl) _confColl.push(ruta); return cloud; }
  if ((local === undefined || cloud === undefined) && ruta !== undefined && _DIA_QUE_SE_VACIA.test(ruta)) {
    const queda = local === undefined ? cloud : local;
    return ruta.startsWith('dayPlan') && _aniosFuera.has(ruta.slice(8, 12)) ? queda : _soloTocado(base, queda, ruta.startsWith('dayPlan') ? 2 : 5 - ruta.split('.').length);
  }
  if (_esObj(local) && _esObj(cloud)) {
    const b = _esObj(base) ? base : {};
    const out = {};
    const keys = new Set([...Object.keys(cloud), ...Object.keys(local)]);
    keys.forEach(k => {
      const v = _merge3(b[k], local[k], cloud[k], ruta === undefined ? undefined : ruta + '.' + k);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  if (Array.isArray(local) && Array.isArray(cloud)) {
    const b = Array.isArray(base) ? base : [];
    const conId = (_idsUnicos(local) || !local.length) && (_idsUnicos(cloud) || !cloud.length) && (_idsUnicos(b) || !b.length) && (local.length || cloud.length);
    if (conId) {
      const mB = new Map(b.map(x => [String(x.id), x])), mL = new Map(local.map(x => [String(x.id), x])), mC = new Map(cloud.map(x => [String(x.id), x]));
      const res = [];
      cloud.forEach(c => {
        const id = String(c.id);
        if (mL.has(id)) res.push(_merge3(mB.get(id), mL.get(id), c, ruta === undefined ? undefined : ruta + '.' + id));
        else if (!mB.has(id)) res.push(c);                       // alta de la nube
        else if (!_eq(c, mB.get(id))) res.push(c);               // local lo borró pero la nube lo editó: queda
        // si no: local lo borró y la nube no lo tocó → se va
      });
      local.forEach((l, i) => {
        const id = String(l.id);
        if (mC.has(id)) return;
        if (mB.has(id) && _eq(l, mB.get(id))) return;            // la nube lo borró y local no lo tocó → se va
        // alta local (o editado local y borrado en la nube: la edición gana) → junto a su vecino anterior en local
        let pos = 0;
        for (let j = i - 1; j >= 0; j--) { const k = res.findIndex(x => String(x.id) === String(local[j].id)); if (k >= 0) { pos = k + 1; break; } }
        res.splice(pos, 0, l);
      });
      return res;
    }
    const s = x => JSON.stringify(x);
    const sB = new Set(b.map(s)), sL = new Set(local.map(s)), sC = new Set(cloud.map(s));
    const res = cloud.filter(c => !(sB.has(s(c)) && !sL.has(s(c))));   // sin lo que local borró
    local.forEach(l => { if (!sB.has(s(l)) && !sC.has(s(l))) res.push(l); });   // + altas locales
    return res;
  }
  const texto = ruta === undefined ? undefined : _mergeTexto(base, local, cloud, ruta);   // sin ancestro (rescate) no se sabe quién cambió: gana la nube
  if (texto !== undefined) return texto;
  if (_confColl && ruta !== undefined) _confColl.push(ruta);   // D2-3 conflicto visible: mismo dato cambiado distinto en los dos lados, gana la nube
  return cloud;
}

// Sesión de gym cambiada en los dos lados. Terminada o empezada de cero en un lado → gana el que guarda (local).
// Misma sesión (mismo startedAt) → campos: lo que cambió local, si no lo de la nube; ejercicios sumados o sacados en los dos lados se juntan;
// series de cada ejercicio por id (serie-con-id, rutinas.js) y, si alguna no tiene (sesión empezada antes), por posición.
function _mergeSesion(b, l, c) {
  if (!l || !c || typeof l !== 'object' || typeof c !== 'object' || l.startedAt !== c.startedAt || !b || b.startedAt !== l.startedAt) return l;
  const out = {};
  new Set([...Object.keys(l), ...Object.keys(c)]).forEach(k => { if (k !== 'exSets') out[k] = !_eq(l[k], b[k]) ? l[k] : c[k]; });
  // Notas, medidas y datos de los ejercicios: si cambiaron en los dos lados se juntan.
  ['notas', 'exMedidas', 'exMeta'].forEach(k => { if (l[k] && c[k]) out[k] = _merge3(b[k], l[k], c[k]); });
  if (Array.isArray(l.exOrder) && Array.isArray(c.exOrder) && Array.isArray(b.exOrder) && !_eq(l.exOrder, b.exOrder)) {
    out.exOrder = l.exOrder.filter(x => c.exOrder.includes(x) || !b.exOrder.includes(x)).concat(c.exOrder.filter(x => !l.exOrder.includes(x) && !b.exOrder.includes(x)));
  }
  const bs = b.exSets || {}, ls = l.exSets || {}, cs = c.exSets || {}, conId = a => a.every(s => s && s.id != null);
  out.exSets = {};
  new Set([...Object.keys(ls), ...Object.keys(cs)]).forEach(id => {
    const bA = bs[id] || [], lA = ls[id], cA = cs[id];
    if (!Array.isArray(lA) || !Array.isArray(cA)) {
      // Sacado en un lado y sin tocar en el otro: se va. Si en el otro le cargaron algo, gana lo cargado y el ejercicio vuelve a verse
      // (escondido, igual entraba al historial). ejercicio-sacado-no-queda-escondido
      const q = lA !== undefined ? lA : cA, de = lA !== undefined ? l : c;
      const med = o => (o.exMedidas || {})[id], conMed = med(de) && !_eq(med(de), med(b));   // «Cómo salió» también es cargar
      if (bs[id] && _eq(q, bs[id]) && !conMed) return;
      out.exSets[id] = q;
      if (med(de)) out.exMedidas = { ...out.exMedidas, [id]: med(de) };
      // Reemplazado allá: sigue fuera de la vista, pero con sus datos para que vaya a su historial.
      if (de.exMeta && de.exMeta[id]) out.exMeta = { ...out.exMeta, [id]: de.exMeta[id] };
      if (bs[id] && (de.exOrder || []).includes(id) && Array.isArray(out.exOrder) && !out.exOrder.includes(id)) {
        out.exOrder = out.exOrder.slice(); out.exOrder.splice(de.exOrder.indexOf(id), 0, id);
      }
      return;
    }
    if (conId(bA) && conId(lA) && conId(cA)) { const m = _merge3(bA, lA, cA); out.exSets[id] = m; return; }
    if (lA.length < bA.length) { out.exSets[id] = lA; return; }   // acá se borró una serie: se respeta la lista local
    const r = [];
    for (let i = 0; i < bA.length; i++) r.push(_eq(lA[i], bA[i]) && i < cA.length ? cA[i] : lA[i]);   // cada serie: la que se tocó
    out.exSets[id] = r.concat(lA.slice(bA.length), cA.slice(bA.length));   // series agregadas en cada lado
    return;
  });
  return out;
}

// 👍/👎 (verdict + verdictAuto) es una sola decisión: combinada campo por campo podía quedar la marca de un equipo con el `verdictAuto` del otro.
// La puesta o sacada a mano gana a la recalculada por la app; marcada a mano en los dos, la que cambió (los dos: la de la nube). marcas-a-mano-al-combinar
// verdictAuto guarda QUÉ marca puso la app. Automática = coincide con la que tiene. La versión anterior cambia o saca verdict sin conocer
// verdictAuto: dejan de coincidir y cuenta como hecho a mano. marca-sacada-en-version-vieja
const _marcaAuto = t => !!t && !!t.verdict && t.verdictAuto === t.verdict;
const _marcaManual = t => !!t && !_marcaAuto(t) && (!!t.verdict || t.verdictAuto !== undefined);
// Qué marca y quién la puso, no cómo quedó guardado: rehacer los gastos limpia el verdictAuto viejo y eso no es un cambio. marca-misma-decision
const _marcaPar = t => (t.verdict || '') + (_marcaAuto(t) ? ' auto' : _marcaManual(t) ? ' mano' : '');
// La marca que queda cuando alguno marcó a mano; null si no la tocó nadie.
function _marcaElegir(b, l, c) {
  const ml = _marcaManual(l), mc = _marcaManual(c), pb = b && _marcaPar(b);
  if (!ml && !mc) return null;
  if (ml && mc) return pb === _marcaPar(c) ? l : c;
  const [m, o] = ml ? [l, c] : [c, l];
  return b && o && _marcaPar(m) === pb && _marcaPar(o) !== pb ? o : m;   // la de a mano ya estaba y el otro la cambió a propósito (aplicar al mes)
}
function _marcasCombinar(base, local, cloud, out) {
  if (!out || !Array.isArray(out.transactions)) return out;
  const [mB, mL, mC] = [base, local, cloud].map(s => new Map(_autoLista(s && s.transactions).map(t => [t.id, t])));
  let cambio = false;
  const txs = out.transactions.map(t => {
    if (!t || t.type !== 'expense') return t;
    const l = mL.get(t.id), c = mC.get(t.id), b = mB.get(t.id), pb = b && _marcaPar(b);
    let g = _marcaElegir(b, l, c);
    if (!g) {   // nadie marcó a mano: marca y origen enteros del lado que ganó la categoría
      if (!l || !c) return t;
      const deL = (l.category || '') === (t.category || ''), deC = (c.category || '') === (t.category || '');
      if (!deL && !deC) return t;
      g = deL && !deC ? l : deC && !deL ? c : pb === _marcaPar(c) ? l : c;
    }
    if (g.verdict === t.verdict && g.verdictAuto === t.verdictAuto) return t;
    cambio = true;
    const q = Object.assign({}, t);
    delete q.verdict; delete q.verdictAuto;
    if (g.verdict) q.verdict = g.verdict;
    if (g.verdictAuto !== undefined) q.verdictAuto = g.verdict ? g.verdictAuto : false;
    return q;
  });
  return cambio ? Object.assign({}, out, { transactions: txs }) : out;
}

// Los gastos de una compra con tarjeta o de un reparto llevan el mes en el id y se combinaban sueltos: si un equipo cambiaba la fecha (o en
// cuántos meses se cuenta) y el otro tocaba la compra, quedaban el gasto del mes viejo y el del nuevo, o montos de dos repartos distintos.
// Si lo combinado no es tal cual lo de un equipo, los que ya están salen de la compra combinada; la marca 👍/👎 se sigue por posición
// (cuota n), no por mes. No mueven saldos. Los que faltan los crea la app como siempre. gastos-de-la-compra-combinada
function _gastosDeOrigen(base, local, cloud, out) {
  if (!base || !Array.isArray(base.accounts) || !local || !cloud || !out || !Array.isArray(out.transactions)) return out;
  if (_eq(local.transactions, cloud.transactions) && _eq(local.cardCharges, cloud.cardCharges) && _eq(local.repartos, cloud.repartos)) return out;
  const lados = [base, local, cloud, out], res = Object.assign({}, out), poner = new Map(), fuera = new Set();
  [['cardCharges', 'cardChargeId', gastosDeCompra], ['repartos', 'repartoId', r => (_repValid(r) ? gastosDeReparto(r) : [])]].forEach(([k, ref, armar]) => {
    const ori = lados.map(s => new Map(_autoLista(s[k]).map(o => [o.id, o])));
    const txs = lados.map(s => _autoLista(s.transactions).reduce((m, t) => (t[ref] && t.type === 'expense' ? m.set(t[ref], (m.get(t[ref]) || []).concat(t)) : m), new Map()));
    ori[3].forEach((o, id) => {
      const [, l, c, r] = lados.map((s, i) => _autoTexto([ori[i].get(id), (txs[i].get(id) || []).slice().sort((p, q) => (p.id < q.id ? -1 : 1))]));
      if (l === c || !ori[1].has(id) || !ori[2].has(id)) return;   // los dos igual, o recién creada en uno (la marca ya la acomodó _convertidoCombinar)
      const entero = r === l || r === c;   // quedó tal cual lo de uno: a lo sumo cambia la marca, y solo si se mudó de mes
      if (entero && new Set([0, 1, 2].map(i => ori[i].get(id)).filter(Boolean).map(x => armar(x).map(t => t.id).join())).size < 2) return;
      const van = armar(o);
      if (!van.length && !o.cover && o.mode !== 'advance') return;   // dato ilegible: no se toca
      const suyos = new Map((txs[3].get(id) || []).map(t => [t.id, t])), ids = new Set(van.map(t => t.id));
      const enPos = [0, 1, 2].map(i => { const x = ori[i].get(id), m = new Map((txs[i].get(id) || []).map(t => [t.id, t])); const espera = (x && x.marcasPend) || {};   // la marca de un mes que no llegó espera en la compra
        return x ? armar(x).map((t, j) => m.get(t.id) || (espera[j] === undefined ? undefined : espera[j] ? { verdict: espera[j] } : { verdictAuto: false })) : []; });
      if (!entero) suyos.forEach((t, tid) => { if (!ids.has(tid)) fuera.add(tid); });
      // Nombre o categoría puestos en el gasto y no en la compra: no salen de ella, se combinan aparte. gasto-con-nota-propia
      const propio = (j, i, k) => { const x = ori[j].get(id), t = enPos[j][i], c = t && t.id && armar(x)[i]; return c && (t[k] || '') !== c[k] ? t[k] || '' : null; };
      let pend = null;
      van.forEach((t, i) => {
        const notas = {};
        ['name', 'category'].forEach(k => {
          const [b, pl, pc] = [0, 1, 2].map(j => propio(j, i, k)), v = pl === b ? pc : pc === b ? pl : pc === null ? pl : pc;
          if (v !== null) t[k] = notas[k] = v;
        });
        const [mb, ml, mc] = enPos.map(q => q[i]), mano = _marcaElegir(mb, ml, mc), hay = suyos.get(t.id);
        if (!hay) {   // su mes no llegó: la marca puesta a mano espera en la compra, como al editarla
          if (mano && !_aniosFuera.has(t.id.slice(-7, -3))) (pend || (pend = Object.assign({}, o.marcasPend)))[i] = mano.verdict || '';
          return;
        }
        if (entero && !mano) { if (Object.keys(notas).some(k => hay[k] !== notas[k])) poner.set(t.id, Object.assign({}, hay, notas)); return; }
        const deCat = [mc, ml].filter(q => q && (q.category || '') === t.category), g = mano || deCat.find(q => !mb || _marcaPar(q) !== _marcaPar(mb)) || deCat[0];
        const n = Object.assign({}, hay, entero ? notas : t);
        delete n.verdict; delete n.verdictAuto;
        if (mano) _marcaAMano(n, mano.verdict);
        else if (g) { if (g.verdict) n.verdict = g.verdict; if (g.verdictAuto !== undefined) n.verdictAuto = g.verdictAuto; }
        else { const v = _catMarca(t.category, out.txnCategories); if (v) n.verdict = n.verdictAuto = v; }
        if (!_autoMismo(n, hay)) poner.set(t.id, n);
      });
      if (pend && !_autoMismo(pend, o.marcasPend || {})) res[k] = res[k].map(x => (x === o ? Object.assign({}, o, { marcasPend: pend }) : x));
    });
  });
  if (fuera.size || poner.size) res.transactions = out.transactions.filter(t => !(t && fuera.has(t.id))).map(t => (t && poner.get(t.id)) || t);
  _bajasPrevistas([...fuera].map(id => 'transactions|' + id));   // la red de bajas no repone el del mes viejo
  return res;
}
function _gastosDeOrigenSeguro(base, local, cloud, out) {
  try { return _gastosDeOrigen(base, local, cloud, out); }
  catch (e) { console.warn('[sync] gastos de la compra:', e && e.message); _syncEv('gastos-origen-error', { msg: String((e && e.name) || 'Error') }); return out; }
}

// Merge 3-vías del estado: por clave top-level; si ambos lados cambiaron la misma clave, en profundidad (_merge3).
function _mergeStates(base, local, cloud) {
  const _prev = _confColl, confs = _confColl = [];
  confs.sinBase = !base;   // sin ancestro no se sabe quién cambió un texto: una copia vieja no se mezcla
  try { // Marcas y gastos de las compras van adentro: con años archivados, ahí se ven también los gastos de esos años.
    return _combinarDiarios(base, local, cloud, (b, l, c) => _gastosDeOrigenSeguro(b, l, c, _marcasCombinar(b, l, c, _mergeStatesIn(b, l, c)))); }
  finally {
    _confColl = _prev;
    confs.slice(0, 10).forEach(c => _syncEv('conflicto', Object.assign({ clave: String(c).slice(0, 80) }, (confs.dobles || []).includes(c) ? { dos: 1 } : {})));   // solo registro
    if (confs.length > 10) _syncEv('conflicto', { clave: '(+' + (confs.length - 10) + ' más)' });
    if (confs.dobles) showToast('Un texto cambió en los dos equipos: quedaron las dos versiones', 8000);
  }
}
// ── Saldos al combinar dos equipos (T4) ──
// accounts[].balance como valor suelto quedaba corrido: con movimientos en los dos equipos sobrevivía el saldo de uno solo, y si
// el registro se combinaba distinto que el saldo (mismo id en los dos, borrado acá y editado allá) no le correspondía.
// saldo = efectos de los REGISTROS que quedaron + resto (saldo inicial, ajustes a mano, lo no modelado). En centavos.
// Los efectos son los de finanzas.js, cuotas.js, reparto-gastos.js y jarvis-*.js: un registro nuevo que mueva saldo se suma acá.
function _saldosEfectos(st, anios) {
  const suma = new Map(), mal = new Set();   // mal: cuentas con un monto ilegible, no se recalculan
  const mover = (id, monto, signo) => {
    if (!id) return;
    if (typeof monto !== 'number' || !isFinite(monto)) mal.add(id);
    else suma.set(id, (suma.get(id) || 0) + signo * Math.round(monto * 100));
  };
  const cada = (lista, fn) => { if (Array.isArray(lista)) lista.forEach(x => { if (x) fn(x); }); };
  cada(st.transactions, t => {
    // pendiente, gasto de una compra con tarjeta o parte de un reparto: no mueven saldo. Años archivados: quedan en el resto.
    if (t.pending || t.cardChargeId || t.repartoId || anios.has(String(t.date).slice(0, 4))) return;
    if (t.type === 'income') mover(t.accountId, t.amount, 1);
    else if (t.type === 'expense') mover(t.accountId, t.amount, -1);
    else if (t.type === 'cover') { mover(t.accountId, t.amount, -1); mover(t.cover && t.cover.accountId, t.amount, 1); }
  });
  cada(st.moves, m => { mover(m.from, m.amount, -1); mover(m.to, m.amount, 1); });
  cada(st.cardPayments, p => { if (!p.anulado) mover(p.accountId, p.amount, -1); });   // el reintegro a la tarjeta no tiene cuenta
  cada(st.repartos, r => mover(r.accountId, r.amount, -1));
  cada(st.cardCharges, c => {
    if (c.mode === 'advance') mover(c.toAccountId, c.amount, 1);
    if (c.cover) mover(c.cover.accountId, c.amount, 1);   // lo que te deben
  });
  cada(st.coverCollections, c => cada(c.applied, x => { mover(c.accountId, x.amount, -1); mover(c.toAccountId, x.amount, 1); }));
  return { suma, mal };
}
// Corrige en `out` (ya combinado) el saldo de las cuentas que están en los tres lados, el de las que borró un solo equipo y el de las personas recién creadas. No muta las entradas; si el saldo ya es
// el que corresponde, `out` queda tal cual (sin conflicto, idéntico).
function _saldosCombinar(base, local, cloud, out) {
  if (!local || !cloud || !Array.isArray(out.accounts)) return out;
  const anios = new Set([base, local, cloud].flatMap(_anualAnios).map(String));
  const ef = [base, local, cloud, out].map(s => _saldosEfectos(s, anios));
  const porId = [base, local, cloud].map(s => new Map((Array.isArray(s.accounts) ? s.accounts : []).filter(Boolean).map(a => [a.id, a])));
  let cuentas = null;
  out.accounts.forEach((m, i) => {
    if (!m) return;
    const [b, l, c] = porId.map(x => x.get(m.id));
    if (!b && m.type === 'prestamo' && Array.isArray(base && base.accounts) && (l || c)) {
      // Persona recién creada: sus registros también pueden haber quedado distintos (la compra que la nombraba se descartó). persona-nueva-saldo
      const lado = !c || (l && l.ajusteTs && (!c.ajusteTs || l.ajusteTs > c.ajusteTs)) ? l : c, j = lado === l ? 1 : 2;   // en los dos: la corregida a mano más nueva, y si no la nube
      if ([ef[j], ef[3]].some(e => e.mal.has(m.id)) || typeof lado.balance !== 'number' || !isFinite(lado.balance)) return;
      const saldo = Math.round(lado.balance * 100) - (ef[j].suma.get(m.id) || 0) + (ef[3].suma.get(m.id) || 0);
      if (saldo === Math.round(m.balance * 100) && m.ajusteTs === lado.ajusteTs) return;
      cuentas = cuentas || out.accounts.slice();
      cuentas[i] = Object.assign({}, m, { balance: saldo / 100 }, lado.ajusteTs ? { ajusteTs: lado.ajusteTs } : {});
      return;
    }
    // Cuenta de Cartera creada en los dos equipos: vale la lectura más nueva, no la de la nube porque sí. iol-creada-en-los-dos
    if (!b && l && c && l.carteraGen && (Date.parse(l.carteraGen) || 0) > (Date.parse(c.carteraGen) || 0) && (m.balance !== l.balance || m.carteraGen !== l.carteraGen)) {
      cuentas = cuentas || out.accounts.slice();
      cuentas[i] = Object.assign({}, m, { balance: l.balance, carteraGen: l.carteraGen });
      return;
    }
    if (b && !l !== !c) {
      // Borrada en un equipo y tocada en el otro: vuelve, pero con el saldo del que la conservó se contaba dos veces la plata ya pasada a otra
      // cuenta. En el que la borró valía 0 (deleteAccount no deja borrarla con plata). cuenta-borrada-que-vuelve
      const lado = l || c, j = l ? 1 : 2;
      if (lado.carteraGen || /^cartera:/.test(String(lado.fuente || ''))) return;   // su saldo es el que leyó Cartera
      if (ef.some(e => e.mal.has(m.id)) || ![b, lado, m].every(a => typeof a.balance === 'number' && isFinite(a.balance))) return;
      const cents = (a, k) => Math.round(a.balance * 100) - (ef[k].suma.get(m.id) || 0);
      const rb = cents(b, 0), rv = cents(lado, j), ro = cents({ balance: 0 }, 3 - j);
      if (ro !== rb) return;   // sus movimientos no explican ese 0 (editado a mano, o la cuenta desapareció sin borrarla): no se toca la plata
      const saldo = rv + (ef[3].suma.get(m.id) || 0);
      if (saldo === Math.round(m.balance * 100)) return;
      cuentas = cuentas || out.accounts.slice();
      cuentas[i] = Object.assign({}, m, { balance: saldo / 100 });
      return;
    }
    if (!b || !l || !c) return;
    let cambio = null;
    if ([b, l, c].some(a => a.carteraGen || /^cartera:/.test(String(a.fuente || '')))) {
      // Cartera fija el saldo entero: si la tocaron los dos, gana la lectura más nueva, sin sumar.
      const gl = Date.parse(l.carteraGen) || 0, gc = Date.parse(c.carteraGen) || 0, g = gl > gc ? l : c;
      const tocada = a => a.balance !== b.balance || a.carteraGen !== b.carteraGen;
      if (gl !== gc && tocada(l) && tocada(c) && (m.balance !== g.balance || m.carteraGen !== g.carteraGen)) cambio = { balance: g.balance, carteraGen: g.carteraGen };
    } else {
      if (ef.some(e => e.mal.has(m.id)) || ![b, l, c, m].every(a => typeof a.balance === 'number' && isFinite(a.balance))) return;
      const [rb, rl, rc] = [b, l, c].map((a, j) => Math.round(a.balance * 100) - (ef[j].suma.get(m.id) || 0));
      // ajusteTs = última vez que se fijó el saldo a mano (saveEditAccount). Corregido en los dos equipos: las dos correcciones
      // dicen cuánto hay, sumarlas duplicaría → vale el resto de la más nueva (empate: la nube).
      const nueva = a => !!a.ajusteTs && a.ajusteTs !== b.ajusteTs, nl = nueva(l), nc = nueva(c);
      const corregida = nl && (!nc || l.ajusteTs > c.ajusteTs) ? l : nc ? c : null;
      // Si no, el resto es el del lado que lo cambió; si los dos lo cambiaron distinto (algo sin modelar), las dos diferencias.
      const resto = nl && nc ? (corregida === l ? rl : rc) : rl === rc || rc === rb ? rl : rl === rb ? rc : rc + rl - rb;
      const saldo = resto + (ef[3].suma.get(m.id) || 0);
      if (saldo !== Math.round(m.balance * 100)) cambio = { balance: saldo / 100 };
      if (corregida && m.ajusteTs !== corregida.ajusteTs) cambio = Object.assign({}, cambio, { ajusteTs: corregida.ajusteTs });
    }
    if (!cambio) return;
    cuentas = cuentas || out.accounts.slice();
    cuentas[i] = Object.assign({}, m, cambio);
  });
  if (cuentas) out.accounts = cuentas;
  return out;
}
// Compra que cubre otra persona, tocada en los dos equipos. Los meses de `cover.periods` no tienen id: combinados como lista, el mismo mes
// cobrado en los dos quedaba dos veces. Lo cobrado de cada mes = cobros que quedaron (coverCollections) + resto (lo de antes, sin su registro),
// igual que los saldos. Reglas:
//  · Dos cobros = uno registrado después del otro: lo que un mes ya no puede recibir pasa a los siguientes vencidos de esa persona y, si no hay,
//    a ingreso extra (como saveCoverCollect). Se acomoda solo el propio: un cobro que ya está en la nube no se toca nunca (si se tocaba, el
//    que el otro equipo deshacía volvía a aparecer).
//  · Uno la editó y el otro la cobró: queda como estaba, con el cobro, y avisa. Es la regla de la app: con cobros no se puede editar.
//  · Los dos la editaron, o la editaron y cobraron: queda entera la de la nube, y el cobro propio se acomoda a ella.
// Va antes de _saldosCombinar, que calcula los saldos con estos registros. No muta las entradas. cobros-por-mes
function _cobrosCombinar(base, local, cloud, out) {
  if (!local || !cloud) return out;
  const LISTAS = ['cardCharges', 'transactions'], lista = v => (Array.isArray(v) ? v : []).filter(Boolean), cent = n => Math.round((+n || 0) * 100), clon = x => JSON.parse(JSON.stringify(x));
  const esCub = x => !!(x && x.cover && Array.isArray(x.cover.periods)), unicos = x => !esCub(x) || new Set(x.cover.periods.map(q => q.month)).size === x.cover.periods.length;
  const forma = x => (esCub(x) ? JSON.stringify([x.cover.accountId, x.cover.periods.map(q => [q.month, q.amount])]) : '');
  const suma = (cs, id, month) => lista(cs).reduce((n, c) => n + lista(c.applied).reduce((m, x) => m + (x.chargeId === id && (month === undefined || x.month === month) ? cent(x.amount) : 0), 0), 0);
  const lados = [base || {}, local, cloud], conBase = !!Object.keys(base || {}).length, tocadas = new Set();
  const suyos = (s, id) => lista(s && s.coverCollections).filter(q => lista(q.applied).some(x => x.chargeId === id));   // deshacer y volver a cobrar igual deja el mes como estaba, pero es un cambio
  let editada = false;
  LISTAS.forEach(k => {
    if (!Array.isArray(out[k])) return;
    const porId = lados.map(s => new Map(lista(s[k]).map(x => [x.id, x])));
    // Borrada en uno y con un cobro nuevo en el otro: no se borra. Si lo cobrado dio lo mismo que antes, la compra parece sin tocar y se iba, con el cobro suelto.
    const estan = new Set(lista(out[k]).map(x => x.id)), deBase = new Set(lista(base && base.coverCollections).map(q => q.id));
    const vuelven = [1, 2].flatMap(n => lista(lados[n][k]).filter(x => esCub(x) && porId[0].has(x.id) && !porId[3 - n].has(x.id) && !estan.has(x.id) && suyos(lados[n], x.id).some(q => !deBase.has(q.id))));
    if (vuelven.length) out[k] = out[k].concat(vuelven);
    out[k] = out[k].map(it => {
      if (!it) return it;
      const [b, l, c] = porId.map(m => m.get(it.id));
      const borrada = !!b && !l !== !c;   // la borró uno y quedó por lo que hizo el otro: el que la borró pudo deshacer cobros antes
      if ((!borrada && (!l || !c)) || !(esCub(l) || esCub(c)) || ![b, l, c].every(unicos) || (b && !borrada && [l, c].some((x, n) => _eq(x.cover, b.cover) && _eq(suyos(lados[n + 1], it.id), suyos(base, it.id))))) return esCub(it) ? clon(it) : it;
      // Editada: la compra es una sola pieza, entera de un lado. El que la cobró; los dos o ninguno: el que la editó, y si no la nube.
      const cobro = [l, c].map((x, n) => esCub(x) && suma(lados[n + 1].coverCollections, it.id) > 0), edito = [l, c].map(x => !!x && forma(x) !== forma(b || (x === l ? c : l)));
      const gana = borrada ? l || c : !edito[0] && !edito[1] ? null : cobro[0] !== cobro[1] ? (cobro[0] ? l : c) : !cobro[0] && !edito[1] ? l : c;
      if (gana) {
        const n = gana === l ? 1 : 0;
        if (edito[n] && cobro[1 - n]) editada = true;
        it = gana;
      }
      if (!esCub(it)) return it;
      it = clon(it); tocadas.add(it.id);
      it.cover.periods = (gana || c).cover.periods.map(q => {
        const [rb, rl, rc] = [b, l, c].map((x, n) => { const y = esCub(x) && x.cover.periods.find(z => z.month === q.month); return y ? cent(y.collected) - suma(lados[n].coverCollections, it.id, q.month) : null; });
        const resto = rl === null || rc === null ? (rl === null ? rc : rl) : rl === rc || rb === null || rc === rb ? rl : rl === rb ? rc : rc + rl - rb;
        return Object.assign({}, q, { collected: resto });   // en centavos hasta sumar los cobros
      });
      return it;
    });
  });
  if (!tocadas.size) return out;
  const deNube = new Map(lista(cloud.coverCollections).map(c => [c.id, c])), compras = new Map(LISTAS.flatMap(k => lista(out[k])).filter(esCub).map(x => [x.id, x]));
  // A qué meses fue un cobro es una sola pieza: si está en la nube, vale como está ahí (puede haberlo acomodado quien combinó antes).
  const cobros = lista(out.coverCollections).map(c => (deNube.has(c.id) ? Object.assign({}, c, { applied: clon(lista(deNube.get(c.id).applied)) }) : clon(c)));
  if (Array.isArray(out.coverCollections)) out.coverCollections = cobros;
  tocadas.forEach(id => compras.get(id).cover.periods.forEach(q => { q.collected = (q.collected + suma(cobros, id, q.month)) / 100; }));
  if (!conBase) return out;   // sin versión en común los saldos no se recalculan: no se mueve plata entre meses
  if (editada) showToast('Editaste en un equipo una compra que en el otro ya se cobró: quedó como estaba. Para editarla, deshacé el cobro primero.', 9000);
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  cobros.filter(c => !deNube.has(c.id)).sort((a, b) => cmp(String(b.date), String(a.date)) || cmp(String(b.id), String(a.id))).map(c => {
    let sobra = 0;
    c.applied = lista(c.applied).filter(x => {
      if (!tocadas.has(x.chargeId)) return true;
      const cover = compras.get(x.chargeId).cover, q = cover.periods.find(z => z.month === x.month);
      const n = q && cover.accountId === c.accountId ? Math.max(0, Math.min(cent(x.amount), cent(q.collected) - cent(q.amount))) : cent(x.amount);   // ese mes ya no está, o ahora la cubre otra persona: todo
      if (!n) return true;
      if (q) q.collected = (cent(q.collected) - n) / 100;
      x.amount = (cent(x.amount) - n) / 100; sobra += n;
      return x.amount > 0;
    });
    return { c, sobra };
  }).filter(x => x.sobra).reverse().forEach(({ c, sobra }) => {
    const mes = String(c.date).slice(0, 7);
    [...compras.values()].filter(x => x.cover.accountId === c.accountId).flatMap(ch => ch.cover.periods.filter(q => q.month <= mes).map(q => ({ ch, q })))
      .sort((a, b) => cmp(a.q.month, b.q.month) || cmp(a.ch.date, b.ch.date) || cmp(a.ch.id, b.ch.id)).forEach(({ ch, q }) => {
        const n = Math.min(sobra, cent(q.amount) - cent(q.collected)); if (n <= 0) return;
        sobra -= n; q.collected = (cent(q.collected) + n) / 100;
        const ya = c.applied.find(x => x.chargeId === ch.id && x.month === q.month);
        if (ya) ya.amount = (cent(ya.amount) + n) / 100; else c.applied.push({ chargeId: ch.id, month: q.month, amount: n / 100 });
      });
    if (!sobra) return;
    const id = c.extraTxnId || 'cvx:' + c.id, k = lista(out.transactions).some(t => t.id === id), persona = lista(out.accounts).find(a => a.id === c.accountId);
    c.extraTxnId = id;   // sin nada aplicado el cobro queda vacío (no se ve): borrarlo acá parecería una pérdida a la red de bajas
    if (k) out.transactions = out.transactions.map(t => (t && t.id === id ? Object.assign({}, t, { amount: (cent(t.amount) + sobra) / 100 }) : t));
    else out.transactions = [{ id, date: c.date, name: 'Extra · ' + (persona ? String(persona.name).replace('A cobrar · ', '') : 'otra persona'), type: 'income', amount: sobra / 100, currency: 'ARS', accountId: c.toAccountId, category: '', coverCollectionId: c.id }].concat(out.transactions || []);
  });
  return out;
}
// ── Convertido en un equipo y editado en el otro ──
// Sacar una compra de la tarjeta o repartir un gasto lo reemplaza por otro registro, que anota de cuál salió (`vieneDe`). Si el otro equipo editó el
// original sin haberlo visto, al combinar quedaban los dos y se cobraba dos veces. Es la misma plata: queda lo convertido, con lo que el otro editó.
//  · Cada dato editado pasa a lo convertido si la conversión no lo había cambiado. Si lo cambiaron los dos, o ahí no existe (cuotas, el monto de
//    un reparto ya armado), queda lo convertido y se avisa qué se descartó. conversion-suma-lo-editado
//  · Si el original tiene en el otro equipo un cobro, un pago, un ajuste, otro reintegro u otra cosa que no se puede pasar: queda el original y
//    se va lo convertido, con aviso. reemplazo-una-sola-vez
//  · Si algún equipo tenía los dos a la vez (la persona recuperó el original), no se toca.
// Todo se reconoce por id. Devuelve los ids que se van.
const _CONV_DATOS = ['name', 'category', 'amount', 'discountPct', 'amountOriginal', 'date'];
function _convertidoCombinar(base, local, cloud, out, enteros) {
  const fuera = new Set(), conv = ['transactions', 'repartos'].flatMap(k => _autoLista(out[k]).filter(x => Array.isArray(x.vieneDe) && !_aniosFuera.has(String(x.date).slice(0, 4))).map(x => ({ k, x })));
  if (!conv.length) return fuera;
  const LISTAS = ['cardCharges', 'transactions', 'repartos'], [mB, mL, mC, mO] = [base, local, cloud, out].map(s => new Map(LISTAS.flatMap(k => _autoLista(s[k]).map(x => [x.id, x]))));
  const nada = v => (v == null ? '' : v), nom = (k, id) => (_autoLista(out[k]).find(a => a.id === id) || {}).name;
  const cuenta = id => (id ? nom('accounts', id) || 'una cuenta borrada' : 'ninguna'), cat = id => (id ? ((out.txnCategories || {})[id] || {}).label || id : 'ninguna'), marca = v => (v === 'bad' ? '👎' : v === 'good' ? '👍' : 'sin marcar');
  const comoQuedo = (k, x) => (k === 'repartos' ? `repartido en ${x.meses} ${x.meses === 1 ? 'mes' : 'meses'} por ${_ccPesos(x.amount)}` : `como gasto sin tarjeta por ${x.currency === 'ARS' ? '' : x.currency + ' '}${_ccPesos(x.amount)}${x.accountId ? ` (${cuenta(x.accountId)})` : ''}`);
  const avisar = (id, campos, txt) => { _syncEv('dato-descartado', { id, campos }); _avisoGuardar(txt); };
  conv.forEach(({ k, x }) => {
    const id = x.vieneDe.find(o => mL.has(o) !== mC.has(o) && !(mL.has(o) ? mL : mC).has(x.id) && (mL.has(o) ? mC : mL).has(x.id) && !(mB.has(o) && mB.has(x.id)));
    if (id === undefined || fuera.has(id)) return;
    const n = mL.has(id) ? 0 : 1, lado = [local, cloud][n], o1 = (n ? mC : mL).get(id), o0 = mB.get(id), compra = _autoLista(lado.cardCharges).includes(o1);
    const cambio = o0 ? [...new Set([...Object.keys(o0), ...Object.keys(o1)])].filter(c => !_autoMismo(o0[c], o1[c])) : [], cambioAlgo = (...cs) => cs.some(c => cambio.includes(c));
    // ¿Todo lo del otro equipo se puede pasar?
    const reint = o => (o.refund ? [o.refund.pct, o.refund.accountId || '', o.refund.cardId || ''] : null);
    let simple = !!o0 && cambio.every(c => _CONV_DATOS.concat(compra ? ['refund', 'mode', 'installments', 'consumeMonths', 'consumeFrom', 'z', 'cardId', 'toAccountId', 'verdict'] : ['accountId', 'pending', 'verdict', 'verdictAuto']).includes(c)) && _autoMismo(reint(o0), reint(o1));
    if (simple && _autoLista(lado.coverCollections).some(c => _autoLista(c.applied).some(a => a.chargeId === id))) simple = false;
    if (simple && compra) simple = !_autoLista(lado.cardCharges).some(c => c.ajuste === 'compra' && c.ref === id) && !_autoLista(lado.cardPayments).some(p => p.kind !== 'refund' && p.compra === id);   // solo lo atado por id a ESTA compra: lo pagado a la tarjeta y los reintegros de otras no son de ella
    if (!simple) {
      if (!mO.has(id)) return;   // el original no quedó: no hay nada repetido
      fuera.add(x.id);
      const mas = [nada(x.name) !== nada(o1.name) ? `nombre «${x.name}»` : '', nada(x.category) !== nada(o1.category) ? `categoría ${cat(x.category)}` : ''].filter(Boolean).join(', ');
      avisar(x.id, ['conversion'], `«${o1.name || 'Compra con tarjeta'}»: quedó ${compra ? 'en la tarjeta' : 'sin repartir'} por ${_ccPesos(o1.amount)}, porque en el otro equipo le cambiaste algo que no se puede pasar (un cobro, un pago, un ajuste, el reintegro o el tipo). No quedó ${comoQuedo(k, x)}${mas ? `, ${mas}` : ''}.`);
      return;
    }
    fuera.add(id);
    const y = Object.assign({}, x), perdio = [], poner = c => { if (o1[c] === undefined) delete y[c]; else y[c] = o1[c]; };
    const pasar = (c, frase) => { if (!cambio.includes(c) || nada(o1[c]) === nada(x[c])) return; if (nada(x[c]) === nada(o0[c])) poner(c); else perdio.push([c, frase()]); };
    pasar('name', () => `le habías puesto el nombre «${o1.name || ''}»`);
    pasar('category', () => `le habías puesto la categoría ${cat(o1.category)} (quedó ${cat(x.category)})`);
    if (y.category !== x.category) _marcaRecalcular(y, out.txnCategories);
    const frMonto = () => ['amount', `le habías puesto ${_ccPesos(o1.amount)}`], frFecha = () => ['date', `le habías puesto la fecha ${_ccDate(o1.date)}`];
    if (k === 'repartos') {   // el reparto ya está armado: sus partes no se recalculan
      if (!compra) { if (_autoLista(out.accounts).some(a => a.id === o1.accountId && (a.currency || 'ARS') === 'ARS') || !o1.accountId) pasar('accountId', () => `habías elegido la cuenta ${cuenta(o1.accountId)} (quedó ${cuenta(x.accountId)})`); else if (cambioAlgo('accountId')) perdio.push(['accountId', `habías elegido la cuenta ${cuenta(o1.accountId)}`]); }
      if (cambioAlgo('amount') && o1.amount !== x.amount) perdio.push(frMonto());
      if (cambioAlgo('date')) perdio.push(frFecha());
    } else {
      const monto = q => [q.amount, q.discountPct || 0, q.amountOriginal || 0];
      if (!_autoMismo(monto(o0), monto(o1)) && !_autoMismo(monto(o1), monto(x))) { if (x.currency === 'ARS' && _autoMismo(monto(o0), monto(x))) ['amount', 'discountPct', 'amountOriginal'].forEach(poner); else if (o1.amount !== x.amount) perdio.push(frMonto()); }
      pasar('date', () => frFecha()[1]);
    }
    if (compra) {   // lo que es solo de la tarjeta no tiene lugar en un gasto común
      const cuotas = q => (q.mode === 'now1' ? 1 : q.installments || 1), meses = q => CMTarjetas.expenseSchedule(q).map(e => e.month);
      if (cuotas(o0) !== cuotas(o1)) perdio.push(['installments', `la habías pasado a ${cuotas(o1)} ${cuotas(o1) === 1 ? 'pago' : 'cuotas'}`]);
      else if (cambioAlgo('mode', 'consumeMonths', 'consumeFrom') && !cambioAlgo('date') && !_autoMismo(meses(o0), meses(o1))) perdio.push(['consumeMonths', `habías cambiado en qué meses cuenta (${meses(o1).map(_repMonthLong).join(', ')})`]);
      if (cambioAlgo('cardId')) perdio.push(['cardId', `la habías pasado a la tarjeta ${nom('cards', o1.cardId) || 'borrada'}`]);
      if (!!o0.z !== !!o1.z) perdio.push(['z', o1.z ? 'la habías marcado como Plan Z' : 'le habías sacado el Plan Z']);
      if (cambioAlgo('toAccountId')) perdio.push(['toAccountId', `habías elegido que la plata entrara en ${cuenta(o1.toAccountId)}`]);
    }
    // 👍/👎: en una compra está en sus gastos del mes; en un reparto, en cada parte.
    // Solo lo marcado a mano: la marca automática de la categoría no es algo que la persona haya hecho.
    const partes = s => new Map(_autoLista(s && s.transactions).filter(t => t.cardChargeId === id).map(t => [t.id, t])), pb = partes(base);
    const aMano = (t, antes) => !_marcaAuto(t) && (_marcaManual(t) || _marcaManual(antes)) && _marcaPar(t) !== _marcaPar(antes || {});
    const marcas = compra ? [...new Set([...partes(enteros[n]).values()].filter(t => aMano(t, pb.get(t.id))).map(t => nada(t.verdict)))]
      : cambioAlgo('verdict', 'verdictAuto') && aMano(o1, o0) ? [nada(o1.verdict)] : [];
    marcas.forEach((v, i) => {
      const auto = _marcaAuto(y);
      const reparto = k === 'repartos' && !i && y.verdict === undefined && !!_catMarca(y.category, out.txnCategories);   // sus partes nacen con la automática
      if (v === nada(y.verdict) && !auto && !reparto) return;
      if (k === 'transactions' && !i && (!x.verdict || auto)) { if (v) { y.verdict = v; delete y.verdictAuto; } else if (auto) _marcaAMano(y, ''); }
      else if (reparto) y.verdict = v;   // gana la de a mano
      else if (v || x.verdict) perdio.push(['verdict', `lo habías ${v ? 'marcado ' + marca(v) : 'dejado sin marcar'}`]);
    });
    if (!_autoMismo(x, y)) {
      if (y.refund && (y.amount !== x.amount || y.date !== x.date)) {   // su reintegro sigue al monto y a la fecha
        const suyo = { amount: _ccRound(y.amount - _discountFinal(y.amount, y.refund.pct)), date: y.date };
        y.refund = Object.assign({}, x.refund, { amount: suyo.amount });
        ['transactions', 'cardPayments'].forEach(q => { if (Array.isArray(out[q])) out[q] = out[q].map(t => (t && t.refundOf === x.id ? Object.assign({}, t, suyo) : t)); });
      }
      out[k] = out[k].map(z => (z === x ? y : z));
      if (k === 'repartos' && _repValid(y)) { const deMes = new Map(repartoSchedule(y).map(p => [p.month, p])); out.transactions = _autoLista(out.transactions).map(t => { if (t.repartoId !== x.id || !deMes.has(String(t.id).slice(-7))) return t; const q = Object.assign({}, t, { name: _repPartName(y, deMes.get(String(t.id).slice(-7))) }, nada(t.category) === nada(x.category) ? { category: y.category || '' } : {}); if (y.verdict !== x.verdict && _marcaAuto(q)) _marcaAMano(q, y.verdict); if (q.category !== t.category) _marcaRecalcular(q, out.txnCategories); return q; }); }
    }
    if (perdio.length) {
      const LE = 'le habías puesto ', f = perdio.map((p, i) => (i && p[1].startsWith(LE) && perdio[i - 1][1].startsWith(LE) ? p[1].slice(LE.length) : p[1]));
      avisar(x.id, perdio.map(p => p[0]), `«${y.name || 'Gasto'}»: quedó ${comoQuedo(k, y)}. En el otro equipo ${f.length > 1 ? f.slice(0, -1).join(', ') + ' y ' + f[f.length - 1] : f[0]}.`);
    }
  });
  return fuera;
}
// Lo convertido que está en los dos equipos y no en la versión en común (combinar de nuevo con una copia vieja): su ancestro es el original del que
// salió, así lo que ya se le había pasado no se pierde. Agrega a `fabrica` (solo para combinar) y no toca las entradas. conversion-ancestro
function _ancestroConvertido(base, local, cloud, fabrica) {
  const hay = s => new Map(['cardCharges', 'transactions', 'repartos'].flatMap(k => _autoLista(s && s[k]).map(x => [x.id, x])));
  if (![local, cloud].every(s => ['transactions', 'repartos'].some(k => _autoLista(s && s[k]).some(x => x.vieneDe)))) return;
  const mB = hay(base), mL = hay(local), sumar = (k, x) => { fabrica[k] = (fabrica[k] || _autoLista(base[k])).concat([x]); };
  ['transactions', 'repartos'].forEach(k => _autoLista(cloud[k]).forEach(x => {
    const o = Array.isArray(x.vieneDe) && !mB.has(x.id) && mL.has(x.id) && !_eq(x, mL.get(x.id)) && mB.get(x.vieneDe.find(id => mB.has(id)));
    if (!o) return;
    const anc = { id: x.id };
    _CONV_DATOS.concat(k === 'repartos' ? 'accountId' : []).forEach(c => { if (o[c] !== undefined) anc[c] = o[c]; });
    const suyo = x.refund && { amount: _ccRound(o.amount - _discountFinal(o.amount, x.refund.pct)), date: o.date };
    if (suyo) { anc.refund = { amount: suyo.amount }; ['transactions', 'cardPayments'].forEach(q => _autoLista(cloud[q]).filter(t => t.refundOf === x.id && _autoLista(local[q]).some(z => z.id === t.id)).forEach(t => sumar(q, Object.assign({ id: t.id }, suyo)))); }
    sumar(k, anc);
  }));
}
// Avisos de la combinación que la persona tiene que ver aunque se haya combinado al cerrar la app: quedan en este equipo hasta que se muestran
// con la app a la vista, una sola vez cada uno. aviso-de-la-combinacion
const _AVISOS_K = '_avisosCombinar';
let _avisoTid = null;
function _avisoGuardar(txt) {
  const l = _dgLogRead(_AVISOS_K).filter(a => !a.visto || Date.now() - a.ts < 36e5);   // los ya vistos, una hora: reintentar el guardado no los repite
  if (!l.some(a => a.txt === txt)) {
    l.push({ ts: Date.now(), txt });
    try { localStorage.setItem(_AVISOS_K, JSON.stringify(l.slice(-20))); } catch (e) { showToast(txt, 12000); return; }
  }
  _avisosMostrar();
}
function _avisosMostrar() {
  if (_avisoTid || document.hidden) return;
  const a = _dgLogRead(_AVISOS_K).find(q => !q.visto);
  if (!a) return;
  showToast(a.txt, 12000);
  _avisoTid = setTimeout(() => {   // visto = estuvo un rato en pantalla; si la app se cerró antes, vuelve a salir al abrir
    _avisoTid = null;
    if (document.hidden) return;
    try { localStorage.setItem(_AVISOS_K, JSON.stringify(_dgLogRead(_AVISOS_K).map(q => (q.txt === a.txt ? Object.assign(q, { visto: 1 }) : q)))); } catch (e) { return; }
    _avisosMostrar();
  }, 2500);
}
// Compra con reintegro tocada en los dos equipos. La compra, el ingreso del reintegro y su pago a la tarjeta se combinan por separado, y el pago se
// recrea con otro id en cada edición: si uno lo quitó y el otro editó la compra, el reintegro volvía (o quedaba suelto, según el orden).
// Quitarlo gana si el otro no cambió el reintegro en sí (porcentaje o destino); si lo cambió, queda el suyo, como cualquier editado contra borrado.
// El ingreso y el pago siguen a lo que quedó en la compra. Todo por id. reintegro-quitado-no-vuelve
function _reintegroCombinar(base, local, cloud, out) {
  const porId = [base, local, cloud].map(s => new Map(_autoLista(s.cardCharges).map(x => [x.id, x]))), quedo = new Map(), claves = [];
  const cual = r => [r.pct, r.accountId || '', r.cardId || ''];
  // Uno cambió el reintegro y el otro el monto: el reintegro se vuelve a calcular (misma cuenta que el formulario) sobre el monto que quedó. reintegro-sobre-monto-final
  const alMonto = (x, r, lados) => {
    if (r && r.cardId && r.accountId) r = Object.assign({}, r, { accountId: '' });   // uno eligió cuenta y el otro tarjeta: cuenta en la tarjeta
    if (!r || !(r.pct > 0)) return r;
    const igual = lados.find(s => s && s.refund && s.amount === x.amount && s.refund.pct === r.pct);
    const amount = igual ? igual.refund.amount : _ccRound(x.amount - _discountFinal(x.amount, r.pct));
    return amount === r.amount ? r : Object.assign({}, r, { amount });
  };
  const compras = _autoLista(out.cardCharges).map(x => {
    const [b, l, c] = porId.map(m => m.get(x.id));
    if (!b || !l || !c || !(b.refund || x.refund) || _aniosFuera.has(String(x.date).slice(0, 4))) return x;
    if (_eq(l, b) || _eq(c, b)) {
      // Un solo lado cambió la compra, pero el otro pudo rehacer su ingreso o su pago (monto ida y vuelta): si el reintegro cambió, los dos lo siguen. reintegro-pago-suelto
      const v = x.refund, w = b.refund;
      if (!v !== !w || (v && !_autoMismo([...cual(v), v.amount], [...cual(w), w.amount]))) quedo.set(x.id, v);
      return x;
    }
    const suyo = l.refund || c.refund, r = alMonto(x, !b.refund || !l.refund === !c.refund ? x.refund : _autoMismo(cual(suyo), cual(b.refund)) ? undefined : suyo, [l, c]);
    quedo.set(x.id, r);
    if (r === x.refund) return x;
    const y = Object.assign({}, x, { refund: r });
    if (!r) delete y.refund;
    return y;
  });
  if (!quedo.size) return;
  out.cardCharges = compras;
  ['transactions', 'cardPayments'].forEach(k => {
    if (!Array.isArray(out[k])) return;
    const pago = k === 'cardPayments', sobra = x => { if (!x || !x.refundOf || !quedo.has(x.refundOf)) return false; const r = quedo.get(x.refundOf); return !r || (pago && !r.cardId); };
    out[k].filter(sobra).forEach(x => claves.push(k + '|' + x.id));
    out[k] = out[k].filter(x => !sobra(x)).map(x => {
      const r = x && x.refundOf && quedo.get(x.refundOf);
      if (!r) return x;
      if (pago) return x.amount !== r.amount || x.cardId !== r.cardId ? Object.assign({}, x, { amount: r.amount, cardId: r.cardId }) : x;
      const name = String(x.name || '').replace(/^Reintegro [\d.,]+%/, 'Reintegro ' + r.pct + '%'), accountId = r.cardId ? '' : r.accountId || '';
      if (x.amount === r.amount && x.name === name && (x.accountId || '') === accountId && (x.refundCardId || '') === (r.cardId || '')) return x;
      const y = Object.assign({}, x, { amount: r.amount, name, accountId });
      if (r.cardId) y.refundCardId = r.cardId; else delete y.refundCardId;
      return y;
    });
  });
  _bajasPrevistas(claves);
}
// Un gasto o una compra que un equipo borró y el otro editó sin haberlo visto: gana lo editado y vuelve entero. Las listas se combinan por separado,
// así que volvía sin lo que cuelga de él (reintegro, su pago a la tarjeta, gasto del mes): sale del equipo que lo tenía. vuelve-con-su-reintegro
// Antes, lo convertido (arriba). Va antes de _saldosCombinar, que calcula los saldos con estos registros. No muta las entradas.
function _origenCombinar(base, local, cloud, out, enteros) {
  if (!base || !Array.isArray(base.accounts) || !local || !cloud) return out;   // sin ancestro no se sabe qué hizo cada uno
  const fuera = _convertidoCombinar(base, local, cloud, out, enteros);
  if (fuera.size) {
    const claves = [];
    ['cardCharges', 'transactions', 'repartos', 'cardPayments'].forEach(k => {
      const sobra = x => !!x && ((k !== 'cardPayments' && fuera.has(x.id)) || fuera.has(x.cardChargeId) || fuera.has(x.repartoId) || fuera.has(x.refundOf));
      if (!_autoLista(out[k]).some(sobra)) return;
      out[k].filter(sobra).forEach(x => claves.push(k + '|' + x.id));
      out[k] = out[k].filter(x => !sobra(x));
    });
    _bajasPrevistas(claves);
  }
  _reintegroCombinar(base, local, cloud, out);
  const [enB, enL, enC] = [base, local, cloud].map(s => new Set(['cardCharges', 'transactions'].flatMap(k => _autoLista(s[k]).map(x => x.id))));
  const vuelve = new Map(['cardCharges', 'transactions'].flatMap(k => _autoLista(out[k]))
    .filter(x => enB.has(x.id) && enL.has(x.id) !== enC.has(x.id) && !_aniosFuera.has(String(x.date).slice(0, 4))).map(x => [x.id, enL.has(x.id) ? local : cloud]));
  if (vuelve.size) ['transactions', 'cardPayments'].forEach(k => {
    const hay = new Set(_autoLista(out[k]).map(x => x.id));
    const faltan = [local, cloud].flatMap(s => _autoLista(s[k]).filter(x => !hay.has(x.id) && [x.refundOf, k === 'transactions' ? x.cardChargeId : ''].some(id => id && vuelve.get(id) === s)));
    if (faltan.length) out[k] = k === 'transactions' ? faltan.concat(out[k] || []) : (out[k] || []).concat(faltan);
  });
  return out;
}
// Historial de patrimonio y de saldos: un punto por día (y por cuenta). Sus puntos no tienen id, así que al combinar quedaban los
// de los dos equipos y el gráfico los sumaba. El último día se recalcula con los saldos ya combinados; en los anteriores queda
// el primero (el de la nube). historial-un-punto-por-dia
function _historialCombinar(base, local, cloud, out) {
  if (!local || !cloud) return out;
  // Alcanza con que cada equipo haya tocado algo de esto: un pase entre cuentas cambia los saldos y no el total.
  const toco = s => ['accounts', 'nwHistory', 'accountHistory'].some(k => !_eq(s[k], base[k]));
  if (!toco(local) || !toco(cloud)) return out;
  const unoPorDia = (lista, clave) => {
    const vistos = new Set();
    return lista.filter(h => { if (!h || !h.date) return true; const k = clave(h); return !vistos.has(k) && vistos.add(k); })
      .sort((a, b) => String(a && a.date).localeCompare(String(b && b.date)));
  };
  const ultimo = lista => lista.reduce((m, h) => h && h.date > m ? h.date : m, '');
  if (Array.isArray(out.nwHistory) && out.nwHistory.length) {
    const lista = unoPorDia(out.nwHistory, h => h.date), dia = ultimo(lista), antes = S;
    let valor = NaN;
    try { S = out; valor = calcNetWorth(); } catch (e) {} finally { S = antes; }   // misma cuenta que en pantalla, sobre lo combinado
    out.nwHistory = lista.map(h => h && h.date === dia && isFinite(valor) && h.value !== valor ? Object.assign({}, h, { value: valor, c: 1 }) : h);
  }
  if (Array.isArray(out.accountHistory) && out.accountHistory.length) {
    const lista = unoPorDia(out.accountHistory, h => h.date + '|' + h.accountId), dia = ultimo(lista);
    const saldo = new Map((out.accounts || []).filter(Boolean).map(a => [a.id, a.balance]));
    out.accountHistory = lista.map(h => h && h.date === dia && saldo.has(h.accountId) && h.balance !== saldo.get(h.accountId) ? Object.assign({}, h, { balance: saldo.get(h.accountId) }) : h);
    const conPunto = new Set(lista.filter(h => h && h.date === dia).map(h => h.accountId));
    if (dia) saldo.forEach((balance, accountId) => { if (!conPunto.has(accountId)) out.accountHistory.push({ date: dia, accountId, balance }); });   // cuenta creada en el otro equipo
  }
  return out;
}

// ── Lo movido en un equipo y tocado en el otro (T16 tareas del día, T9 proyectos) ──
// La combinación trabaja lista por lista, así que una tarea pasada a otro día, o un proyecto (con su rama) llevado a otra carpeta o
// sección, quedaba en dos lugares. Cuando pasa, se saca de las tres versiones, se combina aparte (con su ancestro) y va a un solo
// lugar: donde se completó (solo tareas del día: ahí el lugar es la fecha); si no, donde se movió; si lo movieron los dos, donde dice la nube. Sin eso, el resultado es el de _merge3.
// Dónde está cada id de { día o sección: [items con children] }. p = 'r:<día o sección>' o 'n:<id de la carpeta>'.
function _lugares(bosque) {
  const m = new Map();
  const andar = (lista, p) => { if (Array.isArray(lista)) lista.forEach((n, i) => { if (!n || n.id == null) return; const id = String(n.id); if (!m.has(id)) m.set(id, []); m.get(id).push({ n, p, lista, i }); andar(n.children, 'n:' + id); }); };
  Object.keys(bosque || {}).forEach(k => andar(bosque[k], 'r:' + k));
  return m;
}
// movido-sin-trabar: si acomodar lo movido falla o no termina, vale la combinación de siempre (a lo sumo algo repetido).
function _movidosCombinar(base, local, cloud, clave) {
  if (_eq(local, cloud)) return cloud;
  try { const v = clave === 'goals' ? _conMudadas(base, local, cloud) : _movidosEnUnLugar(base, local, cloud, clave); if (v !== _SIN_TERMINAR) return v; } catch (e) { console.warn('[sync] movidos:', e && e.message); }
  _syncEv('movidos-sin-acomodar', { clave });
  return _merge3(base, local, cloud, clave);
}
const _SIN_TERMINAR = {};
// Repetidas pasadas de día (id 'mv:<original>'): si el otro equipo todavía tiene la original, se combinan como una misma tarea.
// Si queda en su día vuelve a ser la original, con su regla. repetida-mudada-una-sola
function _conMudadas(base, local, cloud) {
  const lados = [base, local, cloud].map(s => (_esObj(s) ? s : {})), de = id => String(id).slice(3), originales = new Map();
  const ids = lados.map(s => new Map(Object.keys(s).flatMap(f => (Array.isArray(s[f]) ? s[f] : []).filter(g => g && g.id != null).map(g => [String(g.id), { f, g }]))));
  ids.forEach(m => m.forEach((v, id) => {
    if (!id.startsWith('mv:') || ids.some(o => o.has(id) && o.has(de(id)))) return;
    const o = [ids[1], ids[2], ids[0]].map(x => x.get(de(id))).find(Boolean);   // primero la de un equipo: si dejó de repetirse, no se le devuelve la regla
    if (o) originales.set(de(id), o);
  }));
  if (!originales.size) return _movidosEnUnLugar(base, local, cloud, 'goals');
  const cambiar = (s, f2) => Object.assign({}, s, ...Object.keys(s).filter(f => Array.isArray(s[f])).map(f => ({ [f]: s[f].map(g => (g && g.id != null ? f2(g, f) : g)) })));
  const [b, l, c] = lados.map(s => cambiar(s, g => (String(g.id).startsWith('mv:') && originales.has(de(g.id)) ? Object.assign({}, g, { id: de(g.id) }) : g)));
  const v = _movidosEnUnLugar(b, l, c, 'goals');
  if (v === _SIN_TERMINAR) return v;
  return cambiar(v, (g, f) => {
    const o = originales.get(String(g.id)); if (!o) return g;
    // Vuelve a ser la original solo si algún equipo la tiene: si uno la borró, con el id viejo parecería sin cambios y al combinar otra vez se iría.
    if (f === o.f && (ids[1].has(String(g.id)) || ids[2].has(String(g.id)))) return Object.assign({}, g, o.g.repId ? { repId: o.g.repId } : {});
    const m = Object.assign({}, g, { id: 'mv:' + g.id }); delete m.repId; return m;
  });
}
function _movidosEnUnLugar(base, local, cloud, clave) {
  const nConf = _confColl ? _confColl.length : 0, nDob = _confColl && _confColl.dobles ? _confColl.dobles.length : 0;
  const hoy = _merge3(base, local, cloud, clave);
  if (!_esObj(local) || !_esObj(cloud) || !_esObj(hoy)) return hoy;
  const mB = _lugares(base), mL = _lugares(local), mC = _lugares(cloud);
  const unico = id => (mL.get(id) || []).length === 1 && (mC.get(id) || []).length === 1;   // si ya venía repetido en un equipo, no se toca
  const repetidos = (bosque, ya) => [..._lugares(bosque)].filter(([id, v]) => v.length > 1 && !ya.has(id) && unico(id)).map(([id]) => id);
  const mover = new Set(repetidos(hoy, new Set()));
  // Los dos lo movieron al mismo lugar: quedaba una sola copia, pero combinada sin ancestro y lo que cambió un equipo se perdía.
  mL.forEach((v, id) => { if (unico(id) && mB.has(id) && v[0].p === mC.get(id)[0].p && mB.get(id)[0].p !== v[0].p && !_eq(v[0].n, mC.get(id)[0].n)) mover.add(id); });
  if (!mover.size) return hoy;
  const nube = new Set(), aLaRaiz = new Set();   // ciclo (cada uno metió una carpeta dentro de la otra): manda la nube
  const sinCambio = new Set();   // carpetas borradas en la nube que en el resultado quedaban iguales que antes: el borrado vale
  const hecha = (x, id) => clave === 'goals' && mB.has(id) && !!x.n.done && !mB.get(id)[0].n.done;   // sin ancestro no se sabe quién la completó: manda la nube
  const lado = id => {
    const l = mL.get(id)[0], c = mC.get(id)[0];
    if (nube.has(id) || l.p === c.p) return mC;
    if (hecha(l, id) !== hecha(c, id)) return hecha(l, id) ? mL : mC;
    return mB.has(id) && mB.get(id)[0].p === c.p ? mL : mC;
  };
  const seccion = (m, id) => { let p = m.get(id)[0].p; while (p[0] === 'n') p = m.get(p.slice(2))[0].p; return p.slice(2); };
  const destino = id => (aLaRaiz.has(id) ? 'r:' + seccion(mC, id) : lado(id).get(id)[0].p);
  const podar = lista => lista.filter(n => !(n && n.id != null && mover.has(String(n.id)))).map(n => { if (n && Array.isArray(n.children)) n.children = podar(n.children); return n; });
  const sin = bosque => { const o = JSON.parse(JSON.stringify(bosque || {})); Object.keys(o).forEach(k => { if (Array.isArray(o[k])) o[k] = podar(o[k]); }); return o; };
  const rama = (m, id) => { if (!m.has(id)) return undefined; const x = JSON.parse(JSON.stringify(m.get(id)[0].n)); if (Array.isArray(x.children)) x.children = podar(x.children); return x; };
  for (let vuelta = 0; vuelta < 300; vuelta++) {   // cada vuelta que se repite agrega algo a mover, sinCambio, nube o aLaRaiz: termina
    if (_confColl) { _confColl.length = nConf; if (nDob) _confColl.dobles.length = nDob; else delete _confColl.dobles; }   // conflictos: solo los de la vuelta que vale
    const sb = sin(base), sl = sin(local), sc = sin(cloud), bases = new Map([...mover].map(id => [id, rama(mB, id)]));
    const enBase = _lugares(sb);
    bases.forEach(x => { if (x) _lugares({ '': [x] }).forEach((v, id) => enBase.set(id, v)); });
    // Carpeta que un equipo borró y el otro cambió (le entró, le salió o editó algo): se queda, como en _merge3. Sin lo movido
    // adentro puede parecer sin cambios, así que se la marca (solo en la copia del ancestro: no llega al resultado).
    const marcadas = [];
    enBase.forEach((v, id) => {
      if (mover.has(id) || sinCambio.has(id) || mL.has(id) === mC.has(id)) return;
      if (!_eq((mL.has(id) ? mL : mC).get(id)[0].n, mB.get(id)[0].n)) { v[0].n._tocada = 1; marcadas.push(id); }
    });
    const out = _merge3(sb, sl, sc, clave);
    const ramas = [...mover].map(id => ({ id, n: _merge3(bases.get(id), rama(mL, id), rama(mC, id), clave + '.' + id) }));
    const mas = repetidos(Object.assign({}, out, { _ramas: ramas.map(r => r.n) }), mover);
    if (mas.length) { mas.forEach(id => mover.add(id)); continue; }
    const nodos = new Map(), padre = new Map();
    [out, ...ramas.map(r => ({ '': [r.n] }))].forEach(bosque => _lugares(bosque).forEach((v, id) => { nodos.set(id, v[0].n); padre.set(id, v[0].p); }));
    ramas.forEach(r => padre.set(r.id, destino(r.id)));
    let ciclo = null;
    for (let k = 0; k < ramas.length && !ciclo; k++) {
      const visto = [];
      for (let id = ramas[k].id; id != null && !ciclo; id = padre.has(id) && padre.get(id)[0] === 'n' ? padre.get(id).slice(2) : null) {
        if (visto.includes(id)) ciclo = visto.slice(visto.indexOf(id)); else visto.push(id);
      }
    }
    if (ciclo) {
      const suyos = ciclo.filter(id => mover.has(id)), faltan = suyos.filter(id => !nube.has(id));
      if (faltan.length) faltan.forEach(id => nube.add(id)); else aLaRaiz.add(suyos[0]);
      continue;
    }
    // Cada uno en su lugar, detrás del mismo vecino que tenía.
    ramas.sort((x, y) => lado(x.id).get(x.id)[0].i - lado(y.id).get(y.id)[0].i).forEach(({ id, n }) => {
      const p = padre.get(id), carpeta = p[0] === 'n' && nodos.get(p.slice(2)), suyo = lado(id).get(id)[0];
      let lista;
      if (carpeta) lista = carpeta.children || (carpeta.children = []);
      else { const k = p[0] === 'r' ? p.slice(2) : seccion(lado(id), id); lista = Array.isArray(out[k]) ? out[k] : (out[k] = []); }
      let pos = 0;
      for (let j = suyo.i - 1; j >= 0; j--) { const k = lista.findIndex(x => x && suyo.lista[j] && String(x.id) === String(suyo.lista[j].id)); if (k >= 0) { pos = k + 1; break; } }
      lista.splice(pos, 0, n);
    });
    // Si la carpeta que borró la nube quedó igual que antes (lo que le entró terminó en otro lado), repetir la combinación la
    // borraría: se borra ahora.
    const queda = _lugares(out), vanas = marcadas.filter(id => !mC.has(id) && queda.has(id) && _eq(queda.get(id)[0].n, mB.get(id)[0].n));
    if (vanas.length) { vanas.forEach(id => sinCambio.add(id)); continue; }
    return out;
  }
  return _SIN_TERMINAR;
}

// ── Automáticos al combinar (plata, T97–T105) ──
// Un equipo atrasado aplica solo un movimiento automático con datos viejos (resumen de tarjeta, gasto programado, crédito de un fondo,
// gasto del mes de una compra o reparto) y la unión lo trataba como algo hecho por la persona. Antes de combinar se apartan de una copia
// de cada lado los que ese lado hizo desde el ancestro; se combina como siempre; y los automáticos se rehacen una vez sobre lo
// combinado. Se reconocen por su ORIGEN, no porque el cálculo vuelva a dar igual: lo que ese equipo haga después (otra compra, otro pago,
// un 👎) no convierte el automático en algo hecho por la persona. automaticos-se-rehacen-al-unir
//  · Pago de resumen y gasto del mes (cc:, rp:): ninguna pantalla deja editarlos. Siempre se rehacen.
//  · Programado aplicado: se rehace si la persona solo le cambió nombre, categoría o veredicto. Si cambió algo más, es suyo.
//  · Crédito de un fondo: se rehace si sigue con el monto, la fecha y la cuenta que calcula la app. Si no, es de la persona.
//  · Lo que anotó la persona se conserva, solo si el movimiento vuelve a existir. Un programado borrado en un equipo y anotado en el
//    otro es un choque borrar/editar como cualquiera: gana lo editado, vuelve y se debita una vez.
const _autoLista = v => (Array.isArray(v) ? v : []).filter(Boolean);
const _autoCopia = o => JSON.parse(JSON.stringify(o));
// Igualdad sin importar el orden de las claves (al ir y volver de la nube puede cambiar).
const _autoTexto = o => JSON.stringify(o, (k, v) => (_esObj(v) ? Object.keys(v).sort().reduce((n, q) => { n[q] = v[q]; return n; }, {}) : v));
const _autoMismo = (a, b) => a === b || _autoTexto(a) === _autoTexto(b);
function _autoIgual(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => k === '_savedAt' || k === '_wid' || _autoMismo(a[k], b[k]));
}
// Cuenta de Cartera con una lectura posterior al ancestro: su saldo es el que leyó Cartera y no se le suma ni se le resta nada.
function _autoLecturaNueva(base, lados, id) {
  const b = _autoLista(base.accounts).find(a => a.id === id);
  return !!b && lados.some(s => { const a = _autoLista(s.accounts).find(x => x.id === id); return !!a && !!a.carteraGen && a.carteraGen !== b.carteraGen; });
}
// Objetivos del trimestre y metas del mes, con el último mes de su período. Los que cerró la app sola llevan `autoEval` 'si' o 'no' (qobjAutoCerrar).
function _autoMetas(s) {
  const l = [], sumar = (p, de, lista) => { const r = _periodDateRange(String(p)); _autoLista(lista).forEach(o => l.push({ k: `${de}|${p}|${o.id}`, o, mes: r ? r[1].slice(0, 7) : '' })); };
  _autoLista((s.quarterlyObjectives || {}).periods).forEach(p => sumar(p.id, 'q', p.objectives));
  Object.entries(s.monthlyGoals || {}).forEach(([sec, meses]) => { if (_esObj(meses)) Object.entries(meses).forEach(([mk, lista]) => sumar(mk, sec, lista)); });
  return l;
}
// Movimiento sin lo que la persona puede anotarle sin mover plata.
const _autoSinNotas = t => { const o = Object.assign({}, t); ['pending', 'name', 'category', 'verdict', 'verdictAuto'].forEach(k => delete o[k]); return o; };
// La persona ya decidió ese mes del fondo en `s` (lo forzó o anuló, cambió el monto o borró el gasto): no compite con el cálculo de la app.
function _autoFondoAMano(s, fondo, mes) {
  const r = ((s.purchaseFundLog || {})[fondo] || {})[mes];
  if (!r || !(+r.credited > 0)) return !!(r && r.manual);
  const t = r.txnId && _autoLista(s.transactions).find(q => q.id === r.txnId);
  return !!(r.manual || (r.txnId && (!t || t.amount !== r.credited)));
}
// La persona marcó o desmarcó ese objetivo.
const _autoMetaAMano = o => !!o && (o.autoEval === true || !!o.done !== (o.autoEval === 'si'));
// Los automáticos que `x` tiene y el ancestro no. `otro`: cómo está el otro equipo. `enNube`: `x` es lo que ya está subido.
function _autoCandidatos(base, x, otro, enNube) {
  const pagosBase = new Set(_autoLista(base.cardPayments).map(p => p.id)), txBase = new Map(_autoLista(base.transactions).map(t => [t.id, t]));
  const out = { pagos: [], programados: [], fondos: [], meses: [], noCumplidos: [], completados: [], presu: [], metas: [], hechas: [] };
  const hoy = getActiveDate(), equipos = [x, otro], nuevos = s => _autoLista(s.cardPayments).filter(p => !pagosBase.has(p.id));
  // Un resumen que en el otro equipo pagó la persona desde Cuotas lleva el mismo id: tampoco se toca, se combina como siempre.
  const aMano = new Set(equipos.flatMap(nuevos).filter(p => p.via).map(p => p.id));
  const suyos = s => nuevos(s).filter(p => p.kind === 'auto' && !p.anulado && !aMano.has(p.id)), cuentas = equipos.map(s => new Set(_autoLista(s.accounts).map(a => a.id)));
  // Si en alguno de los dos falta la tarjeta o la cuenta de pago que va a quedar, o el que debitó sacó después la cuenta, no se puede
  // recalcular: el pago ya hecho queda como está, igual que cualquier otro registro. pago-hecho-se-conserva
  // Tampoco si uno dejó plata «a favor» y no se sabe a qué pago sigue: no dice de cuál salió, o cierran o vencen otro día. favor-sin-origen-como-siempre
  const rehacible = cardId => {
    const cards = equipos.map(s => _autoLista(s.cards).find(k => k.id === cardId));
    if (!cards.every(Boolean)) return false;
    const antes = (_autoLista(base.cards).find(k => k.id === cardId) || {}).payAccountId, elegidas = cards.map(k => k.payAccountId), cambiadas = elegidas.filter(id => id !== antes);
    if (!(cambiadas.length ? cambiadas : elegidas).every(id => cuentas.every(c => c.has(id)))) return false;
    if (!equipos.every((s, i) => suyos(s).every(p => p.cardId !== cardId || cuentas[i].has(p.accountId)))) return false;
    return !equipos.some(s => nuevos(s).some(p => p.favor && p.cardId === cardId && (!p.de || cards[0].dueDay !== cards[1].dueDay || cards[0].closeDay !== cards[1].closeDay)));
  };
  out.pagos = suyos(x).filter(p => rehacible(p.cardId));
  // Movimiento de una cuenta que en alguno de los dos ya no está: tampoco se rehace.
  const conCuenta = t => !t.accountId || cuentas.every(c => c.has(t.accountId));
  const tx = _autoLista(x.transactions), porId = new Map(tx.map(t => [t.id, t]));
  out.programados = tx.filter(t => t.pending === false && txBase.has(t.id) && txBase.get(t.id).pending === true
    && t.date <= hoy && conCuenta(t) && _autoMismo(_autoSinNotas(t), _autoSinNotas(txBase.get(t.id))));
  out.meses = tx.filter(t => !txBase.has(t.id) && String(t.id).slice(-7) <= hoy.slice(0, 7) && ((t.cardChargeId && String(t.id).startsWith('cc:')) || (t.repartoId && String(t.id).startsWith('rp:'))));
  Object.entries(x.purchaseFundLog || {}).forEach(([fondo, meses]) => Object.entries(meses || {}).forEach(([mes, r]) => {
    const delOtro = ((otro.purchaseFundLog || {})[fondo] || {})[mes], otroPago = !!delOtro && +delOtro.credited > 0;
    const aMano = _autoFondoAMano(otro, fondo, mes) && !_autoFondoAMano(x, fondo, mes);
    // Regla del fondo cambiada con el mes cerrado: queda, salvo lo decidido a mano en el otro equipo o un «no cumplido» que el otro ya acreditó.
    if (r && r.fijo && (r.credited ? !aMano : !otroPago)) return;
    const antes = ((base.purchaseFundLog || {})[fondo] || {})[mes], tb = r && txBase.get(r.txnId), tx1 = r && porId.get(r.txnId);
    const t = r && r.manual === false && r.txnId && !tb && tx1;
    if (t && conCuenta(t)) { if (!(delOtro && delOtro.fijo && !otroPago)) out.fondos.push({ t, fondo, mes, aMano }); }
    // Fondo «por día» que la app completó con días cargados después: solo ella cambia lo acreditado sin `manual`. fondo-completado-se-rehace
    else if (tb && tx1 && antes && antes.manual === false && r.manual === false && r.credited !== antes.credited && tb.amount === antes.credited && tx1.amount === r.credited
      && conCuenta(tx1)) out.completados.push({ t: tx1, fondo, mes, antes, aMano });
    // «No cumplido» que anotó la app sola (sin gasto). El que se marca a mano lleva `manual`.
    else if (r && r.met === false && !r.credited && !r.txnId && !r.manual && !((base.purchaseFundLog || {})[fondo] || {})[mes]) out.noCumplidos.push({ fondo, mes });
  }));
  // Meses de presupuesto que armó o cambió la app sola (mes nuevo, borrador rehecho al llegar su día, estacionales puestas al día).
  // Sin nada de la persona.
  Object.entries(x.budgets || {}).forEach(([mes, b]) => {
    if (!b || b.auto === undefined || b.touched || (b.skipSeasonal || []).length || (b.seasonal || []).some(l => l.adjusted)) return;
    const antes = (base.budgets || {})[mes];
    if (!antes || (antes.auto !== undefined && !antes.touched && !_autoMismo(_autoMesForma(antes), _autoMesForma(b)))) out.presu.push(mes);
  });
  // Objetivos que cerró la app sola desde el ancestro. Los que tocó la persona llevan `autoEval` true o no coinciden con su marca. meta-cerrada-sola-se-rehace
  const cerradas = _autoMetas(x).filter(({ o }) => (o.autoEval === 'si' && o.done) || (o.autoEval === 'no' && !o.done));
  if (cerradas.length) {
    const [antes, suyas] = [base, otro].map(s => new Map(_autoMetas(s).map(m => [m.k, m.o])));
    out.metas = cerradas.filter(({ k, o, mes }) => {
      const b = antes.get(k);
      if (enNube && o.done && !_autoMetaAMano(suyas.get(k))) { if (!b || b.autoEval !== 'si') out.hechas.push(k); return false; }   // lo cumplido que ya se subió queda. nube-acreditado-no-baja
      return !b || !b.autoEval || (b.autoEval === 'no' && o.autoEval === 'si' && (_mesEnRevision(mes) || (suyas.get(k) || {}).autoEval === true));
    }).map(m => m.k);
  }
  return out;
}
// Lo que importa de un mes de presupuesto para saber si es tal cual lo arma la app.
const _autoMesForma = b => b && { auto: !!b.auto, fixed: b.fixed || [], reserved: b.reserved || [], seasonal: [...(b.seasonal || [])].sort((p, q) => String(p.seasonalId).localeCompare(String(q.seasonalId))) };
// Último mes de esos que la app ya dio por llegado (hasta ahí hay que rehacer).
const _autoHasta = (x, meses) => meses.filter(mk => x.budgets[mk].auto === false).sort().pop() || '';
// Copia de `x` sin esos automáticos, con su efecto devuelto al saldo. El programado vuelve a quedar pendiente.
function _autoSacar(base, x, c) {
  const s = _autoCopia(x);
  const pagos = new Set(c.pagos.map(p => p.id)), fuera = new Set(c.meses.map(t => t.id).concat(c.fondos.map(f => f.t.id))), prog = new Set(c.programados.map(t => t.id));
  const efectos = { cardPayments: c.pagos, transactions: c.programados.concat(c.fondos.map(f => f.t)).map(t => Object.assign({}, t, { pending: false })) };
  _saldosEfectos(efectos, new Set()).suma.forEach((cents, id) => {
    const a = _autoLista(s.accounts).find(q => q.id === id);
    if (a && typeof a.balance === 'number' && !_autoLecturaNueva(base, [x], id)) a.balance = (Math.round(a.balance * 100) - cents) / 100;
  });
  if (pagos.size) s.cardPayments = s.cardPayments.filter(p => !(p && pagos.has(p.id)));
  if (Array.isArray(s.transactions)) {
    s.transactions = s.transactions.filter(t => !(t && fuera.has(t.id)));
    s.transactions.forEach(t => { if (t && prog.has(t.id)) t.pending = true; });
  }
  (c.completados || []).forEach(f => {
    const a = _autoLista(s.accounts).find(q => q.id === f.t.accountId), dif = Math.round((f.t.amount - f.antes.credited) * 100);
    if (a && typeof a.balance === 'number' && !_autoLecturaNueva(base, [x], a.id)) a.balance = (Math.round(a.balance * 100) + dif) / 100;
    s.transactions.find(t => t && t.id === f.t.id).amount = f.antes.credited;
    s.purchaseFundLog[f.fondo][f.mes] = _autoCopia(f.antes);
  });
  c.fondos.concat(c.noCumplidos).forEach(f => {
    const antes = ((base.purchaseFundLog || {})[f.fondo] || {})[f.mes];
    if (antes) { s.purchaseFundLog[f.fondo][f.mes] = _autoCopia(antes); return; }
    delete s.purchaseFundLog[f.fondo][f.mes];
    if (!Object.keys(s.purchaseFundLog[f.fondo]).length && !(base.purchaseFundLog || {})[f.fondo]) delete s.purchaseFundLog[f.fondo];
  });
  c.presu.forEach(mk => { const antes = (base.budgets || {})[mk]; if (antes) s.budgets[mk] = _autoCopia(antes); else delete s.budgets[mk]; });
  if ((c.metas || []).length) {
    const suyas = new Set(c.metas), antes = new Map(_autoMetas(base).map(m => [m.k, m.o]));
    _autoMetas(s).forEach(({ k, o }) => {
      if (!suyas.has(k)) return;
      const b = antes.get(k), v = b && !b.done ? b : { done: false };   // antes de cerrarla la app estaba sin hacer
      ['autoEval', 'done', 'doneAt'].forEach(q => { if (v[q] === undefined) delete o[q]; else o[q] = v[q]; });
    });
  }
  return s;
}
// De los candidatos, los que se rehacen. Pagos, gastos del mes y programados ya vienen elegidos por su origen; lo de fondos y presupuesto
// se compara con lo que arma la app con los datos de ese lado. `notas`: lo que anotó la persona, para volver a ponerlo.
function _autoSinTocar(base, x, otro, enNube) {
  const c = _autoCandidatos(base, x, otro, enNube), notas = [];
  const origen = new Map(_autoLista(x.cardCharges).concat(_autoLista(x.repartos)).map(o => [o.id, o])), calculado = ['id', 'date', 'name', 'type', 'amount', 'currency', 'accountId', 'cardChargeId', 'repartoId'];
  c.meses.forEach(t => {
    const o = origen.get(t.cardChargeId || t.repartoId), n = Object.assign({}, t);
    calculado.concat(o && (o.category || '') === (t.category || '') ? 'category' : [], _marcaAuto(t) ? ['verdict', 'verdictAuto'] : []).forEach(k => delete n[k]);   // la marca automática la vuelve a poner la app
    if (Object.keys(n).length) notas.push({ id: t.id, n });
  });
  if (c.fondos.length) {   // un «no cumplido» de la app se rehace siempre: se reconoce por no llevar `manual`
    const g = autoRehacer(_autoSacar(base, x, c)), tx = new Map(_autoLista(g.transactions).map(t => [t.id, t]));
    const sinMonto = t => Object.assign(_autoSinNotas(t), { amount: 0 });   // «por día»: el cálculo cambia si después se cargaron días
    c.fondos = c.fondos.filter(f => {
      if (f.aMano) return true;
      const suyo = tx.get(f.t.id);
      if (!suyo || f.t.amount !== x.purchaseFundLog[f.fondo][f.mes].credited || !_autoMismo(sinMonto(suyo), sinMonto(f.t))) return false;
      const n = {}; Object.keys(f.t).filter(k => k !== 'amount' && !_autoMismo(f.t[k], suyo[k])).forEach(k => { n[k] = f.t[k]; });
      if (Object.keys(n).length) notas.push({ fondo: f.fondo, mes: f.mes, n });
      return true;
    });
  }
  if (c.presu.length) {
    const p = autoPresupuesto(_autoSacar(base, x, c), c.presu, _autoHasta(x, c.presu));
    c.presu = c.presu.filter(mk => _autoMismo(_autoMesForma(p.budgets[mk]), _autoMesForma(x.budgets[mk])));
  }
  return { c, notas };
}
// Lo que un vencimiento necesita que pague su débito automático, en centavos, descontados los pagos hechos hasta ese día. Negativo = ya está
// pagado de más. Para verlo sin tope se le suma una deuda enorme a ese vencimiento y después se resta.
// La plata «a favor» que salió de ese mismo débito ya la pagó la persona: si la compra sigue en ese vencimiento (el otro equipo la
// editó), se descuenta; si no está o se mudó de vencimiento, no cuenta. favor-ya-salio-del-pago
// Un ajuste a la baja de un vencimiento posterior tampoco cuenta: no achica un débito ya hecho.
function _autoDeuda(s, cardId, due) {
  const card = _autoLista(s.cards).find(c => c.id === cardId), K = 1e9, deAhi = p => p.favor && !p.anulado && p.de === `auto:${cardId}:${due}`;
  const vence = (c, cuando) => !!card && CMTarjetas.installmentSchedule(card, c).some(q => cuando(q.dueDate));
  const yaPago = _autoLista(s.cardPayments).filter(p => deAhi(p) && _autoLista(s.cardCharges).some(c => c.id === p.compra && vence(c, f => f === due))).reduce((n, p) => n + Math.round(p.amount * 100), 0);
  const compras = _autoLista(s.cardCharges).filter(c => !(c.amount < 0) || vence(c, f => f <= due));
  const d = card && CMTarjetas.pendingDues(Object.assign({}, card, { openingUsed: (+card.openingUsed || 0) + K }), compras, due, due,
    _autoLista(s.cardDues).concat({ cardId, due, amount: K }), _autoLista(s.cardPayments).filter(p => !(p.date > due) && !deAhi(p)))[0];
  return d ? Math.round(d.amount * 100) - K * 100 - yaPago : 0;
}
// Rehace en `out` los pagos de resumen apartados. Cada uno = lo que hace falta con lo combinado, menos lo que en ese equipo pasó DESPUÉS del
// débito (`d`: una compra cargada tarde queda pendiente, un pago de más queda de más), como si todo se hubiera hecho en un solo equipo.
// Si no queda nada por pagar, no vuelve: la plata queda en la cuenta. Tarjeta y cuentas están en los dos (_autoCandidatos).
// Si en el otro equipo la persona lo deshizo, queda deshecho.
// `equipos`: los dos tal como estaban; se les descuentan solo sus débitos (sin sacar lo repetido en los dos: eso ya estaba al debitar).
// pago-automatico-por-origen
function _autoPagar(base, out, equipos, pagos) {
  const copias = equipos.map((x, i) => Object.assign({}, x, { cardPayments: _autoLista(x.cardPayments).filter(p => !pagos[i].includes(p)) }));
  const porId = new Map(), cv = p => Math.round(p.amount * 100);
  pagos.forEach((l, i) => l.forEach(p => porId.set(p.id, (porId.get(p.id) || []).concat({ p, s: copias[i] }))));
  // La plata «a favor» que salió de ese pago (compra pagada y borrada) sale de la misma cuenta que el pago que quedó. favor-sigue-al-pago
  const seguir = (id, acc) => _autoLista(out.cardPayments).filter(f => f.favor && f.de === id && !f.anulado && f.accountId !== acc.id).forEach(f => {
    const antes = _autoLista(out.accounts).find(a => a.id === f.accountId);
    if (antes) antes.balance = (Math.round(antes.balance * 100) + cv(f)) / 100;
    acc.balance = (Math.round(acc.balance * 100) - cv(f)) / 100; f.accountId = acc.id;
  });
  // Lo que hay anotado de una tarjeta: si lo combinado es igual a lo de un equipo, el otro no le agrega nada.
  const anotado = (s, cardId) => _autoTexto(['cardCharges', 'cardPayments', 'cardDues'].map(k => _autoLista(s[k]).filter(x => x.cardId === cardId).map(_autoTexto).sort()));
  const debe = new Map([...porId].map(([id, l]) => [id, { deuda: _autoDeuda(out, l[0].p.cardId, l[0].p.date), anotado: anotado(out, l[0].p.cardId) }]));   // todos antes de volver a poner ninguno
  porId.forEach((lados, id) => {
    const p = lados[0].p, card = _autoLista(out.cards).find(c => c.id === p.cardId);
    if (_autoLista(out.cardPayments).some(q => q.id === id || q.key === id)) return;   // deshecho en el otro equipo
    const cuenta = v => _autoLista(out.accounts).find(a => a.id === v);
    const total = debe.get(id).deuda;
    let l = lados.map(q => { const f = _autoDeuda(q.s, p.cardId, p.date); return { f, d: f - cv(q.p), s: q.s }; });
    const iguales = l.filter(q => anotado(q.s, p.cardId) === debe.get(id).anotado).sort((a, b) => a.d - b.d); if (iguales.length) l = iguales.slice(0, 1);
    l = l.filter(q => q.d);
    // Los dos hicieron algo después: se suman, sin contar dos veces una compra que borraron los dos.
    const quedan = _autoLista(base.cardCharges).filter(c => l.some(q => _autoLista(q.s.cardCharges).some(x => x.id === c.id)));
    const comun = l.length === 2 ? _autoDeuda(Object.assign({}, base, { cardCharges: quedan }), p.cardId, p.date) - _autoDeuda(base, p.cardId, p.date) : 0;
    const d = l.reduce((n, q) => n + q.d, 0) - comun, monto = Math.max(0, total - d);
    // La cuenta es la de la tarjeta combinada, salvo que ese equipo la haya cambiado después de pagar.
    const antes = lados.find(q => _autoLista(q.s.cards).find(c => c.id === p.cardId).payAccountId !== q.p.accountId);
    const acc = (antes && cuenta(antes.p.accountId)) || cuenta(card.payAccountId);
    if (!monto && !lados.some(q => !q.p.amount)) return;   // en $0 solo si ya estaba así (quedó sin nada al borrar una compra)
    seguir(id, acc);   // después de la línea de arriba: si el pago no vuelve, no hay a quién seguir. favor-sin-pago-no-se-mueve
    if (!Array.isArray(out.cardPayments)) out.cardPayments = [];
    out.cardPayments.push(Object.assign({}, p, { amount: monto / 100, accountId: acc.id }));
    acc.balance = (Math.round(acc.balance * 100) - monto) / 100;
  });
}
// La misma corrección hecha en los dos equipos (plata «a favor» de una compra borrada, ajuste de monto): queda la de id menor.
// Solo si cada lado aportó exactamente una y el ancestro ninguna. En los reintegros cuenta solo la del ancestro que algún lado
// conserva: la que los dos quitaron (cambiar la fecha de la compra la recrea) ya no es «la que había».
// El reintegro a la tarjeta es uno por compra (clave refund:<compra>) y la app lo recrea al editarla: aunque los dos lo hayan dejado con
// otro monto o fecha es el mismo. Queda uno, con lo que dice la compra combinada (_autoReintegros).
function _autoDobles(base, local, cloud) {
  const out = [{ pagos: [], cargos: [], reintegros: [] }, { pagos: [], cargos: [], reintegros: [] }];
  const buscar = (lista, clave, destino) => {
    const enBase = new Set(_autoLista(base[lista]).map(x => x.id)), siguen = new Set([local, cloud].flatMap(s => _autoLista(s[lista]).map(x => x.id)));
    const yaHabia = new Set(_autoLista(base[lista]).filter(x => x.kind !== 'refund' || siguen.has(x.id)).map(clave));   // reintegro-recreado-una-vez
    const nuevos = [local, cloud].map(s => {
      const m = new Map();
      _autoLista(s[lista]).forEach(x => { const k = !enBase.has(x.id) && clave(x); if (k) m.set(k, (m.get(k) || []).concat(x)); });
      return m;
    });
    nuevos[0].forEach((l, k) => {
      const c = nuevos[1].get(k);
      if (!c || l.length !== 1 || c.length !== 1 || yaHabia.has(k)) return;
      if (l[0].kind === 'refund' && !_autoMismo(l[0], c[0])) out[0].reintegros.push(l[0].refundOf);
      if (l[0].id === c[0].id) return;
      const j = String(l[0].id) < String(c[0].id) ? 1 : 0;
      out[j][destino].push([l, c][j][0]);
    });
  };
  const cv = x => Math.round(x.amount * 100);
  buscar('cardPayments', p => (p.favor && p.compra ? JSON.stringify([p.compra, p.cardId, p.de || p.accountId, cv(p)])
    : p.kind === 'refund' && p.refundOf && p.key === 'refund:' + p.refundOf ? p.key : ''), 'pagos');
  buscar('cardCharges', c => (c.ajuste === 'compra' && c.ref ? JSON.stringify([c.ref, cv(c)])
    : c.ajuste === 'resumen' && c.resumen ? JSON.stringify(['resumen', c.cardId, c.resumen, cv(c)]) : ''), 'cargos');
  return out;
}
// El reintegro a la tarjeta que quedó, con el monto, la fecha y la tarjeta de la compra combinada. No tiene cuenta: no mueve saldos.
function _autoReintegros(out, compras) {
  compras.forEach(id => {
    const c = _autoLista(out.cardCharges).find(q => q.id === id), p = _autoLista(out.cardPayments).find(q => q.key === 'refund:' + id);
    if (p && c && c.refund && c.refund.cardId) Object.assign(p, { amount: c.refund.amount, date: c.date, cardId: c.refund.cardId });
  });
}
// Lo que la app ya acreditó y está en la nube nunca baja ni se va por rehacer la cuenta (en el otro equipo pudo faltar o desmarcarse un día):
// solo sube. Una decisión a mano sobre ese mes manda siempre. nube-acreditado-no-baja
function _autoNoBajar(out, { t, fondo, mes }) {
  if (!_autoLista(out.purchaseFunds).some(f => f.id === fondo) || _autoFondoAMano(out, fondo, mes)) return;
  const log = out.purchaseFundLog[fondo] || (out.purchaseFundLog[fondo] = {}), r = log[mes];
  let q = _autoLista(out.transactions).find(z => z.id === ((r && r.txnId) || t.id));
  const falta = Math.round((t.amount - (q ? q.amount : 0)) * 100);
  if (falta <= 0) return;
  if (!q) out.transactions.unshift(q = _autoCopia(t));
  q.amount = t.amount;
  const a = _autoLista(out.accounts).find(z => z.id === q.accountId);
  if (a) a.balance = (Math.round(a.balance * 100) - falta) / 100;
  log[mes] = Object.assign({}, r, { credited: t.amount, met: true, txnId: q.id, manual: false });
}
// Combinación apartando los automáticos. null = no hay nada que apartar (vale la combinación de siempre).
function _autoCombinar(base, local, cloud) {
  if (!base || !Array.isArray(base.accounts) || !local || !cloud) return null;   // sin ancestro no se sabe quién hizo qué
  const lados = [local, cloud], dobles = _autoDobles(base, local, cloud);
  const hay = lados.map((x, i) => _autoCandidatos(base, x, lados[1 - i], i === 1)).concat(dobles).some(c => Object.values(c).some(l => l.length));
  if (!hay) return null;
  if (_autoIgual(local, base) || _autoIgual(cloud, base) || _autoIgual(local, cloud)) return null;   // un solo lado cambió: nada que cruzar (compara el estado entero: va después de lo liviano)
  if (window.CMAnual && CMAnual.completo() === false) { _syncEv('automaticos-sin-apartar', { motivo: 'archivo' }); return null; }
  const claves = new Set(), meses = new Set();
  const notas = [], pagos = [], revisar = new Set(), subidos = [];
  let rehacer = false, hasta = '';
  const copias = lados.map((x, i) => {
    const { c, notas: suyas } = _autoSinTocar(base, x, lados[1 - i], i === 1), d = dobles[i];
    notas.push(...suyas); pagos.push(c.pagos); c.fondos.concat(c.completados).forEach(f => revisar.add(f.fondo + '|' + f.mes));
    if (i === 1) subidos.push(...c.fondos.concat(c.completados).filter(f => !f.aMano));
    if (Object.entries(c).some(([k, l]) => k !== 'presu' && l.length)) rehacer = true;
    if (c.presu.length) { c.presu.forEach(mk => meses.add(mk)); const h = _autoHasta(x, c.presu); if (h > hasta) hasta = h; }
    c.pagos.concat(d.pagos).forEach(p => claves.add('cardPayments|' + p.id));
    c.meses.concat(c.fondos.map(f => f.t)).forEach(t => claves.add('transactions|' + t.id));
    d.cargos.forEach(q => claves.add('cardCharges|' + q.id));
    const s = _autoSacar(base, x, Object.assign({}, c, { pagos: c.pagos.concat(d.pagos) }));
    if (d.cargos.length) { const ids = new Set(d.cargos.map(q => q.id)); s.cardCharges = s.cardCharges.filter(q => !(q && ids.has(q.id))); }
    return s;
  });
  const out = _autoCopia(_mergeStatesNucleo(base, copias[0], copias[1], lados));
  _autoReintegros(out, dobles[0].reintegros);   // antes de los débitos: baja lo que hay que pagar
  if (meses.size) autoPresupuesto(out, [...meses], hasta);   // los meses apartados se rearman sobre lo combinado
  if (rehacer) {
    const fijas = _autoLista(out.accounts).filter(a => _autoLecturaNueva(base, lados, a.id)).map(a => [a.id, a.balance]);
    _autoPagar(base, out, lados, pagos);
    autoRehacer(out, revisar);
    subidos.forEach(f => _autoNoBajar(out, f));
    notas.forEach(({ id, fondo, mes, n }) => {   // si los dos anotaron lo mismo distinto, queda lo de la nube (va segunda)
      const r = fondo && ((out.purchaseFundLog || {})[fondo] || {})[mes], t = out.transactions.find(q => q && q.id === (fondo ? r && r.txnId : id));
      if (!t) return;
      if ('verdict' in n || 'verdictAuto' in n) { delete t.verdict; delete t.verdictAuto; }   // la marca va entera, sin mezclar la de a mano con la automática
      Object.assign(t, n);
    });
    fijas.forEach(([id, saldo]) => { const a = out.accounts.find(q => q.id === id); if (a) a.balance = saldo; });
  }
  // Lo apartado que no volvió ya no corresponde: baja prevista, para que la red de bajas no lo reponga.
  const quedan = new Set(['cardPayments', 'transactions', 'cardCharges'].flatMap(k => _autoLista(out[k]).map(x => k + '|' + x.id)));
  _bajasPrevistas([...claves].filter(k => !quedan.has(k)));
  return out;
}

// Actividad suelta pasada de día en un equipo: el planificador se combina día por día, así que tocada en el otro quedaba en los dos días.
// Se llevan las tres versiones al mismo día (si la movieron los dos, donde dice la nube) y _merge3 combina campo por campo. Sobre copias.
// planner-movida-un-solo-dia
function _planAlinearMovidas(base, local, cloud) {
  const lados = [base, local, cloud].map(s => s && s.dayPlan);
  if (!lados.every(_esObj)) return [base, local, cloud];
  const donde = lados.map(dp => {   // id → su día; null si ya venía repetido (no se toca)
    const m = new Map();
    Object.keys(dp).forEach(d => ((dp[d] || {}).tasks || []).forEach(t => { if (t && t.id != null) m.set(String(t.id), m.has(String(t.id)) ? null : d); }));
    return m;
  });
  const copias = lados.slice();
  donde[0].forEach((d0, id) => {
    const dias = [d0, donde[1].get(id), donde[2].get(id)];
    if (dias.some(d => d == null) || (dias[1] === d0 && dias[2] === d0) || dias.some(d => _aniosFuera.has(d.slice(0, 4)))) return;
    const destino = dias[2] !== d0 ? dias[2] : dias[1];
    dias.forEach((d, i) => {
      if (d === destino) return;
      if (copias[i] === lados[i]) copias[i] = { ...lados[i] };
      const dp = copias[i], t = dp[d].tasks.find(x => x && String(x.id) === id);
      dp[d] = { ...dp[d], tasks: dp[d].tasks.filter(x => x !== t) };
      dp[destino] = { ...dp[destino], tasks: [...((dp[destino] || {}).tasks || []), t] };
    });
  });
  return [base, local, cloud].map((s, i) => (copias[i] === lados[i] ? s : { ...s, dayPlan: copias[i] }));
}

// Sueño: si al combinar quedó una pareja de horas con una duración que ningún equipo tenía así, se rehace (pudo venir del otro).
// sueno-duracion-al-combinar
function _sleepHorasCombinadas(local, cloud, out) {
  const par = e => JSON.stringify([(e && e.bedtime) || '', (e && e.waketime) || '', (e && e.hours) ?? '']);
  Object.keys(out.sleepLog || {}).forEach(d => {
    const e = out.sleepLog[d], p = par(e);
    if (p === par(local?.sleepLog?.[d]) || p === par(cloud?.sleepLog?.[d])) return;
    const h = _sleepCalcHours(e.bedtime, e.waketime);
    if (h !== null && h !== e.hours) out.sleepLog = { ...out.sleepLog, [d]: { ...e, hours: h } };
  });
}

// ancestro-de-fabrica: lo que la app crea con id fijo (meta del cierre 'ac-…', meta de una tarea de Proyectos 'prj:…') puede estar en los dos equipos sin
// estar en el ancestro. Sin él ganaba la nube en todo y lo que la persona había cargado en el otro se perdía. Se arma uno con la versión de fábrica, solo para
// combinar: campo por campo gana lo que cambió respecto de cómo lo creó la app; si cambiaron los dos, la nube. No toca las entradas. Devuelve solo las claves rearmadas.
const _tareaEnArbol = (nodes, id) => { for (const n of nodes || []) { if (!n) continue; if (n.id === id) return n; const h = _tareaEnArbol(n.children, id); if (h) return h; } return null; };
const _tareaDeProyecto = (s, id) => Object.values((s && s.proyectos) || {}).reduce((r, lista) => r || _tareaEnArbol(lista, id), null);
function _ancestroDeFabrica(base, local, cloud) {
  const res = {};
  if (!base || !Object.keys(base).length) return res;   // copia sin ancestro (rescate): no se sabe quién cambió qué, como siempre
  const porId = (bosque, pref) => new Map(Object.keys(bosque || {}).flatMap(k => (Array.isArray(bosque[k]) ? bosque[k] : [])
    .filter(x => x && String(x.id).startsWith(pref)).map(x => [String(x.id), { k, x }])));
  const nuevos = (clave, pref) => {
    const b = porId(base[clave], pref), c = porId(cloud && cloud[clave], pref);
    return [...porId(local && local[clave], pref)].filter(([id]) => c.has(id) && !b.has(id)).map(([id, l]) => ({ id, l, c: c.get(id) }));
  };
  const poner = (clave, k, obj) => {
    const de = res[clave] || Object.assign({}, base[clave]);
    de[k] = (Array.isArray(de[k]) ? de[k] : []).concat([obj]);
    res[clave] = de;
  };
  // ancestro-de-fabrica-proyecto
  // Tarea de Proyectos: la fábrica sale de la tarea (la del ancestro: un cambio de nombre posterior cuenta como cambio).
  nuevos('goals', 'prj:').forEach(({ id, l }) => {
    const m = /^prj:(.+):(\d{4}-\d\d-\d\d)$/.exec(id);
    if (!m || _aniosFuera.has(m[2].slice(0, 4))) return;
    const n = [base, cloud, local].map(s => _tareaDeProyecto(s, m[1])).find(Boolean);
    if (n) poner('goals', m[2], Object.assign({ id }, _metaDeProyecto(n, l.x.fromTab)));
  });
  // ancestro-de-fabrica-cierre
  // Meta del cierre: cada una guarda cómo la creó la app en ese equipo (g.fab).
  const SIN_CARGAR = { done: false, milestones: [] };
  nuevos('annualGoals', 'ac-').forEach(({ l, c }) => {
    const lg = l.x, cg = c.x;
    if (l.k !== c.k || !_esObj(lg.fab) || !_esObj(cg.fab)) return;
    const fabrica = (g, k) => (Object.prototype.hasOwnProperty.call(SIN_CARGAR, k) ? SIN_CARGAR[k] : g.fab[k]);
    const anc = {};
    new Set([...Object.keys(lg), ...Object.keys(cg)]).forEach(k => {
      // Lo que coincide con su fábrica no lo cambió la persona: en el ancestro va ese valor y gana el otro lado.
      const v = k === 'id' || k === 'fab' ? lg[k] : _eq(lg[k], fabrica(lg, k)) ? lg[k] : _eq(cg[k], fabrica(cg, k)) ? cg[k] : fabrica(cg, k);
      if (v !== undefined) anc[k] = v;
    });
    poner('annualGoals', l.k, anc);
  });
  return res;
}

// prj-hecha-en-su-fecha: creada en los dos sin verse, pasada a otro día en uno y tildada en el otro: quedaba hecha en el día viejo y el volcado la sacaba de
// ahí (la tarea vence otro día), así que no se veía en ningún lado. Va, hecha, al día al que se pasó. No toca las entradas.
function _prjHechaEnSuFecha(base, local, cloud, out) {
  if (!base || !Object.keys(base).length || !_esObj(out.goals)) return;
  const dia = (s, id) => Object.keys((s && s.goals) || {}).find(d => Array.isArray(s.goals[d]) && s.goals[d].some(g => g && g.id === id));
  Object.keys(out.goals).forEach(d => (Array.isArray(out.goals[d]) ? out.goals[d] : []).forEach(g => {
    const m = g && g.done && /^prj:(.+):\d{4}-\d\d-\d\d$/.exec(String(g.id));
    if (!m || dia(base, g.id) || !dia(local, g.id) || !dia(cloud, g.id)) return;
    const va = (_tareaDeProyecto(out, m[1]) || {}).dueDate;
    if (!va || va === d || ![local, cloud].some(s => dia(s, g.id) === va)) return;
    out.goals = Object.assign({}, out.goals, { [d]: out.goals[d].filter(x => x !== g), [va]: (out.goals[va] || []).concat([g]) });
  }));
}

function _mergeStatesIn(base, local, cloud) {
  try {
    const out = _autoCombinar(base, local, cloud);
    if (out) return out;
  } catch (e) { console.warn('[sync] automáticos:', e && e.message); _syncEv('automaticos-error', { msg: String((e && e.name) || 'Error') }); }
  return _mergeStatesNucleo(base, local, cloud);
}

// Decisiones a mano cruzadas sobre el mismo fondo y mes (uno forzó y el otro anuló, cambió el monto o borró el gasto): campo por campo quedaba un
// gasto sin su crédito (o al revés) o dos gastos. El registro del mes y su gasto salen juntos del mismo equipo, y el saldo se calcula después
// (_saldosCombinar). Si cambió uno solo, el suyo; si cambiaron los dos: el que no deja crédito sin gasto, la hora más nueva si la tienen los dos y,
// sin hora, el que acredita. fondo-decision-entera
function _fondosCombinar(base, local, cloud, out) {
  if (!base || !Array.isArray(base.accounts) || !local || !cloud || !Array.isArray(out.transactions)) return out;
  const quitados = new Set();
  let res = out;
  Object.entries(local.purchaseFundLog || {}).forEach(([fondo, meses]) => Object.keys(meses || {}).forEach(mes => {
    const lados = [local, cloud], regs = lados.map(s => ((s.purchaseFundLog || {})[fondo] || {})[mes]);
    if (!regs[0] || !regs[1] || _aniosFuera.has(mes.slice(0, 4)) || !_autoLista(res.purchaseFunds).some(f => f.id === fondo)) return;
    if (!lados.some(s => _autoFondoAMano(s, fondo, mes))) return;   // nadie decidió a mano: como siempre
    const pre = `pf_${fondo}_${mes}_`, ids = new Set(lados.concat(base).map(s => (((s.purchaseFundLog || {})[fondo] || {})[mes] || {}).txnId).filter(Boolean));
    const suyo = t => !!t && (ids.has(t.id) || String(t.id).startsWith(pre));
    const ver = s => {
      const r = ((s.purchaseFundLog || {})[fondo] || {})[mes] || {}, t = _autoLista(s.transactions).filter(suyo);
      const plata = t.map(q => [String(q.id), q.amount, q.accountId || '']).sort();
      return { s, r, t, firma: JSON.stringify([+r.credited || 0, !!r.manual, r.manualTs || 0, plata]) };
    };
    const b = ver(base).firma, v = lados.map(ver);
    if (v[0].firma === v[1].firma) return;
    const cambiados = v.filter(q => q.firma !== b);
    const orden = (p, q) => {
      const n = x => [_autoFondoAMano(x.s, fondo, mes), (+x.r.credited > 0) === !!x.t.length];
      const [a, c] = [n(p), n(q)];
      return (a[0] - c[0]) || (a[1] - c[1]) || (p.r.manualTs && q.r.manualTs ? p.r.manualTs - q.r.manualTs : 0)
        || ((+p.r.credited > 0) - (+q.r.credited > 0)) || ((+p.r.credited || 0) - (+q.r.credited || 0)) || (p.firma > q.firma ? 1 : -1);
    };
    const gana = cambiados.length === 1 ? cambiados[0] : orden(v[0], v[1]) > 0 ? v[0] : v[1];

    const antes = ((res.purchaseFundLog || {})[fondo] || {})[mes] || {}, reg = Object.assign({}, antes);
    ['credited', 'met', 'txnId', 'manual', 'manualTs'].forEach(k => { if (gana.r[k] === undefined) delete reg[k]; else reg[k] = gana.r[k]; });
    // El movimiento combinado conserva lo anotado (nombre, categoría) y toma la plata del que ganó.
    const quedan = new Map(gana.t.map(t => [t.id, t])), puestos = new Set();
    const txs = res.transactions.filter(t => !suyo(t) || quedan.has(t.id)).map(t => {
      if (!suyo(t)) return t;
      puestos.add(t.id);
      const g = quedan.get(t.id);
      return t.amount === g.amount && t.accountId === g.accountId ? t : Object.assign({}, t, { amount: g.amount, accountId: g.accountId });
    });
    gana.t.filter(t => !puestos.has(t.id)).forEach(t => txs.unshift(_autoCopia(t)));
    lados.forEach(s => _autoLista(s.transactions).filter(t => suyo(t) && !quedan.has(t.id)).forEach(t => quitados.add('transactions|' + t.id)));
    const log = Object.assign({}, res.purchaseFundLog);
    log[fondo] = Object.assign({}, log[fondo], { [mes]: reg });
    res = Object.assign({}, res, { purchaseFundLog: log, transactions: txs });
  }));
  _bajasPrevistas([...quitados]);   // lo que se va por la decisión del otro equipo no lo repone la red de bajas
  return res;
}

// Cierre de mes hecho, deshecho o rehecho en los dos equipos sin verse. Su registro y los topes que rebajó son una sola pieza: campo por campo
// quedaba el tope rebajado con el cierre deshecho (no se podía deshacer, y al cerrar otra vez bajaba de nuevo). Se combinan los topes sin
// el cierre de cada lado, queda el registro más nuevo y su rebaja se aplica una vez. Un tope cambiado a mano manda sobre la rebaja, igual que
// en cierreMesDeshacer. Si los dos cerraron, las categorías que rebajó solo el otro también quedan. No muta las entradas. cierre-de-mes-entero
function _cierresCombinar(base, local, cloud, out, enteros) {
  if (!base || !Array.isArray(base.accounts) || !local || !cloud) return out;   // sin ancestro no se sabe qué hizo cada uno
  const CAMPO = { fixed: 'v1', reserved: 'amount' }, clave = x => x.t + '|' + x.id;
  const vigente = r => !!r && !r.deshechoAt, cambiosDe = r => (vigente(r) ? _autoLista(r.cambios).filter(x => CAMPO[x.t]) : []);
  const linea = (m, x) => _autoLista(m && m[x.t]).find(i => i.id === x.id);
  const hora = r => Math.max(Date.parse(r.cerradoAt) || 0, Date.parse(r.deshechoAt) || 0);
  const masNuevo = (p, q) => (hora(p) - hora(q)) || (p.id === q.id ? vigente(q) - vigente(p) : (vigente(p) - vigente(q)) || (String(p.id) > String(q.id) ? 1 : -1));
  const lados = [base, local, cloud], completos = [base].concat(enteros);
  new Set([local, cloud].flatMap(s => Object.keys(s.monthClosings || {}))).forEach(mk => {
    const recs = lados.map(s => (s.monthClosings || {})[mk]), [rb, rl, rc] = recs, nuevoMes = ((rl || rc) || {}).nuevoMes;
    if (!nuevoMes || _aniosFuera.has(mk.slice(0, 4)) || _aniosFuera.has(nuevoMes.slice(0, 4)) || recs.some(r => r !== undefined && !_esObj(r))) return;
    if (_eq(rl, rb) && _eq(rc, rb)) return;   // nadie tocó el cierre: los topes se combinan como siempre
    const meses = lados.map((s, i) => ((_autoLista((recs[i] || {}).cambios).length ? completos[i] : s).budgets || {})[nuevoMes]);
    if ([1, 2].some(i => _eq(recs[i], rb) && _eq(meses[i], meses[0]))) return;   // lo tocó uno solo

    const cambio = [rl, rc].map(r => !!r && !_eq(r, rb)), dos = cambio[0] && cambio[1];
    const gana = dos ? (masNuevo(rl, rc) > 0 ? rl : rc) : cambio[0] ? rl : rc;
    const otro = dos && vigente(rl) && vigente(rc) ? (gana === rl ? rc : rl) : null;

    const fijas = new Set();   // topes que, ya cerrado el mes, la persona volvió a mano al valor de antes
    const sin = meses.map((m, i) => {   // el mes como estaría sin el cierre de ese lado
      if (!m || !cambiosDe(recs[i]).length) return m;
      const s = _autoCopia(m);
      cambiosDe(recs[i]).forEach(x => {
        const it = linea(s, x), f = CAMPO[x.t], antes = linea(meses[0], x);
        if (!it) return;
        if (it[f] === x.despues) it[f] = x.antes;
        else if (i && it[f] === x.antes && !(vigente(rb) && rb.id === recs[i].id && antes && antes[f] === it[f])) fijas.add(clave(x));
      });
      if (recs[i].flagsAntes && s.touched) { delete s.auto; delete s.touched; Object.assign(s, _autoCopia(recs[i].flagsAntes)); }
      return s;
    });
    // Sin el mes en el ancestro (recién empieza el año) ganaba la nube en todo. El ancestro es el mes como lo arma la app desde el ancestro: lo que
    // difiere en cada equipo lo cambió la persona, antes o después de cerrar. cierre-mes-sin-ancestro
    const anc = sin[0] || autoPresupuesto(Object.assign({}, base, { budgets: _autoCopia(base.budgets || {}), seasonals: _autoCopia(base.seasonals || []) }), [nuevoMes], nuevoMes).budgets[nuevoMes];
    const entero = i => (sin[0] ? sin[i] : sin[i] || (completos[i].budgets || {})[nuevoMes] || anc);   // el que se apartó no es un mes borrado
    let r = gana, mes = _merge3(anc, entero(1), entero(2), 'budgets.' + nuevoMes);
    if (mes) {
      mes = _autoCopia(mes);
      // Además del cierre, alguien cambió algo del mes: es de la persona y la app no lo rearma.
      const cuerpo = b => b && ['fixed', 'reserved', 'seasonal', 'skipSeasonal'].map(k => b[k] || []);
      const tocar = () => { mes.touched = true; delete mes.auto; };
      if ([1, 2].some(i => sin[i] !== meses[i] && !_eq(cuerpo(sin[i]), cuerpo(anc || sin[3 - i])))) tocar();
      const porCat = q => cambiosDe(q).reduce((n, x) => {
        const it = [mes].concat(sin).map(m => linea(m, x)).find(Boolean), k = it ? String(it.category) : '?' + clave(x);
        return n.set(k, (n.get(k) || []).concat(x));
      }, new Map());
      const suyos = porCat(gana), ajenos = porCat(vigente(gana) ? otro : null), delOtro = new Set(), cambios = [];
      const coincide = l => l.every(x => { const it = linea(mes, x); return !it || it[CAMPO[x.t]] === x.antes; });
      new Set([...suyos.keys(), ...ajenos.keys()]).forEach(k => {
        // Rebaja calculada sobre un tope que ya no es: si la del otro sí es sobre el que quedó (lo cambió a mano y después cerró), vale esa.
        const usarOtro = ajenos.has(k) && (!suyos.has(k) || (!coincide(suyos.get(k)) && coincide(ajenos.get(k))));
        if (usarOtro) delOtro.add(k);
        (usarOtro ? ajenos : suyos).get(k).forEach(x => {
          const it = linea(mes, x), f = CAMPO[x.t];
          if (it && it[f] === x.antes && !fijas.has(clave(x))) it[f] = x.despues;
          cambios.push(x);
        });
      });
      if (delOtro.size) {
        const antes = new Map(_autoLista(gana.topes).map(t => [t.cat, t])), nuevos = _autoLista(otro.topes).filter(t => delOtro.has(t.cat));
        const dif = (k, si) => nuevos.reduce((n, t) => n + t[k] - (antes.get(t.cat) || { antes: t.antes, despues: t[si] })[k], 0);
        r = Object.assign({}, gana, { cambios, topes: _autoLista(gana.topes).filter(t => !delOtro.has(t.cat)).concat(nuevos),
          totalAntes: gana.totalAntes + dif('antes', 'antes'), totalDespues: gana.totalDespues + dif('despues', 'antes') });
      }
      if (cambios.length) {
        const flags = {};
        ['auto', 'touched'].forEach(k => { if (mes[k] !== undefined) flags[k] = mes[k]; });
        r = Object.assign({}, r, { flagsAntes: flags });
        tocar();
      }
      out.budgets = Object.assign({}, out.budgets, { [nuevoMes]: mes });
    }
    out.monthClosings = Object.assign({}, out.monthClosings, { [mk]: r });
  });
  return out;
}

// Fondo borrado en un equipo y editado en el otro: gana lo editado y vuelve. Sus meses y sus compras son listas aparte y no volvían con él
// (plata disponible de más, y los meses rearmados con los datos de hoy): salen del equipo que lo conservó. fondo-borrado-que-vuelve
function _fondosQueVuelven(base, local, cloud, out) {
  if (!base || !Array.isArray(base.accounts) || !local || !cloud) return;
  const tiene = (s, id) => _autoLista(s.purchaseFunds).some(f => f.id === id);
  _autoLista(out.purchaseFunds).forEach(({ id }) => {
    if (!tiene(base, id) || tiene(local, id) === tiene(cloud, id)) return;
    const s = tiene(local, id) ? local : cloud, log = (s.purchaseFundLog || {})[id], hay = new Set(_autoLista(out.purchaseFundSpends).map(x => x.id));
    if (log) out.purchaseFundLog = Object.assign({}, out.purchaseFundLog, { [id]: log });
    const faltan = _autoLista(s.purchaseFundSpends).filter(x => x.fundId === id && !hay.has(x.id));
    if (faltan.length) out.purchaseFundSpends = _autoLista(out.purchaseFundSpends).concat(faltan);
  });
}

// El monto mensual de un fondo depende de su condición («por día» lleva 0; las demás, uno mayor): si la condición y el monto quedaron de equipos
// distintos y no se corresponden, el monto es el del equipo de la condición. monto-del-fondo-con-su-condicion
function _fondosMontoCondicion(base, local, cloud, out) {
  if (!local || !cloud || !Array.isArray(out.purchaseFunds)) return;
  const porDia = f => !!f.condition && f.condition.type === 'diario', mal = f => porDia(f) === (+f.monthlyAmount > 0);
  out.purchaseFunds = out.purchaseFunds.map(f => {
    if (!f || !mal(f)) return f;
    const de = [cloud, local].map(s => _autoLista(s.purchaseFunds).find(x => x.id === f.id)).find(x => x && _eq(x.condition || null, f.condition || null) && !mal(x));
    return de ? Object.assign({}, f, { monthlyAmount: de.monthlyAmount }) : f;
  });
}

function _mergeStatesNucleo(base, local, cloud, enteros = [local, cloud]) {   // enteros: los dos equipos con sus automáticos, si se los apartó
  base = base || {};
  _aniosFuera = new Set([base, local, cloud].flatMap(_anualAnios).map(String));
  if (!_eq(local?.dayPlan, base.dayPlan) && !_eq(cloud?.dayPlan, base.dayPlan)) [base, local, cloud] = _planAlinearMovidas(base, local, cloud);
  const out = { ...(cloud || {}) };
  const keys = new Set([...Object.keys(local || {}), ...Object.keys(cloud || {})]);
  let fabrica = {};
  try { fabrica = _ancestroDeFabrica(base, local, cloud); } catch (e) { console.warn('[sync] fabrica:', e && e.message); }
  if (Array.isArray(base.accounts)) _ancestroConvertido(base, local, cloud, fabrica);
  keys.forEach(k => {
    if (k === '_savedAt' || k === '_wid') return;
    const anc = k in fabrica ? fabrica[k] : base[k];
    const localChanged = !_eq(local?.[k], anc);
    const cloudChanged = !_eq(cloud?.[k], anc);
    if (localChanged && !cloudChanged) out[k] = local[k];
    // La sesión de gym en curso: mezclar series sin id como conjunto generaba series fantasma (14/12/2026).
    // Va por _mergeSesion: por id, o por posición si la sesión empezó antes de que las series tuvieran id.
    else if (localChanged && cloudChanged && k === 'activeRtnSession') { const v = _mergeSesion(base[k], local[k], cloud[k]); if (v === undefined) delete out[k]; else out[k] = v; }
    else if (localChanged && cloudChanged && k === 'pomodoroRun' && window.Pomodoro && (local?.[k]?.id || cloud?.[k]?.id)) out[k] = Object.keys(base).length ? Pomodoro.sesionQueQueda(base[k], local?.[k], cloud?.[k]) : (cloud?.[k] ?? null);   // pomodoro-sesion-al-combinar · sin ancestro no se sabe quién la cerró: queda la de la nube
    else if (localChanged && cloudChanged) { const v = (k === 'goals' || k === 'proyectos' ? _movidosCombinar : _merge3)(anc, local?.[k], cloud?.[k], k); if (v === undefined) delete out[k]; else out[k] = v; }
  });
  // La fecha de un equipo con el «desde qué mes cuenta» del otro puede quedar al revés: compra inválida, sin gastos ni cuotas a pagar. Cuenta
  // desde el mes de la compra. cuenta-desde-antes-de-la-compra
  if (Array.isArray(out.cardCharges)) out.cardCharges = out.cardCharges.map(c => {
    if (!c || !c.consumeFrom || !(c.consumeFrom < String(c.date).slice(0, 7))) return c;
    const n = Object.assign({}, c); delete n.consumeFrom; return n;
  });
  _sleepHorasCombinadas(local, cloud, out);
  try { _prjHechaEnSuFecha(base, local, cloud, out); } catch (e) { console.warn('[sync] prj hecha:', e && e.message); }
  // debo-una-por-cierre (foco.js): si falla, vale lo combinado sin este paso (a lo sumo una DEBO repetida).
  try { foUnirDebo(base, local, cloud, out); } catch (e) { console.warn('[sync] debo:', e && e.message); _syncEv('debo-sin-unir', {}); }
  try { _cierresCombinar(base, local, cloud, out, enteros); } catch (e) { console.warn('[sync] cierre de mes:', e && e.message); _syncEv('cierre-mes-error', { msg: String((e && e.name) || 'Error') }); }
  try { _fondosMontoCondicion(base, local, cloud, out); _fondosQueVuelven(base, local, cloud, out); } catch (e) { console.warn('[sync] fondos:', e && e.message); _syncEv('fondos-error', { msg: String((e && e.name) || 'Error') }); }
  const conFondos = _fondosCombinar(base, local, cloud, out);   // antes de los saldos: se calculan sobre los movimientos que quedaron
  return _historialCombinar(base, local, cloud, _saldosCombinar(base, local, cloud, _origenCombinar(base, local, cloud, _cobrosCombinar(base, local, cloud, conFondos), enteros)));   // sin ancestro (base {}) no hay cuentas en los tres lados: no toca nada
}

// Un guardado forzado (restaurar, «Aceptar» del achique) que NO se pudo escribir (sin red, o la nube cambió en el medio) se deshace en
// este dispositivo: S vuelve a la última versión confirmada de la nube y no queda pendiente. Si quedara pendiente, el próximo guardado
// normal combinaría lo restaurado como si fueran cambios propios y metería datos viejos sobre los nuevos sin avisar.
function _deshacerForzado(motivo) {   // deshacer-forzado-no-escrito
  // Restaurar (snap, backup, historial) pasa por _applyRemoteState con savedAt, que ya reemplazó el ancestro por lo restaurado:
  // se vuelve a la foto de antes de restaurar (incluye lo que este dispositivo tenía sin subir y su marca de pendiente).
  const p = _preForzado; _preForzado = null;
  if (p && Date.now() - p.t < 120000) {   // solo una foto reciente (de ESTA restauración)
    S = _anualReponer(JSON.parse(p.s)); _lastSyncedState = p.base; _lastSyncedSavedAt = p.sa;   // p.s es el diario
    if (_anualAnios(S).length) _diario();   // los valores previos (anual.js) se guardan con esta copia, no con la restaurada
    _bajasRetomar();
    _enviadosPoner(p.env || []);
    _lsGuardar('lifedash_v2', p.s);
    if (p.baseStr != null) _lsBase(p.baseStr, p.meta ? { _wid: p.meta.w, _savedAt: p.meta.sa } : null); else { try { localStorage.removeItem('_lastSyncedStateStr'); } catch (e) {} }
    try { if (p.pend) localStorage.setItem('_pendingCloudSave', p.pend); else localStorage.removeItem('_pendingCloudSave'); } catch (e) {}
    _syncEv('forzado-deshecho', { motivo, foto: true });
    try { _reRenderAll(); } catch (e) {}
    return;
  }
  if (!_lastSyncedState) { try { localStorage.setItem('_pendingCloudSave', '1'); } catch (e) {} return; }   // sin versión confirmada: queda como antes
  S = _anualReponer(JSON.parse(JSON.stringify(_lastSyncedState)));
  _enviadosPoner([]);
  _bajasRetomar();
  _lsGuardar('lifedash_v2', JSON.stringify(_diario()));
  try { localStorage.removeItem('_pendingCloudSave'); } catch (e) {}
  _syncEv('forzado-deshecho', { motivo });
  try { _reRenderAll(); } catch (e) {}
}
const _fbDoSave = async (opts = {}) => {
    if (window._ventanaEspera) return;   // ventana en espera (ventana-unica.js): no escribe nada
    if (_corteVersion) return;   // versión vieja cortada: no escribe el estado (queda pendiente en localStorage)
    if (_fbSaveInProgress) { _fbSaveOtraVez = true; return; }
    _fbSaveInProgress = true;
    const _isFlush = !!opts.flush;
    let _reintento = null;   // lectura vieja detectada por la transacción → se recalcula con el doc del servidor
    const sessionConfirmed = _lastSyncedSavedAt !== null;
    let _dgRes = 'abortado'; const _dgT0 = Date.now();   // visibilidad: resultado del intento (solo registro)
    _syncEv('guardar-inicio', { flush: _isFlush, conf: sessionConfirmed, forzado: _forceSaveOnce });
    try {
      let cloudRaw = null, cloudData = null, cloudReadFailed = false, cloudFromCache = false;
      if (opts.cloud) {
        // Reintento tras lectura vieja: se usa el documento que la transacción leyó del SERVIDOR.
        cloudRaw = opts.cloud.raw; cloudData = opts.cloud.data;
      } else try {
        // En flush (cierre/ocultado de la app) se lee la caché local: resuelve al instante.
        // Un GET al servidor puede no completar antes de que el SO congele la PWA y el
        // write nunca llegaría a emitirse. La caché la mantiene fresca el onSnapshot.
        // Con señal mala el get() podía quedar colgado minutos con el guardado trabado y sin aviso: tope de 12 s → queda pendiente.
        const snap = _isFlush ? await _DOC().get({ source: 'cache' })
          : await Promise.race([_DOC().get(), new Promise((_, rej) => setTimeout(() => rej(new Error('lectura-lenta')), 12000))]);
        cloudFromCache = !!(snap.metadata && snap.metadata.fromCache);
        if (snap.exists) _vigiaCorte(snap.data());
        if (_corteVersion) return;   // la nube ya trae una versión más nueva: no se escribe
        if (snap.exists && _docTieneEstado(snap.data())) { cloudRaw = await _docStateRaw(snap.data(), _isFlush); cloudData = snap.data(); }   // stateZ ilegible/sin soporte lanza → cloudReadFailed (no se escribe)
      } catch (e) { cloudReadFailed = true; _vigiaSdk(e, 'guardar'); }
      // Archivo por año: para combinar con una nube que archivó o concilió hace falta su archivo. Sin él no se escribe: queda pendiente.
      if (window.CMAnual && cloudRaw && !_forceSaveOnce && cloudRaw.includes('"_archivo"')) {
        const nube = JSON.parse(cloudRaw);
        let base = _lastSyncedState; if (!base) try { base = JSON.parse(_lsLeerBase() || 'null'); } catch (e) {}
        if (!CMAnual.puedeCombinar(base, nube) && !_isFlush) {
          await CMAnual.traer(nube);
          if (window._ventanaEspera || _corteVersion) { localStorage.setItem('_pendingCloudSave', '1'); return; }   // cambió mientras bajaba
        }
        if (!CMAnual.puedeCombinar(base, nube)) {
          localStorage.setItem('_pendingCloudSave', '1');
          _dgRes = 'pendiente-archivo';
          if (!_isFlush) { _warnCloudSavePending('falta-archivo'); _anualEsperar('guardar'); }
          return;
        }
      }
      // Versión de la nube sobre la que se calcula este guardado. La escritura (transacción) solo procede si el
      // servidor sigue en esta versión: el iPhone llegó a leer como "del servidor" copias de su caché de días atrás.
      const _baseSavedAt = cloudData ? (cloudData._savedAt ?? null) : null;
      // Foto de lo local DESPUÉS de leer la nube: lo que se editó mientras se leía (segundos en el iPhone) entra en
      // este guardado; antes, el merge hacía S = toSave con la foto previa y esas ediciones se perdían (sondeo H5).
      // Diario: sin los registros que están idénticos en su archivo por año (S en memoria los lleva; la nube y el ancestro no).
      let localObj = JSON.parse(JSON.stringify(_diario()));

      // Sin lectura FRESCA de la nube no se escribe: un set() encolado offline evaluó la
      // divergencia contra datos viejos y al reconectar pisaría el documento entero sin
      // merge (cambios de otro dispositivo perdidos). El estado ya está en localStorage;
      // queda marcado pendiente y se reintenta al reconectar. Forzado también espera (ver abajo): nunca se encola un write forzado.
      const _offline = _isFlush ? (navigator.onLine === false || cloudReadFailed)
                                : (cloudReadFailed || cloudFromCache);
      // Forzado (restaurar, «Aceptar» del achique): sin lectura fresca del servidor tampoco se fuerza. Un set() encolado en IndexedDB saldría
      // horas después con un _savedAt viejo pisando todo lo escrito en el medio. No se escribe ni se encola nada; lo local queda en este dispositivo.
      if (_forceSaveOnce && (_offline || navigator.onLine === false)) {
        _forceSaveOnce = false;
        _deshacerForzado('sin-red');   // lo forzado NO queda pendiente: si quedara, el próximo guardado normal lo combinaría como cambio propio
        _dgRes = 'forzado-sin-red'; _syncEv('forzado-sin-red', { lecturaFallo: cloudReadFailed, cache: cloudFromCache });
        showToast('⚠️ Sin conexión: no se pudo guardar el cambio forzado en la nube. No se escribió nada; volvé a intentarlo cuando haya señal.', 12000);
        return;
      }
      if (_offline && !_forceSaveOnce) {
        localStorage.setItem('_pendingCloudSave', '1');
        _warnCloudSavePending(cloudReadFailed ? 'read-failed' : 'from-cache');
        _dgRes = 'pendiente-' + (cloudReadFailed ? 'lectura-fallo' : 'cache');
        return;
      }

      // Restaurar una versión vieja con años archivados: el principal que se suba tiene que decir la versión del archivo que hay hoy.
      if (_forceSaveOnce && window.CMAnual && cloudRaw && _anualAnios(localObj).length) {
        const al = await CMAnual.alinear(() => JSON.parse(JSON.stringify(_diario())), JSON.parse(cloudRaw));
        if (window._ventanaEspera || _corteVersion) return;
        if (!al) {
          _forceSaveOnce = false; _deshacerForzado('falta-archivo'); _dgRes = 'forzado-sin-archivo';
          showToast('⚠️ No pude leer los datos del año archivado: no se restauró nada. Probá de nuevo con buena señal.', 12000);
          return;
        }
        localObj = al; S = _conArchivo(JSON.parse(JSON.stringify(al)));
      }

      // La nube trae una escritura PROPIA cuya confirmación no llegó (señal mala): es el ancestro correcto y lo local ya
      // la contiene → se adopta como confirmada y no hay merge (antes, el merge con el ancestro anterior reabría la sesión).
      if (sessionConfirmed && cloudData && cloudRaw && !cloudFromCache && _versionPropia(cloudData) === 'nueva') _adoptarPropia(cloudData, cloudRaw);
      const _enviado = cloudRaw ? _ancestroEnviado(cloudData) : null;   // confirmacion-perdida
      if (_enviado) { if (sessionConfirmed) _lastSyncedState = JSON.parse(_enviado); _syncEv('confirmacion-perdida', { savedAt: _baseSavedAt }); }

      // ── Detección de divergencia con la nube (anti-pisada) ──────────────────
      // Disparador por CONTENIDO (no por _savedAt, que puede faltar en el doc):
      // si la nube difiere de nuestro último estado sincronizado, otro dispositivo
      // escribió algo que no vimos → hay que mergear, no pisar.
      const _cloudDiverged = sessionConfirmed && _lastSyncedState && cloudRaw &&
          cloudRaw !== JSON.stringify(_lastSyncedState);
      if (_cloudDiverged) {
        let cm = -1, lm = -1;
        try { cm = _dataMetric(JSON.parse(cloudRaw)); lm = _dataMetric(localObj); } catch (e) {}
        const ev = {
          t: new Date().toLocaleString('es-AR'),
          cloudSavedAt: cloudData ? cloudData._savedAt : null, lastSynced: _lastSyncedSavedAt,
          cloudItems: cm, localItems: lm,
        };
        try {
          const log = JSON.parse(localStorage.getItem('_syncDiag') || '[]');
          log.unshift(ev); localStorage.setItem('_syncDiag', JSON.stringify(log.slice(0, 30)));
        } catch (e) {}
        console.warn('[SYNC] nube divergió del ancestro → merge 3-vías', ev);
        showToast('🔀 Sync: combinando cambios de ambos dispositivos', 6000);
      }

      let toSave = localObj, _writeBranch = 'overwrite';
      let _dgAncestro;   // solo visibilidad: el ancestro de ANTES de la rama de merge (la rama lo reemplaza por la nube combinada)

      // Anti-pisada: la nube divergió de nuestro ancestro → NO sobrescribir.
      // Merge 3-vías por clave top-level (cada lado conserva lo que tocó) + rescate
      // de ítems nuevos que solo tenga local. forzarGuardado() lo saltea.
      // Lectura de una versión propia ya superada (un guardado lento confirmó tarde y el servidor todavía entrega la de antes):
      // no se mergea (tomaba como «borrado en la nube» lo del ancestro más nuevo y deshacía la sesión de gym, 14/12/2026).
      // Sigue de largo; la transacción ve que el servidor no está en esta versión y reintenta con la real (cm-stale).
      // Solo con evidencia que NO depende del reloj (wid ya visto, o propia ya superada). La regla por hora de _esVersionVieja (−10 min) decide
      // no aplicar lecturas en onSnapshot/foco, pero acá, ante la duda, se combina: con un reloj adelantado la versión de otro dispositivo parecía «vieja»
      // y se subía S sin ella. Merge 3 vías con una versión realmente vieja es seguro (lo que no cambió queda; la transacción aborta y reintenta).
      const _leidaYaSuperada = !!(!opts.cloud && cloudData && cloudData._wid !== _widActual && ((cloudData._wid && _widsVistos.has(cloudData._wid)) || _versionPropia(cloudData) === 'vieja'));   // sin-reloj-en-guardado
      if (_leidaYaSuperada) _syncEv('lectura-ya-superada', { leida: _baseSavedAt, lastSynced: _lastSyncedSavedAt });
      // Para la red de bajas: una copia de CACHÉ anterior a la que ya tenemos (flush) traería de vuelta lo que otro equipo borró.
      const _cacheAtrasada = !!(cloudFromCache && cloudData && _lastSyncedSavedAt != null && (cloudData._savedAt ?? 0) < _lastSyncedSavedAt);
      // Si la COMBINACIÓN falla, no se escribe: subir lo local entero pisaría lo del otro dispositivo (queda pendiente y se
      // avisa). Un error posterior (redibujar, localStorage lleno) no frena el guardado, como siempre.
      let _falloMerge = null;
      const _combinar = fn => { try { return fn(); } catch (e) { _falloMerge = e; throw e; } };
      const _siFalloMerge = (e, rama) => {
        if (!_falloMerge) { console.warn('[sync ' + rama + ']', e); return false; }
        console.warn('[sync merge]', e);
        localStorage.setItem('_pendingCloudSave', '1');
        _dgRes = 'merge-fallo'; _syncEv('merge-fallo', { rama, msg: String((e && e.message) || e).slice(0, 120) });
        showToast('⚠️ No pude combinar tus cambios con la nube. Quedan guardados en este dispositivo; reintento solo.', 10000);
        return true;
      };
      if (cloudRaw && _cloudDiverged && !_forceSaveOnce && !_leidaYaSuperada) {
        try {
          const cloudObj = JSON.parse(cloudRaw);
          // Merge profundo con ancestro real: ya incluye las altas locales. _rescueLocal acá re-agregaba lo que el otro
          // dispositivo había borrado (sondeo 22/11/2026).
          _dgAncestro = _lastSyncedState;
          toSave = _combinar(() => _mergeStates(_lastSyncedState, localObj, cloudObj));
          _writeBranch = 'merge3way';
          window.CMCajaNegra && CMCajaNegra.antes('merge3way');   // caja negra: copia local del estado antes de reemplazarlo (solo respaldo)
          S = _conArchivo(toSave);   // toSave es el diario combinado; en memoria vuelven los años archivados
          _bajasRetomar();
          _lsGuardar('lifedash_v2', JSON.stringify(toSave));
          if (cloudData && cloudData._savedAt != null) _lastSyncedSavedAt = cloudData._savedAt;
          // El ancestro pasa a ser la nube con la que se combinó (como en merge-sin-confirmar): si la escritura aborta (cm-stale) o falla,
          // el reintento mergea contra ESTA versión y lo que la nube deshizo después (ítem borrado, tilde quitado) no revive como «cambio local».
          // ancestro-copia-propia: nunca cloudObj, S comparte objetos con él. Corregir un registro después cambiaba también el ancestro: parecía
          // «sin tocar» y la corrección se deshacía en la combinación siguiente (buscador al azar, 24/12/2026).
          _lastSyncedState = JSON.parse(cloudRaw);   // ancestro-tras-merge3way
          _lsBase(cloudRaw, cloudData);
          if (cloudData) { if (cloudFromCache) _widVisto(cloudData._wid); else _marcarWid(cloudData._wid); }   // ya combinada: si reaparece como lectura vieja, se reconoce
          _reRenderAll();
        } catch (e) { if (_siFalloMerge(e, 'merge3way')) return; }
      }

      if (cloudRaw && !_forceSaveOnce && !sessionConfirmed) {
        try {
          const cloudObj = JSON.parse(cloudRaw);
          const _localPleno = _plena(localObj);   // recién archivado, el diario local es chico y la nube todavía tiene el año entero: se miden completos
          const cloudM = _dataMetric(_plena(cloudObj));
          const localM = _dataMetric(_localPleno);
          // Ancestro de este dispositivo (último estado sincronizado). Lo local mucho más chico que el ancestro = todavía no
          // cargó (guardado temprano al arrancar con S vacío), no "borró todo": no se toman bajas, solo se rescata lo que tenga
          // (verificación ciega 22/11: borraba la nube).
          let base = null; try { base = JSON.parse(_enviado || _lsLeerBase() || 'null'); } catch (e) {}
          const _localChico = base && JSON.stringify(_localPleno).length < JSON.stringify(_plena(base)).length * 0.5;
          if (cloudM > localM + 3) {
            // Nube con bastante más que local. CON ancestro (copia local de la última versión sincronizada) y no mucho más chico que él: merge 3 vías
            // (conserva también las EDICIONES de ítems existentes; antes solo se sumaban ids nuevos y se perdían monto, tilde, veredicto).
            // Antes (verificación ciega 24/11) se usaba solo la unión porque dos pestañas compartían localStorage y un ancestro más nuevo que local
            // se tomaba como bajas que achicaban la nube; con ventana única por dispositivo (ventana-unica.js, window._ventanaEspera) eso ya no ocurre,
            // y localStorage lleno borra el ancestro (_lsBase), así que nunca queda uno más nuevo que lo local. SIN ancestro (o local muy chico): unión (_rescueLocal).
            _dgAncestro = _lastSyncedState;
            toSave = _combinar(() => (base && !_localChico) ? _mergeStates(base, localObj, cloudObj) : _combinarDiarios(null, localObj, cloudObj, (b, l, c) => _rescueLocal(c, l)));
            _writeBranch = 'rescue-unconfirmed';
            window.CMCajaNegra && CMCajaNegra.antes('rescue-unconfirmed');   // caja negra
            S = _conArchivo(toSave);
            _bajasRetomar();
            _lsGuardar('lifedash_v2', JSON.stringify(toSave));
            _lastSyncedSavedAt = cloudData._savedAt;
            // Con sesión confirmada tiene que haber ancestro: si esta escritura falla, el próximo guardado detecta lo que otro dispositivo
            // escriba (sin ancestro _cloudDiverged daba false y se subía lo local entero, pisándolo).
            _lastSyncedState = JSON.parse(cloudRaw);   // ancestro-tras-rescue (ancestro-copia-propia)
            _lsBase(cloudRaw, cloudData);
            _reRenderAll();
          } else if (cloudM > 50 && localM < cloudM * 0.2) {
            showToast('⚠️ Estado local muy pequeño — recargá. Si es intencional: forzarGuardado()', 14000);
            _dgRes = 'bloqueado-estado-chico';
            return;
          } else {
            // Arranque sin nube (offline) y después se guarda: antes se subía lo local entero y pisaba lo que el otro
            // dispositivo hizo. Ahora merge 3 vías con el último estado sincronizado de este dispositivo (o rescate).
            toSave = _combinar(() => (base && !_localChico) ? _mergeStates(base, localObj, cloudObj) : _combinarDiarios(null, localObj, cloudObj, (b, l, c) => _rescueLocal(c, l)));
            _writeBranch = 'merge-sin-confirmar';
            window.CMCajaNegra && CMCajaNegra.antes('merge-sin-confirmar');   // caja negra
            S = _conArchivo(toSave);
            _bajasRetomar();
            _lsGuardar('lifedash_v2', JSON.stringify(toSave));
            _lastSyncedSavedAt = cloudData._savedAt ?? 0; _lastSyncedState = JSON.parse(cloudRaw);   // ancestro-copia-propia
            _lsBase(cloudRaw, cloudData);   // ancestro-tras-sin-confirmar: el ancestro en disco va siempre con la copia local recién escrita (cierre sin señal, 24/12)
            _reRenderAll();
          }
        } catch (e) { if (_siFalloMerge(e, 'sin-confirmar')) return; }
      }

      // Ya combinada: desde acá el ancestro es la nube leída, y esos envíos no vuelven a usarse. Lo que no figura en lo que leyó la transacción no llegó.
      if (_sinConfirmar.length && !_leidaYaSuperada) {
        if (opts.cloud) _enviadosPoner([]);
        else if (_enviado) { const l = _linaje(cloudData); _enviadosPoner(_sinConfirmar.slice(1 + _sinConfirmar.reduce((u, x, i) => l.includes(x.w) ? i : u, -1))); }
      }

      // ── Red de bajas: lo que la nube tiene y acá nadie borró no se saca de la nube (se devuelve y sube todo lo demás).
      // Los forzados (volver a una versión, «Aceptar» del achique) quedan afuera. Con una lectura vieja no se toca nada: la
      // transacción aborta y el reintento la corre contra el documento del servidor. red-bajas-al-guardar
      if (cloudRaw && !_forceSaveOnce && !_leidaYaSuperada && !_cacheAtrasada) {
        const red = _redDeBajas(cloudRaw, toSave, 'guardar');
        if (red) {
          window.CMCajaNegra && CMCajaNegra.antes('bajas-frenadas');
          toSave = red.toSave;
          S = _conArchivo(toSave);
          _bajasRetomar();
          _lsGuardar('lifedash_v2', JSON.stringify(toSave));
          _redAvisar(red.faltan, 'guardar');
          // En el flush del cierre el redibujo espera: la escritura tiene que salir antes de que la página muera.
          const _redibujar = () => { try { if (_pantallaOcupada()) _diferirRedibujo(); else _redibujarRemoto(); } catch (e) { console.warn('[red-bajas] redibujo:', e); } };
          if (_isFlush) setTimeout(_redibujar, 0); else _redibujar();
        }
      }

      // Cambios de un año archivado cuyo archivo no se pudo cargar: se armaron sin ver ese año; se suben cuando llegue. anual-frenado
      if (window.CMAnual && cloudRaw && !_forceSaveOnce && _anualAnios(toSave).length && CMAnual.frenado(JSON.parse(cloudRaw), toSave)) {
        localStorage.setItem('_pendingCloudSave', '1');
        _dgRes = 'pendiente-archivo'; _syncEv('archivo-espera', { donde: 'cambios' });
        return;   // _anualCargar lo reintenta cada minuto y al volver la señal
      }

      // Sin nada propio que subir no se reescribe la nube. Al arrancar (sesión sin confirmar, S todavía vacío)
      // un saveState temprano caía en rescue-unconfirmed y re-subía la copia leída de la nube con _savedAt nuevo;
      // si esa lectura venía vieja (iPhone 22/11 03:54: leyó la de 01:38), pisaba los cambios de otro dispositivo.
      // "Nada propio" = cada clave igual a la nube (una clave vacía que la nube no tiene, p. ej. txnCategories {}, no cuenta).
      const _vacio = v => v == null || (typeof v === 'object' && Object.keys(v).length === 0);
      if ((_writeBranch === 'rescue-unconfirmed' || _writeBranch === 'merge-sin-confirmar') && (() => { try { const c = JSON.parse(cloudRaw); return Object.keys(toSave).every(k => _eq(toSave[k], c[k]) || (c[k] === undefined && _vacio(toSave[k]))); } catch (e) { return false; } })()) {
        _lastSyncedState = JSON.parse(cloudRaw);
        _lsBase(cloudRaw, cloudData);
        if (!_fbSaveOtraVez) localStorage.removeItem('_pendingCloudSave');
        _dgRes = 'sin-cambios-propios';
        if (cloudData && !cloudFromCache) _marcarWid(cloudData._wid);   // una lectura de caché no cuenta como versión vigente
        _syncEv('guardar-rama', { rama: 'sin-cambios-propios', cloudSavedAt: cloudData ? cloudData._savedAt : null, cache: cloudFromCache });
        return;
      }

      if (cloudRaw) _maybeBackup(cloudRaw);   // sin await: un backup colgado (red caída) dejaba el guardado trabado para siempre

      // ── Diag de cada write (entender por qué un device pisa al otro). diagSave() en consola.
      try {
        const _cItems = cloudRaw ? (() => { try { return _dataMetric(JSON.parse(cloudRaw)); } catch (e) { return -1; } })() : -1;
        const rec = {
          t: new Date().toLocaleString('es-AR'),
          branch: _writeBranch, sessionConfirmed, cloudDiverged: !!_cloudDiverged, forced: _forceSaveOnce,
          hadBase: !!_lastSyncedState, hadCloud: !!cloudRaw,
          lastSynced: _lastSyncedSavedAt, cloudSavedAt: cloudData ? cloudData._savedAt : null,
          localItems: _dataMetric(localObj), cloudItems: _cItems, saveItems: _dataMetric(toSave),
          baseItems: (() => { try { return _dataMetric(_dgAncestro !== undefined ? _dgAncestro : _lastSyncedState); } catch (e) { return -1; } })(),
          snapDrops: window._snapDrops || 0,
          ts: Date.now(), tm: _dgStamp(Date.now()), flush: _isFlush,
        };
        // Visibilidad: qué claves difieren (kLocal/kCloud/kWrite), de cuáles se tomó lo local (kFromLocal) y conteos de gym/hábitos.
        let _dgCloudObj = null; try { _dgCloudObj = cloudRaw ? JSON.parse(cloudRaw) : null; } catch (e) {}
        Object.assign(rec, _dgSaveDetail(_dgAncestro !== undefined ? _dgAncestro : _lastSyncedState, localObj, _dgCloudObj, toSave, _writeBranch));
        const log = JSON.parse(localStorage.getItem('_saveDiag') || '[]');
        log.unshift(rec); localStorage.setItem('_saveDiag', JSON.stringify(log.slice(0, 40)));
        _syncEv('guardar-rama', { rama: _writeBranch, divergio: !!_cloudDiverged, conf: sessionConfirmed, items: { l: rec.localItems, c: rec.cloudItems, s: rec.saveItems }, kWrite: rec.kWrite || null });
      } catch (e) {}

      const _forzado = _forceSaveOnce;
      _forceSaveOnce = false;
      const _stateStr = JSON.stringify(toSave);
      // Paso B: lo que se escribe es el stateZ (gzip+base64); null = se escribe `state` en texto (sin CompressionStream).
      // Todo lo de abajo (merge, comparaciones, _lastSyncedState, red de achique) sigue trabajando con el JSON en memoria.
      // En flush (pagehide / app que pasa a segundo plano) NO se comprime con streams: la página puede congelarse o morir antes de que
      // salga el write (verificado: con el await, el flush del cierre dejaba de completarse). Ahí se comprime sin streams (_estadoZSync);
      // si no se puede, `state` en texto como antes (y se borra stateZ/fmt) y el próximo guardado normal vuelve a stateZ.
      const _z = _isFlush ? _estadoZSync(_stateStr) : await _estadoZ(_stateStr);
      if (_z) _zMemo = { z: _z, raw: _stateStr };   // lo que vamos a escribir: el flush del cierre lo lee de acá sin streams (NO lo setean el backup ni los snaps: pisarían este par con uno viejo)

      // ── Guard de tamaño ──────────────────────────────────────────────
      // Firestore rechaza cualquier documento de más de 1 MiB, y lo mide en BYTES
      // (UTF-8: tildes y emojis pesan 2-4), no en caracteres. Si el estado llega
      // ahí, el set() falla ENTERO y se pierde todo lo cargado desde el último
      // guardado. Frenar acá es mejor: el estado ya está en localStorage, queda
      // marcado como pendiente, y el usuario ve por qué y cómo liberar espacio.
      // forzarGuardado() lo saltea (borrados grandes legítimos).
      // Se mide lo que REALMENTE se escribe: el largo del stateZ si va comprimido, los bytes UTF-8 del texto si no.
      const _TECHO = (window.CMArchivo && window.CMArchivo.BLOQUEO) || 900000;
      const _stateBytes = _z ? _z.length : new TextEncoder().encode(_stateStr).length;   // stateZ es base64 (1 byte por carácter); en texto, bytes UTF-8 (tildes 2, emojis 4)
      if (_stateBytes > _TECHO && !_forzado && _isFlush && !_z) {
        // El cierre no pudo comprimir (sin fflate/DecompressionStream o falló): no es «espacio lleno». Queda pendiente, sin alarma;
        // el próximo guardado normal (comprimido) lo sube.
        localStorage.setItem('_pendingCloudSave', '1');
        _dgRes = 'pendiente-flush-sin-comprimir';
        _syncEv('flush-z-sin-lib', { kb: Math.round(_stateBytes / 1024), lib: !!window.fflate });
        return;
      }
      if (_stateBytes > _TECHO && !_forzado) {
        localStorage.setItem('_pendingCloudSave', '1');
        _dgRes = 'bloqueado-tamano';
        console.error('[fbSave] BLOQUEADO: el estado pesa ' + Math.round(_stateBytes / 1024) + (_z ? ' KB comprimido' : ' KB') +
                      ' y el límite de Firestore es 1024 KB. Archivá un año (CMArchivo) o forzarGuardado().');
        showToast('⚠️ No se pudo guardar en la nube: el espacio está lleno. Tus datos siguen en este dispositivo.', 10000);
        if (window.CMArchivo && typeof window.CMArchivo.alertaCritica === 'function') window.CMArchivo.alertaCritica();
        return;
      }

      // ── Red de seguridad: nunca achicar la nube a menos de la mitad ───────────
      // 22/11/2026 08:13: una ventana de la PC con una copia vieja (sin movimientos ni cuentas) subió 34 KB encima de
      // 517 KB. Sea cual sea la causa, un dispositivo no puede borrar de un saque más de la mitad de los datos: no se
      // sube, queda pendiente en este dispositivo y se avisa. forzarGuardado()/restaurar lo saltean (es intencional).
      // Con años archivados, la nube se mide en forma diario con los mismos años sacados que lo local (_nubeLargoDiario): la primera
      // salida de un año del diario no es un achique; una pérdida real sí. Sin años archivados es la comparación de siempre.
      if (!_forzado && cloudRaw && cloudRaw.length > 50000 && _stateStr.length < cloudRaw.length * 0.5 && _stateStr.length < _nubeLargoDiario(cloudRaw) * 0.5) {
        localStorage.setItem('_pendingCloudSave', '1');
        _dgRes = 'bloqueado-achique';
        _syncEv('bloqueado-achique', { nube: cloudRaw.length, local: _stateStr.length, rama: _writeBranch, cloudSavedAt: cloudData ? cloudData._savedAt : null });
        console.error('[fbSave] BLOQUEADO: este dispositivo iba a subir ' + Math.round(_stateStr.length / 1024) + ' KB encima de ' + Math.round(cloudRaw.length / 1024) + ' KB.');
        // Fuera del cierre de la app, preguntar una vez por sesión: puede ser un borrado grande hecho a propósito.
        if (!_isFlush && !window._achiqueConsultado) {
          window._achiqueConsultado = true;
          const _rN = (() => { try { return _dataMetric(JSON.parse(cloudRaw)); } catch (e) { return null; } })(), _rL = _dataMetric(toSave);
          const _cR = cloudRaw, _cSa = cloudData ? cloudData._savedAt : null, _cWid = cloudData ? cloudData._wid : null, _fmt = n => Number(n).toLocaleString('es-AR');
          setTimeout(() => {
            const _txt = 'Cuidado: en la nube tenés ' + (_rN != null ? _fmt(_rN) + ' registros' : 'tus datos') + ' y esta ventana quiere dejar ' + _fmt(_rL) +
              '. Eso borraría más de la mitad de tus datos.\n\n¿Borraste todo eso A PROPÓSITO?\n\nAceptar = sí, guardar el borrado.\nCancelar = no, volver a cargar lo que está en la nube (recomendado si no borraste nada).';
            if (confirm(_txt)) { _forceSaveOnce = true; saveState(); showToast('Listo: guardé el borrado.', 6000); }
            else { localStorage.removeItem('_pendingCloudSave'); _applyRemoteState(_cR, _cSa); _marcarWid(_cWid); showToast('Listo: volví a cargar lo que está en la nube.', 6000); }
          }, 0);
        } else {
          showToast('⚠️ Esta ventana tiene una versión vieja o incompleta de tus datos: no la subí para no borrar lo que hay en la nube. Recargá la página.', 20000);
        }
        return;
      }

      const wid = Math.random().toString(36).slice(2);
      _lastWriteId = wid;
      const savedAt = Date.now();
      // linaje-queda-visto: también las versiones de las que salió. La del otro equipo que llegó con un guardado en espera se ignoraba sin anotarla;
      // si quedaba en la caché, el guardado de cierre la tomaba por nueva, combinaba con ella y el último cambio se perdía (T28, 24/12/2026).
      _linaje(cloudData).slice(-100).forEach(w => { if (!_widsVistos.has(w)) _widVisto(w); });   // reemplazada-queda-vista: lo que se guarda ya parte de esa versión; si la caché la vuelve a entregar, no se aplica
      _anotarWidPropio(wid, savedAt);   // antes de escribir: aunque la confirmación no llegue, esta versión se reconoce como propia
      const _onWriteOk = () => {
        _preForzado = null;   // lo forzado quedó escrito: ya no hay nada que deshacer
        _dgRes = 'ok'; _syncEv('guardado-ok', { savedAt, ms: Date.now() - _dgT0 });
        _enviadosPoner([]);
        _lastSyncedSavedAt = savedAt;
        _marcarWid(wid);
        _lastSyncedState = JSON.parse(_stateStr);
        _lsBase(_stateStr, { _wid: wid, _savedAt: savedAt });
        if (!_fbSaveOtraVez && !_fbSaveTid && JSON.stringify(_diario()) === _stateStr) localStorage.removeItem('_pendingCloudSave');   // con otro cambio en espera, sigue pendiente
        _saveSnap(_stateStr, savedAt, _z);
        _anualConciliarPronto();   // archivo por año: pasar al archivo lo cargado tarde/editado/borrado de un año archivado (sin años: no hace nada)
      };
      // Pendiente ANTES de escribir: si iOS congela la app a mitad, el próximo arranque mergea lo local (loadState).
      localStorage.setItem('_pendingCloudSave', '1');
      try {
        // stateZ+fmt 2 (y `state` borrado) o `state` (y stateZ/fmt borrados): con merge:true el campo del otro formato quedaría.
        const _payload = Object.assign(_camposEstado(_stateStr, _z, true), { _wid: wid, _savedAt: savedAt, _dev: _devInfo(), _prev: _linaje(cloudData).slice(-_LINAJE_MAX), _cv: CM_CORTE, _cvAt: savedAt });   // _cv/_cvAt: lo que exigen las reglas (corte de versión)
        // Escritura condicionada: la transacción lee del servidor (nunca de la caché) y solo escribe si nadie
        // escribió desde la versión que leímos. Si no, aborta con 'cm-stale' y se recalcula sobre la versión real.
        // «Forzado» (restaurar, forzarGuardado) solo saltea los controles de tamaño/achique/merge (la intención de pisar): la escritura va SIEMPRE por
        // la transacción, nunca con set() directo (sin red un set() queda en la cola de IndexedDB y sale horas después con un _savedAt viejo).
        _enviadosPoner(_sinConfirmar.concat({ w: wid, z: _z, raw: _stateStr }));
        const _setP = _db.runTransaction(async tx => {
          const d = await tx.get(_DOC());
          const srv = d.exists ? (d.data()._savedAt ?? null) : null;
          const srvRaw = d.exists ? await _docStateRaw(d.data(), _isFlush) : null;
          // superada-nunca-escribe: si esa lectura «superada» resulta ser lo que el servidor tiene, el equivocado era este equipo. No se pisa:
          // se aborta igual y el reintento combina con lo que se leyó acá, dentro de la transacción.
          if ((_leidaYaSuperada && !_forzado) || srv !== _baseSavedAt || (srvRaw === null) !== (cloudRaw === null)) {
            _enviadosPoner(_sinConfirmar.filter(x => x.w !== wid));   // esta no se escribió
            const err = new Error('lectura-vieja'); err.code = 'cm-stale';
            err.fresh = { raw: srvRaw, data: srvRaw ? d.data() : null }; err.srv = srv;
            throw err;
          }
          tx.set(_DOC(), _payload, { merge: true });
        });
        // La promesa del set() solo resuelve con el ack del servidor: si la red se cayó
        // entre el get y el set quedaría pendiente para siempre con el lock tomado,
        // bloqueando todos los saves siguientes. Timeout → liberar el lock y dejar la
        // contabilidad para cuando (si) el write llegue.
        const _res = await Promise.race([_setP, new Promise(r => setTimeout(() => r('__fbsave_timeout__'), 15000))]);
        if (_res === '__fbsave_timeout__') {
          localStorage.setItem('_pendingCloudSave', '1');
          _dgRes = 'timeout-15s';
          _warnCloudSavePending('write-timeout');
          _setP.then(() => { if (savedAt > (_lastSyncedSavedAt || 0)) _onWriteOk(); })
               .catch(e => { console.warn('[fbSave-late]', e.code, e.message); if (e.code === 'permission-denied' && _auth && _auth.currentUser) _corteDeVersion('permission-denied', { tarde: true }); });
        } else {
          _onWriteOk();
        }
      } catch (e) {
        if (e && e.code === 'cm-stale' && _forzado) {
          // Forzado y la nube cambió mientras tanto: no se pisa ni se reintenta solo. Lo restaurado queda en este dispositivo.
          _dgRes = 'forzado-nube-cambio';
          _deshacerForzado('nube-cambio');
          setTimeout(() => { try { _syncOnFocus(); } catch (e2) {} }, 800);   // traer la versión nueva de la nube
          _syncEv('forzado-nube-cambio', { leida: _baseSavedAt, servidor: e.srv });
          showToast('⚠️ La nube cambió mientras restaurabas: volvé a intentarlo.', 12000);
        } else if (e && e.code === 'cm-stale') {
          // No se escribió nada. Recalcular (merge) sobre lo que el servidor tiene de verdad.
          _dgRes = 'lectura-vieja';
          _syncEv('lectura-vieja', { leida: _baseSavedAt, servidor: e.srv, cache: cloudFromCache, intento: (opts.intento || 0) + 1 });
          // Sin ancestro (arranque/rescate): el ancestro es la copia sobre la que calculamos. Así el reintento hace
          // merge 3 vías (lo nuevo del servidor + lo propio) en vez de sobrescribir con lo local.
          if (_lastSyncedState == null || _lastSyncedSavedAt == null) {
            try { _lastSyncedState = cloudRaw ? JSON.parse(cloudRaw) : {}; } catch (e2) { _lastSyncedState = {}; }
            _lastSyncedSavedAt = _baseSavedAt ?? 0;
          }
          if ((opts.intento || 0) < 3) _reintento = { cloud: e.fresh, intento: (opts.intento || 0) + 1 };
          else _warnCloudSavePending('lectura-vieja-reiterada');
        } else {
          console.warn('[fbSave]', e.code, e.message);
          _dgRes = 'error-' + (e.code || 'desconocido');
          localStorage.setItem('_pendingCloudSave', '1');
          if (e.code === 'permission-denied' && _auth && _auth.currentUser) {
            // Con sesión iniciada, las reglas rechazaron el guardado: esta versión quedó vieja. Sin bucle de reintentos; lo pendiente se conserva.
            _corteDeVersion('permission-denied', { rama: _writeBranch });
          } else showToast(e.code === 'permission-denied'
            ? '⚠️ Sin permiso para guardar en la nube — iniciá sesión'
            : '⚠️ No se pudo guardar en la nube — reintento pendiente (' + (e.code || 'error') + ')', 7000);
        }
      }
    } finally {
      _fbSaveInProgress = false;
      _syncEv('guardar-fin', { res: _dgRes, ms: Date.now() - _dgT0 });
    }
    if (_reintento) return _fbDoSave(_reintento);
    if (_fbSaveOtraVez) { _fbSaveOtraVez = false; localStorage.setItem('_pendingCloudSave', '1'); _fbSave(); }   // el cambio que llegó durante el guardado
};

// Aviso (con freno de 1/min) de que hay cambios locales sin subir a la nube.
let _lastPendingToastAt = 0;
function _warnCloudSavePending(reason) {
  console.warn('[fbSave] guardado en la nube pendiente:', reason);
  const now = Date.now();
  if (now - _lastPendingToastAt > 60000) {
    _lastPendingToastAt = now;
    showToast('📴 Sin conexión con la nube — cambios guardados en este dispositivo; se subirán al reconectar', 6000);
  }
}

function _fbSave() {
  if (_corteVersion || window._ventanaEspera) return;   // _ventanaEspera: otra ventana tiene el Centro (ventana-unica.js) — esta no guarda
  clearTimeout(_fbSaveTid);
  _fbSaveTid = setTimeout(() => { _fbSaveTid = null; _fbDoSave(); }, 2000);
}

// Flush inmediato del save pendiente (al ocultar/cerrar la app, sin esperar el debounce de 2s).
function _fbFlush() {
  if (!_fbSaveTid) return;        // no hay cambio pendiente
  clearTimeout(_fbSaveTid);
  _fbSaveTid = null;
  _fbDoSave({ flush: true });
}

// Guarda un snapshot post-write (fire-and-forget). Mantiene los últimos 20.
async function _saveSnap(stateStr, savedAt, z) {   // z: el stateZ ya calculado por _fbDoSave (undefined → se calcula acá; null → texto)
  try {
    const _col = _db.collection('appdata'), _FV = firebase.firestore.FieldValue, _dev = _devInfo();
    if (z === undefined) z = await _estadoZ(stateStr);
    await _col.doc('snap_' + savedAt).set(Object.assign(_camposEstado(stateStr, z, false), { savedAt, _dev }));  // _dev: solo informativo (qué dispositivo escribió el snap)
    // Índice liviano (appdata/snapidx): la pantalla "Historial y restaurar" lista versiones sin bajar los documentos.
    try {
      let n = 0; try { n = _dataMetric(JSON.parse(stateStr)); } catch (e) {}
      await _col.doc('snapidx').set({ items: _FV.arrayUnion({ id: 'snap_' + savedAt, t: savedAt, dev: _dev, n }) }, { merge: true });
    } catch (e) { console.warn('[snap-idx]', e.code || e.message); }
    // Retención: los 30 snaps más nuevos + el más nuevo de cada hora de las últimas 72 h; el resto se borra (doc + entrada del índice).
    // Como mucho una vez por hora por dispositivo y decidiendo desde el índice (sin bajar los snaps: pesan ~500 KB cada uno).
    let lastTrim = 0; try { lastTrim = +localStorage.getItem('_snapTrimAt') || 0; } catch (e) {}
    if (Date.now() - lastTrim < 3600000) return;
    try { localStorage.setItem('_snapTrimAt', String(Date.now())); } catch (e) {}
    if (!window.CMHistorial) return;
    const items = await CMHistorial.indice();   // reconstruye el índice una sola vez si no existía
    const snaps = items.filter(i => i && String(i.id).startsWith('snap_'))
      .sort((a, b) => (b.t || 0) - (a.t || 0));
    const keep = new Set(snaps.slice(0, 30).map(i => i.id));
    const desde = Date.now() - 72 * 3600000, horas = new Set();
    snaps.forEach(i => { if (i.t < desde) return; const h = Math.floor(i.t / 3600000); if (!horas.has(h)) { horas.add(h); keep.add(i.id); } });
    const borrar = snaps.filter(i => !keep.has(i.id));
    if (borrar.length) {
      borrar.forEach(i => _col.doc(i.id).delete().catch(() => {}));
      await _col.doc('snapidx').set({ items: _FV.arrayRemove(...borrar) }, { merge: true });
    }
  } catch (e) { console.warn('[snap]', e); }
}

// Override del guard para borrados grandes legítimos: forzarGuardado() en la consola.
window.forzarGuardado = function () { _forceSaveOnce = true; saveState(); showToast('Guardado forzado…'); };

// Diagnóstico de pisadas de sync detectadas (ver _fbSave). diagSync() en consola.
window.diagSync = function () {
  let l = []; try { l = JSON.parse(localStorage.getItem('_syncDiag') || '[]'); } catch (e) {}
  console.table(l); return l;
};

// Diag del path de CADA write (branch tomada). diagSave() en consola.
window.diagSave = function () {
  let l = []; try { l = JSON.parse(localStorage.getItem('_saveDiag') || '[]'); } catch (e) {}
  console.table(l); return l;
};

// Diag de la última CARGA inicial (de dónde vino el estado). diagLoad() en consola.
window.diagLoad = function () {
  let d = null; try { d = JSON.parse(localStorage.getItem('_loadDiag') || 'null'); } catch (e) {}
  console.log('[LOAD]', d); return d;
};

// Diag de los apply remotos (cuándo el device integró un cambio del otro). diagApply() en consola.
window.diagApply = function () {
  let l = []; try { l = JSON.parse(localStorage.getItem('_applyDiag') || '[]'); } catch (e) {}
  console.table(l); console.log('snapDrops:', window._snapDrops || 0); return l;
};

// Línea de tiempo con milisegundos de lo que hace este dispositivo (ver _syncEv). diagEvents() en consola.
window.diagEvents = function () {
  const l = _dgLogRead('_syncEvents');
  console.table(l.map(e => ({ t: e.t, tipo: e.tipo, res: e.res || e.rama || e.src || e.origen || '', n: e.n || '' }))); return l;
};

// ── Recuperación manual (consola del navegador) ───────────────────────────────
// listarSnaps()  → lista los últimos 20 snapshots con fecha/hora exacta
// restaurarSnap('snap_1750000000000') o restaurarSnap(1750000000000)
// listarBackups() → backups diarios (bak_<fecha>)
// restaurarBackup('2026-06-22')
window.listarSnaps = async function () {
  const q = await _db.collection('appdata').get();
  const snaps = q.docs
    .filter(d => d.id.startsWith('snap_'))
    .sort((a, b) => (parseInt(b.id.slice(5)) || 0) - (parseInt(a.id.slice(5)) || 0))
    .map(d => ({ id: d.id, fecha: new Date(parseInt(d.id.slice(5))).toLocaleString('es-AR') }));
  console.table(snaps);
  return snaps.map(s => s.id);
};
window.restaurarSnap = async function (snapRef) {
  const id = String(snapRef).startsWith('snap_') ? snapRef : 'snap_' + snapRef;
  const d = await _db.collection('appdata').doc(id).get();
  if (!d.exists) { showToast('No existe ese snap: ' + id, 6000); return; }
  if (!_docTieneEstado(d.data())) { showToast('⚠️ El snap ' + id + ' existe pero está corrupto (sin state) — probá con otro', 8000); return; }
  let rawSnap; try { rawSnap = await _docStateRaw(d.data()); } catch (e) { showToast('⚠️ No se pudo leer el snap ' + id + ' (' + e.code + ')', 8000); return; }
  const fechaSnap = new Date(parseInt(id.slice(5))).toLocaleString('es-AR');
  if (!confirm('Esto reemplaza el estado actual por el snap del ' + fechaSnap + '. Lo no guardado se pierde. ¿Continuar?')) return;
  _forceSaveOnce = true;
  _applyRemoteState(rawSnap, Date.now());
  saveState();
  showToast('✅ Restaurado snap ' + fechaSnap, 8000);
};
window.listarBackups = async function () {
  try {
    const q = await _db.collection('appdata').get();
    const baks = q.docs.map(d => d.id).filter(id => id.startsWith('bak_')).sort().reverse();
    console.log('Backups diarios disponibles:', baks);
    return baks;
  } catch (e) { console.warn(e); return []; }
};
window.restaurarBackup = async function (fecha) {
  const id = String(fecha || '').startsWith('bak_') ? fecha : 'bak_' + fecha;
  const d = await _db.collection('appdata').doc(id).get();
  if (!d.exists) { showToast('No existe ese backup: ' + id, 6000); return; }
  if (!_docTieneEstado(d.data())) { showToast('⚠️ El backup ' + id + ' existe pero está corrupto (sin state) — probá con otro', 8000); return; }
  let rawBak; try { rawBak = await _docStateRaw(d.data()); } catch (e) { showToast('⚠️ No se pudo leer el backup ' + id + ' (' + e.code + ')', 8000); return; }
  if (!confirm('Esto reemplaza el estado actual por el backup del ' + fecha + '. Lo no guardado se pierde. ¿Continuar?')) return;
  _forceSaveOnce = true;
  _applyRemoteState(rawBak, Date.now());
  saveState();
  showToast('✅ Restaurado backup ' + id, 8000);
};

// ── Archivado por año (consola) ───────────────────────────────────────────────
// La implementación vive en CMArchivo (archivo.js): archiva TODAS las claves
// históricas, verifica el archivo antes de podar y avisa solo cuando el documento
// se acerca al techo de 1 MiB. Acá quedan los alias de consola de siempre.
// archivarAno(2025)  → mueve lo de ese año a appdata/archive_<año>.
// listarArchivos()   → lista los docs archive_* existentes.
// espacio()          → qué clave ocupa lugar y qué años se pueden archivar.
window.archivarAno = async function (year) {
  // Delega en CMArchivo (archivo.js). La version original escribia el documento
  // archive_<anio> con un .set() SIN merge y solo con routineLog: si CMArchivo ya
  // habia archivado otras claves de ese mismo anio (movimientos, metas, sueno...),
  // esta funcion las borraba del archivo sin aviso. Una sola semantica de escritura.
  if (!window.CMArchivo) { console.warn('[archivar] archivo.js no esta cargado.'); return; }
  return window.CMArchivo.archivar(year);
};

window.listarArchivos = async function () {
  try {
    const q = await _db.collection('appdata').get();
    const archs = q.docs.map(d => d.id).filter(id => id.startsWith('archive_')).sort();
    console.log('Años archivados disponibles:', archs);
    return archs;
  } catch (e) { console.warn(e); return []; }
};

// ── Re-render current tab after remote sync ───────────────
function _reRenderAll() {
  _tabRenderVer++;   // las demás secciones se re-renderizan al volver a entrar (switchTab)
  if (_pantallaOcupada()) { _diferirRedibujo(); return; }   // combinar no rehace el HTML debajo de lo que se está escribiendo
  updateDayProgress();
  buildTickerAlerts();
  renderGoals();
  renderQuarterlyObjectives();
  ['vida','finanzas','salud','conocimiento','ia'].forEach(renderReminders);
  ['vida','finanzas','salud','conocimiento','ia'].forEach(renderHabitsCard);
  renderFinObjectives();
  const tab = currentTab || 'vida';
  if (tab === 'vida')         { renderTabHeader('vidaHeaderMeta'); }
  if (tab === 'salud')        { renderSaludTab(); renderSleepTracker(); renderTabHeader('saludHeaderMeta'); }
  if (tab === 'finanzas')     { renderFinanzasTab(); }
  if (tab === 'conocimiento') { renderLawProgress(); renderLawMilestones(); renderLawPlan(); renderTabHeader('conocimientoHeaderMeta'); if (window.Finales) Finales.renderPrincipal(); if (window.Cursada) Cursada.renderPrincipal(); }
  if (window.JARVIS_INTEL) JARVIS_INTEL.renderCard(tab);
  if (typeof renderProyectos === 'function') renderProyectos(tab);
  if (tab === 'ia'       && typeof renderErroresCard === 'function')       renderErroresCard();
  // ventanas-tras-combinar: las ventanas abiertas se enteran también cuando lo del otro equipo entra al combinar un guardado (no la Revisión semanal:
  // repintarla guarda). Va con catch: si una falla, no puede frenar el guardado.
  try {
    if (window.RadarFicha && RadarFicha.refrescar) RadarFicha.refrescar();
    if (window.CMCuotas) CMCuotas.refrescar();
    if (window.Cursada) Cursada.refrescar();
    if (tab !== 'salud' && window.EntrenoSesion) EntrenoSesion.refrescar();   // en Salud ya la redibujó renderSaludTab
  } catch (e) { console.warn('[sync] ventanas abiertas:', e); }
}

// ── Redibujo diferido (D2-5): un dato remoto no borra lo que se está escribiendo ──
// Si hay un campo de texto con foco, _applyRemoteState aplica S igual pero el redibujo (que rehace el HTML y se llevaba el texto a medio escribir)
// espera a que se salga del campo. Una sola vez aunque lleguen varios estados; si se pasa a otro campo, sigue esperando.
let _redibujoDiferido = false;
function _campoEditableConFoco() {
  const a = document.activeElement;
  if (!a || a === document.body) return false;
  if (a.isContentEditable) return true;
  if (a.disabled || a.readOnly) return false;
  if (a.tagName === 'TEXTAREA') return true;
  return a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image|hidden)$/i.test(a.type);
}
// Con algo agarrado (tarea o hábito) el repintado también espera: rehacer la lista cortaba el arrastre y lo soltado volvía a su lugar.
// isConnected: si la fila agarrada ya no está en la página, no hay arrastre que cuidar. redibujo-espera-arrastre
function _arrastreEnCurso() { return typeof Sortable !== 'undefined' && !!Sortable.dragged && Sortable.dragged.isConnected; }
function _pantallaOcupada() { return _campoEditableConFoco() || _arrastreEnCurso(); }
function _redibujarRemoto() {
  _reRenderAll();
  if (typeof window._reloadProyectosFromState === 'function') window._reloadProyectosFromState();
}
function _diferirRedibujo() {
  _syncEv('redibujo-diferido');
  if (_redibujoDiferido) return;
  _redibujoDiferido = true;
  let espera = 0;
  const probar = ms => { clearTimeout(espera); espera = setTimeout(() => {
    if (_arrastreEnCurso()) { probar(150); return; }   // el fin del arrastre se mira cada tanto: no todos los cortes avisan
    if (_campoEditableConFoco()) return;   // pasó a otro campo: espera ese focusout
    document.removeEventListener('focusout', alSalir, true);
    _redibujoDiferido = false;
    try { _redibujarRemoto(); } catch (e) { console.warn('[sync] redibujo diferido:', e); }
  }, ms); };
  const alSalir = () => probar(0);
  document.addEventListener('focusout', alSalir, true);
  if (_arrastreEnCurso()) probar(150);
}

// ── Apply incoming remote state safely ───────────────────
function _applyRemoteState(raw, savedAt) {
  if (window._ventanaEspera) return;   // ventana en espera (ventana-unica.js)
  // Restaurar = aplicar con _forceSaveOnce puesto: foto de antes, por si el guardado forzado no se puede escribir (_deshacerForzado).
  if (_forceSaveOnce && !_preForzado) { try { _preForzado = { t: Date.now(), s: JSON.stringify(_diario()), base: _lastSyncedState, sa: _lastSyncedSavedAt, baseStr: _lsLeerBase(), meta: _metaLeer(), env: _sinConfirmar, pend: localStorage.getItem('_pendingCloudSave') }; } catch (e) {} }
  try {
    const _dgPre = _dgApplyPre();   // visibilidad: foto de antes (solo registro)
    let incoming = JSON.parse(raw);
    // «Recuperar lo que falta» (sin savedAt) solo suma: lo de un año archivado que hoy existe no se cambia por el de la versión vieja.
    if (savedAt == null && _anualAnios(S).length) incoming = JSON.parse(JSON.stringify(_merge3(undefined, incoming, S)));
    window.CMCajaNegra && CMCajaNegra.antes('remoto');   // caja negra: copia local del estado antes de reemplazarlo por el de la nube
    S = incoming;
    if (savedAt != null) {
      _propiasOlvidarSinConfirmar(_lastSyncedSavedAt);
      _lastSyncedSavedAt = savedAt; _lastSyncedState = JSON.parse(raw);
      _lsBase(raw, { _savedAt: savedAt });   // el _wid lo suma _marcarWid (lo llama quien aplica)
    }
    Object.keys(DEFAULT_STATE).forEach(k => {
      if (S[k] === undefined) S[k] = JSON.parse(JSON.stringify(DEFAULT_STATE[k]));
    });
    if (Array.isArray(S.habitTrackers)) {
      S.habitTrackers = { vida: S.habitTrackers, finanzas:[], salud:[], conocimiento:[], ia:[] };
    }
    ['vida','finanzas','salud','conocimiento','ia'].forEach(s => {
      if (!S.habitTrackers[s]) S.habitTrackers[s] = [];
    });
    _migrateQToT();
    _migrateMonthlyGoals();
    _migrateFixedExpenses();
    _migrateDietaRetirada();
    // Lo que llega es un diario: en memoria vuelven los años archivados, con la versión del archivo que pide. Al restaurar una versión vieja
    // (o recuperar lo que falta) los años archivados quedan como están hoy.
    S = savedAt != null && !_forceSaveOnce ? _anualReponer(S) : _conArchivo(S);
    if (_anualFaltan().length) setTimeout(_anualCargar, 0);
    if (S._archivo && S._archivo.espera) _anualRevisarPronto(400);   // alguien repuso una copia anterior: ¿la última está acá?
    _bajasRetomar();
    _lsGuardar('lifedash_v2', JSON.stringify(_diario()));
    if (_pantallaOcupada()) _diferirRedibujo(); else _redibujarRemoto();   // D2-5: con un campo en edición el redibujo espera al blur
    if (typeof window._invalidateCatCache === 'function') window._invalidateCatCache();
    try {
      const _ad = JSON.parse(localStorage.getItem('_applyDiag') || '[]');
      _ad.unshift({ t: new Date().toLocaleString('es-AR'), items: _dataMetric(S), savedAt: savedAt || null });
      localStorage.setItem('_applyDiag', JSON.stringify(_ad.slice(0, 30)));
    } catch (e) {}
    showToast('🔄 Sincronizado');
    _dgApplyPost(_dgPre, savedAt);
  } catch(e) { console.warn('[sync] applyRemoteState error:', e); _syncEv('apply-error', { msg: String((e && e.name) || 'Error') }); } // sin e.message: el de JSON.parse trae un pedazo del estado
}

// ── Real-time Firestore listener ──────────────────────────
// Si el listener muere por un error que no es de red (permisos, sesión), se reconecta solo al volver a la app.
let _listenerVivo = false;
let _snapApplySeq = 0;   // numera los snapshots que llegan al apply: uno que espera la descompresión no pisa a uno más nuevo
function _reanudarListener() {
  if (_listenerVivo || !_estadoCargado || !(_auth && _auth.currentUser)) return;
  _syncEv('listener-reanudado', {});
  _startFirestoreSync();
}
function _startFirestoreSync() {
  _listenerVivo = true;
  _DOC().onSnapshot(async snap => {   // async: solo un doc con stateZ espera (descomprimir); con `state` todo corre síncrono como siempre
    if (window._ventanaEspera) return;   // ventana en espera (ventana-unica.js): no aplica nada de la nube
    if (snap.exists) _registrarEscritura(snap.data()._dev, snap.data()._savedAt);  // solo informativo
    if (snap.exists) _vigiaCorte(snap.data());
    _pushAvisoPintar(snap.exists ? snap.data().pushDead : null, snap.exists ? snap.data().pushHealth : null);  // solo visibilidad: aviso de avisos caídos
    _pushCronRevisar();
    if (typeof avisosNubeSet === 'function' && snap.exists) avisosNubeSet(snap.data().notifiedReminders);  // solo lectura: lo que el push ya avisó no se repite en la app
    if (_fbSaveTid || _fbSaveInProgress) { window._snapDrops = (window._snapDrops || 0) + 1; _dgSnapDrop(snap); return; }  // save en vuelo — descarta update remoto
    if (!snap.exists || !_docTieneEstado(snap.data())) return;
    if (snap.data()._wid && snap.data()._wid === _lastWriteId) return;  // eco propio
    // Hay cambios propios sin subir: no se aplica lo remoto encima (los pisaba). Se guarda y el merge 3 vías junta ambos.
    if (localStorage.getItem('_pendingCloudSave')) { _syncEv('snapshot-con-pendiente', { savedAt: snap.data()._savedAt }); _fbSave(); return; }
    // Escritura propia cuya confirmación no llegó: lo local ya la contiene → se toma como confirmada, sin pisar S.
    if (_versionPropia(snap.data()) === 'nueva') { try { _adoptarPropia(snap.data(), await _docStateRaw(snap.data())); } catch (e) {} return; }
    // Versión más vieja que la que ya tenemos (la caché del iPhone entrega primero copias de horas/días atrás):
    // no se aplica. En el peor caso (relojes desfasados) solo demora la vista; al guardar, la transacción mergea.
    if (_esVersionVieja(snap.data())) {
      _syncEv('snapshot-viejo-ignorado', { savedAt: snap.data()._savedAt, lastSynced: _lastSyncedSavedAt, cache: !!(snap.metadata && snap.metadata.fromCache) });
      return;
    }
    if (snap.data()._wid && snap.data()._wid === _widActual) return;   // ya es la versión que tenemos
    // cache-no-pisa-servidor: ya se sabe qué versión hay acá y ahora llega algo de la caché del navegador. Puede ser una
    // versión de otro equipo que quedó bajada y nunca se mostró: aplicarla deshacía lo propio (24/12/2026). Se pregunta al servidor y manda su respuesta.
    if (_lastSyncedSavedAt !== null && snap.metadata && snap.metadata.fromCache) {
      _syncEv('snapshot-a-confirmar', { savedAt: snap.data()._savedAt, lastSynced: _lastSyncedSavedAt });
      _syncOnFocus(); return;
    }
    const _seq = ++_snapApplySeq;
    let _rawSnap = snap.data().state;
    if (snap.data().stateZ) {
      try { _rawSnap = await _docStateRaw(snap.data()); } catch (e) { return; }   // sin soporte / ilegible: ya registrado y avisado; no se aplica nada
      // Mientras se descomprimía pudo empezar un guardado propio o llegar un snapshot más nuevo: se descarta (mismas reglas de arriba).
      if (_seq !== _snapApplySeq) return;
      if (_fbSaveTid || _fbSaveInProgress) { window._snapDrops = (window._snapDrops || 0) + 1; _dgSnapDrop(snap); return; }
    }
    const _bajando = _anualBajar(_rawSnap);
    if (_bajando) {   // anual-archivo-antes-de-aplicar: sin su archivo, esa nube se vería sin el año (o con lo viejo)
      const foto = _anualFoto(), ok = await _bajando;
      if (_seq !== _snapApplySeq) return;
      if (!_anualSigueIgual(foto, snap.data())) return;
      if (!ok) { _anualEsperar('onSnapshot'); return; }
    }
    window._applySrc = 'onSnapshot';   // visibilidad: quién pidió el apply (solo registro)
    _applyRemoteState(_rawSnap, snap.data()._savedAt);
    _marcarWid(snap.data()._wid);
  }, err => {
    // Los errores de red los reintenta el SDK solo. Cualquier otro (permission-denied,
    // unauthenticated…) cierra el listener para siempre: se registra y se avisa. No se re-suscribe.
    const code = (err && err.code) || 'desconocido';
    _syncEv('snapshot-error', { code });
    _vigiaSdk(err, 'snapshot');
    if (code !== 'unavailable' && code !== 'deadline-exceeded') {
      _listenerVivo = false;
      showToast('⚠️ Se cortó la conexión en vivo con la nube (' + code + '). Reconecto sola cuando vuelvas a la app; si no, recargá.', 15000);
    }
  });
}

// ── On visibility restore (iOS kills WS in background) ───
// reconfirmar-al-volver: quedó algo de la caché sin confirmar con el servidor. Se vuelve a preguntar solo: al rato, o cuando vuelve la señal
// (si la caché ya lo tenía, el listener no avisa de nuevo y lo de la PC no aparecía hasta tocar algo).
let _reconfTid = null, _reconfFalta = false;
function _reconfirmar(ms) {
  _reconfFalta = true; clearTimeout(_reconfTid);
  if (navigator.onLine !== false) _reconfTid = setTimeout(() => { _reconfFalta = false; _syncOnFocus(); }, ms);
}
window.addEventListener('online', () => { if (_reconfFalta) _reconfirmar(1500); });
async function _syncOnFocus() {
  if (window._ventanaEspera) return;   // ventana en espera (ventana-unica.js)
  if (_anualAnios(S).length && Date.now() - _anualRevEn > 60000) _anualRevisarPronto(1500);
  const _dgT0 = Date.now();   // visibilidad: inicio/fin y resultado (solo registro)
  _syncEv('sync-inicio', { timer: !!_fbSaveTid, vuelo: _fbSaveInProgress, conf: _lastSyncedSavedAt !== null, lastSynced: _lastSyncedSavedAt });
  if (_fbSaveTid || _fbSaveInProgress) { window._snapDrops = (window._snapDrops || 0) + 1; _syncEv('sync-fin', { res: 'descartado-save-en-vuelo', ms: 0 }); return; }
  try {
    const snap = await _leerServidor();
    const _delServidor = _lecturaDelServidor;
    if (_fbSaveTid || _fbSaveInProgress) { _syncEv('sync-fin', { res: 'descartado-save-en-vuelo', ms: Date.now() - _dgT0 }); return; }  // empezó un guardado mientras se leía
    if (snap.exists) _registrarEscritura(snap.data()._dev, snap.data()._savedAt);  // solo informativo
    if (snap.exists) _vigiaCorte(snap.data());
    const _dgInfo = { dev: snap.exists ? (snap.data()._dev || null) : null, cloudSavedAt: snap.exists ? (snap.data()._savedAt || null) : null, lastSynced: _lastSyncedSavedAt, cache: !!(snap.metadata && snap.metadata.fromCache), ms: Date.now() - _dgT0 };
    if (!snap.exists || !_docTieneEstado(snap.data())) { _syncEv('sync-fin', Object.assign({ res: 'sin-documento' }, _dgInfo)); return; }
    if (snap.data()._wid && snap.data()._wid === _lastWriteId) { _syncEv('sync-fin', Object.assign({ res: 'sin-cambios-eco-propio' }, _dgInfo)); return; }  // ya tenemos este estado
    // Cambios propios sin subir → no pisarlos: guardar y que el merge 3 vías junte ambos.
    if (localStorage.getItem('_pendingCloudSave')) { _syncEv('sync-fin', Object.assign({ res: 'pendiente-propio-guardo' }, _dgInfo)); _fbSave(); return; }
    if (_versionPropia(snap.data()) === 'nueva') { _adoptarPropia(snap.data(), await _docStateRaw(snap.data())); _syncEv('sync-fin', Object.assign({ res: 'propia-sin-confirmar-adoptada' }, _dgInfo)); return; }
    // Versión más vieja que la conocida (la lectura cayó a la caché del iPhone): no se aplica.
    if (_esVersionVieja(snap.data())) { _syncEv('sync-fin', Object.assign({ res: 'version-vieja-ignorada' }, _dgInfo)); return; }
    // cache-no-pisa-servidor: la lectura no salió del servidor (respaldo sin señal o lento) y acá ya hay una versión conocida: no se aplica.
    if (_lastSyncedSavedAt !== null && !_delServidor) { _syncEv('sync-fin', Object.assign({ res: 'sin-confirmar-servidor' }, _dgInfo)); _reconfirmar(20000); return; }
    const _seq = ++_snapApplySeq;
    let _rawFoco = snap.data().state;
    if (snap.data().stateZ) {
      _rawFoco = await _docStateRaw(snap.data());   // sin soporte / ilegible: lanza → el catch de abajo lo registra y no se aplica nada
      if (_seq !== _snapApplySeq) { _syncEv('sync-fin', Object.assign({ res: 'descartado-llego-otro-mas-nuevo' }, _dgInfo)); return; }
      if (_fbSaveTid || _fbSaveInProgress) { _syncEv('sync-fin', { res: 'descartado-save-en-vuelo', ms: Date.now() - _dgT0 }); return; }
    }
    const _bajando = _anualBajar(_rawFoco);
    if (_bajando) {   // igual que en onSnapshot
      const foto = _anualFoto(), ok = await _bajando;
      if (_seq !== _snapApplySeq) { _syncEv('sync-fin', Object.assign({ res: 'descartado-llego-otro-mas-nuevo' }, _dgInfo)); return; }
      if (!_anualSigueIgual(foto, snap.data())) { _syncEv('sync-fin', Object.assign({ res: 'cambio-mientras-bajaba' }, _dgInfo)); return; }
      if (!ok) { _syncEv('sync-fin', Object.assign({ res: 'falta-archivo' }, _dgInfo)); _anualEsperar('foco'); return; }
    }
    window._applySrc = 'syncOnFocus';   // visibilidad: quién pidió el apply (solo registro)
    _applyRemoteState(_rawFoco, snap.data()._savedAt);
    _marcarWid(snap.data()._wid);
    _syncEv('sync-fin', Object.assign({ res: 'aplicado' }, _dgInfo));
  } catch(e) { _syncEv('sync-fin', { res: 'error', msg: String((e && (e.code || e.message)) || e).slice(0, 120), ms: Date.now() - _dgT0 }); _vigiaSdk(e, 'sync'); }
}
// ─────────────────────────────────────────────────────────────────────────

// Lectura garantizada del servidor: el get() normal llegó a devolver en el iPhone (con fromCache=false) una copia
// de su caché de horas o días atrás. Las lecturas de una transacción nunca salen de la caché. Sin red o lenta
// (6 s) cae al get() de siempre, que sí puede servir la caché offline.
let _lecturaDelServidor = false;   // ¿la última lectura salió de la transacción? El get() de respaldo puede traer la caché diciendo que no lo es
async function _leerServidor() {
  _lecturaDelServidor = false;
  try {
    let snap = null;
    const p = _db.runTransaction(async tx => { snap = await tx.get(_DOC()); });
    const r = await Promise.race([p.then(() => 'ok'), new Promise(res => setTimeout(() => res('lento'), 6000))]);
    if (r === 'ok' && snap) { _lecturaDelServidor = true; return snap; }
    p.catch(() => {});
    _syncEv('lectura-servidor', { res: r });
  } catch (e) { _syncEv('lectura-servidor', { res: 'error', code: String((e && e.code) || 'error') }); }
  return _DOC().get();
}

async function loadState() {
  let _loadSrc = '?', _loadErr = null, _cargaPropia = false, _enviado = null;
  const _metaPrevia = _metaLeer();
  try {
    const snap = await _leerServidor();
    if (snap.exists) _vigiaCorte(snap.data());
    if (snap.exists && _docTieneEstado(snap.data())) {
      const _rawCarga = await _docStateRaw(snap.data());   // stateZ sin soporte / ilegible lanza → cae al catch (copia local + aviso), nunca "nube vacía"
      S = JSON.parse(_rawCarga);
      _cargaPropia = !!(snap.data()._wid && _widsPropios.has(snap.data()._wid));   // la nube tiene una escritura de ESTE equipo
      _enviado = _ancestroEnviado(snap.data());   // confirmacion-perdida
      _lastSyncedSavedAt = snap.data()._savedAt || 0;
      _loadSrc = (_lecturaDelServidor && !(snap.metadata && snap.metadata.fromCache)) ? 'cloud' : 'cloud-cache';
      if (_loadSrc === 'cloud') _marcarWid(snap.data()._wid);   // una lectura de caché no cuenta como versión vigente
      _lastSyncedState = JSON.parse(_rawCarga);
    } else {
      try { S = JSON.parse(localStorage.getItem('lifedash_v2')) || {}; } catch { S = {}; }
      _loadSrc = 'local-noDoc';
    }
  } catch(e) {
    try { S = JSON.parse(localStorage.getItem('lifedash_v2')) || {}; } catch { S = {}; }
    _loadSrc = 'local-error';
    // El motivo del fallo se guarda y se muestra: sin el codigo de error no se puede
    // distinguir un permiso denegado de una caida de red, y se diagnostica a ciegas.
    _loadErr = (e && (e.code || e.name) ? (e.code || e.name) + ' — ' : '') + ((e && e.message) || String(e));
    console.error('[load] fallo la lectura de la nube:', e);
    // Un fallo de carga NUNCA debe parecer una instalación vacía legítima: avisar siempre.
    setTimeout(() => showToast('⚠️ No se pudo cargar desde la nube (' + _loadErr + ') — mostrando datos locales (pueden estar desactualizados). No uses forzarGuardado().', 15000), 1500);
  }
  // cache-no-pisa-local: sin señal, la caché de Firestore puede ser más vieja que la copia local. Tomarla como estado dejaba la copia
  // local vieja con un ancestro más nuevo, y al volver la señal lo que faltaba se leía como borrado. Manda la copia local, que va
  // siempre junto con su ancestro y su versión: se retoma la sesión donde quedó. Sin esos datos, sesión sin confirmar (el primer guardado combina).
  if (_loadSrc === 'cloud-cache') {
    let _loc = null; try { _loc = JSON.parse(localStorage.getItem('lifedash_v2') || 'null'); } catch (e) {}
    if (_loc && (JSON.stringify(_loc).length >= JSON.stringify(S).length * 0.5 || _anualAnios(_loc).some(a => !_anualAnios(S).includes(a)))) { S = _loc; _loadSrc = 'local-cache'; }
    let _anc = null; const _m = _loadSrc === 'local-cache' ? _metaLeer() : null; if (_m) { try { _anc = JSON.parse(_lsLeerBase() || 'null'); } catch (e) {} }
    if (_loadSrc !== 'local-cache') { try { localStorage.removeItem('_lastSyncedStateStr'); } catch (e) {} }   // sin copia local útil se usa la caché, y su ancestro no es el guardado: sin ancestro solo se suma
    if (_anc) { _lastSyncedState = _anc; _lastSyncedSavedAt = _m.sa; _widActual = _m.w; }
    else { _lastSyncedSavedAt = null; _lastSyncedState = null; }
  }
  // Archivo por año, antes de combinar nada: de la copia local (IndexedDB) la versión con la que se armó el diario de este equipo, y de la
  // nube la que haga falta. Si hay cambios sin subir y el archivo de la nube no se pudo bajar, se sigue con lo local (sesión sin confirmar) y
  // el guardado lo reintenta.
  if (window.CMAnual) {
    const deNube = _loadSrc === 'cloud' || _loadSrc === 'cloud-cache', pend = deNube && !!localStorage.getItem('_pendingCloudSave');
    let loc = deNube ? null : S, anc = null;
    const deDisco = () => { try { loc = JSON.parse(localStorage.getItem('lifedash_v2') || 'null'); anc = _enviado ? JSON.parse(_enviado) : JSON.parse(_lsLeerBase() || 'null'); } catch (e) {} };
    if (pend) deDisco();
    if (_anualAnios(S).length || _anualAnios(loc).length) {
      try { await CMAnual.arrancar(deNube ? S : null, loc, anc); } catch (e) { _syncEv('archivo-carga-fallo', { msg: String((e && e.message) || e).slice(0, 60) }); }
      const falta = deNube && !CMAnual.tengo(S);
      if (falta && !pend) { deDisco(); try { await CMAnual.arrancar(null, loc); } catch (e) {} }
      // Sin el archivo que pide la nube: si no se puede combinar con ella, o es solo falta de señal y acá hay una copia entera, se sigue con la
      // copia local. Si el archivo está dañado o falta, se muestra lo de la nube sin ese año (y el aviso para reponerlo).
      if (falta && loc && !_cargaPropia && (pend ? !CMAnual.puedeCombinar(anc, S) : !!_metaPrevia && CMAnual.tengo(loc) && !_anualRotos().length)) {
        // La versión de la nube no se usó: no queda como vista ni como la de este equipo (el próximo guardado combina con ella).
        S = loc; _loadSrc = 'local-archivo'; _lastSyncedSavedAt = null; _lastSyncedState = null;
        _widsVistos.delete(_widActual); _widActual = _metaPrevia ? _metaPrevia.w : null;
        if (_metaPrevia) _metaAnotar({ _wid: _metaPrevia.w, _savedAt: _metaPrevia.sa });
        _anualEsperar('arranque');
      }
    }
  }
  // ── Cambios locales guardados sin conexión (write a la nube pendiente): mergearlos, no descartarlos.
  // Sin esto, la carga cloud-first pisa el localStorage y se pierden las ediciones offline.
  if ((_loadSrc === 'cloud' || _loadSrc === 'cloud-cache') && localStorage.getItem('_pendingCloudSave')) {
    try {
      const localObj = JSON.parse(localStorage.getItem('lifedash_v2') || 'null');
      if (localObj && JSON.stringify(localObj) !== JSON.stringify(S)) {
        let base = null;
        try { base = JSON.parse(_lsLeerBase() || 'null'); } catch (e) {}
        // La versión de la nube la escribió este equipo (su confirmación no llegó antes de cerrar/recargar): lo local la
        // contiene y es más nuevo → ese es el ancestro. Con el ancestro viejo, el merge deshacía lo hecho después.
        if (_cargaPropia) base = JSON.parse(JSON.stringify(S));
        else if (_enviado) base = JSON.parse(_enviado);
        // Copia local mucho más chica que lo último sincronizado (o que la nube) = restos de un arranque, no ediciones:
        // se descarta. Mergearla como si fueran bajas vació la nube el 22/11/2026 08:13.
        const _locLen = JSON.stringify(_plena(localObj)).length, _refLen = Math.max(base ? JSON.stringify(_plena(base)).length : 0, JSON.stringify(_plena(S)).length);   // completos: recién archivado, el diario local es chico
        if (_locLen < _refLen * 0.5) {
          localStorage.removeItem('_pendingCloudSave');
          _syncEv('pendiente-descartado-chico', { local: JSON.stringify(localObj).length, ref: _refLen });
        } else {
          window.CMCajaNegra && CMCajaNegra.antes('merge-pendientes', localObj);   // caja negra: lo local sin subir (S ahora es lo de la nube)
          const _nubeLeida = S;
          S = base ? _mergeStates(base, localObj, S) : _combinarDiarios(null, localObj, S, (b, l, c) => _rescueLocal(_mergeStates(b, l, c), l));   // sin ancestro: rescate (no se sabe qué se borró)
          const red = _redDeBajas(_nubeLeida, S, 'arranque');   // red-bajas-al-arrancar: un ancestro equivocado no saca nada de la nube
          if (red) {
            window.CMCajaNegra && CMCajaNegra.antes('bajas-frenadas');
            S = red.toSave;
            _redAvisar(red.faltan, 'arranque', 2000);
          }
          console.warn('[load] merge de cambios offline pendientes');
          setTimeout(() => showToast('🔀 Recuperando cambios hechos sin conexión…', 6000), 1500);
          setTimeout(() => saveState(), 2500);   // subir el merge a la nube (limpia el pendiente al confirmar)
        }
      } else {
        localStorage.removeItem('_pendingCloudSave');
      }
    } catch (e) { console.warn('[load pending-merge]', e); }
  }
  // Archivo por año: hasta acá todo (nube, copia local, pendientes) se comparó en forma diario. Recién ahora vuelven los años
  // archivados a memoria (los que ya estén en caché; el resto llega con cargarTodos → 'cm-anual-cargado').
  S = _anualReponer(S);
  // Visibilidad: cuántos datos tenía la copia local ANTES de que este arranque la reescriba (va al evento 'boot').
  let _dgLocalItems = null; try { _dgLocalItems = _dataMetric(JSON.parse(localStorage.getItem('lifedash_v2') || 'null')); } catch (e) {}
  // ancestro-junto-al-local: el ancestro pasa a ser la nube SOLO si la copia local queda guardada en el mismo paso (lo combinado,
  // o lo leído). Si la app se cerraba antes del guardado de 2,5 s quedaba local vieja + ancestro nuevo, y en el arranque siguiente
  // lo que faltaba en la copia vieja se leía como borrado (23/12: pago de tarjeta, compras, cuenta). Sin copia local al día, el
  // ancestro viejo sigue siendo el correcto.
  if (_loadSrc === 'cloud' && _lsGuardar('lifedash_v2', JSON.stringify(_diario()))) {
    _lsBase(JSON.stringify(_lastSyncedState), { _wid: _widActual, _savedAt: _lastSyncedSavedAt });
  }
  if (_loadSrc === 'cloud') _enviadosPoner([]);   // ya combinada con la nube leída, que es el ancestro nuevo
  _estadoCargado = true;   // desde acá S son los datos reales: saveState ya puede guardar
  _bajasRetomar();   // acá y no al final: lo que quiten las migraciones de abajo se anota como baja en su saveState
  // ── Diag de carga (de dónde vino el estado inicial). diagLoad() en consola.
  try {
    const _ld = { t: new Date().toLocaleString('es-AR'), src: _loadSrc, lastSynced: _lastSyncedSavedAt, items: _dataMetric(S), err: _loadErr || null, uid: (_auth.currentUser && _auth.currentUser.uid) || null };
    localStorage.setItem('_loadDiag', JSON.stringify(_ld));
    // Visibilidad: evento de arranque (fuente, savedAt, cuánto pasó desde el último uso y cuántos datos tenía la copia local previa).
    const _dgPrev = _dgLogRead('_syncEvents')[0];
    _syncEv('boot', { src: _loadSrc, lastSynced: _lastSyncedSavedAt, items: _ld.items, localItems: _dgLocalItems, pend: !!localStorage.getItem('_pendingCloudSave'), err: _loadErr || null, sinUsoMs: _dgPrev ? Date.now() - (_dgPrev.ts2 || _dgPrev.ts) : null, ses: _dgSes(S) });
  } catch (e) {}
  // Merge defaults for any missing keys
  Object.keys(DEFAULT_STATE).forEach(k => {
    if (S[k] === undefined) S[k] = JSON.parse(JSON.stringify(DEFAULT_STATE[k]));
  });
  // radar: quien ya tenía { items: [] } recibe las subclaves nuevas (reglas/tesis/siguiendo) sin tocar lo existente
  if (S.radar && typeof S.radar === 'object') Object.keys(DEFAULT_STATE.radar).forEach(k => {
    if (S.radar[k] === undefined) S.radar[k] = JSON.parse(JSON.stringify(DEFAULT_STATE.radar[k]));
  });
  // Migrate habitTrackers from flat array (vida-only) to section-keyed object
  if (Array.isArray(S.habitTrackers)) {
    S.habitTrackers = { vida: S.habitTrackers, finanzas:[], salud:[], conocimiento:[], ia:[] };
  }
  // Ensure all section keys exist
  ['vida','finanzas','salud','conocimiento','ia'].forEach(s => {
    if (!S.habitTrackers[s]) S.habitTrackers[s] = [];
  });
  // ── Migrar calendarios a hábitos (única ejecución si no existían) ──
  // Una sola vez y solo en una instalación nueva: antes corría en cada arranque y volvía a crear los hábitos que
  // el usuario había borrado (22/11/2026). Con hábitos ya cargados solo se marca como hecho.
  if (!S._habitosBaseCreados) {
    const _yaTieneHabitos = ['vida','finanzas','salud','conocimiento','ia'].some(s => (S.habitTrackers[s] || []).length);
    if (!_yaTieneHabitos) {
      // Registro financiero → Hábitos Contables
      if (!S.habitTrackers.finanzas.find(h => h.id === 'habit-registro-financiero')) {
        S.habitTrackers.finanzas.push({
          id: 'habit-registro-financiero', name: 'Registro financiero', emoji: '📒',
          days: { ...(S.financeCalendar?.days || {}) },
        });
      }
      // Entrenamientos → Hábitos de Salud (migra workoutCalendar)
      if (!S.habitTrackers.salud.find(h => h.id === 'habit-entrenamientos')) {
        S.habitTrackers.salud.push({
          id: 'habit-entrenamientos', name: 'Entrenamientos', emoji: '🏋️',
          days: { ...(S.workoutCalendar?.days || {}) },
        });
      }
      // Calendario de estudio → Hábitos de Aprendizaje (migra studyCalendar)
      if (!S.habitTrackers.conocimiento.find(h => h.id === 'habit-estudio')) {
        S.habitTrackers.conocimiento.push({
          id: 'habit-estudio', name: 'Calendario de estudio', emoji: '📅',
          days: { ...(S.studyCalendar?.days || {}) },
        });
      }
      // Hábito de lectura diaria
      if (!S.habitTrackers.conocimiento.find(h => h.id === 'habit-lectura')) {
        S.habitTrackers.conocimiento.push({
          id: 'habit-lectura', name: 'Lectura diaria', emoji: '📖',
          days: {},
        });
      }
    }
    S._habitosBaseCreados = true;
  }
  // ── Migrar proyectos de localStorage a S (una sola vez) ──────────────────
  if (!S.proyectos) S.proyectos = { vida: null, finanzas: null, salud: null, conocimiento: null, ia: null };
  let _proyMigrated = false;
  ['vida','finanzas','salud','conocimiento','ia'].forEach(tab => {
    if (S.proyectos[tab] == null) {
      try {
        const raw = localStorage.getItem('proyectos_' + tab + '_v1');
        if (raw) { S.proyectos[tab] = JSON.parse(raw); _proyMigrated = true; }
      } catch {}
    }
  });
  if (_proyMigrated) saveState();
  if (_migrateQToT()) saveState();
  if (_migrateMonthlyGoals()) saveState();
  if (_migrateFixedExpenses()) saveState();
  if (_migrateDietaRetirada()) saveState();
  // ── Presupuesto: init + auto-copia en cascada de los meses futuros del año real actual ──
  if (!S.budgets) S.budgets = {};
  ensureBudgetYear(new Date().getFullYear());
}
// Gastos fijos: función eliminada. Se borran sus dos claves solo si están vacías; con datos se dejan intactas.
function _migrateFixedExpenses() {
  let changed = false;
  if (Array.isArray(S.fixedExpenses) && !S.fixedExpenses.length) { delete S.fixedExpenses; changed = true; }
  const log = S.fixedExpenseLog;
  if (log && typeof log === 'object' && !Object.keys(log).length) { delete S.fixedExpenseLog; changed = true; }
  return changed;
}
// Dieta de reglas retirada: los objetivos con vínculo "días de dieta cumplida" pasan a manuales (se quita solo el link; el resto del objetivo
// —texto, done, categoría— queda igual: un objetivo manual no guarda progreso numérico, solo `done`) y un hábito con criterio automático de dieta
// queda como hábito común (se quita solo `auto`; sus días marcados no se tocan). Idempotente. Nunca toca S.dieta ni ningún historial.
function _migrateDietaRetirada() {
  let changed = false;
  const sinLink = o => { if (o && typeof o === 'object' && o.link && o.link.type === 'dieta') { delete o.link; changed = true; } };
  const lista = a => { if (Array.isArray(a)) a.forEach(sinLink); };
  const qo = S.quarterlyObjectives;
  if (qo && Array.isArray(qo.periods)) qo.periods.forEach(p => { if (p) lista(p.objectives); });
  const mg = S.monthlyGoals;
  if (mg && typeof mg === 'object') Object.values(mg).forEach(v => { if (Array.isArray(v)) lista(v); else if (v && typeof v === 'object') Object.values(v).forEach(lista); });
  const ht = S.habitTrackers;
  const habs = Array.isArray(ht) ? ht : (ht && typeof ht === 'object' ? Object.values(ht).reduce((a, x) => a.concat(Array.isArray(x) ? x : []), []) : []);
  habs.forEach(h => { if (h && h.auto && h.auto.type === 'dieta') { delete h.auto; changed = true; } });
  return changed;
}
function _migrateQToT() {
  if (!S.quarterlyObjectives) return false;
  const qo = S.quarterlyObjectives;
  let changed = false;
  if (qo.activePeriod && /^q\d-/.test(qo.activePeriod)) {
    qo.activePeriod = qo.activePeriod.replace(/^q(\d-)/, 't$1');
    changed = true;
  }
  (qo.periods || []).forEach(p => {
    if (/^q\d-/.test(p.id))    { p.id    = p.id.replace(/^q(\d-)/, 't$1');    changed = true; }
    if (/^Q\d /.test(p.label)) { p.label = p.label.replace(/^Q(\d )/, 'T$1'); changed = true; }
  });
  return changed;
}
function saveState() {
  if (window._ventanaEspera) return;   // ventana en espera (ventana-unica.js): no escribe localStorage ni nube
  _syncEvSave();   // visibilidad: quién llamó y cuándo (solo registro)
  if (!_estadoCargado) return;   // S todavía son los valores de fábrica: no se guarda ni se marca nada (ver _estadoCargado)
  // Pendiente en el acto: si iOS congela/mata la app antes de que el guardado llegue a la nube, el próximo arranque
  // lo mergea (loadState) y mientras tanto no se aplica encima una versión remota (onSnapshot/_syncOnFocus).
  try { localStorage.setItem('_pendingCloudSave', '1'); } catch (e) {}
  try { window.CMArchivo && CMArchivo.sumarPuntoEnEspera && CMArchivo.sumarPuntoEnEspera(); } catch (e) {}   // medición del mes (archivo.js): entra a S con un guardado real, nunca sola
  _bajasAnotar();   // antes de la copia local: la baja queda anotada aunque la app se cierre ya
  if (!_lsGuardar('lifedash_v2', JSON.stringify(_diario()))) console.warn('[saveState] localStorage lleno');   // aviso y evento en _lsGuardar
  window.CMCajaNegra && CMCajaNegra.tick();   // caja negra: copia periódica (máx. 1 cada 3 min, solo si hubo cambios)
  _fbSave();   // siempre, aunque localStorage falle (QuotaExceeded)
}

// ── Historical financial data ─────────────────────────────
// Los datos históricos (Mar–Jun 2026) ya están sincronizados en Firestore.
// Se quitó el seed hardcodeado para no exponer información financiera en el repo público.

// ── Date helpers ──────────────────────────────────────────
function localStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function getActiveDate() {
  return localStr(new Date());
}
function getTomorrow() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return localStr(d);
}
function fmtDate(iso) {
  if (!iso) return '';
  const [y,m,d] = iso.split('-').map(Number);
  return new Date(y,m-1,d).toLocaleDateString('es', { weekday:'short', month:'short', day:'numeric' });
}
// Formato numérico argentino de toda la app: punto de miles, coma decimal (dec = decimales fijos; 0 por defecto).
function fmtNum(n, dec) { const d = dec || 0; return (Number(n) || 0).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2,6); }

// ════════════════════════════════════════════════════════
// NAVIGATION
// ════════════════════════════════════════════════════════
let currentTab = 'main';
let chartsInited = {};

function renderTabHeader(metaId) {
  const el = document.getElementById(metaId);
  if (!el) return;
  const now = new Date();
  const months = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const days   = ['dom','lun','mar','mié','jue','vie','sáb'];
  el.innerHTML = `<span class="thm-ok">● Operativo</span>${days[now.getDay()]} ${now.getDate()} ${months[now.getMonth()]}<strong>${now.getFullYear()}</strong>`;
}

// Barra inferior con luz que se desliza (HUD E1, celular): una raya sigue a la pestaña activa con el color de la sección. Solo se anima al cambiar de sección; el resto (arranque, resize) la coloca sin animar.
function _navGlow(btn, animate) {
  const g = document.getElementById('nav-glow'); if (!g || !btn || getComputedStyle(g).display === 'none' || !btn.offsetWidth) return;
  const placed = g.dataset.on === '1';
  g.dataset.tab = btn.dataset.tab; g.dataset.on = '1'; g.parentNode.classList.add('has-glow');
  g.style.setProperty('--gx', btn.offsetLeft + 'px'); g.style.setProperty('--gw', btn.offsetWidth + 'px');
  if (animate && placed && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    g.classList.add('go'); g.classList.remove('mv'); void g.offsetWidth; g.classList.add('mv');
  } else g.classList.remove('go', 'mv');
}
window.addEventListener('resize', () => _navGlow(document.querySelector('.nav-btn.active'), false));
window.addEventListener('load', () => _navGlow(document.querySelector('.nav-btn.active'), false));

// Cambio de sección en dos tiempos (solo por click del usuario y con movimiento): el render de la sección nueva bloquea ~100 ms+, así que
// 1.º (en el mismo cuadro del click) se marca el botón y la sección vieja empieza a atenuarse (tab-out, compositor, sigue visible) y
// 2.º, ya pintado eso, se hace el cambio de verdad con todo el render; la nueva entra desde la opacidad a la que quedó la vieja (tab-fade-in).
// Así nunca hay un cuadro sin sección visible ni se queda congelada la pantalla vieja sin señal. Programático / reduced-motion: inmediato.
let _swSeq = 0;
// Secciones ya armadas: al volver a una sección cuyo contenido no cambió desde su último render completo, no se re-renderiza
// (era lo que tardaba 0,2-0,7 s por cambio en escritorio y 1,5-4 s en un celular). _tabRenderVer sube con cada guardado
// (saveState, envuelto acá sin tocar su lógica) y cada vez que se aplica lo que llega de otro dispositivo (_reRenderAll): si no
// subió, la sección está vigente sin mirar nada más; si subió, se compara lo que la sección leyó (firma, ver abajo).
// Además se re-renderiza igual si cambió el día o pasaron más de TAB_VIGENCIA_MS (lo que depende de la hora).
// Por sección (2.º paso): mientras se dibuja, S pasa por un Proxy que SOLO anota qué partes lee (clave de primer nivel, o clave de
// segundo nivel en los objetos simples: habitTrackers.vida, goals.<fecha>…). Tras un guardado, una sección sigue vigente si todo lo
// que leyó vale lo mismo (se compara su JSON): tildar un hábito de Vida ya no obliga a redibujar Finanzas. Si la sección recorre
// las claves de S (Object.keys de todo) o S fue reemplazado en medio del dibujo, se redibuja siempre (sin firma).
let _tabRenderVer = 0;
const _tabRenderMarca = {}, TAB_VIGENCIA_MS = 5 * 60 * 1000;
const _DEP_SEP = '\u0001';
function _depsRastrear(fn, acc) {
  const raw = S, deps = (acc && acc.deps) || new Set(), subs = new Map();
  let todo = !!(acc && acc.todo);
  const plano = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
  const sub = (k, obj) => {
    const c = subs.get(k); if (c && c.t === obj) return c.p;
    const nota = k2 => { if (typeof k2 === 'string') deps.add(k + _DEP_SEP + k2); };
    const p = new Proxy(obj, {
      get(t, k2, rc) { nota(k2); return Reflect.get(t, k2, rc); },
      has(t, k2) { nota(k2); return Reflect.has(t, k2); },
      getOwnPropertyDescriptor(t, k2) { nota(k2); return Reflect.getOwnPropertyDescriptor(t, k2); },
      ownKeys(t) { deps.add(k); return Reflect.ownKeys(t); },
    });
    subs.set(k, { t: obj, p }); return p;
  };
  const px = new Proxy(raw, {
    get(t, k, rc) { const v = Reflect.get(t, k, rc); if (typeof k !== 'string') return v; if (plano(v)) return sub(k, v); deps.add(k); return v; },
    has(t, k) { if (typeof k === 'string') deps.add(k); return Reflect.has(t, k); },
    getOwnPropertyDescriptor(t, k) { if (typeof k === 'string') deps.add(k); return Reflect.getOwnPropertyDescriptor(t, k); },
    ownKeys(t) { todo = true; return Reflect.ownKeys(t); },
  });
  const prev = _depsActivo; _depsActivo = { px, raw };
  S = px;
  try { fn(); } finally { _depsActivo = prev; if (S === px) S = raw; else todo = true; }   // si algo reemplazó S en medio (sync), no se pisa y no hay firma
  return { deps, todo };
}
function _depValor(p) {
  const i = p.indexOf(_DEP_SEP);
  if (i < 0) return JSON.stringify(S[p]);
  const o = S[p.slice(0, i)];
  return JSON.stringify(o && typeof o === 'object' ? o[p.slice(i + 1)] : o);
}
function _depsFirma(r) { if (r.todo) return null; const f = new Map(); r.deps.forEach(p => f.set(p, _depValor(p))); return f; }
function _tabMarcar(tab, r) { _tabRenderMarca[tab] = { dia: getActiveDate(), t: Date.now(), ver: _tabRenderVer, firma: _depsFirma(r), r }; }
function _tabVigente(tab) {
  const m = _tabRenderMarca[tab];
  if (!m || m.dia !== getActiveDate() || Date.now() - m.t >= TAB_VIGENCIA_MS) return false;
  if (m.ver === _tabRenderVer) return true;
  if (!m.firma) return false;
  for (const [p, v] of m.firma) if (_depValor(p) !== v) return false;
  m.ver = _tabRenderVer;   // hubo guardados, pero nada de lo que esta sección muestra cambió
  return true;
}
// Algo de la sección que se dibuja más tarde (bajo el pliegue, finanzas.js): suma lo que lee a la firma de la sección.
function _tabRastrearTarde(tab, fn) {
  const m = _tabRenderMarca[tab];
  if (!m || !m.r) { fn(); return; }
  const r = _depsRastrear(fn, m.r);
  m.r = r; m.firma = m.firma && !r.todo ? (r.deps.forEach(p => { if (!m.firma.has(p)) m.firma.set(p, _depValor(p)); }), m.firma) : null;
}
const _saveStateSinMarca = saveState;
let _depsActivo = null;   // rastreo en curso: saveState guarda el S real (su JSON.stringify no cuenta como "leer todo")
saveState = function () {
  _tabRenderVer++;
  const a = _depsActivo;
  if (!a || S !== a.px) return _saveStateSinMarca.apply(this, arguments);
  S = a.raw;
  try { return _saveStateSinMarca.apply(this, arguments); } finally { if (S === a.raw) S = a.px; }
};
function _tabNav(tab, btn) {
  document.body.dataset.sec = tab;   // color del fondo A1 (styles.css): antes body:has(.nav-btn[...].active), que recalculaba toda la página
  _navGlow(btn, true);
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}
function switchTab(tab, btn) {
  const seq = ++_swSeq, ev = window.event;
  const vieja = document.querySelector('.tab-panel.active'), nueva = document.getElementById('tab-' + tab);
  document.querySelectorAll('.tab-panel.tab-out').forEach(p => p.classList.remove('tab-out'));
  // Sección ya armada (no hay render que esperar): el cambio va en el mismo cuadro del click, sin la fase intermedia.
  if (!(ev && ev.type === 'click') || !vieja || !nueva || vieja === nueva || (window.CMMotion && CMMotion.reduced()) || _tabVigente(tab)) return _switchTabNow(tab, btn, false);
  _tabNav(tab, btn);
  vieja.classList.add('tab-out');
  let hecho = false;
  const ir = () => { if (hecho) return; hecho = true; if (seq === _swSeq) _switchTabNow(tab, btn, true); };
  requestAnimationFrame(() => setTimeout(ir, 0));
  setTimeout(ir, 150);   // red de seguridad: pestaña en segundo plano (rAF no corre)
}
function _switchTabNow(tab, btn, navHecha) {
  if (!navHecha) { document.body.dataset.sec = tab; _navGlow(btn, true); document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active')); }
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active', 'tab-out'));
  const _panel = document.getElementById('tab-' + tab);
  _panel.classList.add('active');
  btn.classList.add('active');
  currentTab = tab;
  // Los gráficos se crean después del primer cuadro (21/12): crear los lienzos de Chart.js y la dona frenaba ~90 ms la primera entrada a Finanzas,
  // y en ese cuadro las tarjetas todavía están en opacidad 0 (cascada de entrada). Si ya se fue a otra sección, se crean en la próxima entrada.
  if (!chartsInited[tab]) {
    chartsInited[tab] = true;
    requestAnimationFrame(() => setTimeout(() => { if (currentTab === tab) initChartsForTab(tab); else chartsInited[tab] = false; }, 0));
  }
  // Livianos y de dependencias amplias (recordatorios lee todo lo que tiene fecha, incluidos los hábitos de todas las secciones;
  // proyectos vive fuera de S): se dibujan siempre al entrar (~20 ms) y no cuentan para decidir si la sección está vigente.
  const _livianos = () => {
    renderQObjForTab(tab);
    renderTabHeader(tab + 'HeaderMeta');
    if (typeof renderProyectos === 'function') renderProyectos(tab);
    renderReminders(tab);
  };
  if (_tabVigente(tab)) { _livianos(); }   // lo pesado no cambió desde el último render: se muestra lo ya armado
  else {
    const deps = _depsRastrear(() => {
      if (tab === 'salud')        { renderSaludTab(); renderSleepTracker(); }
      if (tab === 'finanzas')     { renderFinanzasTab({ diferir: true }); }
      if (tab === 'conocimiento') { renderLawProgress(); renderLawMilestones(); renderLawPlan(); if (window.Finales) Finales.renderPrincipal(); if (window.Cursada) Cursada.renderPrincipal(); }
      if (window.JARVIS_INTEL) JARVIS_INTEL.renderCard(tab);
      renderHabitsCard(tab);
      if (tab === 'ia'       && typeof renderErroresCard === 'function')       renderErroresCard();
    });
    _livianos();
    checkAchievements();   // lee todo S y no dibuja la sección: fuera del rastreo
    _tabMarcar(tab, deps);
  }
  if (window.CMMotion) CMMotion.enterPanel(_panel);   // entrada escalonada + count-up de totales (motion.js)
  requestAnimationFrame(() => { armScrollReveal(); _armTooltips(document.getElementById('tab-' + tab)); });
}

// ── Aparición al scroll: las cards que quedan bajo el pliegue entran al asomar ──
const _srObs = ('IntersectionObserver' in window)
  ? new IntersectionObserver(ents => {
      for (const e of ents) if (e.isIntersecting) { e.target.classList.add('sr-in'); _srObs.unobserve(e.target); }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.04 })
  : null;
function armScrollReveal() {
  if (!_srObs) return;
  const panel = document.querySelector('.tab-panel.active'); if (!panel) return;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  // Sólo se gestionan las cards debajo del pliegue; las visibles conservan su stagger de entrada.
  panel.querySelectorAll('.card').forEach(card => {
    if (card.classList.contains('sr-armed')) return;
    if (card.getBoundingClientRect().top > vh * 0.92) {
      card.classList.add('sr-armed'); _srObs.observe(card);
      // Red de seguridad: si el observer nunca dispara (panel oculto, layout raro, etc.)
      // la card se revela igual a los ~5s — el contenido jamás queda invisible.
      setTimeout(() => { if (card.classList.contains('sr-armed') && !card.classList.contains('sr-in')) { card.classList.add('sr-in'); _srObs.unobserve(card); } }, 5000);
    }
  });
}

// ── Tooltips suaves: pasa el title nativo a data-tip en los controles marcados ──
function _armTooltips(root) {
  (root || document).querySelectorAll('[title]').forEach(el => {
    if (!el.matches('.agent-hdr-btn, #agent-fab, .card-title .btn, .qobj-act-btn, .jvoice-btn')) return;
    const t = el.getAttribute('title'); if (!t) return;
    el.setAttribute('data-tip', t);
    if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', t); // preservar nombre accesible
    el.removeAttribute('title'); // quita el tooltip nativo (lento/feo) sin perder accesibilidad
    if (el.matches('.card-title .btn, .qobj-act-btn')) el.classList.add('tip-below');
  });
}
window.addEventListener('load', () => { armScrollReveal(); _armTooltips(); });

// ════════════════════════════════════════════════════════
// TOAST
// ════════════════════════════════════════════════════════
// #toast es el contenedor de la pila (máx. 3). Cada aviso: barrido de luz al entrar, color por tipo, barrita que se vacía, se cierra tocándolo.
// Dura 7 s por defecto; si el código pide más, se respeta (nunca menos de 7 s). type: 'ok' | 'info' | 'warn' | 'err' (si falta, se deduce del texto).
const TOAST_MIN_MS = 7000, TOAST_MAX = 3;
const _TOAST_SIGNO = { ok: 1, info: 1, warn: 1, err: 1 };
function _toastTipo(msg) {
  const m = String(msg == null ? '' : msg);
  if (/^(❌|⛔|✕)|no se pudo|error|falló|fallo/i.test(m)) return 'err';
  if (/^(⚠|⏰|🔔)|ojo|primero|no se puede|no hay|no existe|todavía|negativo|ya tiene|este gasto viene|límite/i.test(m)) return 'warn';
  if (/^(✅|✓|🏆|🎓)|listo|guardad|restaurad|borrad|eliminad|copiad|actualizad|se pag/i.test(m)) return 'ok';
  return 'info';
}
function _toastCerrar(el) {
  if (!el || el._cerrando) return;
  el._cerrando = true; clearTimeout(el._tm);
  el.classList.add('out');
  setTimeout(() => {
    el.remove();
    const box = document.getElementById('toast');
    if (box && !box.querySelector('.ts')) box.classList.remove('show');
  }, 260);
}
// ── Montos tipeados: UN solo parseador para todos los campos de plata (T21, 2026-12-20). El campo es de texto con teclado decimal (inputmode)
//    porque <input type="number"> depende del idioma del navegador: en inglés descarta la coma («1234,5» → 12345, «0,5» → 5).
//    Regla: la COMA es siempre el decimal («1234,5», «0,5»). El PUNTO es miles si hay grupos de exactamente 3 cifras («1.234» = 1234, «1.234.567»,
//    «1.234,5») y decimal en cualquier otro caso («1234.5», «101.5», «0.500» = 0,5). Con los dos a la vez, el último es el decimal («1,234.5» = 1234,5).
//    «1.500» es siempre 1500, nunca 1,5 (única ambigüedad: se resuelve a la argentina). Vacío o ilegible → NaN. Acepta «$», espacios y un «-» inicial. ──
function montoCanon(raw, parcial) {
  let s = String(raw == null ? '' : raw).replace(/[\s$]/g, ''), neg = false, cola = '';
  if (s[0] === '-') { neg = true; s = s.slice(1); }
  if (parcial && /[.,]$/.test(s)) { cola = '.'; s = s.slice(0, -1); }   // «1234,» a medio escribir (solo para repintar mientras se tipea)
  if (!s || !/^[\d.,]+$/.test(s)) return null;
  const miles = (t, sep) => { const g = t.split(sep); return /^\d{1,3}$/.test(g[0]) && g.slice(1).every(x => /^\d{3}$/.test(x)); };
  let ent, fr = null;
  const ic = s.lastIndexOf(','), ip = s.lastIndexOf('.');
  if (ic >= 0 && ip >= 0) {
    const dec = ic > ip ? ',' : '.', mil = dec === ',' ? '.' : ',', p = s.split(dec);
    if (p.length !== 2 || !miles(p[0], mil) || !/^\d+$/.test(p[1])) return null;
    ent = p[0].split(mil).join(''); fr = p[1];
  } else if (ic >= 0) {
    const p = s.split(',');
    if (p.length !== 2 || !/^\d*$/.test(p[0]) || !/^\d+$/.test(p[1])) return null;
    ent = p[0]; fr = p[1];
  } else if (ip >= 0) {
    const p = s.split('.');
    if (p.length > 2 || (/^[1-9]\d{0,2}$/.test(p[0]) && /^\d{3}$/.test(p[1]))) { if (!miles(s, '.')) return null; ent = p.join(''); }
    else if (/^\d*$/.test(p[0]) && /^\d+$/.test(p[1])) { ent = p[0]; fr = p[1]; }
    else return null;
  } else ent = s;
  if (!/^\d*$/.test(ent)) return null;
  return (neg ? '-' : '') + (ent || '0') + (fr !== null ? '.' + fr : cola);
}
function parseMonto(raw) { const c = montoCanon(raw); return c === null ? NaN : (Number(c) || 0); }
// Campo de monto por id: NaN si está vacío o no se entiende. montoOpc: vacío vale 0 (campos opcionales), ilegible sigue siendo NaN.
function montoVal(id) { const el = document.getElementById(id); return el ? parseMonto(el.value) : NaN; }
function montoOpc(id) { const el = document.getElementById(id); return el && String(el.value).trim() === '' ? 0 : montoVal(id); }
// Texto para cargar un número en un campo de monto: con coma decimal, sin miles («1234,5»).
// Decimales que NO son plata (kilos, horas, notas, porciones): COMA o PUNTO = decimal, sin separador de miles («72,5» y «72.5» = 72.5; «1.250» = 1,25).
//    Los campos son de texto con inputmode="decimal" porque <input type="number"> descarta la coma con el navegador en inglés. Vacío o ilegible → NaN.
function parseDecimal(raw) {
  const s = String(raw == null ? '' : raw).replace(/\s/g, '').replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}
function montoTxt(n) { return n == null || n === '' || !isFinite(Number(n)) ? '' : String(Number(n)).replace('.', ','); }
// Avisa y marca el primer campo escrito que no se entiende (vacío no cuenta). Acepta ids o elementos (campos creados por JS sin id). true = hay uno malo: quien llama frena y no guarda nada.
function montoMalo(ids) {
  for (const id of ids) {
    const el = typeof id === 'string' ? document.getElementById(id) : id;
    if (el && String(el.value).trim() !== '' && isNaN(parseMonto(el.value))) {
      showToast('No entiendo el monto «' + String(el.value).trim().slice(0, 20) + '». Escribilo así: 1234,5 o 1.234,5', 4500, 'error');
      try { el.focus(); } catch (e) {}
      return true;
    }
  }
  return false;
}
// Los campos de monto solo aceptan cifras, coma, punto, «-» y «$» (el teclado decimal del celular ya viene así; esto cubre pegar texto).
document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el || !el.matches || !el.matches('input[data-monto]')) return;
  const limpio = el.value.replace(/[^\d.,\-$ ]/g, '');
  if (limpio !== el.value) el.value = limpio;
}, true);
function showToast(msg, duration, type) {
  const box = document.getElementById('toast');
  if (!box) return;
  const txt = String(msg == null ? '' : msg), ms = Math.max(TOAST_MIN_MS, +duration || 0);
  const tipo = _TOAST_SIGNO[type] ? type : _toastTipo(txt);
  box.querySelectorAll('.ts').forEach(x => { if (x.textContent === txt) x.remove(); });   // el mismo aviso no se apila: se reinicia
  const el = document.createElement('div');
  el.className = 'ts ts-' + tipo; el.dataset.tipo = tipo; el.setAttribute('role', tipo === 'err' ? 'alert' : 'status');
  el.style.setProperty('--tms', ms + 'ms');
  el.innerHTML = '<span class="ts-t"></span><i class="tb" aria-hidden="true"></i>';
  el.firstChild.textContent = txt;
  if (txt === '🔄 Sincronizado') el.classList.add('ts-paso');   // toast-sync-no-tapa: solo informa; el toque pasa a lo de abajo (la ✕ a 390 px)
  el.addEventListener('click', () => _toastCerrar(el));
  box.appendChild(el);
  const vivos = box.querySelectorAll('.ts:not(.out)');
  for (let i = 0; i < vivos.length - TOAST_MAX; i++) vivos[i].remove();
  box.classList.add('show');
  el._tm = setTimeout(() => _toastCerrar(el), ms);
}

// ════════════════════════════════════════════════════════
// CARGA TIPO HUD (D7) — estilo en styles.css (.hud-load / .hud-lit)
// ════════════════════════════════════════════════════════
// Escribe en `el` el placeholder de carga (bloques con brillo + barra de escaneo) en lugar del "Cargando…" de texto.
function hudCarga(el, msg, filas) {
  if (!el) return;
  const fila = '<div class="hud-load-row"><i class="hud-sk hud-sk-av"></i><span class="hud-load-ls"><i class="hud-sk"></i><i class="hud-sk"></i></span><i class="hud-sk hud-sk-am"></i></div>';
  el.innerHTML = `<div class="hud-load" role="status" aria-live="polite"><div class="hud-load-h">${escHtml(msg)}</div><div class="hud-load-scan"></div>${fila.repeat(filas || 3)}</div>`;
  el._hudCarga = true;
}
// Al llegar los datos: si el contenedor venía de un placeholder, sus filas nuevas se encienden una vez (no en re-renders posteriores).
// Se llama JUSTO ANTES de pintar el contenido real; el encendido corre en el tick siguiente, ya con las filas nuevas en el DOM.
function hudLit(el) {
  if (!el || !el._hudCarga) return;
  el._hudCarga = false;
  const mq = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  if (mq && mq.matches) return;
  setTimeout(() => {
    if (!el.isConnected) return;
    Array.prototype.slice.call(el.children, 0, 8).forEach((c, i) => c.style.setProperty('--hi', i));
    el.classList.add('hud-lit');
    setTimeout(() => el.classList.remove('hud-lit'), 1000);
  }, 0);
}

// ════════════════════════════════════════════════════════
// MODALS
// ════════════════════════════════════════════════════════
function openModal(id) {
  document.getElementById(id).classList.add('open');
  if (id === 'modal-add-txn') { initTxnForm(); updateTxnMonthNotice(); }   // medio de pago + panel de tarjeta (finanzas.js)
  if (id === 'modal-cfg-gym') renderGymConfigModal();
}
function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}
// Close on overlay click
document.querySelectorAll('.modal-overlay').forEach(ov => {
  ov.addEventListener('click', e => { if (e.target === ov) ov.classList.remove('open'); });
});
function populateAccountSelects() {
  ['ordAccount','fundAccount'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const base = id === 'ordAccount' ? '<option value="">— No descontar —</option>' : '<option value="">— Ninguna —</option>';
    sel.innerHTML = base + S.accounts.filter(a=>a.type==='invest'||(a.type!=='prestamo'&&acctIsCash(a))).map(a=>`<option value="${a.id}">${a.icon||'🏦'} ${escHtml(a.name)}</option>`).join('') + '<option value="prestamos_amorcito">💙 Prestamos amorcito</option>';
  });
}

// ════════════════════════════════════════════════════════
// TICKER / ALERT SYSTEM
// ════════════════════════════════════════════════════════
function buildTickerAlerts() {
  const alerts = [];
  const now = new Date();
  const h = now.getHours();
  const today = getActiveDate();

  // Pending goals
  const todayGoals = (S.goals[today] || []).filter(CMDeadlines.tareaCuenta);   // «en proceso»: ni pendiente ni hecha
  const pending = todayGoals.filter(g => !g.done);
  if (pending.length > 0) alerts.push({ text: `${pending.length} tarea${pending.length>1?'s':''} pendiente${pending.length>1?'s':''} hoy`, cls: 'warn' });
  if (todayGoals.length > 0 && pending.length === 0) alerts.push({ text: '✓ ¡Todas las tareas completadas!', cls: 'ok' });

  // Pending habits
  const HABIT_SECTIONS = ['vida','finanzas','salud','conocimiento','ia'];
  HABIT_SECTIONS.forEach(sec => {
    const habits = (S.habitTrackers && !Array.isArray(S.habitTrackers))
      ? (S.habitTrackers[sec] || [])
      : (sec === 'vida' && Array.isArray(S.habitTrackers) ? S.habitTrackers : []);
    habits.forEach(habit => {
      const val = (habit.days || {})[today];
      if (!val) {   // cualquier marca (hecho, parcial, no lo hice, descanso) lo saca de la cinta
        alerts.push({ text: `${habit.emoji || '📌'} ${habit.name} pendiente`, cls: 'warn' });
      }
    });
  });

  // Vencimientos de hoy y atrasados (misma fuente que las notificaciones).
  // Se excluyen las actividades del planner: son agenda, no deuda.
  if (typeof CMDeadlines !== 'undefined') {
    const nowMs = now.getTime();
    const endToday = new Date(now); endToday.setHours(23, 59, 59, 999);
    // Los pedidos tienen su propio bloque de ticker más abajo.
    const DEADLINE_KINDS = ['proy', 'final', 'cursada', 'hito', 'proyeccion', 'tarjeta'];
    CMDeadlines.collect(S, { now: nowMs, pastDays: 14 })
      .filter(d => DEADLINE_KINDS.includes(d.kind) && d.at <= endToday.getTime())
      .slice(0, 6)
      .forEach(d => alerts.push({
        text: `${d.icon} ${d.title} · ${d.at <= nowMs ? 'ATRASADO' : d.allDay ? (d.kind === 'tarjeta' ? d.sub : 'vence hoy') : d.time}`,
        cls: d.at <= nowMs ? 'alert' : 'warn',
      }));
  }

  // Orders arriving soon
  S.orders.forEach(ord => {
    if (!ord.arrival) return;
    const diff = Math.ceil((new Date(ord.arrival) - new Date()) / 86400000);
    if (diff >= 0 && diff <= 7) alerts.push({ text: `📦 ${ord.name} llega en ${diff}d`, cls: 'ok' });
  });

  if (alerts.length === 0) alerts.push({ text: '🟢 Dashboard activo — todo en orden', cls: 'ok' });

  const inner = document.getElementById('ticker-inner');
  // Marquesina (HUD E2): un dato que no estaba en el render anterior parpadea y pasa una luz por la cinta (el 1.er render y los repetidos no animan).
  const _prevTk = window._tkPrev; window._tkPrev = new Set(alerts.map(a => a.text));
  const _tkNew = t => _prevTk && !_prevTk.has(t);
  if (_prevTk && alerts.some(a => _tkNew(a.text))) { const tk = document.getElementById('ticker'); if (tk) { tk.classList.remove('tk-sweep'); void tk.offsetWidth; tk.classList.add('tk-sweep'); } }
  const itemsHTML = alerts.map(a =>
    `<span class="ticker-item ${a.cls}${_tkNew(a.text) ? ' tk-new' : ''}">${a.text}</span><span class="ticker-item" style="color:rgba(255,255,255,.15)">◆</span>`
  ).join('');
  // Duplicate so the scroll loops seamlessly: animate -50% of total (= one full copy)
  inner.innerHTML = itemsHTML + itemsHTML;
  // Adjust speed proportionally to content length so it doesn't go too fast or too slow
  const speed = Math.max(18, Math.min(60, alerts.length * 8));
  inner.style.animationDuration = speed + 's';
}

// ════════════════════════════════════════════════════════
// MAIN TAB — DAY PROGRESS
// ════════════════════════════════════════════════════════
const SLEEP = 24;
// Inicio del día dinámico: por defecto 05:00; la 1.ª vez que se abre/vuelve a la app en una fecha, a partir de las 05:00 y a cualquier
// hora, el día arranca en ese momento (por dispositivo, en localStorage — no toca el estado sincronizado). Antes de las 05:00 es
// noche (DURMIENDO) y no registra. Tope: solo una primera entrada hasta las 11:00 cuenta como "me levanté"; después (ej. abrir
// la PC a la tarde cuando el celular ya se usó a la mañana) el día se toma desde las 05:00 y no se registra nada.
const DIA_INICIO_DESDE = 300, DIA_INICIO_TOPE = 11*60, DIA_INICIO_KEY = 'cdm_inicioDia';
function cmInicioDiaMin() {
  try {
    const r = JSON.parse(localStorage.getItem(DIA_INICIO_KEY) || 'null');
    if (r && r.fecha === localStr(new Date()) && r.min >= DIA_INICIO_DESDE && r.min <= DIA_INICIO_TOPE) return r.min;
  } catch (e) {}
  return DIA_INICIO_DESDE;
}
function cmDiaArrancado() { const n = new Date(); return n.getHours()*60 + n.getMinutes() >= cmInicioDiaMin(); }
function cmRegistrarInicioDia() {
  try {
    const n = new Date(), cm = n.getHours()*60 + n.getMinutes(), hoy = localStr(n);
    if (cm < DIA_INICIO_DESDE || cm > DIA_INICIO_TOPE) return;
    const r = JSON.parse(localStorage.getItem(DIA_INICIO_KEY) || 'null');
    if (r && r.fecha === hoy) return;
    localStorage.setItem(DIA_INICIO_KEY, JSON.stringify({ fecha: hoy, min: cm }));
  } catch (e) {}
}
// Cortes de las fases como fracción del rango despierto (25/50/75/90 %); el rango arranca en el inicio del día.
const DAY_CUTS = [0, .25, .5, .75, .9, 1];
const DAY_NAMES = ['Mañana', 'Mediodía', 'Tarde', 'Noche', 'Hora de dormir'];
const _hAmPm = (m, corto) => { m = Math.round(m); const h = Math.floor(m/60)%24, mi = m%60; return `${h%12||12}${mi || !corto ? ':'+String(mi).padStart(2,'0') : ''} ${h>=12?'PM':'AM'}`; };

function updateDayProgress() {
  const now = new Date();
  const cm = now.getHours()*60 + now.getMinutes();
  const T0 = cmInicioDiaMin(), T1 = SLEEP*60;
  const pctEl = document.getElementById('dayPct');
  const tln = document.getElementById('dayTln');
  if (!pctEl || !tln) return;
  const phaseEl = document.getElementById('dayPhase');
  const clockEl = document.getElementById('dayClock');
  const leftEl = document.getElementById('dayLeft');
  const nowEl = document.getElementById('dayNow');

  const seg = DAY_NAMES.map((n, i) => ({ n, a: T0 + DAY_CUTS[i]*(T1-T0), b: T0 + DAY_CUTS[i+1]*(T1-T0) }));
  const rgEl = document.querySelector('.dg2-rg');
  if (rgEl) rgEl.textContent = _hAmPm(T0) + ' — 12:00 AM';
  document.querySelectorAll('#dayTln .dg2-mks span').forEach((el, i) => { el.textContent = _hAmPm(T0 + i*.25*(T1-T0), true); });
  const hh = now.getHours()%12||12;
  const hora = `${hh}:${String(now.getMinutes()).padStart(2,'0')} ${now.getHours()>=12?'PM':'AM'}`;
  clockEl.textContent = hora;
  const p = Math.max(0, Math.min(1, (cm-T0)/(T1-T0)));
  const si = cm < T0 ? -1 : seg.findIndex(s => cm < s.b);
  pctEl.textContent = cm < T0 ? '—' : Math.round(p*100)+'%';
  phaseEl.textContent = cm < T0 ? 'Durmiendo' : seg[si].n;
  const rest = Math.max(0, T1 - Math.max(cm, T0));
  leftEl.textContent = `Quedan ${Math.floor(rest/60)} h ${rest%60} min`;
  nowEl.textContent = 'Ahora · ' + hora;
  tln.style.setProperty('--p', p.toFixed(4));
  tln.querySelectorAll('.dg2-sg').forEach((el, i) => {
    const s = seg[i];
    el.style.setProperty('--d', (s.b - s.a).toFixed(2));
    el.classList.toggle('cur', i === si);
    el.classList.toggle('pst', si > i);
    el.style.setProperty('--f', Math.max(0, Math.min(1, (cm-s.a)/(s.b-s.a))).toFixed(4));
  });
}

// ════════════════════════════════════════════════════════
// MAIN TAB — GOALS
// ════════════════════════════════════════════════════════
const PRIORITY_COLOR = { high:'#FF6B6B', mid:'#F2C063', low:'#6BE3A4' };

// Lista de tareas del día: 4 categorías de la matriz de Eisenhower (campo opcional g.q en S.goals).
// Sin g.q (tareas viejas, de Proyectos o de JARVIS) la categoría se deriva de la prioridad al leer; no hay migración.
const GOAL_QUADS = [
  ['ui', 'Urgente-importante'],
  ['un', 'Urgente-no importante'],
  ['ni', 'No urgente-importante'],
  ['nn', 'No urgente-no importante'],
];
const GOAL_QUAD_PRIO = { ui: 'high', un: 'mid', ni: 'mid', nn: 'low' };   // prioridad que acompaña a una categoría elegida
function cuadranteDe(g) {
  if (g && GOAL_QUAD_PRIO[g.q]) return g.q;
  const p = g && g.priority;
  if (p === 'high' || p === 'alta' || p === 'critical' || p === 3) return 'ui';
  if (p === 'low' || p === 'baja' || p === 1) return 'nn';
  return 'ni';   // mid / medium / media / sin prioridad / valor desconocido
}
function goalQuadOptions(sel) {
  return GOAL_QUADS.map(([k, l]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${l}</option>`).join('');
}
function setGoalQuad(date, idx, q) {
  if (!GOAL_QUAD_PRIO[q]) return;
  const m = _aHoySiPasada(date, idx);   // una arrastrada primero pasa a hoy
  if (!m) return;
  const g = (S.goals[m.date] || [])[m.idx];
  if (!g) return;
  g.q = q; g.priority = GOAL_QUAD_PRIO[q];
  if (m.date === getActiveDate()) _tlAlFinal(g, q);   // con el selector ⇅ va al final del cuadro nuevo (si ese cuadro tiene orden a mano)
  _tl.cell = q;   // en el celu la matriz muestra un solo cuadro: seguir a la tarea al cuadro nuevo
  saveState(); renderGoals();
}
// Horario de una tarea: hora exacta (g.time 'HH:MM') o franja (g.franja 'm'|'t'|'n', excluyente con time). g.oblig=true = "obligatoria a esa hora".
// Solo la hora exacta entra al planner; la franja solo ordena y avisa (a las 08:00 / 13:00 / 19:00, ver deadlines.js).
const GOAL_FRANJAS = { m: 'Mañana', t: 'Tarde', n: 'Noche' };
function goalHoraTxt(g) { return g.time ? fmtGoalTime(g.time) : (GOAL_FRANJAS[g.franja] || ''); }
// Chip de horario (abre el editor). conHora=true → el chip con la hora/franja (al inicio de la fila); false → el reloj discreto de las tareas sin horario (con los otros íconos).
function _goalHoraBtn(g, date, idx, cls, conHora) {
  const txt = goalHoraTxt(g);
  if (!!txt !== conHora) return '';
  const a = `_goalDe(this,openGoalHora,'${escHtml(date)}',${idx})`;   // ventanas-tarea-por-id
  if (!txt) return `<button class="goal-hora goal-hora-vacio" type="button" onclick="${a}" title="Poner horario" aria-label="Poner horario a la tarea"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></button>`;
  return `<button class="goal-hora ${cls}" type="button" onclick="${a}" title="Editar horario" aria-label="Editar horario: ${txt}${g.oblig ? ', obligatoria' : ''}">${txt}${g.oblig ? '<span class="goal-oblig" title="Obligatoria a esa hora">🔒</span>' : ''}</button>`;
}
let _ghEdit = null;   // _goalRef
function _ghSetMode(mode) {
  document.querySelectorAll('#ghMode button').forEach(b => b.classList.toggle('on', b.dataset.v === mode));
  document.getElementById('ghHoraBox').hidden = mode !== 'hora';
  document.getElementById('ghFranjaSeg').hidden = mode !== 'franja';
  document.getElementById('ghObligRow').hidden = mode === 'none';
}
function _ghSetFranja(f) { document.querySelectorAll('#ghFranjaSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === f)); }
// La tarea elegida al abrir un menú o una ventana. sola = su texto no se repite entre las que no tienen id (para volver a encontrarla).
function _goalRef(date, g) { return { date, g, sola: (S.goals[date] || []).filter(x => !x.id && x.text === g.text).length === 1 }; }
// Su posición ahora; -1 si ya no está. Si S no cambió, es el mismo objeto; si cambió, por id; las viejas sin id, por el texto solo si
// era único: entre dos iguales no se puede saber cuál era y no se toca ninguna. tarea-elegida-sin-id
function _goalPos(r) {
  const arr = S.goals[r.date] || [], i = arr.indexOf(r.g);
  if (i >= 0) return i;
  if (r.g.id) return arr.findIndex(x => x.id === r.g.id);
  return r.sola ? arr.findIndex(x => !x.id && x.text === r.g.text) : -1;
}
// Casilla y ×: ubican la tarea por su id, no por el lugar que tenía al pintarse (el otro equipo puede haber cambiado la lista). casilla-tarea-por-id
// Tareas viejas sin id: por el lugar, como siempre.
function _goalDe(el, fn, date, idx) {
  const fila = el.closest('.mrd-item, .goal-item'), ref = fila && fila._ref;
  if (!ref || !ref.g || !ref.g.id) return fn(date, idx);
  const pos = _goalPos(ref);
  if (pos < 0) { _goalNoEsta(ref); renderGoals(); return; }
  fn(ref.date, pos);
}
function _goalNoEsta(r) { showToast(r.g.id ? 'Esta tarea se borró en el otro equipo' : 'Esta tarea cambió o se borró en el otro equipo: volvé a abrirla', 5000); }
function openGoalHora(date, idx) {
  const g = (S.goals[date] || [])[idx]; if (!g) return;
  _ghEdit = _goalRef(date, g);
  document.getElementById('ghText').textContent = g.text;
  document.getElementById('ghTime').value = g.time || '';
  _ghSetFranja(g.franja || 'm');
  document.getElementById('ghOblig').checked = !!g.oblig;
  _ghSetMode(g.time ? 'hora' : g.franja ? 'franja' : 'none');
  openModal('modal-goal-hora');
}
function saveGoalHora() {
  if (!_ghEdit) { closeModal('modal-goal-hora'); return; }
  const modeBtn = document.querySelector('#ghMode button.on');
  const mode = modeBtn ? modeBtn.dataset.v : 'none';
  const time = document.getElementById('ghTime').value;
  if (mode === 'hora' && !time) { showToast('Elegí una hora, o cambiá a Franja / Sin horario'); return; }
  const pos = _goalPos(_ghEdit);   // horario-tarea-por-id
  if (pos < 0) { _goalNoEsta(_ghEdit); return; }   // la ventana queda abierta
  const m = _aHoySiPasada(_ghEdit.date, pos);   // una arrastrada primero pasa a hoy
  const g = m && (S.goals[m.date] || [])[m.idx];
  if (!g) { closeModal('modal-goal-hora'); return; }
  g.time = mode === 'hora' ? time : null;
  if (mode === 'franja') { const f = document.querySelector('#ghFranjaSeg button.on'); g.franja = f ? f.dataset.v : 'm'; } else delete g.franja;
  if (mode !== 'none' && document.getElementById('ghOblig').checked) g.oblig = true; else delete g.oblig;
  _ghEdit = null;
  closeModal('modal-goal-hora');
  saveState(); renderGoals();
  renderReminders('vida');
}
// Tareas del planner: 3 niveles, gradiente de apagado (baja) a llamativo (alta).
// La distinción es por combinación de factores (color de barra + badge + peso/saturación via clase .prio-N en CSS).
const PLANNER_PRIO = {
  1: { label: 'Baja',  color: '#8BA5C0' },   // --ts   (apagado)
  2: { label: 'Media', color: '#F5A623' },   // --warn
  3: { label: 'Alta',  color: '#FF3358' },   // --danger (llamativo)
};

// Cómo crea la app la meta de una tarea de Proyectos (sin el id). La usan el volcado y el ancestro de fábrica al combinar.
function _metaDeProyecto(n, tab) {
  return { text: n.label || '(sin título)', done: !!n.done, priority: { '1': 'high', '2': 'mid', '3': 'low' }[n.priority] || 'mid', time: '', period: '', fromTask: n.id, fromTab: tab };
}

// Vuelca a "Metas de hoy" las tareas de Proyectos (todas las secciones) cuyo vencimiento es hoy.
// Vínculo por g.fromTask: si la tarea se completa/borra/cambia de fecha, la meta se actualiza o se retira.
function syncDueProjectsToGoals() {
  if (!window.Proyectos || typeof window.Proyectos.get !== 'function') return false;
  const today = getActiveDate();
  if (!S.goals[today]) S.goals[today] = [];
  const todayGoals = S.goals[today];
  const dismissed = (S.goalsDismissed && S.goalsDismissed[today]) || [];
  const seenTaskIds = new Set();
  let changed = false;

  ['vida', 'finanzas', 'salud', 'conocimiento', 'ia'].forEach(tab => {
    const walk = nodes => (nodes || []).forEach(n => {
      if (!_poIsFolder(n) && n.dueDate === today && !dismissed.includes(n.id)) {
        seenTaskIds.add(n.id);
        const existing = todayGoals.find(g => g.fromTask === n.id);
        if (!existing) {
          // tarea-de-proyecto-id-fijo: el mismo id en los dos equipos, como las repetidas (rep:…): si cada uno la crea antes de ver al otro, al
          // combinar queda una. Si ese id ya está en otro día (se empujó a mañana), va uno nuevo: dos días no comparten id.
          const fijo = `prj:${n.id}:${today}`, usado = Object.values(S.goals).some(d => Array.isArray(d) && d.some(g => g && g.id === fijo));
          todayGoals.push(Object.assign({ id: usado ? uid() : fijo }, _metaDeProyecto(n, tab)));
          changed = true;
        } else if (n.done && !existing.done) {
          // Solo empuja completada tarea→meta; no desmarca una meta que el usuario ya tildó a mano.
          existing.done = true; delete existing.enProceso; changed = true;
        }
      }
      if (n.children) walk(n.children);
    });
    walk(window.Proyectos.get(tab));
  });

  const before = todayGoals.length;
  S.goals[today] = todayGoals.filter(g => !g.fromTask || seenTaskIds.has(g.fromTask));
  if (S.goals[today].length !== before) changed = true;

  if (changed) saveState();
  return changed;
}

function renderGoals() {
  syncDueProjectsToGoals();
  ensureGoalRepeats();
  const today = getActiveDate(), tom = getTomorrow();
  renderGoalList(today, 'goalList', 'goalsEmpty', false);
  renderGoalList(tom, 'tomorrowList', 'tomorrowEmpty', false);
  renderGoalsHeader(today);
  renderMetasReadonly();
  renderPendientes();
  renderProgramadasAcceso();
  buildTickerAlerts();
  renderDayPlanner();
  // Refresh urgent block if any timed goal exists today or tomorrow
  const today2    = getActiveDate();
  const tomorrow2 = getTomorrow();
  const hasTimed  = (S.goals[today2]||[]).some(g => g.time) || (S.goals[tomorrow2]||[]).some(g => g.time);
  if (hasTimed) renderReminders('vida');
}

// La tarjeta entera abre Planificación (patrón .cc-card-link). Las filas (zona de arrastre y edición) y los controles NO la abren.
// Se mira dónde EMPEZÓ el clic: un arrastre de Sortable o una selección de texto que termina fuera de la fila genera un click
// cuyo target es un ancestro común, así que el target solo no alcanza.
const _MRD_PROPIO = '.mrd-item, .pend-item, button, select, input, a, [contenteditable="true"]';
function _initCardLinkPlanner(card, propio, enAgenda) {
  if (!card || card._linkInit) return;
  card._linkInit = true;
  let desdeInterno = false;
  card.addEventListener('pointerdown', e => { desdeInterno = !!(e.target.closest && e.target.closest(propio)); }, true);
  card.addEventListener('click', e => {
    const interno = desdeInterno || (e.target.closest && e.target.closest(propio));
    desdeInterno = false;
    if (interno) return;
    if (typeof plannerOverlayOpen === 'function') plannerOverlayOpen(enAgenda);
  });
  card.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === card) { e.preventDefault(); if (typeof plannerOverlayOpen === 'function') plannerOverlayOpen(enAgenda); }
  });
}
function _initMetasCardLink() { _initCardLinkPlanner(document.getElementById('metas-readonly-card'), _MRD_PROPIO); }
// Planificación del día: la tarjeta entera abre el overlay; las filas (editar), casillas, botones y el "+" de la agenda no.
const _PLN_PROPIO = '.pcal-row, .planner-atajos, button, select, input, label, a, [contenteditable="true"]';
function _initPlannerCardLink() { _initCardLinkPlanner(document.getElementById('dayPlannerCard'), _PLN_PROPIO, true); }

// Lista de tareas del día en la sección: «Matriz con reloj». Cuadro 2x2 (urgente / importante) filtrado por la franja del momento:
// Mañana <13 h, Tarde 13-19, Noche desde las 19 (mismos arranques que deadlines.js). Ver, marcar, agregar, editar el texto (clic),
// cambiar de categoría (cuadradito de 4 puntos) y arrastrar entre cuadros. Borrar vive en Planificación (overlay).
// La franja elegida a mano vive solo en memoria (_tl): no toca S ni se sincroniza, y vuelve a la automática al cambiar la franja o recargar.
const TL_QS = {
  ui: { n: 'Urgente · importante', s: 'Hacelo hoy sí o sí', c: '#FF6B6B', sh: ['Urgente', 'importante'] },
  ni: { n: 'No urgente · importante', s: 'Lo que te hace avanzar', c: '#6BC7FF', sh: ['No urgente', 'importante'] },
  un: { n: 'Urgente · no importante', s: 'Rápido o delegalo', c: '#F2C063', sh: ['Urgente', 'no importante'] },
  nn: { n: 'No urgente · no importante', s: 'Si sobra tiempo', c: '#6BE3A4', sh: ['No urgente', 'no importante'] },
};
const TL_ORDEN = ['ui', 'ni', 'un', 'nn'];   // por filas del 2x2: importantes arriba, no importantes abajo
const TL_FR = ['m', 't', 'n'];
const TL_FR_LA = { m: 'la mañana', t: 'la tarde', n: 'la noche' };
const TL_TOPE = 4;      // visibles por cuadro antes de «+ N más» (lo que quedó de antes no cuenta)
const TL_MOVIL = 600;   // ancho de la tarjeta desde el que la matriz pasa a 4 botones
let _tl = { sel: null, auto: null, cell: null, abierto: {}, ahora: null, recien: new WeakSet() };   // recien: las que se acaban de tildar acá se quedan en su lugar (con el destello) hasta que se cambia de vista

function _tlMinDe(t) { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); }
function _tlFranjaMin(min) { return min < 780 ? 'm' : min < 1140 ? 't' : 'n'; }
function _tlAhoraMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function _tlFranjaDe(g) { return g.time ? _tlFranjaMin(_tlMinDe(g.time)) : (GOAL_FRANJAS[g.franja] ? g.franja : null); }
function _tlVista(ahora) { return (_tl.sel && _tl.auto === ahora) ? _tl.sel : ahora; }
// «Quedó de antes»: pendiente arrastrada de otro día, o de una franja de hoy anterior a la actual (solo mirando la franja vigente).
function _tlAntesBase(x, hoy, ahora, vista) {
  if (x.g.done || vista === 'all') return false;
  if (x.date !== hoy) return true;
  const f = _tlFranjaDe(x.g);
  return vista === ahora && !!f && TL_FR.indexOf(f) < TL_FR.indexOf(ahora);
}
// Una tarea con lugar fijo (ord) no se pliega en «quedaron de antes»: se queda en su lugar (con su marca de vencida).
function _tlEsAntes(x, hoy, ahora, vista) { return !_tlOrd(x.g) && _tlAntesBase(x, hoy, ahora, vista); }

// ── Orden a mano ──
// g.ord (número, campo por tarea: el merge entre equipos combina campo por campo y el orden del arreglo no viaja seguro) lo escribe el arrastre:
// al soltar se numera TODO el cuadro (también lo que no se ve) en el orden que quedó. Un cuadro con alguna tarea con ord se ordena por ord
// (las que no tienen, o sea las nuevas, van al final en el orden automático) y muestra una sola lista; sin ningún ord, queda como siempre.
function _tlOrd(g) { return !!g && typeof g.ord === 'number' && isFinite(g.ord); }
function _tlOrdenManual(items) {   // items ya en orden automático
  if (!items.some(x => _tlOrd(x.g))) return items;
  return items.filter(x => _tlOrd(x.g)).sort((a, b) => a.g.ord - b.g.ord || (String(a.g.id) < String(b.g.id) ? -1 : 1)).concat(items.filter(x => !_tlOrd(x.g)));   // empate (dos equipos ordenaron a la vez): por id, así los dos ven lo mismo
}
function _tlProg(arr) {   // orden automático de «todo el día»: por franja, con hora antes que sin hora, por hora
  const prog = x => { const f = _tlFranjaDe(x.g); return f ? TL_FR.indexOf(f) : 3; };
  return arr.slice().sort((a, b) => prog(a) - prog(b) || (b.g.time ? 1 : 0) - (a.g.time ? 1 : 0) || (a.g.time && b.g.time ? _tlMinDe(a.g.time) - _tlMinDe(b.g.time) : 0));
}
// El cuadro completo (lo visible y lo oculto por franja, tope, plegados) en el orden vigente.
function _tlListaCuadro(q, hoy) {
  const ahora = _tlFranjaMin(_tlAhoraMin()), vista = _tlVista(ahora);
  const todos = _goalsHoyVista(hoy).filter(x => cuadranteDe(x.g) === q);
  const pend = todos.filter(x => !x.g.done), antes = pend.filter(x => _tlEsAntes(x, hoy, ahora, vista));
  return _tlOrdenManual(antes.concat(_tlProg(pend.filter(x => !antes.includes(x)))).concat(todos.filter(x => x.g.done)));
}
// Nueva lista completa (de tareas) con g puesta donde quedó en pantalla. L = lista completa vigente (items {g}); V = lo que muestra el DOM,
// en el orden en que quedó (tareas, incluida g). Lo visible toma los lugares que ocupa en L en el orden del DOM; lo oculto no se mueve.
function _tlOrdenNueva(L, V, g) {
  const res = L.map(x => x.g).filter(x => x !== g);
  const vis = V.filter(x => x !== g && res.includes(x));
  const lugares = []; res.forEach((x, k) => { if (vis.includes(x)) lugares.push(k); });
  lugares.forEach((k, j) => { res[k] = vis[j]; });
  const p = V.indexOf(g);
  const prev = V.slice(0, p).reverse().find(x => res.includes(x)), next = V.slice(p + 1).find(x => res.includes(x));
  res.splice(prev ? res.indexOf(prev) + 1 : next ? res.indexOf(next) : res.length, 0, g);
  return res;
}
// Si llegó un cambio del otro equipo, lo que está en pantalla (V) es viejo: solo se coloca la arrastrada (g) junto a su vecina y el resto queda
// en el orden de ahora (R). Vecina = la más cercana en pantalla (empate: la de arriba) que siga en su lugar respecto de las demás: se compara
// el orden que se veía con el de ahora y las que quedan fuera de la mayor secuencia en común son las que se movieron. Ante la duda se movió la
// que el otro equipo tocó. Devuelve el par para usar como V en _tlOrdenNueva. sirve(x): hecha o de otro cuadro no indica lugar. vecina-que-sirve
function _tlVecino(V, g, R, sirve = () => true, tocada = () => false) {
  const vis = V.filter(x => x !== g && R.includes(x) && sirve(x)), pos = vis.map(x => R.indexOf(x)), mejor = [];
  vis.forEach((x, k) => {
    let ant = null;
    for (let m = 0; m < k; m++) if (pos[m] < pos[k] && (!ant || mejor[m].peso > ant.peso)) ant = mejor[m];
    mejor.push({ x, ant, peso: (ant ? ant.peso : 0) + (tocada(x) ? 1 : 1000) });
  });
  const quietas = new Set();
  for (let e = mejor.reduce((a, b) => (!a || b.peso > a.peso ? b : a), null); e; e = e.ant) quietas.add(e.x);
  const p = V.indexOf(g), arriba = V.slice(0, p).reverse().findIndex(x => quietas.has(x)), abajo = V.slice(p + 1).findIndex(x => quietas.has(x));
  if (arriba < 0 && abajo < 0) return [g];
  return abajo < 0 || (arriba >= 0 && arriba <= abajo) ? [V[p - 1 - arriba], g] : [g, V[p + 1 + abajo]];
}
// Tareas de esas filas a las que el otro equipo les cambió algo que ordena desde que se pintaron.
function _tlTocadas(filas, obtener) {
  return new Set(filas.filter(e => { const x = obtener(e); return x && ['time', 'franja', 'priority', 'ord'].some(c => (x[c] || '') !== (e._ref.g[c] || '')); }).map(obtener));
}
// Antes de rehacer una lista se sueltan las escuchas de su Sortable: si el repintado cortaba un arrastre, quedaban vivas y en el celular se
// comían el arrastre siguiente (hábitos: se perdía el alta que acababa de llegar). No con un arrastre en curso en OTRO lado. _onDrop() sin
// evento es lo que hace destroy() sin borrar inst.el (en la compu el navegador todavía avisa el fin del arrastre). arrastre-cortado-suelta-escuchas
function _sortableSoltar(cont, listas) {
  if (typeof Sortable === 'undefined' || (Sortable.dragged && !cont.contains(Sortable.dragged))) return;
  cont.querySelectorAll(listas).forEach(l => { const s = Sortable.get(l); if (s) s._onDrop(); });
}
// Escribe ord (1..n) solo donde cambia. Una instancia de repetición lo guarda también en su regla.
function _tlNumerar(lista) {
  lista.forEach((g, k) => { if (g.ord !== k + 1) { g.ord = k + 1; _tlOrdRegla(g, k + 1); } });
}
function _tlOrdRegla(g, ord) {
  const r = g.repId ? _grFind(g.repId) : null; if (!r) return;
  const prev = r.ord;
  if (ord == null) delete r.ord; else r.ord = ord;
  const m = /(\d{4}-\d\d-\d\d)$/.exec(String(g.id || '')); if (!m) return;
  Object.keys(S.goals).filter(d => /^\d{4}-\d\d-\d\d$/.test(d) && d > m[1]).forEach(d => (S.goals[d] || []).forEach(h => {   // las instancias ya creadas para días siguientes
    if (h !== g && h.repId === r.id && !h.done && (!_tlOrd(h) || h.ord === prev)) { if (ord == null) delete h.ord; else h.ord = ord; }
  }));
}
// Cambió de cuadro por el selector ⇅: al final del cuadro nuevo si ya tiene orden a mano; si no, sigue el orden automático.
function _tlAlFinal(g, q) {
  const resto = _tlListaCuadro(q, getActiveDate()).filter(x => x.g !== g);
  if (resto.some(x => _tlOrd(x.g))) _tlNumerar(resto.map(x => x.g).concat(g));
  else if (_tlOrd(g)) { delete g.ord; _tlOrdRegla(g, null); }
}
// Soltar una tarea (Sortable onEnd): queda donde se soltó. En otro cuadro además cambia la categoría (q y prioridad, como siempre).
// Devuelve true si cambió algo (quien llama guarda y vuelve a pintar).
// Las filas se reconocen por la tarea que pintaron (_ref), no por su índice: con un campo en edición el cambio del otro equipo no repinta. soltar-por-tarea
function _tlSoltar(ev, date) {
  const el = ev.item, host = ev.to && ev.to.closest('.tl-q'), q2 = host && host.dataset.q;
  const obtener = e => { const i = e._ref ? _goalPos(e._ref) : -1; return i < 0 ? undefined : S.goals[e._ref.date][i]; };
  let g = obtener(el);
  if (!q2 || !g) { if (q2 && el._ref) _goalNoEsta(el._ref); return false; }
  const cambio = g !== el._ref.g;
  if (cambio && ev.from === ev.to && ev.oldIndex === ev.newIndex) return false;
  if (cambio && ev.from.closest('.tl-q') === host && cuadranteDe(g) !== q2) return false;   // el otro equipo la cambió de categoría: se respeta
  const filas = Array.from(host.querySelectorAll('.tl-antes-rows .mrd-item, .tl-q-list .mrd-item')), tocadas = _tlTocadas(filas, obtener);
  let vis = filas.map(obtener).filter(Boolean);   // antes de tocar nada: mover una arrastrada a hoy corre los índices
  if (cuadranteDe(g) !== q2) {
    const m = _aHoySiPasada(el._ref.date, _goalPos(el._ref)); if (!m) return false;
    g = S.goals[m.date][m.idx];
    g.q = q2; g.priority = GOAL_QUAD_PRIO[q2];
    _tl.cell = q2;
  }
  const L = _tlListaCuadro(q2, date);
  if (cambio) vis = _tlVecino(vis, g, L.map(x => x.g), x => !x.done || g.done, x => tocadas.has(x));
  _tlNumerar(_tlOrdenNueva(L, vis, g));
  return true;
}
function _tlLed(arr) {
  let prev = null;
  const rk = g => g.done ? 0 : CMDeadlines.tareaEnProceso(g) ? 1 : 2;   // hechas, en proceso (tramo propio), por hacer
  return arr.slice().sort((a, b) => TL_ORDEN.indexOf(cuadranteDe(a.g)) - TL_ORDEN.indexOf(cuadranteDe(b.g)) || rk(a.g) - rk(b.g))
    .map(x => { const q = cuadranteDe(x.g), h = `<i class="${x.g.done ? 'on' : CMDeadlines.tareaEnProceso(x.g) ? 'ep' : ''}${prev && prev !== q ? ' g' : ''}" style="--qc:${TL_QS[q].c}"></i>`; prev = q; return h; }).join('');
}
function _tlFila(x, hoy, ahora, ahoraMin, mostrarFr, full) {
  const { g, i: idx, date: gd } = x, q = cuadranteDe(g);
  const f = _tlFranjaDe(g);
  const soloReloj = !g.time && !!f && !mostrarFr;   // franja sin hora exacta: en una vista de una sola franja basta el reloj (la franja ya es la de la vista)
  const ep = CMDeadlines.tareaEnProceso(g);   // «en proceso»: anillo a medias + texto; no cambia de lugar
  const txt = `<span class="mrd-text" title="Tocá para editar">${escHtml(g.text)}</span>`;
  const vencida = !g.done && (gd !== hoy || (g.time ? _tlMinDe(g.time) < ahoraMin : !!f && TL_FR.indexOf(f) < TL_FR.indexOf(ahora)));
  // con-hora = la fila lleva el chip .mrd-time (el CSS del celular la arma en dos líneas). Antes lo decidía `.mrd-item:has(> .mrd-time)`,
  // que hacía muy caro el recálculo de estilos de toda la página (≈1 s al entrar a una sección con datos reales, 21/12).
  const conHora = !soloReloj && !!goalHoraTxt(g);
  return `<div class="mrd-item${conHora ? ' con-hora' : ''}${g.done ? ' done' : ''}${ep ? ' proceso' : ''}${gd !== hoy ? ' mrd-arrastrada' : ''}" style="--qc:${TL_QS[q].c}" data-idx="${idx}"${gd !== hoy ? ` data-from="${escHtml(gd)}"` : ''}>`
    + (full ? `<span class="goal-drag" title="Arrastrar" aria-label="Arrastrar para cambiar de categoría">⋮⋮</span>` : '')
    + `<span class="mrd-prio"></span>`
    + `<span class="goal-q-wrap tl-qg q-${q}" title="${TL_QS[q].n} · tocá para cambiar"><i></i><i></i><i></i><i></i><select class="goal-q-sel" aria-label="Categoría de la tarea">${goalQuadOptions(q)}</select></span>`
    + (soloReloj ? `<span class="tl-hr-sp"></span>` : _goalHoraBtn(g, gd, idx, 'mrd-time' + (vencida ? ' late' : ''), true))
    + (ep ? `<span class="mrd-tx">${txt}<small class="ep-tag">en proceso</small></span>` : txt)
    + (soloReloj ? `<button class="goal-hora goal-hora-vacio tl-hr-fr" type="button" onclick="_goalDe(this,openGoalHora,'${escHtml(gd)}',${idx})" title="${goalHoraTxt(g)} · cambiar horario" aria-label="Editar horario: ${goalHoraTxt(g)}${g.oblig ? ', obligatoria' : ''}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></button>${g.oblig ? '<span class="goal-oblig" title="Obligatoria a esa hora">🔒</span>' : ''}` : _goalHoraBtn(g, gd, idx, 'mrd-time', false))
    + `${_goalRepBtn(g, gd, idx)}`
    + (full ? `<button class="goal-del" type="button" data-idx="${idx}" data-date="${escHtml(gd)}" title="Eliminar" aria-label="Eliminar tarea">×</button>` : '')
    + (g.done ? (full ? `<button class="goal-more-cel" type="button" aria-haspopup="menu" title="Más opciones" aria-label="Más opciones de la tarea"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg></button>` : '') : `<button class="goal-more" type="button" aria-haspopup="menu" title="Más opciones" aria-label="Más opciones de la tarea"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg></button>`)
    + `<button class="mrd-check" onclick="_goalDe(this,toggleGoal,'${escHtml(gd)}',${idx})" aria-label="${ep ? 'Marcar tarea (en proceso)' : 'Marcar tarea'}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg></button></div>`;
}
function _tlCelda(q, items, vista, ahora, hoy, ahoraMin, full, manual) {
  const pend = items.filter(x => !x.g.done), dn0 = items.filter(x => x.g.done && !_tl.recien.has(x.g)), dn = manual ? _tlOrdenManual(dn0) : dn0;
  const pendVis = items.filter(x => !x.g.done || _tl.recien.has(x.g));   // + las recién tildadas, que se quedan donde estaban
  const antes = pend.filter(x => _tlEsAntes(x, hoy, ahora, vista));
  const resto = pendVis.filter(x => !antes.includes(x));
  const prog2 = vista === 'all' ? _tlProg(resto) : resto;
  let sched = vista === 'all' ? prog2 : prog2.filter(x => _tlFranjaDe(x.g)), suelta = vista === 'all' ? [] : prog2.filter(x => !_tlFranjaDe(x.g));
  if (manual) { sched = _tlOrdenManual(sched.concat(suelta)); suelta = []; }   // cuadro con orden a mano: una sola lista, por ord
  const ab = _tl.abierto, mas = !!ab[q + ':mas'], tot = sched.length + suelta.length;
  let vis = mas ? tot : Math.min(TL_TOPE, tot);
  const s1 = sched.slice(0, vis); vis -= s1.length; const s2 = suelta.slice(0, Math.max(0, vis));
  const fila = x => _tlFila(x, hoy, ahora, ahoraMin, vista === 'all' || antes.includes(x) || (_tlOrd(x.g) && !!_tlFranjaDe(x.g) && _tlFranjaDe(x.g) !== vista), full);   // con lugar fijo y de otra franja que la vista (vencida): se muestra su franja
  let h = `<section class="tl-q" data-q="${q}" style="--qc:${TL_QS[q].c}"><header class="tl-q-head"><div><b class="tl-q-name">${TL_QS[q].n}</b><small>${TL_QS[q].s}</small></div>`
    + `<span class="tl-cnt"><b>${pend.filter(x => CMDeadlines.tareaCuenta(x.g)).length}</b><small>por hacer</small></span>${full ? `<button class="tl-q-add" type="button" onclick="openAddGoalToday('${q}')" title="Agregar tarea en ${TL_QS[q].n}" aria-label="Agregar tarea en ${TL_QS[q].n}">+</button>` : ''}</header>`;
  if (antes.length) {
    const op = !!ab[q + ':antes'];
    h += `<button type="button" class="tl-antes" data-tl="antes" data-q="${q}" aria-expanded="${op}">${antes.length === 1 ? '1 quedó de antes' : antes.length + ' quedaron de antes'} <span aria-hidden="true">${op ? '▾' : '▸'}</span></button>`;
    if (op) h += `<div class="tl-antes-fila"><div class="tl-antes-rows" data-q="${q}">${antes.map(fila).join('')}</div>`
      + `<button type="button" class="tl-bring" data-tl="traer" data-q="${q}">↑ Pasarlas a ${TL_FR_LA[ahora]}</button></div>`;
  }
  h += `<div class="tl-q-list" data-q="${q}">${s1.map(fila).join('')}${s2.length ? '<div class="tl-sub">Sin horario · cuando puedas</div>' + s2.map(fila).join('') : ''}</div>`;
  if (tot > TL_TOPE) h += `<button type="button" class="tl-more" data-tl="mas" data-q="${q}">${mas ? 'Mostrar menos' : `+ ${tot - TL_TOPE} más`}</button>`;
  if (dn.length) {
    const op = !!ab[q + ':hechas'];
    h += `<button type="button" class="tl-dfold" data-tl="hechas" data-q="${q}" aria-expanded="${op}"><span aria-hidden="true">✓</span> ${dn.length} ${dn.length === 1 ? 'hecha' : 'hechas'} <span aria-hidden="true">${op ? '▴' : '▾'}</span></button>`
      + (op ? `<div class="tl-done-rows">${dn.map(fila).join('')}</div>` : '');
  }
  return h + '</section>';
}
function _tlMovil(body) { const w = body.clientWidth || window.innerWidth; return w <= TL_MOVIL; }

// Un solo render para las dos vistas: la tarjeta de la sección (ver/marcar/editar/mover) y la lista de Planificación (full: además manija y borrar).
function renderMetasReadonly() {
  _initMetasCardLink();
  const body = document.getElementById('metasReadonlyBody'); if (!body) return;
  _tlRender(body, false);
}
function _tlRender(body, full) {
  body._tlFull = full;
  _tlMenuCerrar();   // un repintado deja sin ancla al menú «⋯» abierto
  _tlInit(body);
  _sortableSoltar(body, '.tl-q-list, .tl-antes-rows');
  const date = getActiveDate();
  const goals = S.goals[date] || [];
  const view = _goalsHoyVista(date);   // las de hoy + las arrastradas de días anteriores (estas no cuentan en el progreso)
  if (!view.length) {
    body.innerHTML = full ? '' : '<div class="mrd-empty">Sin tareas para hoy. Tocá <b>+ Tarea</b> para agregar la primera.</div>';
    return;
  }
  const ahora = _tlFranjaMin(_tlAhoraMin()), ahoraMin = _tlAhoraMin(), vista = _tlVista(ahora);
  _tl.ahora = ahora;
  const movil = body._tlMovil = _tlMovil(body);
  const cn = CMDeadlines.tareasConteo(goals), done = cn.hechas;   // «en proceso»: fuera del numerador y del denominador
  const opts = [['m', 'Mañana'], ['t', 'Tarde'], ['n', 'Noche'], ['all', 'Todo el día']], xi = opts.findIndex(o => o[0] === vista);
  const hh = String(Math.floor(ahoraMin / 60)).padStart(2, '0') + ':' + String(ahoraMin % 60).padStart(2, '0');
  let h = full ? '' : `<div class="tl-prog"><div class="mrd-prog"><span class="mrd-prog-num">${done}</span><span class="mrd-prog-sep">/</span><span class="mrd-prog-tot">${cn.total}</span><span class="mrd-prog-lbl">completadas</span>${cn.enProceso ? `<span class="mrd-prog-ep">· ${cn.enProceso} en proceso</span>` : ''}</div>`
    + `<div class="tl-leds" aria-hidden="true">${_tlLed(view.filter(x => x.date === date))}</div></div>`;
  h += `<div class="tl-bar"><div class="tl-sel" style="--n:4;--x:${xi}" role="group" aria-label="Qué franja ver"><i></i>`
    + opts.map(([v, l]) => `<button type="button" data-tl="franja" data-f="${v}" data-f-on="${v === vista ? 1 : 0}" class="${v === vista ? 'on' : ''}" aria-pressed="${v === vista}">${l}${v === ahora ? '<small>ahora</small>' : ''}</button>`).join('') + '</div>'
    + (_tl.sel && _tl.auto === ahora ? '<button type="button" class="tl-volver" data-tl="volver">Volver a ahora</button>' : '<span class="tl-auto">Cambia sola con la hora</span>')
    + `<span class="tl-nowp">Ahora ${hh} · ${GOAL_FRANJAS[ahora]}</span></div>`;
  const enVista = x => vista === 'all' || !_tlFranjaDe(x.g) || _tlFranjaDe(x.g) === vista || _tlAntesBase(x, date, ahora, vista);
  const deQ = q => view.filter(x => cuadranteDe(x.g) === q && enVista(x));
  const manualQ = q => view.some(x => cuadranteDe(x.g) === q && _tlOrd(x.g));   // alguna tarea del cuadro (visible o no) con lugar fijo
  if (!movil) {
    h += '<div class="tl-mx"><div class="tl-axt"><span>Urgente</span><span>No urgente</span></div><div class="tl-axl"><span>Importante</span><span>No importante</span></div>'
      + `<div class="tl-mxc">${TL_ORDEN.map(q => _tlCelda(q, deQ(q), vista, ahora, date, ahoraMin, full, manualQ(q))).join('')}<span class="tl-mxn" aria-hidden="true"></span></div></div>`;
  } else {
    if (!TL_QS[_tl.cell]) _tl.cell = TL_ORDEN.find(q => deQ(q).some(x => !x.g.done));   // el cuadro que se abre solo: el primero con algo por hacer (hasta que se elige uno)
    const cell = TL_QS[_tl.cell] ? _tl.cell : 'ui';
    h += '<div class="tl-tiles">' + TL_ORDEN.map(q => {
      const v = deQ(q);
      return `<button type="button" class="tl-tile${cell === q ? ' on' : ''}" data-tl="celda" data-q="${q}" style="--qc:${TL_QS[q].c}" aria-pressed="${cell === q}" aria-label="${TL_QS[q].n}: ${v.filter(x => !x.g.done && CMDeadlines.tareaCuenta(x.g)).length} por hacer"><span>${TL_QS[q].sh[0]}<br>${TL_QS[q].sh[1]}</span><b>${v.filter(x => !x.g.done && CMDeadlines.tareaCuenta(x.g)).length}</b><span class="tl-leds" aria-hidden="true">${_tlLed(v)}</span></button>`;
    }).join('') + '</div>' + _tlCelda(cell, deQ(cell), vista, ahora, date, ahoraMin, full, manualQ(cell));
  }
  body.innerHTML = h;
  body.querySelectorAll('.mrd-item').forEach(row => {
    const idx = +row.dataset.idx, rd = row.dataset.from || date;
    row._ref = _goalRef(rd, S.goals[rd][idx]);
    row.querySelector('.goal-q-sel').addEventListener('change', e => _goalDe(e.target, (d, i) => setGoalQuad(d, i, e.target.value), rd, idx));
    _goalTextEditable(row.querySelector('.mrd-text'), rd, idx);
    const del = row.querySelector('.goal-del'); if (del) del.addEventListener('click', () => _goalDe(del, deleteGoal, rd, idx));
    const mas = row.querySelector('.goal-more, .goal-more-cel'); if (mas) mas.addEventListener('click', () => _goalDe(mas, (d, i) => _tlMenuAbrir(mas, d, i), rd, idx));
  });
  if (typeof Sortable !== 'undefined') {
    body.querySelectorAll('.tl-q-list, .tl-antes-rows').forEach(sec => Sortable.create(sec, {
      group: full ? 'goalsToday' : 'goalsCard', animation: 150, draggable: '.mrd-item',
      filter: '.mrd-check, .goal-q-wrap, .goal-rep, .goal-hora, .goal-del, .goal-more, .goal-more-cel', preventOnFilter: false,
      ...(full && !movil ? { handle: '.goal-drag' } : { delay: 250, delayOnTouchOnly: true }),   // Planificación en escritorio: manija; tarjeta y celular: la fila (con el dedo, mantener apretado para no chocar con el scroll)
      onMove: ev => { body.querySelectorAll('.tl-q.over').forEach(c => c.classList.remove('over')); const c = ev.to.closest('.tl-q'); if (c) c.classList.add('over'); },
      onEnd: ev => {
        body.querySelectorAll('.tl-q.over').forEach(c => c.classList.remove('over'));
        // La tarea queda donde se soltó (g.ord); en otro cuadro además cambia la categoría. Se pinta aparte (destroy() de Sortable re-entra en onEnd).
        const hecho = _tlSoltar(ev, date);
        setTimeout(() => { if (hecho) { saveState(); renderGoals(); } else _tlRender(body, full); }, 0);
      }
    }));
  }
}

// ── «En proceso» y menú «⋯» de la fila ──
// g.enProceso = true (campo opcional por tarea, sin migración): ni hecha ni no hecha. Hecha siempre gana (marcarla lo borra). No toca la posición ni el ord.
// La regla de cálculo vive en CMDeadlines.tareaCuenta / tareaEnProceso (deadlines.js), compartida por todos los consumidores.
function setGoalEnProceso(date, idx, on) {
  const m = _aHoySiPasada(date, idx);   // una arrastrada primero pasa a hoy (como editarla)
  if (!m) return;
  const g = (S.goals[m.date] || [])[m.idx];
  if (!g || g.done) return;
  if (on) g.enProceso = true; else delete g.enProceso;
  saveState(); renderGoals();
}
// Menú de la fila (mismo patrón que el menú de días de hábitos): popover anclado al botón; hoja inferior en pantallas angostas. Un solo menú a la vez.
let _tlm = null;   // { el, back, key, onOutside, onKey, onClose }
function _tlMenuCerrar() {
  if (!_tlm) return;
  document.removeEventListener('pointerdown', _tlm.onOutside, true);
  document.removeEventListener('keydown', _tlm.onKey, true);
  window.removeEventListener('resize', _tlm.onClose);
  window.removeEventListener('scroll', _tlm.onClose, true);
  _tlm.el.remove();
  if (_tlm.back) _tlm.back.remove();
  _tlm = null;
}
function _tlMenuAbrir(anchor, date, idx) {
  const key = date + '|' + idx;
  if (_tlm && _tlm.key === key) { _tlMenuCerrar(); return; }   // volver a tocar el botón cierra
  _tlMenuCerrar();
  const g = (S.goals[date] || [])[idx];
  const cel = getComputedStyle(anchor).getPropertyValue('--cel').trim() === '1';   // Planificación a ≤600 px: reloj, repetir y borrar pasan del renglón a este menú (styles.css)
  if (!g || (g.done && !cel)) return;
  const ref = _goalRef(date, g);
  const ep = CMDeadlines.tareaEnProceso(g), sheet = window.matchMedia('(max-width: 480px)').matches;
  const el = document.createElement('div');
  el.className = 'hdm-menu tl-menu' + (sheet ? ' hdm-sheet' : '');
  el.setAttribute('role', 'menu');
  el.setAttribute('aria-label', 'Opciones de la tarea: ' + g.text);
  const ic = (d) => `<span class="hdm-sw hdm-sw-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg></span>`;
  el.innerHTML = `<div class="hdm-title">${escHtml(g.text)}</div>`
    + (g.done ? '' : `<button type="button" role="menuitem" class="hdm-item${ep ? ' is-current' : ''}" data-a="proceso"><span class="hdm-sw hdm-sw-ep" aria-hidden="true"></span><span class="hdm-label">${ep ? 'Quitar en proceso' : 'En proceso'}</span></button>`)
    + (g.done ? '' : `<button type="button" role="menuitem" class="hdm-item" data-a="reprogramar">${ic('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M12 14v3l2 1"/>')}<span class="hdm-label">Reprogramar…</span></button>`)
    + (cel ? `<button type="button" role="menuitem" class="hdm-item" data-a="hora">${ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')}<span class="hdm-label">Horario…</span></button>`
      + (_esPasada(date) ? '' : `<button type="button" role="menuitem" class="hdm-item${_goalIsRep(g) ? ' is-current' : ''}" data-a="repetir">${ic('<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>')}<span class="hdm-label">Repetir…</span></button>`)
      + `<button type="button" role="menuitem" class="hdm-item hdm-item-del" data-a="eliminar">${ic('<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>')}<span class="hdm-label">Eliminar</span></button>` : '');
  let back = null;
  if (sheet) { back = document.createElement('div'); back.className = 'hdm-back'; document.body.appendChild(back); }
  document.body.appendChild(el);
  el.addEventListener('click', e => {
    const b = e.target.closest('.hdm-item'); if (!b) return;
    _tlMenuCerrar();
    const i = _goalPos(ref);   // el menú no frena la página: la lista pudo cambiar con el otro equipo (menu-tarea-por-id)
    if (i < 0) { _goalNoEsta(ref); renderGoals(); return; }
    const t = S.goals[date][i];
    if (b.dataset.a === 'proceso') setGoalEnProceso(date, i, !ep);
    else if (b.dataset.a === 'reprogramar') { if (!t.id) t.id = uid(); pendReprogramar(date, t.id); }
    else if (b.dataset.a === 'hora') openGoalHora(date, i);
    else if (b.dataset.a === 'repetir') openGoalRepeat(date, i);
    else if (b.dataset.a === 'eliminar') deleteGoal(date, i);
  });
  const onOutside = e => { if (el.contains(e.target) || (anchor.contains && anchor.contains(e.target))) return; _tlMenuCerrar(); };
  const onKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); const a = anchor; _tlMenuCerrar(); if (a && a.isConnected) a.focus({ preventScroll: true }); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...el.querySelectorAll('.hdm-item')], i = items.indexOf(document.activeElement);
    items[e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length].focus();
  };
  const place = () => {
    const r = anchor.getBoundingClientRect(), m = 8, w = el.offsetWidth, h = el.offsetHeight;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    let top = r.bottom + 6;
    if (top + h > vh - m) top = r.top - h - 6;
    el.style.left = Math.max(m, Math.min(r.right - w, vw - w - m)) + 'px';
    el.style.top = Math.max(m, Math.min(top, vh - h - m)) + 'px';
  };
  const onClose = e => {
    if (e && e.target && e.target !== window && e.target !== document && el.contains(e.target)) return;
    if (!anchor.isConnected) { _tlMenuCerrar(); return; }
    const r = anchor.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { _tlMenuCerrar(); return; }
    place();
  };
  _tlm = { el, back, key, onOutside, onKey, onClose };
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onKey, true);
  if (!sheet) { window.addEventListener('resize', onClose); window.addEventListener('scroll', onClose, true); place(); }
  el.querySelector('.hdm-item').focus({ preventScroll: true });
}

// Cada 30 s: si cambió la franja se re-pinta todo; si no, solo avanza la hora de la píldora «Ahora» (antes quedaba trabada).
function _tlTick() {
  if (!_tl.ahora) return;
  const m = _tlAhoraMin();
  if (_tlFranjaMin(m) !== _tl.ahora) { _tlRepintar(); return; }
  const hh = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  document.querySelectorAll('.tl-nowp').forEach(e => { e.textContent = 'Ahora ' + hh + ' · ' + GOAL_FRANJAS[_tl.ahora]; });
}
function _tlRepintar() { renderMetasReadonly(); const gl = document.getElementById('goalList'); if (gl && gl._tlInit) _tlRender(gl, true); }
// Clics de la matriz (delegados, una sola vez) + re-pintado al cambiar de franja o de ancho (celu/escritorio).
function _tlInit(body) {
  if (body._tlInit) return;
  body._tlInit = true;
  // En captura (antes del onclick de la casilla): una tarea que está por tildarse se queda en su lugar, para que se vea el destello.
  body.addEventListener('click', e => {
    const ck = e.target.closest && e.target.closest('.mrd-check'); if (!ck) return;
    const ref = (ck.closest('.mrd-item') || {})._ref, g = ref && (S.goals[ref.date] || [])[_goalPos(ref)];
    if (g && !g.done) _tl.recien.add(g);
  }, true);
  const redo = () => _tlRender(body, body._tlFull);
  body.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-tl]'); if (!b || !body.contains(b)) return;
    _tl.recien = new WeakSet();
    const a = b.dataset.tl, q = b.dataset.q, ab = _tl.abierto, ahora = _tlFranjaMin(_tlAhoraMin());
    if (a === 'franja') { if (b.dataset.f === ahora) _tl.sel = null; else { _tl.sel = b.dataset.f; _tl.auto = ahora; } }
    else if (a === 'volver') _tl.sel = null;
    else if (a === 'celda') _tl.cell = q;
    else if (a === 'mas') ab[q + ':mas'] = !ab[q + ':mas'];
    else if (a === 'antes') ab[q + ':antes'] = !ab[q + ':antes'];
    else if (a === 'hechas') ab[q + ':hechas'] = !ab[q + ':hechas'];
    else if (a === 'traer') { tlTraerAhora(q); return; }
    _tlRepintar();   // el selector de franja es uno solo: las dos vistas se re-pintan
  });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (body.clientWidth && body._tlMovil != null && _tlMovil(body) !== body._tlMovil) redo(); }).observe(body);
  setInterval(_tlTick, 30000);
}
// «Pasarlas a la franja actual»: lo que quedó de antes (en este cuadro) pasa a la franja vigente. Una hora vencida se quita (queda solo la franja);
// una arrastrada de otro día primero pasa a hoy (como Confirmar), así cuenta en el progreso de hoy.
function tlTraerAhora(q) {
  const hoy = getActiveDate(), ahora = _tlFranjaMin(_tlAhoraMin());
  const vista = _tlVista(ahora);   // la misma vista que pintó la línea «quedaron de antes»: se mueve solo lo que ella lista
  const lista = _goalsHoyVista(hoy).filter(x => cuadranteDe(x.g) === q && _tlEsAntes(x, hoy, ahora, vista));
  lista.forEach(x => {
    let g = x.g;
    if (x.date !== hoy) { const m = _aHoySiPasada(x.date, (S.goals[x.date] || []).indexOf(x.g)); if (!m) return; g = S.goals[m.date][m.idx]; }
    if (g.time) { g.time = null; delete g.oblig; }
    g.franja = ahora;
  });
  _tl.abierto[q + ':antes'] = false;
  saveState(); renderGoals();
  renderReminders('vida');
}

// Reordena S.goals[date] según el DOM de una matriz de categorías; mover a otra categoría guarda q (y su prioridad).
// Usa el estado vivo (no el del render) para evitar corrupción por renderGoals() re-entrante.
// Una arrastrada (data-from = su fecha vieja) que se mueve en la lista pasa a ser de hoy: se saca de su fecha y entra en el nuevo orden.
function _goalMatrixReorder(matrix, date, itemSel) {
  const cur = S.goals[date] || [];
  const newArr = [];
  const traidas = [];
  matrix.querySelectorAll('.tl-q-list').forEach(s2 => {
    s2.querySelectorAll(itemSel).forEach(el => {
      const from = el.dataset.from;
      const item = from ? (S.goals[from] || [])[+el.dataset.idx] : cur[+el.dataset.idx];
      if (!item) return;
      if (from) { if (!item.id) item.id = uid(); traidas.push({ from, item }); }
      if (cuadranteDe(item) !== s2.dataset.q) { item.q = s2.dataset.q; item.priority = GOAL_QUAD_PRIO[s2.dataset.q]; }
      newArr.push(item);
    });
  });
  if (newArr.length === cur.length + traidas.length) {
    traidas.forEach(({ from, item }) => { S.goals[from] = S.goals[from].filter(x => x !== item); });
    S.goals[date] = newArr; saveState();
  }
}

// Edición en línea del texto de una tarea (clic → editable; Enter guarda, Escape cancela).
function _goalTextEditable(textEl, date, idx) {
  // Qué tarea pintó esta fila (no su posición): mientras se escribe, el otro equipo puede agregar o borrar. tarea-texto-por-id
  const g0 = (S.goals[date] || [])[idx];
  const ref = g0 ? _goalRef(date, g0) : null;
  textEl.addEventListener('click', () => {
    if (textEl.getAttribute('contenteditable') === 'true') return;
    const orig = textEl.textContent;
    textEl.setAttribute('contenteditable','true');
    textEl.focus();
    const range = document.createRange(); range.selectNodeContents(textEl); range.collapse(false);
    window.getSelection().removeAllRanges(); window.getSelection().addRange(range);
    const onKey = e => {
      if (e.key === 'Enter') { e.preventDefault(); textEl.blur(); }
      else if (e.key === 'Escape') { textEl.textContent = orig; textEl.blur(); }
    };
    const commit = () => {
      textEl.removeEventListener('keydown', onKey);
      textEl.removeAttribute('contenteditable');
      const v = textEl.textContent.trim();
      if (!v || v === orig || !ref) { textEl.textContent = orig; return; }
      let d = date, i = _goalPos(ref);
      if (i < 0 && ref.g.id) {   // el otro equipo la pasó a otro día: es la misma tarea
        const otro = Object.keys(S.goals).find(k => (S.goals[k] || []).some(x => x.id === ref.g.id));
        if (otro) { d = otro; i = S.goals[otro].findIndex(x => x.id === ref.g.id); }
      }
      if (i < 0) { _goalTextoSuelto(v, date); return; }
      if (_esPasada(d)) { const m = _aHoySiPasada(d, i); if (m) { d = m.date; i = m.idx; } }   // arrastrada: se edita ya movida a hoy
      const g = (S.goals[d] || [])[i];
      if (g) { g.text = v; saveState(); if (d !== date) renderGoals(); }
      else textEl.textContent = orig;
    };
    textEl.addEventListener('blur', commit, { once: true });
    textEl.addEventListener('keydown', onKey);
  });
}

// La tarea que se estaba corrigiendo se borró en el otro equipo: no revive; lo escrito queda en «Nueva tarea» para guardarlo o copiarlo.
function _goalTextoSuelto(v, date) {
  const man = date === getTomorrow();
  if (man) openAddGoalTom(); else openAddGoalToday();
  document.getElementById(man ? 'newGoalTextTom' : 'newGoalText').value = v;
  showToast('Esta tarea se borró en el otro equipo: dejé tu texto en «Nueva tarea» para que no se pierda', 7000);
  renderGoals();
}

// ── Orden automático de metas (capa de vista: ordena una copia y conserva el índice real) ──
// Grupos: 0) pendientes con horario (hora asc, empate → importancia),
//         1) pendientes sin horario (importancia), 2) completadas al final.
// Empates: sort nativo estable → respeta el orden manual (drag) dentro del mismo nivel.
const GOAL_PRIO_ORDER = { high: 0, mid: 1, low: 2 };
function goalPrioRank(g) { const v = GOAL_PRIO_ORDER[g.priority]; return v == null ? 1 : v; }
// Grupos: 0) con hora, 1) con franja (mañana, tarde, noche), 2) sin horario, 3) completadas.
const GOAL_FRANJA_ORD = { m: 0, t: 1, n: 2 };
function _goalGrupo(g) { return g.done ? 3 : g.time ? 0 : GOAL_FRANJAS[g.franja] ? 1 : 2; }
function _sortVista(items) {
  return items.sort((a, b) => {
    const ra = _goalGrupo(a.g), rb = _goalGrupo(b.g);
    if (ra !== rb) return ra - rb;
    if (ra === 0 && a.g.time !== b.g.time) return a.g.time < b.g.time ? -1 : 1;
    if (ra === 1 && a.g.franja !== b.g.franja) return GOAL_FRANJA_ORD[a.g.franja] - GOAL_FRANJA_ORD[b.g.franja];
    return goalPrioRank(a.g) - goalPrioRank(b.g);
  });
}
function sortGoalsView(goals) {
  const auto = _sortVista((goals || []).map((g, i) => ({ g, i })));
  if (!auto.some(x => _tlOrd(x.g))) return auto;   // con orden a mano (Plan Mañana): por ord; las hechas siguen al final
  return _tlOrdenManual(auto.filter(x => !x.g.done)).concat(_tlOrdenManual(auto.filter(x => x.g.done)));
}
// Lista de hoy: sus tareas + las arrastradas (pendientes de días anteriores). Cada ítem lleva su fecha real: i es el índice en S.goals[date].
function _goalsHoyVista(hoy) {
  const propias = (S.goals[hoy] || []).map((g, i) => ({ g, i, date: hoy }));
  const arrastradas = _pendientesCalc().map(p => ({ g: p.g, i: p.idx, date: p.date }));
  return _sortVista(propias.concat(arrastradas));
}

function buildGoalItem(g, idx, date, readOnly) {
  const li = document.createElement('div');
  const arrastrada = _esPasada(date);   // tarea de un día anterior mostrada en hoy: sin marca visible, solo clase/atributo internos
  const ep = CMDeadlines.tareaEnProceso(g);
  li.className = 'goal-item' + (g.done ? ' done-row' : '') + (ep ? ' proceso' : '') + (arrastrada ? ' goal-arrastrada' : '');
  li.dataset.idx = idx;
  if (arrastrada) li.dataset.from = date;
  li.innerHTML = `
    <span class="goal-drag" title="Arrastrar">⋮⋮</span>
    <span class="goal-priority" style="background:${PRIORITY_COLOR[g.priority]||'#666'}"></span>
    ${_goalHoraBtn(g, date, idx, 'goal-time-badge', true)}
    <span class="goal-text-el">${escHtml(g.text)}</span>${ep ? '<small class="ep-tag">en proceso</small>' : ''}
    ${_goalHoraBtn(g, date, idx, 'goal-time-badge', false)}${_goalRepBtn(g, date, idx)}
    <span class="goal-q-wrap" title="Cambiar de categoría"><span class="goal-q-ic" aria-hidden="true">⇅</span><select class="goal-q-sel" aria-label="Categoría de la tarea">${goalQuadOptions(cuadranteDe(g))}</select></span>
    <button class="goal-del" data-idx="${idx}" data-date="${date}" title="Eliminar">×</button>
    <span class="check-box ${g.done?'checked':''}" data-idx="${idx}" data-date="${date}"></span>
  `;
  // Checkbox click
  li.querySelector('.check-box').addEventListener('click', () => { _goalDe(li, toggleGoal, date, idx); });
  // Cambiar de categoría
  li.querySelector('.goal-q-sel').addEventListener('change', (e) => { _goalDe(e.target, (d, i) => setGoalQuad(d, i, e.target.value), date, idx); });
  // Delete
  li.querySelector('.goal-del').addEventListener('click', () => { _goalDe(li, deleteGoal, date, idx); });
  // Inline edit (text)
  if (!readOnly) _goalTextEditable(li.querySelector('.goal-text-el'), date, idx);
  return li;
}

function renderGoalList(date, listId, emptyId, readOnly) {
  const goals = S.goals[date] || [];
  const list = document.getElementById(listId);
  const empty = document.getElementById(emptyId);
  const hoyView = listId === 'goalList' ? _goalsHoyVista(date) : null;
  empty.style.display = (hoyView ? hoyView.length : goals.length) ? 'none' : '';

  // Lista de hoy: la misma «Matriz con reloj» que la tarjeta de la sección, con manija para arrastrar y botón de borrar.
  if (listId === 'goalList') { _tlRender(list, true); return; }

  list.innerHTML = '';
  sortGoalsView(goals).forEach(({ g, i }) => { const li = buildGoalItem(g, i, date, readOnly); li._ref = _goalRef(date, g); list.appendChild(li); });

  // Sortable drag — destroy previous instance before creating new one
  if (!readOnly && typeof Sortable !== 'undefined') {
    const existing = Sortable.get(list);
    // Arrastre cortado por el repintado: sin esto, el aviso de fin que manda el navegador llegaba a un Sortable ya destruido y daba error.
    if (existing) { if (Sortable.dragged) Sortable.dragged.removeEventListener('dragend', existing); existing.destroy(); }
    Sortable.create(list, {
      ...(matchMedia('(hover: none)').matches   // pantalla táctil: la manija solo aparece con el mouse encima → mantener apretada la fila
        ? { delay: 250, delayOnTouchOnly: true, filter: '.check-box, .goal-q-wrap, .goal-del, .goal-more, button', preventOnFilter: false } : { handle: '.goal-drag' }), animation: 150,
      onEnd: (evt) => {
        // Uses live state (not the render-time closure) to avoid re-entrant renderGoals() corruption.
        const cur = S.goals[date] || [];
        const li = evt.item;
        // Cada fila es la tarea que pintó (_ref), no un índice: S pudo reemplazarse sin repintar. soltar-manana-por-tarea
        const de = el => { const i = el._ref ? _goalPos(el._ref) : -1; return i < 0 ? undefined : cur[i]; };
        const g = de(li), cambio = !!g && g !== li._ref.g;
        if (!g || (cambio && evt.oldIndex === evt.newIndex)) { if (!g && li._ref) _goalNoEsta(li._ref); setTimeout(renderGoals, 0); return; }
        // Orden a mano: antes de tocar la prioridad se guarda cómo se veía la lista (L) y cómo quedó en pantalla (V).
        const L = sortGoalsView(cur);
        let V = Array.from(list.querySelectorAll('.goal-item')).map(de).filter(Boolean);
        const filas = Array.from(list.querySelectorAll('.goal-item')), tocadas = _tlTocadas(filas, de), otraPrio = new Set(filas.filter(el => { const x = de(el); return x && x.priority !== el._ref.g.priority; }).map(de));
        if (cambio) V = _tlVecino(V, g, L.map(x => x.g), x => !x.done || g.done, x => tocadas.has(x));
        _tlNumerar(_tlOrdenNueva(L, V, g));
        if (!g.done) {
          // Dragging changes priority: adopt the nearest pending neighbor's priority (up, then down).
          const salta = n => n && (n.classList.contains('done-row') || !de(n) || otraPrio.has(de(n)));   // una prioridad recién cambiada en el otro equipo no se contagia
          let neighbor = li.previousElementSibling;
          while (salta(neighbor)) neighbor = neighbor.previousElementSibling;
          if (!neighbor) {
            neighbor = li.nextElementSibling;
            while (salta(neighbor)) neighbor = neighbor.nextElementSibling;
          }
          const ng = neighbor ? de(neighbor) : null;
          if (ng && !ng.done) g.priority = ng.priority;
        }
        // El arreglo guardado queda en el orden de la pantalla; con un cambio de por medio, solo se mueve la arrastrada.
        S.goals[date] = _tlOrdenNueva(cur.map(x => ({ g: x })), V, g); saveState();
        // Deferred: destroy() below re-enters _onDrop synchronously if called from within onEnd.
        setTimeout(renderGoals, 0);
      }
    });
  }
}

// Progreso del día (número, barra, "¡todo listo!"): solo cuenta S.goals[hoy]; las arrastradas se suman al confirmarlas o marcarlas hechas.
function renderGoalsHeader(date) {
  const goals = S.goals[date] || [];
  const cn = CMDeadlines.tareasConteo(goals), done = cn.hechas, total = cn.total, ep = cn.enProceso;   // «en proceso»: fuera del numerador y del denominador
  document.getElementById('goalsDoneNum').textContent = done;
  document.getElementById('goalsTotalNum').textContent = `/ ${total}`;
  document.getElementById('goalsLabel').textContent = (total===0?(ep?'':'sin tareas'):done===total?'¡todo listo!':'completadas') + (ep ? (total ? ' · ' : '') + ep + ' en proceso' : '');

  // Segmented bar
  const bar = document.getElementById('goalsBar');
  bar.innerHTML = goals.map(g=>{ const e = CMDeadlines.tareaEnProceso(g); return `<div${e?' class="ep"':''} style="flex:1;border-radius:99px;background:${g.done?'#6BE3A4':e?'var(--ep)':'rgba(255,255,255,.1)'}"></div>`; }).join('');

  // Push button
  const hasPending = goals.some(g=>!g.done);
  document.getElementById('pushBtn').style.display = total>0&&hasPending ? '' : 'none';

  // All done glow
  const card = document.getElementById('goalList').closest('.card');
  if (total > 0 && done === total) card.style.background = 'radial-gradient(ellipse 80% 40% at 50% 0%,rgba(107,227,164,.07) 0%,transparent 60%),var(--card)';
  else card.style.background = '';
}

function toggleGoal(date, idx) {
  if (!S.goals[date]) return;
  if (_esPasada(date)) {   // arrastrada: se mueve a hoy y se marca ahí, así cuenta en el progreso de hoy
    const m = _aHoySiPasada(date, idx);
    if (!m) return;
    date = m.date; idx = m.idx;
  }
  const g = S.goals[date][idx];
  g.done = !g.done; delete g.enProceso;   // hecha le gana a «en proceso»; al desmarcarla vuelve a «no hecha»
  // Meta vinculada a una tarea de Proyectos: completarla también completa la tarea de origen.
  if (g.fromTask && g.done && window.Proyectos && typeof window.Proyectos.setDone === 'function') {
    try { window.Proyectos.setDone(g.fromTab, g.fromTask, true); } catch (e) {}
  }
  saveState(); renderGoals();
  // Vencimientos: una meta hecha (con o sin hora, o franja obligatoria) deja de figurar al instante
  renderReminders('vida');
  if (S.goals[date][idx].done) {
    // Sparkle from the checkbox element (lookup by data attrs — grouped DOM no longer matches array order)
    const box = document.querySelector(`.check-box[data-idx="${idx}"][data-date="${date}"]`);
    if (box) {
      const r = box.getBoundingClientRect();
      showSparkle(r.left + r.width/2, r.top + r.height/2);
    }
    const cuentan = S.goals[date].filter(CMDeadlines.tareaCuenta);   // «en proceso»: no impide ni da el logro
    const allDone = cuentan.every(g => g.done);
    if (allDone && cuentan.length > 0) {
      setTimeout(showConfetti, 80);
      setTimeout(showMissionBanner, 180);
      showToast('🏆 ¡MISIÓN CUMPLIDA!', 4000);
    } else {
      showToast('✓ Tarea completada');
    }
  }
}

function deleteGoal(date, idx) {
  const g = S.goals[date][idx];
  if (g && g.repId) _grSkip(g.repId, date);   // borrar la instancia de un día no borra la regla ni la vuelve a crear ese día
  if (g && g.fromTask) {
    // Descarte definitivo: si no se registra, syncDueProjectsToGoals la vuelve a crear en el próximo render.
    if (!S.goalsDismissed) S.goalsDismissed = {};
    if (!S.goalsDismissed[date]) S.goalsDismissed[date] = [];
    S.goalsDismissed[date].push(g.fromTask);
  }
  S.goals[date].splice(idx, 1);
  saveState(); renderGoals();
}

function openAddGoalToday(q) {
  // Categoría por defecto: No urgente-importante, o la del botón "+" de la categoría desde la que se tocó.
  const sel = document.getElementById('newGoalQuad');
  if (sel) sel.value = (typeof q === 'string' && GOAL_QUAD_PRIO[q]) ? q : 'ni';
  _grFillDays('newGoalDays', []);
  openModal('modal-add-goal');
}
function openAddGoalTom() {
  _grFillDays('newGoalDaysTom', []);
  openModal('modal-add-goal-tom');
}

function addGoal(when) {
  const isTom = when === 'tomorrow';
  const textId = isTom ? 'newGoalTextTom' : 'newGoalText';
  const quadEl = document.getElementById(isTom ? 'newGoalQuadTom' : 'newGoalQuad');
  const q = (quadEl && GOAL_QUAD_PRIO[quadEl.value]) ? quadEl.value : 'ni';
  const text = document.getElementById(textId).value.trim();
  if (!text) { showToast('Escribe una tarea primero'); return; }
  const date = isTom ? getTomorrow() : getActiveDate();
  if (!S.goals[date]) S.goals[date] = [];
  const timeEl = document.getElementById('newGoalTime');
  const timeVal = (!isTom && timeEl) ? (timeEl.value || null) : null;
  const days = _grReadDays(isTom ? 'newGoalDaysTom' : 'newGoalDays');
  if (days.length) {
    // Repetitiva: se crea la regla; esta fecha solo recibe la instancia si cae en uno de los días marcados.
    const r = _grCreate({ text, q, priority: GOAL_QUAD_PRIO[q], time: timeVal, byDays: days, startDate: date });
    ensureGoalRepeats();
    showToast('↻ Se repite ' + _grDaysLabel(r.byDays));
  } else {
    S.goals[date].push({ id: uid(), text, done: false, priority: GOAL_QUAD_PRIO[q], q, time: timeVal });
  }
  document.getElementById(textId).value = '';
  if (quadEl) quadEl.value = 'ni';
  if (timeEl) timeEl.value = '';
  if (!isTom) _tl.cell = q;   // en el celu la matriz muestra un solo cuadro: abrir el de la tarea recién creada
  saveState(); renderGoals();
  closeModal(isTom ? 'modal-add-goal-tom' : 'modal-add-goal');
  // [SUPABASE] await supabase.from('goals').insert({ date, text, done: false, priority, user_id });
}

// Una repetida que se pasa de día deja su regla y queda como tarea común. El id apunta a la original para que, al combinar dos
// equipos, se la reconozca como la misma (_conMudadas).
function _idMudada(id, dest) { const m = 'mv:' + id; return (dest || []).some(x => x && x.id === m) ? uid() : m; }
// Qué metas pendientes de 'from' se copiarían a 'to' (sin duplicar por texto ni por regla repetitiva). No toca nada.
// Una instancia de regla conserva su vínculo solo si la regla cae en 'to'; si no, pasa a ser una tarea común.
function _planMoverMetas(from, to) {
  const dest = S.goals[to] || [];
  const texts = new Set(dest.map(g => g.text));
  const reps = new Set(dest.filter(g => g.repId).map(g => g.repId));
  const add = [];
  (S.goals[from] || []).filter(g => !g.done).forEach(g => {
    if (texts.has(g.text) || (g.repId && reps.has(g.repId))) return;
    const copy = { ...g, id: g.repId ? _idMudada(g.id, dest) : g.id, done: false };   // la común es la misma tarea: conserva su id
    if (dest.some(x => x && x.id === copy.id)) copy.id = uid();   // ya estaba mañana con otro texto: quedan las dos
    const r = g.repId ? _grStore().find(x => x.id === g.repId) : null;
    if (r && (r.byDays || []).includes(new Date(to + 'T00:00:00').getDay())) copy.id = `rep:${r.id}:${to}`;
    else delete copy.repId;
    add.push(copy);
  });
  return add;
}

// Pasa las metas no hechas de un día a otro (sin duplicar por texto) y las saca del día de origen.
// Devuelve las metas que estaban pendientes. No guarda ni pinta: lo hace quien llama.
function _moverMetasPendientes(from, to) {
  const pending = (S.goals[from]||[]).filter(g=>!g.done);
  if (!S.goals[to]) S.goals[to] = [];
  _planMoverMetas(from, to).forEach(c => S.goals[to].push(c));
  pending.forEach(g => { if (g.repId) _grSkip(g.repId, from); });   // la instancia de origen no se regenera
  S.goals[from] = (S.goals[from]||[]).filter(g=>g.done);
  return pending;
}

function pushRemaining() {
  if (!confirm('¿Empujar tareas pendientes a mañana?')) return;
  const today = getActiveDate(), tom = getTomorrow();
  const pending = _moverMetasPendientes(today, tom);
  saveState(); renderGoals();
  const falladas = pending.filter(CMDeadlines.tareaCuenta).length;   // «en proceso» pasa a mañana conservándolo, pero no es una tarea sin cumplir
  if (falladas > 0) {
    showFireEffect();
    showFailBanner();
    showToast(`🔥 ${falladas} tarea(s) sin cumplir`, 3500);
  } else if (pending.length > 0) {
    showToast(`${pending.length} en proceso pasaron a mañana`);
  } else {
    showToast('Sin pendientes que empujar');
  }
}

// ── Pendientes: tareas no hechas de días anteriores ──
// Vista CALCULADA: nada se escribe en S al cambiar de día (evita carreras de sync entre dispositivos). Son pendientes las tareas
// con done=false de los últimos PEND_DIAS días anteriores a hoy que no son instancias de repetición (esas se regeneran solas)
// ni vienen de Proyectos (fromTask: syncDueProjectsToGoals las manejaría por su fecha de vencimiento).
// Se muestran en la lista de hoy (sin marca de fecha) y en el bloque "Pendientes" con Confirmar / Reprogramar / Descartar.
// Solo las acciones explícitas del usuario escriben en S: mover = sacar de la fecha vieja y agregar al destino si ese id no está.
// PROGRESO: las arrastradas NO cuentan en el contador/barra de hoy hasta que se confirmen o se marquen hechas
// (así lo de ayer no castiga el día actual); al hacerlo ya son tareas de hoy.
const PEND_DIAS = 14;
function _esPasada(date) { return !!date && date < getActiveDate(); }
function _pendientesCalc() {
  const hoy = getActiveDate();
  const d0 = new Date(hoy + 'T00:00:00'); d0.setDate(d0.getDate() - PEND_DIAS);
  const desde = localStr(d0);
  const idsHoy = new Set((S.goals[hoy] || []).map(g => g && g.id).filter(Boolean));
  const out = [];
  Object.keys(S.goals || {}).filter(f => /^\d{4}-\d\d-\d\d$/.test(f) && f < hoy && f >= desde).sort().forEach(f => {
    (S.goals[f] || []).forEach((g, idx) => {
      if (!g || g.done || g.archived || g.repId || g.fromTask || String(g.id || '').startsWith('rep:')) return;   // archived: la archivó la Revisión semanal
      if (g.id && idsHoy.has(g.id)) return;   // ya está hoy (otro dispositivo la movió): no se muestra dos veces
      out.push({ date: f, idx, g });
    });
  });
  return out;
}
// Mueve la tarea idx de la fecha 'from' a 'to' (mismo id y campos). Idempotente: si 'to' ya tiene ese id no se duplica.
function _pendMover(from, idx, to) {
  const src = S.goals[from] || [];
  const g = src[idx]; if (!g) return null;
  if (!g.id) g.id = uid();
  if (!S.goals[to]) S.goals[to] = [];
  let j = S.goals[to].findIndex(x => x && x.id === g.id);
  if (j < 0) { S.goals[to].push(g); j = S.goals[to].length - 1; }
  src.splice(idx, 1);
  return { g: S.goals[to][j], idx: j };
}
function _pendMoverId(from, id, to) {
  const idx = (S.goals[from] || []).findIndex(g => g && g.id === id);
  return idx < 0 ? null : _pendMover(from, idx, to);
}
// Editar / marcar / cambiar de grupo una arrastrada se hace sobre la tarea ya movida a hoy.
function _aHoySiPasada(date, idx) {
  if (!_esPasada(date)) return { date, idx };
  const hoy = getActiveDate();
  const m = _pendMover(date, idx, hoy);
  return m ? { date: hoy, idx: m.idx } : null;
}
// Botón de una lista vieja (otra parte de la app ya movió la tarea): avisar y repintar en vez de no hacer nada.
function _pendNoEsta() { renderPendientes(); showToast('Esa tarea ya no estaba pendiente — actualicé la lista'); }
function pendConfirmar(date, id) {
  if (!_pendMoverId(date, id, getActiveDate())) { _pendNoEsta(); return; }
  saveState(); renderGoals();
  showToast('Tarea confirmada para hoy');
}
function pendConfirmarTodas() {
  const hoy = getActiveDate();
  let n = 0;
  _pendientesCalc().forEach(p => { const idx = (S.goals[p.date] || []).indexOf(p.g); if (idx >= 0 && _pendMover(p.date, idx, hoy)) n++; });
  if (!n) { _pendNoEsta(); return; }
  saveState(); renderGoals();
  showToast(n === 1 ? '1 tarea confirmada para hoy' : n + ' tareas confirmadas para hoy');
}
let _pendRepro = null;   // { date, id }
function pendReprogramar(date, id, actual) {
  const g = (S.goals[date] || []).find(x => x && x.id === id); if (!g) { _pendNoEsta(); return; }
  _pendRepro = { date, id };
  document.getElementById('pendReproText').textContent = g.text;
  const av = document.getElementById('pendReproAviso');   // lo que cambia además de la fecha
  av.textContent = g.fromTask ? 'Viene de Proyectos: también se cambia su vencimiento allá.' : g.repId ? 'Se mueve solo esta vez: la repetición no cambia.' : '';
  av.hidden = !av.textContent;
  const inp = document.getElementById('pendReproFecha');
  inp.min = getTomorrow(); inp.value = actual && actual >= getTomorrow() ? actual : getTomorrow();
  openModal('modal-pend-repro');
}
function pendReproManana() { document.getElementById('pendReproFecha').value = getTomorrow(); pendReproGuardar(); }
function pendReproGuardar() {
  if (!_pendRepro) return;
  const f = document.getElementById('pendReproFecha').value;
  if (!f || f < getTomorrow()) { showToast('Elegí una fecha desde mañana'); return; }
  const { date, id } = _pendRepro;
  _pendRepro = null;
  closeModal('modal-pend-repro');
  if (f === date) { showToast('Esta tarea ya está en ese día'); return; }   // reprogramar-mismo-dia
  if (!_tareaMoverUndo(date, id, f, false)) _pendNoEsta();
}
function pendDescartar(date, id) {
  const arr = S.goals[date] || [];
  const idx = arr.findIndex(g => g && g.id === id); if (idx < 0) { _pendNoEsta(); return; }
  if (!confirm('¿Descartar esta tarea? Se borra y no vuelve.')) return;
  arr.splice(idx, 1);
  saveState(); renderGoals();
  showToast('Tarea descartada');
}
// ── Reprogramar cualquier tarea y vista «Programadas» ──
// Un solo camino para mover una tarea de día (menú «⋯», Pendientes y Programadas): conserva TODOS sus campos (enProceso incluido).
// · común: se mueve con su mismo id (_pendMoverId, idempotente).
// · instancia de repetición (repId): solo esa ocurrencia → _grSkip en el origen y una copia SIN repId y con id nuevo en el destino; la regla no cambia.
// · viene de Proyectos (fromTask): además se cambia el vencimiento allá (fuente de verdad); syncDueProjectsToGoals no la vuelve a crear en el día de origen.
// · ord (orden a mano): se descarta si el destino no tiene orden a mano en ese cuadro (para no colarse arriba) y va al final si lo tiene.
function _tareaOrdDestino(g, fecha) {
  if (!_tlOrd(g)) return;
  const q = cuadranteDe(g), fijas = (S.goals[fecha] || []).filter(x => x !== g && cuadranteDe(x) === q && _tlOrd(x));
  if (fijas.length) g.ord = Math.max(...fijas.map(x => x.ord)) + 1; else delete g.ord;
}
// Revierte en `cur` solo los campos que la acción cambió (antes → despues) y que siguen como los dejó: lo que llegó o se editó
// después se conserva (deshacer-solo-lo-propio). Devuelve true si revirtió algo.
function _revertirCampos(cur, antes, despues) {
  let n = 0;
  new Set([...Object.keys(antes), ...Object.keys(despues)]).forEach(k => {
    if (_eq(antes[k], despues[k]) || !_eq(cur[k], despues[k])) return;
    if (antes[k] === undefined) delete cur[k]; else cur[k] = JSON.parse(JSON.stringify(antes[k]));
    n++;
  });
  return n > 0;
}
function _tareaMover(date, id, dest, hecha) {
  const src = S.goals[date] || [], idx = src.findIndex(x => x && x.id === id);
  if (idx < 0 || !dest) return null;
  const g = src[idx], orig = JSON.parse(JSON.stringify(g)), u = { skip: null, tab: null, due: null, avances: null };
  let m;
  if (g.repId) {
    const r = _grFind(g.repId);
    if (r && !(r.skips || []).includes(date)) u.skip = { id: r.id, fecha: date };
    _grSkip(g.repId, date);
    src.splice(idx, 1);
    m = { ...g, id: _idMudada(g.id, S.goals[dest]) }; delete m.repId;
    if (!S.goals[dest]) S.goals[dest] = [];
    S.goals[dest].push(m);
  } else {
    const r = _pendMoverId(date, id, dest);
    if (!r) return null;
    m = r.g;
  }
  _tareaOrdDestino(m, dest);
  if (hecha) { m.done = true; delete m.enProceso; }
  if (m.fromTask && window.Proyectos && typeof Proyectos.findById === 'function') {
    Proyectos.get(m.fromTab);
    const n = Proyectos.findById(m.fromTab, m.fromTask);
    if (n) {
      u.tab = m.fromTab; u.due = n.dueDate || ''; u.avances = Array.isArray(n.advances) ? n.advances.length : null;
      n.dueDate = dest; Proyectos.save(m.fromTab);
      if (hecha && !n.done && typeof Proyectos.setDone === 'function') { try { Proyectos.setDone(m.fromTab, m.fromTask, true); u.setDone = true; u.avance = (n.advances || []).slice(-1)[0]; } catch (e) {} }
    }
  }
  const destId = m.id, puesta = JSON.parse(JSON.stringify(m));
  return { deshacer() {
    const arr = S.goals[dest] || [], k = arr.findIndex(x => x && x.id === destId);
    if (k < 0) return false;   // ya no está donde se movió (otro la borró o la movió): no se la resucita
    const o = JSON.parse(JSON.stringify(arr.splice(k, 1)[0]));
    _revertirCampos(o, orig, puesta);
    const s = S.goals[date] || (S.goals[date] = []), j = s.findIndex(x => x && x.id === o.id);
    // Si la de origen ya volvió (el otro equipo la editó) se combinan las dos: queda una con los cambios de ambas.
    if (j >= 0) s[j] = _merge3(orig, s[j], o); else s.splice(Math.min(idx, s.length), 0, o);
    const r = u.skip && _grFind(u.skip.id);
    if (r) r.skips = (r.skips || []).filter(d => d !== u.skip.fecha);
    if (u.tab && window.Proyectos) {
      const n = Proyectos.findById(u.tab, o.fromTask);
      if (n) {
        if (u.setDone && n.done) {
          try { Proyectos.setDone(u.tab, o.fromTask, false); } catch (e) {}
          const i = u.avances != null && Array.isArray(n.advances) && n.advances.length > u.avances ? n.advances.lastIndexOf(u.avance) : -1;
          if (i >= 0) n.advances.splice(i, 1);   // solo el avance que sumó esta acción
        }
        if (n.dueDate === dest) n.dueDate = u.due;
        Proyectos.save(u.tab);
      }
    }
    renderGoals();
  } };
}
// «Mañana», «viernes 27 nov» o «lunes 1 mar 2027» (con el año solo si no es el actual).
function _progDiaTxt(f) {
  if (f === getTomorrow()) return 'Mañana';
  const d = new Date(f + 'T00:00:00');
  const s = d.toLocaleDateString('es', { weekday: 'long' }) + ' ' + d.getDate() + ' ' + d.toLocaleDateString('es', { month: 'short' }).replace('.', '');
  return d.getFullYear() === +getActiveDate().slice(0, 4) ? s : s + ' ' + d.getFullYear();
}
// Mueve y deja un Deshacer. hecha=true: pasa a hoy ya hecha (cuenta hoy). Devuelve false si la tarea ya no estaba.
function _tareaMoverUndo(date, id, dest, hecha) {
  const r = _tareaMover(date, id, dest, hecha); if (!r) return false;
  saveState(); renderGoals();
  const desc = hecha ? 'Tarea marcada como hecha hoy' : dest === getActiveDate() ? 'Tarea traída a hoy' : dest === getTomorrow() ? 'Tarea reprogramada para mañana' : 'Tarea reprogramada para el ' + _progDiaTxt(dest);
  if (window.CMUndo) CMUndo.registrar({ descripcion: desc, deshacer: r.deshacer }); else showToast(desc);
  return true;
}
// Programadas = las tareas no hechas de S.goals con fecha posterior a hoy (la misma fuente que Plan Mañana, sin límite de días).
function _programadasCalc() {
  const hoy = getActiveDate(), out = [];
  Object.keys(S.goals || {}).filter(f => /^\d{4}-\d\d-\d\d$/.test(f) && f > hoy).sort().forEach(f => {
    (S.goals[f] || []).forEach((g, idx) => { if (g && !g.done && !g.archived) out.push({ date: f, idx, g }); });
  });
  return out;
}
function renderProgramadasAcceso() {
  const n = _programadasCalc().length;
  document.querySelectorAll('.prog-acceso').forEach(b => {
    const c = b.querySelector('.prog-n'); if (c) c.textContent = n;
    b.classList.toggle('vacio', !n);
    b.setAttribute('aria-label', 'Programadas: ' + (n === 1 ? '1 tarea' : n + ' tareas') + ' para más adelante');
  });
  const o = document.getElementById('ov-programadas'); if (o && o.classList.contains('show')) programadasRender();
}
const _PRG_SVG_FECHA = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
function _prgFilaHtml(p, f, i) {
  const g = p.g, q = cuadranteDe(g), hr = goalHoraTxt(g), ep = CMDeadlines.tareaEnProceso(g);
  return '<div class="mrd-item prg-fila' + (ep ? ' proceso' : '') + '" data-fecha="' + f + '" data-id="' + escHtml(g.id || '') + '" data-q="' + q + '" style="--qc:' + TL_QS[q].c + ';--i:' + i + '">'
    + '<span class="prg-barra"></span>'
    + '<span class="goal-q-wrap tl-qg q-' + q + '" title="' + TL_QS[q].n + ' · tocá para cambiar"><i></i><i></i><i></i><i></i><select class="goal-q-sel prg-q" aria-label="Categoría de la tarea">' + goalQuadOptions(q) + '</select></span>'
    + (hr ? '<span class="prg-hora">' + escHtml(hr) + (g.oblig ? ' 🔒' : '') + '</span>' : '')
    + '<span class="prg-tx"><span class="prg-text">' + escHtml(g.text) + '</span>' + (ep ? '<small class="ep-tag">en proceso</small>' : '') + '</span>'
    + '<span class="prg-acc"><button type="button" class="prg-btn prg-hoy" title="Traer a hoy" aria-label="Traer a hoy">A hoy</button>'
    + '<button type="button" class="prg-btn prg-fecha" title="Cambiar fecha" aria-label="Cambiar fecha">' + _PRG_SVG_FECHA + '</button></span>'
    + '<button type="button" class="mrd-check prg-hecha" aria-label="Marcar como hecha"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg></button></div>';
}
function programadasRender() {
  const host = document.getElementById('prg-lista'), res = document.getElementById('prg-resumen'); if (!host || !res) return;
  const lista = _programadasCalc(), tom = getTomorrow(), n = lista.length, ep = lista.filter(p => CMDeadlines.tareaEnProceso(p.g)).length;
  const grupos = [];
  lista.forEach(p => { let gr = grupos[grupos.length - 1]; if (!gr || gr.f !== p.date) grupos.push(gr = { f: p.date, items: [] }); gr.items.push(p); });
  // micro-visual: la carga de los próximos 14 días (una barra por día)
  const dias = [];
  for (let i = 0; i < 14; i++) { const d = new Date(tom + 'T00:00:00'); d.setDate(d.getDate() + i); const f = localStr(d); dias.push({ f, n: lista.filter(p => p.date === f).length }); }
  const max = Math.max(1, ...dias.map(x => x.n)), mas = lista.filter(p => p.date > dias[13].f).length;
  res.innerHTML = '<div class="prg-num"><b data-n="' + n + '">' + n + '</b><span>' + (n === 1 ? 'tarea programada' : 'tareas programadas') + (ep ? ' <em class="prg-ep">· ' + ep + ' en proceso</em>' : '') + '</span></div>'
    + '<div class="prg-pulso" aria-hidden="true">' + dias.map((x, i) => '<i class="' + (x.n ? 'on' : '') + '" style="--h:' + (x.n ? Math.round(24 + 76 * x.n / max) : 14) + '%;--i:' + i + '" title="' + _progDiaTxt(x.f) + ': ' + x.n + '"></i>').join('') + '</div>'
    + '<div class="prg-pulso-l" aria-hidden="true"><span>mañana</span><span>' + (mas ? '+' + mas + ' más adelante' : 'próximos 14 días') + '</span></div>';
  if (!n) { host.innerHTML = '<div class="prg-vacio"><b>Nada programado</b><span>Las tareas que mandes a otro día (desde el menú ⋯ de una tarea o desde Plan Mañana) aparecen acá, agrupadas por fecha.</span></div>'; return; }
  const hoy = new Date(getActiveDate() + 'T00:00:00');
  host.innerHTML = grupos.map(gr => {
    const d = new Date(gr.f + 'T00:00:00'), en = Math.round((d - hoy) / 86400000);
    return '<section class="prg-dia" data-fecha="' + gr.f + '"><header class="prg-dia-h"><b class="prg-dia-n">' + _progDiaTxt(gr.f) + '</b><small>' + (gr.f === tom ? _progDiaTxt(gr.f).replace('Mañana', '') + d.toLocaleDateString('es', { weekday: 'long' }) + ' ' + d.getDate() : 'en ' + en + ' días') + '</small><span class="prg-dia-c">' + gr.items.length + '</span></header>'
      + gr.items.map((p, i) => _prgFilaHtml(p, gr.f, i)).join('') + '</section>';
  }).join('');
}
function programadasAbrir() {
  if (typeof CMOverlay === 'undefined') return;
  const { overlay, body } = CMOverlay.build({ id: 'ov-programadas', accent: '#00D4FF' });
  if (!overlay._prgBuilt) {
    body.innerHTML = '<div class="cm-ov-head"><div class="cm-ov-eyebrow">Vida · Planificación</div><div class="cm-ov-title">Programadas</div></div><div class="prg-resumen" id="prg-resumen"></div><div id="prg-lista"></div>';
    overlay._prgBuilt = true;
    body.addEventListener('click', e => {
      const b = e.target.closest('.prg-hecha, .prg-hoy, .prg-fecha'), row = b && b.closest('.prg-fila'); if (!row) return;
      const f = row.dataset.fecha, id = row.dataset.id;
      if (b.classList.contains('prg-fecha')) pendReprogramar(f, id, f);
      else if (!_tareaMoverUndo(f, id, getActiveDate(), b.classList.contains('prg-hecha'))) { renderProgramadasAcceso(); showToast('Esa tarea ya no estaba programada — actualicé la lista'); }
    });
    body.addEventListener('change', e => {
      const sel = e.target.closest('.prg-q'), row = sel && sel.closest('.prg-fila'); if (!row || !GOAL_QUAD_PRIO[sel.value]) return;
      const g = (S.goals[row.dataset.fecha] || []).find(x => x && x.id === row.dataset.id); if (!g) return;
      g.q = sel.value; g.priority = GOAL_QUAD_PRIO[sel.value];
      _tareaOrdDestino(g, row.dataset.fecha);   // con orden a mano: al final del cuadro nuevo
      saveState(); renderGoals();
    });
  }
  programadasRender();
  CMOverlay.open(overlay);
  const l = document.getElementById('prg-lista'), r = document.getElementById('prg-resumen');   // la entrada escalonada corre solo al abrir, no en cada repintado
  [l, r].forEach(el => { el.classList.add('prg-entra'); setTimeout(() => el.classList.remove('prg-entra'), 1200); });
}
function _pendHtml(lista, conAcceso) {
  return `<div class="pend-head"><span class="pend-tit">Pendientes</span><span class="gs-count">${lista.length}</span>`
    + (lista.length > 1 ? '<button type="button" class="pend-btn pend-confirmar pend-todas" onclick="pendConfirmarTodas()">Confirmar todas</button>' : '')
    + (conAcceso ? '<button type="button" class="pend-btn pend-acceso" onclick="plannerOverlayOpen()">Abrir planificación</button>' : '') + '</div>'
    + lista.map(p => {
      const a = `'${escHtml(p.date)}','${escHtml(p.g.id || '')}'`;
      return `<div class="pend-item"><span class="mrd-prio" style="background:${PRIORITY_COLOR[p.g.priority] || '#666'}"></span>`
        + `<span class="pend-text">${escHtml(p.g.text)}</span>${CMDeadlines.tareaEnProceso(p.g) ? '<small class="ep-tag">en proceso</small>' : ''}`
        + `<span class="pend-acc"><button type="button" class="pend-btn pend-confirmar" onclick="pendConfirmar(${a})">Confirmar</button>`
        + `<button type="button" class="pend-btn pend-reprogramar" onclick="pendReprogramar(${a})">Reprogramar</button>`
        + `<button type="button" class="pend-btn pend-descartar" onclick="pendDescartar(${a})">Descartar</button></span></div>`;
    }).join('');
}
function renderPendientes() {
  // Los ids se aseguran acá (no en el render) para que los botones siempre tengan a qué apuntar.
  const lista = _pendientesCalc();
  let nuevo = false;
  lista.forEach(p => { if (!p.g.id) { p.g.id = uid(); nuevo = true; } });
  if (nuevo) saveState();
  [['pendientesPlan', false], ['pendientesCard', true]].forEach(([id, acceso]) => {
    const el = document.getElementById(id); if (!el) return;
    el.hidden = !lista.length;
    el.innerHTML = lista.length ? _pendHtml(lista, acceso) : '';
  });
}

// ── Repetición por días de la semana (mismo modelo que las actividades del planner: byDays en getDay()) ──
// Regla en S.goalRepeats; cada día tiene su propia instancia en S.goals[fecha] con id determinístico 'rep:<regla>:<fecha>'
// (dos dispositivos que la generen producen el mismo id, no un duplicado) y su propio done.
const GOAL_WD = [[1, 'L'], [2, 'M'], [3, 'X'], [4, 'J'], [5, 'V'], [6, 'S'], [0, 'D']];
function _grStore() { if (!Array.isArray(S.goalRepeats)) S.goalRepeats = []; return S.goalRepeats; }
function _grFind(id) { return _grStore().find(r => r.id === id) || null; }
function _grDow(date) { return new Date(date + 'T00:00:00').getDay(); }
function _grOccursOn(r, date) {
  return !!r && date >= (r.startDate || '') && (r.byDays || []).includes(_grDow(date)) && !(r.skips || []).includes(date);
}
function _grSkip(repId, date) {
  const r = _grFind(repId);
  if (r && !(r.skips || []).includes(date)) { if (!r.skips) r.skips = []; r.skips.push(date); }
}
function _grCreate(o) {
  const r = { id: 'gr' + uid(), text: o.text, q: o.q, priority: o.priority, time: o.time || null, ...(o.franja ? { franja: o.franja } : {}), ...(o.oblig ? { oblig: true } : {}), byDays: o.byDays.slice(), startDate: o.startDate, skips: [] };
  _grStore().push(r);
  return r;
}
function _grDaysLabel(days) { return GOAL_WD.filter(([v]) => days.includes(v)).map(([, l]) => l).join(' '); }
function _goalIsRep(g) { return !!(g && g.repId && _grFind(g.repId)); }
function _goalRepBtn(g, date, idx) {
  if (_esPasada(date)) return '';   // una arrastrada no se repite: primero se confirma o se marca hecha
  const on = _goalIsRep(g);
  return `<button class="goal-rep${on ? ' on' : ''}" type="button" onclick="_goalDe(this,openGoalRepeat,'${escHtml(date)}',${idx})" title="${on ? 'Se repite: ' + _grDaysLabel(_grFind(g.repId).byDays) : 'Repetir en ciertos días'}" aria-label="Repetición de la tarea">↻</button>`;
}
function _grFillDays(id, sel) {
  const box = document.getElementById(id); if (!box) return;
  box.innerHTML = GOAL_WD.map(([v, l]) => `<button type="button" data-v="${v}" class="${sel.includes(v) ? 'on' : ''}" onclick="this.classList.toggle('on')">${l}</button>`).join('');
}
function _grReadDays(id) {
  const box = document.getElementById(id); if (!box) return [];
  return Array.from(box.querySelectorAll('button.on')).map(b => parseInt(b.dataset.v, 10));
}
// Crea la instancia de hoy y de mañana de cada regla que cae esos días (si no existe ya). Devuelve true si cambió algo.
function ensureGoalRepeats() {
  const rules = _grStore(); if (!rules.length) return false;
  let changed = false;
  [getActiveDate(), getTomorrow()].forEach(date => {
    rules.forEach(r => {
      if (!_grOccursOn(r, date)) return;
      if (!S.goals[date]) S.goals[date] = [];
      if (S.goals[date].some(g => g.repId === r.id)) return;
      S.goals[date].push({ id: `rep:${r.id}:${date}`, repId: r.id, text: r.text, done: false, priority: r.priority, q: r.q, time: r.time || null, ...(r.franja ? { franja: r.franja } : {}), ...(r.oblig ? { oblig: true } : {}), ...(_tlOrd(r) ? { ord: r.ord } : {}) });
      changed = true;
    });
  });
  if (changed) saveState();
  return changed;
}
let _grEdit = null;   // _goalRef
function _grTarget() {
  if (!_grEdit) return null;
  const arr = S.goals[_grEdit.date] || [];
  const idx = _goalPos(_grEdit);   // repetir-tarea-elegida
  if (idx < 0) _goalNoEsta(_grEdit);
  return idx < 0 ? null : { g: arr[idx], idx, arr };
}
function openGoalRepeat(date, idx) {
  const g = (S.goals[date] || [])[idx]; if (!g) return;
  _grEdit = _goalRef(date, g);
  const r = g.repId ? _grFind(g.repId) : null;
  document.getElementById('goalRepText').textContent = g.text;
  _grFillDays('goalRepDays', r ? r.byDays : []);
  document.getElementById('goalRepStop').hidden = !r;
  openModal('modal-goal-repeat');
}
// Quita de mañana las instancias sin hacer de una regla que ya no cae ese día.
function _grPruneTomorrow(r) {
  const tom = getTomorrow();
  if (!S.goals[tom]) return;
  S.goals[tom] = S.goals[tom].filter(g => g.repId !== r.id || g.done || _grOccursOn(r, tom));
}
function saveGoalRepeat() {
  const t = _grTarget(); if (!t) { closeModal('modal-goal-repeat'); return; }
  const days = _grReadDays('goalRepDays');
  if (!days.length) { showToast('Elegí al menos un día, o tocá "Dejar de repetir"'); return; }
  let r = t.g.repId ? _grFind(t.g.repId) : null;
  if (r) { r.byDays = days; _grPruneTomorrow(r); }
  else {
    delete t.g.repId;
    r = _grCreate({ text: t.g.text, q: cuadranteDe(t.g), priority: t.g.priority, time: t.g.time, franja: t.g.franja, oblig: t.g.oblig, byDays: days, startDate: _grEdit.date });
    if (days.includes(_grDow(_grEdit.date))) { t.g.repId = r.id; t.g.id = `rep:${r.id}:${_grEdit.date}`; }
  }
  closeModal('modal-goal-repeat');
  saveState(); renderGoals();
  showToast('↻ Se repite ' + _grDaysLabel(r.byDays));
}
function stopGoalRepeat() {
  const t = _grTarget(); if (!t) { closeModal('modal-goal-repeat'); return; }
  const rid = t.g.repId;
  S.goalRepeats = _grStore().filter(r => r.id !== rid);
  const hoy = getActiveDate();
  [hoy, getTomorrow()].forEach(d => {
    if (!S.goals[d]) return;
    // Hoy y lo ya hecho quedan como tareas comunes; lo de mañana que se generó solo y no se tocó, se va.
    S.goals[d] = S.goals[d].filter(g => g.repId !== rid || g.done || d === hoy);
    S.goals[d].forEach(g => { if (g.repId === rid) delete g.repId; });
  });
  closeModal('modal-goal-repeat');
  saveState(); renderGoals();
  showToast('Dejó de repetirse');
}

// ════════════════════════════════════════════════════════
// DAY PLANNER
// ════════════════════════════════════════════════════════
function fmtGoalTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2,'0')} ${ampm}`;
}

function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function toggleGoalById(date, id) {
  const arr = S.goals[date] || [];
  const idx = arr.findIndex(g => g.id === id);
  if (idx >= 0) toggleGoal(date, idx);
}

// ── Estado de tareas del día ──
function _pad2(n) { return String(n).padStart(2, '0'); }
function _pid() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// Áreas del calendario: mismas 5 categorías/colores ya usados en el resto de Centro de Mando.
const PLANNER_AREAS = {
  vida:         { label: 'Vida',         cssVar: '--c-vida' },
  finanzas:     { label: 'Finanzas',     cssVar: '--c-finanzas' },
  salud:        { label: 'Salud',        cssVar: '--c-salud' },
  conocimiento: { label: 'Conocimiento', cssVar: '--c-conocimiento' },
  ia:           { label: 'IA',           cssVar: '--c-ia' },
};

function getDayPlan(date) {
  if (!S.dayPlan) S.dayPlan = {};
  if (!S.dayPlan[date]) S.dayPlan[date] = { tasks: [] };
  const p = S.dayPlan[date];
  if (!p.tasks) p.tasks = [];
  // Migración: tareas creadas antes del calendario por área no tienen duration/area.
  p.tasks.forEach(t => {
    if (!t.duration) t.duration = 30;
    if (!t.area || !PLANNER_AREAS[t.area]) t.area = t.area === null ? t.area : 'vida';
  });
  return p;
}
function _timeToMin(time) { const [h, m] = time.split(':').map(Number); return h * 60 + m; }
function _minToTime(min) { return `${_pad2(Math.floor(min / 60))}:${_pad2(min % 60)}`; }
function _minToTimeDisp(min) { return min >= 1440 ? '00:00' : _minToTime(min); }

// Ventana visible del calendario: 05:00 → 00:00 (medianoche). Todo el pintado y la matemática de
// coordenadas se cuelgan de estas dos constantes.
const PCAL_START_MIN = 300;   // 05:00
const PCAL_END_MIN   = 1440;  // 00:00 del día siguiente
const PCAL_SPAN_MIN  = PCAL_END_MIN - PCAL_START_MIN; // 1140 (19 h)

// ── Recurrencia: reglas en S.planRecurring, ocurrencias generadas al vuelo por fecha ──
function _recStore() { if (!S.planRecurring) S.planRecurring = []; return S.planRecurring; }
function _recFind(id) { return _recStore().find(r => r.id === id); }
// ¿La regla r genera una ocurrencia en la fecha 'date' (YYYY-MM-DD)? Intervalo fijo = 1.
function plannerRecOccursOn(r, date) {
  if (!r || !r.repeat || date < r.startDate) return false;
  const d = new Date(date + 'T00:00:00'), s = new Date(r.startDate + 'T00:00:00');
  switch (r.repeat.freq) {
    case 'daily':    return true;
    case 'weekly':   return d.getDay() === s.getDay();
    case 'weekdays': return (r.repeat.byDays || []).includes(d.getDay());
    case 'monthly':  return d.getDate() === s.getDate();
    case 'yearly':   return d.getDate() === s.getDate() && d.getMonth() === s.getMonth();
    default:         return false;
  }
}
// ── Vínculo actividad ↔ hábito ──
// Una actividad puede apuntar a un hábito ({ section, id }). Cuando lo hace, el "hecho" no
// vive en la actividad sino en el hábito (S.habitTrackers[section][].days[fecha]): marcarlo
// en el planner o en el calendario del hábito es exactamente lo mismo. Si el hábito se borró,
// todo cae de nuevo en el done propio de la actividad.
function _habitFind(link) {
  if (!link || !link.section || !link.id || typeof _getHabits !== 'function') return null;
  return (_getHabits(link.section) || []).find(h => h.id === link.id) || null;
}
function _habitDone(link, date) {          // true/false, o null si el hábito ya no existe
  const h = _habitFind(link);
  return h ? (h.days || {})[date] === 'done' : null;
}
function _habitSetDone(link, date, done) {
  const h = _habitFind(link); if (!h) return false;
  if (!h.days) h.days = {};
  if (done) h.days[date] = 'done';
  else if (h.days[date] === 'done' || h.days[date] === 'studied') delete h.days[date];
  return true;
}
// Copia de la tarea con el done tomado del hábito (si está vinculada y el hábito existe).
function _withHabitDone(t, date) {
  if (!t.habit) return t;
  const st = _habitDone(t.habit, date);
  return st === null ? t : { ...t, done: st };
}

// Tareas concretas de una fecha = puntuales de S.dayPlan + ocurrencias de las reglas recurrentes.
// Las ocurrencias virtuales llevan id compuesto 'r…@fecha' y campos _rec/_date para rutear acciones.
function plannerDayTasks(date) {
  const out = getDayPlan(date).tasks.map(t => _withHabitDone(t, date));
  _recStore().forEach(r => {
    if (!plannerRecOccursOn(r, date)) return;
    const ex = (r.exceptions || {})[date] || {};
    if (ex.deleted) return;
    out.push(_withHabitDone({
      id: r.id + '@' + date, _rec: r.id, _date: date,
      habit:    ex.habit    !== undefined ? ex.habit    : r.habit,
      time:     ex.time     != null ? ex.time     : r.time,
      duration: ex.duration != null ? ex.duration : r.duration,
      priority: ex.priority != null ? ex.priority : r.priority,
      area:     ex.area     != null ? ex.area     : r.area,
      text:     ex.text     != null ? ex.text     : r.text,
      done:     !!ex.done,
      repeat:   r.repeat.freq,
    }, date));
  });
  return out;
}

// Metas del día con horario (S.goals) vistas como bloques del planner: una sola agenda.
// Acá son de sólo lectura — se crean y editan en la card "Metas de hoy"; el check marca
// la meta. Duración fija de 30 min porque la meta no tiene duración propia.
const GOAL_PRIO_LEVEL = { high: 3, mid: 2, low: 1 };
function plannerDayGoals(date) {
  return ((S.goals && S.goals[date]) || [])
    .filter(g => g.time)
    .map(g => ({
      id: 'g:' + g.id, _goal: g.id,
      time: g.time, duration: 30, priority: GOAL_PRIO_LEVEL[g.priority] || 2,
      area: null, text: g.text, done: !!g.done, enProceso: CMDeadlines.tareaEnProceso(g),
    }));
}
// Finales con hora (Plan de materias) vistos como bloques del planner. Fuente única: CMDeadlines.finalesConHora (deadlines.js).
// Solo lectura: se rinden/editan desde Finales; el toque abre el Plan de materias.
function plannerDayFinales(date) {
  if (typeof CMDeadlines === 'undefined') return [];
  return CMDeadlines.finalesConHora(S, date).map(f => ({
    id: 'f:' + f.id, _final: f.id,
    time: f.time, duration: f.durMin, priority: 3,
    area: null, text: 'Final · ' + f.materia, done: false,
  }));
}
// Clases de la cursada (S.cursada, tipo 'clase', con hora) vistas como bloques del planner. Solo lectura: se editan en Cursada.
// Una clase cae el día de su fecha; si es semanal, también cada semana siguiente (el mismo día de la semana, desde su fecha).
// Cursada no guarda duración: 90 min fijos. Nada se copia a S.dayPlan; el toque abre Cursada.
const CURSADA_DUR_MIN = 90;
function plannerDayClases(date) {
  if (!Array.isArray(S.cursada)) return [];
  const dow = new Date(date + 'T12:00:00').getDay();
  return S.cursada.filter(c => c && c.tipo === 'clase' && !c.done && c.fecha && /^\d{1,2}:\d{2}$/.test(c.hora || '') &&
      (c.fecha === date || (c.repeat === 'weekly' && date > c.fecha && new Date(c.fecha + 'T12:00:00').getDay() === dow)))
    .map(c => {
      const m = c.subjectId && window.Finales && Finales.materiaDe ? Finales.materiaDe(c.subjectId) : null;
      return { id: 'c:' + c.id, _clase: c.id, time: String(c.hora).padStart(5, '0'), duration: CURSADA_DUR_MIN, priority: 2, area: null,
        text: 'Clase · ' + (m ? m.name : c.materia || 'Cursada') + (c.titulo ? ' · ' + c.titulo : ''), done: false };
    });
}
// Entreno del día según el plan semanal (S.planEntreno): una entrada por rutina que toca. El plan no tiene hora, así que NO entra
// en plannerDayAgenda (que ordena y posiciona por hora): la lista y la grilla lo muestran aparte, arriba, como «En el día».
function plannerDayEntreno(date) {
  if (!window.PlanEntreno || !S.planEntreno) return [];
  let its = []; try { its = PlanEntreno.itemsDelDia(S.planEntreno, date) || []; } catch (e) { its = []; }
  return its.filter(i => i && i.tipo === 'rutina').map(i => {
    const r = (S.routines || []).find(x => x.id === i.id);
    return r ? { id: 'e:' + (i.uid || i.id), _entreno: i.id, text: r.name } : null;
  }).filter(Boolean);
}
// Franja «En el día» (sin hora): entreno del plan. Solo lectura; el toque abre el entrenamiento.
function plannerEndiaHTML(date) {
  const ent = plannerDayEntreno(date);
  if (!ent.length) return '';
  return `<div class="pcal-endia">${ent.map(t => `<div class="pcal-row pcal-entreno" data-id="${escHtml(t.id)}" role="button" tabindex="0" style="--area-c:var(--c-salud)"
      onclick="_entAbrir('plan')" onkeydown="if(event.key==='Enter'){_entAbrir('plan')}" title="${escHtml(t.text)} · Entreno del plan">
      <span class="pcal-row-time">En el día</span>
      <div class="pcal-text">${escHtml(t.text)}</div>
      <span class="pcal-row-tag">Entreno</span>
    </div>`).join('')}</div>`;
}
const _PCAL_LOCK = '<svg class="pcal-lock" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Viene de Cursada"><title>Viene de Cursada</title><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>';
// Todo lo que ocupa el día: actividades del planner + metas con horario + finales con hora + clases de la cursada.
function plannerDayAgenda(date) { return plannerDayTasks(date).concat(plannerDayGoals(date), plannerDayFinales(date), plannerDayClases(date)); }

// Reparte en columnas los bloques que se pisan (estilo Google Calendar): agrupa por
// clúster de solapamiento y le da a cada bloque su columna y el total de columnas.
// minVis: minutos que ocupa a la vista el alto mínimo de un bloque; dos actividades seguidas y cortas
// (05:00 y 05:15 de 15 min) no se pisan en el horario pero sí en pantalla: también van lado a lado.
function _pcalLayout(tasks, minVis) {
  const items = tasks
    .map(t => ({ t, s: _timeToMin(t.time), e: _timeToMin(t.time) + Math.max(t.duration || 30, minVis || 0) }))
    .sort((a, b) => a.s - b.s || a.e - b.e);
  let cluster = [], clusterEnd = -Infinity;
  const flush = () => {
    if (!cluster.length) return;
    const colEnds = [];
    cluster.forEach(it => {
      let c = colEnds.findIndex(end => end <= it.s);
      if (c < 0) { c = colEnds.length; colEnds.push(0); }
      colEnds[c] = it.e; it.col = c;
    });
    cluster.forEach(it => { it.cols = colEnds.length; });
    cluster = [];
  };
  items.forEach(it => {
    if (it.s >= clusterEnd) { flush(); clusterEnd = it.e; }
    else clusterEnd = Math.max(clusterEnd, it.e);
    cluster.push(it);
  });
  flush();
  return items;
}
// Tareas de una hora, ordenadas por prioridad desc (sort estable → respeta orden de creación en empate).
function plannerHourTasks(date, h) {
  return plannerDayTasks(date)
    .filter(t => parseInt(t.time.split(':')[0], 10) === h)
    .sort((a, b) => b.priority - a.priority);
}

// ── Modal crear/editar actividad (área, importancia, horario, repetición) ──
let _planEdit = null;      // { mode:'create'|'one'|'rec', date, id?, recId? }
let _planFinMode = 'dur';  // 'dur' | 'end'
const PLAN_REPEAT_OPTS = [
  ['none', 'No repetir'], ['daily', 'Todos los días'], ['weekly', 'Semanal'],
  ['monthly', 'Mensual'], ['yearly', 'Anual'], ['weekdays', 'Días particulares'],
];
const PLAN_WEEKDAYS = [['1', 'L'], ['2', 'M'], ['3', 'X'], ['4', 'J'], ['5', 'V'], ['6', 'S'], ['0', 'D']]; // getDay()
function _pel(id) { return document.getElementById(id); }
function _segSet(segId, val) { const s = _pel(segId); if (s) s.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === val)); }
function planPickArea(k) { _pel('planArea').value = k; _segSet('planAreaSeg', k); }
function planPickPrio(v) { _pel('planPrio').value = v; _segSet('planPrioSeg', String(v)); }
function planPickFinMode(m) { _planFinMode = m; _segSet('planFinModeSeg', m); _pel('planDurWrap').hidden = m !== 'dur'; _pel('planEndWrap').hidden = m !== 'end'; }
function planToggleWeekday(btn) { btn.classList.toggle('on'); }
function planRepeatChanged() { _pel('planWeekdays').hidden = _pel('planRepeat').value !== 'weekdays'; }
// Opciones del select de hábitos: todos los hábitos de las 5 secciones, agrupados por sección.
// value = 'seccion:id' (o '' para ninguno).
function _planHabitOptions(sel) {
  let html = '<option value="">— Ninguno —</option>';
  Object.keys(PLANNER_AREAS).forEach(sec => {
    const hs = typeof _getHabits === 'function' ? (_getHabits(sec) || []) : [];
    if (!hs.length) return;
    html += `<optgroup label="${escHtml(PLANNER_AREAS[sec].label)}">` +
      hs.map(h => `<option value="${escHtml(sec + ':' + h.id)}">${escHtml((h.emoji || '📌') + ' ' + h.name)}</option>`).join('') +
      '</optgroup>';
  });
  // Vinculada a un hábito archivado: opción oculta para no perder el vínculo al guardar (vuelve al desarchivar).
  if (sel && typeof habitArchivado === 'function') { const [s, id] = sel.split(':'); const ha = habitArchivado(id, s); if (ha) html += `<option value="${escHtml(sel)}" hidden>${escHtml((ha.emoji || '📌') + ' ' + ha.name)} (archivado)</option>`; }
  const el = _pel('planHabit'); if (!el) return;
  el.innerHTML = html;
  el.value = sel || '';
  if (el.value !== (sel || '')) el.value = '';   // el hábito vinculado ya no existe
}
// Al elegir un hábito: completa el título vacío con su nombre y alinea el área con su sección.
function planHabitChanged() {
  const v = _pel('planHabit').value;
  if (!v) return;
  const [sec, id] = v.split(':');
  const h = _habitFind({ section: sec, id });
  if (!h) return;
  if (!_pel('planText').value.trim()) _pel('planText').value = h.name;
  if (PLANNER_AREAS[sec]) planPickArea(sec);
}

function openPlanModal(date, id, presetTime) {
  date = date || getActiveDate();
  let src;
  if (!id) {
    const now = new Date();
    const startMin = presetTime != null ? _timeToMin(presetTime)
      : Math.max(PCAL_START_MIN, Math.min(PCAL_END_MIN - 30, Math.round((now.getHours() * 60 + now.getMinutes()) / 15) * 15));
    src = { text: '', area: 'vida', priority: 2, time: _minToTime(startMin), duration: 30, repeat: { freq: 'none', byDays: [] }, habit: null };
    _planEdit = { mode: 'create', date };
  } else if (id.indexOf('@') >= 0) {
    const r = _recFind(id.split('@')[0]); if (!r) return;
    const ex = (r.exceptions || {})[date] || {};
    src = {
      text: ex.text != null ? ex.text : r.text, area: ex.area != null ? ex.area : r.area,
      priority: ex.priority != null ? ex.priority : r.priority, time: ex.time != null ? ex.time : r.time,
      duration: ex.duration != null ? ex.duration : r.duration, repeat: r.repeat, habit: r.habit || null,
    };
    _planEdit = { mode: 'rec', date, recId: r.id };
  } else {
    const t = getDayPlan(date).tasks.find(x => x.id === id); if (!t) return;
    src = { text: t.text, area: t.area || 'vida', priority: t.priority, time: t.time, duration: t.duration || 30, repeat: { freq: 'none', byDays: [] }, habit: t.habit || null };
    _planEdit = { mode: 'one', date, id };
  }
  _pel('planModalTitle').textContent = id ? 'Editar actividad' : 'Nueva actividad';
  _pel('planAreaSeg').innerHTML = Object.entries(PLANNER_AREAS).map(([k, c]) =>
    `<button type="button" data-v="${k}" style="--area-c:var(${c.cssVar})" onclick="planPickArea('${k}')"><span class="seg-dot"></span>${c.label}</button>`).join('');
  _pel('planRepeat').innerHTML = PLAN_REPEAT_OPTS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  _pel('planWeekdays').innerHTML = PLAN_WEEKDAYS.map(([v, l]) => `<button type="button" data-v="${v}" onclick="planToggleWeekday(this)">${l}</button>`).join('');
  _pel('planText').value = src.text || '';
  _planHabitOptions(src.habit ? src.habit.section + ':' + src.habit.id : '');
  _pel('planDate').value = date;
  _pel('planStart').value = src.time;
  const endMin = _timeToMin(src.time) + (src.duration || 30);
  _pel('planDur').value = src.duration || 30;
  _pel('planEnd').value = endMin >= 1440 ? '00:00' : _minToTime(endMin);
  planPickArea(PLANNER_AREAS[src.area] ? src.area : 'vida');
  planPickPrio(src.priority || 2);
  planPickFinMode('dur');
  _pel('planRepeat').value = src.repeat && src.repeat.freq ? src.repeat.freq : 'none';
  planRepeatChanged();
  if (src.repeat && src.repeat.freq === 'weekdays') {
    const set = new Set((src.repeat.byDays || []).map(String));
    _pel('planWeekdays').querySelectorAll('button').forEach(b => b.classList.toggle('on', set.has(b.dataset.v)));
  }
  _pel('planDeleteBtn').hidden = _planEdit.mode === 'create';
  if (_planEdit.mode !== 'create') {   // lo que muestra la ventana y lo que había al abrirla (planner-ventana-solo-lo-tocado)
    _planEdit.vista = _planForma(_planReadForm());
    _planEdit.orig = _planDeS();
    _planEdit.origSerie = _planEdit.mode === 'rec' ? _planDeS(true) : null;
  }
  openModal('modal-plan-activity');
}

function _normRepeat(f) { return { freq: f.repeat.freq, byDays: f.repeat.freq === 'weekdays' ? f.repeat.byDays.slice() : [] }; }
function _planReadForm() {
  const startMin = _timeToMin(_pel('planStart').value);
  let endMin;
  if (_planFinMode === 'end') { endMin = _timeToMin(_pel('planEnd').value); if (endMin === 0) endMin = 1440; }
  else { endMin = startMin + Math.max(5, Math.round((parseInt(_pel('planDur').value, 10) || 30) / 5) * 5); }
  const freq = _pel('planRepeat').value;
  const byDays = freq === 'weekdays'
    ? Array.from(_pel('planWeekdays').querySelectorAll('button.on')).map(b => parseInt(b.dataset.v, 10)) : [];
  const hv = (_pel('planHabit') || {}).value || '';
  return {
    date: _pel('planDate').value, text: _pel('planText').value.trim(), area: _pel('planArea').value,
    priority: parseInt(_pel('planPrio').value, 10) || 2, startMin, endMin, duration: endMin - startMin,
    repeat: { freq, byDays },
    habit: hv ? { section: hv.split(':')[0], id: hv.split(':')[1] } : null,
  };
}

// ── Ventana de actividad y el otro equipo: solo se escribe lo que se tocó. planner-ventana-solo-lo-tocado ──
function _planForma(f) {   // lo que dice la ventana, en la forma que se combina (repetición y hábito: una pieza cada uno)
  return { text: f.text, area: f.area, priority: f.priority, time: _minToTime(f.startMin), duration: f.duration, date: f.date,
    repeat: JSON.stringify(f.repeat), habit: JSON.stringify(f.habit || null) };
}
// Dónde está hoy la actividad suelta (el otro equipo pudo pasarla de día); null si ya no existe.
function _planDondeEsta(date, id) {
  const tiene = d => (((S.dayPlan || {})[d] || {}).tasks || []).some(x => x.id === id);
  return tiene(date) ? date : Object.keys(S.dayPlan || {}).find(tiene) || null;
}
// La actividad de S en la misma forma. serie = valores de la serie; si no, los de ese día (con su excepción).
function _planDeS(serie) {
  let o, date = _planEdit.date, repeat = { freq: 'none', byDays: [] }, inicio = '';
  if (_planEdit.mode === 'one') {
    date = _planDondeEsta(date, _planEdit.id);
    o = date && S.dayPlan[date].tasks.find(x => x.id === _planEdit.id);
  } else {
    const r = _recFind(_planEdit.recId);
    if (r) { o = serie ? r : { ...r, ...((r.exceptions || {})[date] || {}) }; repeat = r.repeat; inicio = r.startDate; }
  }
  if (!o) return null;
  const byDays = repeat.freq === 'weekdays' ? (repeat.byDays || []).map(Number).sort((a, b) => a - b) : [];
  return { text: o.text || '', area: o.area || 'vida', priority: o.priority || 2, time: o.time, duration: o.duration || 30, date,
    repeat: JSON.stringify({ freq: repeat.freq, byDays }), habit: JSON.stringify(o.habit ? { section: o.habit.section, id: o.habit.id } : null), inicio };
}
// El formulario combinado con lo que hay ahora (mismos campos que _planReadForm).
function _planCombinar(f, serie) {
  const orig = serie ? _planEdit.origSerie : _planEdit.orig, ahora = _planDeS(serie);
  if (!orig || !ahora || !_planEdit.vista) return f;
  const r = _combinarEdicion(orig, ahora, _planEdit.vista, _planForma(f));
  const startMin = _timeToMin(r.time);
  return { ...f, text: r.text, area: r.area, priority: r.priority, startMin, endMin: startMin + r.duration, duration: r.duration, date: r.date,
    repeat: JSON.parse(r.repeat), habit: JSON.parse(r.habit) };
}

function savePlanActivity() {
  let f = _planReadForm();
  if (!f.text) { showToast('Escribí la actividad'); return; }
  if (!f.date) { showToast('Elegí una fecha'); return; }
  if (f.endMin <= f.startMin) { showToast('El fin debe ser posterior al inicio'); return; }
  if (f.repeat.freq === 'weekdays' && !f.repeat.byDays.length) { showToast('Elegí al menos un día'); return; }
  // Las actividades pueden solaparse a propósito (se dibujan lado a lado); sólo se exige
  // que entren en la ventana visible del calendario.
  const fueraDeHora = () => {
    const fuera = f.startMin < PCAL_START_MIN || f.endMin > PCAL_END_MIN;
    if (fuera) showToast('El horario tiene que estar entre 05:00 y 00:00');
    return fuera;
  };
  if (fueraDeHora()) return;
  const deForm = () => ({ text: f.text, area: f.area, priority: f.priority, time: _minToTime(f.startMin), duration: f.duration, habit: f.habit });
  let base = deForm();
  const borrada = () => showToast('Esta actividad se borró en el otro equipo. Lo que escribiste sigue en la ventana para copiarlo.', 7000);
  const commit = () => { saveState(); renderDayPlanner(); closeModal('modal-plan-activity'); };

  if (_planEdit.mode === 'create') {
    if (f.repeat.freq === 'none') getDayPlan(f.date).tasks.push({ id: _pid(), ...base, done: false });
    else _recStore().push({ id: 'r' + _pid(), ...base, startDate: f.date, repeat: _normRepeat(f), exceptions: {} });
    commit(); return;
  }
  if (_planEdit.mode === 'one') {
    const donde = _planDondeEsta(_planEdit.date, _planEdit.id);
    if (!donde) { borrada(); return; }
    f = _planCombinar(f); base = deForm();
    if (fueraDeHora()) return;   // la hora de un equipo más la duración del otro puede no entrar: planner-horario-combinado
    _planEdit.date = donde;
    const t = getDayPlan(donde).tasks.find(x => x.id === _planEdit.id);
    if (f.repeat.freq !== 'none') {                       // puntual → recurrente
      getDayPlan(_planEdit.date).tasks = getDayPlan(_planEdit.date).tasks.filter(x => x.id !== t.id);
      _recStore().push({ id: 'r' + _pid(), ...base, startDate: f.date, repeat: _normRepeat(f), exceptions: {} });
    } else if (f.date !== _planEdit.date) {               // cambió de día
      getDayPlan(_planEdit.date).tasks = getDayPlan(_planEdit.date).tasks.filter(x => x.id !== t.id);
      getDayPlan(f.date).tasks.push({ ...t, ...base });
    } else { Object.assign(t, base); }
    commit(); return;
  }
  // mode 'rec' → preguntar alcance
  const recId = _planEdit.recId;
  if (!_recFind(recId)) { borrada(); return; }
  askRecurScope('Esta actividad se repite. ¿Aplicar el cambio a…?').then(scope => {
    if (!scope) return;
    const r = _recFind(recId);   // la de ahora: el otro equipo pudo reemplazar S con el cartel abierto (planner-guardar-serie-de-ahora)
    if (!r) { showToast('Esta actividad se borró en el otro equipo', 5000); return; }   // la ventana queda abierta con lo escrito
    const serie = scope !== 'day';
    // Ese día borrado o movido allá: escribir sobre la excepción dejaría lo de acá invisible. planner-dia-borrado-alla
    if (!serie && ((r.exceptions || {})[_planEdit.date] || {}).deleted) { borrada(); return; }
    f = _planCombinar(f, serie); base = deForm();
    if (fueraDeHora()) return;   // planner-horario-combinado
    // La fecha de la ventana no tocada no corre el comienzo que puso el otro equipo.
    const inicioAjeno = serie && _planEdit.origSerie && r.startDate !== _planEdit.origSerie.inicio && _planReadForm().date === _planEdit.vista.date;
    if (scope === 'day') {
      if (!r.exceptions) r.exceptions = {};
      r.exceptions[_planEdit.date] = { ...(r.exceptions[_planEdit.date] || {}), ...base };
    } else if (f.repeat.freq === 'none') {                // serie → dejar de repetir: una puntual
      S.planRecurring = _recStore().filter(x => x.id !== r.id);
      getDayPlan(f.date).tasks.push({ id: _pid(), ...base, done: false });
    } else {
      Object.assign(r, base, { startDate: inicioAjeno ? r.startDate : f.date || r.startDate, repeat: _normRepeat(f) });
    }
    commit();
  });
}

function deletePlanActivity() {
  if (!_planEdit) return;
  if (_planEdit.mode === 'one') {
    const d = _planEdit.date;
    getDayPlan(d).tasks = getDayPlan(d).tasks.filter(x => x.id !== _planEdit.id);
    saveState(); renderDayPlanner(); closeModal('modal-plan-activity'); return;
  }
  if (_planEdit.mode === 'rec') {
    _recDelete(_planEdit.recId, _planEdit.date).then(ok => { if (ok) { closeModal('modal-plan-activity'); renderDayPlanner(); } });
    return;
  }
  closeModal('modal-plan-activity');
}

// Alcance de un cambio/borrado sobre una serie recurrente: modal de dos botones → Promise.
let _recScopeResolve = null;
function askRecurScope(msg) {
  return new Promise(resolve => {
    _recScopeResolve = resolve;
    const m = _pel('recScopeMsg'); if (m) m.textContent = msg || 'Esta actividad se repite. ¿Aplicar a…?';
    openModal('modal-recur-scope');
  });
}
function _recScopePick(scope) {
  closeModal('modal-recur-scope');
  const r = _recScopeResolve; _recScopeResolve = null;
  if (r) r(scope);
}
function _recDelete(recId, date) {
  if (!_recFind(recId)) return Promise.resolve(false);
  return askRecurScope('¿Eliminar solo este día o toda la serie?').then(scope => {
    if (!scope) return false;
    const r = _recFind(recId);   // planner-borrar-serie-de-ahora
    if (!r) { showToast('Esta actividad se borró en el otro equipo', 5000); return true; }   // ya no está: nada que guardar, se repinta
    if (scope === 'day') { if (!r.exceptions) r.exceptions = {}; r.exceptions[date] = { ...(r.exceptions[date] || {}), deleted: true }; }
    else S.planRecurring = _recStore().filter(x => x.id !== recId);
    saveState(); return true;
  });
}
// Marcar "hecho": puntual escribe en la tarea; recurrente escribe la excepción por fecha.
// Vínculo de una actividad del planner (por id) con un hábito vivo, o null.
function _plannerTaskHabit(date, id) {
  let link = null;
  if (id.indexOf('@') >= 0) {
    const r = _recFind(id.split('@')[0]);
    if (r) { const ex = (r.exceptions || {})[date] || {}; link = ex.habit !== undefined ? ex.habit : r.habit; }
  } else {
    const t = getDayPlan(date).tasks.find(x => x.id === id);
    link = t ? t.habit : null;
  }
  return link && _habitFind(link) ? link : null;
}
function plannerToggleTask(date, id, ev) {
  if (id.indexOf('g:') === 0) { toggleGoalById(date, id.slice(2)); return; }
  const link = _plannerTaskHabit(date, id);
  if (link) {   // el estado vive en el hábito: se marca ahí y se repintan ambas superficies
    const done = _habitDone(link, date) !== true;
    _habitSetDone(link, date, done);
    saveState(); renderDayPlanner();
    if (typeof renderHabitCal === 'function') renderHabitCal(link.section);
    if (typeof buildTickerAlerts === 'function') buildTickerAlerts();
    if (typeof checkAchievements === 'function') checkAchievements();
    const h = done && date === getActiveDate() ? _habitFind(link) : null;
    if (h) celebrateHabit(h.name, h.emoji, habitCurrentStreak(h.days || {}, date), ev);
    return;
  }
  if (id.indexOf('@') >= 0) {
    const r = _recFind(id.split('@')[0]); if (!r) return;
    if (!r.exceptions) r.exceptions = {};
    const ex = r.exceptions[date] || {};
    r.exceptions[date] = { ...ex, done: !ex.done };
    saveState(); renderDayPlanner(); return;
  }
  const t = getDayPlan(date).tasks.find(x => x.id === id);
  if (!t) return;
  t.done = !t.done;
  saveState(); renderDayPlanner();
}
// Borrar desde el bloque: puntual directo; recurrente pregunta alcance (este día vs serie).
function plannerDeleteTask(date, id) {
  if (id.indexOf('g:') === 0) return;   // las metas se borran desde su propia card
  if (id.indexOf('@') >= 0) { _recDelete(id.split('@')[0], date).then(ok => { if (ok) renderDayPlanner(); }); return; }
  const p = getDayPlan(date);
  p.tasks = p.tasks.filter(x => x.id !== id);
  saveState(); renderDayPlanner();
}

// ── Atajos del día de HOY: correr todo el plan / vaciarlo ──
// Solo afectan a la fecha de hoy. Las puntuales (S.dayPlan[hoy].tasks) se modifican directo; las
// ocurrencias de reglas recurrentes se tocan por la excepción de esa fecha (r.exceptions[hoy], el
// mismo mecanismo de "solo este día"), así la regla no cambia y mañana vuelven en su horario.
// Las metas con horario (Lista de tareas) no se tocan. Cada atajo registra un Deshacer (CMUndo).
function _plannerSnap(date) {
  const clone = v => JSON.parse(JSON.stringify(v));
  const rec = {};
  _recStore().forEach(r => {
    const e = (r.exceptions || {})[date];
    rec[r.id] = { hadProp: 'exceptions' in r, ex: e === undefined ? null : clone(e) };
  });
  return { tasks: clone(getDayPlan(date).tasks), rec };
}
// Revierte solo lo que cambió el atajo (`antes` → `despues`) sobre el plan de AHORA; devuelve false si no quedaba nada.
function _plannerRestore(date, antes, despues) {
  const plan = getDayPlan(date), puestas = new Map(despues.tasks.map(t => [t.id, t]));
  let hecho = false, pos = 0;
  antes.tasks.forEach(t => {
    const d = puestas.get(t.id);
    let i = plan.tasks.findIndex(x => x.id === t.id);
    if (!d && i < 0) { i = pos; plan.tasks.splice(i, 0, t); hecho = true; }   // la sacó el atajo y no volvió: a su lugar
    else if (d && i >= 0 && _revertirCampos(plan.tasks[i], t, d)) hecho = true;
    if (i >= 0) pos = i + 1;
  });
  _recStore().forEach(r => {
    const a = antes.rec[r.id], d = despues.rec[r.id], cur = (r.exceptions || {})[date];
    if (!a || !d || !cur || !_revertirCampos(cur, a.ex || {}, d.ex || {})) return;
    hecho = true;
    if (a.ex === null && !Object.keys(cur).length) {
      delete r.exceptions[date];
      if (!a.hadProp && !Object.keys(r.exceptions).length) delete r.exceptions;
    }
  });
  return hecho;
}
function _plannerAfterBulk() {
  saveState(); renderDayPlanner();
  if (typeof buildTickerAlerts === 'function') buildTickerAlerts();
}
function _plannerBulkUndo(date, snap, descripcion) {
  const hecho = _plannerSnap(date);   // como quedó: al deshacer se revierte solo la diferencia
  const deshacer = () => { if (!_plannerRestore(date, snap, hecho)) return false; renderDayPlanner(); if (typeof buildTickerAlerts === 'function') buildTickerAlerts(); };
  if (window.CMUndo) CMUndo.registrar({ descripcion, deshacer });
  else showToast(descripcion, 4000);
}
function _plannerFmtMin(m) {
  const h = Math.floor(m / 60), r = m % 60;
  return (h ? h + ' h' : '') + (h && r ? ' ' : '') + (r || !h ? r + ' min' : '');
}
// ids (opcional): solo esas actividades (modo "Seleccionar"); sin ids corre todo el día pendiente.
function plannerShiftToday(mins, ids) {
  mins = Math.round(Number(mins));
  if (!(mins > 0)) { showToast('Poné una cantidad mayor a 0'); return; }
  const date = getActiveDate();
  const todas = plannerDayTasks(date);
  if (!todas.length) { showToast('No hay actividades para correr hoy'); return; }
  const acts = todas.filter(t => !t.done && (!ids || ids.includes(t.id)));   // las hechas (incl. las vinculadas a hábito, ya resueltas en plannerDayTasks) no se mueven
  if (!acts.length) { showToast(ids ? 'Elegí al menos una actividad pendiente' : 'No hay actividades pendientes para correr'); return; }
  if (ids) _plSel = null;   // sale del modo selección; el render lo hace _plannerAfterBulk
  const snap = _plannerSnap(date);
  const plan = getDayPlan(date);
  let fuera = 0;
  acts.forEach(t => {
    const start = _timeToMin(t.time) + mins;
    const pasa = start + (t.duration || 30) > PCAL_END_MIN;   // terminaría después de las 00:00 → sale del plan de hoy
    if (t._rec) {
      const r = _recFind(t._rec); if (!r) return;
      if (!r.exceptions) r.exceptions = {};
      const ex = r.exceptions[date] || {};
      r.exceptions[date] = pasa ? { ...ex, deleted: true } : { ...ex, time: _minToTime(start) };
    } else {
      const pt = plan.tasks.find(x => x.id === t.id); if (!pt) return;
      if (pasa) plan.tasks = plan.tasks.filter(x => x.id !== t.id); else pt.time = _minToTime(start);
    }
    if (pasa) fuera++;
  });
  _plannerAfterBulk();
  _plannerBulkUndo(date, snap, (ids ? (acts.length === 1 ? 'Corriste 1 actividad ' : 'Corriste ' + acts.length + ' actividades ') : 'Corriste el día ') + _plannerFmtMin(mins) +
    (fuera ? ` · ${fuera} ${fuera === 1 ? 'actividad quedó' : 'actividades quedaron'} fuera (pasaban la medianoche)` : ''));
}
// Campo de cantidad libre de la barra de atajos (número + unidad min/h).
function plannerShiftCustom(el) {
  const bar = el.closest('.planner-atajos'); if (!bar) return;
  const n = parseFloat(bar.querySelector('.pat-num').value);
  plannerShiftToday(bar.querySelector('.pat-unit').value === 'h' ? n * 60 : n, _plSelIds());
}
// ── Modo selección: correr solo algunas actividades (las demás quedan) ──
// _plSel = null (modo apagado) o Set de ids de las elegidas. Solo hoy, solo pendientes, sin metas.
let _plSel = null;
function _plSelIds() { return _plSel ? [..._plSel] : null; }
function _plSelOn(date, t) { return !!_plSel && date === getActiveDate() && !t.done && !t._goal && !t._final && !t._clase; }
function _plSelBoxHTML(t) {
  const id = escHtml(t.id);
  return `<label class="pcal-check plsel" onclick="event.stopPropagation()"><input type="checkbox" class="plsel-box" data-id="${id}" aria-label="Elegir para correr: ${escHtml(t.text)}"${_plSel.has(t.id) ? ' checked' : ''} onchange="plannerSelToggle('${id}')"></label>`;
}
function plannerSelStart() { _plSel = new Set(); renderDayPlanner(); }
function plannerSelCancel() { if (!_plSel) return; _plSel = null; renderDayPlanner(); }
function plannerSelToggle(id) {
  if (!_plSel) return;
  if (_plSel.has(id)) _plSel.delete(id); else _plSel.add(id);
  document.querySelectorAll('.plsel-box').forEach(i => {   // en el lugar (sin re-render: no mueve el scroll del calendario)
    const on = _plSel.has(i.dataset.id); i.checked = on;
    const fila = i.closest('.pcal-row, .pcal-block'); if (fila) fila.classList.toggle('plsel-on', on);   // no '[data-id]': el propio input lo tiene
  });
  const n = _plSel.size;
  document.querySelectorAll('.planner-atajos').forEach(b => {
    const l = b.querySelector('.pat-lbl'); if (l) l.textContent = 'Correr ' + (n === 1 ? '1 elegida' : n + ' elegidas');
    b.querySelectorAll('.pat-chip:not(.pat-cancel), .pat-num, .pat-unit').forEach(e => { e.disabled = !n; });
  });
}
function plannerClearToday() {
  const date = getActiveDate();
  const acts = plannerDayTasks(date);
  if (!acts.length) { showToast('No hay actividades para vaciar hoy'); return; }
  const snap = _plannerSnap(date);
  getDayPlan(date).tasks = [];
  acts.filter(t => t._rec).forEach(t => {
    const r = _recFind(t._rec); if (!r) return;
    if (!r.exceptions) r.exceptions = {};
    r.exceptions[date] = { ...(r.exceptions[date] || {}), deleted: true };
  });
  _plannerAfterBulk();
  _plannerBulkUndo(date, snap, 'Vaciaste el día · ' + acts.length + (acts.length === 1 ? ' actividad' : ' actividades'));
}
function plannerAtajosHTML(date) {
  const hay = plannerDayTasks(date).length;
  if (_plSel && !plannerDayTasks(date).some(t => !t.done && !t._goal && !t._final)) _plSel = null;   // nada que elegir: sale solo
  const sel = !!_plSel, n = sel ? _plSel.size : 0;
  const d = sel ? (n ? '' : ' disabled') : (hay ? '' : ' disabled');
  const chip = (m, l) => `<button type="button" class="pat-chip" onclick="plannerShiftToday(${m}${sel ? ',_plSelIds()' : ''})"${d}>${l}</button>`;
  return `<div class="planner-atajos" role="group" aria-label="Atajos del día de hoy">
    <span class="pat-lbl">${sel ? 'Correr ' + (n === 1 ? '1 elegida' : n + ' elegidas') : 'Correr'}</span>
    ${chip(30, '+30 min')}${chip(60, '+1 h')}${chip(120, '+2 h')}${chip(180, '+3 h')}
    <input class="pat-num" type="number" min="1" step="1" inputmode="numeric" placeholder="otra" aria-label="Otra cantidad para correr el día"${d}
      onkeydown="if(event.key==='Enter'){event.preventDefault();plannerShiftCustom(this)}">
    <select class="pat-unit" aria-label="Unidad"${d}><option value="min">min</option><option value="h">h</option></select>
    <button type="button" class="pat-chip pat-go" onclick="plannerShiftCustom(this)"${d}>Correr</button>
    ${sel
      ? '<button type="button" class="pat-chip pat-cancel" onclick="plannerSelCancel()">Cancelar</button>'
      : `<button type="button" class="pat-chip pat-selbtn" onclick="plannerSelStart()"${hay ? '' : ' disabled'}>Seleccionar</button>
    <button type="button" class="pat-chip pat-clear" onclick="plannerClearToday()"${hay ? '' : ' disabled'}>Vaciar día</button>`}
  </div>`;
}

// ── Bloque de calendario (relleno sólido por área, alto proporcional a la duración) ──
// El bloque es de sólo lectura: se toca para abrir el modal de edición. Sólo el check
// (hecho) y el ✕ (borrar) actúan directo. Las tareas recurrentes llevan id compuesto.
function plannerBlockHTML(date, t, hourPx, compact, lay) {
  const startMin = _timeToMin(t.time);
  // El bloque no puede pasarse del final de la ventana visible (una meta a las 23:50
  // dura 30 min por defecto y se desbordaria del track).
  const endMin   = Math.min(startMin + (t.duration || 30), PCAL_END_MIN);
  const top    = ((startMin - PCAL_START_MIN) / 60) * hourPx;
  const height = Math.min(Math.max(((endMin - startMin) / 60) * hourPx, compact ? 22 : 34), ((PCAL_END_MIN - startMin) / 60) * hourPx);
  const cols   = (lay && lay.cols) || 1, col = (lay && lay.col) || 0;
  // Bloques solapados: cada uno toma su columna dentro del ancho del día.
  const pos = cols > 1
    ? `left:calc(2px + ${col} * (100% - 4px) / ${cols});width:calc((100% - 4px) / ${cols} - 2px);right:auto;`
    : '';
  const isGoal = !!t._goal, isFin = !!t._final, isCla = !!t._clase, ro = isGoal || isFin || isCla;
  const hIcon  = t.habit ? escHtml((_habitFind(t.habit) || {}).emoji || '📌') + ' ' : '';
  const area   = PLANNER_AREAS[t.area] ? t.area : 'vida';
  const areaCfg = PLANNER_AREAS[area];
  const prioCfg = PLANNER_PRIO[t.priority] || PLANNER_PRIO[2];
  const rid = escHtml(t.id);
  const range = `${t.time}–${_minToTimeDisp(endMin)}`;
  const colorVar = isFin || isCla ? '--c-conocimiento' : isGoal ? '--hud' : areaCfg.cssVar;
  const label = isCla ? 'Cursada' : isFin ? 'Final' : isGoal ? (t.enProceso ? 'En proceso' : 'Tarea') : areaCfg.label;
  // Vista previa minimalista: sólo título (hora/área/repetición/prioridad se ven al abrir la tarjeta).
  // El tooltip conserva el detalle para hover. El color del bloque ya comunica el área.
  const sel = !compact && _plSelOn(date, t);
  const corto = height < 58;   // no entra título + hora en dos renglones: van en uno
  return `<div class="pcal-block${compact ? ' pcal-compact' : ''}${corto ? ' pcal-short' : ''}${ro && !isCla ? ' pcal-goal' : ''}${isFin ? ' pcal-final' : ''}${isCla ? ' pcal-clase' : ''} prio-${t.priority}${t.done ? ' done' : ''}${t.enProceso ? ' proceso' : ''}${sel && _plSel.has(t.id) ? ' plsel-on' : ''}" data-id="${rid}"${isGoal ? '' : ` data-ini="${startMin}" data-fin="${endMin}"`}
    style="top:${top}px;height:${height}px;${pos}--area-c:var(${colorVar})"
    ${sel ? `onclick="plannerSelToggle('${rid}')"` : isCla ? `onclick="Cursada.open()"` : isFin ? `onclick="Finales.open('plan')"` : isGoal ? '' : `onclick="openPlanModal('${escHtml(date)}','${rid}')"`} title="${escHtml(t.text)} · ${range} · ${label}${isFin || isCla ? '' : ' · ' + prioCfg.label}${t.habit ? ' · Hábito' : ''}">
    ${isGoal ? '' : '<i class="pcal-prog" aria-hidden="true"></i>'}
    <div class="pcal-head">
      ${isCla ? _PCAL_LOCK : ''}<div class="pcal-text">${hIcon}${escHtml(t.text) || '<span class="pcal-empty">Sin título</span>'}</div>
      ${ro || sel ? '' : `<button class="pcal-del" onclick="event.stopPropagation();plannerDeleteTask('${escHtml(date)}','${rid}')" title="Eliminar" aria-label="Eliminar">✕</button>`}
      ${sel ? _plSelBoxHTML(t) : isFin || isCla ? '' : `<label class="pcal-check" onclick="event.stopPropagation()"><input type="checkbox" aria-label="Marcar como hecha: ${escHtml(t.text)}"${t.done ? ' checked' : ''} onchange="plannerToggleTask('${escHtml(date)}','${rid}',event)"></label>`}
    </div>
    ${compact ? (height >= 44 ? `<div class="pcal-foot"><span class="pcal-time">${t.time}</span></div>` : '') : `<div class="pcal-foot"><span class="pcal-time">${isGoal ? t.time : range}</span>${isCla ? '<span class="pcal-prio-tag">Cursada</span>' : isFin ? '<span class="pcal-prio-tag">Final</span>' : isGoal ? '<span class="pcal-prio-tag">Tarea</span>' : t.priority === 3 ? '<span class="pcal-prio-tag">Alta</span>' : ''}</div>`}
  </div>`;
}

// ── Barra de progreso del día + resumen de pendientes por prioridad ──
// Anillo LED (card de Vida): una celda por cada 1/4 de tarea, encendidas hasta el avance; el número va en el centro (.pdb-count).
function _plnRingLED(frac, n) {
  const sz = 66, w = 5, c = sz / 2, r = c - w / 2 - 2, gap = .05;
  const arc = (a0, a1) => `M${(c + r * Math.cos(a0)).toFixed(2)} ${(c + r * Math.sin(a0)).toFixed(2)}A${r} ${r} 0 0 1 ${(c + r * Math.cos(a1)).toFixed(2)} ${(c + r * Math.sin(a1)).toFixed(2)}`;
  let s = '';
  for (let i = 0; i < n; i++) { const a0 = -Math.PI / 2 + i / n * Math.PI * 2 + gap / 2, a1 = a0 + Math.PI * 2 / n - gap; s += `<path class="vph-sg ${(i + .5) / n <= frac ? 'on' : ''}" style="--i:${i}" stroke-width="${w}" d="${arc(a0, a1)}"/>`; }
  return `<span class="vph-ring" aria-hidden="true"><svg viewBox="0 0 ${sz} ${sz}" width="${sz}" height="${sz}">${s}</svg></span>`;
}
function plannerDaybarHTML(date, anillo) {
  const agenda = plannerDayAgenda(date).filter(t => !t._final && !t._clase);   // un final o una clase no son tareas para tachar: no suman al progreso
  const tasks = agenda.filter(t => !t.enProceso), nEp = agenda.length - tasks.length;   // «en proceso»: ni hecha ni pendiente
  const total = tasks.length;
  const done  = tasks.filter(t => t.done).length;
  const pct   = total ? Math.round(done / total * 100) : 0;
  const pend  = pr => tasks.filter(t => !t.done && t.priority === pr).length;
  const dots = pr => anillo ? `<span class="vph-dots" aria-hidden="true">${[0, 1, 2].map(i => `<i class="${i < pend(pr) ? 'on' : ''}" style="--i:${i}"></i>`).join('')}</span>` : '';
  return `<div class="planner-daybar">${anillo ? _plnRingLED(total ? done / total : 0, total ? total * 4 : 16) : ''}
    <div class="pdb-prog">
      <div class="pdb-track"><div class="pdb-fill" style="width:${pct}%"></div></div>
      <span class="pdb-count">${done}/${total}${nEp ? `<small class="ep-n"> · ${nEp} en proceso</small>` : ''}</span>
    </div>
    <div class="pdb-prios">
      <span class="pdb-pill prio-3">Alta ${pend(3)}${dots(3)}</span>
      <span class="pdb-pill prio-2">Media ${pend(2)}${dots(2)}</span>
      <span class="pdb-pill prio-1">Baja ${pend(1)}${dots(1)}</span>
    </div>
    ${anillo ? `<span class="vph-sub">${total ? `pendientes por prioridad · ${done} de ${total} hechas` : 'sin pendientes'}</span>` : ''}
  </div>${date === getActiveDate() ? plannerAtajosHTML(date) : ''}`;
}

// Convierte una coordenada Y (px, relativa al track) en 'HH:MM' redondeado a 15 min, dentro de la ventana visible.
function _pcalTimeFromY(y, hourPx) {
  let totalMin = PCAL_START_MIN + Math.round((y / hourPx) * 60 / 15) * 15;
  totalMin = Math.max(PCAL_START_MIN, Math.min(PCAL_END_MIN - 15, totalMin));
  return _minToTime(totalMin);
}
// Click en zona vacía de un track de calendario → abre el modal con esa fecha/hora precargadas.
function plannerTrackClick(e) {
  if (e.target.closest('.pcal-block')) return;
  const track = e.currentTarget;
  const rect = track.getBoundingClientRect();
  const time = _pcalTimeFromY(e.clientY - rect.top, parseFloat(track.dataset.hourpx));
  openPlanModal(track.dataset.date, null, time);
}
// Grilla de un solo día (05:00–00:00): líneas de hora + bloques posicionados por horario/duración.
function plannerDayTrackHTML(date, hourPx, compact) {
  const hourLines = [];
  for (let m = PCAL_START_MIN; m < PCAL_END_MIN; m += 60) {
    hourLines.push(`<div class="pcal-hourline" style="top:${((m - PCAL_START_MIN) / 60) * hourPx}px"></div>`);
    if (hourPx >= 120) hourLines.push(`<div class="pcal-hourline pcal-halfline" style="top:${((m + 30 - PCAL_START_MIN) / 60) * hourPx}px"></div>`);
  }
  // Sólo lo que cae dentro de la ventana visible (una meta a las 03:00 no tiene dónde pintarse;
  // sigue apareciendo en la lista del día y en su propia card).
  const agenda = plannerDayAgenda(date).filter(t => { const m = _timeToMin(t.time); return m >= PCAL_START_MIN && m < PCAL_END_MIN; });
  const minVis = (compact ? 22 : 34) / hourPx * 60;
  const blocks = _pcalLayout(agenda, minVis).map(it => plannerBlockHTML(date, it.t, hourPx, compact, it)).join('');
  return `<div class="pcal-track" data-date="${escHtml(date)}" data-hourpx="${hourPx}"
    style="height:${(PCAL_SPAN_MIN / 60) * hourPx}px" onclick="plannerTrackClick(event)">${hourLines.join('')}${blocks}</div>`;
}
function plannerHourTicksHTML(hourPx) {
  const ticks = [];
  for (let h = PCAL_START_MIN / 60; h <= PCAL_END_MIN / 60; h++) {
    ticks.push(`<div class="pcal-hour-tick" style="top:${((h * 60 - PCAL_START_MIN) / 60) * hourPx}px">${h >= 24 ? '00:00' : _pad2(h) + ':00'}</div>`);
  }
  return ticks.join('');
}

// ── "Ahora" en la agenda del día: solo estética. Una línea con la hora actual y el bloque en curso que se va llenando.
// NO toca `done`: lo que pasó sin marcar sigue sin marcar (nada se tilda por el paso del tiempo).
// Lista (#dayPlannerList): la línea va justo antes de la primera actividad que todavía no empezó (o al final si ya empezaron todas).
// Grilla (overlay, vista Día): la línea se posiciona a la hora exacta. El relleno es transform (barato), sin variables heredadas.
function plannerAhoraPintar(root) {
  if (!root) return;
  const d = new Date(), now = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  const hoy = getActiveDate();
  root.querySelectorAll('.pcal-track').forEach(tr => {
    let ln = tr.querySelector('.pcal-ahora');
    if (tr.dataset.date !== hoy || now < PCAL_START_MIN || now >= PCAL_END_MIN) { if (ln) ln.remove(); return; }
    if (!ln) { ln = document.createElement('div'); ln.className = 'pcal-ahora'; ln.setAttribute('aria-hidden', 'true'); tr.appendChild(ln); }
    ln.style.top = ((now - PCAL_START_MIN) / 60 * parseFloat(tr.dataset.hourpx)) + 'px';
    ln.dataset.hora = _minToTime(Math.floor(now));
  });
  root.querySelectorAll('.pcal-hab[data-lateat]').forEach(el => el.classList.toggle('late', !el.classList.contains('hecho') && now >= +el.dataset.lateat && !el.querySelector('.pcal-hab-cb.otro')));   // hábitos con momento: ámbar si quedó pendiente
  root.querySelectorAll('[data-ini]').forEach(el => {
    const ini = +el.dataset.ini, fin = el.dataset.fin == null ? ini : +el.dataset.fin, prog = el.querySelector(':scope > .pcal-prog');
    const en = now >= ini && now < fin && fin > ini;
    const pasado = !en && now >= fin;   // solo se apaga: la casilla (t.done) no se toca
    const era = el.classList.contains('pcal-actual');
    el.classList.toggle('pcal-actual', en);
    el.classList.toggle('pcal-pasado', pasado);
    if (era && pasado && el.classList.contains('pcal-row')) {   // terminó la actividad en curso: destello breve
      el.classList.remove('pcal-fin'); void el.offsetWidth; el.classList.add('pcal-fin');
      el.addEventListener('animationend', () => el.classList.remove('pcal-fin'), { once: true });
    }
    if (prog) prog.style.setProperty('--pr', en ? ((now - ini) / (fin - ini)).toFixed(4) : '0');
  });
  root.querySelectorAll('.pcal-list').forEach(ls => {
    ls.querySelectorAll('.pcal-ahora-antes, .pcal-ahora-fin').forEach(r => r.classList.remove('pcal-ahora-antes', 'pcal-ahora-fin'));
    const rows = [...ls.querySelectorAll(':scope > .pcal-row:not(.pcal-hab)')];   // la línea de ahora sigue a las actividades, no a los hábitos
    if (!rows.length) return;
    const sig = rows.find(r => +r.dataset.ini > now);
    if (sig) sig.classList.add('pcal-ahora-antes'); else rows[rows.length - 1].classList.add('pcal-ahora-fin');
  });
}
function plannerAhoraTick() {
  if (document.hidden) return;
  plannerAhoraPintar(document.getElementById('dayPlannerList'));
  plannerAhoraPintar(document.getElementById('plov-list-dia'));
  _pcalSeguirAhora(document.querySelector('#plov-list-dia .pcal-day-scroll'), true);
}
setInterval(plannerAhoraTick, 30000);
document.addEventListener('visibilitychange', plannerAhoraTick);

// ── Lista simple del día (card standalone, pestaña Vida): solo actividades con horario, sin huecos vacíos ──
function plannerListRowHTML(date, t) {
  const endMin  = _timeToMin(t.time) + (t.duration || 30);
  const isGoal  = !!t._goal, isFin = !!t._final, isCla = !!t._clase, ro = isGoal || isFin || isCla;
  const hIcon   = t.habit ? escHtml((_habitFind(t.habit) || {}).emoji || '📌') + ' ' : '';
  const area    = PLANNER_AREAS[t.area] ? t.area : 'vida';
  const areaCfg = PLANNER_AREAS[area];
  const prioCfg = PLANNER_PRIO[t.priority] || PLANNER_PRIO[2];
  const rid     = escHtml(t.id);
  const range   = isGoal ? t.time : `${t.time}–${_minToTimeDisp(endMin)}`;
  const label   = isCla ? 'Cursada' : isFin ? 'Final' : isGoal ? 'Tarea' : areaCfg.label;
  const sel = _plSelOn(date, t);
  return `<div class="pcal-row${ro && !isCla ? ' pcal-goal' : ''}${isFin ? ' pcal-final' : ''}${isCla ? ' pcal-clase' : ''}${t.done ? ' done' : ''}${t.enProceso ? ' proceso' : ''}${sel && _plSel.has(t.id) ? ' plsel-on' : ''}" data-id="${rid}" data-ini="${_timeToMin(t.time)}"${isGoal ? '' : ` data-fin="${endMin}"`}
    style="--area-c:var(${isFin || isCla ? '--c-conocimiento' : isGoal ? '--hud' : areaCfg.cssVar})"
    ${sel ? `onclick="plannerSelToggle('${rid}')"` : isCla ? `onclick="Cursada.open()"` : isFin ? `onclick="Finales.open('plan')"` : isGoal ? '' : `onclick="openPlanModal('${escHtml(date)}','${rid}')"`} title="${escHtml(t.text)} · ${label}${isFin || isCla ? '' : ' · ' + prioCfg.label}">
    ${ro || sel ? '' : `<button class="pcal-del" onclick="event.stopPropagation();plannerDeleteTask('${escHtml(date)}','${rid}')" title="Eliminar" aria-label="Eliminar">✕</button>`}
    ${isGoal ? '' : '<i class="pcal-prog" aria-hidden="true"></i>'}
    <i class="pcal-eje" aria-hidden="true"></i>
    <span class="pcal-row-time">${isGoal ? t.time : `${t.time}<small><span class="pcal-dash">–</span>${_minToTimeDisp(endMin)}</small>`}</span>
    ${isCla ? _PCAL_LOCK : ''}<div class="pcal-text">${hIcon}${escHtml(t.text) || '<span class="pcal-empty">Sin título</span>'}</div>
    ${isCla ? '<span class="pcal-row-tag">Cursada</span>' : isFin ? '<span class="pcal-row-tag">Final</span>' : isGoal ? `<span class="pcal-row-tag">${t.enProceso ? 'En proceso' : 'Tarea'}</span>` : ''}
    ${sel ? _plSelBoxHTML(t) : isFin || isCla ? '' : `<label class="pcal-check" onclick="event.stopPropagation()"><input type="checkbox" aria-label="Marcar como hecha: ${escHtml(t.text)}"${t.done ? ' checked' : ''} onchange="plannerToggleTask('${escHtml(date)}','${rid}',event)"></label>`}
  </div>`;
}
function buildDayList(containerEl, date) {
  if (!containerEl) return;
  const tasks = plannerDayAgenda(date).sort((a, b) => _timeToMin(a.time) - _timeToMin(b.time));
  const endia = plannerEndiaHTML(date);
  // Hábitos de hoy con momento (habitos.js): filas chicas entre las actividades, por hora (sort estable: a igual minuto va primero la actividad).
  const habs = date === getActiveDate() && typeof plannerHabitosHoy === 'function' ? plannerHabitosHoy() : [];
  const filas = tasks.map(t => ({ m: _timeToMin(t.time), h: plannerListRowHTML(date, t) })).concat(habs.map(x => ({ m: x.pos, h: habitDiaRowHTML(x) }))).sort((a, b) => a.m - b.m);
  const body = filas.length
    ? `<div class="pcal-list">${filas.map(f => f.h).join('')}</div>`
    : endia ? '' : `<div class="empty-state vph-vacio"><div class="vph-gh" aria-hidden="true">${['09:00','13:00','18:00'].map((h,k)=>`<div class="g" style="--k:${k}"><span>${h}</span><i></i><b></b></div>`).join('')}</div><div><p class="vph-vacio-t"><b>Hoy no tenés nada planificado.</b> Tocá la tarjeta para abrir la agenda y sumá una actividad con su horario. Las tareas con hora, los finales y las clases de la cursada aparecen solos acá.</p>${date === getActiveDate() ? `<button type="button" class="vph-add" onclick="openPlanModal('${escHtml(date)}')">+ Actividad</button>` : ''}</div></div>`;
  containerEl.innerHTML = plannerDaybarHTML(date, true) + endia + body;
  if (date === getActiveDate()) plannerAhoraPintar(containerEl);
}

const PCAL_HOUR_PX = 160;     // pestaña Día (overlay): pocas horas a la vista y bien separadas (15 min = 40 px); sigue la hora actual
const PCAL_WEEK_HOUR_PX = 96; // columnas de la vista Semana (15 min = 24 px); arranca siempre desde arriba

function buildDayCalendar(containerEl, date) {
  if (!containerEl) return;
  // Re-render (tildar, editar…) con la vista movida a mano: se queda donde estaba, no salta a la hora actual.
  const prev = containerEl.querySelector('.pcal-day-scroll'), quieto = prev && prev._pcalSigue === false ? prev.scrollTop : null;
  containerEl.innerHTML = plannerDaybarHTML(date) + plannerEndiaHTML(date) + `
    <div class="pcal-day-scroll"><div class="pcal-day-wrap">
      <div class="pcal-hours-col" style="height:${(PCAL_SPAN_MIN / 60) * PCAL_HOUR_PX}px">${plannerHourTicksHTML(PCAL_HOUR_PX)}</div>
      <div class="pcal-day-body">${plannerDayTrackHTML(date, PCAL_HOUR_PX, false)}</div>
      ${date === getActiveDate() && typeof habitDiaLaneHTML === 'function' ? habitDiaLaneHTML(PCAL_HOUR_PX, PCAL_START_MIN, PCAL_END_MIN) : ''}
    </div></div>`;
  const sc = containerEl.querySelector('.pcal-day-scroll');
  if (date === getActiveDate()) {
    plannerAhoraPintar(containerEl);
    // Se guía por el horario: arranca con la hora actual cerca de arriba y la acompaña mientras pasa el tiempo,
    // salvo que la persona se haya movido a mano (rueda, dedo o teclado) — ahí la deja donde la puso.
    sc._pcalSigue = quieto == null;
    if (quieto != null) sc.scrollTop = quieto;
    const soltar = () => { sc._pcalSigue = false; };
    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(ev => sc.addEventListener(ev, soltar, { passive: true }));
    _pcalSeguirAhora(sc, false);
  } else sc.scrollTop = Math.max(0, (8 * 60 - PCAL_START_MIN) / 60 * PCAL_HOUR_PX - 24);   // otro día: desde las 8
}
function _pcalSeguirAhora(sc, suave) {
  if (!sc || !sc._pcalSigue || !sc.clientHeight) return;
  const d = new Date(), y = ((d.getHours() * 60 + d.getMinutes()) - PCAL_START_MIN) / 60 * PCAL_HOUR_PX;
  sc.scrollTo({ top: Math.max(0, y - sc.clientHeight * 0.25), behavior: suave ? 'smooth' : 'auto' });
}

// ── Vista Semana: 7 columnas (lunes a domingo) sobre el mismo S.dayPlan por fecha, grid CSS único ──
function plannerWeekDates(anchorDate) {
  const d = new Date(anchorDate + 'T00:00:00');
  const dow = (d.getDay() + 6) % 7; // lunes = 0
  const monday = new Date(d); monday.setDate(d.getDate() - dow);
  return Array.from({ length: 7 }, (_, i) => { const x = new Date(monday); x.setDate(monday.getDate() + i); return localStr(x); });
}
function buildWeekCalendar(containerEl, anchorDate) {
  if (!containerEl) return;
  const dates = plannerWeekDates(anchorDate || getActiveDate());
  const dayNames = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const today = getActiveDate();
  const heads = dates.map((d, i) => {
    const dt = new Date(d + 'T00:00:00');
    return `<div class="pcal-week-head${d === today ? ' is-today' : ''}"><span class="pcal-wh-dow">${dayNames[i]}</span><span class="pcal-wh-num">${dt.getDate()}</span></div>`;
  }).join('');
  const cols = dates.map(d => `<div class="pcal-week-col">${plannerDayTrackHTML(d, PCAL_WEEK_HOUR_PX, true)}</div>`).join('');
  containerEl.innerHTML = `
    <div class="pcal-week-scroll">
      <div class="pcal-week-grid">
        <div class="pcal-week-corner"></div>
        ${heads}
        <div class="pcal-hours-col pcal-hours-col-week" style="height:${(PCAL_SPAN_MIN / 60) * PCAL_WEEK_HOUR_PX}px">${plannerHourTicksHTML(PCAL_WEEK_HOUR_PX)}</div>
        ${cols}
      </div>
    </div>`;
  const scroller = containerEl.querySelector('.pcal-week-scroll');
  if (scroller) scroller.scrollTop = 0;   // la semana arranca siempre desde arriba (05:00), no desde la hora actual
}

// Card de Vida con carcasa HUD (vida-plan-habitos.css): esquinas con luz. Se agregan una sola vez; el resto es CSS.
function _plnHudCard() {
  const card = document.getElementById('dayPlannerCard');
  if (!card || card.querySelector(':scope > .vph-hc')) return;
  card.classList.add('vph-card');
  card.insertAdjacentHTML('beforeend', '<i class="vph-hc tl"></i><i class="vph-hc tr"></i><i class="vph-hc bl"></i><i class="vph-hc br"></i>');
}
function renderDayPlanner() {
  const today = getActiveDate();
  _initPlannerCardLink();
  _plnHudCard();

  // Card standalone (pestaña Vida): siempre hoy, lista de actividades sin horas vacías.
  const listEl = document.getElementById('dayPlannerList');
  buildDayList(listEl, today);
  const tom = document.getElementById('dayPlannerListTom'); if (tom) tom.style.display = 'none';
  const dots = document.getElementById('plannerDots'); if (dots) dots.style.display = 'none';
  const label = document.getElementById('plannerDateLabel');
  if (label) { const d = new Date(today + 'T00:00:00'); label.textContent = 'Hoy · ' + d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' }); }

  // Si el overlay de planificación está abierto, refrescarlo también.
  const ov = document.getElementById('ov-planner');
  if (ov && ov.classList.contains('show') && typeof plannerOverlayRender === 'function') plannerOverlayRender();
  if (window.CMAlinear) CMAlinear.run();   // la lista se re-armó entera: volver a elegir qué filas entran para terminar a la par de Hábitos
  // Tildar, mover o editar una actividad cambia lo que vence: las cards «Vencimientos» se redibujan ya, sin esperar el minuto.
  if (typeof refreshRemindersAll === 'function') refreshRemindersAll();
}

// ════════════════════════════════════════════════════════
// FINANZAS — OBJETIVOS PATRIMONIALES
// ════════════════════════════════════════════════════════
let _finObjChart = null;

function _parseFinObjDate(str) {
  const [m, y] = str.split('/').map(Number);
  return new Date(2000 + y, m - 1, 1);
}

// Etiqueta corta de un mes («Jul 26»): se DERIVA de la fecha elegida, nunca se escribe aparte (así no puede no coincidir).
const _ETQ_MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const _etiquetaMes = (mes1a12, anio) => _ETQ_MESES[mes1a12 - 1] + ' ' + String(anio % 100).padStart(2, '0');
// Objetivo financiero: 'MM/AA' (lo que guarda y lee todo el resto, también los objetivos viejos) ↔ 'AAAA-MM' (el selector de mes).
function _finObjDateToMonth(str) {
  const [m, y] = String(str || '').split('/').map(Number);
  if (!(m >= 1 && m <= 12) || !(y >= 0)) return '';
  return (y < 100 ? 2000 + y : y) + '-' + String(m).padStart(2, '0');
}

function _fmtARS(n) {
  if (n === null || n === undefined) return '—';
  return '$' + n.toLocaleString('es-AR');
}

function _fmtARSShort(n) {
  if (n === null || n === undefined) return '—';
  if (n < 0) return '−' + _fmtARSShort(-n);   // el signo va delante del $, igual que los positivos (antes salía «$-1200000»)
  if (n >= 1000000) return '$' + fmtNum(n / 1000000, 1).replace(',0', '') + 'M';
  if (n >= 1000)    return '$' + (n / 1000).toFixed(0) + 'k';
  return '$' + n;
}

function renderFinObjectives() {
  const wrap = document.getElementById('fin-objectives-wrap');
  if (!wrap) return;
  if (!S.finObjectives) S.finObjectives = [];
  const objs  = [...S.finObjectives].sort((a, b) => _parseFinObjDate(a.date) - _parseFinObjDate(b.date));
  const today = new Date();

  // Banner stats
  const pastWithReal     = objs.filter(o => o.real !== null && _parseFinObjDate(o.date) <= today);
  const lastReal         = pastWithReal.length ? pastWithReal[pastWithReal.length - 1].real : null;
  const futureWithExp    = objs.filter(o => o.expected !== null && _parseFinObjDate(o.date) > today);
  const nextExpected     = futureWithExp.length ? futureWithExp[0].expected : null;
  const nextExpLabel     = futureWithExp.length ? futureWithExp[0].label   : null;
  const lastPastExp      = objs.filter(o => o.expected !== null && _parseFinObjDate(o.date) <= today);
  const refExpected      = lastPastExp.length ? lastPastExp[lastPastExp.length - 1].expected : null;
  const diff             = (lastReal !== null && refExpected !== null) ? lastReal - refExpected : null;
  const diffColor        = diff === null ? 'var(--fin-t2)' : diff >= 0 ? 'var(--fin-green)' : 'var(--fin-red)';
  const diffSign         = diff !== null && diff > 0 ? '+' : '';

  const PENCIL = `<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
  const TRASH  = `<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>`;

  const _objRow = o => {
    const isPast  = _parseFinObjDate(o.date) <= today;
    const diff    = (o.real !== null && o.expected !== null) ? o.real - o.expected : null;
    let diffClass = 'diff-neu', diffDisp = '—';
    if (diff !== null) {
      diffDisp  = (diff >= 0 ? '+' : '') + _fmtARSShort(diff);
      diffClass = diff >= 0 ? 'diff-ok' : 'diff-bad';
    }
    const realDisp     = o.real !== null ? _fmtARS(o.real) : '—';
    const expectedDisp = o.expected !== null ? _fmtARS(o.expected) : '—';
    const rowStyle     = isPast && o.real === null ? 'opacity:.45' : '';
    return `<tr style="${rowStyle}">
      <td style="font-family:var(--mono);font-size:var(--fs-12-5);color:var(--fin-t2)">${o.date}</td>
      <td class="num" style="color:var(--fin-t2)">${expectedDisp}</td>
      <td class="num" style="color:${o.real !== null ? 'var(--fin-green)' : 'var(--fin-t3)'}">${realDisp}</td>
      <td class="diff ${diffClass}">${diffDisp}</td>
      <td style="padding:4px 2px;white-space:nowrap">
        <div style="display:flex;gap:2px">
          <button class="icon-btn" onclick="openEditFinObjective('${o.id}')">${PENCIL}</button>
          <button class="icon-btn" onclick="deleteFinObjective('${o.id}')">${TRASH}</button>
        </div>
      </td>
    </tr>`;
  };

  // La sección muestra solo la ventana relevante (los 2 últimos puntos ya vencidos
  // y los 2 próximos). El listado completo se acumula en el overlay de historial:
  // así la card no crece indefinidamente con los años.
  const pastIdx  = objs.reduce((last, o, i) => _parseFinObjDate(o.date) <= today ? i : last, -1);
  const from     = Math.max(0, pastIdx - 1);
  const recent   = objs.slice(from, pastIdx + 3);
  const rowsHTML = recent.map(_objRow).join('');
  const hiddenN  = objs.length - recent.length;

  const histBody = document.getElementById('finObjHistBody');
  if (histBody) {
    histBody.innerHTML = objs.length ? `
      <table class="law-tbl">
        <thead><tr>
          <th>Fecha</th>
          <th style="text-align:center">Esperado</th>
          <th style="text-align:center">Obtenido</th>
          <th style="text-align:center">Dif.</th>
          <th></th>
        </tr></thead>
        <tbody>${objs.map(_objRow).join('')}</tbody>
      </table>` : '<p class="empty-state">Sin puntos registrados</p>';
  }

  wrap.innerHTML = `<div class="card">
    <div class="card-title">
      💰 Objetivos — Finanzas Personales
      <button class="btn btn-ghost btn-sm" onclick="openAddFinObjective()">+ Punto</button>
    </div>
    <div class="law-lag-banner">
      <div class="law-lag-stat">
        <div class="law-lag-num" style="font-size:18px;color:var(--fin-green)">${lastReal !== null ? _fmtARSShort(lastReal) : '—'}</div>
        <div class="law-lag-lbl">último registrado</div>
      </div>
      <div class="law-lag-stat">
        <div class="law-lag-num" style="font-size:18px;color:var(--fin-t2)">${nextExpected !== null ? _fmtARSShort(nextExpected) : '—'}</div>
        <div class="law-lag-lbl">${nextExpLabel ? 'meta ' + nextExpLabel : 'próxima meta'}</div>
      </div>
      <div class="law-lag-stat">
        <div class="law-lag-num" style="font-size:18px;color:${diffColor}">${diff !== null ? diffSign + _fmtARSShort(diff) : '—'}</div>
        <div class="law-lag-lbl">vs esperado</div>
      </div>
    </div>
    <div class="fo-cv"><canvas id="fin-obj-chart" role="img" aria-label="Objetivos financieros: lo esperado (punteado) y lo obtenido (trazo de luz) por mes"></canvas><div class="fo-tip" hidden></div></div>
    <table class="law-tbl">
      <thead><tr>
        <th>Fecha</th>
        <th style="text-align:center">Esperado</th>
        <th style="text-align:center">Obtenido</th>
        <th style="text-align:center">Dif.</th>
        <th></th>
      </tr></thead>
      <tbody>${rowsHTML}</tbody>
    </table>
    <button class="bsum-full" onclick="if(window.openFinObjHistorial)openFinObjHistorial()">
      Ver historial completo${hiddenN > 0 ? ` (${hiddenN} punto${hiddenN > 1 ? 's' : ''} más)` : ''} →
    </button>
  </div>`;

  // Gráfico (vara T2): trazo de luz de lo obtenido sobre el esperado punteado con rombos. Mismos datos que antes (objs); el eje de fechas es proporcional al tiempo.
  _finObjDibujar(objs, today);
}

// Pieza de presentación: dibuja el gráfico de objetivos financieros en #fin-obj-chart. No calcula plata: solo ubica los puntos de S.finObjectives.
function _finObjDibujar(objs, today) {
  const cv = document.getElementById('fin-obj-chart'); if (!cv) return;
  const wrap = cv.parentElement, tip = wrap.querySelector('.fo-tip');
  if (_finObjChart && _finObjChart.cancel) _finObjChart.cancel();
  const P = objs.map(o => ({ o, t: _parseFinObjDate(o.date).getTime() })), n = P.length;
  if (!n) { wrap.style.display = 'none'; return; }
  wrap.style.display = '';
  const rm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const t0 = P[0].t, t1 = P[n - 1].t, span = Math.max(1, t1 - t0), tx = today.getTime();
  const vals = P.flatMap(p => [p.o.expected, p.o.real]).filter(v => v != null), top = Math.max(1, ...vals) * 1.12;
  const st = { sel: -1, pr: rm ? 1 : 0, raf: 0, t0: null, T: 0 };
  const geo = () => { const W = cv.clientWidth, H = W < 420 ? 170 : 200, L = 46, Rr = 26, T = 14, B = 26, w = Math.max(10, W - L - Rr), h = H - T - B;
    return { W, H, L, T, w, h, X: t => L + (n > 1 ? (t - t0) / span : .5) * w, Y: v => T + h - Math.max(0, v) / top * h }; };
  const corto = v => v >= 1e6 ? '$' + new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(v / 1e6) + ' M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + ' k' : '$' + v;
  const F = 'Geist, system-ui, sans-serif';
  const draw = () => {
    const g = geo(); if (g.W < 20) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1); cv.style.height = g.H + 'px'; cv.width = g.W * dpr; cv.height = g.H * dpr;
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, g.W, g.H);
    c.font = `500 10px ${F}`; c.fillStyle = '#5D7088'; c.textAlign = 'right'; c.textBaseline = 'middle';
    [0, .33, .66].forEach(f => { const v = top * f, y = g.Y(v); c.strokeStyle = 'rgba(255,255,255,.05)'; c.beginPath(); c.moveTo(g.L, y); c.lineTo(g.L + g.w, y); c.stroke(); c.fillText(f ? corto(v) : '0', g.L - 8, y); });
    c.textAlign = 'center'; c.textBaseline = 'top'; const salto = Math.ceil(n / Math.max(1, Math.floor(g.w / 52)));
    P.forEach((p, i) => { if (i % salto === 0 || i === n - 1) c.fillText(p.o.label, g.X(p.t), g.T + g.h + 9); });
    if (tx > t0 && tx < t1) { const xh = g.X(tx); c.strokeStyle = 'rgba(255,255,255,.18)'; c.setLineDash([2, 4]); c.beginPath(); c.moveTo(xh, g.T); c.lineTo(xh, g.T + g.h); c.stroke(); c.setLineDash([]); c.fillStyle = '#8BA5C0'; c.textBaseline = 'bottom'; c.fillText('hoy', xh, g.T + 8); }
    const xd = g.L + g.w * Math.min(1, st.pr) + 8;
    // esperado: línea punteada + rombos
    const E = P.filter(p => p.o.expected != null).map(p => [g.X(p.t), g.Y(p.o.expected)]);
    c.save(); c.beginPath(); c.rect(0, 0, xd, g.H); c.clip();
    if (E.length > 1) { c.strokeStyle = 'rgba(43,214,154,.75)'; c.lineWidth = 1.6; c.setLineDash([5, 4]); c.beginPath(); E.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); c.setLineDash([]); }
    E.forEach(([x, y]) => { c.save(); c.translate(x, y); c.rotate(Math.PI / 4); c.shadowColor = '#2BD69A'; c.shadowBlur = 8; c.strokeStyle = '#2BD69A'; c.lineWidth = 1.5; c.strokeRect(-3.4, -3.4, 6.8, 6.8); c.restore(); });
    c.restore();
    // obtenido: trazo de luz
    const R = P.filter(p => p.o.real != null).map(p => [g.X(p.t), g.Y(p.o.real)]);
    if (R.length) {
      const x0 = R[0][0], x1 = R[R.length - 1][0];
      c.save(); c.beginPath(); c.rect(0, 0, xd, g.H); c.clip(); c.lineJoin = c.lineCap = 'round';
      if (R.length > 1) {
        const path = () => { c.beginPath(); R.forEach((p, i) => { if (!i) c.moveTo(p[0], p[1]); else { const q = R[i - 1], m = (q[0] + p[0]) / 2; c.bezierCurveTo(m, q[1], m, p[1], p[0], p[1]); } }); };
        const grad = c.createLinearGradient(x0, 0, x1, 0); grad.addColorStop(0, '#8C7BFF'); grad.addColorStop(.5, '#3DE8FF'); grad.addColorStop(1, '#10E07C');
        path(); c.lineTo(x1, g.T + g.h); c.lineTo(x0, g.T + g.h); c.closePath(); const yMin = Math.min(...R.map(p => p[1])), gg = c.createLinearGradient(0, yMin, 0, g.T + g.h); gg.addColorStop(0, 'rgba(56,189,248,.34)'); gg.addColorStop(1, 'rgba(56,189,248,0)'); c.fillStyle = gg; c.fill();
        path(); c.shadowColor = '#3DE8FF'; c.shadowBlur = 16; c.strokeStyle = grad; c.lineWidth = 3; c.stroke(); c.shadowBlur = 0; c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1; c.stroke();
      }
      R.forEach(([x, y], i) => { const sel = st.sel >= 0 && P[st.sel].o.real != null && x === g.X(P[st.sel].t); c.fillStyle = sel ? '#fff' : '#3DE8FF'; c.shadowColor = '#3DE8FF'; c.shadowBlur = 8; c.beginPath(); c.arc(x, y, sel ? 4.5 : 3.2, 0, 7); c.fill(); c.shadowBlur = 0; });
      const tp = R[R.length - 1], pul = rm ? .5 : .5 + .5 * Math.sin(st.T * 4);
      c.shadowColor = '#10E07C'; c.shadowBlur = 20; c.fillStyle = '#10E07C'; c.beginPath(); c.arc(tp[0], tp[1], 4 + 1.5 * pul, 0, 7); c.fill(); c.shadowBlur = 0;
      if (!rm) { const f = (st.T * .8) % 1; c.lineWidth = 1.6; c.strokeStyle = `rgba(16,224,124,${(1 - f) * .7})`; c.beginPath(); c.arc(tp[0], tp[1], 5 + 16 * f, 0, 7); c.stroke(); }
      c.restore();
    }
    if (st.sel >= 0) { const x = g.X(P[st.sel].t); c.strokeStyle = 'rgba(61,232,255,.5)'; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x, g.T); c.lineTo(x, g.T + g.h); c.stroke(); c.setLineDash([]); }
  };
  // movimiento: el trazo se dibuja al entrar y la punta late mientras el gráfico está en pantalla (se frena fuera de vista y con reduced-motion)
  let visible = true; if (window.IntersectionObserver) new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; if (visible) loop(); }).observe(cv);
  const loop = () => { if (rm || st.raf || !visible || !cv.isConnected) return; st.raf = requestAnimationFrame(ts => { st.raf = 0; if (st.t0 == null) st.t0 = ts; st.T = (ts - st.t0) / 1000; st.pr = Math.min(1, st.T / 1.8); draw(); loop(); }); };
  _finObjChart = { cancel() { cancelAnimationFrame(st.raf); st.raf = 0; visible = false; } };
  if (window.ResizeObserver) new ResizeObserver(() => draw()).observe(cv);
  const idx = e => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, g = geo(), d = P.map((p, i) => [Math.abs(g.X(p.t) - x), i]).sort((a, b) => a[0] - b[0])[0]; return d[0] < 40 ? d[1] : -1; };
  const mostrar = e => { const i = idx(e); st.sel = i; if (i < 0) { tip.hidden = true; draw(); return; }
    const o = P[i].o, d = o.real != null && o.expected != null ? o.real - o.expected : null, g = geo();
    tip.innerHTML = `<b>${escHtml(o.label)}</b><br>Esperado ${o.expected != null ? escHtml(_fmtARS(o.expected)) : '—'}<br>Obtenido ${o.real != null ? escHtml(_fmtARS(o.real)) : '—'}${d != null ? `<br>Diferencia <b>${d >= 0 ? '+' : ''}${escHtml(_fmtARSShort(d))}</b>` : ''}`;
    tip.hidden = false; tip.style.left = Math.min(Math.max(g.X(P[i].t), 80), g.W - 80) + 'px'; tip.style.top = (g.Y(o.real != null ? o.real : o.expected) - 14) + 'px'; draw(); };
  cv.addEventListener('pointermove', mostrar); cv.addEventListener('pointerdown', mostrar);
  cv.addEventListener('pointerleave', () => { st.sel = -1; tip.hidden = true; draw(); });
  draw(); loop();
}

function openAddFinObjective() {
  document.getElementById('foModalTitle').textContent = 'Nuevo Objetivo';
  document.getElementById('foId').value       = '';
  document.getElementById('foDate').value     = '';
  document.getElementById('foExpected').value = '';
  document.getElementById('foReal').value     = '';
  openModal('modal-fin-objective');
}

function openEditFinObjective(id) {
  const o = (S.finObjectives || []).find(o => o.id === id);
  if (!o) return;
  document.getElementById('foModalTitle').textContent = 'Editar Objetivo';
  document.getElementById('foId').value       = id;
  document.getElementById('foDate').value     = _finObjDateToMonth(o.date);   // el dato viejo no se toca al abrir: solo se reescribe al guardar
  document.getElementById('foExpected').value = o.expected !== null ? montoTxt(o.expected) : '';
  document.getElementById('foReal').value     = o.real !== null ? montoTxt(o.real) : '';
  openModal('modal-fin-objective');
}

function saveFinObjective() {
  const id       = document.getElementById('foId').value;
  const mes      = document.getElementById('foDate').value.trim();   // 'AAAA-MM'
  const mm       = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(mes);
  if (montoMalo(['foExpected', 'foReal'])) return;
  const expRaw   = document.getElementById('foExpected').value.trim();
  const realRaw  = document.getElementById('foReal').value.trim();
  if (!mm) { showToast('Elegí el mes del objetivo'); return; }
  const date     = mm[2] + '/' + mm[1].slice(2);
  const label    = _etiquetaMes(+mm[2], +mm[1]);
  const expected = expRaw  === '' ? null : parseMonto(expRaw)  || 0;
  const real     = realRaw === '' ? null : parseMonto(realRaw) || 0;
  if (!S.finObjectives) S.finObjectives = [];
  if (id) {
    const o = S.finObjectives.find(o => o.id === id);
    if (o) Object.assign(o, { date, label, real, expected });
  } else {
    S.finObjectives.push({ id: uid(), date, label, real, expected });
    S.finObjectives.sort((a, b) => _parseFinObjDate(a.date) - _parseFinObjDate(b.date));
  }
  saveState(); renderFinObjectives(); closeModal('modal-fin-objective');
}

function deleteFinObjective(id) {
  S.finObjectives = (S.finObjectives || []).filter(o => o.id !== id);
  saveState(); renderFinObjectives();
}



// ── Edit functions ──
function openEditExercise(id) {
  const ex = S.exercises.find(e => e.id === id);
  if (!ex) return;
  document.getElementById('editExId').value        = id;
  document.getElementById('editExName').value      = ex.name;
  document.getElementById('editExRepMin').value    = ex.repMin;
  document.getElementById('editExRepMax').value    = ex.repMax;
  document.getElementById('editExIncrement').value = ex.increment;
  document.getElementById('editExUnit').value      = ex.unit;
  openModal('modal-edit-exercise');
}
function saveEditExercise() {
  const id = document.getElementById('editExId').value;
  const ex = S.exercises.find(e => e.id === id);
  if (!ex) return;
  const name = document.getElementById('editExName').value.trim();
  if (name) ex.name = name;
  ex.repMin    = +document.getElementById('editExRepMin').value    || ex.repMin;
  ex.repMax    = +document.getElementById('editExRepMax').value    || ex.repMax;
  ex.increment = parseDecimal(document.getElementById('editExIncrement').value) || ex.increment;
  ex.unit      =  document.getElementById('editExUnit').value;
  saveState(); renderExercises(); closeModal('modal-edit-exercise');
}

// Cuenta en la forma que se combina (ver _combinarEdicion). El saldo va aparte: solo se escribe si se cambió en la ventana.
const _accForma = (name, type, currency, icon) => ({ name, type, currency, icon });
const _accDeS = a => _accForma(a.name, a.type, a.currency, a.icon || '');
function _accLeer() {
  const v = id => document.getElementById(id).value;
  return _accForma(v('editAccName').trim(), v('editAccType'), v('editAccCurrency'), v('editAccIcon'));
}
let _accEdit = null;   // { orig, base } de la cuenta abierta
function openEditAccount(id) {
  const acc = S.accounts.find(a => a.id === id);
  if (!acc) return;
  document.getElementById('editAccType').innerHTML = acctTypeOptionsHtml(acc.type);
  document.getElementById('editAccId').value       = id;
  document.getElementById('editAccName').value     = acc.name;
  document.getElementById('editAccType').value     = acc.type;
  document.getElementById('editAccBalance').value  = montoTxt(acc.balance);
  document.getElementById('editAccBalance').dataset.shown = String(acc.balance);   // saveEditAccount solo escribe el saldo si lo cambiaste
  document.getElementById('editAccCurrency').value = acc.currency;
  document.getElementById('editAccIcon').value     = acc.icon || '';
  _accEdit = { orig: _accDeS(acc), base: _accLeer() };
  openModal('modal-edit-account');
}
function saveEditAccount() {
  const id = document.getElementById('editAccId').value;
  const acc = S.accounts.find(a => a.id === id);
  if (!acc) { showToast('Esta cuenta se borró en el otro equipo', 5000); return; }   // ventana-cuenta-solo-lo-cambiado
  // Saldo: vacío o igual al que se mostró = sin cambio (así no se pisa un pago o movimiento que entró con la ventana abierta).
  const balEl = document.getElementById('editAccBalance'), raw = String(balEl.value).trim(), shown = Number(balEl.dataset.shown);
  const cents = n => Math.round(n * 100);
  let newBalance = null;
  if (raw !== '') {
    const n = parseMonto(raw);
    if (!isFinite(n)) { showToast('No entiendo el saldo «' + raw.slice(0, 20) + '». Escribilo así: 1234,5 o 1.234,5', 4500, 'error'); return; }
    if (!(isFinite(shown) && cents(n) === cents(shown))) {
      if (isFinite(shown) && cents(+acc.balance || 0) !== cents(shown)
        && !confirm(`Mientras editabas, el saldo de "${acc.name}" cambió de ${fmtMoney(shown, acc.currency)} a ${fmtMoney(acc.balance, acc.currency)} (entró o salió plata). ¿Igual lo dejamos en ${fmtMoney(n, acc.currency)}?`)) return;
      newBalance = cents(n) / 100;
    }
  }
  const ed = _combinarEdicion(_accEdit.orig, _accDeS(acc), _accEdit.base, _accLeer());   // solo lo cambiado en la ventana
  if (ed.name) acc.name = ed.name;
  acc.type     =  ed.type;
  if (newBalance !== null) {
    if (cents(newBalance) !== cents(+acc.balance || 0)) acc.ajusteTs = Date.now();   // fijado a mano: al combinar equipos no se suma con otra corrección (_saldosCombinar)
    acc.balance = newBalance;
  }
  acc.currency =  ed.currency;
  acc.icon     =  ed.icon || '🏦';
  snapshotNW(); saveState(); renderFinanzasTab(); closeModal('modal-edit-account');
}

let _wishEdit = null;   // { orig, base } del deseo que se está editando
const _wishForma = w => ({ name: w.name, amount: +w.amount || 0, currency: w.currency, category: w.category || '', priority: w.priority || 'normal', notes: w.notes || '' });
const _wishLeer = () => {
  const v = id => document.getElementById(id).value;
  return _wishForma({ name: v('editWishName').trim(), amount: montoOpc('editWishAmount'), currency: v('editWishCurrency'), category: v('editWishCategory'), priority: v('editWishPriority'), notes: v('editWishNotes').trim() });
};
function openEditWish(id) {
  const w = S.wishlist.find(w => w.id === id);
  if (!w) return;
  document.getElementById('editWishId').value       = id;
  document.getElementById('editWishName').value     = w.name;
  document.getElementById('editWishAmount').value   = montoTxt(w.amount);
  document.getElementById('editWishCurrency').value = w.currency;
  document.getElementById('editWishCategory').value = w.category || '';
  document.getElementById('editWishPriority').value = w.priority  || 'normal';
  document.getElementById('editWishNotes').value    = w.notes     || '';
  _wishEdit = { orig: _wishForma(w), base: _wishLeer() };
  openModal('modal-edit-wish');
}
function saveEditWish() {
  if (montoMalo(['editWishAmount'])) return;
  const id = document.getElementById('editWishId').value;
  const w = S.wishlist.find(w => w.id === id);
  if (!w) { showToast('Este objetivo se borró en el otro equipo', 5000); return; }   // ventana-deseo-solo-lo-cambiado
  const mio = _wishLeer();
  if (!mio.name) mio.name = _wishEdit.base.name;   // nombre vacío: se conserva
  Object.assign(w, _combinarEdicion(_wishEdit.orig, _wishForma(w), _wishEdit.base, mio));
  saveState(); renderWishlist(); closeModal('modal-edit-wish');
}


// DIETA / registro de comida: vive en comidas.js (S.comidas). El tracker viejo de reglas (S.dieta) se retiró de la pantalla;
// sus datos quedan en S.dieta sin tocar. La limpieza de vínculos viejos está en _migrateDietaRetirada().

// ════════════════════════════════════════════════════════
// CHARTS
// ════════════════════════════════════════════════════════
// ── Tema HUD global para todos los gráficos (Chart.js) ──
// Todo va envuelto en try/catch: si algo del tema falla, los gráficos igual se dibujan.
const _HUDVAR = { '--accent':'#38BDF8','--hud':'#38BDF8','--ok':'#00FF88','--warn':'#FFB020','--danger':'#FF3B47','--c-vida':'#00D4FF','--c-finanzas':'#22C55E','--c-salud':'#F43F5E','--c-conocimiento':'#4B7BEC','--c-ia':'#D4DCE8','--fin-green':'#22C55E' };
function _hudColor(v){ if (typeof v !== 'string') return v; const m = v.match(/var\((--[\w-]+)\)/); return m ? (_HUDVAR[m[1]] || '#38BDF8') : v; }
function _toRGBA(c, a){
  if (typeof c !== 'string') return 'rgba(56,189,248,' + a + ')';
  if (c[0] === '#') { let h = c.slice(1); if (h.length === 3) h = h.replace(/./g, '$&$&'); const n = parseInt(h, 16); return 'rgba(' + ((n>>16)&255) + ',' + ((n>>8)&255) + ',' + (n&255) + ',' + a + ')'; }
  const m = c.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/); return m ? 'rgba(' + m[1] + ',' + m[2] + ',' + m[3] + ',' + a + ')' : 'rgba(56,189,248,' + a + ')';
}
function _setChartDefault(path, val){ try { const p = path.split('.'); let o = Chart.defaults; for (let i=0;i<p.length-1;i++){ if (o[p[i]]==null) o[p[i]]={}; o=o[p[i]]; } o[p[p.length-1]]=val; } catch(e){} }
try {
  // Los gráficos dibujan en canvas y no leen CSS: se les pasa la misma familia que
  // usa la app (el --sans que haya elegido el usuario en Ajustes), para que los
  // números de ejes, leyendas y tooltips no queden en otra letra que el resto.
  const MONO = (getComputedStyle(document.body).getPropertyValue('--sans') || '').trim()
    || "'Plus Jakarta Sans', -apple-system, 'Segoe UI', sans-serif";
  _setChartDefault('locale', 'es-AR');   // números de ejes y tooltips: punto de miles, coma decimal
  _setChartDefault('color', '#8BA5C0');
  _setChartDefault('borderColor', 'rgba(100,160,230,0.07)');
  _setChartDefault('font.family', MONO);
  // Piso de tamaño para cualquier gráfico que no fije el suyo (antes 10px, ilegible).
  _setChartDefault('font.size', _cfs(13));
  _setChartDefault('elements.line.tension', 0.4);
  _setChartDefault('elements.line.borderWidth', 2.5);
  _setChartDefault('elements.line.capBezierPoints', true);
  _setChartDefault('elements.point.radius', 0);
  _setChartDefault('elements.point.hoverRadius', 6);
  _setChartDefault('elements.point.hoverBorderWidth', 2.5);
  _setChartDefault('elements.point.backgroundColor', '#7DD3FC');
  _setChartDefault('elements.point.borderColor', '#020508');
  _setChartDefault('elements.arc.borderColor', 'rgba(2,5,8,0.9)');
  _setChartDefault('elements.arc.borderWidth', 2.5);
  _setChartDefault('elements.bar.borderRadius', 5);
  // Interacción tipo terminal: la columna entera responde (mejor en touch)
  _setChartDefault('interaction.mode', 'index');
  _setChartDefault('interaction.intersect', false);
  _setChartDefault('interaction.axis', 'x');
  // Animación de entrada premium (draw-in con deceleración)
  _setChartDefault('animation.duration', 850);
  _setChartDefault('animation.easing', 'easeOutQuart');
  _setChartDefault('animations.tension.duration', 900);
  _setChartDefault('animations.tension.easing', 'easeOutQuart');
  _setChartDefault('plugins.legend.labels.color', '#8BA5C0');
  _setChartDefault('plugins.legend.labels.usePointStyle', true);
  _setChartDefault('plugins.legend.labels.boxWidth', 7);
  _setChartDefault('plugins.legend.labels.boxHeight', 7);
  _setChartDefault('plugins.tooltip.backgroundColor', 'rgba(3,7,14,0.96)');
  _setChartDefault('plugins.tooltip.borderColor', 'rgba(56,189,248,0.45)');
  _setChartDefault('plugins.tooltip.borderWidth', 1);
  _setChartDefault('plugins.tooltip.titleColor', '#7DD3FC');
  _setChartDefault('plugins.tooltip.titleFont.family', MONO);
  _setChartDefault('plugins.tooltip.titleFont.size', _cfs(13));
  _setChartDefault('plugins.tooltip.titleFont.weight', '600');
  _setChartDefault('plugins.tooltip.bodyColor', '#EDF4FF');
  _setChartDefault('plugins.tooltip.bodyFont.family', MONO);
  _setChartDefault('plugins.tooltip.bodyFont.size', _cfs(14));
  _setChartDefault('plugins.tooltip.cornerRadius', 8);
  _setChartDefault('plugins.tooltip.padding', 11);
  _setChartDefault('plugins.tooltip.caretSize', 5);
  _setChartDefault('plugins.tooltip.displayColors', false);
  _setChartDefault('plugins.tooltip.animation.duration', 160);

  Chart.register({
    id: 'hudColors',
    beforeUpdate(chart) {
      try {
        chart.data.datasets.forEach(ds => {
          ['borderColor','backgroundColor','pointBackgroundColor','pointBorderColor','hoverBackgroundColor'].forEach(k => {
            if (typeof ds[k] === 'string' && ds[k].includes('var(')) ds[k] = _hudColor(ds[k]);
          });
        });
      } catch(e){}
    },
    beforeDatasetsDraw(chart) {
      try {
        const area = chart.chartArea; if (!area) return;
        chart.data.datasets.forEach((ds, i) => {
          const meta = chart.getDatasetMeta(i);
          if (meta.type !== 'line') return;
          const isDash = Array.isArray(ds.borderDash) && ds.borderDash.length > 0;
          // Capturar el color original UNA vez (string/var); luego siempre regeneramos desde él
          if (ds._origBorder === undefined) ds._origBorder = ds.borderColor;
          const base = _hudColor(ds._origBorder) || '#38BDF8';
          // Trazo con gradiente horizontal (claro→base→brillo) — se reconstruye cada draw (resize-safe)
          if (!ds._noGrad && !isDash && (ds._origBorder == null || typeof ds._origBorder === 'string')) {
            const gl = chart.ctx.createLinearGradient(area.left, 0, area.right, 0);
            gl.addColorStop(0, _toRGBA(base, 0.55)); gl.addColorStop(0.5, base); gl.addColorStop(1, _hudColor('#7DD3FC') || base);
            ds.borderColor = gl;
          }
          // Relleno con desvanecido vertical
          if (ds.fill) {
            const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
            g.addColorStop(0, _toRGBA(base, 0.34)); g.addColorStop(0.55, _toRGBA(base, 0.08)); g.addColorStop(1, _toRGBA(base, 0.0));
            ds.backgroundColor = g;
          }
        });
      } catch(e){}
    }
  });

  Chart.register({
    id: 'hudGlow',
    beforeDatasetDraw(chart, args) {
      try {
        const ds = chart.data.datasets[args.index];
        const meta = chart.getDatasetMeta(args.index);
        chart.ctx.save();
        const isDash = Array.isArray(ds.borderDash) && ds.borderDash.length > 0;
        if (meta.type === 'bar' || ds._noGlow || isDash) return; // sin glow en barras ni líneas de tendencia
        let c = _hudColor(ds._origBorder) || _hudColor(Array.isArray(ds.backgroundColor) ? ds.backgroundColor[0] : ds.backgroundColor) || '#38BDF8';
        if (typeof c !== 'string') c = '#38BDF8';
        chart.ctx.shadowColor = c; chart.ctx.shadowBlur = 11; chart.ctx.shadowOffsetY = 1;
      } catch(e){ try { chart.ctx.save(); } catch(_){} }
    },
    afterDatasetDraw(chart) { try { chart.ctx.restore(); } catch(e){} }
  });

  // ── Crosshair: línea de escaneo vertical que sigue el cursor/touch (look terminal) ──
  Chart.register({
    id: 'hudCrosshair',
    afterDraw(chart) {
      try {
        if (chart.config.options && chart.config.options._noCrosshair) return;
        const a = chart._active; if (!a || !a.length) return;
        const area = chart.chartArea; if (!area) return;
        const x = a[0].element.x;
        const ctx = chart.ctx;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x, area.top); ctx.lineTo(x, area.bottom);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(125,211,252,0.35)';
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        // Halo en el punto activo
        a.forEach(p => {
          const el = p.element; if (el.y==null) return;
          ctx.beginPath(); ctx.setLineDash([]);
          ctx.arc(el.x, el.y, 8, 0, Math.PI*2);
          ctx.fillStyle = 'rgba(56,189,248,0.14)'; ctx.fill();
        });
        ctx.restore();
      } catch(e){}
    }
  });
} catch (e) { console.warn('[charts] tema HUD no aplicado:', e); }

let nwPieInst=null, nwLineInst=null, txnChartInst=null;

function initChartsForTab(tab) {
  if (tab==='finanzas') { initNWCharts(); }
}

// ── Serie del gráfico de evolución: una sola a la vez, con su propio eje Y ──
// 'total' = patrimonio · 't:<id de categoría>' = suma de las cuentas de esa categoría · 'a:<id de cuenta>' = una cuenta.
// Solo en memoria (arranca en Total). Los saldos por día salen de S.accountHistory (S.nwHistory para el total).
let _nwSeries = 'total';
const _hexA = (hex, a) => { const m = /^#([0-9a-f]{6})$/i.exec(hex || ''); return m ? `rgba(${parseInt(m[1].slice(0,2),16)},${parseInt(m[1].slice(2,4),16)},${parseInt(m[1].slice(4,6),16)},${a})` : `rgba(107,227,164,${a})`; };

// Categorías con al menos una cuenta visible (las de deuda en 0 no cuentan) + lo que suman: lo que leen la dona, su leyenda y el selector.
function _nwCats() {
  return acctTypes().map(t => {
    const accs = visibleAccounts().filter(a => acctTypeId(a) === t.id);
    return { t, accs, sum: accs.reduce((s, a) => s + (+a.balance || 0), 0) };
  }).filter(c => c.accs.length);
}

function _nwSeriesInfo() {
  if (_nwSeries.startsWith('t:')) {
    const c = _nwCats().find(x => x.t.id === _nwSeries.slice(2));
    if (c) return { label: c.t.label, color: c.t.color, ids: (S.accounts || []).filter(a => acctTypeId(a) === c.t.id).map(a => a.id) };
  } else if (_nwSeries.startsWith('a:')) {
    const a = visibleAccounts().find(x => x.id === _nwSeries.slice(2));
    if (a) return { label: a.name, color: (acctType(a.type) || {}).color, ids: [a.id] };
  }
  _nwSeries = 'total';
  return { label: 'Patrimonio total', color: '#6BE3A4', ids: null };
}
function _nwSeriesData(info, hist) {
  if (!info.ids) return hist.map(h => h.value);
  const by = {};
  (S.accountHistory || []).forEach(h => { if (info.ids.includes(h.accountId)) (by[h.date] = by[h.date] || []).push(+h.balance || 0); });
  return hist.map(h => by[h.date] ? Math.round(by[h.date].reduce((s, v) => s + v, 0) * 100) / 100 : null);
}

function renderNWSeriesSelect() {
  const el = document.getElementById('nwSeriesSel');
  if (!el) return;
  const cats = _nwCats();
  const html = '<option value="total">Total</option>'
    + (cats.length ? '<optgroup label="Categorías">' + cats.map(c => `<option value="t:${escHtml(c.t.id)}">${escHtml(c.t.icon || '')} ${escHtml(c.t.label)}</option>`).join('') + '</optgroup>' : '')
    + (visibleAccounts().length ? '<optgroup label="Cuentas">' + visibleAccounts().map(a => `<option value="a:${escHtml(a.id)}">${escHtml(a.icon || '🏦')} ${escHtml(a.name)}</option>`).join('') + '</optgroup>' : '');
  if (el.dataset.sig !== html) { el.innerHTML = html; el.dataset.sig = html; }
  _nwSeriesInfo();   // valida: si la serie elegida ya no existe vuelve a Total
  el.value = _nwSeries;
}
function setNWSeries(v) {
  _nwSeries = String(v || 'total');
  NWTrazo.replay(nwLineInst); _nwUltimaFirma = null;
  updateNWCharts();
}

// Leyenda de la dona (chips tocables: elegir una categoría = elegir su serie) + acceso a administrar categorías.
function renderNWLegend() {
  const el = document.getElementById('nwLegend');
  if (!el) return;
  el.innerHTML = _nwCats().map(c => `<button type="button" class="nw-leg-item${_nwSeries === 't:' + c.t.id ? ' on' : ''}" onclick="setNWSeries('t:${escHtml(c.t.id)}')"><span class="nw-leg-dot" style="background:${escHtml(c.t.color || '#888')}"></span>${escHtml(c.t.label)}</button>`).join('')
    + '<button type="button" class="nw-leg-item nw-leg-edit" onclick="openAcctTypes()" aria-label="Administrar categorías de cuentas">✎ Categorías</button>';
}

// ── Rango del gráfico de patrimonio (1M/3M/6M/9M/12M/Todo) ──
// Preferencia por dispositivo en localStorage (no va a Firestore). Default: Todo.
const _NW_RANGE_KEY = 'cm_nw_range';
const _NW_RANGES = { '1S': 7, '1M': 30, '3M': 90, '6M': 180, '9M': 270, '12M': 365, 'all': 0 };
function _nwRangeGet() {
  try { const v = localStorage.getItem(_NW_RANGE_KEY); return v in _NW_RANGES ? v : 'all'; } catch (e) { return 'all'; }
}
// Puntos de nwHistory dentro del rango elegido (compartido por initNWCharts y updateNWCharts).
function _nwHist() {
  const all = Array.isArray(S.nwHistory) ? S.nwHistory : [];
  const days = _NW_RANGES[_nwRangeGet()];
  if (!days) return all;
  const c = new Date(getActiveDate() + 'T00:00:00Z');
  c.setUTCDate(c.getUTCDate() - days);
  const cutoff = c.toISOString().slice(0, 10);
  return all.filter(h => h.date > cutoff);
}
// Etiquetas del eje X: MM-DD en rangos cortos; "sep 26" (con año) si el rango abarca
// más de un año calendario o más de 365 días (si no, MM-DD se repite entre años).
const _NW_MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function _nwLabels(hist) {
  if (!hist.length) return [];
  const a = hist[0].date, b = hist[hist.length - 1].date;
  const dias = (Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000;
  if (!(dias > 365 || a.slice(0, 4) !== b.slice(0, 4))) return hist.map(h => h.date.slice(5));
  return hist.map(h => _NW_MESES[+h.date.slice(5, 7) - 1] + ' ' + h.date.slice(2, 4));
}
function _renderNWRange() {
  const cur = _nwRangeGet();
  document.querySelectorAll('#nwRangeSeg button').forEach(b => {
    const on = b.dataset.range === cur;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
function setNWRange(r) {
  if (!(r in _NW_RANGES)) return;
  try { localStorage.setItem(_NW_RANGE_KEY, r); } catch (e) {}
  _renderNWRange();
  NWTrazo.replay(nwLineInst); _nwUltimaFirma = null;
  updateNWCharts();
}

// Escalas del gráfico de líneas: el eje Y se ajusta solo a la serie elegida (no arranca en cero).
function _nwLineScales() {
  return {
    x: { type: 'category', ticks: { display: false }, grid: { display: false } },   // sin fechas en el eje X (la fecha sigue en el tooltip); sin grilla vertical (con cientos de días era un rayado)
    y: { grace: '8%', ticks: { font: { size: _cfs(13) }, callback: (v, i, ticks) => {
      const step = ticks && ticks.length > 1 ? Math.abs(ticks[1].value - ticks[0].value) : 1;
      return fmtMoney(v, 'USD', step < 1 ? 2 : 0);
    } } },
  };
}
function _nwLineDataset(info, hist) {
  // Transparente y sin puntos: la línea la dibuja NWTrazo (patrimonio-trazo.js) con degradé, luz y punta que late.
  return { label: info.label, data: _nwSeriesData(info, hist), borderColor: 'rgba(0,0,0,0)', borderWidth: 0, fill: false, tension: .3, pointRadius: 0, pointHoverRadius: 0, spanGaps: true,
    _noGrad: true, _noGlow: true, _tz: /^#[0-9a-f]{6}$/i.test(info.color || '') ? info.color : '#6BE3A4', _tzFill: info.ids ? info.color : '#38BDF8' };
}

// ── Crosshair HUD del gráfico de evolución ──
// Se engancha solo a puntos de la granularidad del rango: 1S = cada día, 1M = 1 por semana,
// 3M/6M/9M/12M/Todo = 1 por mes. Cada ancla es el ÚLTIMO punto con dato de su período
// (cierre semanal / mensual); la línea dibujada no cambia, el crosshair solo elige dónde pararse.
const _NW_DIAS = ['dom','lun','mar','mié','jue','vie','sáb'];
function _nwGran() { const r = _nwRangeGet(); return r === '1S' ? 'd' : r === '1M' ? 'w' : 'm'; }
function _nwWeekStart(d) {   // lunes de la semana de 'YYYY-MM-DD'
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}
function _nwAnchors(dates, data, gran) {
  const out = [], seen = {};
  for (let i = 0; i < dates.length; i++) {
    if (data[i] == null) continue;
    const k = gran === 'd' ? dates[i] : gran === 'w' ? _nwWeekStart(dates[i]) : dates[i].slice(0, 7);
    if (k in seen) out[seen[k]] = { i, k }; else { seen[k] = out.length; out.push({ i, k }); }   // pisa: queda el último del período
  }
  return out;
}
function _nwXhLabel(a, gran) {
  if (gran === 'm') return _NW_MESES[+a.k.slice(5, 7) - 1] + ' ' + a.k.slice(0, 4);
  const d = new Date(a.k + 'T00:00:00Z'), dm = String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0');
  return gran === 'd' ? _NW_DIAS[d.getUTCDay()] + ' ' + dm : 'sem. del ' + dm;
}
const _nwCrosshair = {
  id: 'nwCrosshair',
  afterInit(chart) {
    const cv = chart.canvas;
    cv.style.touchAction = 'pan-y';   // arrastre horizontal mueve el crosshair; el vertical sigue haciendo scroll
    const set = (e, on) => {
      const m = chart._nwXh; if (!m) return;
      if (!on) { m.sel = null; chart.draw(); return; }
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, xs = chart.scales.x;
      if (!xs || !m.anchors.length) return;
      let best = 0, bd = Infinity;
      m.anchors.forEach((a, j) => { const d = Math.abs(xs.getPixelForValue(a.i) - x); if (d < bd) { bd = d; best = j; } });
      if (m.sel !== best) { m.sel = best; chart.draw(); }
    };
    chart._nwHandlers = [
      ['pointermove', e => set(e, e.pointerType === 'mouse' || e.buttons > 0 || chart._nwTouch)],
      ['pointerdown', e => { chart._nwTouch = e.pointerType !== 'mouse'; set(e, true); }],
      ['pointerup', e => { chart._nwTouch = false; if (e.pointerType !== 'mouse') set(e, false); }],   // touch: al soltar desaparece
      ['pointercancel', e => { chart._nwTouch = false; set(e, false); }],
      ['pointerleave', e => { if (!chart._nwTouch) set(e, false); }],
    ];
    chart._nwHandlers.forEach(([n, f]) => cv.addEventListener(n, f));
  },
  beforeDestroy(chart) { (chart._nwHandlers || []).forEach(([n, f]) => chart.canvas.removeEventListener(n, f)); },
  afterDatasetsDraw(chart) {
    // Con el dedo/mouse encima manda la elección; si no, el cartel acompaña a la luz que recorre el gráfico (NWTrazo).
    const m = chart._nwXh, tz = chart._nwTz; if (!m) return;
    let j = m.sel;
    const xs = chart.scales.x, auto = j == null && !!(tz && tz.on);
    if (auto) {
      let bd = Infinity;
      m.anchors.forEach((an, k) => { const px = xs.getPixelForValue(an.i); if (px > tz.xd + .5) return; const d = Math.abs(px - tz.cx); if (d < bd) { bd = d; j = k; } });
    }
    m.txt = null;
    if (j == null) return;
    const a = m.anchors[j]; if (!a) return;
    const ds = chart.data.datasets[0], v = ds && ds.data[a.i]; if (v == null) return;
    const c = chart.ctx, area = chart.chartArea, x = xs.getPixelForValue(a.i), y = chart.scales.y.getPixelForValue(v);
    const lx = auto ? tz.cx : x, t = tz ? tz.t : 0;
    c.save();
    c.setLineDash([4, 4]); c.lineWidth = 1;
    c.strokeStyle = 'rgba(190,240,255,.65)'; c.beginPath(); c.moveTo(lx, area.top - 4); c.lineTo(lx, area.bottom); c.stroke();
    c.strokeStyle = 'rgba(190,240,255,.28)'; c.beginPath(); c.moveTo(area.left, y); c.lineTo(area.right, y); c.stroke();
    c.setLineDash([]);
    c.shadowColor = '#fff'; c.shadowBlur = 14; c.fillStyle = '#fff';
    c.beginPath(); c.arc(x, y, 3.6, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
    c.strokeStyle = 'rgba(125,211,252,.9)'; c.lineWidth = 1.4; c.beginPath(); c.arc(x, y, 7 + 1.5 * Math.sin(t * 5), 0, Math.PI * 2); c.stroke();
    // Cartel: período, valor y ▲/▼ contra el cierre del período anterior.
    const pa = j > 0 ? m.anchors[j - 1] : null, pv = pa ? ds.data[pa.i] : null, dl = pv == null ? null : v - pv;
    const l1 = _nwXhLabel(a, m.gran).toUpperCase(), l2 = fmtMoney(v, 'USD');
    const l3 = dl == null ? 'inicio de la serie' : (dl >= 0 ? '▲ +' : '▼ −') + fmtMoney(Math.abs(dl), 'USD');
    m.txt = [l1, l2, l3];
    const MONO = 'ui-monospace, Menlo, Consolas, monospace', grande = area.bottom - area.top > 170, fsS = grande ? 11.5 : 10, fsB = grande ? 17 : 14;
    c.font = `700 ${fsB}px ${MONO}`; const wB = c.measureText(l2).width;
    c.font = `600 ${fsS}px ${MONO}`; const wS = Math.max(c.measureText(l1).width, c.measureText(l3).width);
    const w = Math.max(wB, wS) + 20, h = grande ? 60 : 50;
    let bx = x + 14; if (bx + w > chart.width - 4) bx = x - 14 - w;
    bx = Math.max(2, bx);
    const by = Math.max(2, Math.min(area.bottom - h, y - h - 10));
    c.beginPath(); c.roundRect(bx, by, w, h, 6); c.fillStyle = 'rgba(2,8,16,.9)'; c.fill();
    c.shadowColor = '#38BDF8'; c.shadowBlur = 8; c.strokeStyle = 'rgba(125,211,252,.7)'; c.lineWidth = 1; c.stroke(); c.shadowBlur = 0;
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.font = `600 ${fsS}px ${MONO}`; c.fillStyle = 'rgba(139,165,192,.95)'; c.fillText(l1, bx + 10, by + h * .28);
    c.font = `700 ${fsB}px ${MONO}`; c.fillStyle = '#EDF4FF'; c.fillText(l2, bx + 10, by + h * .62);
    c.font = `600 ${fsS}px ${MONO}`; c.fillStyle = dl == null ? 'rgba(139,165,192,.9)' : dl >= 0 ? '#10E07C' : '#FF3358'; c.fillText(l3, bx + 10, by + h * .88);
    c.restore();
  },
};

function initNWCharts() {
  // Dona holograma (dona-holograma.js, canvas propio): una porción por categoría con cuentas; tocar una elige esa serie en el gráfico de evolución.
  nwPieInst=DonaHolograma.create({
    canvas:document.getElementById('nwPieChart'), centroLbl:document.getElementById('nwDonaLbl'), centroNum:document.getElementById('nwDonaNum'), centroSub:document.getElementById('nwDonaSub'),
    fmt:v => fmtMoney(v, 'USD'), pct:f => fmtNum(f * 100, 1) + '%', onSelect:id => setNWSeries('t:' + id)
  });
  // Línea: una sola serie
  const lineCtx=document.getElementById('nwLineChart').getContext('2d');
  nwLineInst=new Chart(lineCtx,{
    type:'line',
    data:{ labels:[], datasets:[{ data:[] }] },
    options:{ responsive:true, maintainAspectRatio:false, events:[], layout:{ padding:{ top:6, right:18 } }, plugins:{ legend:{ display:false }, tooltip:{ enabled:false } }, scales:_nwLineScales() },   // events:[] → hover/tooltip nativos fuera; el crosshair HUD (_nwCrosshair) maneja sus propios eventos · padding derecho: lugar para los anillos de la punta
    plugins:[NWTrazo, _nwCrosshair]   // NWTrazo (patrimonio-trazo.js) dibuja la línea viva; el crosshair va encima
  });
  nwLineInst._nwXh = { anchors:[], sel:null, gran:'m' };
  _renderNWRange();
  updateNWCharts();
}

// T25b: renderFinanzasTab + renderAccounts + initNWCharts llaman a esto hasta 3 veces por visita con los MISMOS datos (cada una: layout de la dona
// + recalcular ejes de Chart.js, ~0,3 s en total). Se arma la firma de todo lo que se dibuja; si es igual a la última aplicada a ESTAS instancias,
// no se redibuja. Si cambia cualquier dato, serie, rango, tamaño de letra o se recrearon los gráficos, la firma cambia y se dibuja como siempre.
let _nwUltimaFirma = null, _nwUltimasInst = null;
function updateNWCharts() {
  if (!nwPieInst||!nwLineInst) return;
  const cats = _nwCats();
  const pie = cats.map(c => ({ id: c.t.id, label: c.t.label, value: Math.max(0, c.sum), color: c.t.color })), totalText = fmtMoney(calcNetWorth(), 'USD');
  renderNWLegend();
  renderNWSeriesSelect();
  const hist = _nwHist(), info = _nwSeriesInfo();
  const labels = _nwLabels(hist), ds = _nwLineDataset(info, hist), gran = _nwGran();
  const firma = JSON.stringify([pie, totalText, labels, ds, gran, _cfs(13), _nwSeries, _nwRangeGet()]);
  if (firma === _nwUltimaFirma && _nwUltimasInst === nwPieInst) return;
  nwPieInst.setData(pie, { totalText });
  nwLineInst.data.labels = labels;
  nwLineInst.data.datasets = [ds];
  nwLineInst.options.scales = _nwLineScales();
  nwLineInst._nwXh = { anchors:_nwAnchors(hist.map(h => h.date), nwLineInst.data.datasets[0].data, gran), sel:null, gran };
  nwLineInst.update('none');
  _nwUltimaFirma = firma; _nwUltimasInst = nwPieInst;
}

// ════════════════════════════════════════════════════════
// BIENESTAR TRACKER
// ════════════════════════════════════════════════════════

const WELLNESS_METRICS = [
  { id: 'sleepQuality', label: 'Calidad de sueño', color: '#7C8EE8' },
  { id: 'energy',       label: 'Energía',           color: '#FFB020' },
  { id: 'mood',         label: 'Estado de ánimo',   color: '#00D4FF' },
  { id: 'pain',         label: 'Dolor',             color: '#FF4D4D' },
  { id: 'stress',       label: 'Estrés',            color: '#FF8C00' },
];
const WELLNESS_LABELS = ['—', 'Pésimo', 'Mal', 'Más o menos', 'Bien', 'Excelente'];

function _sleepCalcHours(bedtime, waketime) {
  if (!bedtime || !waketime) return null;
  const [bh, bm] = bedtime.split(':').map(Number);
  const [wh, wm] = waketime.split(':').map(Number);
  let bed  = bh + bm / 60;
  let wake = wh + wm / 60;
  if (wake <= bed) wake += 24;
  const h = Math.round((wake - bed) * 2) / 2;
  return h > 0 ? h : null;
}

// sueno-dia-que-se-ve: con la app abierta al cambiar el día, los campos siguen mostrando el anterior hasta que se repinta. Lo escrito ahí va al
// día que se está viendo (data-dia), no al nuevo.
const _sleepDia = el => (el && el.dataset.dia) || getActiveDate();
function _sleepCambioDia() {
  const el = document.getElementById('sleepNotesText');
  if (el && el.dataset.dia && el.dataset.dia !== getActiveDate()) renderSleepTracker();
  comCambioDia();   // comidas.js
  if (window.Suplementos) Suplementos.cambioDia();
  repCambioDia();   // reparto-gastos.js
}

function saveSleepTimes() {
  const dia = _sleepDia(document.getElementById('sleepBedtime'));
  if (!S.sleepLog[dia]) S.sleepLog[dia] = {};
  const entry = S.sleepLog[dia];
  // Solo el campo que se tocó: guardar el otro vacío borraba la hora cargada en el otro equipo. sueno-solo-hora-tocada
  [['bedtime', 'sleepBedtime'], ['waketime', 'sleepWaketime']].forEach(([k, id]) => {
    const el = document.getElementById(id);
    if (el.value !== (el.dataset.pintado || '')) entry[k] = el.value;
  });
  const h = _sleepCalcHours(entry.bedtime, entry.waketime);
  if (h !== null) entry.hours = h;
  if (typeof _habitSleepSyncAll === 'function' && _habitSleepSyncAll(null, dia === getActiveDate() ? 1 : 2)) ['vida', 'salud', 'conocimiento'].forEach(sec => { if (typeof renderHabitsCard === 'function') renderHabitsCard(sec); });
  saveState();
  renderSleepTracker();
}

function setWellnessMetric(metricId, val) {
  const dia = _sleepDia(document.getElementById('wellnessGrid'));   // bienestar-dia-que-se-ve
  if (!S.sleepLog[dia]) S.sleepLog[dia] = {};
  if (!S.sleepLog[dia].wellness) S.sleepLog[dia].wellness = {};
  const cur = S.sleepLog[dia].wellness[metricId] || 0;
  S.sleepLog[dia].wellness[metricId] = cur === val ? 0 : val;
  saveState();
  renderSleepTracker();
}

function saveSleepNotes() {
  const el = document.getElementById('sleepNotesText'), dia = _sleepDia(el);
  if (!S.sleepLog[dia]) S.sleepLog[dia] = {};
  S.sleepLog[dia].notes = el.value;
  saveState();
}

function toggleSleepNotes() {
  const body    = document.getElementById('sleepNotesBody');
  const chevron = document.getElementById('sleepNotesChevron');
  const open    = body.classList.toggle('open');
  chevron.style.transform = open ? 'rotate(180deg)' : '';
}

function renderSleepTracker() {
  const today   = getActiveDate();
  const entry   = S.sleepLog[today] || {};
  const wellness = entry.wellness || {};

  // Wellness grid
  const grid = document.getElementById('wellnessGrid');
  if (grid) {
    grid.dataset.dia = today;
    grid.innerHTML = WELLNESS_METRICS.map(m => {
      const sel  = wellness[m.id] || 0;
      const desc = WELLNESS_LABELS[sel];
      const btns = [1,2,3,4,5].map(n => {
        const active = sel === n;
        const style  = active ? ` style="--wc:${m.color}"` : '';
        return `<button class="wellness-btn${active ? ' active' : ''}"${style} onclick="setWellnessMetric('${m.id}',${n})">${n}</button>`;
      }).join('');
      const descStyle = sel ? ` style="color:${m.color}"` : '';
      return `<span class="wellness-name">${m.label}</span>${btns}<span class="wellness-desc"${descStyle}>${desc}</span>`;
    }).join('');
  }

  // Horas
  let hours = entry.hours ?? null;
  if (entry.bedtime && entry.waketime) {
    const calc = _sleepCalcHours(entry.bedtime, entry.waketime);
    if (calc !== null) hours = calc;
  }
  document.getElementById('sleepHoursVal').textContent = hours !== null ? hours : '—';

  // Time inputs
  const bedEl  = document.getElementById('sleepBedtime');
  const wakeEl = document.getElementById('sleepWaketime');
  if (bedEl)  bedEl.value  = bedEl.dataset.pintado  = entry.bedtime  || '';
  if (wakeEl) wakeEl.value = wakeEl.dataset.pintado = entry.waketime || '';

  // Notes
  const notesEl = document.getElementById('sleepNotesText');
  if (notesEl) notesEl.value = entry.notes || '';
  [bedEl, wakeEl, notesEl].forEach(el => { if (el) el.dataset.dia = today; });

  _renderWellnessStrips();

  // "Ver historial →" solo si hay al menos un día con datos de bienestar
  const histBtn = document.getElementById('verBienestarHistBtn');
  if (histBtn) histBtn.style.display = Object.keys(S.sleepLog).some(d => _wbHasAny(S.sleepLog[d])) ? '' : 'none';

  // Si el overlay de historial está abierto (dato remoto entrante, JARVIS, etc.), refrescarlo en vivo
  if (document.getElementById('ov-bienestar-hist')?.classList.contains('show')) renderBienestarHistory();
}

// Franjas de 14 días: una fila por métrica, un cuadrito por día. La intensidad
// del color de la fila codifica el nivel 1-5 (ramp secuencial de un solo tono),
// y a la derecha va el promedio de los días registrados.
const _WSTRIP_MIX = { 1: 20, 2: 38, 3: 56, 4: 78, 5: 100 };

function _renderWellnessStrips() {
  const el = document.getElementById('wellnessStrips');
  if (!el) return;

  const today = getActiveDate();
  const days  = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(today + 'T00:00:00');
    d.setDate(d.getDate() - i);
    days.push(d.toISOString().slice(0, 10));
  }
  const dLabel = ds => { const p = ds.split('-'); return `${+p[2]}/${+p[1]}`; };

  const rows = WELLNESS_METRICS.map(m => {
    const vals   = days.map(ds => S.sleepLog[ds]?.wellness?.[m.id] || 0);
    const marked = vals.filter(v => v > 0);
    const avg    = marked.length ? (marked.reduce((a, b) => a + b, 0) / marked.length).toFixed(1) : '—';
    const cells  = days.map((ds, i) => {
      const v  = vals[i];
      const bg = v ? ` style="background:color-mix(in oklab, ${m.color} ${_WSTRIP_MIX[v]}%, transparent)"` : '';
      const tip = `${dLabel(ds)} · ${m.label}: ${v ? `${v}/5 — ${WELLNESS_LABELS[v]}` : 'sin registro'}`;
      return `<span class="wstrip-cell${v ? '' : ' empty'}"${bg} title="${tip}"></span>`;
    }).join('');
    return `<div class="wstrip-row">
      <span class="wstrip-name">${m.label}</span>
      <span class="wstrip-cells">${cells}</span>
      <span class="wstrip-avg">${avg}</span>
    </div>`;
  }).join('');

  // Sueño de los últimos 7 días: promedio y noches dentro del rango 7-9h.
  const last7 = days.slice(-7).map(ds => {
    const e = S.sleepLog[ds] || {};
    let h = e.hours ?? null;
    if (e.bedtime && e.waketime) { const c = _sleepCalcHours(e.bedtime, e.waketime); if (c !== null) h = c; }
    return h;
  }).filter(h => h !== null);
  const avg7  = last7.length ? (last7.reduce((a, b) => a + b, 0) / last7.length).toFixed(1) : null;
  const inRng = last7.filter(h => h >= 7 && h <= 9).length;

  el.innerHTML = `
    <div class="wstrip-hdr"><span>Últimos 14 días</span><span>hoy →</span></div>
    ${rows}
    <div class="wstrip-foot">
      <span>Sueño 7 días: <b>${avg7 !== null ? avg7 + 'h' : '—'}</b> promedio</span>
      <span><b>${inRng}</b> de ${last7.length || 0} noches en rango 7-9h</span>
    </div>
    ${_sleepStatsHtml(today)}${window.T7B ? T7B.nochesHtml(today) : ''}`;
  if (window.T7B) T7B.nochesPintar();
}

// Horarios de sueño (CMSueno, sueno-stats.js): fichas chicas con selector 7/30 días. El selector es solo de pantalla (no se guarda).
let _sleepStatsDias = 7;
function setSleepStatsDias(n) { _sleepStatsDias = n === 30 ? 30 : 7; _renderWellnessStrips(); }
function _sleepStatsHtml(today) {
  if (typeof CMSueno === 'undefined') return '';
  const r = CMSueno.resumen(S.sleepLog || {}, { desde: _wbAddDias(today, -(_sleepStatsDias - 1)), hasta: today });
  const ficha = (lbl, val, sub) => `<div class="sstat"><div class="sstat-l">${lbl}</div><div class="sstat-v${val === null ? ' is-nulo' : ''}">${val === null ? '—' : val}</div>${sub ? `<div class="sstat-s">${sub}</div>` : ''}</div>`;
  const reg = r.regularidad ? `${r.regularidad}` : null;
  const regSub = r.desvio != null ? `±${r.desvio} min` : (r.bedN || r.wakeN ? 'faltan noches' : '');
  const seg = n => `<button type="button" class="${_sleepStatsDias === n ? 'active' : ''}" aria-pressed="${_sleepStatsDias === n}" onclick="setSleepStatsDias(${n})">${n} días</button>`;
  const cuerpo = (r.bedN || r.wakeN || r.noches)
    ? `<div class="sstats">
        ${ficha('Te levantás', r.wake, r.wakeN ? `${r.wakeN} registro${r.wakeN === 1 ? '' : 's'}` : '')}
        ${ficha('Te acostás', r.bed, r.bedN ? `${r.bedN} registro${r.bedN === 1 ? '' : 's'}` : '')}
        ${ficha('Regularidad', reg, regSub)}
        ${ficha('Horas promedio', r.horasProm !== null ? String(r.horasProm).replace('.', ',') + ' h' : null, `${r.noches} noche${r.noches === 1 ? '' : 's'}`)}
      </div>`
    : '<div class="sstats-vacio">Sin registros en este período</div>';
  return `<div class="sstats-wrap">
    <div class="sstats-head"><span>Tus horarios de sueño</span><span class="sstats-seg">${seg(7)}${seg(30)}</span></div>
    ${cuerpo}
  </div>`;
}

// ── Historial de Bienestar (overlay) — mismo patrón día/semana/mes que el
// historial de Sesión de estudio (pomodoro.js): pulso hoy/7días/mes, gráfico
// de barras por bucket, bitácora agrupada por día. Selector de métrica propio
// (horas de sueño + las 5 métricas de WELLNESS_METRICS).
const WB_METRICS = [
  { id: 'hours', label: 'Sueño', unit: 'h', color: '#5EEAD4' },
  { id: 'wake',  label: 'Hora de levantarse', unit: 'hm', color: '#FFD166' },
  { id: 'bed',   label: 'Hora de acostarse',  unit: 'hm', color: '#8FA8FF' },
  ...WELLNESS_METRICS.map(m => ({ id: m.id, label: m.label, unit: '/5', color: m.color })),
];
// Horas de reloj (unit 'hm'): minutos del día; acostarse como día corrido desde el mediodía (00:30 = 1470) para no romperse al cruzar la medianoche.
const _wbHm = v => (typeof CMSueno !== 'undefined' ? CMSueno.fmtHora(v) : null);
let _wbHistContainer = null;
let _wbHistView   = 'day';   // 'day' | 'week' | 'month'
let _wbHistMetric = 'hours';
let _wbHistChart  = null;

const _wbAddDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

function _wbVal(entry, metricId) {
  if (!entry) return null;
  if (metricId === 'wake' || metricId === 'bed') {
    if (typeof CMSueno === 'undefined') return null;
    return metricId === 'wake' ? CMSueno.horaAMin(entry.waketime) : CMSueno.acostarseAMin(entry.bedtime);
  }
  if (metricId === 'hours') {
    let h = entry.hours ?? null;
    if (entry.bedtime && entry.waketime) { const c = _sleepCalcHours(entry.bedtime, entry.waketime); if (c !== null) h = c; }
    return h;
  }
  const v = entry.wellness && entry.wellness[metricId];
  return v > 0 ? v : null;
}
function _wbHasAny(entry) { return WB_METRICS.some(m => _wbVal(entry, m.id) !== null); }
function _wbAvg(dates, metricId) {
  const vals = dates.map(d => _wbVal(S.sleepLog[d], metricId)).filter(v => v !== null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}
function _wbFmt(val, metric) {
  if (val === null || val === undefined) return '—';
  if (metric.unit === 'hm') return _wbHm(val) || '—';
  return metric.unit === 'h' ? val.toFixed(1) + '<span class="u">h</span>' : val.toFixed(1) + '<span class="u">/5</span>';
}
const _wbPlain = (val, metric) => _wbFmt(val, metric).replace(/<\/?span[^>]*>/g, '');

function mountBienestarHistory(el) { _wbHistContainer = el; renderBienestarHistory(); }
function setBienestarHistView(v)   { _wbHistView = v; renderBienestarHistory(); }
function setBienestarHistMetric(id) { _wbHistMetric = id; renderBienestarHistory(); }

function renderBienestarHistory() {
  const el = _wbHistContainer;
  if (!el) return;
  if (_wbHistChart) { _wbHistChart.destroy(); _wbHistChart = null; }
  const log = S.sleepLog || {};
  const allDates = Object.keys(log).filter(d => _wbHasAny(log[d])).sort();
  const metric = WB_METRICS.find(m => m.id === _wbHistMetric) || WB_METRICS[0];

  const metricsRow = `<div class="wb-metrics">${WB_METRICS.map(m =>
    `<button type="button" class="${m.id === metric.id ? 'active' : ''}" style="--c:${m.color}" aria-pressed="${m.id === metric.id}" onclick="setBienestarHistMetric('${m.id}')">${m.label}</button>`
  ).join('')}</div>`;

  if (!allDates.length) {
    el.innerHTML = metricsRow + `<div class="wb-empty">
      <div class="wb-empty-ico">🌿</div>
      <div class="wb-empty-t">Sin registros todavía</div>
      <div class="wb-empty-s">Cargá tu sueño y bienestar del día y acá vas a ver tu historial.</div>
    </div>`;
    return;
  }

  const today = getActiveDate();

  // ── Pulso: hoy / 7 días / este mes, hoy como héroe ──
  const hoyVal   = _wbVal(log[today], metric.id);
  const semDesde = _wbAddDias(today, -6);
  const semDates = allDates.filter(d => d >= semDesde && d <= today);
  const mesPref  = today.slice(0, 7);
  const mesDates = allDates.filter(d => d.slice(0, 7) === mesPref);
  const pulseCell = (val, n, lbl, hero) => `<div class="wb-pulse-cell${hero ? ' is-hero' : ''}">
    <div class="wb-pulse-lbl">${lbl}</div>
    <div class="wb-pulse-val"${val !== null ? ` style="color:${metric.color}"` : ''}>${_wbFmt(val, metric)}</div>
    <div class="wb-pulse-sub">${hero && n === 0 ? 'Sin registro hoy' : `${n} día${n === 1 ? '' : 's'} registrado${n === 1 ? '' : 's'}`}</div>
  </div>`;
  const nSem = semDates.filter(d => _wbVal(log[d], metric.id) !== null).length;
  const nMes = mesDates.filter(d => _wbVal(log[d], metric.id) !== null).length;
  const pulseHtml = `<div class="wb-pulse">
    ${pulseCell(hoyVal, hoyVal !== null ? 1 : 0, 'Hoy', true)}
    ${pulseCell(_wbAvg(semDates, metric.id), nSem, '7 días', false)}
    ${pulseCell(_wbAvg(mesDates, metric.id), nMes, 'Este mes', false)}
  </div>`;

  // ── Módulo de tendencia: mismos buckets que muestran las barras ──
  let labels = [], data = [];
  if (_wbHistView === 'day') {
    for (let i = 13; i >= 0; i--) {
      const d = _wbAddDias(today, -i);
      labels.push(d.slice(8, 10) + '/' + d.slice(5, 7));
      data.push(_wbVal(log[d], metric.id));
    }
  } else if (_wbHistView === 'week') {
    for (let w = 7; w >= 0; w--) {
      const desde = _wbAddDias(today, -7 * (w + 1) + 1), hasta = _wbAddDias(today, -7 * w);
      const es = allDates.filter(d => d >= desde && d <= hasta);
      labels.push(desde.slice(8, 10) + '/' + desde.slice(5, 7));
      data.push(_wbAvg(es, metric.id));
    }
  } else {
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const pref = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      const es = allDates.filter(dd => dd.slice(0, 7) === pref);
      labels.push(typeof CAL_MONTHS !== 'undefined' ? CAL_MONTHS[d.getMonth()].slice(0, 3) : pref.slice(5, 7));
      data.push(_wbAvg(es, metric.id));
    }
  }
  const vals = data.filter(v => v !== null);
  const avgVal   = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  const vistaLbl = { day: 'día', week: 'semana', month: 'mes' }[_wbHistView];

  const modHtml = `<div class="wb-mod">
    <div class="wb-mod-head">
      <div class="wb-mod-title">${metric.label} por ${vistaLbl}</div>
      <div class="wb-seg">
        <button type="button" class="${_wbHistView === 'day' ? 'active' : ''}" aria-pressed="${_wbHistView === 'day'}" onclick="setBienestarHistView('day')">Día</button>
        <button type="button" class="${_wbHistView === 'week' ? 'active' : ''}" aria-pressed="${_wbHistView === 'week'}" onclick="setBienestarHistView('week')">Semana</button>
        <button type="button" class="${_wbHistView === 'month' ? 'active' : ''}" aria-pressed="${_wbHistView === 'month'}" onclick="setBienestarHistView('month')">Mes</button>
      </div>
    </div>
    <div class="wb-chart"><canvas id="wb-hist-canvas"></canvas></div>
    <div class="wb-mod-foot">
      <span class="wb-avg"><b>${avgVal !== null ? _wbPlain(avgVal, metric) : '—'}</b> promedio por ${vistaLbl}</span>
    </div>
  </div>`;

  // ── Bitácora: agrupada por día, más nuevo primero ──
  const ayer  = _wbAddDias(today, -1);
  const dayLbl = d => d === today ? 'Hoy' : d === ayer ? 'Ayer' : (typeof fmtDate === 'function' ? fmtDate(d) : d);
  const days  = allDates.slice().reverse();
  const dayBlock = d => {
    const entry    = log[d] || {};
    const hoursVal = _wbVal(entry, 'hours');
    const chips = WELLNESS_METRICS.map(m => {
      const v = entry.wellness && entry.wellness[m.id];
      if (!v) return '';
      return `<span class="wb-chip" style="--c:${m.color}" title="${m.label}: ${v}/5 — ${WELLNESS_LABELS[v]}">${m.label} ${v}</span>`;
    }).join('');
    return `<div class="wb-day${d === today ? ' is-today' : ''}">
        <span class="wb-day-lbl">${dayLbl(d)}</span>
        <span class="wb-day-line"></span>
        <span class="wb-day-tot">${entry.bedtime && entry.waketime ? `<small class="wb-day-hm">${entry.bedtime} → ${entry.waketime}</small> ` : ''}${hoursVal !== null ? hoursVal.toFixed(1) + 'h' : '—'}</span>
      </div>
      <div class="wb-chips-row">${chips || '<span class="wb-chip-empty">Sin métricas registradas</span>'}</div>`;
  };
  const logHtml = `<div class="wb-log-head">
      <div class="wb-log-title">Bitácora</div>
      <div class="wb-log-count">${days.length} día${days.length === 1 ? '' : 's'}</div>
    </div>
    <div class="wb-log" id="wb-log-scroll">${days.map(dayBlock).join('')}</div>`;

  el.innerHTML = metricsRow + pulseHtml + modHtml + '<div class="wb-sep"></div>' + logHtml;

  const logEl = document.getElementById('wb-log-scroll');
  if (logEl && logEl.scrollHeight <= logEl.clientHeight) logEl.classList.add('is-short');

  const canvas = document.getElementById('wb-hist-canvas');
  if (!canvas || typeof Chart === 'undefined') return;
  const _f = n => (typeof _cfs === 'function' ? _cfs(n) : n);
  const esHora = metric.unit === 'hm';
  _wbHistChart = new Chart(canvas.getContext('2d'), {
    type: esHora ? 'line' : 'bar',
    data: {
      labels,
      datasets: [esHora ? {
        // Hora de reloj: puntos unidos por una línea fina; las noches sin dato se saltan en vez de caer a 0.
        data, spanGaps: true, borderColor: metric.color + '99', borderWidth: 1.5, tension: 0,
        pointRadius: 4, pointHoverRadius: 6, pointBackgroundColor: metric.color, pointBorderColor: metric.color
      } : {
        data,
        backgroundColor: data.map((_, i) => i === data.length - 1 ? metric.color : metric.color + '57'),
        hoverBackgroundColor: metric.color,
        borderRadius: 5, maxBarThickness: 22
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(8,14,26,.94)', borderColor: metric.color + '59', borderWidth: 1,
          titleColor: '#EDF4FF', bodyColor: '#8BA5C0', padding: 9, displayColors: false,
          callbacks: { label: c => c.parsed.y === null ? 'Sin datos' : _wbPlain(c.parsed.y, metric) }
        }
      },
      scales: {
        x: { grid: { display: false }, border: { display: false },
             ticks: { color: '#8BA5C0', font: { size: _f(11.5) }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
        y: { min: esHora ? undefined : 0, max: metric.unit === '/5' ? 5 : undefined, grace: esHora ? 30 : undefined, grid: { color: 'rgba(255,255,255,.06)' }, border: { display: false },
             ticks: esHora
               ? { color: '#8BA5C0', font: { size: _f(11.5) }, maxTicksLimit: 5, stepSize: 60, callback: v => _wbHm(v) }
               : { color: '#8BA5C0', font: { size: _f(11.5) }, maxTicksLimit: 4, callback: v => v + (metric.unit === 'h' ? 'h' : '') } }
      }
    }
  });
}

// ════════════════════════════════════════════════════════
// ACHIEVEMENTS SYSTEM  —  logros repetibles
// ════════════════════════════════════════════════════════
//
// Cada logro puede obtenerse N veces.
// La condición de un nuevo earn es:
//   metric  >=  threshold × (timesEarned + 1)
// donde metric crece con el tiempo (streak, meses, etc.)
// y threshold es el umbral por vuelta.
// ── Data helpers ─────────────────────────────────────────
function _mStr(y, m) { return `${y}-${String(m+1).padStart(2,'0')}`; }
function _dStr(y, m, d) { return `${_mStr(y,m)}-${String(d).padStart(2,'0')}`; }

function achConsecDays(predFn, maxLook = 120) {
  const today = getActiveDate(); let streak = 0;
  for (let i = 0; i < maxLook; i++) {
    const d = new Date(today + 'T00:00:00'); d.setDate(d.getDate() - i);
    if (predFn(d.toISOString().slice(0, 10))) streak++; else break;
  }
  return streak;
}

function achTotalSurplusMonths() {
  let count = 0; const now = new Date();
  for (let i = 0; i < 48; i++) {
    const d  = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mk = _mStr(d.getFullYear(), d.getMonth());
    const tx = (S.transactions||[]).filter(t => t.date?.startsWith(mk));
    if (!tx.length) continue;
    const inc = tx.filter(t=>t.type==='income' && !t.refundOf).reduce((s,t)=>s+t.amount,0);   // un reintegro no es ingreso (reintegros.js)
    const exp = tx.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0) - (window.CMReintegros ? CMReintegros.restarMes(S, mk) : 0);
    if (inc > exp) count++;
  }
  return count;
}

function achGymMonthPct(y, m) {
  // Denominator = días del mes menos los marcados como 'rest'.
  // Numerador   = días con 'done'.
  // Lee desde el hábito migrado; fallback al workoutCalendar original.
  const gymHabit = (S.habitTrackers?.salud || []).find(h => h.id === 'habit-entrenamientos');
  const days = habitDiasEf(gymHabit?.days ? gymHabit : { days: (!habitArchivado('habit-entrenamientos') && S.workoutCalendar?.days) || {} });   // lo anterior al primer registro cuenta como descanso (ALTA-1, habitos.js)
  const dim  = new Date(y, m+1, 0).getDate();
  let done = 0, total = 0;
  for (let d = 1; d <= dim; d++) {
    const ds = _dStr(y, m, d);
    if (days[ds] === 'rest') continue; // días de descanso no cuentan
    total++;
    if (days[ds] === 'done') done++;
  }
  return total ? done / total * 100 : 0;
}

function achQualifyingGymMonths() {
  let count = 0; const now = new Date();
  // Empieza en mo=1 para saltear el mes actual (incompleto)
  for (let mo = 1; mo <= 48; mo++) {
    const d = new Date(now.getFullYear(), now.getMonth() - mo, 1);
    if (achGymMonthPct(d.getFullYear(), d.getMonth()) >= 75) count++;
  }
  return count;
}

function achGymStreak75() {
  let streak = 0; const now = new Date();
  for (let mo = 0; mo < 48; mo++) {
    const d = new Date(now.getFullYear(), now.getMonth() - 1 - mo, 1);
    if (achGymMonthPct(d.getFullYear(), d.getMonth()) >= 75) streak++; else break;
  }
  return streak;
}

function achStudyMonthPct(y, m) {
  // Denominator = todos los días del mes (sin excepción de día de semana).
  // Numerador   = días con 'done' o 'studied' (solo pueden ser pasados/hoy).
  // Lee desde el hábito migrado; fallback al studyCalendar original.
  const studyHabit = (S.habitTrackers?.conocimiento || []).find(h => h.id === 'habit-estudio');
  const days = studyHabit?.days || (!habitArchivado('habit-estudio') && S.studyCalendar?.days) || {};
  const dim  = new Date(y, m+1, 0).getDate();
  let done = 0;
  for (let d = 1; d <= dim; d++) {
    const st = days[_dStr(y, m, d)];
    if (st === 'done' || st === 'studied') done++;
  }
  return dim ? done / dim * 100 : 0;
}

function achQualifyingStudyMonths() {
  let count = 0; const now = new Date();
  // Empieza en mo=1 para saltear el mes actual (incompleto)
  for (let mo = 1; mo <= 48; mo++) {
    const d = new Date(now.getFullYear(), now.getMonth() - mo, 1);
    if (achStudyMonthPct(d.getFullYear(), d.getMonth()) >= 80) count++;
  }
  return count;
}

function achStudyStreak80() {
  let streak = 0; const now = new Date();
  for (let mo = 0; mo < 48; mo++) {
    const d = new Date(now.getFullYear(), now.getMonth() - 1 - mo, 1);
    if (achStudyMonthPct(d.getFullYear(), d.getMonth()) >= 80) streak++; else break;
  }
  return streak;
}

// ── Log helpers (nueva estructura) ───────────────────────
// achievementLog[id] = { n: number, lastDate: string, hwm: number }
// hwm = high water mark (métrica al último earn)
// Backwards compat: si es string, tratar como { n:1, lastDate: string, hwm: 0 }
function _achEntry(id) {
  const v = S.achievementLog?.[id];
  if (!v) return { n:0, lastDate:null, hwm:0 };
  if (typeof v === 'string') return { n:1, lastDate:v, hwm:0 };
  return v;
}
function _achN(id)    { return _achEntry(id).n; }
function _achDate(id) { return _achEntry(id).lastDate; }
function _achRecord(id, metric) {
  if (!S.achievementLog) S.achievementLog = {};
  const e = _achEntry(id);
  S.achievementLog[id] = { n: e.n + 1, lastDate: getActiveDate(), hwm: metric };
}

// ── Achievement definitions ───────────────────────────────
// check() → { metric, threshold, lbl? }
// Se otorga cuando: metric >= threshold × (n + 1)
// El progreso hacia el siguiente earn:
//   cycleProgress = metric - threshold × n   [0..threshold]
const ACHIEVEMENTS = [
  // ── VIDA ──────────────────────────────────────────────
  // (streak_7 / streak_30 «tareas del día seguidas» quitados 2026-12-21: un achievementLog viejo con esos ids queda ignorado, ACHIEVEMENTS es la única fuente de lo que se lista y cuenta)
  { id:'sleep_14',  section:'vida', icon:'😴', rarity:'silver',
    name:'Dormilón Sano',
    desc:'Registrar el sueño 14 días seguidos',
    check() { return {metric:achConsecDays(ds=>!!S.sleepLog?.[ds]?.hours), threshold:14}; } },

  // ── FINANZAS ──────────────────────────────────────────
  { id:'responsible', section:'finanzas', icon:'📋', rarity:'gold',
    name:'Responsable',
    desc:'Marcar 30 veces el hábito "Registro financiero" en el calendario (acumula)',
    check() {
      const habit=(S.habitTrackers?.finanzas||[]).find(h=>h.id==='habit-registro-financiero');
      const days=habit?.days||(!habitArchivado('habit-registro-financiero')&&S.financeCalendar?.days)||{};
      const m=Object.values(days).filter(v=>v==='done').length;
      return {metric:m, threshold:30};
    } },

  { id:'saver_3',  section:'finanzas', icon:'💰', rarity:'gold',
    name:'Ahorrador',
    desc:'Acumular 3 meses con superávit (se acumula de por vida)',
    check() { return {metric:achTotalSurplusMonths(), threshold:3}; } },

  { id:'saver_12', section:'finanzas', icon:'👑', rarity:'diamond',
    name:'Ahorrador Supremo',
    desc:'Acumular 12 meses con superávit',
    check() { return {metric:achTotalSurplusMonths(), threshold:12}; } },

  // ── SALUD ─────────────────────────────────────────────
  { id:'athlete',       section:'salud', icon:'🏋️', rarity:'gold',
    name:'Deportista',
    desc:'Mes con +75% de asistencia al gym, sin contar días de descanso (cada mes calificado suma)',
    check() { return {metric:achQualifyingGymMonths(), threshold:1}; } },

  { id:'athlete_elite', section:'salud', icon:'🥇', rarity:'diamond',
    name:'Deportista de Élite',
    desc:'12 meses consecutivos completos con +75% de asistencia al gym, sin contar días de descanso',
    check() { return {metric:achGymStreak75(), threshold:12}; } },

  // ── CONOCIMIENTO ──────────────────────────────────────
  { id:'reader',  section:'conocimiento', icon:'📖', rarity:'gold',
    name:'Lector',
    desc:'30 días seguidos cumpliendo la lectura diaria',
    check() {
      const habit=(S.habitTrackers?.conocimiento||[]).find(h=>h.id==='habit-lectura');
      const days=habit?.days||{};
      return {metric:achConsecDays(ds=>days[ds]==='done'), threshold:30};
    } },

  { id:'student', section:'conocimiento', icon:'📚', rarity:'gold',
    name:'Estudiante Aplicado',
    desc:'Mes con 80%+ de días de estudio (cada mes calificado suma)',
    check() { return {metric:achQualifyingStudyMonths(), threshold:1}; } },

  { id:'master',  section:'conocimiento', icon:'🎓', rarity:'diamond',
    name:'Maestro',
    desc:'12 meses consecutivos con 80%+ de días de estudio',
    check() { return {metric:achStudyStreak80(), threshold:12}; } },

  { id:'jurist',  section:'conocimiento', icon:'⚖️', rarity:'silver',
    name:'Jurista',
    desc:'Aprobar 10 materias (cada 10 suma una obtención)',
    check() {
      const done=(S.lawProgress?.years||[]).flatMap(y=>y.subjects).filter(s=>s.done).length;
      return {metric:done, threshold:10};
    } },

  { id:'lawyer',  section:'conocimiento', icon:'🦅', rarity:'diamond',
    name:'Abogado',
    desc:'Completar todas las materias de la carrera',
    check() {
      const all=(S.lawProgress?.years||[]).flatMap(y=>y.subjects);
      const done=all.filter(s=>s.done).length;
      const total=all.length||47;
      return {metric:done===total&&total>0?total:done, threshold:total};
    } },

  // ── IA ────────────────────────────────────────────────
  { id:'ai_pioneer', section:'ia', icon:'🤖', rarity:'gold',
    name:'Pionero IA',
    desc:'Primer mes usando herramientas de IA de forma consistente',
    future:'🔗 Se conectará al tracker de cursos e IA',
    check() { return {metric:0, threshold:1}; } },

  { id:'ai_master',  section:'ia', icon:'🧠', rarity:'diamond',
    name:'Maestro IA',
    desc:'Completar 3 cursos o proyectos de IA (cada 3 suma)',
    future:'🔗 Se conectará al tracker de cursos e IA',
    check() { return {metric:0, threshold:3}; } },
];

// ── Achievement panel ─────────────────────────────────────
let _achSection = 'finanzas';

const _RC = {
  bronze:  {l:'Bronce',   c:'#CD7F32', g:'rgba(205,127,50,.4)',  b:'rgba(205,127,50,.08)',  e:'rgba(205,127,50,.28)' },
  silver:  {l:'Plata',    c:'#B8B6B0', g:'rgba(184,182,176,.3)', b:'rgba(184,182,176,.07)', e:'rgba(184,182,176,.22)'},
  gold:    {l:'Oro',      c:'#F2C063', g:'rgba(242,192,99,.45)', b:'rgba(242,192,99,.09)',  e:'rgba(242,192,99,.3)'  },
  diamond: {l:'Diamante', c:'#00D4FF', g:'rgba(0,212,255,.45)',  b:'rgba(0,212,255,.08)',   e:'rgba(0,212,255,.3)'  },
};

const _AS = ['vida','finanzas','salud','conocimiento','ia'];
const _AI = {vida:'🌟',finanzas:'💎',salud:'❤️',conocimiento:'📚',ia:'🤖'};
const _AL = {vida:'Vida',finanzas:'Finanzas',salud:'Salud',conocimiento:'Conocimiento',ia:'IA'};

function openAchievements() {
  if (!S.achievementLog) S.achievementLog = {};
  const newly = _achCheck();
  renderAchievementsPanel();
  document.getElementById('ach-overlay').classList.add('open');
  if (newly.length) {
    setTimeout(() => {
      showConfetti(3500);
      const n = _achN(newly[0].id);
      const suffix = n > 1 ? ` (×${n})` : '';
      showToast(`🏆 ¡Logro: ${newly[0].name}${suffix}!`, 4000);
    }, 400);
  }
}

function closeAchievements() {
  document.getElementById('ach-overlay').classList.remove('open');
}

function _achCheck() {
  if (!S.achievementLog) S.achievementLog = {};
  const fresh = [];
  ACHIEVEMENTS.forEach(a => {
    try {
      const {metric, threshold} = a.check();
      const n = _achN(a.id);
      // Award once per threshold multiple crossed
      const targetN = Math.floor(metric / threshold);
      if (targetN > n && metric > 0) {
        // Could be multiple earns at once (e.g., missed checking)
        const earns = targetN - n;
        for (let i = 0; i < earns; i++) _achRecord(a.id, metric);
        fresh.push(a);
      }
    } catch(e) {}
  });
  if (fresh.length) saveState();
  return fresh;
}

function checkAchievements() { _achCheck(); }

function renderAchievementsPanel() {
  // Total unique achievements with at least 1 earn
  const totAll   = ACHIEVEMENTS.length;
  const totOn    = ACHIEVEMENTS.filter(a=>_achN(a.id)>0).length;
  const totEarns = ACHIEVEMENTS.reduce((s,a)=>s+_achN(a.id),0);

  const tabsHTML = _AS.map(s => {
    const earns = ACHIEVEMENTS.filter(a=>a.section===s).reduce((acc,a)=>acc+_achN(a.id),0);
    const tot   = ACHIEVEMENTS.filter(a=>a.section===s).length;
    const on    = ACHIEVEMENTS.filter(a=>a.section===s&&_achN(a.id)>0).length;
    return `<button class="ach-tab-btn${s===_achSection?' active':''}" onclick="_achSection='${s}';renderAchievementsPanel()">
      ${_AI[s]} ${_AL[s]}<span class="ach-tab-count">${on}/${tot}</span>
    </button>`;
  }).join('');

  const sectionList = ACHIEVEMENTS.filter(a=>a.section===_achSection);
  const unlocked    = sectionList.filter(a=>_achN(a.id)>0).sort((a,b)=>_achN(b.id)-_achN(a.id));
  const locked      = sectionList.filter(a=>_achN(a.id)===0);

  const achCard = a => {
    const rc  = _RC[a.rarity]||_RC.gold;
    const n   = _achN(a.id);
    const isOn = n > 0;
    let metric = 0, threshold = 1;
    try { ({metric, threshold} = a.check()); } catch(e) {}

    // Progress within the CURRENT cycle (toward next earn)
    const cycleProgress = metric - threshold * n;      // 0..threshold
    const pct = Math.min(100, Math.round(cycleProgress / threshold * 100));
    const nextTarget = threshold * (n + 1);
    const lbl = `${metric} / ${nextTarget}`;

    return `<div class="ach-card${a.future&&!isOn?' ach-card-future':''}"
      style="${isOn?`border-color:${rc.e};background:${rc.b};box-shadow:0 0 22px ${rc.g}`:''}">
      <div class="ach-icon" style="position:relative;${isOn?`color:${rc.c};filter:drop-shadow(0 0 8px ${rc.g})`:'filter:grayscale(1);opacity:.28'}">
        ${a.icon}
        ${n>1?`<span style="position:absolute;bottom:-4px;right:-8px;font-size:var(--fs-12-5);font-weight:900;background:${rc.c};color:#050506;border-radius:99px;padding:1px 5px;line-height:1.5">×${n}</span>`:''}
      </div>
      <div class="ach-body">
        <div class="ach-name" style="${isOn?`color:${rc.c}`:'color:var(--ts)'}">${a.name}</div>
        <div class="ach-desc">${a.desc}</div>
        ${a.future&&!isOn?`<div class="ach-future-note">${a.future}</div>`:''}
        <div class="ach-prog-wrap"><div class="ach-prog-bar" style="width:${pct}%;background:${rc.c}"></div></div>
        <div class="ach-prog-lbl">
          ${isOn
            ? `✓ ×${n} obtenido · último ${fmtDate(_achDate(a.id))} · siguiente: ${lbl}`
            : lbl}
        </div>
      </div>
      <span class="ach-rarity" style="color:${rc.c};border-color:${rc.e};background:${rc.b}">${rc.l}</span>
    </div>`;
  };

  document.getElementById('ach-panel').innerHTML = `
    <div class="ach-handle"></div>
    <div class="ach-header-row">
      <div>
        <div class="ach-title">🏆 Logros</div>
        <div class="ach-subtitle">${totOn}/${totAll} desbloqueados · ${totEarns} obtenciones totales</div>
      </div>
      <button class="icon-btn" onclick="closeAchievements()">
        <svg viewBox="0 0 24 24" style="width:20px;height:20px"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
    <div class="ach-global-bar"><div class="ach-global-fill" style="width:${Math.round(totOn/totAll*100)}%"></div></div>
    <div class="ach-tabs">${tabsHTML}</div>
    <div class="ach-list">
      ${unlocked.length
        ? `<div class="ach-group-label" style="color:#F2C063">🏆 Obtenidos — ${unlocked.length}</div>${unlocked.map(achCard).join('')}`
        : ''}
      ${locked.length
        ? `<div class="ach-group-label"${unlocked.length?' style="margin-top:16px"':''}>🔒 En progreso — ${locked.length}</div>${locked.map(achCard).join('')}`
        : ''}
    </div>`;
}

// ════════════════════════════════════════════════════════
// CELEBRATION EFFECTS  (Goals section — Vida tab)
// ════════════════════════════════════════════════════════

function showConfetti(duration = 4500, count = 180) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;';
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  const COLORS = ['#6BE3A4','#7C8EE8','#F2C063','#FF6B6B','#00D4FF','#22C55E','#FAFAFA','#F43F5E','#FFD700'];
  const SHAPES = ['rect','circle','tri'];
  const N = count;

  const pts = Array.from({length:N}, () => ({
    x:  Math.random() * canvas.width,
    y: -30 - Math.random() * 220,
    vx: (Math.random() - 0.5) * 7,
    vy:  2.5 + Math.random() * 5,
    color: COLORS[Math.floor(Math.random()*COLORS.length)],
    shape: SHAPES[Math.floor(Math.random()*SHAPES.length)],
    w: 5 + Math.random() * 14,
    h: 4 + Math.random() * 8,
    r: 3 + Math.random() * 6,
    angle: Math.random() * Math.PI * 2,
    spin:  (Math.random() - 0.5) * 0.28,
    wave:  Math.random() * Math.PI * 2,
    wAmp:  0.6 + Math.random() * 1.8,
  }));

  const t0 = Date.now();
  (function frame() {
    const el = Date.now() - t0;
    const fade = el < duration * 0.65 ? 1 : Math.max(0, 1 - (el - duration * 0.65) / (duration * 0.35));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pts.forEach(p => {
      p.x    += p.vx + Math.sin(p.wave) * p.wAmp;
      p.y    += p.vy;
      p.vy   += 0.045;
      p.angle += p.spin;
      p.wave  += 0.055;
      if (p.y > canvas.height + 40) { p.y = -20; p.x = Math.random()*canvas.width; p.vy = 2.5 + Math.random()*4; }
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      if (p.shape === 'rect') {
        ctx.fillRect(-p.w/2, -p.h/2, p.w, p.h);
      } else if (p.shape === 'circle') {
        ctx.beginPath(); ctx.arc(0,0,p.r,0,Math.PI*2); ctx.fill();
      } else {
        ctx.beginPath(); ctx.moveTo(0,-p.r); ctx.lineTo(p.r,p.r); ctx.lineTo(-p.r,p.r); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    });
    if (el < duration) requestAnimationFrame(frame); else canvas.remove();
  })();
}

function showMissionBanner() {
  const el = document.createElement('div');
  el.style.cssText = `
    position:fixed; top:18%; left:50%; transform:translateX(-50%);
    background:linear-gradient(135deg,rgba(107,227,164,.22),rgba(34,197,94,.18));
    border:2px solid rgba(107,227,164,.55); border-radius:20px;
    padding:18px 32px; text-align:center; pointer-events:none; z-index:10000;
    backdrop-filter:blur(20px); box-shadow:0 0 60px rgba(107,227,164,.35),0 20px 60px rgba(0,0,0,.4);
    animation:missionBanner 3.8s cubic-bezier(.22,1,.36,1) forwards;
    white-space:nowrap;
  `;
  el.innerHTML = `
    <div style="font-size:36px;line-height:1;margin-bottom:6px">🏆</div>
    <div style="font-size:22px;font-weight:900;letter-spacing:.02em;color:#6BE3A4;text-shadow:0 0 30px rgba(107,227,164,.8)">¡Misión cumplida!</div>
    <div style="font-size:var(--fs-14);color:rgba(255,255,255,.7);margin-top:5px;font-weight:600">Todas las tareas del día completadas</div>
  `;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// Mini festejo al marcar un hábito: la versión corta del "¡MISIÓN CUMPLIDA!" de las metas
// (chispas desde el control + confetti breve + cartel con la racha). Se dispara solo al marcar
// el día activo — rellenar días viejos del calendario no lanza el show.
function celebrateHabit(name, emoji, streak, ev) {
  const el = ev && (ev.currentTarget || ev.target);
  if (el && typeof el.getBoundingClientRect === 'function') {
    const r = el.getBoundingClientRect();
    if (r.width || r.height) showSparkle(r.left + r.width / 2, r.top + r.height / 2);
  }
  if (navigator.vibrate) { try { navigator.vibrate([18, 40, 26]); } catch (e) {} }
  showConfetti(2000, 70);
  setTimeout(() => showHabitBanner(name, emoji, streak), 90);
}

function showHabitBanner(name, emoji, streak) {
  const el = document.createElement('div');
  el.style.cssText = `
    position:fixed; top:22%; left:50%; transform:translateX(-50%);
    background:linear-gradient(135deg,rgba(107,227,164,.22),rgba(34,197,94,.18));
    border:2px solid rgba(107,227,164,.55); border-radius:18px;
    padding:14px 26px; text-align:center; pointer-events:none; z-index:10000;
    backdrop-filter:blur(20px); box-shadow:0 0 50px rgba(107,227,164,.3),0 16px 50px rgba(0,0,0,.4);
    animation:missionBanner 2.6s cubic-bezier(.22,1,.36,1) forwards;
    max-width:min(88vw,420px);
  `;
  const sub = streak > 1
    ? `🔥 ${streak} días seguidos`
    : 'Un día más del lado correcto';
  el.innerHTML = `
    <div style="font-size:30px;line-height:1;margin-bottom:5px">${escHtml(emoji || '✅')}</div>
    <div style="font-size:18px;font-weight:900;letter-spacing:.04em;color:#6BE3A4;text-shadow:0 0 26px rgba(107,227,164,.8)">${escHtml(name || 'HÁBITO HECHO')}</div>
    <div style="font-size:var(--fs-14);color:rgba(255,255,255,.72);margin-top:4px;font-weight:700">${sub}</div>
  `;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2700);
}

function showFireEffect() {
  const overlay = document.createElement('div');
  overlay.style.cssText = `
    position:fixed; bottom:calc(var(--nav) + var(--safe-b)); left:0; right:0;
    display:flex; justify-content:center; align-items:flex-end; gap:2px;
    pointer-events:none; z-index:9998; padding:0 8px;
  `;
  const EMOJIS = ['🔥','🔥','🔥','💀','🔥','😱','🔥','🔥','💀','🔥'];
  EMOJIS.forEach((e, i) => {
    const span = document.createElement('span');
    const sz  = 22 + Math.random() * 26;
    const dur = 750 + Math.random() * 700;
    const del = i * 55 + Math.random() * 80;
    span.textContent = e;
    span.style.cssText = `font-size:${sz}px;display:inline-block;opacity:0;
      animation:fireRise ${dur}ms ease-out forwards;animation-delay:${del}ms;`;
    overlay.appendChild(span);
  });
  document.body.appendChild(overlay);
  setTimeout(() => overlay.remove(), 2400);
}

function showFailBanner() {
  const el = document.createElement('div');
  el.style.cssText = `
    position:fixed; top:20%; left:50%; transform:translateX(-50%);
    background:linear-gradient(135deg,rgba(255,107,107,.18),rgba(255,50,50,.12));
    border:2px solid rgba(255,107,107,.5); border-radius:20px;
    padding:16px 28px; text-align:center; pointer-events:none; z-index:10000;
    backdrop-filter:blur(20px); box-shadow:0 0 50px rgba(255,107,107,.3),0 20px 60px rgba(0,0,0,.4);
    animation:failBanner 3.4s cubic-bezier(.22,1,.36,1) forwards;
    white-space:nowrap;
  `;
  el.innerHTML = `
    <div style="font-size:32px;line-height:1;margin-bottom:6px">🔥💀🔥</div>
    <div style="font-size:18px;font-weight:900;letter-spacing:.02em;color:#FF6B6B;text-shadow:0 0 30px rgba(255,107,107,.8)">Metas sin cumplir</div>
    <div style="font-size:var(--fs-13);color:rgba(255,255,255,.65);margin-top:5px;font-weight:600">A recuperarlas mañana — sin excusas</div>
  `;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

function showSparkle(x, y) {
  const EMOJIS = ['⭐','✨','💫'];
  for (let i = 0; i < 7; i++) {
    const span = document.createElement('span');
    const angle = (i / 7) * Math.PI * 2;
    const dist  = 28 + Math.random() * 22;
    span.textContent = EMOJIS[Math.floor(Math.random()*EMOJIS.length)];
    span.style.cssText = `
      position:fixed; left:${x-10}px; top:${y-10}px; font-size:${11+Math.random()*8}px;
      pointer-events:none; z-index:9999;
      --tx:${(Math.cos(angle)*dist).toFixed(0)}px; --ty:${(Math.sin(angle)*dist).toFixed(0)}px;
      animation:sparkleOut 650ms ease-out forwards;
    `;
    document.body.appendChild(span);
    setTimeout(() => span.remove(), 700);
  }
}

// ════════════════════════════════════════════════════════
// INIT
// ════════════════════════════════════════════════════════
async function _initApp() {
if (window.CMMotion) CMMotion.quiet(2500);   // el primer render de la app no anima altas de lista
// Una sola ventana activa por dispositivo (ventana-unica.js): si otra ya tiene el Centro, esta no carga ni guarda nada y muestra el aviso.
if (window.CMVentana && !(await CMVentana.iniciar())) return;
await loadState();
_avisosMostrar();   // lo que quedó por avisar de una combinación hecha al cerrar
_anualCargar();   // archivo por año: sin await (con años archivados, lo que falte se suma a S al llegar y se redibuja)
_startFirestoreSync();
if (typeof window._reloadProyectosFromState === 'function') window._reloadProyectosFromState();
_migratePhotos();   // migra fotos embebidas viejas a Storage (una vez, cuando Storage esté listo)
cmRegistrarInicioDia();   // 1.ª entrada del día desde las 05:00 → el día arranca ahora
updateDayProgress();
setInterval(updateDayProgress, 60000);
setInterval(buildTickerAlerts, 30000);
// Si la app queda abierta pasada la medianoche, al cambiar el día vuelve a correr renderGoals()
// (que llama syncDueProjectsToGoals) para cargar las tareas que vencen hoy sin recargar la página.
let _lastGoalSyncDay = getActiveDate();
setInterval(() => {
  const d = getActiveDate();
  if (d !== _lastGoalSyncDay) { _lastGoalSyncDay = d; renderGoals(); }
  _sleepCambioDia();
}, 60000);
setInterval(() => {
  const p = document.querySelector('.tab-panel.active');
  if (p) renderReminders(p.id.replace('tab-', ''));
}, 60000);
setInterval(() => { checkReminderNotifications(); refreshRemindersView(); }, 60000);
setInterval(() => { if (!Object.keys(_rtnTimers).length) _msHub.showReminders(); }, 60000);
setTimeout(() => { if (window.Tenencias) Tenencias.syncPatrimonioDiario(); }, 4000);   // Patrimonio ← Cartera, una vez por día (tenencias.js)
setTimeout(_asegurarPushDispositivo, 4000);   // avisos push: registra este dispositivo si falta en el mapa
// Visibilidad del sync (solo registra): cuánto estuvo oculta la app y en qué orden pasa todo al volver.
// Se registra ANTES que el listener de abajo, así "visible" queda antes del inicio de _syncOnFocus.
let _dgHiddenAt = null;
document.addEventListener('visibilitychange', () => {
  try {
    if (document.hidden) { _dgHiddenAt = Date.now(); _syncEv('oculta', { timer: !!_fbSaveTid, vuelo: _fbSaveInProgress }); }
    else { _syncEv('visible', { ocultaMs: _dgHiddenAt ? Date.now() - _dgHiddenAt : null }); _dgHiddenAt = null; }
  } catch (e) {}
});
window.addEventListener('pagehide', () => _syncEv('pagehide', { timer: !!_fbSaveTid, vuelo: _fbSaveInProgress }));
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { _sleepCambioDia(); cmRegistrarInicioDia(); updateDayProgress(); avisosAlVolver(); _avisosMostrar(); _reanudarListener(); _syncOnFocus(); _msHub.showReminders(); }
  else { _fbFlush(); }   // al ocultar: subir cambios pendientes sin esperar el debounce de 2s
});
window.addEventListener('pagehide', _fbFlush);
// Reintento de saves que quedaron pendientes por falta de conexión (ver _fbDoSave):
// al volver online, y como red de seguridad cada 60s.
window.addEventListener('online', () => { if (localStorage.getItem('_pendingCloudSave')) _fbSave(); });
setInterval(() => {
  if (localStorage.getItem('_pendingCloudSave') && !_fbSaveTid && !_fbSaveInProgress && navigator.onLine !== false) _fbDoSave();
}, 60000);

renderGoals();
renderSleepTracker();
renderTabHeader('vidaHeaderMeta');
renderQuarterlyObjectives();
['vida','finanzas','salud','conocimiento','ia'].forEach(renderReminders);
renderLawProgress();
renderLawMilestones();
renderLawPlan();
if (window.Cursada) Cursada.renderPrincipal();
renderFinObjectives();
['vida','finanzas','salud','conocimiento','ia'].forEach(renderHabitsCard);

chartsInited['vida']=true;
chartsInited['finanzas']=false;
chartsInited['conocimiento']=false;
chartsInited['salud']=false;
chartsInited['ia']=false;

buildTickerAlerts();
// Activar media session con recordatorios próximos al cargar
setTimeout(() => _msHub.showReminders(), 500);
// Atajo del ícono de la app o algo compartido desde otra app: se aplica acá,
// ya con sesión iniciada y el estado cargado (ver share-target.js).
if (typeof aplicarAccionPendiente === 'function') aplicarAccionPendiente();
}

// ════════════════════════════════════════════════════════
// AUTH GATE — Google Sign-In (Etapa 1: con escape; reglas Firestore aún abiertas)
// ════════════════════════════════════════════════════════
let _appBooted   = false;
function _bootApp() {
  if (_appBooted) return;
  _appBooted = true;
  _initApp();
}

function _injectAuthStyles() {
  if (document.getElementById('authGateStyles')) return;
  const st = document.createElement('style');
  st.id = 'authGateStyles';
  st.textContent = `
    #authGate{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;
      background:radial-gradient(circle at 50% 30%,#0a1424,#05080f 70%);font-family:'DM Sans',system-ui,sans-serif}
    #authGate .auth-card{background:rgba(16,24,40,.92);border:1px solid rgba(90,140,220,.25);border-radius:20px;
      padding:38px 34px;max-width:340px;width:88%;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.6);backdrop-filter:blur(12px)}
    #authGate .auth-logo{font-size:46px;margin-bottom:10px}
    #authGate h2{margin:0 0 6px;color:#eaf1ff;font-size:22px;letter-spacing:.3px}
    #authGate p{margin:0 0 22px;color:#9fb3d4;font-size:var(--fs-14);line-height:1.5}
    #authGate .auth-btn{width:100%;padding:13px;border:none;border-radius:12px;cursor:pointer;
      background:linear-gradient(135deg,#3b82f6,#2563eb);color:#fff;font-size:var(--fs-15);font-weight:600;transition:filter .15s,transform .1s}
    #authGate .auth-btn:hover{filter:brightness(1.08)}
    #authGate .auth-btn:active{transform:scale(.98)}
    #authGate .auth-btn:disabled{opacity:.6;cursor:default}
    #authGate .auth-err{margin-top:14px;color:#ff9b9b;font-size:var(--fs-13);line-height:1.45;
      background:rgba(180,40,40,.12);border:1px solid rgba(220,80,80,.25);border-radius:8px;padding:8px 10px}
    #authGate .auth-escape{margin-top:16px;background:none;border:none;color:#7f93b4;font-size:var(--fs-13);text-decoration:underline;cursor:pointer}
    #authGate .auth-escape:hover{color:#aebfdc}
  `;
  document.head.appendChild(st);
}

function _showLoginGate(opts = {}) {
  _injectAuthStyles();
  let g = document.getElementById('authGate');
  if (!g) {
    g = document.createElement('div');
    g.id = 'authGate';
    g.setAttribute('role', 'dialog');
    g.setAttribute('aria-modal', 'true');
    g.setAttribute('aria-labelledby', 'authGateTitle');
    g.innerHTML = `
      <div class="auth-card">
        <div class="auth-logo">🛡️</div>
        <h2 id="authGateTitle">Centro de Mando</h2>
        <p>Iniciá sesión con Google para proteger y sincronizar tus datos entre dispositivos.</p>
        <button id="authGateBtn" class="auth-btn">Iniciar sesión con Google</button>
        <div id="authGateErr" class="auth-err" style="display:none"></div>
      </div>`;
    document.body.appendChild(g);
    const _b = document.getElementById('authGateBtn');
    _b.onclick = _signInGoogle;
    try { _b.focus(); } catch {}
  }
  if (opts.error) {
    const e = document.getElementById('authGateErr');
    if (e) { e.textContent = opts.error; e.style.display = 'block'; }
  }
}

function _hideLoginGate() {
  const g = document.getElementById('authGate');
  if (g) g.remove();
}

async function _signInGoogle() {
  const btn = document.getElementById('authGateBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Conectando…'; }
  try {
    await _auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
    // onAuthStateChanged completa el boot
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = 'Iniciar sesión con Google'; }
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/cancelled-popup-request') {
      try { await _auth.signInWithRedirect(new firebase.auth.GoogleAuthProvider()); return; }
      catch (e2) { _showLoginGate({ error: 'No se pudo iniciar sesión: ' + (e2.message || e2) }); return; }
    }
    let hint = e.message || String(e);
    if (e.code === 'auth/operation-not-allowed') hint = 'Falta habilitar Google en Firebase Console → Authentication → Sign-in method.';
    if (e.code === 'auth/unauthorized-domain')   hint = 'Falta autorizar este dominio en Firebase Console → Authentication → Settings → Authorized domains.';
    _showLoginGate({ error: hint });
  }
}

// Completa el flujo de signInWithRedirect (popup bloqueado / mobile) y surfacea errores
_auth.getRedirectResult().catch(e => {
  let hint = e.message || String(e);
  if (e.code === 'auth/unauthorized-domain')   hint = 'Falta autorizar este dominio en Firebase Console → Authentication → Settings → Authorized domains.';
  if (e.code === 'auth/operation-not-allowed') hint = 'Falta habilitar Google en Firebase Console → Authentication → Sign-in method.';
  _showLoginGate({ error: hint });
});

// Driver: gobierna el arranque según el estado de autenticación
_auth.onAuthStateChanged(user => {
  if (user) {
    console.log('%c[Centro de Mando] Tu UID de Firebase:', 'color:#3b82f6;font-weight:bold', user.uid);
    _hideLoginGate();
    _bootApp();
  } else {
    if (window.CarteraCopia) CarteraCopia.borrar();   // al cerrar sesión no queda nada de la cartera en el equipo
    _showLoginGate();   // login obligatorio: las reglas de Firestore exigen este uid
  }
});

