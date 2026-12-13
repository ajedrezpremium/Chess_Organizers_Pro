import { getDb } from '../db/index.js';

/**
 * Política de acceso por torneo. Un torneo es accedible en dos niveles:
 *
 *   owner  → quien lo creó (`tournaments.created_by`). Cambia su configuración.
 *   staff  → owner o una fila en `tournament_arbiters`. Opera dentro del
 *            torneo: emparejamientos, resultados, incidencias.
 *
 * `admin` pasa en ambos niveles. Nadie puede darse permisos a sí mismo en un
 * torneo ajeno: `tournament_arbiters` solo la escribe el owner del torneo
 * (ver routes/arbiters.js).
 */

export async function isTournamentOwner(db, tournamentId, userId) {
  if (!tournamentId || !userId) return false;
  const t = await db.prepare('SELECT created_by FROM tournaments WHERE id = ?').get(tournamentId);
  return !!t && String(t.created_by) === String(userId);
}

export async function isTournamentStaff(db, tournamentId, userId) {
  if (!tournamentId || !userId) return false;
  if (await isTournamentOwner(db, tournamentId, userId)) return true;
  return !!await db.prepare(
    'SELECT id FROM tournament_arbiters WHERE tournament_id = ? AND user_id = ?'
  ).get(tournamentId, userId);
}

/**
 * Misma política que los middleware, para las rutas que ya tienen el torneo
 * resuelto a mano. `level` es `'owner'` o `'staff'`; `admin` pasa en ambos.
 */
export async function canAccessTournament(db, user, tournamentId, level) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return level === 'owner'
    ? isTournamentOwner(db, tournamentId, user.id)
    : isTournamentStaff(db, tournamentId, user.id);
}

function tournamentIdOf(req, options, db) {
  if (typeof options.resolve === 'function') return options.resolve(req, db);
  if (options.fromParam) {
    const raw = req.params[options.fromParam];
    if (raw !== undefined && raw !== '') return Promise.resolve(raw);
  }
  if (options.fromBody) {
    const raw = req.body?.[options.fromBody];
    if (raw !== undefined && raw !== null && raw !== '') return Promise.resolve(raw);
  }
  if (req.query?.tournament_id) return Promise.resolve(req.query.tournament_id);
  return Promise.resolve(null);
}

function requireAccess(level, options = {}) {
  return async (req, res, next) => {
    try {
      if (!req.user) return res.status(401).json({ error: 'Token requerido' });
      const db = getDb();
      const tournamentId = await tournamentIdOf(req, options, db);
      if (tournamentId === null || tournamentId === undefined || tournamentId === '') {
        if (options.notFound) return res.status(404).json({ error: options.notFound });
        return res.status(400).json({ error: 'tournament_id requerido' });
      }
      req.tournamentId = tournamentId;
      if (await canAccessTournament(db, req.user, tournamentId, level)) return next();
      const exists = await db.prepare('SELECT id FROM tournaments WHERE id = ?').get(tournamentId);
      if (!exists) return res.status(404).json({ error: 'Torneo no encontrado' });
      return res.status(403).json({ error: 'No autorizado para este torneo' });
    } catch (e) {
      next(e);
    }
  };
}

export function requireTournamentOwner(options) {
  return requireAccess('owner', options);
}

export function requireTournamentStaff(options) {
  return requireAccess('staff', options);
}
