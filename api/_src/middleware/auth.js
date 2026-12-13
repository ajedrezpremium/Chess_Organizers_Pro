import jwt from 'jsonwebtoken';
import config from '../config.js';
import { getDb } from '../db/index.js';

// El rol vive en la BD, no en el token: un token firmado hace días no puede
// seguir dando `admin` después de que se lo quitemos. Se relee de la BD con
// una caché corta para no añadir una consulta por cada petición.
const ROLE_TTL_MS = 60 * 1000;
const roleCache = new Map();

async function currentRole(userId, fallback) {
  const key = String(userId);
  const hit = roleCache.get(key);
  if (hit && Date.now() - hit.at < ROLE_TTL_MS) return hit.role;
  try {
    const row = await getDb().prepare('SELECT role FROM users WHERE id = ?').get(userId);
    const role = row?.role ?? fallback;
    roleCache.set(key, { role, at: Date.now() });
    return role;
  } catch {
    return fallback;
  }
}

/**
 * Verifica el token JWT y adjunta req.user (con el rol actual de la BD).
 */
export function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token requerido' });
  }

  let decoded;
  try {
    decoded = jwt.verify(header.split(' ')[1], config.jwt.secret);
  } catch {
    return res.status(401).json({ error: 'Token inválido o expirado' });
  }

  req.user = decoded;
  currentRole(decoded.id, decoded.role)
    .then((role) => { if (role !== decoded.role) req.user = { ...decoded, role }; next(); })
    .catch(next);
}

/**
 * Autoriza por rol(es). Usar después de authenticate().
 */
export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'No autorizado para esta acción' });
    }
    next();
  };
}

/**
 * Genera un token JWT.
 */
export function generateToken(payload) {
  return jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });
}
