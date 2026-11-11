# Plan de mejora consolidado — Chess Organizers Pro

**Fecha:** 2026-11-10 · **Alcance:** las tres auditorías del repo —
[`_detalle_backend_rutas.md`](_detalle_backend_rutas.md) (57 entradas: 8 CRÍTICO · 21 ALTO · 19 MEDIO · 9 BAJO),
[`_detalle_infra.md`](_detalle_infra.md) (45 entradas: 7 CRÍTICA · 19 ALTA · 18 MEDIA · 1 BAJA) y
[`_detalle_frontend.md`](_detalle_frontend.md) (39 entradas: 8 CRÍTICO · 11 ALTO · 13 MEDIO · 7 BAJO).
**Total consolidado:** 142 entradas · **23 críticas** · **51 altas** · 51 medias · 17 bajas. (La 142 es `CF-44`, MEDIO, detectada el 2026-11-11 al verificar CF-01: todavía **sin fase asignada** porque su arreglo es de backend — ver `_detalle_frontend.md` §6.)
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
**El mejor ratio líneas-tocadas/impacto del repo.** Ocho fallos. **Ocho ya arreglados y desplegados** (`dc50baf` el 2026-11-11; `e417129` + `e28f957` en el lote P3 del mismo día). Verificación: CF-43 con sesión real; CF-01 y CF-02 en vivo en el despliegue canónico interceptando `window.fetch` con un fixture (el `<Helmet>` monta y escribe `og:title`/`og:url`; la tarjeta de `/public` sale con las tres cadenas de `t()`), más el A/B del bundle y el escáner AST que ahora da **0 sitios**. Lo que queda de la fase es la **puerta de calidad** (CF-30 + infra #37) para que la clase de bug no vuelva, y los `CF-05`/`CF-20`. Los cinco renders restantes siguen necesitando el primer torneo real (P0-b), pero ya no para arreglarlos sino para confirmarlos.

| IDs | Trabajo | Esf. |
|---|---|---|
| **CF-43** ✅ | **Cerrado: hecho en `dc50baf`, en producción** (deploy CLI 2026-11-11 03:58 UTC, sin `git push` — ver CF-43 en `_detalle_frontend.md`) **y verificado con sesión real.** `/app/dashboard-pro` (entrada "Panel" del menú lateral, `Layout.jsx:52`) caía al `ErrorBoundary` en el primer render: `useDiscover.js:7` inicializa con `LIVE_SEED` poblado, y `LiveBar.jsx:20` + `UpcomingPanel.jsx:20` ensombrecían la `t` de i18n sobre una lista que **nunca** está vacía (`services/discover.js:89-90` garantiza que la rama API tampoco la devuelve vacía). Probado en el bundle vivo: el chunk desplegado es idéntico byte a byte al build corregido. | S (6 líneas) |
| CF-01 ✅ | `client/src/pages/PublicTournament.jsx:80` usa `<Helmet>` sin importar `react-helmet-async` → `ReferenceError` en `/public/tournament/:id`, la URL que se comparte por WhatsApp. Es el **único JSX indefinido de los 98 archivos** del cliente (AST verificado). **Import añadido (`e417129`), probado en el chunk (A/B del artefacto en CF-01 de `_detalle_frontend.md`) y desplegado en el lote P3.** **Y verificado en vivo el 2026-11-11** sin fila en la base: interceptando `window.fetch` en la pestaña del despliegue canónico y navegando por cliente a `/public/tournament/777` con un fixture, el `<head>` queda con `description`/`og:title`/`og:url` escritas por Helmet y consola limpia — es la rama exacta que antes reventaba. | S (1 línea) |
| CF-02 + CF-07 ✅ | `t` de i18n ensombrecida por el parámetro del `map` en 7 sitios → `TypeError: t is not a function`: `pages/PublicTournamentsList.jsx:132` (143/147/150), `pages/PublicPlayerProfile.jsx:87` (95/103), `pages/ArbiterTournamentsList.jsx:41` (49/53), `pages/PlayerDashboard.jsx:85` (95,115-118), `pages/DashboardPro.jsx:90` (102-104), `components/Discover/LiveBar.jsx:20`, `components/Discover/UpcomingPanel.jsx:20`. Renombrar a `(tr)`. **HECHOS LOS 7:** 2 en `dc50baf` y los 5 restantes en `e28f957`, desplegados en el lote P3. Escáner AST (`@babel/parser`) sobre los 116 archivos de `client/src`: **0 sitios** donde el parámetro del callback se invoque como función; el mismo escáner sobre el árbol previo marca **7**, y con las mismas líneas que la tabla de `_detalle_frontend.md` (el método original era `acorn-jsx`, aquí `@babel/parser`, y los dos dan la lista). El barrido ampliado a `filter`/`reduce`/`some`/`sort` no encontró ningún caso fuera de la lista. **Falsos positivos descartados:** `ChatBot.jsx:85 buildFAQ(t)` y `PublicTournament.jsx:214` sí funcionan. | S (5 renombrados) |
| CF-30 | `client/package.json:6-10` no tiene ESLint ni Prettier ni tests. `no-undef` + `no-shadow` sobre `t` habrían bloqueado **los 8 anteriores en el commit**. Añadir scripts + config + `lint` en CI. | M |
| infra #37 + CF-30 | `.gitignore:15` excluye `.github/workflows/` → el workflow existe en disco pero **nunca se publica**. Sacar el patrón, commitear `ci.yml` (lint + build + smoke). | S |
| CF-05 | `client/src/api/client.js:29-42` convierte un `TypeError` en "guardado en cola" → la UI miente sobre mutaciones que no ocurrieron. Distinguir `err instanceof TypeError`, añadir timeout. | S |
| CF-05 + CF-20 | Métodos muertos del cliente de torneo sin `t()` en el camino crítico y 3 métodos del cliente (`searchTournaments`, `getDirectory`, `followEntity`) sin backend (CF-20) — borrar o implementar. | S |

**Criterio de aceptación:**
1. ✅ **CUMPLIDO (2026-11-11):** **CF-43, el único comprobable sin sembrar nada:** entrar con una cuenta recién creada y abrir "Panel" en el menú lateral (`/app/dashboard-pro`) → la página renderiza, sin `ErrorBoundary` y con la consola limpia. Antes de `dc50baf` caía con `TypeError: t is not a function` en el primer render. Arreglado, desplegado vía CLI y **verificado con sesión real por el usuario**.
2. ✅ **CUMPLIDO EN FIXTURE (2026-11-11), pendiente con datos reales.** Comprobar `id` reales sigue dependiendo de P0-b — no existe ni un torneo que cargar. Lo que sí se ha hecho es montar la rama del detalle con `window.fetch` interceptado en la pestaña del despliegue canónico (`/public/tournament/777`, fixture de 4 endpoints): render completo, `ErrorBoundary` ausente, `document.title`/`description`/`og:title`/`og:url` escritos por `react-helmet-async` y consola sin errores. El A/B del bundle ya probaba lo mismo desde el artefacto.
3. `/public` y `/public/players/:id` renderizan con datos reales. **`/public` ya se comprobó en fixture** (2026-11-11, misma técnica): tarjeta con "En vivo", "9 rondas", "12 jugadores" — las tres salidas de `t()` que antes crasheaban — y sin `ErrorBoundary`. `PublicPlayerProfile` queda pendiente de P0-b.
4. `npm run lint` en verde en CI, con `no-undef` y `no-shadow` activos, y el pipeline bloqueando el merge. Ya no queda ningún caso vivo que sirva de canario: los 8 sitios se cerraron con `dc50baf` + `e28f957`. `no-shadow` habrá que demostrarlo con un fixture de prueba (un `.map((t) => t('x'))` en un archivo de test que el lint falle).
5. Un 500 del API muestra error en la UI, no "guardado".

### P4 — Despliegue canónico y operación
**P0-a ya resuelto: el objetivo es `https://chess-organizers-pro.vercel.app/`.** Todo lo de esta fase se mide contra ese host.

| IDs | Trabajo | Esf. |
|---|---|---|
| CF-33 | Decidir el destino de `www.chessorganizers.com` (301 a vercel.app / jubilar / marketing site aparte). No bloquea, pero mientras los dos sitios publiquen contenido distinto bajo la misma marca, buscadores y clientes ven dos productos que no concuerdan. | S (decisión) |
| CF-06 | `vercel.json` no tiene rewrite para `/groups/(.*)` ni `/team_members/(.*)`: caen en `/(.*)→/index.html`, responden **200 con HTML** y el cliente lo pinta como éxito → editar secciones y quitar miembros falla solo en producción y en silencio. Medido 2026-11-11: `/groups/1`, `/team_members/1`, `/robots.txt`, `/sitemap.xml` → `200 text/html` con `x-vercel-cache: HIT`. | S |
| CF-42 | **Segunda causa del mismo síntoma, dentro de Express** — no la toca ningún rewrite. `x-vercel-cache: MISS` + `charset=UTF-8` en `/newsletter`, `/ai`, `/stats`: la función corre y el guard de SPA (`api/_src/index.js:108-113`) sirve `index.html` porque `API_PREFIXES` solo tiene las formas **con** barra final. Decide la convención (API solo bajo `/api/v1/*`, o el guard reconoce también la ruta sin barra) y aplícala. Sin esto, el fix de CF-06 deja `/newsletter` igual de raro y un `GET` mal escrito sigue respondiendo 200+HTML en vez de 404 JSON. | S |
| infra #33 | Unificar configs de despliegue (existe un `client/vercel.json` propio con solo el catch-all). | S |
| CF-36 + CF-41 + infra #30 | `/health` y `/health/readiness` devuelven literales `{"status":"ok","msg":"no-db"}` (`api/_src/index.js:41-42`) **y el `no-db` es falso**: la base respondiendo está (CF-34). El healthcheck real **ya está escrito** en `/health/warm` (`api/_src/index.js:43-52`: importa la BD, hace `SELECT 1`, devuelve `db:'connected'|'error'`) pero **no tiene rewrite** en `vercel.json:21-22`, así que el cron de `vercel.json:5` pide `/health/warm`, recibe 806 B de HTML y **nunca invoca la función**. Trabajo: un rewrite, ajustar la frecuencia del cron, borrar los dos literales. | S |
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
| infra #44 | Cold start: 28 routers + 11 sentencias DDL + handshake TLS en cada arranque. El mecanismo es real y sigue en pie —es sobre todo infra #14, `migrate()` sin `await` en el arranque del módulo—, pero **no está medido en este host**: con 45 s de reposo `/health` tarda 0,36 s. Hay que medirlo en una instancia verdaderamente fría (varios minutos sin tráfico, o desde el log de la función en el dashboard de Vercel) antes de prometer una cifra. | M |
| infra #36 | Subidas de 50 MB escritas en el filesystem **efímero** de la función y leídas desde otra invocación (`F-26` Comprueba la cuota después de escribir). Pasar a Storage. | M |
| infra #41 #45 | Rate limiting solo en `/auth`; trabajo pesado síncrono dentro de la petición. | M |
| CF-38 | **Cerrada por P0-a, no es trabajo.** `/assets/*` sin `immutable` y ~600 KB previos a la hidratación son de www; el host canónico ya sirve `max-age=31536000, immutable` (`vercel.json:69-73`, verificado). Lo equivalente aquí es CF-10 (163 KB gzip en el crítico de la home). Se documenta y no se ataca salvo que se decida redirigir www. | — |

**Criterio de aceptación:**
1. `TournamentDetail-*.js` < 200 KB raw; el chunk inicial < 90 KB gzip.
2. Lighthouse: LCP < 2,5 s en 4G simulada y CLS < 0,1 en `/public/tournaments`.
3. `curl -sI` de `/assets/*` → `immutable, max-age=31536000` en el dominio canónico.
4. Arranque del API < 1,5 s **en una instancia realmente fría** (minutos sin tráfico, o el `Duration`/`Initialization time` del log de la función en el dashboard de Vercel). No vale medirlo con 45 s de reposo: eso ya da 0,36 s y no prueba nada.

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
| 7 | ESLint + workflow publicable | CF-30, infra #37 | medio día |
| 8 | `await import()` de `exportUtils` en el clic | CF-11 | 1 h |
| 9 | SW sin cachear prefijos autenticados + purga en `logout()` | CF-08 | 2 h |
| 10 | ordenar el webhook de Stripe y reenviar eventos perdidos | F-06 | 1 día |
| 11 | convención API/SPA para que un `GET` roto devuelva 404 JSON y no HTML | CF-42 | <1 h |
| 12 | P0-b y P0-c respondidos con datos del dashboard de Vercel | — | tu decisión |

Esa semana no cierra P1 ni P2 (que son L). Los escalones 1-3 **ya están commiteados, desplegados y verificados** (2026-11-11): los 8 crashers de cliente están cerrados, así que esa palanca se agotó. Lo que queda de la semana son la escalada a admin, la fuga de caché, tres fallos silenciosos de producción, el cron que no calienta nada, el chunk de 1,47 MB y la red de seguridad (CF-30 + infra #37) que habría impedido que los crashers volvieran.

---

## 5. Riesgos y cosas que no arregla este plan

- **El tráfico de `www.chessorganizers.com` no se mueve con este plan.** Con P0-a resuelto a favor de `*.vercel.app`, esto deja de ser un blocker y pasa a ser una expectativa que hay que tener clara: el build de www no sale de este working tree (su `index.html` local no contiene las etiquetas OG que sirve www), así que "arreglo esto y sube el tráfico del dominio" es falso para el dominio `.com`. Las métricas de SEO de P5 se miden en `*.vercel.app`, un host sin historial de indexación.
- **No verificamos indexación real** (`site:` en buscadores, Search Console). Que el HTML tenga SEO no implica que posicione.
- **La topología de Vercel se infirió por DNS + ETags + nombres de bundle** porque el CLI no tiene red en esta máquina. Confirmar desde el dashboard antes de tocar DNS ni borrar proyectos.
- P1 y P2 cambian comportamiento de escritura: hacen falta los escalones 3 y 5 de §3 **antes** de cerrarlos, no después.
- El plan no toca el fork obsoleto `server/` ni `api/package.json` más allá de lo necesario para que el Dockerfile empaquete lo correcto (infra #27). Borrar `server/` es una decisión aparte.
