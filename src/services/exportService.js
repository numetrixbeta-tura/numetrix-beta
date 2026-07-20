// ExportService: exporta SOLO resultados históricos operativos a XLSX (nunca caché,
// índices de similitud, rankings, estadísticas calculadas, eventLog ni datasetMeta).
// Los números de 4 cifras se exportan como string, conservando ceros a la izquierda.
import * as XLSX from "xlsx";
import { TIPO, JUEGOS, juegoPorId } from "../config/games.js";
import { obtenerResultados } from "../data/historicalDataStore.js";
import { porOrdenFecha } from "./statisticalEngine.js";

function filaExportableCuatroCifras(r) {
  // el número ya se guarda como string ("0005") — json_to_sheet lo exporta como celda de texto,
  // sin necesidad de trucos de fórmula, y Excel lo muestra tal cual sin perder los ceros.
  return { FECHA: r.date, "NÚMERO GANADOR": r.number, SERIE: r.series, SORTEO: r.drawNumber || "" };
}
function filaExportableAstro(r) {
  return { FECHA: r.date, NÚMERO: r.number, SIGNO: r.signo, SORTEO: r.drawNumber || "" };
}
function filaExportableBaloto(r) {
  const b = r.mainNumbers || [];
  return { FECHA: r.date, "BALOTA 1": b[0], "BALOTA 2": b[1], "BALOTA 3": b[2], "BALOTA 4": b[3], "BALOTA 5": b[4], SUPERBALOTA: r.superBall, SORTEO: r.drawNumber || "" };
}
function filasExportablesDe(gameId, registros) {
  const juego = juegoPorId(gameId);
  const ordenados = porOrdenFecha(registros);
  if (juego.tipo === TIPO.CUATRO_CIFRAS) return ordenados.map(filaExportableCuatroCifras);
  if (juego.tipo === TIPO.ASTRO) return ordenados.map(filaExportableAstro);
  return ordenados.map(filaExportableBaloto);
}
async function exportarJuegoAExcel(gameId) {
  const registros = await obtenerResultados(gameId);
  const juego = juegoPorId(gameId);
  const wb = XLSX.utils.book_new();
  const hoja = XLSX.utils.json_to_sheet(filasExportablesDe(gameId, registros));
  XLSX.utils.book_append_sheet(wb, hoja, juego.hojaExcel.slice(0, 31));
  return XLSX.write(wb, { bookType: "xlsx", type: "array" });
}
async function exportarTodosLosJuegosAExcel() {
  const wb = XLSX.utils.book_new();
  for (const juego of JUEGOS) {
    const registros = await obtenerResultados(juego.id);
    if (registros.length === 0) continue;
    const hoja = XLSX.utils.json_to_sheet(filasExportablesDe(juego.id, registros));
    XLSX.utils.book_append_sheet(wb, hoja, juego.hojaExcel.slice(0, 31));
  }
  return XLSX.write(wb, { bookType: "xlsx", type: "array" });
}
function descargarArrayBufferComoArchivo(buffer, nombreArchivo, mime) {
  const blob = new Blob([buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nombreArchivo; a.click();
  URL.revokeObjectURL(url);
}

export {
  filasExportablesDe, exportarJuegoAExcel, exportarTodosLosJuegosAExcel,
  descargarArrayBufferComoArchivo,
};
