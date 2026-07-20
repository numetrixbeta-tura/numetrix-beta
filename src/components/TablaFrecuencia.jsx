import React from "react";
import { S } from "../styles/theme.js";

function TablaFrecuencia({ titulo, entradas, sufijo = "" }) {
  return (
    <div style={S.bloque}>
      <h3 style={S.h3}>{titulo}</h3>
      <div style={S.filaCasillasWrap}>
        {entradas.map(([clave, veces]) => (
          <div key={clave} style={S.frecItem}>
            <div style={S.frecClave}>{clave}{sufijo}</div>
            <div style={S.frecVeces}>{veces}×</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default TablaFrecuencia;
