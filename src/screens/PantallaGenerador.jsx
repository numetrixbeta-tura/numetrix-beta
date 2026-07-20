import React, { useState } from "react";
// Generador Aleatorio uniforme — deliberadamente NO importa StatisticalEngine ni SimilarityIndex.
import { JUEGOS, TIPO, juegoPorId, SIGNOS_CANONICOS } from "../config/games.js";
import { S } from "../styles/theme.js";

function PantallaGenerador() {
  const [gameId, setGameId] = useState(JUEGOS[0].id);
  const [resultado, setResultado] = useState(null);
  const juego = juegoPorId(gameId);

  const generar = () => {
    // No consulta HistoricalDataStore, StatisticalEngine ni SimilarityIndex.
    // No se guarda automáticamente como resultado histórico.
    if (juego.tipo === TIPO.CUATRO_CIFRAS) {
      const numero = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
      const serie = String(Math.floor(Math.random() * 1000)).padStart(3, "0");
      setResultado({ texto: `${numero} · Serie ${serie}` });
    } else if (juego.tipo === TIPO.ASTRO) {
      const numero = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
      const signo = SIGNOS_CANONICOS[Math.floor(Math.random() * 12)];
      setResultado({ texto: `${numero} · ${signo}` });
    } else {
      const set = new Set();
      while (set.size < 5) set.add(1 + Math.floor(Math.random() * 43));
      const superBall = 1 + Math.floor(Math.random() * 16);
      setResultado({ texto: `${[...set].sort((a, b) => a - b).join(" - ")} · Superbalota ${superBall}` });
    }
  };

  return (
    <div>
      <div style={S.selectorJuego}>
        {JUEGOS.map((j) => (
          <button key={j.id} onClick={() => { setGameId(j.id); setResultado(null); }} style={{ ...S.chip, ...(gameId === j.id ? S.chipActivo : {}) }}>
            {j.nombre}
          </button>
        ))}
      </div>
      <section style={S.bloque}>
        <p style={S.notaChica}>
          Combinación uniformemente aleatoria para {juego.nombre}. No usa el histórico ni ningún
          puntaje — todas las combinaciones tienen exactamente la misma probabilidad de ser generadas
          aquí.
        </p>
        <button style={S.btnGrande} onClick={generar}>🎲 Generar combinación</button>
        {resultado && <div style={S.resultadoGenerador}>{resultado.texto}</div>}
      </section>
    </div>
  );
}

export default PantallaGenerador;
