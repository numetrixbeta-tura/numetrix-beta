# NUMETRIX

Plataforma de exploración y estadística descriptiva aplicada a resultados históricos de loterías y juegos de azar (Cruz Roja, Valle, Manizales, Cauca, Boyacá, Bogotá, Astro Luna, Baloto y Baloto Revancha).

**NUMETRIX no predice resultados futuros ni recomienda números para jugar. Cada sorteo es un evento de azar independiente.**

## Arquitectura

```
src/
  config/games.js          Identidad de marca + definición de los 9 juegos
  utils/normalize.js       Normalización de cifras, fechas, encabezados, fingerprint
  utils/diagnostics.js     Instrumentación de diagnóstico del flujo de importación
  data/db.js                Capa IndexedDB de bajo nivel (numetrix_db)
  data/eventLog.js          Bitácora de eventos
  data/historicalDataStore.js  CRUD de resultados + datasetVersion por juego
  services/importService.js    XLSX/CSV → vista previa → confirmación consolidada
  services/exportService.js    Exportación a Excel (solo históricos operativos)
  services/backupService.js    Backup/restauración JSON local (REEMPLAZAR/COMBINAR)
  services/statisticalEngine.js  Estadística descriptiva pura por juego
  services/similarityIndex.js    Índice de Similitud Histórica (ECDF/midrank)
  screens/                  Las 5 pantallas de navegación
  components/                Componentes de UI reutilizables
  styles/theme.js            Estilos inline compartidos
  App.jsx, main.jsx          Shell y punto de entrada
```

**Regla de aislamiento preservada de las fases anteriores:** `screens/PantallaGenerador.jsx` (Generador Aleatorio) no importa `services/statisticalEngine.js` ni `services/similarityIndex.js` bajo ninguna circunstancia — genera combinaciones uniformemente aleatorias sin consultar el histórico.

## Instalación y desarrollo local

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`.

## Build de producción

```bash
npm run build
npm run preview   # para probar el build localmente antes de desplegar
```

Genera la carpeta `dist/`.

## Despliegue

**Vercel:** importa el repositorio; detecta Vite automáticamente (o usa el `vercel.json` incluido). Build command: `npm run build`. Output directory: `dist`.

**Netlify:** usa el `netlify.toml` incluido (`npm run build`, publish `dist`), o configúralo igual manualmente en el panel.

## Identidad visual

Los 4 assets oficiales viven en `public/assets/`: `logo.png` (encabezado de la app), `favicon.ico` (multi-resolución 16/32/48), `icon-192.png` e `icon-512.png` (`public/manifest.json`, PWA). Nota: `icon-512.png` conserva un defecto visual de la imagen original (manchas negro/blanco en la parte inferior) — se integró tal cual porque así se solicitó, pero conviene regenerarla.

## Datos

Todos los datos históricos viven en el **IndexedDB del navegador del usuario** (`numetrix_db`), no en un servidor. Cada persona que abra la app en su propio navegador empieza con una base vacía hasta que importa su propio Excel/CSV o restaura un backup — usa la sección "Backup local NUMETRIX" (pantalla Actualizar) para exportar/mover esos datos entre dispositivos o navegadores.

## Pendiente (no incluido en esta migración)

Gráficos avanzados, contador de visitantes con persistencia compartida, y la suite de pruebas empaquetada dentro de la propia app (hasta ahora las pruebas se han corrido externamente con Node + un mock de IndexedDB).
