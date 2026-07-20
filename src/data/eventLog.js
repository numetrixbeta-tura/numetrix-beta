// Bitácora de eventos: creación, listado por juego.
import { abrirDB, tx, promesa, ejecutarEscrituraDB } from "./db.js";

async function registrarEvento(evento) {
  const db = await abrirDB();
  const registro = { ...evento, timestamp: new Date().toISOString() };
  await ejecutarEscrituraDB(db, "eventLog", (store) => store.add(registro));
}
async function listarEventos(gameId, limite = 50) {
  const db = await abrirDB();
  const todos = await promesa(tx(db, "eventLog", "readonly").getAll());
  return todos
    .filter((e) => !gameId || e.gameId === gameId)
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
    .slice(0, limite);
}

export { registrarEvento, listarEventos };
