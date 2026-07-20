import React, { useState } from "react";
import { IDENTIDAD } from "./config/games.js";
import { S } from "./styles/theme.js";
import PantallaJuegos from "./screens/PantallaJuegos.jsx";
import PantallaExplorador from "./screens/PantallaExplorador.jsx";
import PantallaGenerador from "./screens/PantallaGenerador.jsx";
import PantallaActualizar from "./screens/PantallaActualizar.jsx";
import PantallaAcerca from "./screens/PantallaAcerca.jsx";

const PANTALLAS = [
  { id: "juegos", label: "Juegos" },
  { id: "explorador", label: "Explorador" },
  { id: "generador", label: "Generador" },
  { id: "actualizar", label: "Actualizar" },
  { id: "acerca", label: "Acerca de" },
];

export default function NumetrixApp() {
  const [pantalla, setPantalla] = useState("juegos");

  return (
    <div style={S.app}>
      <header style={S.header}>
        <img src="/assets/logo.png" alt={IDENTIDAD.nombre} style={S.logoHeader} />
        <div style={S.betaTag}>{IDENTIDAD.beta}</div>
      </header>

      <main style={S.main}>
        {pantalla === "juegos" && <PantallaJuegos irA={setPantalla} />}
        {pantalla === "explorador" && <PantallaExplorador />}
        {pantalla === "generador" && <PantallaGenerador />}
        {pantalla === "actualizar" && <PantallaActualizar />}
        {pantalla === "acerca" && <PantallaAcerca />}
      </main>

      <nav style={S.navInferior}>
        {PANTALLAS.map((p) => (
          <button
            key={p.id}
            onClick={() => setPantalla(p.id)}
            style={{ ...S.navBtn, ...(pantalla === p.id ? S.navBtnActivo : {}) }}
          >
            {p.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
