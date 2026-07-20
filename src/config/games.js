// Identidad de marca y definición de los 9 juegos soportados por NUMETRIX.

const IDENTIDAD = {
  nombre: "NUMETRIX",
  subtitulo: "ANALÍTICA ESTADÍSTICA DEL AZAR",
  beta: "NUMETRIX BETA",
  betaNota: "Los análisis se actualizan a medida que se incorporan nuevos resultados históricos.",
  presentacion:
    "NUMETRIX es una plataforma de exploración y estadística descriptiva aplicada a resultados históricos de loterías y juegos de azar. Permite analizar frecuencias, distribuciones, terminaciones y patrones observados en los datos para comprender y comparar conjuntos históricos de forma visual y transparente.",
  aviso:
    "NUMETRIX no predice resultados futuros ni recomienda números para jugar. Cada sorteo es un evento de azar independiente.",
};

/* =========================================================================
   2. DEFINICIÓN DE JUEGOS
   ========================================================================= */
const TIPO = { CUATRO_CIFRAS: "cuatro_cifras", ASTRO: "astro", BALOTO: "baloto" };

const JUEGOS = [
  { id: "cruzroja", nombre: "Lotería Cruz Roja", tipo: TIPO.CUATRO_CIFRAS, hojaExcel: "CRUZ ROJA" },
  { id: "valle", nombre: "Lotería del Valle", tipo: TIPO.CUATRO_CIFRAS, hojaExcel: "VALLE" },
  { id: "manizales", nombre: "Lotería de Manizales", tipo: TIPO.CUATRO_CIFRAS, hojaExcel: "MANIZALES" },
  { id: "cauca", nombre: "Lotería del Cauca", tipo: TIPO.CUATRO_CIFRAS, hojaExcel: "CAUCA" },
  { id: "boyaca", nombre: "Lotería de Boyacá", tipo: TIPO.CUATRO_CIFRAS, hojaExcel: "BOYACÁ" },
  { id: "bogota", nombre: "Lotería de Bogotá", tipo: TIPO.CUATRO_CIFRAS, hojaExcel: "BOGOTÁ" },
  { id: "astro_luna", nombre: "Astro Luna", tipo: TIPO.ASTRO, hojaExcel: "ASTRO LUNA" },
  { id: "baloto", nombre: "Baloto", tipo: TIPO.BALOTO, hojaExcel: "BALOTO" },
  { id: "baloto_revancha", nombre: "Baloto Revancha", tipo: TIPO.BALOTO, hojaExcel: "BALOTO REVANCHA" },
];
const HOJAS_IGNORADAS = [
  "DASHBOARD ESTADÍSTICO", "RESUMEN", "ANÁLISIS 4 CIFRAS", "AUDITORÍA BALOTO",
  "ANÁLISIS BALOTO", "AUDITORÍA ASTRO", "ANÁLISIS ASTRO", "VALIDACIÓN FUENTE ASTRO",
  "COBERTURA MENSUAL ASTRO", "PENDIENTES ASTRO POR MES", "MOTOR 4 CIFRAS", "MOTOR ASTRO", "MOTOR BALOTO",
];
const juegoPorId = (id) => JUEGOS.find((j) => j.id === id);

const SIGNOS_CANONICOS = ["Aries","Tauro","Géminis","Cáncer","Leo","Virgo","Libra","Escorpión","Sagitario","Capricornio","Acuario","Piscis"];
function normalizarSigno(v) {
  const limpio = String(v || "").trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, ""); // quita tildes para comparar
  const encontrado = SIGNOS_CANONICOS.find(
    (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === limpio
  );
  return encontrado || null;
}

export { IDENTIDAD, TIPO, JUEGOS, HOJAS_IGNORADAS, juegoPorId, SIGNOS_CANONICOS, normalizarSigno };
