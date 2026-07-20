import React from "react";
import { S } from "../styles/theme.js";

function CasillasNumero({ cantidad, valores, setValores }) {
  return (
    <div style={S.filaCasillas}>
      {Array.from({ length: cantidad }).map((_, i) => (
        <input
          key={i}
          value={valores[i] || ""}
          maxLength={1}
          onChange={(e) => {
            const nuevo = [...valores];
            nuevo[i] = e.target.value.replace(/[^0-9]/g, "").slice(-1);
            setValores(nuevo);
          }}
          style={S.casilla}
        />
      ))}
    </div>
  );
}

export default CasillasNumero;
