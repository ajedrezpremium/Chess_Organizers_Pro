# Plan de mejora consolidado — Chess Organizers Pro

**Fecha:** 2026-11-10 · **Alcance:** las tres auditorías del repo —
[`_detalle_backend_rutas.md`](_detalle_backend_rutas.md) (57 entradas: 8 CRÍTICO · 21 ALTO · 19 MEDIO · 9 BAJO),
[`_detalle_infra.md`](_detalle_infra.md) (45 entradas: 7 CRÍTICA · 19 ALTA · 18 MEDIA · 1 BAJA) y
[`_detalle_frontend.md`](_detalle_frontend.md) (43 entradas: 8 CRÍTICO · 13 ALTO · 15 MEDIO · 7 BAJO).
**Total consolidado:** 146 entradas · **23 críticas** · **53 altas** · 53 medias · 17 bajas. (De las 4 últimas: `CF-44`, MEDIO, sigue **sin fase asignada** porque su arreglo es de backend; `CF-45`, `CF-46` y `CF-47` las destapó ESLint al montar la puerta de calidad y están **cerradas y desplegadas** (`b1ca029`); `CF-48` apareció verificando en vivo y está **cerrada** (`e1b36b6`). Las cuatro, en `_detalle_frontend.md` §6.)
*Conteos reproducibles desde los cuerpos de cada documento (encabezados `###` y viñetas de hallazgo, deduplicados por ID), no desde sus cabeceras: `_detalle_backend_rutas.md:5` anuncia 58 hallazgos con 9 críticos y 19 medios, y su cuerpo tiene 57 con 8 críticos (F-01…F-08); `_detalle_infra.md:403` lista 7 IDs en la fila de "6" críticos y su tabla de resumen suma 39 de las 45 entradas numeradas (le falta el #15 en la fila de Altas). Las cabeceras de los dos documentos de noviembre deberían corregirse a la par que se ataca cada fase.*
**Cómo leer esto:** el orden no es el de la lista de hallazgos, es el de dependencia. `P1` antes que `P5` porque no tiene sentido indexar un directorio cuya fuente de datos está por decidir.

---

## 0. Dashboard: dónde está el dolor

| Bloque | Críticos | Qué rompe | Fase |
|---|---|---|---|
| Integridad competitiva / autorización | F-01…F-08, F-09…F-23, infra #19–#23, CF-08 | cualquier usuario reescribe resultados, borra actas, se hace admin; los pagos de Stripe no activan membresías | **P2** |
| Fuente de verdad y esquema | infra #1–#10, #14–#18, CF-34 | `migrate()` crea 5 de 19 tablas con DDL divergente del real; el catálogo público está vacío sobre una base conectada | **P1** |
| Topología de despliegue | CF-32, CF-33, CF-36, CF-42, infra #27–#32, #37 | `/robots.txt` y `/sitemap.xml` devuelven HTML; `/health` miente; Docker empaqueta el fork obsoleto; sin CI | **P4** |
| Crashers de cliente | CF-01, CF-02, CF-07, CF-43 | 8 páginas/paneles revientan; **los 8 arreglados y desplegados** (`dc50baf`, `e417129`, `e28f957`, 2026-11-11) y **verificados**: CF-43 con sesión real, CF-01/CF-02 en vivo con `fetch` interceptado. **Queda por ver el render con datos reales** (P0-b) en 5 de esas páginas, que hoy ni siquiera entran en el `.map` porque el catálogo está vacío (CF-34) | **P3** |
| Visibilidad (SEO + i18n) | CF-03, CF-16, CF-17, CF-04 | CSR puro, 806 B de index sin metas, sin robots/sitemap/JSON-LD, landing solo en español | **P5** |
| Rendimiento | CF-10, CF-11, CF-05, infra #36, #43–#45 | 1,47 MB en el chunk de torneo; 163 KB gzip en el crítico de la home | **P6** |
| Accesibilidad y deuda | CF-18…CF-30, infra #8, backend F-49…F-57 | WCAG, módulos huérfanos, endpoints muertos | **P7** |

---

## 1. Decisiones bloqueantes

### 1.a Resuelta (2026-11-10, por el dueño del proyecto)

> **El sitio canónico es `https://chess-organizers-pro.vercel.app/`**, servido desde este repo. `www.chessorganizers.com` queda fuera del objetivo.

Qué cambia esto en el plan:

- **P4 y P5 se escriben contra *.vercel.app**, no contra www. Todas las métricas de "el dominio canónico" en `_detalle_frontend.md` §6 (canonical canibalizado, CORS de www, error de Firebase, `/assets` sin cache) pasan a ser **problemas de otro proyecto**: se documentan y se ignoran salvo que se decida redirigir.
- **P5 se abarata:** los `og:url`/`canonical` hardcodeados (`Landing.jsx:62-64`, `PublicTournament.jsx:86`, `PublicOrganizerProfile.jsx:45`, `PublicPlayerProfile.jsx:40`) ya apuntan al dominio correcto. CF-17 deja de ser urgente.
- **CF-38 (assets sin `immutable` en www) se cierra aquí**: el despliegue de este repo **sí** tiene los headers correctos (`vercel.json:69-73`, verificado). Queda fuera de alcance.
- **Nueva decisión derivada, no bloqueante:** qué hacer con www mientras siga vivo — 301 a vercel.app, jubilarlo, o mantenerlo como marketing site. Con dos sitios publicando contenido distinto bajo la misma marca, los buscadores y los clientes ven dos productos que no concuerdan.

### 1.a.bis Re-verificado el 2026-11-11 contra el host canónico

Vuelta de tuerca a las sondas, ya con `*.vercel.app` como único objetivo. Cuatro cosas cambiaron de sitio:

| Afirmación de la auditoría | Estado tras la nueva medición |
|---|---|
| Cold start de 5,85 s | **Era de www**, no de aquí. `/health` tarda 0,36 s tras 45 s de reposo y 0,29 s caliente. El cold start del canónico sigue **sin medir** (hace falta una instancia de varios minutos sin tráfico o el log de la función). |
| `/health/warm` devuelve HTML por falta de rewrite | **Confirmado**, sigue `200 text/html` (0,21 s). El cron sigue comprando 806 B de SPA. CF-41 intacto. |
| "Las rutas de API sin rewrite devuelven HTML" | **Confirmado y ampliado**: `/groups/1`, `/team_members/1`, `/robots.txt`, `/sitemap.xml` → HTML con `x-vercel-cache: HIT`. Pero `/newsletter`, `/ai` y `/stats` también devuelven HTML **con rewrite correcto** (`MISS`): es otra causa, dentro de Express → **hallazgo nuevo CF-42**. |
| El directorio está vacío porque no hay torneos | **Confirmado**: `/public/organizers` → `[]` y `total:"0"`, con la base viva (`users/1` devuelve el seed, `tournaments/999999` da 404 JSON). Sigue siendo P0-b, no una caída. **Y ojo con `/discover`:** responde JSON pero **no prueba nada de la base** — `services/discover.js:89-90` mezcla siempre el fichero curado `api/_src/data/featured-events.js`, así que su `status:"live"` (Olimpiada de Samarcanda, "Round 9") es contenido estático servido por la función, no un torneo de Supabase. |
| Los 8 crashers de cliente son "latentes, se activan con datos reales" | **FALSO para dos de ellos → nuevo hallazgo CF-43, y es CRÍTICO.** El seed que `useDiscover.js:7` pone como estado inicial hacía que `LiveBar.jsx:20` y `UpcomingPanel.jsx:20` entraran en el `.map` **en el primer render**, sin BD y sin sesión de datos: `/app/dashboard-pro`, que es la entrada "Panel" del menú lateral (`Layout.jsx:52`), caía al `ErrorBoundary`. Consecuencia de planificación: **P3 dejó de esperar a P0-b** — y es lo que se hizo primero: `dc50baf`, desplegado y verificado con sesión real el 2026-11-11. |

### 1.b Quedan estas

| # | Decisión | Opciones | Por qué bloquea |
|---|---|---|---|
| **P0-b** | **Cómo se llena el catálogo.** El despliegue canónico responde `[]` en `/public/organizers`, `/public/federations` y `total:"0"` en `/public/tournaments`. **La base de datos no está caída: está conectada y vacía de torneos** — `_detalle_frontend.md` CF-34 lo prueba con `users/1` devolviendo el seed, `tournaments/999999` dando 404 y `/newsletter/list` pidiendo token. | (i) importar los torneos/organizers que hoy viven en Firestore de www; (ii) empezar de cero y sembrar 2-3 torneos de prueba en vercel.app; (iii) dejarlo vacío y atacar solo la parte privada | Es el **primer blocker que queda** para P5 (SEO del directorio no tiene nada que indexar) y para hacer **reproducibles seis** de los crashers de P3. **Ojo, no bloquea P3 entero:** CF-43 (`/app/dashboard-pro`) ya se arregló, desplegó y verificó sin tocar datos (2026-11-11). |
| **P0-c** | **¿Existe el dominio `chessorganizers.pro`?** Es `NXDOMAIN` en 8.8.8.8, 8.8.4.4 y 1.1.1.1 simultáneamente, así que no es el problema Aruba de clusters con distinto registro (descartado): o no está registrado, o no tiene delegación. | registrarlo y apuntar a vercel.app / no usarlo / seguir con *.vercel.app | Si la marca comercial es ".pro", hay que arreglar DNS antes de anunciar URLs. Con P0-a resuelto, esto decide si *.vercel.app es provisional o definitivo. |
| **P0-d** | **Alcance de la corrección de seguridad.** P2 toca 22 endpoints y cambia comportamientos que algún cliente puede estar explotando sin saberlo (p. ej. hoy **cualquiera** puede cambiar resultados ajenos). | parchear todo de una vez / por riesgo decreciente / apagar antes las rutas más peligrosas | Decide si hay ventana de ruptura para usuarios existentes. |

> Nota de verificación fallida: `vercel whoami/ls/inspect` no funcionan en esta máquina (`fetch failed` al sacar red desde el proceso Node del CLI; `api.vercel.com` responde 403 por curl). **No hemos confirmado** qué variables de entorno tiene el proyecto de vercel.app — en concreto si `DATABASE_URL` apunta al mismo proyecto Supabase que el `.env` local. La topología se inferó por DNS, ETags, nombres de bundle y sondas HTTP contra el despliegue.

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
**El mejor ratio líneas-tocadas/impacto del repo.** Ocho fallos. **Ocho ya arreglados y desplegados** (`dc50baf` el 2026-11-11; `e417129` + `e28f957` en el lote P3 del mismo día). Verificación: CF-43 con sesión real; CF-01 y CF-02 en vivo en el despliegue canónico interceptando `window.fetch` con un fixture (el `<Helmet>` monta y escribe `og:title`/`og:url`; la tarjeta de `/public` sale con las tres cadenas de `t()`), más el A/B del bundle y el escáner AST que ahora da **0 sitios**.

**Fase cerrada el 2026-11-11 salvo el CI.** La puerta de calidad está montada (`b1ca029` + `6591db7`) y `CF-05`/`CF-20` también (`d16b90a`). Lo único que sobrevive de la fase es **infra #37**: mientras `.gitignore:15` excluya `.github/workflows/`, el `npm run lint` no bloquea nada en un pipeline — funciona localmente y en el pre-commit del que lo ejecute. Los cinco renders restantes siguen necesitando el primer torneo real (P0-b), pero ya no para arreglarlos sino para confirmarlos.

| IDs | Trabajo | Esf. |
|---|---|---|
| **CF-43** ✅ | **Cerrado: hecho en `dc50baf`, en producción** (deploy CLI 2026-11-11 03:58 UTC, sin `git push` — ver CF-43 en `_detalle_frontend.md`) **y verificado con sesión real.** `/app/dashboard-pro` (entrada "Panel" del menú lateral, `Layout.jsx:52`) caía al `ErrorBoundary` en el primer render: `useDiscover.js:7` inicializa con `LIVE_SEED` poblado, y `LiveBar.jsx:20` + `UpcomingPanel.jsx:20` ensombrecían la `t` de i18n sobre una lista que **nunca** está vacía (`services/discover.js:89-90` garantiza que la rama API tampoco la devuelve vacía). Probado en el bundle vivo: el chunk desplegado es idéntico byte a byte al build corregido. | S (6 líneas) |
| CF-01 ✅ | `client/src/pages/PublicTournament.jsx:80` usa `<Helmet>` sin importar `react-helmet-async` → `ReferenceError` en `/public/tournament/:id`, la URL que se comparte por WhatsApp. Es el **único JSX indefinido de los 98 archivos** del cliente (AST verificado). **Import añadido (`e417129`), probado en el chunk (A/B del artefacto en CF-01 de `_detalle_frontend.md`) y desplegado en el lote P3.** **Y verificado en vivo el 2026-11-11** sin fila en la base: interceptando `window.fetch` en la pestaña del despliegue canónico y navegando por cliente a `/public/tournament/777` con un fixture, el `<head>` queda con `description`/`og:title`/`og:url` escritas por Helmet y consola limpia — es la rama exacta que antes reventaba. | S (1 línea) |
| CF-02 + CF-07 ✅ | `t` de i18n ensombrecida por el parámetro del `map` en 7 sitios → `TypeError: t is not a function`: `pages/PublicTournamentsList.jsx:132` (143/147/150), `pages/PublicPlayerProfile.jsx:87` (95/103), `pages/ArbiterTournamentsList.jsx:41` (49/53), `pages/PlayerDashboard.jsx:85` (95,115-118), `pages/DashboardPro.jsx:90` (102-104), `components/Discover/LiveBar.jsx:20`, `components/Discover/UpcomingPanel.jsx:20`. Renombrar a `(tr)`. **HECHOS LOS 7:** 2 en `dc50baf` y los 5 restantes en `e28f957`, desplegados en el lote P3. Escáner AST (`@babel/parser`) sobre los 116 archivos de `client/src`: **0 sitios** donde el parámetro del callback se invoque como función; el mismo escáner sobre el árbol previo marca **7**, y con las mismas líneas que la tabla de `_detalle_frontend.md` (el método original era `acorn-jsx`, aquí `@babel/parser`, y los dos dan la lista). El barrido ampliado a `filter`/`reduce`/`some`/`sort` no encontró ningún caso fuera de la lista. **Falsos positivos descartados:** `ChatBot.jsx:85 buildFAQ(t)` y `PublicTournament.jsx:214` sí funcionan. | S (5 renombrados) |
| CF-30 ✅ | **Cerrado el 2026-11-11 (`b1ca029` + `6591db7`), en producción.** ESLint 9 con config plano en `client/eslint.config.js`, scripts `lint`/`lint:fix` y `eslint`+`globals`+3 plugins como devDependencies. `no-undef`, `no-shadow`, `no-dupe-keys`, `react-hooks/rules-of-hooks` en error; `exhaustive-deps` y `no-unused-vars` en aviso. Primera pasada: **497 errores → 0** (con `b1ca029` cayendo tres defectos reales: CF-45/CF-46/CF-47). **Hallazgo del propio setup:** con el core de ESLint, `no-unused-vars` no ve las referencias dentro de JSX — es `react/jsx-uses-vars` quien las marca como usadas — así que declaraba huérfano todo componente montado como `<Etiqueta />`: **324 avisos, casi todos falsos** (entre ellos `ExportMenu`, `PlayersTab` y media `TournamentDetail`, que sí se usan). Añadido `eslint-plugin-react` → **59 avisos y esos 324 falsos fuera**. Queda el hueco de CI: ver infra #37. | M → hecho |
| CF-45 ✅ | **Cerrado (`b1ca029`), en producción. Destapado por `no-undef` al primer paso.** `client/src/pages/TournamentDetail.jsx:241` pasaba `teams={teams}`, un identificador que no existe en ese ámbito → `ReferenceError` al abrir la pestaña Matches. Era un crasher **que no estaba en las listas de CF-01/CF-07**: esos son de `t` ensombrecida, y este es un identificador simplemente inexistente. `MatchesTab` ya se carga sus equipos cuando no recibe el prop, así que el arreglo es borrar la línea. | 1 línea |
| CF-46 ✅ | **Cerrado (`b1ca029`), en producción. Destapado por `no-undef`.** `utils/exportUtils.js` usaba `XLSX` en **42 sitios sin importarlo nunca** → los 7 exportadores `.xlsx` fallaban todos, con `XLSX is not defined` en el clic. Añadido `import * as XLSX from 'xlsx'` (la dependencia ya estaba en `package.json`) y quitados `Workbook`/`saveAs`, que no se usaban en todo `src`. Nota: desde CF-11 este módulo entra *lazy*, así que el fallo se veía al exportar, no al abrir la página. | S |
| CF-47 ✅ | **Cerrado (`b1ca029`), en producción. Destapado por `no-dupe-keys`.** Clave duplicada `title` dentro de `playersTab` y `register` en los **5** locales: la segunda ganaba, así que el encabezado de la pestaña de jugadores salía «Título» en vez de «Jugadores (n)». Renombradas a `titleCol`/`fideTitle`. | S |
| infra #37 + CF-30 | `.gitignore:15` excluye `.github/workflows/` → el workflow existe en disco pero **nunca se publica**. Sacar el patrón, commitear `ci.yml` (lint + build + smoke). **Es lo único que queda vivo de P3:** la puerta existe pero solo la pisa quien ejecuta `npm run lint`. | S |
| CF-05 ✅ | **Cerrado el 2026-11-11 (`d16b90a`), en producción.** El `try` envolvía la lectura de la respuesta, así que un `TypeError` propio se confundía con «sin conexión» y la mutación se devolvía como `{ok:true, queued:true}`: la UI decía «guardado» sin haber enviado nada. Ahora solo un **rechazo de `fetch`** (no hay respuesta HTTP) encola; el resto de errores sube con su status. Timeout de 30 s con `AbortController` — una petición colgada no caducaba nunca. Comprobado contra `client/public/sw.js:182-206`: las mutaciones offline las encola el SW devolviendo **202**, no 503, así que quitar la rama `err.status === 503` no rompe la cola; el 503 de `networkFirst` (`sw.js:164-178`) sigue sirviendo caché en GET. Extra: un rewrite de API inexistente devuelve 200 con `index.html` (CF-06/CF-42) y ahora eso es un error explícito, salvo en los dos métodos que piden HTML de verdad (`bulletin`, `fideReport` → `allowHtml`). | S |
| CF-05 + CF-20 ✅ | **Cerrado (`d16b90a`).** Borrados `searchTournaments`, `getDirectory` y `followEntity`: ningún endpoint en `api/_src` y cero llamadas en `client/src` (`LeagueDetailPage.jsx:27` tiene su propia función local con ese nombre, no es el cliente). Revisado el resto de métodos: `fideReport` tampoco lo llama nadie pero su endpoint existe y responde HTML, así que se queda marcado con `allowHtml` en lugar de borrarlo. | S |

**Criterio de aceptación:**
1. ✅ **CUMPLIDO (2026-11-11):** **CF-43, el único comprobable sin sembrar nada:** entrar con una cuenta recién creada y abrir "Panel" en el menú lateral (`/app/dashboard-pro`) → la página renderiza, sin `ErrorBoundary` y con la consola limpia. Antes de `dc50baf` caía con `TypeError: t is not a function` en el primer render. Arreglado, desplegado vía CLI y **verificado con sesión real por el usuario**.
2. ✅ **CUMPLIDO EN FIXTURE (2026-11-11), pendiente con datos reales.** Comprobar `id` reales sigue dependiendo de P0-b — no existe ni un torneo que cargar. Lo que sí se ha hecho es montar la rama del detalle con `window.fetch` interceptado en la pestaña del despliegue canónico (`/public/tournament/777`, fixture de 4 endpoints): render completo, `ErrorBoundary` ausente, `document.title`/`description`/`og:title`/`og:url` escritos por `react-helmet-async` y consola sin errores. El A/B del bundle ya probaba lo mismo desde el artefacto.
3. `/public` y `/public/players/:id` renderizan con datos reales. **`/public` ya se comprobó en fixture** (2026-11-11, misma técnica): tarjeta con "En vivo", "9 rondas", "12 jugadores" — las tres salidas de `t()` que antes crasheaban — y sin `ErrorBoundary`. `PublicPlayerProfile` queda pendiente de P0-b.
4. ✅ **CUMPLIDO LOCALMENTE (2026-11-11), pendiente en CI (infra #37).** `npm run lint` sale con **0 errores** sobre los 116 archivos de `client/src`. El canario que faltaba apareció sin buscarlo: al montar la config, `no-shadow` tiró un error real en el listener `QUEUE_MUTATION` de `client/src/api/client.js` (un `import()` dinámico redundante de `offlineQueue` ensombrecía el módulo ya importado arriba), y `no-undef`/`no-dupe-keys` destaparon CF-45/CF-46/CF-47. Es decir: las reglas que habrían bloqueado los 8 crashers están activas y demostradas sobre código vivo, no sobre un fixture inventado. Lo que no existe todavía es el pipeline que las ejecute antes del merge.
5. ✅ **CUMPLIDO EN CÓDIGO (`d16b90a`), sin prueba en vivo.** Un 4xx/5xx del API ya no pasa por la rama de «sin conexión»: `request()` lanza con el `message` del cuerpo y el `status`, y solo se encola cuando `fetch` rechaza (no hubo respuesta). La prueba en vivo necesita un endpoint devolviendo 500 contra una mutación real, y eso sigue dependiendo de tener un torneo (P0-b).

### P4 — Despliegue canónico y operación
**P0-a ya resuelto: el objetivo es `https://chess-organizers-pro.vercel.app/`.** Todo lo de esta fase se mide contra ese host.

| IDs | Trabajo | Esf. |
|---|---|---|
| CF-33 | Decidir el destino de `www.chessorganizers.com` (301 a vercel.app / jubilar / marketing site aparte). No bloquea, pero mientras los dos sitios publiquen contenido distinto bajo la misma marca, buscadores y clientes ven dos productos que no concuerdan. | S (decisión) |
| CF-06 | `vercel.json` no tiene rewrite para `/groups/(.*)` ni `/team_members/(.*)`: caen en `/(.*)→/index.html`, responden **200 con HTML** y el cliente lo pinta como éxito → editar secciones y quitar miembros falla solo en producción y en silencio. Medido 2026-11-11: `/groups/1`, `/team_members/1`, `/robots.txt`, `/sitemap.xml` → `200 text/html` con `x-vercel-cache: HIT`. | S |
| CF-42 | **Segunda causa del mismo síntoma, dentro de Express** — no la toca ningún rewrite. `x-vercel-cache: MISS` + `charset=UTF-8` en `/newsletter`, `/ai`, `/stats`: la función corre y el guard de SPA (`api/_src/index.js:108-113`) sirve `index.html` porque `API_PREFIXES` solo tiene las formas **con** barra final. Decide la convención (API solo bajo `/api/v1/*`, o el guard reconoce también la ruta sin barra) y aplícala. Sin esto, el fix de CF-06 deja `/newsletter` igual de raro y un `GET` mal escrito sigue respondiendo 200+HTML en vez de 404 JSON. | S |
| infra #33 | Unificar configs de despliegue (existe un `client/vercel.json` propio con solo el catch-all). | S |
| CF-36 + CF-41 + infra #30 | `/health` y `/health/readiness` devuelven literales `{"status":"ok","msg":"no-db"}` (`api/_src/index.js:41-42`) **y el `no-db` es falso**: la base respondiendo está (CF-34). El healthcheck real **ya está escrito** en `/health/warm` (`api/_src/index.js:43-52`: importa la BD, hace `SELECT 1`, devuelve `db:'connected'` o `'error'`) pero **no tiene rewrite** en `vercel.json:21-22`, así que el cron de `vercel.json:5` pide `/health/warm`, recibe 806 B de HTML y **nunca invoca la función**. Trabajo: un rewrite, ajustar la frecuencia del cron, borrar los dos literales. | S |
| infra #37 + CF-30 (P3) | `.gitignore:15` excluye `.github/workflows/` → no hay CI publicable. Va con P3 pero es infraestructura de despliegue. | S |
| infra #27 #28 #29 #31 #32 | **Baja prioridad si *.vercel.app es definitivo:** el `Dockerfile` empaqueta `server/` (fork obsoleto), `docker-compose.yml` no pasa `DATABASE_URL`/`DATABASE_POOLER_URL`, `.env.production.example` no contiene la variable que el código pide, `deploy/nginx.conf` no sirve la SPA ni proxya media API, y nginx no arranca porque la clave privada no está donde el config la busca. El stack Docker hoy no despliega nada usable — pero tampoco se usa para el canónico. Decidir si se arregla o se marca como camino muerto en el README. | M / S |
| infra #40 + memoria de máquina | Secretos en el árbol de trabajo (`.env` presente, JWT con default `chess-organizers-dev-secret-change-in-prod` en `api/_src/config.js:30`). Rotar, verificar que no está en el índice, fallar en `NODE_ENV=production` si falta `JWT_SECRET`. **Ojo:** el `.env` local define `SUPABASE_DATABASE_URL` y `api/_src/db/supabase.js:6-13` lee `DATABASE_POOLER_URL`/`DATABASE_URL` — nombres de variable que no coinciden. | S |
| CF-09 | `main.jsx:15-27` hace `SKIP_WAITING` + `window.location.reload()` → un deploy tira el trabajo sin guardar de un árbitro a mitad de ronda. Activar el `SWUpdatePrompt` que ya está escrito y **muerto** (`components/SWUpdatePrompt.jsx:12` escucha un evento que nadie dispatchea). | S |
| infra #38 #39 | Backups reales del stack actual (Supabase, no el SQLite documentado en `PRODUCTION.md`, que no existe en este stack) y observabilidad mínima más allá de `morgan` a stdout. | M |
| CF-40 (Corrige CF-41) | Lo que queda de CF-40 en el host canónico, revérificado el 2026-11-11: **colisión `/newsletter`** (`GET`→200 `text/html`, `HEAD`→401 JSON — la ruta de API y la SPA montadas en la misma URL) y título del index sin modificador de marca. **El cold start de 5,85 s era de www, no de aquí**: contra `*.vercel.app`, `/health` tarda 0,36 s tras 45 s de reposo y 0,29 s caliente, así que no hay ahorro que prometer en esa cifra. El HSTS sí es correcto aquí (`includeSubDomains; preload`). | S |

**Criterio de aceptación:**
1. `curl -sI https://chess-organizers-pro.vercel.app/groups/1` y `…/team_members/1` → JSON, nunca `text/html`. **Medido el 2026-11-11, los cuatro siguen en HTML** (`/groups/1`, `/team_members/1`, `/robots.txt`, `/sitemap.xml` → `200 text/html` con `x-vercel-cache: HIT`), mientras `/health` y `/discover` sí devuelven JSON — el agujero es la lista de rewrites, no el enrutador.
2. `curl -sI https://chess-organizers-pro.vercel.app/health/warm` → `application/json` con `{"status":"warm","db":"connected"}` (hoy devuelve `text/html`). Y `db` pasa a `error` si se desconecta Supabase, comprobado.
3. `GET /health` deja de emitir el literal `no-db`; `msg` eliminado o sustituido por el `COUNT` real de torneos.
4. **CF-42:** una `GET` a una ruta de API inexistente devuelve **404 JSON**, no 200 con `index.html`. Comprobado sobre `/newsletter`, `/ai` y `/stats` sin barra final: hoy los tres responden HTML con `x-vercel-cache: MISS`, que es la firma de que la función corrió y el guard se comió la ruta. Después del fix, o son JSON o son HTML con `HIT` (SPA de verdad), nunca un punto medio.
5. Publicar un deploy mientras hay un formulario abierto muestra el aviso de actualización y **no** recarga solo.
6. `JWT_SECRET` de producción distinto y rotado; el arranque en `production` falla si falta.
7. Una línea en el README dice qué stack de despliegue es el vivo y cuáles están muertos.

### P5 — Hacerlo visible: SEO + i18n
**Aquí está el crecimiento, pero solo después de P3 (crashers), P2-F18 (no indexar borradores) y P0-a/b (qué sitio, qué datos).**

| IDs | Trabajo | Esf. |
|---|---|---|
| CF-03 + CF-32 | Pre-render de las 6 páginas públicas (`Landing`, `/public/tournaments`, `/public/organizers`, `/public/players`, `/directory`, `/newsletter`) con `vite-plugin-ssg` o equivalente. En el host canónico el `<body>` son **806 B** (760 B en www): sin JS no hay ni un titular ni un enlace interno; Google lo renderiza, Bing / buscadores de IA / scrapers de WhatsApp, X y Facebook no. | L |
| CF-03 | `public/robots.txt` real + `sitemap.xml` dinámico desde `/public/tournaments`. En este despliegue `/robots.txt` responde **200 con HTML** por el catch-all. | S |
| CF-03 | `og-image.png` (lo referencia `pages/Landing.jsx:63` y **no existe** en `client/public/`) + JSON-LD `SportsEvent` / `Organization` / `ProfilePage` (hoy: 0 bloques `ld+json` en `client/src`). | M |
| CF-35 | Canonical por ruta en el host canónico: hoy **solo `Landing.jsx:64`** emite `rel="canonical"`, así que `/pricing`, `/directory`, `/search` no declaran URL canónica nunca. Derivarla de `PUBLIC_URL` — los literales `https://chess-organizers-pro.vercel.app` de `PublicTournament.jsx:86`, `PublicOrganizerProfile.jsx:45` y `PublicPlayerProfile.jsx:40` ya apuntan al dominio correcto tras P0-a, así que es consistencia, no migración — y añadir las páginas comerciales al sitemap. La variante de www (canonical idéntico en *todas* las rutas, `https://www.chessorganizers.com/`) queda fuera de alcance. | M |
| CF-17 | Añadir `Helmet` a las 6 páginas públicas que no lo tienen (`PublicTournamentsList`, `PublicPlayersSearch`, `PublicOrganizersList`, `PricingPage`, `Newsletters`, `LegalPage`) y tener en cuenta que `react-helmet-async` **no limpia** el título al desmontar → `/public` hereda el de la Landing. | M |
| CF-16 | `document.documentElement.lang` nunca cambia: `<html lang="es">` queda fijo para siempre. Añadir `lang` por idioma + rutas con prefijo `/es/en/fr/de/pt` + `hreflang`. Hoy **no existe ninguna ruta por idioma**, así que los 5 idiomas son invisibles para el indexador. | L |
| CF-04 | `pages/Landing.jsx` (y `DirectoryPage`, `EnlacesPage`, `EventPage`, `LegalPage`, `SearchPage`, `EmbedTournament`, `LeagueDetailPage`, `NotificationsPage`, `ScannerPage`) sin `useI18n` ni `LangSwitcher`. Pasarlas a i18n. | L |
| CF-04 | Quitar o etiquetar la prueba social fabricada: `FEATURED_TOURNAMENTS` (`Landing.jsx:25-32`) presentados como torneos reales organizados con el producto, y contadores `end={24}/{500}/{100}` (`Landing.jsx:143-151`) en contradicción con `api.public.stats()`. Riesgo comercial además de SEO. | S |
| CF-21 | `/search` está pública pero llama a `api.listTournaments()` (requiere JWT) y tapa el error con `.catch(()=>{})` → buscador vacío para un anónimo. Añadir variante pública. | M |
| CF-48 ✅ | **Hallazgo nuevo de la verificación en vivo y cerrado el 2026-11-11 (`e1b36b6`), en producción.** 4 páginas públicas escribían el título con un hijo de expresión y otro de literal (`<title>{name} — Chess Organizers Pro</title>`); `react-helmet-async` descarta los hijos mixtos y **no escribe nada** → `document.title` y el `og:title` salían vacíos en `/public/tournament/:id`, `/public/organizer/:id`, `/public/player/:id` y `/t/:slug`, que son justo las URLs que se comparten por WhatsApp. Los 4 pasan a *template literal*; verificado un solo `<title>` por archivo y el título relleno en el host canónico. Leyendo código parece correcto: solo se ve abriendo la página real. Ver CF-48 en `_detalle_frontend.md`. | S (4 líneas) |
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
| CF-11 ✅ | **Cerrada el 2026-11-11 (`87147e9`), en producción.** `client/src/pages/TournamentDetail.jsx:9` → chunk de **1,47 MB (430 KB gzip)**: `utils/exportUtils.js:1-4` importaba estático `jspdf`, `jspdf-autotable`, `exceljs` y `file-saver`, que se descargaban al abrir el torneo, no al pulsar exportar. El import pasa a `await import('../utils/exportUtils.js')` dentro del `ExportMenu` (`exportAs(name, ...args)`), con `toast.error` en el `.catch`. Medido en `client/dist`: `TournamentDetail-*.js` **1,47 MB → 82.086 B (17.212 B gzip)**; `exportUtils-*.js` es ahora un chunk **bajo demanda de 729.190 B (235.312 B gzip)** que solo pide quien exporta. Verificado en el host canónico: el artefacto servido tiene el mismo hash de contenido que el build local. **Mitad del mérito es de CF-46**, no del *lazy*: `exceljs` y `file-saver` estaban importados sin usarse y salieron del grafo con `b1ca029`, sustituidos por el `xlsx` que el código sí invocaba. Nota: el chunk **inicial** no se mueve (487→488 KB) — aquí solo se sacó peso de una ruta diferida; eso es CF-10. | S → hecho |
| CF-10 | JS inicial **487 KB crudo / 150 KB gzip** + 77 KB CSS: los 5 idiomas (165 KB de fuente, `i18n/context.jsx:2-6`) y el ChatBot entero (821 líneas, `App.jsx:8` sin `lazy`) van en el chunk bloqueante. Lazy del ChatBot, `import()` del locale activo, `manualChunks` en `vite.config.js`. **Re-medido tras CF-11: 488.530 B / 151.011 B gzip — intacto**, como se esperaba: el `import()` de `exportUtils` solo descarga lo que ya no estaba en el crítico. Es el único trabajo que queda para el criterio 1. **Corrección al borrar CF-28:** el corpus de las Leyes FIDE **nunca estuvo aquí** — sus cadenas distintivas no aparecen en ningún artefacto; lo que se veía en el bundle era una frase de la FAQ del ChatBot. El presupuesto real es 27 KB de fuente menos de lo que prometía esta fila. | M |
| CF-27 ✅ | **Cerrada en código el 2026-11-11 (`87147e9`), en producción.** 19 imágenes, **1** con `loading="lazy"` y ninguna con `width`/`height` → CLS en listas públicas. Dos `onError={(e)=>{e.target.src=''}}` (`TournamentDetail.jsx:1006,1022`) que re-disparaban el evento. Recuento vivo en `client/src`: `<img>` pasan de **1/19 a 9/20** con `loading="lazy"` (+ `decoding="async"`), `width`/`height` explícitos de 0 a 5 (banderas 16×12 de `DigitalSignageView`, QR, logo de `TournamentDetail`), y **0** instancias de `e.target.src=''`: los dos manejadores (`TournamentDetail.jsx:1005,1021` tras el renumberado) ahora hacen `style.display='none'`, que es lo que pretendían y no vuelve a lanzar `error` en bucle. Lo que **no** está medido aún es el CLS resultante: el criterio 2 (Lighthouse en 4G simulada) sigue pendiente de ejecutar. | S → hecho |
| CF-23 ✅ | **Cerrada el 2026-11-11 (`87147e9`), en producción.** `PublicTournament.jsx:42-51` abría una conexión SSE nueva en cada clic de pestaña (las dependencias del efecto incluían dos `useCallback` que dependían de `selectedGroup`) y `es.onerror = () => {}` cortaba el reintento sin aviso. El efecto ahora depende solo de `[id]`: los callbacks viven en refs (`reloadRef`, `loadRef`) y el reintento copia el backoff de `ArbiterPanel.jsx:90-104` — `Math.min(1000 * 2 ** intento, 30000)`, con el contador a cero en `onopen`. **Probado en vivo** sobre el despliegue canónico con `window.fetch` interceptado y un contador pinchando el constructor de `EventSource`: cambiar de grupo dos veces deja `esCount` en **1** (antes: 3 conexiones concurrentes). | S → hecho |
| CF-22 🔶 | **Parcialmente cerrada el 2026-11-11 (`87147e9`), en producción.** Hecho: fuera la línea muerta `params.sort = 'player_count'; delete params.sort` de `PublicTournamentsList.jsx:26` (con comentario de por qué no hay `sort`). Queda el fondo: el orden se aplica en cliente **después** de paginar, así que desde la página 2 la lista sigue mal ordenada, y **no se puede arreglar solo aquí** — `api/_src/routes/public.js:15-38` no acepta ningún parámetro de orden y hace `ORDER BY created_at DESC` fijo. Hace falta un `sort` en el endpoint, que cae fuera del lote autorizado («nada toca el API ni los rewrites»). | S (cliente) / M (API) |
| infra #44 | Cold start: 28 routers + 11 sentencias DDL + handshake TLS en cada arranque. El mecanismo es real y sigue en pie —es sobre todo infra #14, `migrate()` sin `await` en el arranque del módulo—, pero **no está medido en este host**: con 45 s de reposo `/health` tarda 0,36 s. Hay que medirlo en una instancia verdaderamente fría (varios minutos sin tráfico, o desde el log de la función en el dashboard de Vercel) antes de prometer una cifra. | M |
| infra #36 | Subidas de 50 MB escritas en el filesystem **efímero** de la función y leídas desde otra invocación (`F-26` Comprueba la cuota después de escribir). Pasar a Storage. | M |
| infra #41 #45 | Rate limiting solo en `/auth`; trabajo pesado síncrono dentro de la petición. | M |
| CF-38 | **Cerrada por P0-a, no es trabajo.** `/assets/*` sin `immutable` y ~600 KB previos a la hidratación son de www; el host canónico ya sirve `max-age=31536000, immutable` (`vercel.json:69-73`, verificado). Lo equivalente aquí es CF-10 (163 KB gzip en el crítico de la home). Se documenta y no se ataca salvo que se decida redirigir www. | — |

**Criterio de aceptación:**
1. 🔶 **Mitad cumplida (2026-11-11).** `TournamentDetail-*.js` < 200 KB raw → **CUMPLIDO: 82.086 B** (antes 1,47 MB). Chunk inicial < 90 KB gzip → **NO: 151.011 B gzip** sobre 488.530 B crudos (`index-B0RSfmYR.js`). El hueco es exactamente CF-10, que no entró en este lote: sigue en pie el lazy del ChatBot, el `import()` del locale activo y los `manualChunks`.
2. Pendiente. No hay Lighthouse ejecutado en este host; el CLS < 0,1 en `/public/tournaments` depende ahora de CF-10 además de las imágenes de CF-27.
3. `curl -sI` de `/assets/*` → `immutable, max-age=31536000` en el dominio canónico.
4. Arranque del API < 1,5 s **en una instancia realmente fría** (minutos sin tráfico, o el `Duration`/`Initialization time` del log de la función en el dashboard de Vercel). No vale medirlo con 45 s de reposo: eso ya da 0,36 s y no prueba nada.

### P7 — Accesibilidad, higiene y deuda
Se puede ir repartiendo entre las fases anteriores; no justifica una ventana propia salvo el sprint de a11y.

| IDs | Trabajo | Esf. |
|---|---|---|
| CF-18 ✅ | **Cerrada el 2026-11-11 (`87147e9`), en producción.** Cero `aria-live`/`role="status"`/`role="alert"` en `client/src`: Toasts, hilo del ChatBot (`ChatBot.jsx:708`), esqueletos y banners de error eran invisibles para lector de pantalla. Recuento vivo: **10** usos entre `role="alert"`/`role="status"`/`aria-live`. Toast (`components/Toast.jsx`) elige `alert` si el aviso es un error y `status` en el resto —y al traducir su botón de cerrar salió **un shadowing nuevo de la familia CF-02**: `ToastItem` recibía el toast como prop `t`, que tapaba al `t` de i18n; renombrado a `item`. Es el mismo mecanismo que tiró `/app/dashboard-pro` (CF-43), activado aquí por una línea de accesibilidad; el hilo del chat es `role="log"` + `aria-live="polite"` (`ChatBot.jsx:701`); `Skeleton.jsx` reescrito — el bloque decorativo pasa a `aria-hidden="true"` y los 5 esqueletos compuestos se envuelven en un `SkeletonRegion` interno con `role="status" aria-busy="true"` etiquetado con `common.loading`; los 8 banners de error de página reciben `role="alert"`. Añadida la clave `language:` en los 5 diccionarios para poder etiquetar el selector. Probado sin sesión: la ruta de login fallido del `/login` real muestra el mensaje con `role="alert"` en el DOM. | S → hecho |
| CF-24 ✅ | **Cerrada el 2026-11-11 (`87147e9`), en producción.** `LangSwitcher.jsx` tenía el menú sin accesibilidad: ahora `aria-haspopup="menu"` + `aria-expanded` en el botón, `role="menu"`/`menuitem` + `aria-current` en las opciones, foco al abrir, flechas arriba/abajo cíclicas y `Escape` que cierra y devuelve el foco al botón (`btnRef`). El modal de `DirectoryPage.jsx`: `ref={dialogRef} role="dialog" aria-modal="true" aria-label={detail.name} tabIndex={-1}` con efecto que enfoca al abrir, cierra con `Escape` y restaura el foco en el disparador. Filtros y formularios sin `placeholder`-como-única-etiqueta: `aria-label` en los 2 inputs y los selects del directorio y en el buscador, 4 selects y 2 fechas de `PublicTournamentsList.jsx`. | M → hecho |
| CF-19 ✅ | **Cerrada el 2026-11-11 (`87147e9`), en producción.** `prefers-reduced-motion` ausente con 5 keyframes infinitos y `scrollIntoView({behavior:'smooth'})` en cada mensaje del ChatBot. Dos partes, porque el CSS no puede con el JS: (1) bloque global `@media (prefers-reduced-motion: reduce)` en `index.css` con `*`, `*::before`, `*::after` y `!important` en `animation-duration`/`animation-iteration-count`/`transition-duration`/`scroll-behavior` — el `*` es deliberado, también neutraliza los keyframes que inyecta `styled-jsx`; (2) `client/src/utils/motion.js` nuevo, `smoothBehavior()` devuelve `'auto'` bajo `reduce`, importado por `ChatBot`, `GuidedTour` y `ArbiterAssistant`. Verificado en el `index-*.css` desplegado: el bloque está servido. | S → hecho |
| CF-25 ✅ | **Cerrada el 2026-11-11 (`4c1a4f0`), en producción.** `window.open` sin `noopener` en 6 sitios: las **7** llamadas actuales de `client/src` (ChatBot, `ArbiterPanel:397,413`, `Dashboard:89`, `TournamentDetail:197,254,287`) llevan `_blank` con `noopener,noreferrer`. El caso con riesgo real era `Dashboard.jsx:86`, que abría `tournament.source_url` — una URL escrita por el organizador — y eso es tabnabbing: ahora solo se abre si pasa la comprobación de prefijo (`http(s)://` o `/`) y si no se cae al enlace interno `/public/tournament/${id}`. Residual honesto: 6 `<Link target="_blank">` sin `rel` (en `ArbiterControlCenter:186`, `TournamentCard:108`, `ArbiterPanel:251,453` y dos feeds del dashboard) apuntan a **rutas propias**, y los navegadores de hoy aplican `noopener` por defecto a `_blank`; no es trabajo. | S → hecho |
| CF-26 | `client/public/` sin `favicon.ico` ni `apple-touch-icon`; `manifest.json:11` con un solo icon SVG `sizes:"any"`, sin 192/512 PNG ni `screenshots`/`shortcuts`. | S |
| CF-28 ✅ | **Cerrada el 2026-11-11 (borrado por orden directa del usuario; todavía sin desplegar, y no hace falta — ver abajo).** Los 8 módulos huérfanos fuera, más **3 que morían con ellos**: `data/fide-laws-2023.js` (27.214 B, su único importador era `ArbiterAssistant`) y los dos `.css` colgados de `DigitalSignageView` y `FideComplianceMode`. **11 ficheros, 101.854 B, 2.639 líneas.** Referencias re-verificadas con `react/jsx-uses-vars` ya activo (lo que hace fiable el conteo): cada nombre aparecía **solo en su propio archivo**. **Prueba A/B de lo que realmente se ahorra un usuario** (`npm run build` es determinista aquí): 63 chunks antes y 63 después, **todos los JS del mismo tamaño**, y el CSS **78.146 → 76.668 B (−1.478 B)** por las utilidades Tailwind que generaban los huérfanos (`tailwind.config.js:3` escanea `./src/**`). **Hallazgo del propio borrado:** dos de los 8 son del fork del que salió este cliente y *no se podían ni montar* — `DigitalSignageView` importa `../../firebase/firebase`, `../../services/roundNormalization` y `react-i18next`, `FideComplianceMode` importa `../../services/trfService` y `react-i18next`: **ninguna de esas rutas existe en `client/`** y `firebase`/`react-i18next` no están en `package.json`. `lint` 0 errores (55 avisos, 4 menos) y `build` en verde tras el borrado; barrido de nuevos huérfanos en `components/utils/hooks/data`: **0**. | S → hecho |
| CF-29 🔶 | **Pendiente de su decisión, no ejecutado.** Rutas duplicadas `/newsletter` + `/newsletters` (`App.jsx:124-125` y 149-150); `SearchPage`/`DirectoryPage` montadas pública y privada. Además `/t/:slug` no puede funcionar: `slug` no es columna de `tournaments`. Qué hacer (redirigir, canonizar o añadir la columna) toca SEO y el modelo de datos, así que no se decide desde el cliente. | S |
| CF-26 (frontend) | `Newsletters.jsx:73` con `dangerouslySetInnerHTML` sobre una literal de i18n: hoy inocuo, footgun mañana. `ChatBot.jsx:305-308`: el `setTimeout` del filtro de 25 s nunca se cancela → unhandled rejection. `Landing.jsx:271` enlaza a `#features`, que no existe en la página. `index.css:6` declara `Inter` que nadie carga. | S |
| backend F-49…F-57 | API key por query string, `last_used_at` escrito en cada petición, `validate.js` que no espera la consulta (siempre "existe"), COUNT reconstruido con regex sobre el SQL, errores de BD al cliente, mensajes sin límite, HTML construido con el nombre del torneo sin sanear, fallos convertidos en `200 null`, número comparado con string. | M |
| infra #8 | Tabla muerta `tiebreak_config`. | S |

**Criterio de aceptación:** `npx axe <url>` sin violaciones `serious`/`critical`; teclado completo para abrir/cerrar el LangSwitcher y el modal del directorio; `Lighthouse a11y > 90`; bundle sin los 8 módulos huérfanos.
**Estado 2026-11-11:** el mecanismo de teclado está implementado (flechas cíclicas, `Escape` con restauración de foco en LangSwitcher y en el modal del directorio) pero **no lo ha ejecutado un lector de pantalla real**, y no hay `axe` ni Lighthouse a11y corridos en este host: los tres siguen siendo criterios por cumplir, no evidencia. El último («bundle sin los 8 huérfanos») estaba **mal formulado**: esos módulos no estaban en el bundle porque nadie los importa, y así se demostró con el A/B del borrado (63 chunks antes y después, todos los JS del mismo tamaño); lo único que sí se fue con ellos son **1.478 B de CSS** de utilidades Tailwind que generaba el escaneo de `./src/**`. CF-28 **cerrada el 2026-11-11 por orden directa**: 11 ficheros fuera (los 8 + el corpus de las Leyes, que moría con `ArbiterAssistant`, + 2 `.css` huérfanos en cascada).

---

## 3. Estrategia de verificación (sin esto P2 y P3 no se pueden cerrar)

Las tres auditorías nacen de un límite real: el ejecutor de shell devolvía stdout vacío, así que **no se ejecutó nada**. Esta ronda sí ejecutó (curl, DNS, navegador, AST propio), pero sigue sin haber forma de probar las rutas.

Orden que propongo, en escalones:

1. **Lint + build como puerta** (P3, antes que nada): `no-undef`, `no-shadow` sobre `t`, `react-hooks/exhaustive-deps`. Cuesta medio día y habría impedido 8 de los 9 críticos del cliente.
2. **Smoke contra producción**: extender `scripts/audit20.mjs` a una prueba por endpoint de `https://chess-organizers-pro.vercel.app` que exija `content-type: application/json` y status esperado. Es la única forma de detectar la clase de fallo de CF-06, CF-41 y CF-42 — ruta de API que responde **200 con HTML** y el cliente lo pinta como éxito. Añade el discriminador de CF-42 al informe (`x-vercel-cache: HIT` = falta rewrite y la función no corrió; `MISS` = la función corrió y el guard de SPA se comió la ruta): con eso, un fallo dice qué fichero hay que tocar.
3. **Suite cross-tenant** (bloqueante para P3): usuario A crea torneo/round/pairing/incident; usuario B intenta cada operación → `403`/`404` y datos de A intactos. Sin esto no hay forma honesta de afirmar que F-01…F-23 están arreglados.
4. **Comprobaciones en el `health`**: DB real, no literales (CF-36). Es lo que hace que el paso 2 signifique algo.
5. **Un dato semilla en producción** (o staging contra la misma imagen): seis de los crashers del cliente son latentes precisamente porque no hay torneos. Un torneo de prueba visible en staging los haría aparecer en segundos. **Los otros dos (CF-43) no necesitaron esta escalera** — `/app/dashboard-pro` ya caía con el seed empaquetado, y por eso fueron los primeros en arreglarse (desplegados y verificados el 2026-11-11).

---

## 4. Qué se haría en la primera semana si solo se puede una

| Orden | Trabajo | IDs | Esf. |
|---|---|---|---|
| 1 | ✅ **cerrado** (`dc50baf` + deploy + verificado con sesión real, 2026-11-11) — los 2 renombrados de `LiveBar`/`UpcomingPanel`, la página del menú lateral que estaba caída. | **CF-43** (+CF-07) | <30 min |
| 2 | ✅ **cerrado** (`e417129` + deploy + verificado en vivo con fixture, 2026-11-11) — el import de `Helmet` que faltaba. | CF-01 | minutos |
| 3 | ✅ **cerrado** (`e28f957` + el mismo deploy, 2026-11-11) — los 5 renombrados restantes de `t`; escáner AST: 0 sitios. | CF-02, CF-07 | <1 h |
| 4 | ignorar `role` en el registro | F-05, infra #20 | <1 h |
| 5 | rewrites `/groups`, `/team_members` y `/health/warm` | CF-06, CF-41 | <1 h |
| 6 | `health` que consulte la base de verdad | CF-36, infra #30 | <2 h |
| 7 | 🔶 **mitad cerrada** (`b1ca029` + `6591db7`, desplegado 2026-11-11) — ESLint es puerta real y sacó 3 defectos de runtime (CF-45/46/47); el **workflow** sigue sin existir: `.gitignore:15` excluye `.github/workflows/`. | CF-30 ✅, infra #37 ❌ | medio día |
| 8 | ✅ **cerrado** (`87147e9` + deploy, 2026-11-11) — `TournamentDetail` de **1,47 MB a 82 kB**; `exportUtils` es chunk bajo demanda. | CF-11 | 1 h |
| 9 | SW sin cachear prefijos autenticados + purga en `logout()` | CF-08 | 2 h |
| 10 | ordenar el webhook de Stripe y reenviar eventos perdidos | F-06 | 1 día |
| 11 | convención API/SPA para que un `GET` roto devuelva 404 JSON y no HTML | CF-42 | <1 h |
| 12 | P0-b y P0-c respondidos con datos del dashboard de Vercel | — | tu decisión |

Esa semana no cierra P1 ni P2 (que son L). De los escalones **solo cliente**, están commiteados, desplegados y verificados: 1-3 (los 8 crashers), 7 en su mitad de ESLint, 8 (el chunk de 1,47 MB), más el resto del lote de calidad que no estaba en esta tabla — CF-05/CF-20 (`d16b90a`), CF-22/CF-23/CF-27 (`87147e9`) y CF-18/CF-19/CF-24/CF-25 + CF-48 (`4c1a4f0`, `e1b36b6`). **Ninguno de esos commits se pusheó**: el repo es público y `auditoria/` documenta fallos de autorización abiertos, así que el código se envió con `vercel deploy --prod --yes`. Lo que queda de la semana es todo lo demás: la escalada a admin (escalón 4), los rewrites y el cron de calentamiento (5), el `health` mentiroso (6), el workflow de CI (7b), la caché del SW (9) y la convención API/SPA (11) — los cuatro últimos tocan el API, y el lote autorizado los dejó fuera a propósito.

---

## 5. Riesgos y cosas que no arregla este plan

- **El tráfico de `www.chessorganizers.com` no se mueve con este plan.** Con P0-a resuelto a favor de `*.vercel.app`, esto deja de ser un blocker y pasa a ser una expectativa que hay que tener clara: el build de www no sale de este working tree (su `index.html` local no contiene las etiquetas OG que sirve www), así que "arreglo esto y sube el tráfico del dominio" es falso para el dominio `.com`. Las métricas de SEO de P5 se miden en `*.vercel.app`, un host sin historial de indexación.
- **No verificamos indexación real** (`site:` en buscadores, Search Console). Que el HTML tenga SEO no implica que posicione.
- **La topología de Vercel se infirió por DNS + ETags + nombres de bundle** porque el CLI no tiene red en esta máquina. Confirmar desde el dashboard antes de tocar DNS ni borrar proyectos.
- P1 y P2 cambian comportamiento de escritura: hacen falta los escalones 3 y 5 de §3 **antes** de cerrarlos, no después.
- El plan no toca el fork obsoleto `server/` ni `api/package.json` más allá de lo necesario para que el Dockerfile empaquete lo correcto (infra #27). Borrar `server/` es una decisión aparte.
