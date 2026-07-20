// HistoricalDataStore: CRUD de resultados históricos, control de duplicados por clave lógica,
// datasetVersion por juego. Toda escritura pasa por ejecutarEscrituraDB (transaction.oncomplete).
import { abrirDB, tx, promesa, ejecutarEscrituraDB } from "./db.js";
import { registrarEvento } from "./eventLog.js";
import { uuid, claveLogica } from "../utils/normalize.js";

async function obtenerMeta(gameId) {
  const db = await abrirDB();
  const meta = await promesa(tx(db, "datasetMeta", "readonly").get(gameId));
  return meta || { gameId, datasetVersion: 0, initialDatasetImportedAt: null, initialDatasetFingerprint: null };
}
async function guardarMeta(meta) {
  const db = await abrirDB();
  await ejecutarEscrituraDB(db, "datasetMeta", (store) => store.put(meta));
}
async function incrementarVersion(gameId) {
  const meta = await obtenerMeta(gameId);
  const nuevo = { ...meta, gameId, datasetVersion: (meta.datasetVersion || 0) + 1 };
  await guardarMeta(nuevo);
  return nuevo.datasetVersion;
}
async function obtenerResultados(gameId) {
  const db = await abrirDB();
  const idx = tx(db, "results", "readonly").index("gameId");
  return promesa(idx.getAll(gameId));
}
async function existeDuplicado(gameId, date, drawNumber) {
  const existentes = await obtenerResultados(gameId);
  const clave = claveLogica(gameId, date, drawNumber);
  return existentes.some((r) => claveLogica(gameId, r.date, r.drawNumber) === clave);
}
async function insertarResultado(record, { sourceType, sourceName, silencioso = false } = {}) {
  if (await existeDuplicado(record.gameId, record.date, record.drawNumber)) {
    return { ok: false, motivo: "duplicado" };
  }
  const db = await abrirDB();
  const ahora = new Date().toISOString();
  const completo = { id: uuid(), ...record, sourceType, sourceName, createdAt: ahora, updatedAt: ahora };
  await ejecutarEscrituraDB(db, "results", (store) => store.add(completo));
  if (!silencioso) {
    const version = await incrementarVersion(record.gameId);
    await registrarEvento({
      eventType: "RESULT_CREATED",
      gameId: record.gameId,
      recordId: completo.id,
      sourceType,
      description: `Resultado creado (dataset v${version})`,
    });
  }
  return { ok: true, record: completo };
}
async function editarResultado(id, gameId, cambios) {
  const db = await abrirDB();
  const store = tx(db, "results", "readwrite");
  const actual = await promesa(store.get(id));
  if (!actual) return { ok: false, motivo: "no_existe" };
  const actualizado = { ...actual, ...cambios, updatedAt: new Date().toISOString() };
  await promesa(tx(db, "results", "readwrite").put(actualizado));
  const version = await incrementarVersion(gameId);
  await registrarEvento({
    eventType: "RESULT_UPDATED",
    gameId,
    recordId: id,
    sourceType: actualizado.sourceType,
    description: `Resultado editado (dataset v${version})`,
  });
  return { ok: true };
}
async function eliminarResultado(id, gameId) {
  const db = await abrirDB();
  await promesa(tx(db, "results", "readwrite").delete(id));
  const version = await incrementarVersion(gameId);
  await registrarEvento({
    eventType: "RESULT_DELETED",
    gameId,
    recordId: id,
    sourceType: "manual",
    description: `Resultado eliminado (dataset v${version})`,
  });
}

export {
  obtenerMeta, guardarMeta, incrementarVersion, obtenerResultados,
  existeDuplicado, insertarResultado, editarResultado, eliminarResultado,
};
