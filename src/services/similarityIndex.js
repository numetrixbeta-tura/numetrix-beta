// SimilarityIndex: Índice de Similitud Histórica (Modelo C, ECDF/midrank) para los tres
// tipos de juego. Puramente descriptivo — nunca es consultado por el Generador Aleatorio,
// nunca se usa para elegir jugadas, no incluye atraso ni tendencia reciente como señal.
import { TIPO, juegoPorId, SIGNOS_CANONICOS } from "../config/games.js";
import { obtenerMeta } from "../data/historicalDataStore.js";
import { STATISTICAL_MODEL_VERSION, clasificarPatronCuatroCifras, obtenerEstadisticas,
  estructuraParImparBaloto, distribucionRangosBaloto, paresConsecutivosBaloto,
  gapsClasificacionBaloto, paresNoOrdenadosBaloto } from "./statisticalEngine.js";

function construirRankerMidrank(poblacionOrdenada) {
  const N = poblacionOrdenada.length;
  return (valor) => {
    let lo = 0, hi = N;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (poblacionOrdenada[mid] < valor) lo = mid + 1; else hi = mid; }
    const menores = lo;
    let lo2 = 0, hi2 = N;
    while (lo2 < hi2) { const mid = (lo2 + hi2) >> 1; if (poblacionOrdenada[mid] <= valor) lo2 = mid + 1; else hi2 = mid; }
    const menoresOIguales = lo2;
    const tamGrupoEmpate = menoresOIguales - menores;
    const midrank = menores + (tamGrupoEmpate + 1) / 2;
    return (midrank / N) * 100; // sin redondear aquí: se redondea solo para mostrar en UI
  };
}
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const BALOTO_CALIBRATION_SEED = 42; // semilla fija: reproducible entre ejecuciones
const BALOTO_CALIBRATION_SAMPLE_SIZE = 20000; // ≥10.000 combinaciones válidas requeridas
function generarMuestraBalotoDeterminista() {
  const rand = mulberry32(BALOTO_CALIBRATION_SEED);
  const combos = [];
  for (let i = 0; i < BALOTO_CALIBRATION_SAMPLE_SIZE; i++) {
    const set = new Set();
    while (set.size < 5) set.add(1 + Math.floor(rand() * 43));
    combos.push([...set].sort((a, b) => a - b));
  }
  return combos;
}

/* ---------- ÍNDICE DE SIMILITUD HISTÓRICA — CUATRO CIFRAS (Modelo C) ----------
   Expresa la posición relativa de similitud estructural de la combinación
   frente al universo de combinaciones posibles (0000-9999), usando
   únicamente características observadas en el histórico seleccionado.
   No representa probabilidad de aparición futura. */
function crudoCuatroCifras(n, _crudos, total) {
  const t2 = (_crudos.terminacion2[n.slice(-2)] || 0) / total;
  const t3 = (_crudos.terminacion3[n.slice(-3)] || 0) / total;
  const parN = parseInt(n[3], 10) % 2 === 0 ? _crudos.paridad.pares : _crudos.paridad.impares;
  const par = parN / total;
  const suma = n.split("").reduce((s, d) => s + parseInt(d, 10), 0);
  const bucket = suma <= 9 ? "0-9" : suma <= 18 ? "10-18" : suma <= 27 ? "19-27" : "28-36";
  const sumaComp = (_crudos.sumaBuckets[bucket] || 0) / total;
  const ady = [0, 1, 2].reduce((acc, p) => acc + ((_crudos.adyacencia[p][n[p] + n[p + 1]] || 0) / total), 0) / 3;
  return { valor: (t2 + t3 + par + sumaComp + ady) / 5, componentes: { terminacion2: t2, terminacion3: t3, paridad: par, sumaDigitos: sumaComp, coocurrencia: ady } };
}
const cacheMidrank4Cifras = new Map(); // clave: `${gameId}:${datasetVersion}:${modelVersion}`
async function indiceSimilitudCuatroCifras(gameId, numeroStr) {
  const stats = await obtenerEstadisticas(gameId);
  if (!stats.totalSorteos) return null;
  const total = stats.totalSorteos;
  const meta = await obtenerMeta(gameId);
  const claveCache = `${gameId}:${meta.datasetVersion || 0}:${STATISTICAL_MODEL_VERSION}`;
  let poblacion = cacheMidrank4Cifras.get(claveCache);
  if (!poblacion) {
    poblacion = [];
    for (let i = 0; i < 10000; i++) poblacion.push(crudoCuatroCifras(String(i).padStart(4, "0"), stats._crudos, total).valor);
    poblacion.sort((a, b) => a - b);
    cacheMidrank4Cifras.set(claveCache, poblacion);
  }
  const ranker = construirRankerMidrank(poblacion);
  const { valor, componentes } = crudoCuatroCifras(numeroStr, stats._crudos, total);
  const score = Math.round(ranker(valor));
  return { score, componentes };
}

/* ---------- ÍNDICE DE SIMILITUD HISTÓRICA — ASTRO LUNA ----------
   numberSimilarity: midrank del promedio de 6 componentes descriptivos
   dentro de los 10.000 candidatos posibles.
   signSimilarityPercentile: midrank de la frecuencia del signo dentro de
   las frecuencias de los 12 signos (no se combina la frecuencia cruda
   directamente porque su escala 5-13 no es comparable con 0-100). */
const ASTRO_SIMILARITY_WEIGHTS = { numberSimilarity: 0.8, signSimilarity: 0.2 }; // suma 100%
const cacheMidrankAstroNumero = new Map();
function crudoNumeroAstro(n, crudosNumero) {
  const total = crudosNumero.total;
  const t2 = (crudosNumero.terminacion2[n.slice(-2)] || 0) / total;
  const t3 = (crudosNumero.terminacion3[n.slice(-3)] || 0) / total;
  const parN = parseInt(n[3], 10) % 2 === 0 ? crudosNumero.paridad.pares : crudosNumero.paridad.impares;
  const par = parN / total;
  const suma = n.split("").reduce((a, d) => a + parseInt(d, 10), 0);
  const bucket = suma <= 9 ? "0-9" : suma <= 18 ? "10-18" : suma <= 27 ? "19-27" : "28-36";
  const sumaComp = (crudosNumero.sumaBuckets[bucket] || 0) / total;
  const ady = [0, 1, 2].reduce((acc, p) => acc + ((crudosNumero.adyacencia[p][n[p] + n[p + 1]] || 0) / total), 0) / 3;
  const patron = (crudosNumero.patronCounts[clasificarPatronCuatroCifras(n)] || 0) / total;
  return { valor: (t2 + t3 + par + sumaComp + ady + patron) / 6, componentes: { terminacion2: t2, terminacion3: t3, paridad: par, sumaDigitos: sumaComp, coocurrencia: ady, patronRepeticion: patron } };
}
async function indiceSimilitudAstro(numeroStr, signoStr) {
  const stats = await obtenerEstadisticas("astro_luna");
  if (!stats.totalSorteos) return null;
  const crudosNumero = { ...stats._crudosNumero, total: stats.totalSorteos };
  const meta = await obtenerMeta("astro_luna");
  const claveCache = `${meta.datasetVersion || 0}:${STATISTICAL_MODEL_VERSION}`;
  let poblacion = cacheMidrankAstroNumero.get(claveCache);
  if (!poblacion) {
    poblacion = [];
    for (let i = 0; i < 10000; i++) poblacion.push(crudoNumeroAstro(String(i).padStart(4, "0"), crudosNumero).valor);
    poblacion.sort((a, b) => a - b);
    cacheMidrankAstroNumero.set(claveCache, poblacion);
  }
  const rankerNumero = construirRankerMidrank(poblacion);
  const { valor, componentes } = crudoNumeroAstro(numeroStr, crudosNumero);
  const numberSimilarity = Math.round(rankerNumero(valor));

  // signSimilarityPercentile: midrank de la frecuencia del signo entre las 12 frecuencias observadas
  const frecuenciasSignos = SIGNOS_CANONICOS.map((s) => stats._crudosSigno.frecuenciaSigno[s] || 0);
  const frecuenciasOrdenadas = [...frecuenciasSignos].sort((a, b) => a - b);
  const rankerSigno = construirRankerMidrank(frecuenciasOrdenadas);
  const frecuenciaSignoElegido = stats._crudosSigno.frecuenciaSigno[signoStr] || 0;
  const signSimilarityPercentile = Math.round(rankerSigno(frecuenciaSignoElegido));

  const conjunta = Math.round(
    numberSimilarity * ASTRO_SIMILARITY_WEIGHTS.numberSimilarity + signSimilarityPercentile * ASTRO_SIMILARITY_WEIGHTS.signSimilarity
  );
  return {
    numberSimilarity, signSimilarityPercentile, conjunta, componentesNumero: componentes,
    frecuenciaSignoElegido,
  };
}

/* ---------- ÍNDICE DE SIMILITUD HISTÓRICA — BALOTO Y BALOTO REVANCHA ----------
   mainNumbersSimilarity: midrank del promedio de 5 componentes estructurales
   contra una muestra determinista de 20.000 combinaciones válidas.
   superBallSimilarityPercentile: midrank de la frecuencia de la Superbalota
   dentro de las frecuencias de las 16 Superbalotas (misma razón que Astro). */
const BALOTO_SIMILARITY_WEIGHTS = { mainNumbersSimilarity: 0.9, superBallSimilarity: 0.1 }; // suma 100%
const cacheMidrankBaloto = new Map(); // clave: `${gameId}:${datasetVersion}:${modelVersion}`

function crudoEstructuraBaloto(balas, crudos, total) {
  const c1 = (crudos.paridadCounts[estructuraParImparBaloto(balas)] || 0) / total;
  const c2 = (crudos.rangosCounts[distribucionRangosBaloto(balas)] || 0) / total;
  const c3 = (crudos.consecutivosCounts[paresConsecutivosBaloto(balas)] || 0) / total;
  const c4 = paresNoOrdenadosBaloto(balas).reduce((acc, p) => acc + ((crudos.cooc[p] || 0) / total), 0) / 10;
  const c5 = (crudos.gapsCounts[gapsClasificacionBaloto(balas)] || 0) / total;
  return { valor: (c1 + c2 + c3 + c4 + c5) / 5, componentes: { estructuraParImpar: c1, distribucionRangos: c2, paresConsecutivos: c3, coocurrenciaPares: c4, estructuraGaps: c5 } };
}
async function indiceSimilitudBaloto(gameId, mainNumbers, superBall) {
  if (gameId !== "baloto" && gameId !== "baloto_revancha") return null; // solo Baloto y Revancha
  const stats = await obtenerEstadisticas(gameId); // usa únicamente el histórico de este gameId — nunca se mezclan
  if (!stats.totalSorteos) return null;
  const total = stats.totalSorteos;
  const crudos = stats._crudosEstructura;

  const meta = await obtenerMeta(gameId);
  const claveCache = `${gameId}:${meta.datasetVersion || 0}:${STATISTICAL_MODEL_VERSION}`;
  let poblacion = cacheMidrankBaloto.get(claveCache);
  if (!poblacion) {
    const muestra = generarMuestraBalotoDeterminista(); // misma semilla siempre → reproducible
    poblacion = muestra.map((c) => crudoEstructuraBaloto(c, crudos, total).valor).sort((a, b) => a - b);
    cacheMidrankBaloto.set(claveCache, poblacion);
  }
  const rankerEstructura = construirRankerMidrank(poblacion);
  const { valor, componentes } = crudoEstructuraBaloto(mainNumbers, crudos, total);
  const mainNumbersSimilarity = Math.round(rankerEstructura(valor));

  // superBallSimilarityPercentile: midrank de la frecuencia entre las 16 Superbalotas posibles
  const frecuenciasSB = Array.from({ length: 16 }, (_, i) => stats._crudosSuperbalota.frecuenciaSuperbalota[String(i + 1)] || 0);
  const frecuenciasSBOrdenadas = [...frecuenciasSB].sort((a, b) => a - b);
  const rankerSB = construirRankerMidrank(frecuenciasSBOrdenadas);
  const frecuenciaSuperbalotaElegida = stats._crudosSuperbalota.frecuenciaSuperbalota[String(superBall)] || 0;
  const superBallSimilarityPercentile = Math.round(rankerSB(frecuenciaSuperbalotaElegida));

  const conjunta = Math.round(
    mainNumbersSimilarity * BALOTO_SIMILARITY_WEIGHTS.mainNumbersSimilarity + superBallSimilarityPercentile * BALOTO_SIMILARITY_WEIGHTS.superBallSimilarity
  );
  return {
    mainNumbersSimilarity, superBallSimilarityPercentile, conjunta, componentesEstructura: componentes,
    paresNoOrdenados: paresNoOrdenadosBaloto(mainNumbers), frecuenciaSuperbalotaElegida,
  };
}


export {
  construirRankerMidrank, mulberry32, BALOTO_CALIBRATION_SEED, BALOTO_CALIBRATION_SAMPLE_SIZE,
  generarMuestraBalotoDeterminista, indiceSimilitudCuatroCifras,
  ASTRO_SIMILARITY_WEIGHTS, indiceSimilitudAstro,
  BALOTO_SIMILARITY_WEIGHTS, indiceSimilitudBaloto,
};
