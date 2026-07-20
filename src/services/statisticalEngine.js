// StatisticalEngine: estadística descriptiva pura por juego (frecuencias, terminaciones,
// paridad, suma, coocurrencia, atraso descriptivo, clasificadores estructurales de Baloto).
// obtenerEstadisticas cachea por clave gameId:datasetVersion:modelVersion.
// NUNCA es consultado por el Generador Aleatorio.
import { TIPO, juegoPorId, SIGNOS_CANONICOS } from "../config/games.js";
import { obtenerResultados, obtenerMeta } from "../data/historicalDataStore.js";

const cacheEstadisticas = new Map(); // clave: `${gameId}:${datasetVersion}:${modelVersion}`
const STATISTICAL_MODEL_VERSION = 1; // subir cuando cambien las fórmulas del StatisticalEngine

function contarEnMapa(mapa, clave) {
  mapa[clave] = (mapa[clave] || 0) + 1;
}
function ordenarPorConteoDesc(mapa) {
  return Object.entries(mapa).sort((a, b) => b[1] - a[1]);
}
function porOrdenFecha(resultados) {
  return [...resultados].sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}

function statsCuatroCifras(resultados) {
  const ordenados = porOrdenFecha(resultados);
  const frecuenciaPorPosicion = [{}, {}, {}, {}];
  const terminacion2 = {};
  const terminacion3 = {};
  const adyacencia = [{}, {}, {}]; // pares (0,1) (1,2) (2,3)
  let pares = 0, impares = 0;
  const sumaBuckets = { "0-9": 0, "10-18": 0, "19-27": 0, "28-36": 0 };
  const ultimaAparicionPorPosicion = [{}, {}, {}, {}]; // digito -> índice del sorteo más reciente en que apareció

  ordenados.forEach((r, idx) => {
    const n = r.number;
    if (!n || n.length !== 4) return;
    for (let p = 0; p < 4; p++) {
      contarEnMapa(frecuenciaPorPosicion[p], n[p]);
      ultimaAparicionPorPosicion[p][n[p]] = idx;
    }
    contarEnMapa(terminacion2, n.slice(-2));
    contarEnMapa(terminacion3, n.slice(-3));
    for (let p = 0; p < 3; p++) contarEnMapa(adyacencia[p], n[p] + n[p + 1]);
    const ultimoDigito = parseInt(n[3], 10);
    if (ultimoDigito % 2 === 0) pares++; else impares++;
    const suma = n.split("").reduce((s, d) => s + parseInt(d, 10), 0);
    if (suma <= 9) sumaBuckets["0-9"]++;
    else if (suma <= 18) sumaBuckets["10-18"]++;
    else if (suma <= 27) sumaBuckets["19-27"]++;
    else sumaBuckets["28-36"]++;
  });

  const totalSorteos = ordenados.length;
  const atrasoPorPosicion = [0, 1, 2, 3].map((p) => {
    const digitos = "0123456789".split("").map((d) => {
      const ultimaIdx = ultimaAparicionPorPosicion[p][d];
      const atraso = ultimaIdx === undefined ? totalSorteos : (totalSorteos - 1 - ultimaIdx);
      return { digito: d, sorteosSinAparecer: atraso };
    });
    return digitos.sort((a, b) => b.sorteosSinAparecer - a.sorteosSinAparecer);
  });

  return {
    totalSorteos,
    frecuenciaPorPosicion: frecuenciaPorPosicion.map(ordenarPorConteoDesc),
    terminacion2: ordenarPorConteoDesc(terminacion2).slice(0, 10),
    terminacion3: ordenarPorConteoDesc(terminacion3).slice(0, 10),
    adyacencia: adyacencia.map((m) => ordenarPorConteoDesc(m).slice(0, 5)),
    paridad: { pares, impares },
    sumaBuckets,
    atrasoPorPosicion,
    _crudos: { terminacion2, terminacion3, sumaBuckets, adyacencia, paridad: { pares, impares } }, // para SimilarityIndex
  };
}

/* ---------- clasificador de patrón de repetición por multiplicidad (no por posición literal) ---------- */
function clasificarPatronCuatroCifras(n) {
  const conteo = {};
  n.split("").forEach((d) => contarEnMapa(conteo, d));
  const firma = Object.values(conteo).sort((a, b) => b - a).join("");
  return { "1111": "ABCD", "211": "AABC", "22": "AABB", "31": "AAAB", "4": "AAAA" }[firma] || "?";
}

function statsAstro(resultados) {
  const ordenados = porOrdenFecha(resultados);
  const frecuenciaPorPosicion = [{}, {}, {}, {}];
  const frecuenciaSigno = {};
  const ultimaAparicionSigno = {};
  // crudos adicionales para indiceSimilitudAstro (similitud del número)
  const terminacion2 = {}, terminacion3 = {}, sumaBuckets = { "0-9": 0, "10-18": 0, "19-27": 0, "28-36": 0 };
  const adyacencia = [{}, {}, {}];
  let pares = 0, impares = 0;
  const patronCounts = {};

  ordenados.forEach((r, idx) => {
    const n = r.number;
    if (n && n.length === 4) {
      for (let p = 0; p < 4; p++) contarEnMapa(frecuenciaPorPosicion[p], n[p]);
      contarEnMapa(terminacion2, n.slice(-2));
      contarEnMapa(terminacion3, n.slice(-3));
      for (let p = 0; p < 3; p++) contarEnMapa(adyacencia[p], n[p] + n[p + 1]);
      const ultimoDigito = parseInt(n[3], 10);
      if (ultimoDigito % 2 === 0) pares++; else impares++;
      const suma = n.split("").reduce((s, d) => s + parseInt(d, 10), 0);
      if (suma <= 9) sumaBuckets["0-9"]++;
      else if (suma <= 18) sumaBuckets["10-18"]++;
      else if (suma <= 27) sumaBuckets["19-27"]++;
      else sumaBuckets["28-36"]++;
      contarEnMapa(patronCounts, clasificarPatronCuatroCifras(n));
    }
    if (r.signo) { contarEnMapa(frecuenciaSigno, r.signo); ultimaAparicionSigno[r.signo] = idx; }
  });
  const totalSorteos = ordenados.length;
  const atrasoPorSigno = SIGNOS_CANONICOS.map((s) => {
    const ultimaIdx = ultimaAparicionSigno[s];
    const atraso = ultimaIdx === undefined ? totalSorteos : (totalSorteos - 1 - ultimaIdx);
    return { signo: s, sorteosSinAparecer: atraso, frecuencia: frecuenciaSigno[s] || 0 };
  }).sort((a, b) => b.sorteosSinAparecer - a.sorteosSinAparecer);

  return {
    totalSorteos,
    frecuenciaPorPosicion: frecuenciaPorPosicion.map(ordenarPorConteoDesc),
    frecuenciaSigno: ordenarPorConteoDesc(frecuenciaSigno),
    atrasoPorSigno,
    _crudosNumero: { terminacion2, terminacion3, sumaBuckets, adyacencia, paridad: { pares, impares }, patronCounts },
    _crudosSigno: { frecuenciaSigno },
  };
}

/* ---------- clasificadores descriptivos de Baloto ---------- */
function estructuraParImparBaloto(balas) {
  const impares = balas.filter((b) => b % 2 !== 0).length;
  return `${impares}impares_${5 - impares}pares`;
}
function distribucionRangosBaloto(balas) {
  const r = [0, 0, 0, 0];
  balas.forEach((b) => { if (b <= 10) r[0]++; else if (b <= 20) r[1]++; else if (b <= 30) r[2]++; else r[3]++; });
  return r.join("/");
}
function paresConsecutivosBaloto(balas) {
  let c = 0;
  for (let i = 0; i < balas.length - 1; i++) if (balas[i + 1] - balas[i] === 1) c++;
  return c;
}
function gapsClasificacionBaloto(balas) {
  const gaps = [];
  for (let i = 0; i < balas.length - 1; i++) gaps.push(balas[i + 1] - balas[i]);
  const maxGap = Math.max(...gaps);
  if (maxGap <= 8) return "compacta";
  if (maxGap <= 15) return "media";
  return "amplia";
}
function paresNoOrdenadosBaloto(balas) {
  const pares = [];
  for (let i = 0; i < balas.length; i++)
    for (let j = i + 1; j < balas.length; j++)
      pares.push(`${balas[i]}-${balas[j]}`);
  return pares; // siempre 10 pares para 5 balotas
}

function statsBaloto(resultados) {
  const ordenados = porOrdenFecha(resultados);
  const frecuenciaBalota = {};
  const frecuenciaSuperbalota = {};
  const ultimaAparicionBalota = {};
  let totalPares = 0, totalImpares = 0;
  const sumaValores = [];
  const rangos = { "1-10": 0, "11-20": 0, "21-30": 0, "31-43": 0 };
  // crudos adicionales para indiceSimilitudBaloto
  const paridadCounts = {}, rangosCounts = {}, consecutivosCounts = {}, gapsCounts = {}, cooc = {};

  ordenados.forEach((r, idx) => {
    (r.mainNumbers || []).forEach((b) => {
      contarEnMapa(frecuenciaBalota, String(b));
      ultimaAparicionBalota[b] = idx;
      if (b % 2 === 0) totalPares++; else totalImpares++;
      if (b <= 10) rangos["1-10"]++;
      else if (b <= 20) rangos["11-20"]++;
      else if (b <= 30) rangos["21-30"]++;
      else rangos["31-43"]++;
    });
    if (r.mainNumbers && r.mainNumbers.length === 5) {
      sumaValores.push(r.mainNumbers.reduce((s, b) => s + b, 0));
      contarEnMapa(paridadCounts, estructuraParImparBaloto(r.mainNumbers));
      contarEnMapa(rangosCounts, distribucionRangosBaloto(r.mainNumbers));
      contarEnMapa(consecutivosCounts, paresConsecutivosBaloto(r.mainNumbers));
      contarEnMapa(gapsCounts, gapsClasificacionBaloto(r.mainNumbers));
      paresNoOrdenadosBaloto(r.mainNumbers).forEach((p) => contarEnMapa(cooc, p));
    }
    if (r.superBall) contarEnMapa(frecuenciaSuperbalota, String(r.superBall));
  });

  const totalSorteos = ordenados.length;
  const atrasoPorBalota = Array.from({ length: 43 }, (_, i) => i + 1).map((b) => {
    const ultimaIdx = ultimaAparicionBalota[b];
    const atraso = ultimaIdx === undefined ? totalSorteos : (totalSorteos - 1 - ultimaIdx);
    return { balota: b, sorteosSinAparecer: atraso, frecuencia: frecuenciaBalota[String(b)] || 0 };
  }).sort((a, b) => b.sorteosSinAparecer - a.sorteosSinAparecer);

  const sumaPromedio = sumaValores.length ? Math.round(sumaValores.reduce((a, b) => a + b, 0) / sumaValores.length) : 0;

  return {
    totalSorteos,
    frecuenciaBalota: ordenarPorConteoDesc(frecuenciaBalota),
    frecuenciaSuperbalota: ordenarPorConteoDesc(frecuenciaSuperbalota),
    atrasoPorBalota,
    paridad: { pares: totalPares, impares: totalImpares },
    rangos,
    sumaPromedio,
    sumaMin: sumaValores.length ? Math.min(...sumaValores) : 0,
    sumaMax: sumaValores.length ? Math.max(...sumaValores) : 0,
    _crudosEstructura: { paridadCounts, rangosCounts, consecutivosCounts, gapsCounts, cooc },
    _crudosSuperbalota: { frecuenciaSuperbalota },
  };
}

async function obtenerEstadisticas(gameId) {
  const meta = await obtenerMeta(gameId);
  const clave = `${gameId}:${meta.datasetVersion || 0}:${STATISTICAL_MODEL_VERSION}`;
  if (cacheEstadisticas.has(clave)) return cacheEstadisticas.get(clave);

  const resultados = await obtenerResultados(gameId);
  const juego = juegoPorId(gameId);
  let stats;
  if (juego.tipo === TIPO.CUATRO_CIFRAS) stats = statsCuatroCifras(resultados);
  else if (juego.tipo === TIPO.ASTRO) stats = statsAstro(resultados);
  else stats = statsBaloto(resultados);

  cacheEstadisticas.set(clave, stats);
  return stats;
}

export {
  STATISTICAL_MODEL_VERSION, contarEnMapa, ordenarPorConteoDesc, porOrdenFecha,
  statsCuatroCifras, clasificarPatronCuatroCifras, statsAstro,
  estructuraParImparBaloto, distribucionRangosBaloto, paresConsecutivosBaloto,
  gapsClasificacionBaloto, paresNoOrdenadosBaloto, statsBaloto, obtenerEstadisticas,
};
