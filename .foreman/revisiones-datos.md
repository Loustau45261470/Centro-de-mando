# Revisiones unificadas: datos (Etapa 1)

Módulo: `revision-periodo-calc.js` (`window.CMRevPer`). No escribe en S. Falta sumarlo a `index.html` y a `sw.js`.
Orden de carga: después de reportes.js, revision-semanal-calc.js, sueno-stats.js, deadlines.js, reintegros.js, foco.js, registros.js y principios.js.

- `rpRevision(S, 'mensual'|'trimestral'|'semestral'|'anual', clave, hoy, deps?)`
- `rpPeriodos(S, periodo, hoy, deps?)` → `[{clave, etiqueta, indice, sinCargar, enCurso, cerrada, conTextos}]`
- `rpEtiqueta(periodo, clave)`

`deps` es opcional: en la app toma las globales. `deps.qobjProgress(periodoId, link, texto, objetivo)` NO sale solo: hay que pasarle `qobjLinkProgress` envuelto como en `objFilas` de revision-semanal-vista.js (esa función siembra categorías en S).

## Forma del objeto

Cabecera: `periodo, clave, etiqueta, rango, comparaCon{clave,etiqueta,rango}, enCurso, futuro, diasTotales, diasPasados, sinCargar`.
Si `sinCargar` no es null, o el período es futuro, no vienen las secciones.

Indicador (fila): `{area,id,nombre,tipo,principal,menos,neutro,actual,motivo,det, vsAnterior{valor,delta,pct,tono:'bien'|'mal'|'igual'|'neutro'|'na',modo:'anterior'|'semestres',motivo,baseMinima?}, vsPrevios{promedio,delta,pct,tono,mesesUsados,baseMinima?}|null (solo mes), serie12[{mes,v}], mejorMes{mes,v,excluidos,motivos,nota,empatados}|null, mejorMesExcluidos[], mejorMesNota, mejorMesMotivos{}}`.
La fila `promesas` trae además `hechas` y `total` (todas las del período, tengan o no tasa).
Además: `resumen.indice.motivoAnterior`, `resumen.porMes.{excluidos[],otrasPartes[],motivos{},motivo,lista[].partes}`, `resumen.quiebre.{partes[],afuera[]}`.
**Pueden venir en null** (la pantalla tiene que tolerarlo): `plata.gasto, sinCuotas, porMes[].gasto/cuotas`, `evolucion.puntos[].gasto/estudio/entrenos`, `evolucion.mejorTramo/peorTramo`; y `plata.ahorro, presupuesto, utilidad` como `{valor:null,motivo}`.
Unidades: `min` minutos; `bed` minutos del día corrido desde el mediodía; `plata` pesos; `pct` 0 a 100.

## Tarjeta de la maqueta → campo → función de origen

| Maqueta | Campo | Origen |
|---|---|---|
| Selector e índice de cada período, cerrada | `rpPeriodos` | rsIndice; item.cerradaEl |
| Cabecera, «se compara con», pastillas | cabecera; `indicadores.finales.vsAnterior`; `preguntas.contestadas/total` | repRango, repRangoComparable |
| Período en curso («Van N días») | `enCurso, diasPasados, diasTotales` | repParcial |
| 01 Hallazgo | `resumen.hallazgo {tipo,datos,texto}` o null | propio (reglas de la maqueta) |
| 01 Tramos, dónde se nota, sueño | `resumen.tramos, quiebre, porMes, queCambio{entre,a,b}` | propio sobre rsIndiceDia, rsSueno, rsEstudio, rsEntreno |
| 01 Finales | `resumen.finales[]{materia,fecha,rendido,aprobado,horasPrevias}` | S.sgc.finales, rsEstudio (21 días). La nota de cada final NO se da |
| 01 Compromisos y plata (viñetas) | `compromisos.debo/promesas`, `plata.gasto/categorias` | abajo |
| 01 Anillo, índice y sus tasas | `resumen.serie[]`, `resumen.indice{valor,comps,anterior,delta,tono,comparado}` | rsMetas, hábitos, rsIndice |
| 01 Mantener/Cambiar/Probar destacadas | `resumen.destacadas` | rsSugeridos + reglas |
| 02 Tabla por área, «+ N más», sparkline | `indicadores[]` | rs*, repKpiConocimiento, repKpiEconomia, repFoco, CMSueno.resumen |
| 02 Frase «Mejoró / Pide atención» | `lecturaPorArea[area]{mejoro,empeoro}` | vsAnterior |
| 02 Cambio por categoría / gasto por mes (año) | `plata.categorias[]`, `plata.porMes[]` | repKpiEconomia, repGastos |
| 02 Patrimonio | `plata.patrimonio{valor,inicio,fin,explicado,resto}` | _repPatrimonio (vía repKpiEconomia) |
| 02 Presupuesto (topes, pasadas, por mes) | `plata.presupuesto{valor,porCategoria,excedidas}`, `porMes[].presupuestoUsado` | _repPresupuesto; topes sumados acá (probados contra `excedidas`) |
| 02 «Aguantás N meses», cuentas | `plata.cobertura, disponible, deudaTarjeta, cuentasElegibles` | repKpiEconomia. Deuda solo si el período llega a hoy |
| 02 «De cada 100 mal gastados» | `plata.utilidad` | _repUtilidad |
| 02 Operaciones vendidas | `plata.inversiones{valor,pct}`, `plata.ventas[]` | _repInversiones, S.carteraTx |
| 03 Línea por medida, rombos | `evolucion.paso, puntos[]{idx,sueno,estudio,entrenos,gasto,atencion}, finales` | rs*, repFoco, repGastos |
| 03 Tabla semanas/meses | `evolucion.tramos[], mejorTramo, peorTramo` | idem |
| 03 Días de la semana (mes) | `evolucion.diasSemana` | rsIndiceDia |
| 03 Calendarios de hábitos y lectura | `evolucion.habitos[]{dias[{fecha,estado d/p/m/r/n}],pct,deltaPp,empezoEl,lectura}` | regla de rsHabitos; lectura de la maqueta |
| 04 DEBO con/sin hora, por tramo | `compromisos.debo` (`cruceHora` pide 10 y 3 por grupo) | rsDeboSemana |
| 04 Promesas | `compromisos.promesas{propias,porMes}` | ESTRUCTURA NUEVA: vacío hasta guardar |
| 04 Objetivos por categoría, sin fecha, por mes | `compromisos.objetivos` | repObjetivosPorCategoria, repMetasMensuales |
| 04 «Se arrastra» | `compromisos.arrastradas[], metasSinHacer` | rsArrastradas (3 días o más) |
| 04 Metas del trimestre/año | `compromisos.metas{filas}` | S.quarterlyObjectives; rsAvanceObjetivo (estudio, gym) o deps.qobjProgress |
| 05 Horarios de sueño | `energiaFoco.horarios[]` | CMSueno.noches |
| 05 Sueño/atención, entreno/energía | `energiaFoco.suenoAtencion.puntos, cruceSueno, cruceEntreno, diaSemana` | foArmarCruces (10 días, 3 por grupo) |
| 05 Reparto del tiempo | `energiaFoco.reparto` | rgEntradas, rgResumen, rsReparto |
| 05 Energía por hora y actividad | `energiaFoco.porHora, mejorPeorHora, porCategoria` | rsEnergiaPor* |
| 05 Pantalla | `energiaFoco.pantalla[12]` | repFoco |
| 06 Se repitió / te sirvió, por mes | `aprendizajes.seRepitio, teSirvio[]{texto,veces,porMes}` | rsAprendizajes |
| 06 Error/aprendizaje/propuesta; lectura por área y pistas | `aprendizajes.filas, porArea` | S.reportes.items |
| 07 Tres columnas | `sugerencias{man,cam,pro}` (ids fijos) y `cierre.mantener/cambiar/probar` | rsSugeridos + hábitos, sueño, categoría |
| 07 y 08 Promesas del próximo | `cierre.siguiente` | estructura nueva |
| 08 Preguntas, anterior, sugeridas | `preguntas` | repPreguntasDelReporte, REP_PREGUNTAS_SUGERIDAS |
| 08 Veredictos, agradecimientos, lo más importante | `cierre.veredicto, agradecimientos, lmi` | S.reportes.items |
| 08 Ya tiene fecha | `cierre.yaTieneFecha` (sin cursada) | CMDeadlines.collect |
| 08 Estado del cierre | `cierre.hechas, de, partes, cerradaEl` | propio |
| Botón «Hechas» | `rpPeriodos` + repResumenItem | reportes.js |

## Cuándo no se afirma nada

**Período en curso.** `vsAnterior` y `vsPrevios` usan la misma cantidad de días en cada período (`repRangoComparable`; las tasas, sin el último día). Si algún previo no se puede recortar así (no se registraba, mes en blanco), `vsPrevios` es null. `vsPrevios.mesesUsados` dice qué meses se promediaron.

**Mejor mes.** Sumas (plata, horas, sesiones, entrenos, racha): el mes sin terminar no compite. Promedios y %: hacen falta 7 días cerrados (sueño y foco: 7 noches o cierres). Si todos dan igual, no hay mejor. Cada mes excluido lleva su motivo en `mejorMesMotivos {'AAAA-MM': motivo}` (también en `mejorMes.motivos`): `sin terminar`, `pocos registros` o, si el mes posterior al primer dato no tiene valor, lo que falta: `sin gastos` (gasto; ahorro o presupuesto sin gastos), `sin ingresos` (ahorro), `sin presupuesto`, `sin gastos valorados` (gasto inútil); las demás medidas, `sin registros`; `mejorMesNota` es la frase armada con ellos y `mejorMesExcluidos` la lista. En el índice por mes, lo mismo en `porMes.motivos` (suma `otras partes`), y el hallazgo lo dice; con empate en la punta se nombran todos.

**Quiebre del mes.** Antes y después se calculan solo con las partes presentes en los dos tramos (5 días o más en cada uno): al menos 2, o la única que hay en ambos; si no, no se afirma. `quiebre = {fecha, antes, despues, partes[], afuera[]}`; el hallazgo dice lo que quedó afuera. `antes`/`despues` son solo de `partes`. Si alguna parte presente en el mes tiene su primer registro después del día 1 de ese mes, no se afirma quiebre.

**Índice por mes (mejor y peor).** Solo compiten meses armados con las mismas partes: el grupo más grande (a igual tamaño, el más reciente). Los demás van en `porMes.otrasPartes` y el hallazgo lo dice. Sin 2 comparables no se nombra ninguno y `porMes.motivo` explica por qué. Igual en la tabla de meses de Evolución (`mejorTramo/peorTramo`).

**Base mínima** del período con el que se compara. Por debajo: `pct` null, `baseMinima: true`, se muestra `delta` y no puede ser el hallazgo.

| Medida | Mínimo |
|---|---|
| gasto, patrimonio, ventas, disponible, deudaNeta | 10.000 pesos |
| estudio, horasExamen, pantalla (por semana) | 5 horas |
| entrenos | 4 |
| sesiones | 10 |
| finales, objetivosIA | 3 |
| racha | 5 días |
| atencion, energia, nota, promedioCarrera | 1 punto |
| cobertura | 1 mes |

Tasas y promedios (sin `pct`): con menos de 5 casos (hábitos posibles, metas, noches, cierres) en cualquiera de los dos períodos, tampoco son hallazgo.

**«Lo que más mejoró / empeoró».** Cada cambio pesa su variación dividida por la escala de su tipo (única tabla, `ESCALA`):

| Tipo | Se mide en | Escala (peso 1) |
|---|---|---|
| Tasas (`pct`) | puntos | 100 puntos |
| Sueño promedio y regularidad (`min`, `dur`) | minutos | 180 |
| Horarios (`bed`) | minutos | 240 |
| Cantidades y plata (`int, plata, h, n1, n2, meses`), con base mínima | % de cambio | 300 % |

Si el segundo llega al 90 % del peso del primero, no hay «lo que más».

**Índice: comparación.** `resumen.indice = {valor, comps, motivo, anterior, delta, tono:'bien'|'mal'|'igual'|'na', motivoAnterior, comparado:{actual,anterior,partes[],afuera[]}|null}`.
- `valor` y `comps` son siempre los del período completo, con todas sus partes.
- Mismas partes (y registradas entonces): `afuera` vacío, se restan los dos índices.
- Partes distintas: ambos se recalculan solo con las comunes (al menos 2 y la mitad o más del total; como todas pesan igual, con 4 partes posibles alcanza con 2). Una parte que se empezó a registrar a mitad del período anterior no es común. La pantalla dice lo que quedó afuera (`afuera`: «comparado sin promesas»).
- `anterior` es el número comparado (`comparado.anterior`). **No restar `valor − anterior`**: usar `delta` y `tono`.
- Si no alcanza: `anterior`, `delta` y `comparado` null, `tono` 'na', con `motivoAnterior`.
- En curso, el anterior se recorta a los mismos días.

**Promesas en la tasa.** Solo meses que el rango cubre enteros (o el mes en curso). Un mes cortado del período anterior no cuenta. Un mes abierto (sin terminar y sin `cerradaEl`) con alguna pendiente no tiene tasa: queda fuera entero, con motivo «Mes en curso» (sin tono, sin delta, sin aporte al índice, sin ser mejor mes). En trimestre o año, la tasa sale de los otros meses. Terminado el mes, pendiente = no cumplida.

**Hábitos.** % = cumplidos / días habilitados que ya pasaron desde que existe el hábito. Un mes sin marcas cuenta como no cumplido.

**Meses en blanco.** Gasto, ingresos, pulgares, estudio y entrenos: un mes sin ni un registro es «sin dato», no 0. Si todo el rango está en blanco, `actual` null (ahorro y presupuesto también dependen del gasto). Si es un mes dentro de un rango más largo, el total se muestra con la aclaración en `det` y no se compara.

**Pocos registros.** Una sola regla (`pocos`): un período tiene menos de la cuarta parte de los gastos que el otro, y el otro tiene 10 o más, contando los mismos días. Vale en los dos sentidos, para gasto, ahorro, presupuesto y gasto inútil: sin tono, comparación (`motivo` dice si el pobre es el período o el anterior), `plata.gastoAnterior`, anterior por categoría ni sugerencia. En el promedio de 3 meses el mes con pocos sale; con menos de 2 no hay promedio. Mejor mes usa otra base: no compite el mes con menos de la cuarta parte de la MEDIANA de gastos de los meses terminados con gastos (mediana de 10 o más; el mes en curso, contra los mismos días).

**Filas que no vienen.** `indicadores[]` no trae la fila (tampoco la de gasto) si no tiene valor en el período ni en ninguno de los 12 meses de su serie (promesas: tampoco ninguna cargada). La pantalla tiene que tratar la fila ausente como «sin dato»: no asumir que `gasto` existe. `plata.gasto` puede venir null.

**Datos mal formados.** El módulo calcula sobre una copia saneada (listas de objetos, mapas objeto); no toca S.

## No se puede calcular con los datos reales (no está)

- Texto del veredicto de la IA: lo sigue generando Consejero.
- Parte del patrimonio que es precio o dólar: solo `resto` sin atribuir.
- «Se te va entre las 21 y las 23», «lo mal gastado son salidas del viernes», «las caídas coinciden con finales», sugerencias con texto inventado («celular fuera de la pieza»).
- Si una promesa escrita a mano se cumplió, o «el dato al lado» de cada promesa.
- «Venía de antes del período» en una meta que se arrastra.
- Sesiones de estudio son Pomodoros. «Practicar con IA» es el % de la sección IA.

## Diferencias entre fuentes (no resueltas en silencio)

1. Gasto del mes: Reportes hoy INCLUYE las cuotas del día 1 (la semanal las separa; la maqueta dice «sin cuotas»). `plata.gasto` = Reportes; además van `sinCuotas` y `cuotasDia1`.
2. `repHabitos` no cuenta el valor `'studied'`; `rsHabitos` sí. Acá manda `rsHabitos`.
3. Índice: la maqueta usa «Metas del día»; la semanal usa metas SIN DEBO. Se usa la de la semanal (la fila de la tabla incluye DEBO, como la semanal).
4. En curso: Reportes incluye hoy en los puntos de hábitos; acá las tasas van hasta ayer (regla semanal).
5. Reportes compara aunque el período anterior esté a medias; acá da null (se tolera hasta 4 días de atraso en el primer registro).
6. Hábitos archivados (`habitosArchivados`) no cuentan en Reportes ni en la semanal: un período viejo los pierde. Se mantuvo igual.
7. Las promesas semanales no entran al índice del mes: solo las de la revisión mensual.
8. Mes sin ningún registro: Reportes y la semanal muestran 0; acá es «sin dato» (ver arriba).

## Propuesta para guardar (NO implementada)

Todo en el ítem que ya existe, `S.reportes.items['<periodo>:<clave>']`, creado solo cuando la persona escribe (como hoy). Se conserva sin tocar `estancamientos, deterioro, agradecimientos, aprendizajes, veredicto, respuestas`: los textos viejos aparecen solos.

```js
{ ...lo de hoy,
  promesas: [{id, text, done, de}],              // las que rigen EN este período (se escriben al cerrar el anterior, como S.revisionSemanal)
  mantener: [{id, text, why, from}], cambiar: [], probar: [],   // mismos ítems que la semanal
  lmi: '', cerradaEl: null, cerradaHora: '',
  lunes: { [idItem]: {date, id} }, arrastre: { [textoNormalizado]: 'lun'|'soltar' },
  metas: { [idItem]: true } }                    // año: marcado como meta del año que viene
```

- Combinar: objetos clave por clave y listas por `id` (`_merge3` ya lo hace). Se escribe combinando contra lo abierto, como `formaDe`/`guardar` de la semanal.
- Ids: al dibujar solo se muestran los sugeridos (id derivado del texto o del hábito, `s_…`/`p_…`); se copian al ítem con ese mismo id recién cuando la persona los toca. Id al azar únicamente al agregar a mano. `promesas[].id` = id del ítem elegido, no hay tres huecos vacíos con id al azar.
- Quitar un sugerido: `descartados: { [id]: true }`, para que no reaparezca.
- Semanales viejas de `items['semanal:…']`: se muestran en la semana, sin mudarlas.
- Falta en reportes.js: `repItemTieneContenido` y `repResumenItem` tienen que contar los campos nuevos para que aparezcan en «Hechas».
- `items` no está en los años archivados (`CMAnual.TIPOS`): no hace falta nada.
