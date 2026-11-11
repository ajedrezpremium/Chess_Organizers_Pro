# Auditoría de la capa cliente (frontend) — Chess Organizers Pro

**Fecha:** 2026-11-10 · **Método:** auditoría estática sobre `client/**` **más verificación contra la producción real** (curl + navegador headless + AST propio con `acorn-jsx`).
**Alcance:** `client/src/**`, `client/index.html`, `client/public/**`, `client/vite.config.js`, `vercel.json`, y lo que el navegador recibe de los despliegues.
**IDs:** `CF-xx` para todos los hallazgos de esta auditoría, sin solaparse con `F-xx` de [`_detalle_backend_rutas.md`](_detalle_backend_rutas.md) ni con los numerados de [`_detalle_infra.md`](_detalle_infra.md). `CF-01`…`CF-11` y `CF-16`…`CF-30` salen del código (secciones 2-5); `CF-31`…`CF-44` salen de ejecutar contra producción o de verificar contra el artefacto desplegado (sección 6). Los `CF-34`…`CF-37`, `CF-41`, `CF-42` y `CF-43` se desarrollan también en la sección 3 porque son código confirmado por la ejecución. **No hay `CF-12`…`CF-15`**: eran duplicados de `CF-31`…`CF-41` y se retiraron al renumerar.
**Total:** 40 hallazgos únicos — 26 de código + 14 verificados en producción, de los cuales 7 (`CF-34`…`CF-37`, `CF-41`, `CF-42`, `CF-43`) están también desarrollados en el cuerpo. Por severidad: **8 CRÍTICO · 11 ALTO · 14 MEDIO · 7 BAJO**. Contado sobre los encabezados `###` y las viñetas de la sección 6, deduplicando por ID — no desde las cabeceras.

---

## 0. Correcciones a las premisas de partida

Cuatro supuestos razonables sobre un proyecto así **no se sostienen** contra el código:

- **El ChatBot no tiene XSS.** Su renderizador de markdown (`client/src/components/ChatBot.jsx:64-80`) construye nodos React (`<strong>`, `<em>`) con regex; nunca pasa HTML crudo. El único `dangerouslySetInnerHTML` del cliente es `client/src/pages/Newsletters.jsx:73`, alimentado por una literal de i18n (`client/src/i18n/es.js:475`), sin datos de usuario.
- **No hay secretos en el bundle.** El único `import.meta.env` usado es `VITE_API_URL`. grep de `sk-` / `api_key` / `secret` / `bearer` en `client/src` = 0 coincidencias.
- **i18n está completa.** Diff programático de claves: `es = en = fr = de = pt = 861`; solo `pt` tiene 1 extra (`playersTab.fideSearchLabel`). El problema real no son las traducciones sino **quién las usa**: 11 páginas no importan `useI18n` (CF-04).
- **El service worker no sirve HTML obsoleto.** Las navegaciones son *network-first* (`client/public/sw.js:121-124`). Sus peligros son otros: cachear respuestas autenticadas (CF-08) y recargar sin aviso (CF-09).
- **Los `<Link>` de las páginas públicas sí emiten `href` reales** — solo hay 7 `onClick={() => navigate()}` y todos están en rutas privadas. La premisa "el crawler no ve enlaces internos" es falsa; lo que no ve es **contenido**, porque el HTML llega vacío (CF-03 / CF-32).

---

## 1. Hallado de cabecera: hay DOS sitios en producción y no son el mismo código

Este hallazgo condiciona toda la auditoría previa y toda decisión de mejora. Verificado con DNS, ETags y bundles:

| | `www.chessorganizers.com` | `chess-organizers-pro.vercel.app` |
|---|---|---|
| Index servido | 9.979 B, SEO completo (title, description, OG, canonical, JSON-LD) | 806 B, sin ninguna meta |
| ETag del index | `ffeff44f…` | `75cbf960…` |
| Chunk principal | `index-CbJw2gqu.js` | `index-DYC_crqD.js` ← el de este repo |
| Backend que consume | **Firebase/Firestore** | `/api` serverless de este repo |
| Headers de seguridad | CSP (solo `Report-Only`), XFO, nosniff, Referrer/Permissions-Policy | ninguno de esos; HSTS sí |
| `/robots.txt`, `/sitemap.xml` | existen (sitemap con 7 URLs) | devuelven **200 con HTML del SPA** (soft-404) |
|(`/health`) | HTML del SPA → no hay API en ese proyecto | `{"status":"ok","msg":"no-db"}` — literal hardcodeado, la base **sí** está conectada (ver CF-34/CF-36) |

Y un tercer dominio que **no existe**: `chessorganizers.pro` y `www.chessorganizers.pro` son `NXDOMAIN` en 8.8.8.8, 8.8.4.4 y 1.1.1.1 a la vez, así que la hipótesis de "dos clusters DNS de Aruba sirviendo registros distintos" (ver memoria `reference-aruba-dns-two-clusters`) queda descartada para este nombre.

**Consecuencia operativa — RESUELTA el 2026-11-10:** el sitio canónico es **`https://chess-organizers-pro.vercel.app/`**, servido desde este repo. `www.chessorganizers.com` (proyecto Firebase) queda fuera del objetivo de trabajo.

Dos efectos inmediatos sobre el plan:

- **Abarata P5.** Los `og:url` y el `canonical` hardcodeados a `chess-organizers-pro.vercel.app` (`Landing.jsx:62-64`, `PublicTournament.jsx:86`, `PublicOrganizerProfile.jsx:45`, `PublicPlayerProfile.jsx:40`) **ya apuntan al dominio correcto**: CF-17 deja de ser urgente y lo que queda en CF-35 es trabajo de pre-render y canonical por ruta, no de reescritura de URLs.
- **Abre una pregunta nueva.** El tráfico y el SEO reales de la marca viven hoy en www. Con el objetivo puesto en *.vercel.app hay que decidir qué se hace con ese proyecto (redirigir 301 a vercel.app, jubilarlo, o mantenerlo como marketing site aparte), porque mientras ambos existan con contenido distinto los buscadores verán dos "Chess Organizers" que no concuerdan.

---

## 2. CRÍTICO

### CF-01 · CRÍTICO · ✅ **ARREGLADO (`e417129`) y DESPLEGADO con el lote P3 (2026-11-11)** · `client/src/pages/PublicTournament.jsx:80` — `<Helmet>` usado sin importar: la página pública que se comparte revienta
- **Evidencia:** los imports son `react`, `react-router-dom`, `api`, `i18n`, `QRCode`, `OfflineIndicator`, `LiveStreamEmbed` (`PublicTournament.jsx:1-7`). No hay `react-helmet-async`. El AST con alcance propio recorre los 98 archivos de `client/src` y este es **el único JSX indefinido del repo entero**:
  ```
  pages/PublicTournament.jsx → Helmet @ línea 80
  ```
  Confirmado también en el build: `client/dist/assets/PublicTournament-Gk213f3I.js` emite `e.jsxs(Helmet, …)` sin definir el identificador.
- **Impacto:** `/public/tournament/:id` — la URL que un organizador comparte por WhatsApp/X y la única que Google debería indexar de un torneo — lanza `ReferenceError: Helmet is not defined` y cae en el `ErrorBoundary` en cuanto carga el torneo.
- **Arreglo:** `import { Helmet } from 'react-helmet-async';`. Una línea.
- **Por qué no se ve hoy:** no hay ni un torneo indexable en el despliegue canónico — `GET /public/tournaments` → `{"tournaments":[],"total":"0"}` medido seis veces seguidas (2026-11-10), y `/public/organizers` → `[]`. El listado público se renderiza vacío y el `<Helmet>` de la página de detalle **nunca se monta**. Es un crasher latente que se activa con el primer torneo real que alguien abra.
- **Prueba A/B en el artefacto (2026-11-11), y por qué es concluyente sin necesitar un torneo:** un identificador usado sin importar es un **global libre**, y el minificador no lo renombra porque no hay declaración que renombrar. El chunk que sirve producción hoy (`PublicTournament-BdkwePQD.js`, 35.865 B) lo deja escrito:
  ```
  import{l as H,h as v,r as m,c as _,j as e,b as C}from"./index-BMVRDY00.js";
  … return e.jsxs(e.Fragment,{children:[e.jsxs(Helmet,{children:[e.jsxs("title",…
  ```
  Sin `Helmet` en la lista de imports → `ReferenceError` en cuanto se monta la rama. El chunk local ya corregido (`PublicTournament-CrJmED7o.js`, 35.867 B) importa el binding y lo usa renombrado:
  ```
  import{l as I,h as v,r as m,c as _,j as e,b as C,H as W}from"./index-CPHxMikL.js";
  … return e.jsxs(e.Fragment,{children:[e.jsxs(W,{children:[e.jsxs("title",…
  ```
  Contador de literales `Helmet` sin renombrar: **1 en el roto, 0 en el corregido**. Barrido de los 98 archivos: ningún otro usa `<Helmet` sin importarlo.
- **Verificado en vivo (2026-11-11) sin fila en la base.** La rama del `<Helmet>` solo se evalúa con un torneo que carga (`PublicTournament.jsx:65`: si `tournament` es `null` queda en el spinner; con error pinta el `notFound` de la 54), así que se montó el árbol de verdad interceptando `window.fetch` en la pestaña del despliegue canónico y navegando por cliente a `/public/tournament/777` con un fixture de 4 endpoints (`/777`, `/777/players`, `/777/rounds?`, `/777/standings?`). Resultado: **cero errores en consola, el borde de excepción no aparece**, y el `<head>` queda con `meta[name=description]` = `Torneo P3 de prueba — Madrid ES | Sistema: dutch | 9 rondas`, `meta[property=og:title]` = `Torneo P3 de prueba — Chess Organizers Pro` y `meta[property=og:url]` = `…/public/tournament/777`. Esas tres etiquetas **solo** las escribe `react-helmet-async` desde `PublicTournament.jsx:81-89`; el `index.html` servido no las contiene dinámicamente, así que su presencia es la prueba directa de que `<Helmet>` se monta y de que sin el import la rama habría reventado. La pestaña se recargó después para devolver `fetch` a su estado real.
- **Arreglado el 2026-11-11:** el import añadido en `e417129`, desplegado dentro del lote P3, y probado en el chunk servido (idéntico byte a byte al build local) y en el DOM vivo con el fixture.

### CF-02 · CRÍTICO · ✅ **ARREGLADO y DESPLEGADO (`e28f957`, lote P3 2026-11-11)** · `client/src/pages/PublicTournamentsList.jsx:132` — `t` de i18n ensombrecida → `TypeError: t is not a function`
- **Evidencia:**
  ```js
  {tournaments.map((t) => (            // línea 132 — t = torneo
    …
    </span>{t.status === 'active' ? t('nav.live') : t('nav.finished')}</span>   // 143
    <span>{t('tournament.roundsCount', { n: t.n_rounds })}</span>               // 147
    {t.player_count > 0 && <span>{t('tournament.playerCount', { n: t.player_count })}</span>}  // 150
  ```
- **Impacto:** `/public` (el listado que alimenta el funnel público) se cae en cuanto hay ≥1 torneo.
- **Arreglo:** renombrar el parámetro a `(tr)`.

### CF-07 · CRÍTICO · ✅ **ARREGLADO y DESPLEGADO (2 de 7 en `dc50baf`, los 5 restantes en `e28f957`, lote P3 2026-11-11)** · el mismo bug de `t` ensombrecida está en 7 archivos más (patrón, no anécdota)
- **Método:** AST con `acorn-jsx` + pila de ámbitos, filtrando llamadas `t('…')` cuyo identificador `t` está ensombrecido por un parámetro de función. Sin falsos positivos: `buildFAQ(t)` de ChatBot y el `.map((t) =>` de los tabs de `PublicTournament.jsx:214` **no** llaman `t(...)` dentro, funcionan bien.
- **Evidencia (archivo:línea del map → líneas que crashean):**
  | Archivo | map | crashea en |
  |---|---|---|
  | `pages/PublicTournamentsList.jsx` | 132 | 143, 147, 150 |
  | `pages/PublicPlayerProfile.jsx` | 87 | 95, 103 |
  | `pages/ArbiterTournamentsList.jsx` | 41 | 49, 53 |
  | `pages/PlayerDashboard.jsx` | 85 | 95, 115-118 |
  | `pages/DashboardPro.jsx` | 90 | 102, 103, 104 |
  | `components/Discover/LiveBar.jsx` | 20 | 27, 36, 40, 41, 44, 45 |
  | `components/Discover/UpcomingPanel.jsx` | 20 | 25, 31, 33, 37, 38 |
- **Impacto — y aquí va una corrección importante (2026-11-11), porque escribí "todos latentes" y no es verdad.** Hay dos tiers:
  - **Latentes (necesitan filas en la BD):** `PublicTournamentsList` (132), `PublicPlayerProfile` (87), `ArbiterTournamentsList` (41), `PlayerDashboard` (85), `DashboardPro` (90) — todos iteran catálogos que hoy están vacíos (CF-34), así que el `.map` no entra en el cuerpo y el bug no se manifiesta.
  - **ACTIVOS HOY, sin datos y sin tocar nada:** `components/Discover/LiveBar.jsx:20` y `components/Discover/UpcomingPanel.jsx:20`. Su `items` **nunca es vacío**: `client/src/hooks/useDiscover.js:7` inicializa el estado con `LIVE_SEED`/`UPCOMING_SEED` (`client/src/data/chessSources.js:49`, que arranca con el mismo objeto `feat-olympiad-2026-open`), y además `api/_src/services/discover.js:89-90` mezcla siempre los `FEATURED_EVENTS` del backend, así que la rama API tampoco devuelve nunca una lista vacía. El `.map` entra en el cuerpo en el **primer render** y `t('dp.dpLiveNowBadge')` (LiveBar:36) invoca un objeto.
  - **Ruta afectada:** `/app/dashboard-pro` (`App.jsx:134`, con `DashboardPro` lazy en la 68; LiveBar/UpcomingPanel montados en `DashboardPro.jsx:118-119`). No hace falta estar registrado ni que exista un solo torneo: basta con abrir la URL autenticado. La página cae al `ErrorBoundary`.
  - **Verificado en el bundle desplegado, no solo en el fuente:** el chunk inicial que sirve producción hoy (`client/dist/assets/index-DYC_crqD.js`, el mismo hash que figura en §1) contiene a la vez la literal `Samarkand` del seed y la clave `dpLiveNowBadge`. O sea, el seed viaja en el chunk ya cargado, y al hacer lazy de `DashboardPro` el crash es inmediato.
- **Arreglo:** renombrar los parámetros y **añadir ESLint con `no-shadow` sobre `t` y `no-undef`** al pipeline (ver CF-30: hoy no hay linter en el repo, `.github/workflows/` está excluido por `.gitignore:15`; infra #37). Prioridad: LiveBar y UpcomingPanel van **antes** que los latentes, porque esos dos se pueden reproducir hoy en producción con una cuenta recién creada.
- **Estado (2026-11-11): los 7 sitios cerrados.** `dc50baf` hizo `LiveBar`/`UpcomingPanel` y `e28f957` los cinco restantes (`PublicTournamentsList:132`, `PublicPlayerProfile:87`, `ArbiterTournamentsList:41`, `PlayerDashboard:85`, `DashboardPro:90`), con el mismo rename a `(tr)`; el diff son 49 líneas cambiadas y ninguna añadida ni quitada.
- **Verificación con control positivo, esta vez sobre el árbol completo** (no sobre el bundle, porque estos cuerpos son JSX y el minificador los renombra igualmente): un escáner AST con `@babel/parser` que busca callbacks de iteración (`map`, `flatMap`, `filter`, `reduce`, `some`, `every`, `find`, `sort`…) cuyo **primer parámetro se llama `t`** y cuyo cuerpo invoca `t('…')`, resolviendo el enlace más interno para no contar ámbitos re-ensombrecidos por debajo. Sobre los 7 archivos en `dc50baf^`: **7 sitios** (y las mismas líneas que en la tabla de arriba, lo que cruza la verificación con el método original de `acorn-jsx`). Sobre `client/src` al completo, 116 archivos `.js/.jsx`: **0**. El barrido ampliado a todos los métodos de iteración no encontró ninguno fuera de la lista original.
- **Queda abierto:** el render real de esas cinco páginas sigue dependiendo de P0-b (hacen falta torneos en la base para que el `.map` entre en el cuerpo), y CF-30 sigue sin linter — el escáner es de esta sesión, no del pipeline.

### CF-03 · CRÍTICO · `client/index.html` + `vercel.json:65` — cero contenido indexable y cero robots/sitemap en este repo
- **Evidencia:** el HTML servido por `chess-organizers-pro.vercel.app` son 806 B: `<title>Chess Organizers Pro</title>` + `<div id="root"></div>` vacío. Sin `description`, OG, `canonical`, JSON-LD ni `<noscript>`. `find` de `robots.txt` / `sitemap.xml` en el repo = 0, y el rewrite catch-all
  ```json
  { "source": "/(.*)", "destination": "/index.html" }
  ```
  hace que `/robots.txt` responda **200 con HTML**. `og:image` apunta a `https://chess-organizers-pro.vercel.app/og-image.png` (`pages/Landing.jsx:63`) y **ese archivo no existe** en `client/public/`. Cero `application/ld+json` en todo `client/src`.
- **Impacto:** el directorio público no captura ni un visitor orgánico desde este despliegue; los scrapers sociales comparten tarjetas sin imagen ni descripción.
- **Arreglo:** pre-render/SSG de las 6 páginas públicas + `public/robots.txt` + `sitemap.xml` dinámico (función `/sitemap.xml` sobre `/public/tournaments`) + `og-image.png` + JSON-LD `SportsEvent`/`ProfilePage`. **Dependencia:** backend F-18 publica borradores con `status != 'pending'`; si se indexa antes de arreglarlo, se filtran `draft`.

---

## 3. ALTO

### CF-04 · ALTO · `client/src/pages/Landing.jsx` — 100 % en español hardcoded, con prueba social fabricada
- `Landing` no importa `useI18n` ni renderiza `<LangSwitcher/>`. Sin i18n están además: `DirectoryPage`, `EnlacesPage`, `EventPage`, `LegalPage`, `SearchPage`, `EmbedTournament`, `LeagueDetailPage`, `NotificationsPage`, `ScannerPage`.
- `FEATURED_TOURNAMENTS` (`Landing.jsx:25-32`) son torneos inventados presentados como *"Eventos internacionales organizados con Chess Organizers Pro"* (`Landing.jsx:165`), y los contadores `end={24}/{500}/{100}` (`Landing.jsx:143-151`) son literales que contradicen `api.public.stats()`.
- **Impacto:** FR/DE/PT/EN aterrizan en una landing en español (el producto declara 5 idiomas) y el claim de prueba social es falso — riesgo comercial y de confianza, además de ser el tipo de cosa que un competidor puede señalar.
- **Arreglo:** pasar los textos a i18n, y o bien quitar el bloque demo o etiquetarlo como ejemplo.

### CF-05 · ALTO · `client/src/api/client.js:29-42` — un fallo de programación se reporta como "guardado"
```js
if (err.status === undefined || err.status === 503) {
  if (method !== 'GET') { await addToQueue(...); return { ok: true, queued: true, ... }; }
}
```
Un `TypeError` (hacer `res.json()` sobre HTML, variable indefinida) llega aquí y la UI muestra éxito de una mutación que **nunca ocurrió**. No hay `timeout` ni `AbortController` en ninguna petición del cliente (grep = 0).
- **Nota de producción:** esto es exactamente lo que produce el fallo silencioso cuando un rewrite de API devuelve HTML (CF-31, CF-06).

### CF-06 · ALTO · `vercel.json` — faltan los rewrites `/groups/(.*)` y `/team_members/(.*)`
- `api/_src/index.js:100,115` monta `groupRoutes` y `teamRoutes` (ambas sobre `/`); el cliente los llama en `api/client.js:131,140-141`. Al no estar reescritos, caen en `/(.*)→/index.html`, el `fetch` responde **200**, y `request()` devuelve el HTML como string (`client.js:27-28`).
- **Medido el 2026-11-11 contra el host canónico:** `/groups/1`, `/team_members/1`, `/robots.txt` y `/sitemap.xml` → `200 text/html; charset=utf-8` con `x-vercel-cache: HIT` y `Accept-Ranges: bytes` (fichero estático; la función nunca corrió), mientras `/health` y `/discover` → `application/json`. El agujero es la lista de rewrites, no el enrutador.
- **Y el intento estaba hecho:** `API_PREFIXES` (`api/_src/index.js:106`) **sí incluye** `'/groups/'` y `'/team_members/'`, así que el guard de SPA de las líneas 108-113 ya las protege *dentro* de Express. Es decir, el backend está preparado y quien no las conoce es `vercel.json` — la petición muere antes de llegar. Lo mismo le pasa a `/health/warm` (ver CF-41).
- **Impacto:** editar secciones de torneo y quitar miembros del equipo fallan **solo en producción, sin mensaje de error**.
- **Arreglo:** añadir ambos rewrites (y `/health/warm`). Ver infra #33 (configs de despliegue contradictorias: existe un `client/vercel.json` propio con solo el catch-all) y **CF-42 antes de dar por bueno el fix**: el mismo síntoma tiene una segunda causa dentro de Express que no se arregla en `vercel.json`.

### CF-08 · ALTO · `client/public/sw.js:4,18,108` + `client/src/context/AuthContext.jsx:32-35` — datos de un usuario leakageados al siguiente en el mismo portátil
- `AUTH_API_PREFIXES` incluye `/tournaments/`, `/players/`, `/arbiters/`, `/membership/`, `/notifications/`, `/api-keys/`, `/webhooks/`, y `shouldCache()` devuelve `true` también para peticiones autenticadas; se guardan en `API_CACHE` vía `networkFirst`.
- `logout()` solo hace `setToken(null); setUser(null)`. En `client/src` **no existe** `CLEAR_CACHE`, `caches.delete` ni `indexedDB.deleteDatabase` (grep = 0), aunque el SW sí escucha el mensaje (`sw.js:200-203`).
- **Impacto:** en un portátil compartido de torneo, el siguiente usuario lee desde caché los torneos, inscritos y emails del anterior mientras está offline. Contrapartidas de backend: F-10, F-17, F-49.
- **Arreglo:** no cachear prefijos autenticados; en `logout()` postear `CLEAR_CACHE` y borrar IndexedDB.

### CF-09 · ALTO · `client/src/main.jsx:15-27` — un despliegue tira el trabajo sin guardar de un árbitro
- `SKIP_WAITING` automático + `controllerchange → window.location.reload()` sin comprobar si hay edición en curso. `TournamentDetail.jsx` (1639 líneas) es un formulario largo sin autoguardado visible.
- `components/SWUpdatePrompt.jsx` es **código muerto**: escucha `window.addEventListener('sw-update')` (línea 12) y nadie hace `dispatchEvent` (grep = 0). El aviso elegante existe en el repo pero nunca se dispara; manda el reload brutal.
- **Arreglo:** quitar el auto-`SKIP_WAITING`, despachar el evento desde `main.jsx` y activar el prompt ya escrito.

### CF-10 · ALTO · primera carga: 5 idiomas + ChatBot van en el chunk bloqueante (y el corpus de las Leyes FIDE **no**, ver corrección)
- `client/src/i18n/context.jsx:2-6` importa `es/en/fr/de/pt` de forma estática (165 KB de fuente) y `App.jsx:8` importa `ChatBot.jsx` (821 líneas) sin `lazy()`. Verificado en el bundle: `dist/assets/index-DYC_crqD.js` contiene `Einstellungen`, `Tournoi` y `chat.greeting` a la vez. ~~y el corpus de las Leyes FIDE~~ — **eso último era falso**, ver la corrección dos bullets más abajo.
- **487 KB crudo / 150 KB gzip** de JS inicial, más 77 KB de CSS → ~163 KB gzip en el camino crítico. `vite.config.js` no define `build.rollupOptions.manualChunks`.
- **Corrección (2026-11-11, al borrar CF-28):** el tercer elemento de esta fila —el corpus de las Leyes FIDE— **nunca estuvo en el chunk bloqueante**. Buscando sus cadenas distintivas en los artefactos (`Aprobadas por la Asamblea General FIDE`, `E012023`, `Conocimiento Base para el`) el resultado es **0 coincidencias con y sin el corpus en el árbol**: lo único que contiene el bundle es la frase de una FAQ del ChatBot, «Leyes FIDE 2023 vigentes desde el 01/01/2023», que es lo que hizo creer que el fichero de 27 KB entraba. `data/fide-laws-2023.js` solo lo importaba `ArbiterAssistant`, que nadie montaba. El presupuesto de CF-10 es, por tanto, 27 KB de fuente **menos** de lo que decía esta fila: quedan los 5 locales y el ChatBot.
- **Arreglo:** `lazy()` del ChatBot, `import()` dinámico del locale activo, `manualChunks` para i18n.

### CF-11 · ALTO · ✅ **CERRADA (`87147e9`, desplegada y medida 2026-11-11)** · `client/src/pages/TournamentDetail.jsx:9` → chunk de 1,47 MB (430 KB gzip)
- `utils/exportUtils.js:1-4` importa estáticamente `jspdf`, `jspdf-autotable`, `exceljs`, `file-saver`; en `dist/assets/TournamentDetail-T0Y6rw2R.js` aparecen `jsPDF`×12, `autoTable`×4, `exceljs`×2, `XLSX`×4 y `html2canvas`. Todo se descarga al **abrir** el torneo, no al pulsar "Exportar". (`recharts` sí quedó separado: `BarChart-*.js`, 381 KB/114 KB gzip.)
- **Arreglo:** `const { exportStandingsPDF } = await import('../utils/exportUtils.js')` dentro del `onClick`.

**Cierre y medición.** Dos cosas, y conviene separarlas porque la primera no era el plan original:
1. **CF-46 ya había vaciado media librería** sin querer: `exceljs` y `file-saver` estaban importados **y no se usaban** (`Workbook`/`saveAs`); al limpiarlos en `b1ca029` salen del grafo completo y entra `xlsx`, que es lo que el código realmente invocaba 42 veces.
2. El import pasa a `await import('../utils/exportUtils.js')` dentro del `ExportMenu`, con un helper `exportAs(name, ...args)` que resuelve la función por nombre y cae en `toast.error` si el chunk no llega. Las 17 opciones del menú usan el helper.

Resultado en `client/dist`: `TournamentDetail-*.js` de **1,47 MB a 82.086 B (17.212 B gzip)** y `exportUtils-*.js` convertido en un chunk **bajo demanda de 729.190 B (235.312 B gzip)**. Verificado en el host canónico comparando los hashes de contenido servidos con el build local. Nota honesta sobre el presupuesto de CF-10: su arreglo **no** baja el chunk inicial — sigue en 488.530 B crudos / 151.011 B gzip, los mismos ~487 KB / ~150 KB de la medición original, porque mover peso de una ruta ya diferida no toca el crítico: en el crítico siguen los 5 locales y el ChatBot (y **solo** eso — el corpus de las Leyes FIDE nunca entró, ver la corrección en CF-10). La otra mitad de la palanca 4 sigue viva.

### CF-35 · ALTO · canonical canibalizado — en www, que tras P0-a queda fuera del objetivo; lo que sí aplica a este repo es la segunda línea
- En `www.chessorganizers.com`, **todas las rutas** llevan `<link rel="canonical" href="https://www.chessorganizers.com/">` en el HTML inicial → `/pricing`, `/directory`, `/search` jamás posicionan. El `sitemap.xml` real tiene 7 URLs (`/`, `/kings-chess-events`, `/help`, `/contact`, `/privacy`, `/terms`, `/cookies`) y **no incluye** las páginas comerciales. **No es trabajo de este repo** (P0-a): en `*.vercel.app` el fallo equivalente es que **solo `Landing.jsx:64` emite canonical** — ver CF-17.
- Lo que **sí** es de este repo: `react-helmet-async` **no limpia** el `title` al desmontar, así que navegando desde Landing, `/public` hereda el título y la descripción de la landing.

### CF-37 · ALTO · CORS y headers imposibilitan consumos cruzados entre los dos despliegues
- `Access-Control-Allow-Origin: *` en el **documento HTML** de www.
- El API de `chess-organizers-pro.vercel.app` devuelve **eco de su propio origin** (`https://chess-organizers-pro.vercel.app`) aunque el navegador envíe `Origin: https://www.chessorganizers.com` → **tras P0-a esto deja de romper el sitio canónico** (SPA y API comparten origin, así que no hay CORS que negociar). Solo revive si se decide incrustar el API de este repo en páginas de www, o si P4 deja de servir ambos desde el mismo host.
- Ver backend F-21 y la config `cors.origin` (`api/_src/config.js:90`, default `'*'`). **El riesgo real sigue siendo el default `'*'`**: con credenciales, un origin reflejado es peor que uno fijo.

### CF-36 · ALTO · `/health` miente — y su mentira tiene nombre concreto
- `api/_src/index.js:41-42`:
  ```js
  app.get('/health', (req,res) => { res.end(JSON.stringify({ status:'ok', msg:'no-db' })); });
  app.get('/health/readiness', (req,res) => { res.end(JSON.stringify({ status:'ready', msg:'no-db' })); });
  ```
  Son literales **hardcodeados**: no abren conexión, no consultan Supabase. Confirma infra #30 ("healthchecks que no comprueban nada").
- **El caso es más grave que un healthcheck perezoso:** el despliegue **sí tiene base de datos funcionando** (ver CF-34: `users`, `tournaments` y el router de newsletter responden con datos reales). Es decir, `no-db` es **un literal erróneo que describe al revés el estado del sistema**. Quien lea ese `msg` en un monitor concluirá que hay que conectar la base cuando lo que falta son datos; y si la base se cayera de verdad, seguiría respondiendo `status:'ok'`.
- **Arreglo:** una consulta real (`SELECT 1` + `COUNT(*) FROM tournaments`) con `status` derivado del resultado, y `msg` eliminado o sustituido por la referencia de proyecto. **Nota:** ese arreglo ya está escrito en `/health/warm` (`api/_src/index.js:43-52`) — solo hay que reescribir esa ruta y usarla (ver CF-41). El trabajo real es borrar los dos literales de las líneas 41-42, no implementar la comprobación.

### CF-41 · BAJO · el cron de calentamiento no calienta nada — y la corrección invalida mi propia afirmación de CF-40
- **Evidencia:** `vercel.json:5` declara `{ "path": "/health/warm", "schedule": "0 0 * * *" }`, pero la lista de rewrites solo tiene `/health` (`vercel.json:21`) y `/health/readiness` (`vercel.json:22`). **No hay rewrite para `/health/warm`**, así que cae en el catch-all `/(.*)→/index.html` (`vercel.json:65`). Medido:
  ```
  /health            200 application/json
  /health/readiness  200 application/json
  /health/warm       200 text/html; charset=utf-8   ← el cron pide la SPA
  ```
- **Y lo peor:** la ruta **sí existe en el código y sí hace lo correcto** — `api/_src/index.js:43-52` importa el módulo de BD, ejecuta `SELECT 1` y responde `{status:'warm', db:'connected'|'error'}`. Es exactamente el healthcheck real que CF-36 pide, **ya escrito y ya ignorado por la config**. El cron diario descarga 806 bytes de HTML y nunca invoca la función.
- **Corrección 1 a esta auditoría (el mecanismo):** escribí en CF-40 "cold start de 5,85 s: `vercel.json:5` calienta una vez al día, cifra ridícula". El mecanismo es aún más tonto que eso: **no calienta nunca**.
- **Corrección 2 (la atribución, medida el 2026-11-11):** los 5,85 s **no son del host canónico** — son de `www.chessorganizers.com/api/v1/health` (`Cannot GET /v1/health`, es decir, el arranque de *otro* proyecto). Repetido contra `chess-organizers-pro.vercel.app` con 45 s de inactividad previa entre muestras: `/health` 0,36 s en frío y 0,29 s en caliente; `/health/readiness` 0,37 / 0,30. **Aquí no se reproduce cold start con ese reposo**, así que no puedo afirmarlo ni negarlo en frío largo; lo que sí queda medido es que `/health/warm` sigue devolviendo `text/html` (200, 0,21 s), es decir, el cron compra HTML también hoy. La palanca de CF-41 sigue intacta; el argumento de "ahorrar 5,85 s" no.
- **Arreglo:** añadir `{ "source": "/health/warm", "destination": "/api/index.js" }` y subir la frecuencia del cron. Con esto, `db:'error'` deja de ser código muerto y pasa a ser una señal real.

### CF-42 · MEDIO · hay **dos** formas distintas de devolver "200 con HTML" y solo una se arregla en `vercel.json`
- **El discriminador (medido el 2026-11-11, reproducible):** `x-vercel-cache` y el tamaño de `charset` separan el origen sin leer logs.

  | Ruta | `content_type` | `x-vercel-cache` | `cache-control` | Qué pasó |
  |---|---|---|---|---|
  | `/groups/1`, `/team_members/1`, `/robots.txt`, `/health/warm` | `text/html; charset=utf-8` | **HIT** | `max-age=0, must-revalidate` | el **catch-all de Vercel** sirvió el fichero estático; la función nunca corrió (CF-06, CF-41) |
  | `/newsletter`, `/ai`, `/stats` | `text/html; charset=UTF-8` | **MISS** | `max-age=0` | la **función corrió** y su guard de SPA (`api/_src/index.js:108-113`) devolvió `index.html` |
- **Por qué importa:** la segunda fila no se arregla con rewrites. `/newsletter` **sí tiene rewrite** (`vercel.json`) y aun así devuelve HTML, porque el guard mira `req.path.startsWith(p)` sobre `API_PREFIXES` y ninguna de sus entradas (`/newsletter/`, `/ai/`, `/stats/`) coincide con la ruta **sin barra final**. Consecuencias reales: (i) el API no puede quedarse nunca con `GET /newsletter`; (ii) cada navegación de la SPA a `/newsletter` gasta una invocación de Lambda en vez de servir estático; (iii) un `GET /ai` o `GET /stats` mal escrito responde 200+HTML en lugar de 404 JSON, y con CF-05 al cliente le da por éxito.
- **Matiz honesto:** para `/newsletter` el HTML es *lo que quiere el navegador* (existe la ruta de SPA `/newsletter`, y el commit `cd4bd55` enlaza precisamente ahí). El defecto no es la respuesta, es la **colisión de espacio de URLs** y que no sea distinguible sin mirar `x-vercel-cache`.
- **Arreglo:** decidir por convención — o el API vive solo bajo `/api/v1/...` (que ya existe y está reescrito) y la SPA se queda con las rutas limpias, o el guard añade las formas sin barra a `API_PREFIXES`. Lo que no vale es dejarlo como está: hoy el mismo síntoma tiene dos causas y una no está en el fichero de configuración.


### CF-43 · CRÍTICO · ✅ **CERRADO: arreglado (`dc50baf`), desplegado y verificado con sesión real** (2026-11-11) · `/app/dashboard-pro` caía al `ErrorBoundary` — el crasher de `LiveBar`/`UpcomingPanel` **no** era latente
- **Cadena completa, tres eslabones verificados:**
  1. `client/src/hooks/useDiscover.js:7` — el estado inicial **ya es poblado**: `useState({ live: LIVE_SEED, upcoming: UPCOMING_SEED, finished: FINISHED_SEED })`. `LIVE_SEED` (`client/src/data/chessSources.js:49`) empieza con el objeto `feat-olympiad-2026-open`. No hay ningún momento con `items = []`.
  2. `client/src/pages/DashboardPro.jsx:32,118-119` — pasa ese estado directo a `<LiveBar items={live}>` y `<UpcomingPanel items={upcoming}>`.
  3. `components/Discover/LiveBar.jsx:20` — `items.map((t) => …)` ensombrece la `t` de i18n y la **invoca** en la 27, 36, 40-41, 44-45 y 48-49. Con `items.length ≥ 1` el cuerpo corre en el primer render → `TypeError: t is not a function`. `UpcomingPanel.jsx:20` igual (25, 31, 33, 37-38).
- **No lo salva ni la rama API:** `api/_src/services/discover.js:89-90` filtra `FEATURED_EVENTS` y los mezcla **siempre**, así que `d.live` tampoco llega vacío nunca (aunque `fetchLichessTop()` falle). Y si la llamada va mal, el `catch` de `useDiscover.js:31` deja el seed local. **Las tres salidas tienen datos.**
- **Alcance:** `/app/dashboard-pro` está en el **menú lateral** (`components/Layout.jsx:52`, entrada "Panel"), no es una URL rara que nadie abre. Cualquier usuario autenticado que haga clic en el tercer elemento de la navegación ve la página caída. Con `ProtectedRoute` delante (`App.jsx:134`, lazy en la 68).
- **Verificado en el artefacto desplegado:** el chunk inicial que sirve producción hoy (`client/dist/assets/index-DYC_crqD.js`, el mismo hash que aparece en §1) contiene **a la vez** la literal `Samarkand` del seed y la clave `dpLiveNowBadge`. El seed no viene en una ruta perezosa: está en el chunk ya cargado, así que el crash es inmediato al montar el componente.
- **Lo que NO hice:** no lo reproduje en un navegador autenticado contra producción (hace falta una sesión real). La cadena es determinista por lectura de código + bundle, pero si alguien la ve funcionar, que lo confirme; y si el `ErrorBoundary` está mostrando otra cosa que la caída, eso también interesa. *(Confirmado después, en la verificación del arreglo: ver el bullet «CERRADO» al final de este hallazgo.)*
- **Contradicción que arregla:** esta auditoría decía en CF-07 que los ocho crashers eran "latentes, solo se activan con datos reales", y en CF-34 que "sin torneos no se ve nada". Para seis es cierto; **para estos dos es falso**, y eran los únicos que no dependían de la BD. También es la razón por la que el plan no puede esperar a P0-b para abrir P3.
- **Arreglo:** renombrar a `(tr)` en `LiveBar.jsx:20` y `UpcomingPanel.jsx:20` (6 líneas en total) — y como el arreglo de CF-07 entero es el mismo mechanical pass, hacerlo en el mismo commit. **No** hace falta sembrar torneos ni decidir P0-b.
- **Estado (2026-11-11):** desplegado en producción vía `vercel deploy --prod` desde el árbol de `dc50baf` (**sin** `git push`: el repo `ajedrezpremium/Chess_Organizers_Pro` es público y los commits `a52f722`/`e6e81ea` llevan la auditoría con los huecos de auth aún abiertos; esa fue la razón de separar deploy de push).
- **Verificado en el artefacto vivo, con control positivo y negativo:**
  - Antes del deploy, el chunk servido (`DashboardPro-DAZJyBF2.js`, 15.999 B) contenía literalmente el crasher: `.map(a=>{const i=V(a);…})` invocando `a("dp.…")` en LiveBar y `.map(l=>{const c=l.officialUrl||…})` invocando `l("dp.dpWebOfficial")` en UpcomingPanel.
  - Escáner de ámbitos con apareo de llaves sobre la fuente: **1 crasher** en cada archivo en `dc50baf^`, **0** en `dc50baf` (control de que el escáner no está ciego).
  - El chunk que sirve el alias hoy (`DashboardPro-Ca43WisN.js`, 15.991 B, `Last-Modified` 03:58:58 UTC) es **byte a byte idéntico** al build local del commit, y el escáner le pasa por encima: 0 cuerpos de `.map` con el parámetro invocado.
  - `/app/dashboard-pro` sin sesión redirige a `/login` (`ProtectedRoute`) y la app arranca limpia con el chunk nuevo (`index-BMVRDY00.js`), un único SW activo y **sin** `ErrorBoundary` visible.
- **CERRADO (2026-11-11):** el render autenticado faltaba por verlo — era lo único que no podía hacer yo, porque exige una contraseña real en `/login` y aquí no se introducen credenciales. **Verificado ya por el usuario con sesión: `/app/dashboard-pro` renderiza y el criterio 1 de P3 queda cumplido.**

### CF-34 · ALTO · el catálogo público está vacío (y la base de datos, en cambio, está VIVA)
- `GET /public/organizers` → `[]`, `GET /public/stats` → `{"byFederation":[],"bySystem":[]}`, `GET /public/tournaments` → `{"tournaments":[],"total":"0"}`, `GET /public/federations` → `[]`. La consulta (`api/_src/routes/public.js:306-317`) deriva organizadores de `users` × `tournaments.created_by`, así que **sin torneos no hay directorio**.
- **Corrección importante a esta auditoría:** eso **no** significa que la base esté vacía ni desconectada. Probado con seis invocaciones deterministas:
  - `GET /public/organizers/1` → `{"organizer":{"id":1,"name":"Prueba","email":"prueba@test.com","federation":""},"tournaments":[]}` → la tabla `users` existe, tiene la fila del seed y **el email se publica sin autenticar** (backend **F-17** sobre dato real).
  - `GET /public/tournaments/999999` → `404 Torneo no encontrado` → la tabla `tournaments` existe y la consulta se ejecuta.
  - `POST /auth/register` con payload inválido → `400 Datos inválidos` con la lista de campos → la validación corre contra la BD.
  - `GET /newsletter/list` → `401 Token requerido` → el router de newsletter está montado y vivo.
  El shim (`api/_src/db/supabase.js:69-84`) no tiene fallback en memoria, `public.js:15-36` no envuelve nada en `try/catch` y no existe un `router.use` de error que devuelva `200 null`, así que **la conexión a Supabase funciona: el catálogo simplemente no tiene torneos**.
- **Qué desbloquea:** el paso que hace falta para P3 (crashers) y P5 (SEO) no es "conectar la base", es **crear datos en el despliegue canónico**. Los crashers dejan de ser hipotéticos: son el estado exacto en el que entra el primer torneo de un cliente.
- **Nota secundaria sin resolver:** en `/public/stats` faltan las claves `total`, `active`, `finished`, `totalPlayers` y `totalOrganizers` que sí emite `public.js:287-303`; solo llegan `byFederation` y `bySystem`. Comprobar si hay otra rama de respuesta o si esos `COUNT` fallan en silencio.

---

## 4. MEDIO

### CF-16 · MEDIO · `client/src/i18n/context.jsx` — el idioma activo nunca llega al DOM
No hay ningún `useEffect` que escriba `document.documentElement.lang`; el `<html lang="es">` de `client/index.html:2` queda fijo para siempre aunque el usuario elija DE. Lectores de pantalla pronuncian en el idioma equivocado y el indexador no detecta idioma. Sumado a que **no existen rutas `/es/ /en/ /fr/ /de/ /pt/` ni `<link rel="alternate" hreflang>`** (`App.jsx:107-151`): los 5 idiomas son invisibles para Google.

### CF-17 · MEDIO · SEO: `canonical` solo en Landing y dominio hardcodeado en `og:url`
- `grep 'rel="canonical"'` en `client/src` = 1 coincidencia (`pages/Landing.jsx:64`).
- `PublicTournament.jsx:86`, `PublicOrganizerProfile.jsx:45`, `PublicPlayerProfile.jsx:40` escriben `og:url` con `https://chess-organizers-pro.vercel.app` literal → al mover a dominio propio, todo `og:url`/`canonical` queda mintiendo.
- 6 páginas públicas no renderizan `Helmet`: `PublicTournamentsList`, `PublicPlayersSearch`, `PublicOrganizersList`, `PricingPage`, `Newsletters`, `LegalPage`.

### CF-18 · MEDIO · ✅ **CERRADA (`4c1a4f0`, desplegada y probada en vivo 2026-11-11)** · accesibilidad: ni un `aria-live` / `role="status"` / `role="alert"` en todo `client/src`
grep = 0. Toasts, el hilo del chatbot (`ChatBot.jsx:708`), esqueletos de carga y banners de error son invisibles para un lector de pantalla.

**Cierre.** Hoy **10** usos de `role="alert"`/`role="status"`/`aria-live` en `client/src`. Toasts: `role="alert"` si el aviso es de error y `role="status"` en el resto. Al hacerlo salió **un shadowing nuevo de la familia CF-02**: `ToastItem` recibía el toast como prop `t` (`function ToastItem({ t })`) y ese `t` tapaba al `t` de i18n en el momento en que el componente necesitó traducir el botón de cerrar; renombrado a `item` en los 3 sitios (`Toast.jsx:14,63-65`). Es el mismo mecanismo exacto que tiró `/app/dashboard-pro` (CF-43), aquí activado por una línea de accesibilidad. Hilo del chat: `role="log"` + `aria-live="polite"` + `aria-label` en `ChatBot.jsx:701`. Esqueletos: `Skeleton` decorativo ahora `aria-hidden="true"` y los 5 compuestos envueltos en un nuevo `SkeletonRegion` con `role="status" aria-busy="true"` y el texto `common.loading`. Los 8 banners de error de página reciben `role="alert"`. **Prueba en vivo sin sesión:** la ruta de fallo de `/login` renderiza el mensaje dentro del nodo `role="alert"` (única entrada de consola = el 401 provocado a propósito). No se ha pasado un lector de pantalla real ni `axe`: el DOM cumple, el comportamiento con AT sigue sin medir.

### CF-19 · MEDIO · ✅ **CERRADA (`4c1a4f0`, desplegada 2026-11-11)** · `prefers-reduced-motion` no se contempla
grep de `prefers-reduced-motion|motion-reduce` en `client/` = 0. `Landing.jsx:67-79` declara 5 keyframes infinitos (incluido un `carousel 30s linear infinite`) y `ChatBot.jsx:150` hace `scrollIntoView({behavior:'smooth'})` en cada mensaje. WCAG 2.3.3.

**Cierre.** Dos piezas, porque el CSS no puede con el JS: (1) bloque global en `client/src/index.css` bajo `@media (prefers-reduced-motion: reduce)` con `*`, `*::before`, `*::after` y `!important` en `animation-duration`, `animation-iteration-count`, `transition-duration` y `scroll-behavior` — el `*` es deliberado: los keyframes de `Landing.jsx` los inyecta `styled-jsx` con `<style jsx>`, y un selector de clase no los alcanza; (2) `client/src/utils/motion.js` nuevo — `smoothBehavior()` devuelve `'auto'` bajo `reduce`, y lo consumen los 3 `scrollIntoView({behavior:'smooth'})` (`ChatBot`, `GuidedTour`, `ArbiterAssistant`). Verificado en el `index-*.css` servido por el host canónico: el bloque está en el despliegue.

### CF-20 · MEDIO · 🔶 **PARCIAL (`d16b90a`, desplegado 2026-11-11)** · `client/src/api/client.js:155-157` — 3 métodos sin backend y `scan.upload` roto
`searchTournaments`, `getDirectory` y `followEntity` no existen en `api/_src` (grep = 0) y no tienen llamadores. `scan.upload` (`client.js:210`) pasa `FormData` a un `request()` que hace `JSON.stringify(body)` → enviaría `{}`. Nadie lo usa porque `components/PGNScanner.jsx:79-83` se salta el cliente y hace su propio `fetch` leyendo `localStorage.getItem('token')` directo.

**Cierre parcial.** Los 3 métodos muertos **fuera** (`d16b90a`); revisado el resto del objeto y ningún otro señalaba a la nada, salvo `fideReport`, cuyo endpoint sí existe y devuelve HTML → se queda, marcado con `{ allowHtml: true }`. `scan.upload` **sigue roto y se deja a propósito**: sigue llamando a `request('POST', '/scan/upload', formData, true)` sobre un `request` que hace `JSON.stringify(body)` (mandaría `{}`), y su 4º argumento posicional (`true`) ya no significa nada ahora que esa posición es un objeto de opciones `{ allowHtml }`. Nadie lo llama —`PGNScanner` usa su propio `fetch`—, así que arreglarlo es tocar API + componente sin beneficio verificable; hay que borrarlo o reimplementarlo como decisión, no como limpieza de este lote.

### CF-21 · MEDIO · `client/src/pages/SearchPage.jsx:25` — página pública llamando a endpoints autenticados
`/search` está montada **sin** `ProtectedRoute` (`App.jsx:119`) pero pide `api.listTournaments()` (requiere JWT) y lo tapa con `.catch(() => {})`. Un anónimo ve medio buscador vacío sin explicación. Mismo olor en `EventPage.jsx:22-25`, donde el error se traduce en "Evento no encontrado".

### CF-22 · MEDIO · 🔶 **PARCIAL (`87147e9`, desplegado 2026-11-11)** · `client/src/pages/PublicTournamentsList.jsx:26` — lógica de orden muerta
```js
if (f.sort === 'player_count') { params.sort = 'player_count'; delete params.sort; }
```
Asigna y borra en la misma línea. El `sort` ya viaja por el spread de la línea 25; el backend recibe un valor que `api/_src/routes/public.js` no ordena y el cliente reordena **después de paginar** → orden incorrecto desde la página 2.

**Cierre parcial.** La línea muerta **fuera**, con comentario de por qué (`87147e9`). El fondo no se puede arreglar desde el cliente: verificado en `api/_src/routes/public.js:15-38` — el endpoint público no acepta ningún parámetro de orden y hace `ORDER BY created_at DESC` fijo, así que mientras el ordenado siga siendo local sobre la página ya recortada, la página 2 sale mal ordenada. Hace falta un `sort` en el endpoint, y el lote autorizado decía explícitamente «nada toca el API ni los rewrites».

### CF-23 · MEDIO · ✅ **CERRADA (`87147e9`, desplegada y probada en vivo 2026-11-11)** · `client/src/pages/PublicTournament.jsx:42-51` — SSE reconectado en cada clic
El efecto depende de `[id, load, loadStandings]` y ambos `useCallback` (líneas 34, 38) dependen de `selectedGroup`: cada cambio de sección cierra y abre una conexión SSE contra una ruta que el backend no limita (backend F-39). `es.onerror = () => {}` (línea 49) corta el reintento sin aviso. `pages/ArbiterPanel.jsx:90-104` sí implementa backoff — copiar ese patrón.

**Cierre.** El efecto pasa a depender solo de `[id]`: los callbacks viven en refs (`reloadRef`, `loadRef`) que se actualizan en cada render, y el reintento copia `ArbiterPanel` — `Math.min(1000 * 2 ** intento, 30000)`, con el contador a cero en `onopen`. **Medido en el host canónico** pinchando el constructor de `EventSource` para llevar la cuenta: cambiar de grupo dos veces deja `esCount` en **1**; antes de este fix la misma maniobra daba 3 conexiones vivas. (La ruta del backend sigue sin limitar el SSE —backend F-39—, pero ya no la multiplicamos nosotros.)

### CF-24 · MEDIO · ✅ **CERRADA (`4c1a4f0`, desplegada 2026-11-11)** · modales y menús sin gestión de foco
`components/LangSwitcher.jsx:19-33`: botón sin `aria-expanded`/`aria-haspopup`, menú sin `role="menu"`, cierre solo por `mousedown` (línea 12), sin `Escape` ni foco. `pages/DirectoryPage.jsx:134-161`: modal sin `role="dialog"`, `aria-modal`, foco inicial ni restauración. `DirectoryPage.jsx:113,122-125`: selector de país y filtros sin `<label>`. `PublicTournamentsList.jsx:80-108`: campos con solo `placeholder` (desaparece al escribir) — WCAG 1.3.1 / 3.3.2.

**Cierre (`4c1a4f0`, desplegado).** `LangSwitcher`: `aria-haspopup="menu"` + `aria-expanded` en el botón, `role="menu"`/`menuitem` + `aria-current` en las opciones, foco que entra en la lista al abrirla, flechas cíclicas y `Escape` que cierra y devuelve el foco al botón (`btnRef`). `DirectoryPage`: modal con `ref={dialogRef} role="dialog" aria-modal="true" aria-label={detail.name} tabIndex={-1}`, efecto de foco al abrir, `Escape` y restauración del foco en el disparador. Buscador, selects y fechas del listado público y del directorio con nombre accesible. Clave nueva `common.language` en los 5 diccionarios para poder etiquetar el botón. **No probado con lector de pantalla ni `axe`: el código implementa el criterio, la medición sigue pendiente.**

### CF-25 · MEDIO · ✅ **CERRADA (`4c1a4f0`, desplegada 2026-11-11)** · `window.open` sin `noopener` en 6 sitios
`pages/ArbiterPanel.jsx:397,413`, `pages/Dashboard.jsx:86`, `pages/TournamentDetail.jsx:198,255,288`. A diferencia de `<a target="_blank">` (44 casos, 27 con `rel="noreferrer"` — correctos), `window.open` **no** hereda `noopener`. `Dashboard.jsx:86` abre `tournament.source_url`, URL controlada por el usuario → tabnabbing hacia phishing. (`ChatBot.jsx:541` sí pasa `noopener,noreferrer`.)

**Cierre.** Los 6 pasan a `'_blank', 'noopener,noreferrer'`; hoy las **7** llamadas de `client/src` llevan el tercer argumento. El caso con riesgo real era `Dashboard.jsx`: la variable local se llama `url` y solo se usa `tournament.source_url` si pasa `/^(https?:\/\/|\/)/`; en cualquier otro caso cae al enlace interno `/public/tournament/${id}`. Chequeo honesto del resto: quedan **6 `<Link target="_blank">` sin `rel`** (`ArbiterControlCenter.jsx:186`, `Dashboard/TournamentCard.jsx:108`, `ArbiterPanel.jsx:251,453` y dos feeds del dashboard), pero todos apuntan a **rutas propias** y los navegadores actuales aplican `noopener` por defecto a `_blank` — es ruido, no vulnerabilidad, y no se ha tocado.

---

## 5. BAJO

### CF-26 · BAJO · `client/public/` incompleto
Sin `favicon.ico` ni `apple-touch-icon` (solo `icon.svg`, `client/index.html:7`); los navegadores piden `/favicon.ico` y reciben HTML 200 por el catch-all. `manifest.json:11` declara un único icon SVG `sizes:"any"` (sin 192/512 PNG), sin `screenshots` ni `shortcuts` → PWA instalable degradada.

### CF-27 · BAJO · ✅ **CERRADA en código (`87147e9`, desplegada 2026-11-11)** · 19 imágenes y 1 con `loading="lazy"`
grep = 1. Ninguna con `width`/`height` → CLS en listas públicas (`PublicTournamentsList.jsx:137`, `Landing.jsx:217`). `TournamentDetail.jsx:1006,1022` usan `onError={(e)=>{e.target.src=''}}`, que re-dispara el evento error en varios navegadores (bucle).

**Cierre.** Recuento vivo con `grep` sobre `client/src`: `<img>` de **1/19 a 9/20** con `loading="lazy"` (+ `decoding="async"`), `width`/`height` explícitos de **0 a 5** (banderas 16×12 de `DigitalSignageView`, el QR y el logo de `TournamentDetail`), y **0** instancias de `.src=''`: los dos manejadores (`TournamentDetail.jsx:1005,1021`, tras el renumberado) ahora hacen `style.display='none'`, que es lo que pretendían y no re-lanza `error` en bucle. Lo que **no** se ha medido es el CLS resultante — hace falta Lighthouse en 4G simulada (criterio 2 de P6).

### CF-28 · BAJO · ✅ **CERRADA (borrado el 2026-11-11, orden directa del usuario)** · 8 módulos huérfanos
`components/ArbiterAssistant.jsx` (RAG local sobre `data/fide-laws-2023.js`, 27 KB), `components/FideComplianceMode.jsx`, `components/DigitalSignageView.jsx`, `components/Dashboard/{LiveBroadcastPanel,PastTournamentsFeed,PendingTournamentsFeed}.jsx`, `utils/officialDocumentGenerator.js`, `utils/xgPredictiveCopilot.js`. `ArbiterAssistant` duplica el ChatBot y nadie lo monta.

**Cierre (2026-11-11, borrados).** Antes de tocar nada, re-verificación de referencias: cada uno de los 8 nombres aparece **solo en su propio archivo** en todo `client/src` + `client/index.html` + `api` (grep), con `react/jsx-uses-vars` ya activo desde `6591db7` — que es lo que hace fiable esta comprobación, porque hasta entonces `no-unused-vars` declaraba huérfano también a todo componente montado como `<Etiqueta />`. Borrados **11** ficheros, 101.854 B, 2.639 líneas:

| Fichero | B | por qué |
|---|---|---|
| `components/DigitalSignageView.jsx` + `.css` | 24.500 + 9.517 | de los 8 |
| `components/FideComplianceMode.jsx` + `.css` | 7.004 + 2.912 | de los 8 |
| `components/ArbiterAssistant.jsx` | 11.800 | de los 8 |
| `utils/officialDocumentGenerator.js` | 7.573 | de los 8 |
| `components/Dashboard/PendingTournamentsFeed.jsx` | 3.517 | de los 8 |
| `utils/xgPredictiveCopilot.js` | 3.347 | de los 8 |
| `components/Dashboard/PastTournamentsFeed.jsx` | 3.023 | de los 8 |
| `components/Dashboard/LiveBroadcastPanel.jsx` | 1.447 | de los 8 |
| `data/fide-laws-2023.js` | 27.214 | **huérfano en cascada**: su único importador era `ArbiterAssistant` |

**No estaban en los 8 y también se fueron:** `data/fide-laws-2023.js` (moría con su único consumidor) y los dos `.css` colgados de los componentes borrados — eran los dos únicos importadores y ningún otro módulo los referenciaba.

**Prueba de que vienen de otro proyecto** (y de que no se podían montar aunque se quisiera): `DigitalSignageView.jsx` importa `../../firebase/firebase`, `../../services/roundNormalization` y `react-i18next`; `FideComplianceMode.jsx` importa `../../services/trfService` y `react-i18next`. **Ninguna de esas rutas existe** en `client/` — no hay `client/services/` ni `client/firebase/` — y `firebase`/`react-i18next` **no están** en `client/package.json`. Son residuos del fork del que salió este cliente: habrían roto el build en el momento en que alguien los importara.

**Efecto real sobre lo que descarga un usuario, medido con A/B** (mismo árbol, build con los 11 ficheros y sin ellos, `npm run build` es determinista — verificado en dos pasadas consecutivas): **63 chunks antes y 63 después**, misma lista de nombres, y **todos los JS byte a byte del mismo tamaño** (`index` 488.530 B, `TournamentDetail` 82.086 B en ambos casos). La única diferencia es el CSS: **78.146 → 76.668 B (−1.478 B)**, porque el `content` de `tailwind.config.js:3` (`./src/**/*.{jsx,js}`) escanea también los huérfanos y generaba utilidades que nadie usa. Los hashes de todos los artefactos cambian por el mapeo interno de nombres de chunk, no por contenido. **Consecuencia:** `npm run build` + `npm run lint` (0 errores, 55 avisos, 4 menos que antes) en verde, y **no hace falta desplegar nada**: lo servido es idéntico salvo 1,5 KB de CSS.

### CF-29 · BAJO · rutas duplicadas y un `slug` que no existe
`/newsletter` y `/newsletters` (`App.jsx:124-125`) más sus clones bajo `/app` (149-150) apuntan al mismo componente; `SearchPage` y `DirectoryPage` están montadas pública y privada (119-120 / 138-139). `/t/:slug` (`App.jsx:121`) promete slugs: `DashboardPro.jsx:104` y `EventPage.jsx:83` escriben `t.slug || t.id`, pero **`slug` no es columna de `tournaments`** (solo de `membership_plans`, `supabase/migration.sql:218`) → siempre cae al id y no hay URL semántica indexable.

### CF-30 · BAJO · ✅ **CERRADO (`b1ca029` + `6591db7`, desplegado y en producción 2026-11-11)** · cero herramientas de calidad en el repo
No hay ESLint ni Prettier ni tests en `client/package.json:6-10`. Este es el motivo estructural de CF-01 y CF-02/CF-07: dos reglas (`no-undef`, `no-shadow`) habrían bloqueado los 8 crashers en el commit — incluidos los dos de CF-43, que son los únicos que ya se están cayendo en producción. Combinado con infra #37 (`.gitignore:15` excluye `.github/workflows/` → no hay CI).

**Cierre (2026-11-11).** ESLint 9 con config plano en `client/eslint.config.js`, scripts `lint`/`lint:fix` y `eslint` + `globals` + `eslint-plugin-react-hooks`/`-react-refresh`/`-react` como devDependencies. Reglas duras (`no-undef`, `no-shadow`, `no-dupe-keys`, `eqeqeq smart`, `no-var`, `prefer-const`, `react-hooks/rules-of-hooks`) y blandas (`no-unused-vars`, `exhaustive-deps`). **El primer paso no fue arreglar código sino arreglar el linter**: con el core de ESLint, `no-unused-vars` es ciego a las referencias dentro de JSX, así que declaraba huérfano todo componente usado como `<Etiqueta />` — **324 avisos, casi todos falsos**, entre ellos `ExportMenu`, `PlayersTab` y media `TournamentDetail`, que sí se montan. Añadir `react/jsx-uses-vars` (`6591db7`) los eliminó y devolvió la señal real. Estado hoy: **0 errores y 59 avisos = 41 `no-unused-vars` + 18 `exhaustive-deps`** (medido con `npm run lint`, no estimado). La predicción de esta fila se cumplió literalmente: `no-undef` sacó CF-45 y CF-46 y `no-dupe-keys` sacó CF-47, tres defectos de runtime que no estaban en ningún listado. `no-empty` está con `allowEmptyCatch: true` a propósito: los 42 `catch {}` del repo son deuda de higiene, no errores, y mezclarlos habría enterrado la puerta. **Sigue abierto el hueco de infra #37**: la puerta existe pero no la ejecuta nadie antes del merge porque no hay CI.

---

## 6. Verificado en producción (lo que no se podía saber leyendo código)

Comandos: `curl -sI`/`curl -s` contra ambos hosts, `nslookup` en 3 resolvers, y navegador headless (`browser-use`) para consola y red.

**Tras P0-a, la columna `www.chessorganizers.com` es contexto, no objetivo:** se mantiene porque explica por qué las auditorías previas medían cosas que este repo no sirve, y porque decide la migración de datos (P0-b). Todo lo accionable está en la columna derecha.

| Métrica | `www.chessorganizers.com` | `chess-organizers-pro.vercel.app` |
|---|---|---|
| `<body>` sin JS | 760 B (loading screen + root vacío) | 806 B (root vacío) |
| Recursos de la home | 32 | — |
| Bytes decodificados | **2.611 KB** | — |
| JS+CSS comprimidos iniciales | ~**600 KB** (index 223 + vendor-react 56 + vendor-libs 168 + vendor-firebase 155 + css 7) | ~163 KB gzip |
| TTFB | 63–368 ms | — |
| DOMContentLoaded | 292–776 ms | — |
| `load` | ~950 ms | — |
| Errores de consola | **1 persistente**: `FirebaseError: Missing or insufficient permissions` en `AuthContext` | 0 |
| `/assets/*` cache | `max-age=0, must-revalidate` (incorrecto) | `max-age=31536000, immutable` (correcto) |
| `/newsletter` | — | `GET`→200 HTML, `HEAD`→401 JSON (colisión SPA/API) |
| `/api/v1/health` | `Cannot GET /v1/health` tras **5,85 s** (cold start) | — |
| HSTS | `max-age=63072000` sin `includeSubDomains`/`preload` | con `includeSubDomains; preload` |
| CSP | `Content-Security-Policy-Report-Only` (no aplica) | ausente |

**Hallazgos añadidos por la ejecución:** — con `www.chessorganizers.com` **fuera del objetivo** tras P0-a, los tres primeros son topología (hay que saberla) y no trabajo; se marca entre paréntesis lo que sigue siendo accionable en el host canónico.
- **CF-31 · CRÍTICO** — www sirve HTML para *todas* las rutas API (`/health`, `/discover`, `/public/*`, `/newsletter/*` → 200 `text/html`). El dominio `.com` no tiene backend serverless; **en el host canónico el equivalente vivo es CF-06** (faltan los rewrites `/groups` y `/team_members`, y responden HTML con 200).
- **CF-32 · CRÍTICO** — CSR puro en **ambos** despliegues, así que sí aplica al canónico: sin JS no existe ni un titular, ni precios, ni directorio, ni un solo enlace interno. Google lo renderiza; Bing, buscadores de IA y scrapers sociales de WhatsApp/X/Facebook no.
- **CF-33 · CRÍTICO** — dos proyectos Vercel concurrentes (ver §1: `CF-33` es la versión ejecutada de ese hallazgo de cabecera). **Resuelto el 2026-11-10:** el objetivo es `*.vercel.app`, y por tanto este hallazgo pasa de "ningún despliegue de este repo afecta al tráfico real" a "los usuarios del dominio `.com` no reciben lo de este repo", que es una decisión de producto, no un defecto.
- **CF-34 · ALTO** — `/public/organizers`, `/public/stats`, `/public/tournaments` y `/public/federations` devuelven catálogo vacío **sobre una base de datos que sí responde** (desarrollado en §3, con las pruebas que lo demuestran).
- **CF-35 · ALTO** — canonical idéntico para todas las rutas + sitemap sin páginas comerciales (desarrollado en §3).
- **CF-36 · ALTO** — `/health` con literales hardcodeados `no-db` (desarrollado en §3).
- **CF-37 · ALTO** — CORS roto entre los dos orígenes: eco del propio origin ignorando el `Origin` remitido (desarrollado en §3).
- **CF-38 · MEDIO** — `/assets/*` en www con `max-age=0, must-revalidate` (los headers del `vercel.json` del repo no aplican en ese proyecto) y ~600 KB de JS comprimido antes de hidratar. **Fuera del objetivo tras P0-a**: en `*.vercel.app` los headers son correctos (`vercel.json:69-73`) y el crítico inicial son ~163 KB gzip (CF-10).
- **CF-39 · MEDIO** — error persistente `FirebaseError: Missing or insufficient permissions` para usuarios anónimos en www (reglas de Firestore mal puestas; posible fallo silencioso de datos). **No hay Firebase en este repo**; solo importa si se migra contenido desde ahí (decisión P0-b).
- **CF-40 · BAJO** — mezclado, y hay que separarlo por host: la **colisión `/newsletter`** (`GET`→200 HTML, `HEAD`→401 JSON) y el **título del index sin modificador de marca** son del canónico y siguen vivos; el **cold start de 5,85 s** y el **HSTS sin `preload`** son de www (ver la Corrección 2 de CF-41, medida el 2026-11-11: aquí `/health` responde en 0,36 s tras 45 s de reposo).
- **CF-41 · BAJO** — el cron de calentamiento de Vercel no calienta nada: pide HTML en lugar de ejecutar la función (desarrollado en §3, con las correcciones que esto implica sobre CF-40).
- **CF-42 · MEDIO** — "200 con HTML" tiene **dos** causas distinguibles por `x-vercel-cache`: `HIT` = catch-all estático de Vercel (faltan rewrites), `MISS` = la función corrió y su guard de SPA sirvió `index.html` (rutas API sin barra final fuera de `API_PREFIXES`). Desarrollado en §3.
- **CF-43 · CRÍTICO · ✅ cerrado** (`dc50baf`, desplegado y verificado con sesión real el 2026-11-11) — `/app/dashboard-pro` caía **sin datos y sin decidir nada**: `useDiscover.js:7` arranca con el seed poblado, `LiveBar.jsx:20` / `UpcomingPanel.jsx:20` ensombrecen la `t` de i18n sobre una lista que nunca está vacía, y la ruta está en el menú lateral (`Layout.jsx:52`). Es la verificación en producción que invalida el "todos los crashers son latentes" de CF-07. Desarrollado en §3.
- **CF-44 · MEDIO · NUEVO (2026-11-11, durante la verificación de CF-01)** — `GET /public/tournaments/:id` **agota el tiempo de la invocación** si el `id` no cabe en un `bigint` de Postgres. Medido dos veces: con sonda corta (15-20 s) la conexión no emite **ni una cabecera** (`curl` → `code=000`, `ttfb=0.000`), y con la sonda dejada correr hasta el final la respuesta es **`504` + `FUNCTION_INVOCATION_TIMEOUT`**, cuerpo `text/plain` con `An error occurred with your deployment` y dos `x-vercel-id` distintos (`abc` y un UUID), mientras `/public/tournaments/42` y `/public/tournaments/999999` devuelven `404 {"error":"Torneo no encontrado"}` en 1,7-1,9 s. Es decir: el coste está del lado del **ancho de banda del número**, no de la existencia de la fila. Los ids reales de esta app son `SERIAL` (`api/_src/db/schema.js:28-29` **y** `supabase/migration.sql:26-27`, los dos DDL de acuerdo por una vez), así que **no es la ruta normal de un usuario**: lo golpean enlaces rotos, erratas compartidas y el barrido de bots/scanners. Lo que lo hace MEDIO y no BAJO es que cada uno de esos hits ocupa una invocación serverless hasta el timeout de la plataforma, así que es una palanca de agotamiento de concurrencia barata para quien repita la petición. **Además deja la página pública en el spinner infinito** (`PublicTournament.jsx:65`: con un 504 tardío el `Promise.all` de la 28 aún no ha rechazado cuando el usuario ya ve la pantalla esperando). **No investigué la causa** (mi sospecha, sin probar: el camino de casteo/parseo del shim `api/_src/db/supabase.js` ante un parámetro que no convierte, con alguna promesa que nadie resuelve y sin timeout). **Aún no lo he convertido en fila del plan** porque su arreglo es investigación de backend, no de capa cliente.
- **CF-45 · ALTO · ✅ cerrado (`b1ca029`, desplegado 2026-11-11) · NUEVO — lo destapó `no-undef` al montar el linter** — `pages/TournamentDetail.jsx:241` pasaba `teams={teams}` a `<MatchesTab>` y `teams` no existe en ese ámbito (la pestaña de Equipos trabaja con `players`, no con `teams`) → `ReferenceError` en el primer render de la pestaña Matches. No estaba en la lista de CF-07 porque no es un shadowing de `t`: es un identificador inexistente, que es justo lo que `no-undef` ve y un lector humano no. Arreglo: quitado el prop — `MatchesTab.jsx` se carga sus equipos cuando no se los pasan. **Este es el caso que demuestra la palanca 2 de §7 con evidencia en el propio repo: la regla existía desde siempre y nadie la ejecutaba.**
- **CF-46 · ALTO · ✅ cerrado (`b1ca029`, desplegado) · NUEVO — también de `no-undef`** — `utils/exportUtils.js` invoca `XLSX` en **42 sitios** y **nunca lo importa** → los **7** exportadores `.xlsx` fallaban todos con `XLSX is not defined`. Añadido `import * as XLSX from 'xlsx'` (la dependencia ya estaba en `client/package.json`, solo faltaba la línea) y eliminados `Workbook`/`saveAs`, que no se usaban en todo `client/src`. Convivió con la auditoría de rendimiento: desde CF-11 el módulo es *lazy*, así que el error aparece al pulsar exportar y no al abrir el torneo.
- **CF-47 · MEDIO · ✅ cerrado (`b1ca029`, desplegado) · NUEVO — de `no-dupe-keys`** — clave `title` duplicada dentro de los objetos `playersTab` y `register` de los **5** locales: en un objeto literal la segunda gana en silencio, así que el encabezado de la columna de la pestaña de jugadores salía **«Título»** en lugar de **«Jugadores (n)»**. Renombradas a `titleCol` / `fideTitle` y actualizados los llamadores.
- **CF-48 · MEDIO · ✅ cerrado (`e1b36b6`, desplegado y verificado en vivo 2026-11-11) · NUEVO — solo visible abriendo la página** — 4 páginas públicas escribían el título con **dos hijos** de `<title>`: una expresión y un literal (`<title>{tournament.name} — Chess Organizers Pro</title>`). `react-helmet-async` toma el título del único hijo de texto; con hijos mixtos el resultado es **cadena vacía**, así que `/public/tournament/:id`, `/public/organizer/:id`, `/public/player/:id` y `/t/:slug` salían con `<title></title>` y sin `og:title` útil — justo las URLs que se comparten por WhatsApp y las que indexa un buscador. Apareció en la verificación en vivo de CF-01: la página montaba, escribía `description`/`og:url` y dejaba el título vacío. Los **4** pasan a *template literal*; los de cadena fija no estaban afectados (por eso la Landing sí tenía título). Verificado un único `<title>` por archivo y el título relleno en el host canónico. **Leído el código en silencio, CF-48 parece correcto: no lo caza ni `no-undef` ni `react/void-dom-elements-no-children`; lo caza mirar el DOM.**
- **CF-49 · BAJO · ✅ encontrada y cerrada el mismo día (2026-11-11, fuera la regla + desplegado)** — `vercel.json:64` declaraba `{ "source": "/app/(.*)", "destination": "/$1" }`. Su forma es la de un mapeo de carpeta, y **se comportaba como una**: `/app/newsletters/2026/2026-01-newsletter.md` respondía **200 con el fichero real** (2.307 B, `text/markdown`) porque el destino se resuelve contra el filesystem. Pero `/app/*` no es una carpeta: son las rutas del área privada de la SPA (`App.jsx:131`, con su `ProtectedRoute` + `Layout`), y las 40 cadenas `/app/...` que existen en `client/src` son todas `to=`/`navigate()`/`linkTo`/el `startsWith` del redirect — **ninguna pide un recurso con ese prefijo**. El artefacto desplegado tampoco tiene `app/`: `client/dist` son `assets/`, `index.html`, `sw.js`, `manifest.json`, `icon.svg` y `newsletters/`. Fuera la regla, `/app/*` cae en el catch-all como cualquier ruta de cliente; verificado tras el deploy (`/app`, `/app/dashboard`, `/app/tournament/1`, `/public`, `/` → los mismos 806 B de siempre). **Qué cambia de verdad:** un enlace externo que pidiera un fichero estático bajo `/app/...` ahora recibe la SPA — no hay ninguno en el repo, pero es la única regresión posible y quedaba documentada aquí. **De dónde salió la regla:** el `buildCommand` de `vercel.json:2` compila `mobile/` con `npx expo export -p web`, y ese `mobile/dist` **no se publica jamás** porque `outputDirectory` es solo `client/dist`; la regla tiene toda la pinta de ser el otro lado de ese plan abortado. Eso es infra #33 y sigue abierto.

**Medido después del deploy (`859cca7`), que es la prueba de verdad:**

| URL | antes | después |
|---|---|---|
| `/app`, `/app/dashboard`, `/app/dashboard-pro` | 200 · 806 B HTML | 200 · 806 B HTML ✅ igual |
| `/public` | 200 · 806 B HTML | 200 · 806 B HTML ✅ igual |
| `/app/newsletters/2026/2026-01-newsletter.md` | 200 · **2.307 B `text/markdown`** | 200 · **806 B `text/html`** ← la única diferencia |
| `/newsletters/2026/2026-01-newsletter.md` | 200 · 2.307 B `text/markdown` | 200 · 2.307 B `text/markdown` ✅ igual |
| `/health`, `/public/tournaments`, `/auth/me` | JSON / JSON / 401 JSON | idénticos ✅ |
| `/app/tournaments/1` | 200 HTML (el destino no era fichero) | 200 HTML ✅ igual |

Comprobación de que el bundle borrado (CF-28) también va bien: `/public` y `/login` con **consola limpia**, `/app/dashboard` redirigiendo a `/login` en cliente como toca, `document.title` correcto y la hoja nueva `index-D4itR2YV.css` cargada con **976 reglas** parseadas — el CSS es más pequeño pero sigue completo.

- **CF-50 · ALTO · ✅ encontrada midiendo el catálogo y cerrada el mismo día (2026-11-11, desplegada y medida en producción)** — el catálogo público estaba vacío (`{"tournaments":[],"total":"0"}`), y al comprobar las URLs de las páginas saltó esto: `/public/players` respondía **`404 {"error":"Ruta no encontrada"}`** y `/public/organizers` respondía **`[]`** — JSON del API en la dirección de la página. Las cuatro páginas existen y están en el menú (`App.jsx:114-117`), pero `vercel.json` solo declaraba rewrites de SPA para `/public` y `/public/tournament/(.*)`; la regla `/public/(.*)` → `/api/index.js` está **antes** del catch-all y gana (los rewrites legacy son primer-match). En local funcionan, así que leyendo código no se ve.
  - **Por qué no era "añadir cuatro reglas".** La SPA y el API comparten el namespace `/public/*`, y el choque no es de forma distinta según la ruta: `/public/tournament/:id` (página) y `/public/tournaments/:id` (API) son **casi** la misma palabra a propósito, pero en organizadores la colisión es **exacta** — `GET /public/organizers` y `GET /public/organizers/:id` son endpoint *y* página a la vez, y ningún rewrite puede devolver HTML y JSON en la misma URL. La única disyuntiva real era a quién ceder la URL limpia.
  - **Decisión:** la página se queda `/public/…`; el JSON de organizadores se muda a un alias. `api/_src/index.js:106` monta el **mismo** router de solo lectura en `/api/public` (y `API_PREFIXES` pasa a conocer el prefijo), y `client/src/api/client.js:248-249` apunta allí. Lo que sí se podía desambiguar por forma no se mueve: dos reglas específicas (`/public/players/search` y `/public/players/(.*)/tournaments`) se colocan delante de la regla de SPA, así que esos dos endpoints siguen sirviendo JSON **igual que antes**. Lo único que deja de existir es el JSON en la raíz `/public/organizers*`, y **no tiene consumidores**: el grep de `public/organizers|public/players` en todo el repo solo da `client.js` (ya movido), la copia muerta `server/` y los `.md` de esta auditoría; `mobile/` no llama a nada.
  - **Un bug de la misma familia, dentro del SW:** `client/public/sw.js` clasificaba por prefijo **antes** de mirar el modo de la petición, así que `PUBLIC_API_PREFIXES = ['/public/']` se llevaba por delante las navegaciones y las metía en `API_CACHE` como si fueran respuestas de endpoint (`networkFirst` cachea todo lo que no sea `/api/v1`). Con la regla de SPA ya puesta, una navegación a `/public/players` se servía desde la caché de API. La comprobación `mode === 'navigate'` pasa a condicionar la rama de API (`sw.js:107`); el resto del handler no se toca. **Sin probar:** la navegación en offline con este cambio (haría falta el toggle de DevTools).
  - **Medido tras el deploy, una a una:** `/public/players`, `/public/players/123`, `/public/organizers`, `/public/organizers/5` → `200 text/html` 806 B. `/api/public/organizers` → `[]` y `/api/public/organizers/5` → `{"organizer":{"id":5,"name":"Test User",…}}` (alias vivo y con datos). `/public/players/search?q=mar` → `{"players":[],"total":"0","page":1}` y `/public/players/1/tournaments` → `404 {"error":"Jugador no encontrado"}`: los dos siguen siendo **API**, que es lo que había que preservar. Sin regresiones: `/public`, `/public/tournament/abc`, `/newsletter`, `/app/dashboard`, `/` idénticos. Bundle servido = `index-SHYB_9iG.js` (el `index-D4itR2YV.css` no cambia, no hay nada de estilo en el diff) y `sw.js:108` ya con el guard. En el navegador: `/public/organizers/5` pinta **«Test User»** con `document.title` y `og:title` rellenos — la página no solo responde, **consume** la nueva ruta —, `/public/players` pinta el buscador con su `input`, y **0 mensajes de consola** en las dos.
  - **Nota aparte que salió del mismo grep de rutas:** `/newsletter` responde HTML **desde Express** (`charset=UTF-8` en mayúsculas, el `sendFile` del guard de `api/_src/index.js`), no desde el rewrite — es CF-42, sigue abierto. Ninguna ruta de la SPA más choca con prefijo de API (`/search`, `/catalog`, `/directory`, `/pricing`, `/t/x`, `/embed/tournament/1`, `/legal`, `/arbiter` vs `/arbiters`): las 9 probes dieron 200 HTML correcto.

**Campaña Lighthouse + axe (2026-11-11):** es la **primera vez** que estas herramientas se ejecutan en este host — hasta hoy los criterios de P6 y P7 estaban escritos "pendiente, sin medir". Lighthouse **13.6.0** sobre el Chrome instalado en la máquina, `--preset=desktop` (throttling `simulate`), contra el despliegue que ya incluye CF-50. El axe es el de Lighthouse (`axe-core` embebido), no `@axe-core/cli`, que en esta máquina no instala.

| URL | rend. | a11y | BP | SEO | FCP | LCP | SI | TBT | CLS |
|---|---|---|---|---|---|---|---|---|---|
| `/public` | **100** | **93** | **100** | — | 0,3 s | 0,5 s | 0,6 s | 0 ms | **0,039** |
| `/public/players` | **100** | **92** | **100** | **82** | 0,3 s | 0,4 s | 0,6 s | 0 ms | **0** |
| `/public/organizers` | **100** | **92** | **100** | **82** | 0,3 s | 0,4 s | 0,6 s | 10 ms | **0** |
| `/public/organizers/5` | — | — | — | **91** | | | | | |
| `/public/tournament/1` | — | — | — | **83** | | | | | |

Lo que dice la campaña, por bloques:

- **Rendimiento: no hay nada que arreglar en las páginas públicas.** LCP 0,4–0,5 s, TBT 0–10 ms y 170 KiB de página en las tres. El `perf=100` con `CLS 0` en las dos listas nuevas confirma que CF-11 y CF-27 surtieron efecto medible, y el criterio 1 de P6 queda **cumplido con números**, no por inferencia del bundle. Quedan dos oportunidades menores recurrentes: `unused-javascript` (**51 KiB** dentro de `index-SHYB_9iG.js`, 33 % del chunk) y el CSS de 77 KiB como `render-blocking` — ambas son CF-10, que sigue abierta y ahora tiene su beneficio cuantificado.
- **El CLS de `/public` es real pero depende del timing, y está atribuido.** La pasada con throttling `provided` (sin simular, la máquina además estaba ocupada) dio **CLS 0,701**; las dos con `--preset=desktop` dan **0,039**. Lighthouse sí identifica al culpable en latrace: el bloque `<div class="text-center py-16 text-gray-500">` que contiene **«No hay torneos con esos filtros»** — 232 px de alto que **aparecen** al resolver el `fetch`, y el `<footer class="… mt-8">` que se desplaza detrás (0,142 en la primera pasada; 0,024 + 0,015 en la segunda). Es la variante de **texto** del fallo que CF-27 cerró para imágenes: el contenedor de resultados no reserva altura. **CF-51**, con la particularidad de que solo se manifiesta cuando el hueco vacío es grande — con catálogo lleno el `grid` ya ocupa ese espacio, así que el riesgo sube precisamente cuando el torneo se vacía o el filtro no da resultados.
- **Accesibilidad: axe encuentra 3 reglas, todas nuevas para la auditoría.** En `/public`: `color-contrast` con **8** elementos, `landmark-one-main`, `label-content-name-mismatch`. En `/public/players` y `/public/organizers`: contraste **2** y **3** respectivamente + el `<main>` ausente + el mismatch del idioma. Los selectors del informe: `a.text-gray-500` del header, `p.text-gray-500` de subtítulos, `div.text-center > p` del estado vacío y `div.bg-gray-900 > div.text-xs` de las estadísticas — es decir, **`text-gray-500`/`600` sobre `bg-gray-900`/`950`**, un patrón con **253** ocurrencias de `text-gray-500` en `pages/` + `components/`, así que es barrido de paleta y no 4 líneas. `<main>` existe en `components/Layout.jsx` (el área privada) pero **las 3 páginas públicas no lo usan** (`grep -c '<main'` = 0 en las tres). El mismatch es `LangSwitcher.jsx:38`: `aria-label={t('common.language')}` = «Idioma» con texto visible **«ES»**, y WCAG 2.5.3 exige que el nombre accesible contenga el texto visible. Cuatro IDs nuevos: **CF-51** (CLS del estado vacío), **CF-52** (contraste), **CF-53** (`<main>`), **CF-54** (nombre accesible del switcher), con su fila en `plan_mejora.md`.
- **SEO: 82–91, y el techo lo ponen dos cosas ya conocidas.** `meta-description` ausente en `/public/players` y `/public/organizers` (CF-17, las 6 páginas sin `Helmet`) y `robots-txt` **fallando en todas** porque `/robots.txt` sigue devolviendo **200 con 806 B de `text/html`** (medido otra vez hoy; CF-06/CF-03). En `/public/tournament/1` se suma `canonical`, que es lo esperado en un torneo inexistente. **Ninguna página pública pasa de 91**, así que el criterio "SEO > 90 en las 6 páginas" está hoy **a una línea de `robots.txt`** de cumplirse en 4 de las 5 URLs medibles.
- **Artefactos del runner, no defectos del sitio:** `redirects` reporta 2 redirecciones con 396 ms perdidos en `/public/players`, pero `curl -I` de esa URL da **200 sin `Location`** — no hay nada que arreglar ahí. Y 3 de las 7 pasadas de SEO no produjeron número: `/` falló con `NO_FCP` y `/public/` y `/public/login` con `ERRORED_DOCUMENT_REQUEST` (`/public/login` además es URL mal formada por mi bucle: la ruta real es `/login`). Esos tres **no** cuentan como medidos.
- **Teclado: verificado por fin, y funciona — con Playwright.** El arnés de navegador de esta máquina **no entrega eventos de entrada** a la página (`Enter`/`Space` no abrían el menú, `Tab` no movía el foco y un clic por uid tampoco; el árbol de accesibilidad confirmaba que el foco estaba en el botón), así que la prueba anterior quedó inválida, no fallida. Con `playwright-core 1.65` + el Chrome del sistema (`headless`, entrada de confianza) sobre `/public`: `aria-haspopup="menu"` con foco → **Enter abre** (`aria-expanded="true"`, **5** `role="menuitem"`, foco dentro del menú), **Space abre** igual, **ArrowDown** recorre ES→EN→FR→DE, **ArrowUp envuelve** hasta PT, **Escape cierra y devuelve el foco al botón**, y **Enter sobre una opción selecciona** (`localStorage.locale` pasa a `"en"` y el header se re-renderiza en inglés: `Tournaments | Players | Organizadores`). Cero `pageerror`. **El criterio "teclado completo para abrir/cerrar el LangSwitcher" de P7 queda cumplido y medido**; el del modal del directorio sigue sin ejercitar. El re-render en inglés deja **«Organizadores» sin traducir** en el mismo header, evidencia viva de los literales que CF-17 señala (`PublicTournamentsList.jsx:56,69,81`: enlace, etiqueta de estadística y `placeholder`+`aria-label` del buscador están escritos en español en el JSX). Y en la misma medición: con el locale ya en `en`, **`document.documentElement.lang` sigue valiendo `"es"`** — nadie lo escribe nunca (`grep documentElement.lang` en `client/src` = 0), es CF-16 vista desde el DOM real, con el lector de pantalla pronunciando español sobre texto inglés.
- **Lo que la campaña no puede decir:** nada sobre **autenticación** (`/app/*` exige sesión y Lighthouse no la cruza), nada sobre Search Console ni indexación efectiva, y nada sobre navegación **offline** con el guard nuevo del service worker (CF-50).

**No pudimos verificar:**

- `vercel whoami/ls/inspect` fallan en esta máquina (`fetch failed` / npm dist-tags); la topología se inferó por DNS + ETags + bundles. **No confirmado** en qué proyecto Vercel vive www ni sus variables de entorno.
- ~~LCP real: el `PerformanceObserver` con `buffered` no devolvió entrada (hidratación tardía); solo TTFB/DCL/load.~~ **Resuelto el mismo día**: la campaña de Lighthouse de arriba sí devuelve LCP (0,4–0,5 s), FCP, SI, TBT y CLS con atribución de elementos.
- Navegación **offline** de las URLs arregladas en CF-50: haría falta el toggle de offline de DevTools, que este arnés no expone.
- Indexación efectiva (`site:` en buscadores, Search Console).
- De qué rama/repo sale el build de www: el `client/index.html` local no contiene las etiquetas OG que sirve www, evidencia de que **www no se despliega desde este working tree**.

---

## 7. Las 5 palancas de la capa cliente

1. **Los 8 crashers de `t`** (CF-01 + CF-02 + CF-07): una línea de `import` y siete renombrados de parámetro. Devuelven `/public/tournament/:id`, `/public`, `/public/players/:id`, el panel de árbitros y el dashboard pro. **Mayor impacto por línea tocada de toda la auditoría.** Seis son latentes porque el catálogo público no tiene ni un torneo (CF-34), pero **`LiveBar` y `UpcomingPanel` no lo eran**: su lista viene poblada por el seed local de `useDiscover.js:7`, así que `/app/dashboard-pro` caía al `ErrorBoundary` sin necesitar ningún dato (CF-43). **Esos 2 ya están renombrados, desplegados y verificados con sesión real (2026-11-11), el `import` de CF-01 está añadido (`e417129`) y los 5 restantes de CF-07 se cerraron en el mismo lote (`e28f957`), todo desplegado junto. La palanca está agotada: 8 de 8 sitios sin tocar una sola línea de lógica.** Y la verificación ya no depende solo del bundle: interceptando `window.fetch` en la pestaña del despliegue canónico se montaron en vivo la rama del `<Helmet>` de CF-01 (`/public/tournament/777` → consola limpia + `og:title`/`og:url` escritas) y el `.map` de CF-02 (`/public` → tarjeta con "En vivo", "9 rondas", "12 jugadores"). Lo que queda por ver son los **renders con datos reales**, y ahí la palanca vuelve a depender de P0-b: sin torneos en la base, cinco de esos `.map` ni siquiera entran en el cuerpo.
2. **Linter + CI antes que cualquier otra cosa** (CF-30 + infra #37): `eslint` con `no-undef`, `no-shadow` sobre `t` y `react-hooks/exhaustive-deps` en un workflow publicable. Es lo que evita reeditar esta misma lista dentro de tres meses. **Estado 2026-11-11: el linter existe, está desplegado y ya cobró intereses — `no-undef` destapó CF-45 y CF-46, `no-dupe-keys` la CF-47, tres defectos de runtime que no estaban en esta lista. Lo que falta es la segunda mitad: el workflow (infra #37), así que hoy la puerta la ejecuta quien hace `npm run lint`, no el merge.**
3. **Índice público real** (CF-03 + CF-17 + CF-16 + CF-32): pre-render de las 6 páginas públicas, `robots.txt`, `sitemap.xml` dinámico, JSON-LD, `hreflang` y rutas `/es|en|fr|de|pt/`, con `X-Robots-Tag: noindex` en `/app/*`. El canonical por ruta sale de `PUBLIC_URL`, que tras P0-a ya es el dominio correcto. Sin esto el directorio no genera tráfico orgánico.
4. **Cortar el camino crítico** (CF-10 + CF-11): `lazy()` del ChatBot, locale con `import()`, `await import()` de `exportUtils` en el clic de exportar. Baja el chunk de `TournamentDetail` de 1,47 MB a casi nada y el JS inicial a la mitad, sin tocar diseño. **Estado 2026-11-11: CF-11 cerrada y medida (`87147e9`) — `TournamentDetail` de 1,47 MB a 82.086 B (17.212 B gzip) y `exportUtils` convertido en chunk bajo demanda de 729.190 B; en el camino estuvo CF-46, que sacó `exceljs`/`file-saver` del grafo. CF-10 sin empezar y con la cifra re-medida: el inicial sigue en 488.530 B / 151.011 B gzip, porque mover peso de una ruta diferida no toca el crítico.**
5. **Privacidad y despliegue sin sorpresas** (CF-06 + CF-08 + CF-09 + CF-36 + CF-41 + CF-42): los rewrites que faltan en `vercel.json` —incluido `/health/warm`, cuyo arreglo ya está escrito y solo hay que enlazar—, una convención clara para el guard de SPA (hoy hay dos causas de "200 con HTML" y solo una está en la config), SW sin cachear respuestas autenticadas, purga de caché en `logout()`, un `/health` que abra la conexión de verdad, y sustituir el auto-`reload` por el `SWUpdatePrompt` que ya está escrito y muerto.
