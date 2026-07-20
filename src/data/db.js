// Capa IndexedDB de bajo nivel: apertura de la base, helpers de transacción.
// ejecutarEscrituraDB espera transaction.oncomplete (no solo request.onsuccess) para
// garantizar durabilidad real, y captura request.onerror/transaction.onerror/onabort
// con error.name preservado (ConstraintError, AbortError, etc.).

const DB_NOMBRE = "numetrix_db";
const DB_VERSION = 1;
let dbPromise = null;

function abrirDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NOMBRE, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("results")) {
        const store = db.createObjectStore("results", { keyPath: "id" });
        store.createIndex("gameId", "gameId", { unique: false });
      }
      if (!db.objectStoreNames.contains("datasetMeta")) {
        db.createObjectStore("datasetMeta", { keyPath: "gameId" });
      }
      if (!db.objectStoreNames.contains("eventLog")) {
        const log = db.createObjectStore("eventLog", { keyPath: "id", autoIncrement: true });
        log.createIndex("gameId", "gameId", { unique: false });
        log.createIndex("timestamp", "timestamp", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
function tx(db, storeName, modo) {
  return db.transaction(storeName, modo).objectStore(storeName);
}
function promesa(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
/* ---------- escritura endurecida ----------
   A diferencia de promesa(req) (que solo espera request.onsuccess), esta
   función espera transaction.oncomplete — la única garantía real de que la
   escritura quedó confirmada en IndexedDB — y captura por separado
   request.onerror, transaction.onerror y transaction.onabort, preservando
   error.name (ConstraintError, DataError, DataCloneError, AbortError,
   TransactionInactiveError, etc.) en vez de perderlo en un catch genérico. */
function ejecutarEscrituraDB(db, storeName, operacion) {
  return new Promise((resolve, reject) => {
    let resultado;
    let transaccion;
    try {
      transaccion = db.transaction(storeName, "readwrite");
    } catch (e) {
      reject(Object.assign(new Error(e.message), { name: e.name || "TransactionCreateError" }));
      return;
    }
    const store = transaccion.objectStore(storeName);
    let req;
    try {
      req = operacion(store);
    } catch (e) {
      reject(Object.assign(new Error(e.message), { name: e.name || "RequestCreateError" }));
      return;
    }
    req.onsuccess = () => { resultado = req.result; };
    req.onerror = (ev) => {
      ev.preventDefault && ev.preventDefault(); // evita que además dispare transaction.onerror con menos detalle
      reject(Object.assign(new Error(req.error?.message || "Error de solicitud IndexedDB"), { name: req.error?.name || "IDBRequestError" }));
    };
    transaccion.oncomplete = () => resolve(resultado);
    transaccion.onerror = () => reject(Object.assign(new Error(transaccion.error?.message || "Error de transacción IndexedDB"), { name: transaccion.error?.name || "IDBTransactionError" }));
    transaccion.onabort = () => reject(Object.assign(new Error(transaccion.error?.message || "Transacción abortada"), { name: transaccion.error?.name || "AbortError" }));
  });
}


export { DB_NOMBRE, DB_VERSION, abrirDB, tx, promesa, ejecutarEscrituraDB };
