// Instrumentación de diagnóstico del flujo de importación (etapas, entorno, lectura de archivo).

const ETAPAS_IMPORTACION = [
  "FILE_SELECTED", "FILE_METADATA_READ", "ARRAY_BUFFER_READ", "FINGERPRINT_CALCULATED",
  "XLSX_WORKBOOK_PARSED", "SHEETS_DETECTED", "COMPATIBLE_SHEETS_MAPPED", "ROWS_PARSED",
  "ROWS_NORMALIZED", "ROWS_VALIDATED", "DUPLICATES_CHECKED", "PREVIEW_READY",
  "IMPORT_CONFIRMED", "INDEXEDDB_WRITE_STARTED", "INDEXEDDB_WRITE_COMPLETED",
  "DATASET_VERSION_UPDATED", "EVENT_LOG_WRITTEN", "IMPORT_COMPLETED",
];
function crearReporteDiagnostico() {
  return { etapas: [], metadatosArchivo: null, entornoDetectado: null };
}
function marcarEtapa(reporte, nombre, estado, detalle) {
  reporte.etapas.push({ nombre, estado, detalle: detalle || null, hora: new Date().toISOString() });
}
function detectarEntorno() {
  try {
    const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "no disponible";
    return { userAgent: ua, esAndroid: /Android/i.test(ua), esMovil: /Android|iPhone|iPad|Mobile/i.test(ua) };
  } catch (e) {
    return { userAgent: "no disponible", esAndroid: false, esMovil: false };
  }
}
/* lectura de ArrayBuffer con fallback para entornos donde File.arrayBuffer()
   no esté disponible o falle (algunos WebViews/gestores de archivos Android) */
async function leerArrayBufferConFallback(file) {
  if (typeof file.arrayBuffer === "function") {
    try {
      return await file.arrayBuffer();
    } catch (e) {
      // continúa al fallback en vez de fallar de inmediato
    }
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("FileReader falló sin detalle"));
    reader.readAsArrayBuffer(file);
  });
}
function textoErrorCompleto(e, etapa, file, entorno) {
  return [
    `ETAPA DEL ERROR: ${etapa}`,
    `Nombre técnico: ${e && e.name ? e.name : "desconocido"}`,
    `Mensaje completo: ${e && e.message ? e.message : String(e)}`,
    file ? `Archivo: ${file.name}` : "",
    file ? `Tipo MIME detectado: ${file.type || "(vacío — común en Android con gestores de archivos)"}` : "",
    file ? `Tamaño: ${file.size} bytes` : "",
    entorno ? `Navegador (user agent): ${entorno.userAgent}` : "",
  ].filter(Boolean).join("\n");
}

export {
  ETAPAS_IMPORTACION, crearReporteDiagnostico, marcarEtapa, detectarEntorno,
  leerArrayBufferConFallback, textoErrorCompleto,
};
