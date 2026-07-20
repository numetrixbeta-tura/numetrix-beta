import React, { useState, useEffect } from "react";
import { TIPO, juegoPorId, SIGNOS_CANONICOS, JUEGOS } from "../config/games.js";
import { S } from "../styles/theme.js";
import { obtenerEstadisticas } from "../services/statisticalEngine.js";
import { indiceSimilitudCuatroCifras, indiceSimilitudAstro, indiceSimilitudBaloto, ASTRO_SIMILARITY_WEIGHTS, BALOTO_SIMILARITY_WEIGHTS } from "../services/similarityIndex.js";
import TablaFrecuencia from "../components/TablaFrecuencia.jsx";
import CasillasNumero from "../components/CasillasNumero.jsx";

function PantallaExplorador() {
  const [gameId, setGameId] = useState(JUEGOS[0].id);
  // se guarda junto con el gameId al que corresponde, para nunca renderizar
  // un sub-componente con stats de OTRO juego (causa real del crash: al
  // cambiar de juego, gameId se actualiza antes que stats termine de cargar,
  // y en ese render intermedio los campos no coinciden con el nuevo tipo).
  const [statsCargados, setStatsCargados] = useState({ gameId: null, stats: null });
  const juego = juegoPorId(gameId);
  const cargando = statsCargados.gameId !== gameId;
  const stats = cargando ? null : statsCargados.stats;

  useEffect(() => {
    let cancelado = false;
    obtenerEstadisticas(gameId).then((s) => {
      if (!cancelado) setStatsCargados({ gameId, stats: s });
    });
    return () => { cancelado = true; }; // ignora respuestas fuera de orden si el usuario cambia rápido de juego
  }, [gameId]);

  return (
    <div>
      <div style={S.selectorJuego}>
        {JUEGOS.map((j) => (
          <button key={j.id} onClick={() => setGameId(j.id)} style={{ ...S.chip, ...(gameId === j.id ? S.chipActivo : {}) }}>
            {j.nombre}
          </button>
        ))}
      </div>

      <div style={S.avisoBox}>
        Estadística descriptiva. Ningún dato aquí mide probabilidad futura ni recomienda qué jugar.
      </div>

      {cargando && <p style={S.notaChica}>Calculando…</p>}
      {!cargando && stats && stats.totalSorteos === 0 && (
        <p style={S.notaChica}>Aún no hay histórico cargado para {juego.nombre}. Ve a "Actualizar" para importar o registrar resultados.</p>
      )}
      {!cargando && stats && stats.totalSorteos > 0 && (
        <>
          {juego.tipo === TIPO.CUATRO_CIFRAS && <ExploradorCuatroCifras stats={stats} juego={juego} />}
          {juego.tipo === TIPO.ASTRO && <ExploradorAstro stats={stats} />}
          {juego.tipo === TIPO.BALOTO && <ExploradorBaloto stats={stats} gameId={gameId} />}
        </>
      )}
    </div>
  );
}

function ExploradorCuatroCifras({ stats, juego }) {
  const [combo, setCombo] = useState(["", "", "", ""]);
  const [similitud, setSimilitud] = useState(null);
  const [calculando, setCalculando] = useState(false);

  const [errorCalculo, setErrorCalculo] = useState("");

  const calcular = async () => {
    const n = combo.join("");
    if (n.length !== 4 || combo.some((c) => c === "")) return;
    setCalculando(true);
    setErrorCalculo("");
    try {
      const r = await indiceSimilitudCuatroCifras(juego.id, n);
      setSimilitud(r);
    } catch (e) {
      setErrorCalculo("No se pudo calcular el índice: " + e.message);
    } finally {
      setCalculando(false);
    }
  };

  return (
    <div>
      <p style={S.notaChica}>{stats.totalSorteos} sorteos analizados de {juego.nombre}.</p>

      <div style={S.bloque}>
        <h3 style={S.h3}>Frecuencia por posición</h3>
        <div style={S.gridPosiciones}>
          {(stats.frecuenciaPorPosicion || []).map((pos, i) => (
            <div key={i}>
              <div style={S.notaChica}>Posición {i + 1}</div>
              {pos.slice(0, 4).map(([d, v]) => (
                <div key={d} style={S.miniFila}><span style={S.miniFilaClave}>{d}</span><span style={S.miniFilaValor}>{v}×</span></div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <TablaFrecuencia titulo="Terminaciones de 2 cifras más frecuentes" entradas={stats.terminacion2 || []} />
      <TablaFrecuencia titulo="Terminaciones de 3 cifras más frecuentes" entradas={stats.terminacion3 || []} />

      <div style={S.bloque}>
        <h3 style={S.h3}>Paridad y suma de dígitos</h3>
        <p style={S.notaChica}>Pares: {(stats.paridad || {}).pares ?? 0} · Impares: {(stats.paridad || {}).impares ?? 0}</p>
        <div style={S.filaCasillasWrap}>
          {Object.entries(stats.sumaBuckets || {}).map(([rango, v]) => (
            <div key={rango} style={S.frecItem}><div style={S.frecClave}>{rango}</div><div style={S.frecVeces}>{v}×</div></div>
          ))}
        </div>
      </div>

      <div style={S.bloque}>
        <h3 style={S.h3}>Atraso descriptivo por posición</h3>
        <p style={S.notaChica}>Sorteos transcurridos desde la última aparición observada de cada dígito en cada posición. Es solo historia.</p>
        <div style={S.gridPosiciones}>
          {(stats.atrasoPorPosicion || []).map((pos, i) => (
            <div key={i}>
              <div style={S.notaChica}>Posición {i + 1}</div>
              {pos.slice(0, 3).map((d) => (
                <div key={d.digito} style={S.miniFila}><span style={S.miniFilaClave}>{d.digito}</span><span style={S.miniFilaValor}>{d.sorteosSinAparecer} sorteos</span></div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div style={S.bloque}>
        <h3 style={S.h3}>Índice de Similitud Histórica</h3>
        <p style={S.notaChica}>
          Este índice expresa la posición relativa de similitud estructural de la combinación frente al
          universo de combinaciones posibles, utilizando únicamente características observadas en el
          histórico seleccionado. No representa probabilidad de aparición futura.
        </p>
        <div style={S.jugadaGrupo}>
          <CasillasNumero cantidad={4} valores={combo} setValores={setCombo} />
        </div>
        <button style={{ ...S.btnChico, ...S.espacioControl }} onClick={calcular} disabled={calculando}>
          {calculando ? "Calculando…" : "Calcular índice"}
        </button>
        {errorCalculo && <p style={{ ...S.notaChica, color: "#B14A3D" }}>{errorCalculo}</p>}
        {similitud && (
          <div style={S.espacioResultado}>
            <div style={S.indiceGrande}>ÍNDICE DE SIMILITUD HISTÓRICA: {similitud.score}/100</div>
            <div style={S.filaCasillasWrap}>
              {Object.entries(similitud.componentes).map(([k, v]) => (
                <div key={k} style={S.frecItem}><div style={S.frecClave}>{k}</div><div style={S.frecVeces}>{Math.round(v * 100)}%</div></div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ExploradorAstro({ stats }) {
  const [numero, setNumero] = useState(["", "", "", ""]);
  const [signo, setSigno] = useState(SIGNOS_CANONICOS[0]);
  const [resultado, setResultado] = useState(null);
  const [calculando, setCalculando] = useState(false);

  const [errorCalculo, setErrorCalculo] = useState("");

  const calcular = async () => {
    const n = numero.join("");
    if (n.length !== 4 || numero.some((c) => c === "")) return;
    setCalculando(true);
    setErrorCalculo("");
    try {
      const r = await indiceSimilitudAstro(n, signo);
      setResultado(r);
    } catch (e) {
      setErrorCalculo("No se pudo calcular el índice: " + e.message);
    } finally {
      setCalculando(false);
    }
  };

  return (
    <div>
      <p style={S.notaChica}>{stats.totalSorteos} sorteos analizados.</p>
      <div style={S.bloque}>
        <h3 style={S.h3}>Frecuencia por posición (número)</h3>
        <div style={S.gridPosiciones}>
          {(stats.frecuenciaPorPosicion || []).map((pos, i) => (
            <div key={i}>
              <div style={S.notaChica}>Posición {i + 1}</div>
              {pos.slice(0, 4).map(([d, v]) => (
                <div key={d} style={S.miniFila}><span style={S.miniFilaClave}>{d}</span><span style={S.miniFilaValor}>{v}×</span></div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <TablaFrecuencia titulo="Frecuencia de signos" entradas={stats.frecuenciaSigno || []} />
      <div style={S.bloque}>
        <h3 style={S.h3}>Atraso descriptivo por signo</h3>
        <p style={S.notaChica}>Sorteos transcurridos desde la última aparición observada de cada signo.</p>
        {(stats.atrasoPorSigno || []).slice(0, 6).map((s) => (
          <div key={s.signo} style={S.miniFila}><span style={S.miniFilaClave}>{s.signo}</span><span style={S.miniFilaValor}>{s.sorteosSinAparecer} sorteos</span></div>
        ))}
      </div>

      <div style={S.bloque}>
        <h3 style={S.h3}>Índice de Similitud Histórica — Astro Luna</h3>
        <p style={S.notaChica}>
          Compara por separado el número y el signo con las estructuras observadas en el histórico.
          No mide probabilidad futura y no se utiliza para generar jugadas.
        </p>
        <div style={S.jugadaGrupo}>
          <span style={S.jugadaLabel}>Número</span>
          <CasillasNumero cantidad={4} valores={numero} setValores={setNumero} />
        </div>
        <div style={{ ...S.jugadaGrupo, ...S.espacioControl }}>
          <span style={S.jugadaLabel}>Signo</span>
          <select value={signo} onChange={(e) => setSigno(e.target.value)} style={S.select}>
            {SIGNOS_CANONICOS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <button style={{ ...S.btnChico, ...S.espacioControl }} onClick={calcular} disabled={calculando}>
          {calculando ? "Calculando…" : "Calcular índice"}
        </button>
        {errorCalculo && <p style={{ ...S.notaChica, color: "#B14A3D" }}>{errorCalculo}</p>}
        {resultado && (
          <div style={S.espacioResultado}>
            <div style={S.indiceGrande}>SIMILITUD DEL NÚMERO: {resultado.numberSimilarity}/100</div>
            <div style={S.indiceGrande}>SIMILITUD DEL SIGNO: {resultado.signSimilarityPercentile}/100</div>
            <p style={S.notaChica}>
              {signo}: {resultado.frecuenciaSignoElegido} apariciones históricas. Percentil descriptivo
              de frecuencia: {resultado.signSimilarityPercentile}.
            </p>
            <p style={S.notaChica}>
              El percentil descriptivo del signo compara su frecuencia observada con la frecuencia de
              los demás signos dentro del histórico cargado. No representa probabilidad futura.
            </p>
            <div style={{ ...S.indiceGrande, color: "#9AA5A8" }}>
              SIMILITUD CONJUNTA ({ASTRO_SIMILARITY_WEIGHTS.numberSimilarity * 100}% número + {ASTRO_SIMILARITY_WEIGHTS.signSimilarity * 100}% signo): {resultado.conjunta}/100
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ExploradorBaloto({ stats, gameId }) {
  const [balas, setBalas] = useState(["", "", "", "", ""]);
  const [superBall, setSuperBall] = useState("");
  const [resultado, setResultado] = useState(null);
  const [calculando, setCalculando] = useState(false);
  const [errorEntrada, setErrorEntrada] = useState("");

  const [errorCalculo, setErrorCalculo] = useState("");

  const calcular = async () => {
    setErrorEntrada("");
    setErrorCalculo("");
    const numeros = balas.map((b) => parseInt(b, 10));
    const sb = parseInt(superBall, 10);
    if (numeros.some((n) => isNaN(n) || n < 1 || n > 43)) { setErrorEntrada("Las 5 balotas deben estar entre 1 y 43."); return; }
    if (new Set(numeros).size !== 5) { setErrorEntrada("Las 5 balotas deben ser únicas."); return; }
    if (isNaN(sb) || sb < 1 || sb > 16) { setErrorEntrada("La Superbalota debe estar entre 1 y 16."); return; }
    setCalculando(true);
    try {
      const ordenadas = [...numeros].sort((a, b) => a - b);
      const r = await indiceSimilitudBaloto(gameId, ordenadas, sb);
      setResultado(r);
    } catch (e) {
      setErrorCalculo("No se pudo calcular el índice: " + e.message);
    } finally {
      setCalculando(false);
    }
  };

  return (
    <div>
      <p style={S.notaChica}>{stats.totalSorteos} sorteos analizados.</p>
      <TablaFrecuencia titulo="Frecuencia histórica por balota" entradas={stats.frecuenciaBalota || []} />
      <TablaFrecuencia titulo="Frecuencia histórica de Superbalota" entradas={stats.frecuenciaSuperbalota || []} />
      <div style={S.bloque}>
        <h3 style={S.h3}>Distribución par / impar y suma</h3>
        <p style={S.notaChica}>Pares: {(stats.paridad || {}).pares ?? 0} · Impares: {(stats.paridad || {}).impares ?? 0}</p>
        <p style={S.notaChica}>Suma de las 5 balotas — promedio: {stats.sumaPromedio ?? "—"}, rango observado: {stats.sumaMin ?? "—"}–{stats.sumaMax ?? "—"}</p>
      </div>
      <div style={S.bloque}>
        <h3 style={S.h3}>Distribución por rangos</h3>
        <div style={S.filaCasillasWrap}>
          {Object.entries(stats.rangos || {}).map(([r, v]) => (
            <div key={r} style={S.frecItem}><div style={S.frecClave}>{r}</div><div style={S.frecVeces}>{v}×</div></div>
          ))}
        </div>
      </div>
      <div style={S.bloque}>
        <h3 style={S.h3}>Atraso descriptivo por balota (top 8)</h3>
        {(stats.atrasoPorBalota || []).slice(0, 8).map((b) => (
          <div key={b.balota} style={S.miniFila}><span style={S.miniFilaClave}>Balota {b.balota}</span><span style={S.miniFilaValor}>{b.sorteosSinAparecer} sorteos</span></div>
        ))}
      </div>

      <div style={S.bloque}>
        <h3 style={S.h3}>Índice de Similitud Histórica — {gameId === "baloto_revancha" ? "Baloto Revancha" : "Baloto"}</h3>
        <p style={S.notaChica}>
          Este índice compara la estructura de la combinación con estructuras observadas en el
          histórico. No indica que la combinación tenga mayor probabilidad de resultar ganadora.
        </p>
        <div style={S.jugadaGrupo}>
          <span style={S.jugadaLabel}>5 balotas (1–43)</span>
          <div style={S.filaCasillas}>
            {balas.map((v, i) => (
              <input key={i} value={v} maxLength={2} onChange={(e) => {
                const nuevo = [...balas]; nuevo[i] = e.target.value.replace(/[^0-9]/g, "").slice(0, 2); setBalas(nuevo);
              }} style={{ ...S.casilla, width: 44 }} />
            ))}
          </div>
        </div>
        <div style={{ ...S.jugadaGrupo, ...S.espacioControl }}>
          <span style={S.jugadaLabel}>Superbalota (1–16)</span>
          <input value={superBall} maxLength={2} onChange={(e) => setSuperBall(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))} style={{ ...S.casilla, width: 44, borderColor: "#D9A566" }} />
        </div>
        <button style={{ ...S.btnChico, ...S.espacioControl }} onClick={calcular} disabled={calculando}>
          {calculando ? "Calculando…" : "Calcular índice"}
        </button>
        {errorEntrada && <p style={{ ...S.notaChica, color: "#B14A3D" }}>{errorEntrada}</p>}
        {errorCalculo && <p style={{ ...S.notaChica, color: "#B14A3D" }}>{errorCalculo}</p>}
        {resultado && (
          <div style={S.espacioResultado}>
            <div style={S.indiceGrande}>SIMILITUD ESTRUCTURAL DE BALOTAS: {resultado.mainNumbersSimilarity}/100</div>
            <div style={S.indiceGrande}>SIMILITUD DE SUPERBALOTA: {resultado.superBallSimilarityPercentile}/100</div>
            <p style={S.notaChica}>
              Superbalota {superBall}: {resultado.frecuenciaSuperbalotaElegida} apariciones históricas.
              Percentil descriptivo de frecuencia: {resultado.superBallSimilarityPercentile}.
            </p>
            <p style={S.notaChica}>
              El percentil descriptivo de Superbalota compara su frecuencia observada con las demás
              Superbalotas del histórico seleccionado. No representa probabilidad futura.
            </p>
            <div style={{ ...S.indiceGrande, color: "#9AA5A8" }}>
              SIMILITUD CONJUNTA ({BALOTO_SIMILARITY_WEIGHTS.mainNumbersSimilarity * 100}% balotas + {BALOTO_SIMILARITY_WEIGHTS.superBallSimilarity * 100}% Superbalota): {resultado.conjunta}/100
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default PantallaExplorador;
