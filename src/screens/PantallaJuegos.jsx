import React, { useState, useEffect } from "react";
import { IDENTIDAD, JUEGOS } from "../config/games.js";
import { obtenerResultados, obtenerMeta } from "../data/historicalDataStore.js";
import { S } from "../styles/theme.js";

function PantallaJuegos({ irA }) {
  const [datos, setDatos] = useState(null);

  useEffect(() => {
    (async () => {
      const filas = await Promise.all(
        JUEGOS.map(async (j) => {
          const [resultados, meta] = await Promise.all([obtenerResultados(j.id), obtenerMeta(j.id)]);
          return { ...j, cantidad: resultados.length, meta };
        })
      );
      setDatos(filas);
    })();
  }, []);

  return (
    <div>
      <p style={S.parrafo}>{IDENTIDAD.presentacion}</p>
      <div style={S.avisoBox}>{IDENTIDAD.aviso}</div>

      <div style={S.listaJuegos}>
        {(datos || JUEGOS.map((j) => ({ ...j, cantidad: "…", meta: {} }))).map((j) => (
          <div key={j.id} style={S.juegoCard}>
            <div>
              <div style={S.juegoNombre}>{j.nombre}</div>
              <div style={S.juegoMeta}>
                {j.cantidad} registros · versión dataset {j.meta.datasetVersion || 0}
              </div>
            </div>
            <button style={S.btnChico} onClick={() => irA("actualizar")}>Gestionar</button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default PantallaJuegos;
