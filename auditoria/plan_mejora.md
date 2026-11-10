# Plan de mejora consolidado — Chess Organizers Pro

**Fecha:** 2026-11-10 · **Alcance:** las tres auditorías del repo —
[`_detalle_backend_rutas.md`](_detalle_backend_rutas.md) (57 entradas: 8 CRÍTICO · 21 ALTO · 21 MEDIO · 7 BAJO),
[`_detalle_infra.md`](_detalle_infra.md) (45 entradas: 7 CRÍTICA · 18 ALTA · 19 MEDIA · 1 BAJA) y
[`_detalle_frontend.md`](_detalle_frontend.md) (40 entradas: 7 CRÍTICO · 15 ALTO · 12 MEDIO · 6 BAJO).
**Total consolidado:** 142 entradas · **22 críticas** · **54 altas**.
*Conteos tomados de los cuerpos de cada documento, no de sus cabeceras: `_detalle_backend_rutas.md:5` anuncia 58 hallazgos con 9 críticos y 19 medios, y su cuerpo tiene 57 con 8 críticos (F-01…F-08) y 19 medios + F-30 re-etiquetado; `_detalle_infra.md:403` lista 7 IDs en la fila de 6 críticos. Las cabeceras de los dos documentos de noviembre deberían corregirse a la par que se ataca cada fase.*
**Cómo leer esto:** el orden no es el de la lista de hallazgos, es el de dependencia. `P1` antes que `P5` porque no tiene sentido indexar un directorio cuya fuente de datos está por decidir.

---

## 0. Dashboard: dónde está el dolor

| Bloque | Críticos | Qué rompe | Fase |
|---|---|---|---|
| Integridad competitiva / autorización | F-01…F-08, F-09…F-23, infra #19–#23, CF-08 | cualquier usuario reescribe resultados, borra actas, se hace admin; los pagos de Stripe no activan membresías | **P2** |
| Fuente de verdad y esquema | infra #1–#10, #14–#18, CF-34 | `migrate()` crea 5 de 19 tablas; el directorio real vive en Firebase, no en Supabase | **P1** |
| Topología de despliegue | CF-31, CF-32, CF-33, CF-36, infra #27–#32, #37, #40 | dos sitios Vercel que no son el mismo código; Docker empaqueta el fork obsoleto; sin CI; `/health` miente | **P0 + P4** |
| Crashers de cliente | CF-01, CF-02, CF-07 | 8 páginas/paneles revientan en cuanto hay datos reales | **P3** |
| Visibilidad (SEO + i18n) | CF-03, CF-35, CF-16, CF-17, CF-04 | CSR puro, canonical canibalizado, landing solo en español | **P5** |
| Rendimiento | CF-10, CF-11, CF-05, infra #36, #43–#45 | 1,47 MB en el chunk de torneo; 600 KB de JS antes de pintar en el dominio canónico | **P6** |
| Accesibilidad y deuda | CF-18…CF-30, infra #8, backend F-49…F-57 | WCAG, módulos huérfanos, endpoints muertos | **P7** |

---

## 1. Decisiones bloqueantes que te corresponden a ti (P0)

Ninguna puede la tomar yo sin cambiar cosas visibles o irreversibles. **Ninguna fase posterior es segura hasta responder P0-a.**

| # | Decisión | Opciones | Por qué bloquea |
|---|---|---|---|
| **P0-a** | **Cuál es el sitio canónico.** `www.chessorganizers.com` sirve hoy un proyecto Vercel **distinto** (bundle `index-CbJw2gqu.js`, backend **Firebase**, SEO pre-renderizado, sin `/api`), mientras este repo despliega a `chess-organizers-pro.vercel.app` (`index-DYC_crqD.js`, backend serverless + Supabase). | (i) migrar el repo a www y jubilar el proyecto Firebase; (ii) mantener www con Firebase y tratar este repo como app separada en otro dominio; (iii) consolidar en uno nuevo. | Todo lo de SEO, CORS, rewrites, datos y despliegue cambia de respuesta según la opción. Ahora mismo **un fix de este repo no lo ve ningún usuario del dominio canónico**. |
| **P0-b** | **Fuente de verdad del directorio y los torneos.** En Supabase (este repo) `GET /public/organizers` → `[]`, `/public/stats` → vacío, `/public/tournaments` → `total:"0"`. El contenido que se ve en www está en Firestore. | (i) migrar Firestore → Supabase; (ii) dejar Supabase y reconstruir el catálogo; (iii) Fedora/Firebase como lectura + Supabase como escritura. | Decide si P1 es "migración de datos" o "esquema limpio desde cero". |
| **P0-c** | **¿Existe el dominio `chessorganizers.pro`?** Es `NXDOMAIN` en 8.8.8.8, 8.8.4.4 y 1.1.1.1 simultáneamente, así que no es el problema Aruba de clusters con distinto registro (descartado): o no está registrado, o no tiene delegación. | registrarlo / no usarlo / usar subdominio en .com | Si la marca comercial es ".pro", hay que arreglar DNS antes de anunciar URLs. |
| **P0-d** | **Alcance de la corrección de seguridad.** esa fase toca 22 endpoints y cambia comportamientos que algún cliente puede estar explotando sin saberlo (p. ej. hoy **cualquiera** puede cambiar resultados ajenos). | parchear todo de una vez / por riesgo decreciente / apagar antes las rutas más peligrosas | Decide si hay ventana de ruptura para usuarios existentes. |

> Nota de verificación fallida: `vercel whoami/ls/inspect` no funcionan en esta máquina (`fetch failed` al sacar red desde el proceso Node del CLI; `api.vercel.com` responde 403 por curl). **No hemos confirmado** en qué proyecto Vercel vive www ni sus env vars. Antes de decidir P0-a conviene un `vercel ls` desde una red sin proxy, o entrada directa al dashboard.

---

## 2. Fases

**Esfuerzo:** S ≤ media jornada · M ≤ 2 días · L ≤ 1 semana · XL > 1 semana.
**Criterio de aceptación:** tiene que poder comprobarse sin leer el código (comando, URL o test).

### P1 — Cimientos de datos y esquema
**Por qué va primero:** F-01 y F-07 se arreglan mal si la tabla a la que escriben no existe o tiene dos CHECK distintos. `migrate()` en el arranque (infra #14) hace que el esquema efectivo dependa de **cuándo** cold-eceó cada instancia.

| IDs | Trabajo | Esf. |
|---|---|---|
| infra #1 #2 #3 #15 #17 | Una sola fuente de verdad: `supabase/migration.sql` versionado, aplicado en un paso de despliegue (Management API con PAT, que ya dominamos), con tabla `schema_migrations`. **Borrar el DDL de `api/_src/db/schema.js` y su llamada en runtime.** | M |
| infra #2 | Reconciliar CHECKs (`system` incluye `swiss960`/`roundrobin960` solo en migration.sql) y columnas (`tiebreaks`, `banner_url`, `max_players`, `registration_*`) contra lo que leen `rounds.js:253` y `tournaments.js:73`. | S |
| infra #4 | `ON DELETE CASCADE` en `pairings.white_id/black_id`, o borrado explícito en transacción: hoy eliminar un torneo puede fallar por FK. | S |
| infra #5 #18 | `UNIQUE` real en `players.fide_id` (y en `tournament_players(tournament_id, player_id)`) en lugar del SELECT-previo. | S |
| infra #9 | El shim no expone `db.transaction()` → F-07 y F-30 crashean o dejan escritura parcial. Implementar transacción o reescribir esas rutas a UPDATE condicionado. | M |
| infra #10 + F-27 | `INSERT OR IGNORE` degradado a `INSERT` → jugadores duplicados. Cambiar a `ON CONFLICT DO UPDATE` explícito (el comentario de `supabase.js:36` sobre `RETURNING *` ya está resuelto: `run()` añade `RETURNING *` en `supabase.js:57`). | M |
| infra #42 #43 | Techo global de pool (`max:3` por instancia × N instancias sin límite), `statement_timeout`, `connection_string` con `pool_mode`. | S |
| infra #7 | Índices en las rutas calientes (`tournaments.created_by`, `pairings.round_id`, `tournament_players.player_id`, `incidents.tournament_id`) — medido con `EXPLAIN`, no a ojo. | S |

**Criterio de aceptación:**
1. `GET /health` con comprobación real devuelve `db:ok` tras un despliegue desde cero sobre una base **vacía**.
2. `POST /tournaments` → `POST /rounds` → `PATCH /rounds/:rid/pairings` → `DELETE /tournaments/:id` completan sin `500` ni FK violation.
3. Inscripción duplicada simultánea del mismo `fide_id` → 1 fila, no 2.
4. `git grep -l "CREATE TABLE" api/_src` devuelve 0 resultados.

### P2 — Integridad competitiva y autorización
**El de mayor valor comercial:** hoy un usuario autenticado cualquiera puede reescribir la clasificación de cualquier torneo del mundo (`api/_src/routes/rounds.js:224-235`) y borrar actas de arbitraje sin traza (`api/_src/routes/incidents.js:51-54`). Eso, para un producto que vende gestión de torneos FIDE, es riesgo de existencia.

| IDs | Trabajo | Esf. |
|---|---|---|
| F-01…F-08, F-09–F-23, infra #19–#23 | **Un helper único de autorización por recurso.** La causa raíz es que `authenticate` se aplica siempre y la comprobación de propiedad a veces, con cuatro estilos conviviendo (`created_by = ?`, `isArbiterOf()`, `JOIN … t.created_by = ?`, y ninguno). Crear `loadOwnedTournament(db, {tournamentId, userId})` / `loadOwnedPairing(...)` y migrar las 26 rutas a él. | L |
| F-05 + infra #20 | `POST /auth/register` acepta `role` del cliente → escalada a admin. Ignorar el campo; el rol solo por migración administrada. | S |
| F-06 | Webhook de Stripe roto por **orden de middlewares** → los pagos no activan membresías. Es dinero perdido desde hace tiempo. Reordenar (raw body antes del `express.json`) + verificar firma + reintentar eventos ya perdidos. | M |
| F-09 F-10 F-17 F-19 F-20 F-22 | IDOR de lectura: emparejamientos, inscritos, emails de todos los organizadores, borradores sin auth, API key que lee todos los torneos, notas internas de árbitro. | M |
| F-18 | El filtro público `status != 'pending'` no excluye `draft`: **los borradores son públicos**. Bloquea P5 (no indexar borradores). | S |
| F-24 F-25 F-28 F-41 | IA y registro sin autenticación ni límite, enumeración de emails, rate limiting solo en `/auth`. | M |
| F-21 | SSRF en webhooks: URL arbitraria desde el servidor. Allowlist de esquemas + bloqueo de rangos privados. | S |
| F-29 | Boletín: sin propiedad y **XSS almacenado** en el HTML del newsletter. | M |
| CF-08 | El service worker cachea respuestas autenticadas y `logout()` no purga nada → en un portátil compartido de torneo el siguiente usuario lee los inscritos del anterior offline. Mismo commit que el de autorizacíon. | S |
| F-11 F-12 F-13 F-14 F-15 F-16 | Escritura entre inquilinos en ligas/matches, más una comprobación de propiedad que es **tautología** (F-14). | M |

**Criterio de aceptación:**
1. Suite de cross-tenant: para cada una de las 26 rutas, una prueba con **dos** usuarios (`A` crea, `B` intenta leer/escribir) → `403`/`404` para B. Sin suite, no declarar P3 cerrado (ver §3).
2. Un pago de prueba en Stripe activa la membresía y queda trazado en `user_memberships`.
3. `POST /auth/register` con `{"role":"admin"}` crea usuario con `role='organizer'`.
4. La home del ChatBot ya no ofrece IA ilimitada anónima (`/ai/fide` requiere auth + límite).

### P3 — Crashers del cliente y puerta de calidad
**El mejor ratio líneas-toadas/impacto del repo.** Ocho fallos que hoy **no se ven solo porque la base está vacía** (CF-34): en cuanto el primer torneo real exista, caen 3 páginas públicas y 3 paneles.

| IDs | Trabajo | Esf. |
|---|---|---|
| CF-01 | `client/src/pages/PublicTournament.jsx:80` usa `<Helmet>` sin importar `react-helmet-async` → `ReferenceError` en `/public/tournament/:id`, la URL que se comparte por WhatsApp. Es el **único JSX indefinido de los 98 archivos** del cliente (AST verificado). | S (1 línea) |
| CF-02 + CF-07 | `t` de i18n ensombrecida por el parámetro del `map` en 8 archivos → `TypeError: t is not a function`: `pages/PublicTournamentsList.jsx:132` (143/147/150), `pages/PublicPlayerProfile.jsx:87` (95/103), `pages/ArbiterTournamentsList.jsx:41` (49/53), `pages/PlayerDashboard.jsx:85` (95,115-118), `pages/DashboardPro.jsx:90` (102-104), `components/Discover/LiveBar.jsx:20`, `components/Discover/UpcomingPanel.jsx:20`. Renombrar a `(tr)`. **Falsos positivos descartados:** `ChatBot.jsx:85 buildFAQ(t)` y `PublicTournament.jsx:214` sí funcionan. | S (7 renombrados) |
| CF-30 | `client/package.json:6-10` no tiene ESLint ni Prettier ni tests. `no-undef` + `no-shadow` sobre `t` habrían bloqueado **los 8 anteriores en el commit**. Añadir scripts + config + `lint` en CI. | M |
| infra #37 + CF-30 | `.gitignore:15` excluye `.github/workflows/` → el workflow existe en disco pero **nunca se publica**. Sacar el patrón, commitear `ci.yml` (lint + build + smoke). | S |
| CF-05 | `client/src/api/client.js:29-42` convierte un `TypeError` en "guardado en cola" → la UI miente sobre mutaciones que no ocurrieron. Distinguir `err instanceof TypeError`, añadir timeout. | S |
| CF-05 + CF-20 | Métodos muertos del cliente de torneo sin `t()` en el camino crítico y 3 métodos del cliente (`searchTournaments`, `getDirectory`, `followEntity`) sin backend (CF-20) — borrar o implementar. | S |

**Criterio de aceptación:**
1. `curl -s <url>/public/tournament/<id real>` + navegador: sin `ErrorBoundary`, con `<title>` correcto.
2. `/public` y `/public/players/:id` renderizan con datos reales (cargar 1 torneo semilla y comprobar).
3. `npm run lint` en verde en CI, con `no-undef` y `no-shadow` activos, y el pipeline bloqueando el merge.
4. Un 500 del API muestra error en la UI, no "guardado".

### P4 — Despliegue canónico y operación
**Depende de P0-a.** Sin él, arreglar cosas aquí no llega a nadie.

| IDs | Trabajo | Esf. |
|---|---|---|
| CF-31 CF-33 | Consolidar en **un** proyecto Vercel canónico con `PUBLIC_URL` real; dejar el otro como preview o eliminarlo. Incluye mover el pre-render y el SEO que hoy solo tiene www. | L |
| CF-06 | `vercel.json` no tiene rewrite para `/groups/(.*)` ni `/team_members/(.*)`: caen en `/(.*)→/index.html`, responden **200 con HTML** y el cliente lo pinta como éxito → editar secciones y quitar miembros falla solo en producción y en silencio. | S |
| infra #33 | Unificar configs de despliegue (existe un `client/vercel.json` propio con solo el catch-all). | S |
| CF-36 + infra #30 | `/health` devuelve literales `{"status":"ok","msg":"no-db"}` (`api/_src/index.js:41-42`): no abre conexión. Hacer que compruebe DB real y lo colgar del monitor + del `crons` de calentamiento. | S |
| infra #27 #28 #29 #31 #32 | El `Dockerfile` empaqueta `server/` (fork obsoleto), `docker-compose.yml` no pasa `DATABASE_URL`/`DATABASE_POOLER_URL`, `.env.production.example` no contiene la variable que el código pide, `deploy/nginx.conf` no sirve la SPA ni proxya media API, y nginx no arranca porque la clave privada no está donde el config la busca. **El stack Docker hoy no despliega nada usable.** | M |
| infra #40 + memoria de máquina | Secretos en el árbol de trabajo (`.env` commiteable, JWT con default `chess-organizers-dev-secret-change-in-prod` en `api/_src/config.js:30`). Rotar, sacar del índice, fallar en `NODE_ENV=production` si falta `JWT_SECRET`. | S |
| CF-09 | `main.jsx:15-27` hace `SKIP_WAITING` + `window.location.reload()` → un deploy tira el trabajo sin guardar de un árbitro a mitad de ronda. Activar el `SWUpdatePrompt` que ya está escrito y **muerto** (`components/SWUpdatePrompt.jsx:12` escucha un evento que nadie dispatchea). | S |
| infra #38 #39 | Backups reales del stack actual (no del SQLite documentado en `PRODUCTION.md`, que no existe en este stack) y observabilidad mínima más allá de `morgan` a stdout. | M |
| CF-40 | Cold start de 5,85 s en `/api/v1/health`. Ver P6 infra #44. | M |

**Criterio de aceptación:**
1. `curl -sI https://<canónico>/api` y `…/groups/1` → JSON, nunca `text/html`.
2. `GET /health` pasa a `db:error` si se desconecta Supabase (comprobado).
3. `docker compose up` levanta y sirve SPA + API en el mismo dominio canónico.
4. Publicar un deploy mientras hay un formulario abierto muestra el aviso de actualización y **no** recarga solo.
5. `git log -p --all -S'JWT_SECRET'` sin secretos vivos; `JWT_SECRET` de producción distinto y rotado.

### P5 — Hacerlo visible: SEO + i18n
**Aquí está el crecimiento, pero solo después de P3 (crashers), P2-F18 (no indexar borradores) y P0-a/b (qué sitio, qué datos).**

| IDs | Trabajo | Esf. |
|---|---|---|
| CF-03 + CF-32 | Pre-render de las 6 páginas públicas (`Landing`, `/public/tournaments`, `/public/organizers`, `/public/players`, `/directory`, `/newsletter`) con `vite-plugin-ssg` o equivalente. Hoy el `<body>` de www son **760 B**: sin JS no hay ni un titular ni un enlace interno; Google lo renderiza, Bing / buscadores de IA / scrapers de WhatsApp, X y Facebook no. | L |
| CF-03 | `public/robots.txt` real + `sitemap.xml` dinámico desde `/public/tournaments`. En este despliegue `/robots.txt` responde **200 con HTML** por el catch-all. | S |
| CF-03 | `og-image.png` (lo referencia `pages/Landing.jsx:63` y **no existe** en `client/public/`) + JSON-LD `SportsEvent` / `Organization` / `ProfilePage` (hoy: 0 bloques `ld+json` en `client/src`). | M |
| CF-35 | Canonical **idéntico para todas las rutas** en www → `/pricing`, `/directory`, `/search` no posicionan nunca. Canonical por ruta derivado de `PUBLIC_URL` (hoy hay literales `https://chess-organizers-pro.vercel.app` en `PublicTournament.jsx:86`, `PublicOrganizerProfile.jsx:45`, `PublicPlayerProfile.jsx:40`) y añadir las páginas comerciales al sitemap. | M |
| CF-17 | Añadir `Helmet` a las 6 páginas públicas que no lo tienen (`PublicTournamentsList`, `PublicPlayersSearch`, `PublicOrganizersList`, `PricingPage`, `Newsletters`, `LegalPage`) y tener en cuenta que `react-helmet-async` **no limpia** el título al desmontar → `/public` hereda el de la Landing. | M |
| CF-16 | `document.documentElement.lang` nunca cambia: `<html lang="es">` queda fijo para siempre. Añadir `lang` por idioma + rutas con prefijo `/es/en/fr/de/pt` + `hreflang`. Hoy **no existe ninguna ruta por idioma**, así que los 5 idiomas son invisibles para el indexador. | L |
| CF-04 | `pages/Landing.jsx` (y `DirectoryPage`, `EnlacesPage`, `EventPage`, `LegalPage`, `SearchPage`, `EmbedTournament`, `LeagueDetailPage`, `NotificationsPage`, `ScannerPage`) sin `useI18n` ni `LangSwitcher`. Pasarlas a i18n. | L |
| CF-04 | Quitar o etiquetar la prueba social fabricada: `FEATURED_TOURNAMENTS` (`Landing.jsx:25-32`) presentados como torneos reales organizados con el producto, y contadores `end={24}/{500}/{100}` (`Landing.jsx:143-151`) en contradicción con `api.public.stats()`. Riesgo comercial además de SEO. | S |
| CF-21 | `/search` está pública pero llama a `api.listTournaments()` (requiere JWT) y tapa el error con `.catch(()=>{})` → buscador vacío para un anónimo. Añadir variante pública. | M |
| CF-29 | `/t/:slug` promete slugs que no existen: `slug` no es columna de `tournaments` (solo de `membership_plans`, `supabase/migration.sql:218`) → siempre cae al id y no hay URL semántica. Añadir columna + backfill si el SEO de eventos importa. | M |

**Criterio de aceptación:**
1. `curl -s <canónico>/public/tournament/<id>` con JS desactivado contiene nombre, ciudad, fechas y al menos un enlace interno.
2. `/robots.txt` y `/sitemap.xml` devuelven `content-type` correcto y URLs reales; el sitemap incluye las páginas comerciales.
3. Dos `curl -s` de rutas distintas devuelven `canonical` **distintos**.
4. Lighthouse SEO > 90 en las 6 páginas públicas; Search Console con páginas indexadas > 0.
5. Un usuario nuevo en `navigator.language = de-DE` aterriza en una landing en alemán con `/de/` en la URL.

### P6 — Rendimiento
**El que más se nota sin cambiar diseño.** Medido en `client/dist`, no estimado.

| IDs | Trabajo | Esf. |
|---|---|---|
| CF-11 | `client/src/pages/TournamentDetail.jsx:9` → chunk de **1,47 MB (430 KB gzip)**: `utils/exportUtils.js:1-4` importa estático `jspdf`, `jspdf-autotable`, `exceljs`, `file-saver` y se descargan al abrir el torneo, no al pulsar exportar. `await import()` dentro del `onClick`. | S |
| CF-10 | JS inicial **487 KB crudo / 150 KB gzip** + 77 KB CSS: los 5 idiomas (165 KB de fuente, `i18n/context.jsx:2-6`), el ChatBot entero (821 líneas, `App.jsx:8` sin `lazy`) y el corpus de las Leyes FIDE van en el chunk bloqueante. Lazy del ChatBot, `import()` del locale activo, `manualChunks` en `vite.config.js`. | M |
| CF-27 | 19 imágenes, **1** con `loading="lazy"` y ninguna con `width`/`height` → CLS en listas públicas. Dos `onError={(e)=>{e.target.src=''}}` (`TournamentDetail.jsx:1006,1022`) que re-disparan el evento. | S |
| CF-23 | `PublicTournament.jsx:42-51` abre una conexión SSE nueva en cada clic de pestaña (dependencias del efecto incluyen dos `useCallback` que dependen de `selectedGroup`) y `es.onerror = () => {}` corta el reintento sin aviso. `ArbiterPanel.jsx:90-104` sí tiene backoff: copiar. | S |
| CF-22 | Orden muerto en `PublicTournamentsList.jsx:26` (`params.sort = 'player_count'; delete params.sort`) y orden aplicado en cliente **después** de paginar → lista mal ordenada desde la página 2. | S |
| infra #44 | Cold start: 28 routers + 11 sentencias DDL + handshake TLS en cada arranque (relacionado con quitar `migrate()` del arranque en P1). | M |
| infra #36 | Subidas de 50 MB escritas en el filesystem **efímero** de la función y leídas desde otra invocación (`F-26` Comprueba la cuota después de escribir). Pasar a Storage. | M |
| infra #41 #45 | Rate limiting solo en `/auth`; trabajo pesado síncrono dentro de la petición. | M |
| CF-38 | `/assets/*` en www con `max-age=0, must-revalidate` (los headers del `vercel.json` del repo no aplican en ese proyecto) y ~600 KB de JS comprimido (1,94 MB raw) antes de hidratar. | M |

**Criterio de aceptación:**
1. `TournamentDetail-*.js` < 200 KB raw; el chunk inicial < 90 KB gzip.
2. Lighthouse: LCP < 2,5 s en 4G simulada y CLS < 0,1 en `/public/tournaments`.
3. `curl -sI` de `/assets/*` → `immutable, max-age=31536000` en el dominio canónico.
4. Cold start del API < 1,5 s medido desde el log de la función.

### P7 — Accesibilidad, higiene y deuda
Se puede ir repartiendo entre las fases anteriores; no justifica una ventana propia salvo el sprint de a11y.

| IDs | Trabajo | Esf. |
|---|---|---|
| CF-18 | Cero `aria-live`/`role="status"`/`role="alert"` en `client/src`: Toasts, hilo del ChatBot (`ChatBot.jsx:708`), esqueletos y banners de error son invisibles para lector de pantalla. | S |
| CF-24 | `LangSwitcher.jsx:19-33` sin `aria-expanded`/`aria-haspopup`/`role="menu"`/`Escape`; modal de `DirectoryPage.jsx:134-161` sin `role="dialog"`, `aria-modal` ni foco inicial/restaurado; filtros sin `<label>` (`DirectoryPage.jsx:113,122-125`); formularios de `PublicTournamentsList.jsx:80-108` que solo usan `placeholder` (desaparece al escribir). | M |
| CF-19 | `prefers-reduced-motion` ausente en todo `client/` con 5 keyframes infinitos en `Landing.jsx:67-79` y `scrollIntoView({behavior:'smooth'})` en cada mensaje del ChatBot (`ChatBot.jsx:150`). | S |
| CF-25 | `window.open` sin `noopener` en 6 sitios (`ArbiterPanel.jsx:397,413`, `Dashboard.jsx:86`, `TournamentDetail.jsx:198,255,288`); `Dashboard.jsx:86` abre `tournament.source_url`, URL controlada por el usuario → tabnabbing. | S |
| CF-26 | `client/public/` sin `favicon.ico` ni `apple-touch-icon`; `manifest.json:11` con un solo icon SVG `sizes:"any"`, sin 192/512 PNG ni `screenshots`/`shortcuts`. | S |
| CF-28 | 8 módulos huérfanos (el más caro: `components/ArbiterAssistant.jsx`, RAG local de 27 KB que duplica el ChatBot y nadie monta). | S |
| CF-29 | Rutas duplicadas `/newsletter` + `/newsletters` (`App.jsx:124-125` y 149-150); `SearchPage`/`DirectoryPage` montadas pública y privada. | S |
| CF-26 (frontend) | `Newsletters.jsx:73` con `dangerouslySetInnerHTML` sobre una literal de i18n: hoy inocuo, footgun mañana. `ChatBot.jsx:305-308`: el `setTimeout` del filtro de 25 s nunca se cancela → unhandled rejection. `Landing.jsx:271` enlaza a `#features`, que no existe en la página. `index.css:6` declara `Inter` que nadie carga. | S |
| backend F-49…F-57 | API key por query string, `last_used_at` escrito en cada petición, `validate.js` que no espera la consulta (siempre "existe"), COUNT reconstruido con regex sobre el SQL, errores de BD al cliente, mensajes sin límite, HTML construido con el nombre del torneo sin sanear, fallos convertidos en `200 null`, número comparado con string. | M |
| infra #8 | Tabla muerta `tiebreak_config`. | S |

**Criterio de aceptación:** `npx axe <url>` sin violaciones `serious`/`critical`; teclado completo para abrir/cerrar el LangSwitcher y el modal del directorio; `Lighthouse a11y > 90`; bundle sin los 8 módulos huérfanos.

---

## 3. Estrategia de verificación (sin esto P2 y P3 no se pueden cerrar)

Las tres auditorías nacen de un límite real: el ejecutor de shell devolvía stdout vacío, así que **no se ejecutó nada**. Esta ronda sí ejecutó (curl, DNS, navegador, AST propio), pero sigue sin haber forma de probar las rutas.

Orden que propongo, en escalones:

1. **Lint + build como puerta** (P3, antes que nada): `no-undef`, `no-shadow` sobre `t`, `react-hooks/exhaustive-deps`. Cuesta medio día y habría impedido 8 de los 9 críticos del cliente.
2. **Smoke contra producción**: extender `scripts/audit20.mjs` a una prueba por endpoint del dominio canónico que exija `content-type: application/json` y status esperado. Detecta CF-06 y CF-31 en cuanto existan.
3. **Suite cross-tenant** (bloqueante para P3): usuario A crea torneo/round/pairing/incident; usuario B intenta cada operación → `403`/`404` y datos de A intactos. Sin esto no hay forma honesta de afirmar que F-01…F-23 están arreglados.
4. **Comprobaciones en el `health`**: DB real, no literales (CF-36). Es lo que hace que el paso 2 signifique algo.
5. **Un dato semilla en producción** (o staging contra la misma imagen): varios de los crashers del cliente son latentes precisamente porque no hay torneos. Un torneo de prueba visible en staging los haría aparecer en segundos.

---

## 4. Qué se haría en la primera semana si solo se puede una

| Orden | Trabajo | IDs | Esf. |
|---|---|---|---|
| 1 | import de `Helmet` que faltaba | CF-01 | minutos |
| 2 | los 7 renombrados de `t` | CF-02, CF-07 | <1 h |
| 3 | ignorar `role` en el registro | F-05, infra #20 | <1 h |
| 4 | rewrites `/groups` y `/team_members` | CF-06 | <1 h |
| 5 | `health` que consulte la base de verdad | CF-36, infra #30 | <2 h |
| 6 | ESLint + workflow publicable | CF-30, infra #37 | medio día |
| 7 | `await import()` de `exportUtils` en el clic | CF-11 | 1 h |
| 8 | SW sin cachear prefijos autenticados + purga en `logout()` | CF-08 | 2 h |
| 9 | ordenar el webhook de Stripe y reenviar eventos perdidos | F-06 | 1 día |
| 10 | P0-a y P0-b respondidos con datos del dashboard de Vercel | — | tu decisión |

Esa semana no cierra P1 ni P2 (que son L), pero desactiva los tres críticos del cliente, la escalada a admin, la fuga de caché, dos fallos silenciosos de producción y el chunk de 1,47 MB — y deja la red de seguridad montada para el resto.

---

## 5. Riesgos y cosas que no arregla este plan

- **El build de `www.chessorganizers.com` no sale de este working tree** (su `index.html` local no contiene las etiquetas OG que sirve www). Cualquier plan que asuma "arreglo esto y sube el tráfico del dominio" necesita primero P0-a.
- **No verificamos indexación real** (`site:` en buscadores, Search Console). Que el HTML tenga SEO no implica que posicione.
- **La topología de Vercel se infirió por DNS + ETags + nombres de bundle** porque el CLI no tiene red en esta máquina. Confirmar desde el dashboard antes de tocar DNS ni borrar proyectos.
- P1 y P2 cambian comportamiento de escritura: hacen falta los escalones 3 y 5 de §3 **antes** de cerrarlos, no después.
- El plan no toca el fork obsoleto `server/` ni `api/package.json` más allá de lo necesario para que el Dockerfile empaquete lo correcto (infra #27). Borrar `server/` es una decisión aparte.
