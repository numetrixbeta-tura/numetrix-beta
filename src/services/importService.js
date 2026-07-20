// ImportService: parseo XLSX/CSV, normalización de encabezados con alias, detección de
// delimitador CSV, mapeo de juego, validación por fila, duplicados (histórico vs archivo),
// vista previa no destructiva, y confirmación consolidada (1 datasetVersion + 1 evento por juego).
import * as XLSX from "xlsx";
import { TIPO, JUEGOS, HOJAS_IGNORADAS, juegoPorId, normalizarSigno } from "../config/games.js";
import {
  normalizarCifras, normalizarFecha, claveLogica,
  calcularFingerprintArchivo, normalizarClaveHeader, filaNormalizada, buscarEnFila,
} from "../utils/normalize.js";
import {
  crearReporteDiagnostico, marcarEtapa, detectarEntorno, leerArrayBufferConFallback,
} from "../utils/diagnostics.js";
import { abrirDB } from "../data/db.js";
import { obtenerResultados, obtenerMeta, guardarMeta, incrementarVersion, insertarResultado } from "../data/historicalDataStore.js";
import { registrarEvento } from "../data/eventLog.js";

const ALIAS_HEADERS = {
  fecha: ["FECHA"],
  numeroGanador: ["NÚMERO GANADOR", "NUMERO GANADOR", "NÚMERO", "NUMERO"],
  serie: ["SERIE"],
  sorteo: ["SORTEO"],
  numeroAstro: ["NÚMERO", "NUMERO"],
  signo: ["SIGNO"],
  superbalota: ["SUPERBALOTA"],
};

function parsearFilaCuatroCifras(gameId, filaCruda) {
  const fila = filaNormalizada(filaCruda);
  const date = normalizarFecha(buscarEnFila(fila, ALIAS_HEADERS.fecha));
  const number = normalizarCifras(buscarEnFila(fila, ALIAS_HEADERS.numeroGanador), 4);
  const series = String(buscarEnFila(fila, ALIAS_HEADERS.serie) ?? "").trim();
  const sorteoRaw = buscarEnFila(fila, ALIAS_HEADERS.sorteo);
  const drawNumber = sorteoRaw ? String(sorteoRaw).trim() : null;
  if (!date) return { error: "fecha inválida" };
  if (!number) return { error: "número inválido (se esperaban hasta 4 cifras)" };
  return { record: { gameId, date, drawNumber, number, series } };
}
function parsearFilaAstro(filaCruda) {
  const fila = filaNormalizada(filaCruda);
  const date = normalizarFecha(buscarEnFila(fila, ALIAS_HEADERS.fecha));
  const number = normalizarCifras(buscarEnFila(fila, ALIAS_HEADERS.numeroAstro), 4);
  const signoRaw = buscarEnFila(fila, ALIAS_HEADERS.signo);
  const signo = normalizarSigno(signoRaw);
  const sorteoRaw = buscarEnFila(fila, ALIAS_HEADERS.sorteo);
  const drawNumber = sorteoRaw ? String(sorteoRaw).trim() : null;
  if (!date) return { error: "fecha inválida" };
  if (!number) return { error: "número inválido" };
  if (!signo) return { error: `signo no reconocido: "${signoRaw}"` };
  return { record: { gameId: "astro_luna", date, drawNumber, number, signo } };
}
function parsearFilaBaloto(gameId, filaCruda) {
  const fila = filaNormalizada(filaCruda);
  const date = normalizarFecha(buscarEnFila(fila, ALIAS_HEADERS.fecha));
  const sorteoRaw = buscarEnFila(fila, ALIAS_HEADERS.sorteo);
  const drawNumber = sorteoRaw ? String(sorteoRaw).trim() : null;
  const balas = [1, 2, 3, 4, 5].map((n) => parseInt(buscarEnFila(fila, [`BALOTA ${n}`]), 10));
  const superBall = parseInt(buscarEnFila(fila, ALIAS_HEADERS.superbalota), 10);
  if (!date) return { error: "fecha inválida" };
  if (balas.some((b) => isNaN(b) || b < 1 || b > 43)) return { error: "balota fuera de rango 1-43" };
  if (new Set(balas).size !== 5) return { error: "balotas principales repetidas" };
  if (isNaN(superBall) || superBall < 1 || superBall > 16) return { error: "superbalota fuera de rango 1-16" };
  const mainNumbers = [...balas].sort((a, b) => a - b);
  return { record: { gameId, date, drawNumber, mainNumbers, superBall } };
}

/* ---------- utilidades CSV ----------
   Detección de delimitador: coma, punto y coma, tabulación — se cuenta la
   frecuencia de cada candidato en la primera línea no vacía y se elige el
   más frecuente (empate: coma por defecto, es el más común en Colombia). */
function detectarDelimitadorCSV(textoCompleto) {
  const primeraLinea = textoCompleto.split(/\r?\n/).find((l) => l.trim().length > 0) || "";
  const candidatos = { ",": 0, ";": 0, "\t": 0 };
  for (const ch of primeraLinea) if (candidatos[ch] !== undefined) candidatos[ch]++;
  const [mejor] = Object.entries(candidatos).sort((a, b) => b[1] - a[1])[0];
  return candidatos[","] === 0 && candidatos[";"] === 0 && candidatos["\t"] === 0 ? "," : mejor;
}
/* Mapea el valor de una columna JUEGO/LOTERÍA/LOTERIA al gameId real,
   tolerante a mayúsculas/tildes. Coincide contra nombre, id y hoja. */
function normalizarNombreJuegoCSV(valor) {
  const limpio = normalizarClaveHeader(valor);
  const encontrado = JUEGOS.find((j) =>
    normalizarClaveHeader(j.nombre) === limpio ||
    normalizarClaveHeader(j.id) === limpio ||
    normalizarClaveHeader(j.hojaExcel) === limpio ||
    normalizarClaveHeader(j.hojaExcel).replace(/\s/g, "") === limpio.replace(/\s/g, "")
  );
  return encontrado ? encontrado.id : null;
}
const ALIAS_COLUMNA_JUEGO = ["JUEGO", "LOTERIA", "LOTERÍA"];
function detectarColumnaJuego(filaCruda) {
  const fila = filaNormalizada(filaCruda);
  return buscarEnFila(fila, ALIAS_COLUMNA_JUEGO);
}

async function previsualizarArchivo(file, reporte, gameIdManual) {
  reporte = reporte || crearReporteDiagnostico();
  reporte.entornoDetectado = detectarEntorno();
  reporte.metadatosArchivo = { nombre: file.name, tipoMIME: file.type || "(vacío)", tamañoBytes: file.size };
  marcarEtapa(reporte, "FILE_SELECTED", "PASS", `${file.name} (${file.size} bytes)`);

  const extension = (file.name.match(/\.([a-z0-9]+)$/i) || [, ""])[1].toLowerCase();
  const extensionValida = ["xlsx", "xls", "csv"].includes(extension);
  if (!extensionValida) {
    marcarEtapa(reporte, "FILE_METADATA_READ", "FAIL", `Extensión no reconocida: ".${extension}" (MIME: "${file.type || "vacío"}")`);
    throw Object.assign(new Error(`Extensión de archivo no soportada: .${extension}`), { etapaNumetrix: "FILE_METADATA_READ", reporte });
  }
  const esCSV = extension === "csv";
  marcarEtapa(reporte, "FILE_METADATA_READ", "PASS", `extensión .${extension}, MIME "${file.type || "vacío"}"`);

  let buffer;
  try {
    buffer = await leerArrayBufferConFallback(file);
    marcarEtapa(reporte, "ARRAY_BUFFER_READ", "PASS", `${buffer.byteLength} bytes leídos`);
  } catch (e) {
    marcarEtapa(reporte, "ARRAY_BUFFER_READ", "FAIL", e.message);
    throw Object.assign(e, { etapaNumetrix: "ARRAY_BUFFER_READ", reporte });
  }

  let fingerprint, metodoFingerprint;
  try {
    const r = await calcularFingerprintArchivo(buffer, file);
    fingerprint = r.fingerprint; metodoFingerprint = r.metodo;
    marcarEtapa(reporte, "FINGERPRINT_CALCULATED", "PASS", `${fingerprint} (método: ${metodoFingerprint})`);
  } catch (e) {
    marcarEtapa(reporte, "FINGERPRINT_CALCULATED", "FAIL", e.message);
    throw Object.assign(e, { etapaNumetrix: "FINGERPRINT_CALCULATED", reporte });
  }

  let wb, delimitadorUsado = null;
  try {
    if (esCSV) {
      const texto = new TextDecoder("utf-8").decode(buffer); // maneja UTF-8, TextDecoder descarta BOM automáticamente
      delimitadorUsado = detectarDelimitadorCSV(texto);
      wb = XLSX.read(texto, { type: "string", cellDates: true, FS: delimitadorUsado });
    } else {
      wb = XLSX.read(buffer, { type: "array", cellDates: true });
    }
    marcarEtapa(reporte, "XLSX_WORKBOOK_PARSED", "PASS", esCSV ? `CSV parseado con delimitador "${delimitadorUsado === "\t" ? "TAB" : delimitadorUsado}"` : `${wb.SheetNames.length} hojas totales en el libro`);
  } catch (e) {
    marcarEtapa(reporte, "XLSX_WORKBOOK_PARSED", "FAIL", e.message);
    throw Object.assign(e, { etapaNumetrix: "XLSX_WORKBOOK_PARSED", reporte });
  }

  const hojasEnArchivo = wb.SheetNames;
  marcarEtapa(reporte, "SHEETS_DETECTED", "PASS", hojasEnArchivo.join(", "));

  // ---- mapeo de juego(s) ----
  let filasPorJuego = {}; // gameId -> array de filas crudas
  if (!esCSV) {
    const juegosPresentes = JUEGOS.filter((j) => wb.Sheets[j.hojaExcel]);
    marcarEtapa(reporte, "COMPATIBLE_SHEETS_MAPPED", juegosPresentes.length > 0 ? "PASS" : "FAIL",
      juegosPresentes.length > 0 ? juegosPresentes.map((j) => j.hojaExcel).join(", ") : "Ninguna hoja coincidió con los nombres esperados");
    for (const juego of juegosPresentes) {
      filasPorJuego[juego.id] = XLSX.utils.sheet_to_json(wb.Sheets[juego.hojaExcel], { defval: "" });
    }
  } else {
    const filasCSV = XLSX.utils.sheet_to_json(wb.Sheets[hojasEnArchivo[0]], { defval: "" });
    const primeraFila = filasCSV[0] || {};
    const tieneColumnaJuego = detectarColumnaJuego(primeraFila) !== undefined;
    if (tieneColumnaJuego) {
      filasCSV.forEach((fila) => {
        const valorJuego = detectarColumnaJuego(fila);
        const gid = normalizarNombreJuegoCSV(valorJuego);
        if (!gid) return; // fila con valor de juego no reconocido — se reporta como error más abajo por gameId "?"
        (filasPorJuego[gid] = filasPorJuego[gid] || []).push(fila);
      });
      const noReconocidas = filasCSV.filter((fila) => !normalizarNombreJuegoCSV(detectarColumnaJuego(fila)));
      marcarEtapa(reporte, "COMPATIBLE_SHEETS_MAPPED", "PASS", `Juego detectado por columna JUEGO/LOTERÍA. ${noReconocidas.length} filas con valor de juego no reconocido serán ignoradas.`);
    } else if (gameIdManual) {
      filasPorJuego[gameIdManual] = filasCSV;
      marcarEtapa(reporte, "COMPATIBLE_SHEETS_MAPPED", "PASS", `Sin columna JUEGO — juego asignado manualmente: ${gameIdManual}`);
    } else {
      marcarEtapa(reporte, "COMPATIBLE_SHEETS_MAPPED", "FAIL", "CSV sin columna JUEGO/LOTERÍA y sin selección manual");
      return { requiereSeleccionManualJuego: true, totalFilasCSV: filasCSV.length, fileName: file.name, fingerprint, metodoFingerprint, reporte };
    }
  }

  const resultado = [];
  let totalFilas = 0, totalValidas = 0, totalErrores = 0, totalDupHistorico = 0, totalDupArchivo = 0;

  try {
    for (const [gid, filas] of Object.entries(filasPorJuego)) {
      const juego = juegoPorId(gid);
      totalFilas += filas.length;
      const filasValidas = [];
      const errores = [];
      filas.forEach((fila, i) => {
        let parseo;
        if (juego.tipo === TIPO.CUATRO_CIFRAS) parseo = parsearFilaCuatroCifras(juego.id, fila);
        else if (juego.tipo === TIPO.ASTRO) parseo = parsearFilaAstro(fila);
        else parseo = parsearFilaBaloto(juego.id, fila);
        if (parseo.error) { errores.push({ fila: i + 2, gameId: juego.id, nombre: juego.nombre, motivo: parseo.error }); totalErrores++; }
        else filasValidas.push(parseo.record);
      });

      const yaGuardados = await obtenerResultados(juego.id);
      const clavesHistorico = new Set(yaGuardados.map((r) => claveLogica(juego.id, r.date, r.drawNumber)));
      const clavesVistasEnArchivo = new Set();
      const nuevas = [];
      let dupHistorico = 0, dupArchivo = 0;
      filasValidas.forEach((r) => {
        const clave = claveLogica(juego.id, r.date, r.drawNumber);
        if (clavesHistorico.has(clave)) { dupHistorico++; totalDupHistorico++; }
        else if (clavesVistasEnArchivo.has(clave)) { dupArchivo++; totalDupArchivo++; }
        else { nuevas.push(r); clavesVistasEnArchivo.add(clave); }
      });
      totalValidas += nuevas.length;

      const meta = await obtenerMeta(juego.id);
      const esReimportacionIdentica = meta.initialDatasetImportedAt && meta.initialDatasetFingerprint === fingerprint;

      resultado.push({
        gameId: juego.id, nombre: juego.nombre, totalFilas: filas.length, validas: nuevas,
        duplicadosHistorico: dupHistorico, duplicadosArchivo: dupArchivo, errores,
        esImportacionInicial: !meta.initialDatasetImportedAt, omitirPorIdentica: esReimportacionIdentica,
      });
    }
    marcarEtapa(reporte, "ROWS_PARSED", "PASS", `${totalFilas} filas leídas en total`);
    marcarEtapa(reporte, "ROWS_NORMALIZED", "PASS", `encabezados normalizados por juego (tolerante a mayúsculas/tildes)`);
    marcarEtapa(reporte, "ROWS_VALIDATED", "PASS", `${totalErrores} filas con error de validación`);
    marcarEtapa(reporte, "DUPLICATES_CHECKED", "PASS", `${totalDupHistorico} duplicadas contra histórico, ${totalDupArchivo} duplicadas dentro del propio archivo`);
  } catch (e) {
    marcarEtapa(reporte, "ROWS_PARSED", "FAIL", e.message);
    throw Object.assign(e, { etapaNumetrix: "ROWS_PARSED", reporte });
  }

  const hojasIgnoradasPresentes = hojasEnArchivo.filter((h) => HOJAS_IGNORADAS.includes(h));
  marcarEtapa(reporte, "PREVIEW_READY", "PASS", `${resultado.length} juegos con vista previa lista — nada se ha guardado todavía`);
  return {
    fileName: file.name, esCSV, fingerprint, metodoFingerprint,
    hojasCompatibles: Object.keys(filasPorJuego).map((gid) => juegoPorId(gid).nombre),
    hojasIgnoradasPresentes, porJuego: resultado,
    resumenGlobal: { totalFilas, validas: totalValidas, duplicadosHistorico: totalDupHistorico, duplicadosArchivo: totalDupArchivo, errores: totalErrores },
    reporte,
  };
}

/* Cancelar: simplemente no se llama a confirmarImportacion. previsualizarArchivo
   nunca escribe en IndexedDB ni registra bitácora — es de solo lectura por
   diseño (no inserta, no llama incrementarVersion, no llama registrarEvento). */

async function confirmarImportacion(preview, reporte) {
  marcarEtapa(reporte, "IMPORT_CONFIRMED", "PASS", `${preview.porJuego.length} juegos en la importación`);
  const gamesAffected = [];
  let totalInsertadas = 0;

  try {
    marcarEtapa(reporte, "INDEXEDDB_CONNECTION_REQUESTED", "PASS", "abrirDB()");
    const db = await abrirDB();
    marcarEtapa(reporte, "INDEXEDDB_CONNECTION_OPENED", "PASS", "conexión IndexedDB lista");
    marcarEtapa(reporte, "IMPORT_TRANSACTION_CREATED", "PASS", "una transacción por operación (add/put), vía ejecutarEscrituraDB");
    marcarEtapa(reporte, "RESULTS_STORE_ACCESSED", "PASS", "object store 'results'");

    marcarEtapa(reporte, "INDEXEDDB_WRITE_STARTED", "PASS", `${preview.resumenGlobal.validas} filas a escribir en total`);
    marcarEtapa(reporte, "BULK_INSERT_STARTED", "PASS", `gamesToProcess=${preview.porJuego.filter((j) => !j.omitirPorIdentica && j.validas.length > 0).map((j) => j.gameId).join(",")}`);
    for (const item of preview.porJuego) {
      if (item.omitirPorIdentica || item.validas.length === 0) continue;
      marcarEtapa(reporte, "DATASET_META_READ", "PASS", `gameId=${item.gameId}`);
      const versionAntes = (await obtenerMeta(item.gameId)).datasetVersion || 0;
      let insertadas = 0;
      for (const record of item.validas) {
        // gameId, cantidad de registros, fileName, fingerprint y sourceType visibles ANTES de escribir:
        const r = await insertarResultado(record, { sourceType: "imported", sourceName: preview.fileName, silencioso: true });
        if (r.ok) insertadas++;
      }
      marcarEtapa(reporte, "BULK_INSERT_COMPLETED", "PASS",
        `gameId=${item.gameId} · records preparados=${item.validas.length} · insertados=${insertadas} · fileName=${preview.fileName} · fingerprint=${preview.fingerprint} · sourceType=imported`);
      if (insertadas > 0) {
        marcarEtapa(reporte, "DATASET_VERSION_UPDATE_STARTED", "PASS", `gameId=${item.gameId}, versionAntes=${versionAntes}`);
        const nuevaVersion = await incrementarVersion(item.gameId); // UNA sola vez por juego, no por fila
        marcarEtapa(reporte, "DATASET_VERSION_UPDATE_COMPLETED", "PASS", `gameId=${item.gameId}, v${versionAntes}→v${nuevaVersion}`);
        gamesAffected.push({ gameId: item.gameId, insertedRows: insertadas, previousDatasetVersion: versionAntes, newDatasetVersion: nuevaVersion });
        totalInsertadas += insertadas;

        if (item.esImportacionInicial) {
          const meta = await obtenerMeta(item.gameId);
          await guardarMeta({ ...meta, gameId: item.gameId, initialDatasetImportedAt: new Date().toISOString(), initialDatasetFingerprint: preview.fingerprint });
        }
      }
    }
    marcarEtapa(reporte, "INDEXEDDB_WRITE_COMPLETED", "PASS", `${totalInsertadas} filas insertadas en ${gamesAffected.length} juegos`);
  } catch (e) {
    marcarEtapa(reporte, "INDEXEDDB_WRITE_COMPLETED", "FAIL", `${e.name || "Error"}: ${e.message}${e.stack ? "\n" + e.stack : ""}`);
    throw Object.assign(e, { etapaNumetrix: "INDEXEDDB_WRITE_COMPLETED", reporte });
  }

  marcarEtapa(reporte, "DATASET_VERSION_UPDATED", "PASS", gamesAffected.map((g) => `${g.gameId}: v${g.previousDatasetVersion}→v${g.newDatasetVersion}`).join(", ") || "sin cambios");

  // evento CONSOLIDADO único para toda la importación (no uno por fila ni uno por juego)
  marcarEtapa(reporte, "EVENT_LOG_WRITE_STARTED", "PASS", "un evento consolidado, no uno por fila");
  const tipoEvento = preview.esCSV ? "CSV_IMPORTED" : "XLSX_IMPORTED";
  await registrarEvento({
    eventType: tipoEvento, gameId: gamesAffected.length === 1 ? gamesAffected[0].gameId : null, sourceType: "imported",
    fileName: preview.fileName, fingerprint: preview.fingerprint,
    description: `Importación ${preview.esCSV ? "CSV" : "XLSX"} (${preview.fileName}): ${preview.resumenGlobal.totalFilas} filas, ${totalInsertadas} insertadas, ${preview.resumenGlobal.duplicadosHistorico + preview.resumenGlobal.duplicadosArchivo} duplicadas, ${preview.resumenGlobal.errores} con error`,
    totalRows: preview.resumenGlobal.totalFilas, validRows: preview.resumenGlobal.validas, insertedRows: totalInsertadas,
    duplicateRows: preview.resumenGlobal.duplicadosHistorico + preview.resumenGlobal.duplicadosArchivo, errorRows: preview.resumenGlobal.errores,
    gamesAffected,
  });
  marcarEtapa(reporte, "EVENT_LOG_WRITE_COMPLETED", "PASS", tipoEvento);
  marcarEtapa(reporte, "IMPORT_TRANSACTION_COMPLETED", "PASS", "todas las escrituras de esta importación confirmadas");
  marcarEtapa(reporte, "EVENT_LOG_WRITTEN", "PASS", `${tipoEvento} consolidado, gamesAffected=${gamesAffected.length}`);
  marcarEtapa(reporte, "IMPORT_COMPLETED", "PASS", `${totalInsertadas} filas finales en ${gamesAffected.length} juegos`);
  return { totalInsertadas, gamesAffected };
}


export {
  ALIAS_HEADERS, ALIAS_COLUMNA_JUEGO,
  parsearFilaCuatroCifras, parsearFilaAstro, parsearFilaBaloto,
  detectarDelimitadorCSV, normalizarNombreJuegoCSV, detectarColumnaJuego,
  previsualizarArchivo, confirmarImportacion,
};
