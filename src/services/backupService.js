// BackupService: exporta/restaura un backup JSON local completo (results + datasetMeta +
// eventLog). REEMPLAZAR borra y carga tal cual; COMBINAR respeta la clave lógica de duplicado
// y sube datasetVersion una sola vez por juego afectado, igual que una importación normal.
import { abrirDB, tx, promesa } from "../data/db.js";
import { juegoPorId } from "../config/games.js";
import { obtenerMeta, incrementarVersion, insertarResultado } from "../data/historicalDataStore.js";
import { registrarEvento } from "../data/eventLog.js";

const BACKUP_SCHEMA_VERSION = 1;
async function exportarBackupCompleto() {
  const db = await abrirDB();
  const [results, datasetMeta, eventLog] = await Promise.all([
    promesa(tx(db, "results", "readonly").getAll()),
    promesa(tx(db, "datasetMeta", "readonly").getAll()),
    promesa(tx(db, "eventLog", "readonly").getAll()),
  ]);
  return { schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: new Date().toISOString(), results, datasetMeta, eventLog };
}
function resumenBackup(backup) {
  const juegosIncluidos = [...new Set((backup.results || []).map((r) => r.gameId))];
  return {
    exportedAt: backup.exportedAt, schemaVersion: backup.schemaVersion,
    cantidadResultados: (backup.results || []).length, cantidadEventos: (backup.eventLog || []).length,
    juegosIncluidos: juegosIncluidos.map((gid) => (juegoPorId(gid) || { nombre: gid }).nombre),
  };
}
/* REEMPLAZAR: borra los 3 stores y carga el backup tal cual — requiere doble
   confirmación en la UI antes de llamar esta función.
   COMBINAR: inserta cada resultado del backup respetando la clave lógica de
   duplicado (gameId+date+drawNumber) — no duplica nada que ya exista, sea
   del backup o del histórico actual. datasetVersion de cada juego afectado
   se incrementa UNA vez al final de la combinación (igual que una
   importación normal), no una vez por registro. */
async function restaurarBackup(backup, modo) {
  const db = await abrirDB();
  if (modo === "reemplazar") {
    await new Promise((resolve, reject) => { const r = tx(db, "results", "readwrite").clear(); r.onsuccess = resolve; r.onerror = () => reject(r.error); });
    await new Promise((resolve, reject) => { const r = tx(db, "datasetMeta", "readwrite").clear(); r.onsuccess = resolve; r.onerror = () => reject(r.error); });
    await new Promise((resolve, reject) => { const r = tx(db, "eventLog", "readwrite").clear(); r.onsuccess = resolve; r.onerror = () => reject(r.error); });
    for (const r of backup.results || []) await promesa(tx(db, "results", "readwrite").put(r));
    for (const m of backup.datasetMeta || []) await promesa(tx(db, "datasetMeta", "readwrite").put(m));
    for (const e of backup.eventLog || []) await promesa(tx(db, "eventLog", "readwrite").add(e));
    await registrarEvento({ eventType: "RESULT_CREATED", gameId: null, sourceType: "backup-restore", description: `Backup restaurado en modo REEMPLAZAR (${(backup.results || []).length} resultados)` });
    return { modo: "reemplazar", resultadosRestaurados: (backup.results || []).length };
  }

  // COMBINAR
  const porJuego = {};
  (backup.results || []).forEach((r) => { (porJuego[r.gameId] = porJuego[r.gameId] || []).push(r); });
  const gamesAffected = [];
  let totalInsertados = 0;
  for (const [gameId, registros] of Object.entries(porJuego)) {
    const versionAntes = (await obtenerMeta(gameId)).datasetVersion || 0;
    let insertados = 0;
    for (const r of registros) {
      const { id, sourceType, sourceName, createdAt, updatedAt, ...datos } = r;
      const res = await insertarResultado(datos, { sourceType: "backup-restore", sourceName: "Backup NUMETRIX", silencioso: true });
      if (res.ok) insertados++;
    }
    if (insertados > 0) {
      const nuevaVersion = await incrementarVersion(gameId);
      gamesAffected.push({ gameId, insertedRows: insertados, previousDatasetVersion: versionAntes, newDatasetVersion: nuevaVersion });
      totalInsertados += insertados;
    }
  }
  await registrarEvento({ eventType: "RESULT_CREATED", gameId: null, sourceType: "backup-restore", description: `Backup combinado con datos locales: ${totalInsertados} resultados nuevos`, gamesAffected });
  return { modo: "combinar", resultadosRestaurados: totalInsertados, gamesAffected };
}

export { BACKUP_SCHEMA_VERSION, exportarBackupCompleto, resumenBackup, restaurarBackup };
