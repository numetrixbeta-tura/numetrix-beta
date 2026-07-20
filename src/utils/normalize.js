// Normalización de valores del histórico (cifras, fechas, encabezados, claves lógicas, fingerprint).

function normalizarCifras(valor, longitud) {
  const soloDigitos = String(valor ?? "").trim().replace(/[^0-9]/g, "");
  if (!soloDigitos) return null;
  if (soloDigitos.length > longitud) return null;
  return soloDigitos.padStart(longitud, "0"); // conserva ceros a la izquierda como string
}
function normalizarFecha(valor) {
  let d;
  if (valor instanceof Date) d = valor;
  else if (typeof valor === "number") d = new Date(Math.round((valor - 25569) * 86400 * 1000)); // serial Excel
  else d = new Date(valor);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10); // yyyy-mm-dd
}
function uuid() {
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}
function claveLogica(gameId, date, drawNumber) {
  return drawNumber ? `${gameId}|${date}|${drawNumber}` : `${gameId}|${date}`;
}
/* ---------- FINGERPRINT DEL ARCHIVO ----------
   Preferencia: SHA-256 del contenido binario completo (ArrayBuffer) vía
   crypto.subtle.digest — es contenido, no metadatos: dos archivos con el
   mismo nombre/tamaño pero contenido distinto dan fingerprints distintos.
   FALLBACK (solo si crypto.subtle no está disponible, ej. contexto no
   seguro/HTTP): hash DJB2 sobre nombre+tamaño+longitud del buffer. Esto es
   una degradación conocida y documentada — se marca explícitamente en el
   resultado con `metodo: "fallback-no-criptografico"` para trazabilidad.
   En NINGÚN caso el fingerprint reemplaza la detección de duplicados por
   clave lógica (gameId+date+drawNumber) — son mecanismos independientes:
   el fingerprint es para idempotencia del dataset inicial completo, la
   clave lógica es para no duplicar cada registro individual. */
async function calcularFingerprintArchivo(buffer, file) {
  if (typeof crypto !== "undefined" && crypto.subtle && crypto.subtle.digest) {
    try {
      const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const hex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
      return { fingerprint: `sha256_${hex}`, metodo: "SHA-256" };
    } catch (e) {
      // cae al fallback si digest falla en tiempo de ejecución
    }
  }
  const base = `${file.name}|${file.size}|${buffer.byteLength}`;
  let hash = 0;
  for (let i = 0; i < base.length; i++) hash = (hash * 31 + base.charCodeAt(i)) >>> 0;
  return { fingerprint: `fallback_${hash.toString(16)}`, metodo: "fallback-no-criptografico" };
}

/* ---------- normalización de encabezados del Excel/CSV (tolerante a mayúsculas/tildes) ---------- */
function normalizarClaveHeader(h) {
  return String(h ?? "").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function filaNormalizada(fila) {
  const mapa = {};
  Object.entries(fila).forEach(([k, v]) => { mapa[normalizarClaveHeader(k)] = v; });
  return mapa;
}
function buscarEnFila(mapa, alias) {
  for (const a of alias) {
    const clave = normalizarClaveHeader(a);
    if (mapa[clave] !== undefined && mapa[clave] !== "") return mapa[clave];
  }
  return undefined;
}

export {
  normalizarCifras, normalizarFecha, uuid, claveLogica, calcularFingerprintArchivo,
  normalizarClaveHeader, filaNormalizada, buscarEnFila,
};
