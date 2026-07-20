import React, { useState, useEffect, useCallback, useRef } from "react";
import { TIPO, JUEGOS, juegoPorId } from "../config/games.js";
import { S } from "../styles/theme.js";
import {
  crearReporteDiagnostico, marcarEtapa, detectarEntorno,
  leerArrayBufferConFallback, textoErrorCompleto,
} from "../utils/diagnostics.js";
import { previsualizarArchivo, confirmarImportacion } from "../services/importService.js";
import { obtenerResultados, eliminarResultado } from "../data/historicalDataStore.js";
import { listarEventos } from "../data/eventLog.js";
import { exportarJuegoAExcel, exportarTodosLosJuegosAExcel, descargarArrayBufferComoArchivo } from "../services/exportService.js";
import { exportarBackupCompleto, resumenBackup, restaurarBackup } from "../services/backupService.js";

function PantallaActualizar() {
  const [gameId, setGameId] = useState(JUEGOS[0].id);
  const [resultados, setResultados] = useState([]);
  const [confirmarBorrado, setConfirmarBorrado] = useState(null);
  const [bitacora, setBitacora] = useState([]);
  const [previa, setPrevia] = useState(null);
  const [archivoActual, setArchivoActual] = useState(null); // se conserva para reintentar con gameId manual en CSV
  const [gameIdParaCSV, setGameIdParaCSV] = useState(JUEGOS[0].id);
  const [cargandoArchivo, setCargandoArchivo] = useState(false);
  const [mensajeImport, setMensajeImport] = useState("");
  const [resultadoConfirmado, setResultadoConfirmado] = useState(null);
  const [diagnostico, setDiagnostico] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const [nombreSeleccionado, setNombreSeleccionado] = useState("");
  const [verTodosErrores, setVerTodosErrores] = useState({});
  const [backupPreview, setBackupPreview] = useState(null);
  const [confirmarReemplazo, setConfirmarReemplazo] = useState(false);
  const [mensajeBackup, setMensajeBackup] = useState("");
  const inputArchivo = useRef(null);
  const inputBackup = useRef(null);

  const juego = juegoPorId(gameId);

  const recargar = useCallback(async () => {
    const [res, log] = await Promise.all([obtenerResultados(gameId), listarEventos(gameId, 15)]);
    setResultados(res.sort((a, b) => (b.date || "").localeCompare(a.date || "")));
    setBitacora(log);
  }, [gameId]);

  useEffect(() => { recargar(); }, [recargar]);

  const procesarArchivo = async (file, gameIdManual) => {
    setCargandoArchivo(true);
    setMensajeImport("");
    setResultadoConfirmado(null);
    const reporte = crearReporteDiagnostico();
    try {
      const resultado = await previsualizarArchivo(file, reporte, gameIdManual);
      setPrevia(resultado);
      setDiagnostico(reporte);
      if (!resultado.requiereSeleccionManualJuego) setArchivoActual(null);
    } catch (err) {
      const entorno = reporte.entornoDetectado || detectarEntorno();
      setMensajeImport(textoErrorCompleto(err, err.etapaNumetrix || "DESCONOCIDA", file, entorno));
      setDiagnostico(err.reporte || reporte);
    } finally {
      setCargandoArchivo(false);
    }
  };

  const manejarArchivo = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setNombreSeleccionado(file.name);
    setArchivoActual(file);
    setPrevia(null);
    setDiagnostico(null);
    await procesarArchivo(file);
    e.target.value = "";
  };

  const confirmarConGameIdManual = async () => {
    if (!archivoActual) return;
    await procesarArchivo(archivoActual, gameIdParaCSV);
  };

  const [importando, setImportando] = useState(false);

  const confirmarTodaLaImportacion = async () => {
    if (!previa) return;
    setMensajeImport("");
    setImportando(true);
    const reporte = diagnostico || crearReporteDiagnostico();
    marcarEtapa(reporte, "IMPORT_BUTTON_CLICKED", "PASS", "clic registrado");
    marcarEtapa(reporte, "IMPORT_HANDLER_ENTERED", "PASS", "confirmarTodaLaImportacion(preview, reporte)");
    try {
      if (!previa) { marcarEtapa(reporte, "IMPORT_PREVIEW_FOUND", "FAIL", "no hay vista previa en estado"); throw new Error("No hay vista previa disponible"); }
      marcarEtapa(reporte, "IMPORT_PREVIEW_FOUND", "PASS", `${previa.porJuego.length} juegos en la vista previa (estado React, no DOM)`);
      marcarEtapa(reporte, "IMPORT_VALID_ROWS_RESOLVED", "PASS",
        previa.porJuego.map((j) => `${j.gameId}: ${j.validas.length} registros`).join(", "));
      const r = await confirmarImportacion(previa, reporte); // internamente marca INDEXEDDB_*, DATASET_VERSION_*, EVENT_LOG_*, IMPORT_COMPLETED
      setResultadoConfirmado(r);
      setDiagnostico({ ...reporte });
      marcarEtapa(reporte, "UI_REFRESH_STARTED", "PASS", "recargar() -> obtenerResultados + listarEventos");
      await recargar();
      marcarEtapa(reporte, "UI_REFRESH_COMPLETED", "PASS", `Registros de ${juego.nombre} actualizados en pantalla`);
      setDiagnostico({ ...reporte });
    } catch (err) {
      const entorno = reporte.entornoDetectado || detectarEntorno();
      setMensajeImport("NO SE PUDO COMPLETAR LA IMPORTACIÓN\n\n" + textoErrorCompleto(err, err.etapaNumetrix || "DESCONOCIDA", null, entorno));
      setDiagnostico({ ...reporte });
      // la vista previa se conserva (no se limpia `previa`) para que puedas reintentar sin re-seleccionar el archivo
    } finally {
      setImportando(false);
    }
  };

  const cancelarImportacion = () => {
    // no se llama confirmarImportacion: no se inserta nada, no cambia datasetVersion,
    // no se registra XLSX_IMPORTED/CSV_IMPORTED — previsualizarArchivo nunca escribió nada
    setPrevia(null);
    setDiagnostico(null);
    setNombreSeleccionado("");
    setArchivoActual(null);
  };

  const copiarDiagnostico = async () => {
    if (!diagnostico) return;
    const texto = [
      "=== DIAGNÓSTICO DE IMPORTACIÓN NUMETRIX ===",
      diagnostico.metadatosArchivo ? `Archivo: ${diagnostico.metadatosArchivo.nombre}` : "",
      diagnostico.metadatosArchivo ? `Tipo MIME: ${diagnostico.metadatosArchivo.tipoMIME}` : "",
      diagnostico.metadatosArchivo ? `Tamaño: ${diagnostico.metadatosArchivo.tamañoBytes} bytes` : "",
      diagnostico.entornoDetectado ? `User agent: ${diagnostico.entornoDetectado.userAgent}` : "",
      "",
      ...diagnostico.etapas.map((e) => `${e.nombre} — ${e.estado}${e.detalle ? `\n  ${e.detalle}` : ""}`),
      mensajeImport ? `\n${mensajeImport}` : "",
    ].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch (e) {
      setMensajeImport("No se pudo copiar automáticamente. Texto del diagnóstico:\n\n" + texto);
    }
  };

  const eliminar = async (id) => {
    await eliminarResultado(id, gameId);
    setConfirmarBorrado(null);
    recargar();
  };

  const exportarJuegoActual = async () => {
    const buffer = await exportarJuegoAExcel(gameId);
    descargarArrayBufferComoArchivo(buffer, `numetrix-${gameId}.xlsx`, "application/octet-stream");
  };
  const exportarTodo = async () => {
    const buffer = await exportarTodosLosJuegosAExcel();
    descargarArrayBufferComoArchivo(buffer, "numetrix-todos-los-juegos.xlsx", "application/octet-stream");
  };
  const exportarBackup = async () => {
    const backup = await exportarBackupCompleto();
    const texto = JSON.stringify(backup);
    descargarArrayBufferComoArchivo(new TextEncoder().encode(texto), `numetrix-backup-${backup.exportedAt.slice(0, 10)}.json`, "application/json");
  };
  const manejarArchivoBackup = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setMensajeBackup("");
    try {
      const texto = new TextDecoder("utf-8").decode(await leerArrayBufferConFallback(file));
      const backup = JSON.parse(texto);
      if (!backup.schemaVersion || !Array.isArray(backup.results)) throw new Error("El archivo no tiene el formato de backup NUMETRIX esperado.");
      setBackupPreview(backup);
      setConfirmarReemplazo(false);
    } catch (err) {
      setMensajeBackup("No se pudo leer el backup: " + err.message);
    }
    e.target.value = "";
  };
  const ejecutarRestauracion = async (modo) => {
    if (modo === "reemplazar" && !confirmarReemplazo) { setConfirmarReemplazo(true); return; }
    const r = await restaurarBackup(backupPreview, modo);
    setMensajeBackup(modo === "reemplazar"
      ? `Datos locales reemplazados: ${r.resultadosRestaurados} resultados cargados.`
      : `Combinado con datos locales: ${r.resultadosRestaurados} resultados nuevos insertados.`);
    setBackupPreview(null);
    setConfirmarReemplazo(false);
    recargar();
  };

  return (
    <div>
      <div style={S.selectorJuego}>
        {JUEGOS.map((j) => (
          <button key={j.id} onClick={() => setGameId(j.id)} style={{ ...S.chip, ...(gameId === j.id ? S.chipActivo : {}) }}>
            {j.nombre}
          </button>
        ))}
      </div>

      <section style={S.bloque}>
        <h3 style={S.h3}>Importar archivo histórico (XLSX / CSV)</h3>
        <p style={S.notaChica}>
          Selecciona el archivo desde tu dispositivo. Se muestra una vista previa antes de guardar
          nada — no se inserta ningún registro hasta que presiones "Importar registros válidos".
          CSV acepta coma, punto y coma o tabulación como separador, detectado automáticamente.
        </p>
        <label htmlFor="numetrix-file-input" style={S.btnGrande}>📂 Seleccionar archivo</label>
        <input
          id="numetrix-file-input"
          type="file"
          accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
          ref={inputArchivo}
          onChange={manejarArchivo}
          style={S.inputArchivoOculto}
        />
        <p style={S.notaChica}>{nombreSeleccionado ? `Seleccionado: ${nombreSeleccionado}` : "Sin archivo seleccionado."}</p>
        {cargandoArchivo && <p style={S.notaChica}>Leyendo archivo…</p>}
        {mensajeImport && <pre style={S.errorPre}>{mensajeImport}</pre>}

        {previa && previa.requiereSeleccionManualJuego && (
          <div style={S.previewCard}>
            <p style={S.notaChica}>
              Este CSV no tiene columna JUEGO/LOTERÍA y contiene {previa.totalFilasCSV} filas. Selecciona
              a qué juego pertenecen todas las filas del archivo antes de continuar:
            </p>
            <select value={gameIdParaCSV} onChange={(e) => setGameIdParaCSV(e.target.value)} style={S.select}>
              {JUEGOS.map((j) => <option key={j.id} value={j.id}>{j.nombre}</option>)}
            </select>
            <button style={{ ...S.btnChico, marginTop: 10 }} onClick={confirmarConGameIdManual}>Continuar con este juego</button>
          </div>
        )}

        {diagnostico && (
          <div style={S.diagnosticoBox}>
            <div style={S.diagnosticoHeader}>
              <h3 style={{ ...S.h3, margin: 0 }}>DIAGNÓSTICO DE IMPORTACIÓN</h3>
              <button style={S.btnMini} onClick={copiarDiagnostico}>{copiado ? "Copiado ✓" : "Copiar diagnóstico"}</button>
            </div>
            {diagnostico.metadatosArchivo && (
              <p style={S.notaChica}>{diagnostico.metadatosArchivo.nombre} · {diagnostico.metadatosArchivo.tipoMIME} · {diagnostico.metadatosArchivo.tamañoBytes} bytes</p>
            )}
            <div style={S.etapasLista}>
              {diagnostico.etapas.map((e, i) => (
                <div key={i} style={S.etapaLinea}>
                  <span style={{ color: e.estado === "PASS" ? "#2E7D5B" : "#B14A3D" }}>{e.nombre} — {e.estado}</span>
                  {e.detalle && <div style={S.etapaDetalle}>{e.detalle}</div>}
                </div>
              ))}
            </div>
          </div>
        )}

        {previa && !previa.requiereSeleccionManualJuego && (
          <div style={{ marginTop: 14 }}>
            <div style={S.previewCard}>
              <div style={S.juegoNombre}>ARCHIVO SELECCIONADO</div>
              <p style={S.notaChica}>
                Nombre: {previa.fileName}<br />
                Fingerprint: {previa.fingerprint} ({previa.metodoFingerprint})<br />
                Hojas compatibles detectadas: {previa.hojasCompatibles.join(", ") || "ninguna"}<br />
                Hojas ignoradas: {previa.hojasIgnoradasPresentes.join(", ") || "ninguna"}<br />
                Total de filas encontradas: {previa.resumenGlobal.totalFilas} · Registros válidos: {previa.resumenGlobal.validas} ·{" "}
                Duplicados histórico: {previa.resumenGlobal.duplicadosHistorico} · Duplicados en archivo: {previa.resumenGlobal.duplicadosArchivo} ·{" "}
                Errores: {previa.resumenGlobal.errores}
              </p>
            </div>

            {previa.porJuego.map((item) => (
              <div key={item.gameId} style={S.previewCard}>
                <div style={S.juegoNombre}>{item.nombre.toUpperCase()}</div>
                {item.omitirPorIdentica ? (
                  <p style={S.notaChica}>Dataset inicial idéntico ya importado antes — se omite.</p>
                ) : (
                  <>
                    <p style={S.notaChica}>
                      {item.validas.length} válidos · {item.duplicadosHistorico} duplicados en histórico ·{" "}
                      {item.duplicadosArchivo} duplicados dentro del archivo · {item.errores.length} errores
                      {item.esImportacionInicial ? " · será dataset inicial" : ""}
                    </p>
                    {item.errores.length > 0 && (
                      <div>
                        {(verTodosErrores[item.gameId] ? item.errores : item.errores.slice(0, 20)).map((e, i) => (
                          <div key={i} style={S.errorLinea}>Fila {e.fila} — {e.nombre}<br />{e.motivo}</div>
                        ))}
                        {item.errores.length > 20 && !verTodosErrores[item.gameId] && (
                          <button style={S.btnMini} onClick={() => setVerTodosErrores((v) => ({ ...v, [item.gameId]: true }))}>
                            VER TODOS LOS ERRORES ({item.errores.length})
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}

            {!resultadoConfirmado ? (
              <div style={S.filaBotones}>
                <button
                  type="button"
                  style={S.btnGrande}
                  onClick={confirmarTodaLaImportacion}
                  disabled={previa.resumenGlobal.validas === 0 || importando}
                >
                  {previa.resumenGlobal.validas === 0
                    ? "SIN NUEVOS REGISTROS PARA IMPORTAR"
                    : importando
                    ? `IMPORTANDO ${previa.resumenGlobal.validas} REGISTROS…`
                    : `IMPORTAR ${previa.resumenGlobal.validas} REGISTROS VÁLIDOS`}
                </button>
                <button type="button" style={S.btnMini} onClick={cancelarImportacion} disabled={importando}>CANCELAR IMPORTACIÓN</button>
              </div>
            ) : (
              <div>
                <p style={S.okTexto}>{resultadoConfirmado.totalInsertadas} RESULTADOS IMPORTADOS</p>
                {resultadoConfirmado.gamesAffected.map((g) => (
                  <p key={g.gameId} style={S.okTexto}>
                    {juegoPorId(g.gameId).nombre}: {g.insertedRows} resultados importados correctamente (v{g.previousDatasetVersion}→v{g.newDatasetVersion}).
                  </p>
                ))}
                {resultadoConfirmado.gamesAffected.length === 0 && <p style={S.notaChica}>Ningún juego tenía registros nuevos para insertar.</p>}
              </div>
            )}
          </div>
        )}
      </section>

      <section style={S.bloque}>
        <h3 style={S.h3}>Registros de {juego.nombre} ({resultados.length})</h3>
        {resultados.length === 0 && <p style={S.notaChica}>Sin registros todavía.</p>}
        <div style={S.tablaScroll}>
          {resultados.map((r) => (
            <div key={r.id} style={S.filaResultado}>
              <span style={S.filaFecha}>{r.date}</span>
              <span style={S.filaValor}>{descripcionValor(juego, r)}</span>
              <span style={S.filaFuente}>{r.sourceType}</span>
              {confirmarBorrado === r.id ? (
                <span style={S.confirmBox}>
                  ¿Eliminar? esto afecta el análisis descriptivo del juego.
                  <button style={S.btnMini} onClick={() => eliminar(r.id)}>Sí, eliminar</button>
                  <button style={S.btnMini} onClick={() => setConfirmarBorrado(null)}>Cancelar</button>
                </span>
              ) : (
                <button style={S.btnMini} onClick={() => setConfirmarBorrado(r.id)}>Eliminar</button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section style={S.bloque}>
        <h3 style={S.h3}>Bitácora reciente — {juego.nombre}</h3>
        {bitacora.length === 0 && <p style={S.notaChica}>Sin eventos todavía.</p>}
        {bitacora.map((e) => (
          <div key={e.id} style={S.logLinea}>
            <span style={S.logFecha}>{new Date(e.timestamp).toLocaleString("es-CO")}</span>
            <span style={S.logTipo}>{e.eventType}</span>
            <span>{e.description}</span>
          </div>
        ))}
      </section>

      <section style={S.bloque}>
        <h3 style={S.h3}>Exportar</h3>
        <p style={S.notaChica}>Solo resultados históricos operativos — nunca caché, índices de similitud, rankings, estadísticas calculadas, bitácora ni metadatos internos.</p>
        <div style={S.filaBotones}>
          <button style={S.btnChico} onClick={exportarJuegoActual}>Exportar {juego.nombre}</button>
          <button style={S.btnChico} onClick={exportarTodo}>Exportar todos los juegos</button>
        </div>
      </section>

      <section style={S.bloque}>
        <h3 style={S.h3}>Backup local NUMETRIX</h3>
        <p style={S.notaChica}>
          Los datos viven solo en este navegador/dispositivo (IndexedDB) — este backup los guarda en un
          archivo JSON que puedes conservar o mover a otro dispositivo.
        </p>
        <div style={S.filaBotones}>
          <button style={S.btnChico} onClick={exportarBackup}>EXPORTAR BACKUP NUMETRIX</button>
          <label htmlFor="numetrix-backup-input" style={S.btnChico}>IMPORTAR BACKUP NUMETRIX</label>
          <input id="numetrix-backup-input" type="file" accept=".json,application/json" ref={inputBackup} onChange={manejarArchivoBackup} style={S.inputArchivoOculto} />
        </div>
        {mensajeBackup && <p style={S.notaChica}>{mensajeBackup}</p>}
        {backupPreview && (
          <div style={S.previewCard}>
            {(() => { const r = resumenBackup(backupPreview); return (
              <p style={S.notaChica}>
                Fecha del backup: {r.exportedAt}<br />
                Versión de esquema: {r.schemaVersion}<br />
                Resultados: {r.cantidadResultados} · Eventos: {r.cantidadEventos}<br />
                Juegos incluidos: {r.juegosIncluidos.join(", ") || "ninguno"}
              </p>
            ); })()}
            <div style={S.filaBotones}>
              <button style={S.btnMini} onClick={() => ejecutarRestauracion("combinar")}>COMBINAR CON DATOS LOCALES</button>
              <button style={{ ...S.btnMini, borderColor: "#B14A3D", color: "#B14A3D" }} onClick={() => ejecutarRestauracion("reemplazar")}>
                {confirmarReemplazo ? "CONFIRMAR REEMPLAZO (irreversible)" : "REEMPLAZAR DATOS LOCALES"}
              </button>
              {confirmarReemplazo && <button style={S.btnMini} onClick={() => setConfirmarReemplazo(false)}>Cancelar</button>}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function descripcionValor(juego, r) {
  if (juego.tipo === TIPO.CUATRO_CIFRAS) return `${r.number} · Serie ${r.series}`;
  if (juego.tipo === TIPO.ASTRO) return `${r.number} · ${r.signo}`;
  return `${(r.mainNumbers || []).join("-")} · SB ${r.superBall}`;
}

export default PantallaActualizar;
