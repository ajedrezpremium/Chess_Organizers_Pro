# Auditoría FIDE — Chess Organizers Pro

**Fecha:** 2026-12-14  
**Alcance:** conformidad técnica para uso en torneos FIDE (emparejamientos, TRF, desempates, rating, reporte).  
**Método:** lectura del código (`src/engine/*`, `src/trf/trf.js`, `src/bbp/*`, `tests/*`) + resultado de tests locales. No es un endorsement FIDE ni sustituye la validación oficial.

---

## 1. Veredicto ejecutivo

| Área | Estado | Nota |
|---|---|---:|
| Exportación TRF (estructura) | **Fuerte** | TRF-16/2025 con 012/022/032/042/052/062/072/082/092/102/112/122/132/162/172/202/212/250/299/310 + 001, byes/forfeits, desempates. |
| Importación TRF | **Buena** | Parser cubre los mismos códigos y NRS/FIDON/AAT; hay warnings de códigos desconocidos. |
| Motor de emparejamiento (FIDE Dutch) | **Condicionado** | Existe bridge a **bbpPairings** (único motor con endorsement FIDE). El motor JS propio (`dutch.js`) es **simplificado** y lo declara explícitamente. |
| Desempates | **Bueno** | BH/BH-C1/C2/MB, SB, ARO/ARPO, DE, progresivo, victorias, victorias negras, rendimiento, Koya. |
| Cálculo de rating | **Parcial** | Implementación simplificada (K 40/20/10 básica, ΔE con tope 400). No cubre todo el Reglamento de Rating FIDE. |
| Evidencia de conformidad | **Insuficiente** | Tests TRF (6) y motor (25) pasan localmente, pero no hay informe de validador FIDE ni ensayo real cargado en FIDE. |
| Afirmación comercial "aprobado FIDE" | **No procede** | Se puede decir "compatible con TRF / usa bbpPairings"; **no** "FIDE approved/endorsed" como producto. |

**Conclusión:** COP es **técnicamente apto para preparar y exportar** un torneo suizo FIDE si se usa el backend bbpPairings y se valida el TRF antes de subirlo. **No está listo para afirmarse como "certificado FIDE"** hasta cerrar los huecos de la sección 4 y pasar un ensayo real.

---

## 2. Evidencia revisada

- `src/trf/trf.js` — serializador/parser TRF (códigos 001/012/022/032/042/052/062/072/082/092/102/112/122/132/162/172/202/212/250/299/310, NRS/FIDON, AAT, aceleración Baku, comentarios `###`).
- `src/engine/dutch.js` — suizo holandés JS (C.04) con colores, flotantes, bye; cabecera: *"Algoritmo simplificado... Para torneos que necesitan endorsement FIDE formal, integrar bbpPairings"*.
- `src/bbp/bbpBridge.js` + `src/engine/pairingEngine.js` — invocación de bbpPairings (`--dutch`, check, códigos de salida) con fallback JS; selección por sistema (dutch/burstein/dubov/roundrobin/knockout/960).
- `src/engine/tiebreaks.js` — Buchholz (virtual), cortes, mediano, SB, DE, progresivo, ARO (unrated: exclude/zero/floor1400), ARPO, soporte rating por ronda/lista mensual.
- `src/engine/ratingCalculator.js` — expected score, K=40/20/10, delta redondeado a 0.1.
- `src/engine/types.js` — resultados (incl. bye half/full/zero, forfeit, inusuales A/B/C), `DEFAULT_TIEBREAK_ORDER`, `Tiebreak` enum.
- Tests: `tests/trf.test.js` (6 pass), `tests/engine.test.js` (25 pass), integración JS ok. (Ejecutados localmente.)

---

## 3. Lo que está bien (base FIDE)

1. **TRF rico y moderno.** Cubre campos de identificación, árbitros, control de tiempo, tipo extendido, desempates (202/212), Baku (250), scoring no estándar (162), NRS/FIDON (172), AAT (299). Esto va más allá de un TRF mínimo.
2. **Resultados modelados con matiz.** Distingue bye (U/F/H/Z), forfeit (+/-), no jugado y resultados inusuales; los inusuales se exportan de forma segura (`?`) preservando detalle.
3. **Bye según puntos.** `selectByePlayer` prioriza no repetido + menor puntuación + menor rating (coherente con C.04.3).
4. **Color y floaters contemplados.** C8–C9 (diff/racha), preferencia, prioridad absoluta/fuerte/suave; protección de flotantes y diferencia de puntuación en el motor JS.
5. **bbpPairings integrado.** La ruta "FIDE-endorsed" existe en código (`pairingEngine` → `bbpBridge` → binario). Esto es lo correcto arquitectónicamente.
6. **Desempates clave presentes.** DE, BH/BH-C1, SB, ARO, wins, wins-black, progresivo, performance/ARPO (útil para informes).
7. **Round-trip TRF testeado.** Serializa y reparsea; detecta byes.

---

## 4. Brechas y riesgos (lo que bloquea "listo FIDE")

### P0 — Bloqueantes para presentar un torneo oficial

| # | Hallazgo | Riesgo | Acción |
|---|---|---|---|
| FIDE-1 | **El motor JS Dutch es "simplificado"** (lo admite el propio código). No implementa el weighted matching completo de C.04. | Emparejamiento inválido/rechazable en un torneo oficial. | Para torneos FIDE: forzar backend `bbpPairings` y **fallar** (no degradar silenciosamente a JS) cuando falte el binario. |
| FIDE-2 | **bbpPairings depende del binario en el entorno.** En Vercel serverless no hay binario garantizado; `resolveBackend()` puede caer a JS. | Un organizador cree que empareja "FIDE" y en realidad usa el motor simplificado. | Mostrar en UI el backend real usado ("bbpPairings" / "JS fallback"); bloquear modo "FIDE" si no hay bbp. |
| FIDE-3 | **No hay validación externa del TRF generado.** Solo tests internos de round-trip. | FIDE/árbitro rechaza el fichero por detalle de formato/campo. | Ensayo real: generar TRF de 24 jugadores/5 rondas y validarlo con el flujo oficial (punto 10 del plan) + conservar el `.trf`. |

### P1 — Importantes

| # | Hallazgo | Riesgo | Acción |
|---|---|---|---|
| FIDE-4 | **Rating simplificado.** K=40 solo por `gamesPlayed < 30`; no contempla K=40 por edad <18; no trata menor de 2300 publicado vs 2400 (reglas actuales), no gestiona unrated/provisional, no calcula rating inicial/performance oficial para informe. | Variación de Elo mostrada ≠ Elo oficial FIDE. | Etiquetar en UI como "estimación", no "Elo FIDE oficial"; o implementar reglamento vigente completo. |
| FIDE-5 | **Tope 400 puntos** aplicado, pero la regla exacta y el tratamiento de unrated/ajustes 2024 deben contrastarse con el reglamento vigente. | Diferencias pequeñas pero reales en informes. | Test de vectores oficiales FIDE (casos publicados). |
| FIDE-6 | **`DEFAULT_TIEBREAK_ORDER`** es razonable, pero el orden FIDE depende del reglamento del torneo/evento. | Desempate distinto al anunciado. | Forzar que el organizador confirme desempates antes de la ronda 1; imprimirlos en TRF (ya se hace) y en la web pública. |
| FIDE-7 | **Resultados inusuales (A/B/C, ½-0, 0-0)** se mapean a `?` en TRF. Correcto para no romper TRF, pero hay que asegurar que el arbitro resuelva antes del envío. | TRF con `?` no publicable. | Bloquear exportación "FIDE final" si quedan resultados `?`/UNKNOWN. |
| FIDE-8 | **Normas/títulos no calculados.** No hay módulo de normas (GM/IM/WGM/WIM) ni verificación de oponentes titulados/federaciones. | Expectativa incumplida si se anuncia. | No anunciar; si se añade, hacerlo como módulo separado con tests de casos FIDE. |

### P2 — Recomendados

| # | Hallazgo | Acción |
|---|---|---|
| FIDE-9 | Aceleración Baku soportada en TRF, pero falta prueba end-to-end "Baku + pairing real" con caso de referencia. | Añadir fixture TRF Baku y test de round-trip + pairing. |
| FIDE-10 | TRF de equipos / director de equipo (122) está; validar contra un torneo por equipos real. | Ensayo con 1 torneo por equipos. |
| FIDE-11 | `pairingEngine` cachea backend (`_backendCache`) — bien para rendimiento; en serverless hay que garantizar que el binario esté presente por build. | Documentar despliegue del binario o desactivar modo FIDE en entornos sin binario. |
| FIDE-12 | No se ve "FIDE ID" obligatorio en validación de alta de jugador (puede ser 0/vacío). | Para envío FIDE, validar que jugadores con rating FIDE tengan FIDE ID; advertir (no bloquear) en locales. |

---

## 5. Criterio de "listo para FIDE" (definición de hecho)

Se puede decir **"listo para enviar a FIDE"** solo cuando se cumpla todo:

- [ ] Torneo emparejado con **bbpPairings** (no JS fallback) y la UI lo muestra.
- [ ] Cero resultados `?`/pendientes al exportar.
- [ ] TRF exportado (`.trf`) validado por el flujo oficial/FIDE sin errores.
- [ ] Desempates del TRF = desempates anunciados del torneo.
- [ ] Árbitros (principal/adjunto), federación, fechas, control de tiempo, tipo completos.
- [ ] Jugadores: nombres, FIDE ID, rating, federación, fecha nacimiento/sexo cuando aplique al informe.
- [ ] Ensayo real archivado (el TRF y la captura de validación).

**Mientras no se cumpla**, el mensaje correcto es: *"Compatible con TRF y motor Dutch; usa bbpPairings cuando está disponible. El organizador/árbitro debe validar el TRF antes de la presentación oficial."*

---

## 6. Plan de auditoría FIDE (siguiente, concreto)

1. **Forzar transparencia de motor** (1 h): en la UI y en el TRF/log, registrar `backend=bbp|js`. Si el torneo está marcado "FIDE/rated", impedir emparejar sin bbp.
2. **Export guard** (30 min): bloquear "Exportar TRF FIDE" si hay resultados desconocidos/pendientes o faltan campos obligatorios.
3. **Ensayo real** (punto 10, 1.5 h): 24 jugadores, 5 rondas, bbp, TRF exportado, validado; guardar el `.trf` en `auditoria/evidencia/`.
4. **Vectores de rating** (2 h): tabla de casos FIDE (K, tope 400, unrated) como tests; etiquetar UI "estimación" hasta pasar.
5. **Revisión legal de claim** (15 min): en landing/docs quitar/evitar "FIDE approved/endorsed" salvo referencia explícita a bbpPairings.

---

## 7. Resumen para el árbitro

- **Sirve para:** gestionar el torneo, emparejar (con bbp), llevar resultados, publicar en vivo, exportar TRF.
- **Antes de enviar a FIDE:** confirmar backend bbp, completar datos obligatorios, revisar desempates, exportar TRF y validarlo.
- **No afirmar:** que el producto está "homologado/aprobado por FIDE"; afirmar: "exporta TRF y puede usar bbpPairings (FIDE-endorsed engine)". 
