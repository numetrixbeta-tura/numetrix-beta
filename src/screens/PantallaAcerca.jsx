import React from "react";
import { IDENTIDAD } from "../config/games.js";
import { S } from "../styles/theme.js";
import { ASTRO_SIMILARITY_WEIGHTS, BALOTO_SIMILARITY_WEIGHTS, BALOTO_CALIBRATION_SAMPLE_SIZE, BALOTO_CALIBRATION_SEED } from "../services/similarityIndex.js";

function PantallaAcerca() {
  return (
    <section style={S.bloque}>
      <h3 style={S.h3}>¿Qué es NUMETRIX?</h3>
      <p style={S.parrafo}>{IDENTIDAD.presentacion}</p>
      <div style={S.avisoBox}>{IDENTIDAD.aviso}</div>
      <p style={S.notaChica}>{IDENTIDAD.betaNota}</p>
      <p style={S.notaChica}>
        Nota metodológica: cuando un dataset histórico no trae número de sorteo, la detección de
        duplicados usa juego + fecha como clave lógica (en vez de juego + fecha + sorteo), lo cual es
        una limitación conocida documentada aquí.
      </p>
      <h3 style={{ ...S.h3, marginTop: 18 }}>Metodología del Índice de Similitud Histórica</h3>
      <p style={S.notaChica}>
        Los tres índices (cuatro cifras, Astro Luna, Baloto/Revancha) usan el mismo método de
        normalización: <strong>ECDF/midrank</strong>. Se probaron tres modelos con datos reales antes de
        elegirlo — un factor lineal comprimía el índice hacia valores altos (media 71-76 sobre las 6
        loterías, mínimo nunca bajo ~34) y un percentile-rank simple sesgaba los grupos de candidatos
        empatados hacia el techo de su grupo. El midrank asigna a cada grupo empatado su posición
        promedio dentro de la población, sin ese sesgo y sin depender del orden en que se recorren los
        candidatos: mediana≈50, P25≈25, P75≈75 en las seis loterías tradicionales probadas.
      </p>
      <div style={S.avisoBox}>
        ÍNDICE DE SIMILITUD HISTÓRICA — Este índice expresa la posición relativa de similitud
        estructural de la combinación frente al universo de combinaciones posibles, utilizando
        únicamente características observadas en el histórico seleccionado. No representa probabilidad
        de aparición futura.
      </div>
      <p style={S.notaChica}>
        <strong>Cuatro cifras</strong> (Cruz Roja, Valle, Manizales, Cauca, Boyacá, Bogotá): midrank del
        promedio de 5 componentes (terminación de 2 y 3 cifras, paridad, rango de suma de dígitos,
        coocurrencia de dígitos adyacentes) sobre los 10.000 candidatos posibles.
      </p>
      <p style={S.notaChica}>
        <strong>Astro Luna</strong>: <code>numberSimilarity</code> es el midrank de 6 componentes
        (incluye el patrón de repetición por multiplicidad ABCD/AABC/AABB/AAAB/AAAA) sobre los 10.000
        candidatos. <code>signSimilarityPercentile</code> es el midrank de la frecuencia del signo
        elegido dentro de las frecuencias de los 12 signos (no se combina la frecuencia cruda
        directamente porque su escala no es comparable con la del número). Se combinan como{" "}
        {ASTRO_SIMILARITY_WEIGHTS.numberSimilarity * 100}% número + {ASTRO_SIMILARITY_WEIGHTS.signSimilarity * 100}% signo.
      </p>
      <p style={S.notaChica}>
        <strong>Baloto / Baloto Revancha</strong>: <code>mainNumbersSimilarity</code> es el midrank de 5
        componentes estructurales (par/impar, distribución por rangos, pares consecutivos, coocurrencia
        de los 10 pares no ordenados, estructura de separaciones/gaps), calculado contra una muestra
        determinista de {BALOTO_CALIBRATION_SAMPLE_SIZE.toLocaleString("es-CO")} combinaciones válidas
        (semilla fija {BALOTO_CALIBRATION_SEED}, reproducible). <code>superBallSimilarityPercentile</code>{" "}
        es el midrank de la frecuencia de la Superbalota elegida dentro de las frecuencias de las 16
        Superbalotas posibles. Se combinan como{" "}
        {BALOTO_SIMILARITY_WEIGHTS.mainNumbersSimilarity * 100}% balotas + {BALOTO_SIMILARITY_WEIGHTS.superBallSimilarity * 100}% Superbalota.
        Baloto y Baloto Revancha usan siempre históricos separados.
      </p>
      <div style={S.avisoBox}>
        Ningún Índice de Similitud Histórica es consultado por el Generador Aleatorio, y ninguno mide
        probabilidad futura. Todos son estadística descriptiva sobre el histórico cargado.
      </div>
    </section>
  );
}

export default PantallaAcerca;
