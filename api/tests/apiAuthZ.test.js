import { describe, it, mock, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

// ── Base de datos de juguete ───────────────────────────────────────
// Solo hacen falta las lecturas que usan el resolvers y la política; las
// escrituras se registran para comprobar que una petición rechazada no llega
// a tocar la BD.
const T = { id: 7, ownerId: 1, arbiterId: 2, strangerId: 3, adminId: 9 };
const seen = { selects: [], mutations: [] };

function selectResult(sql, params) {
  if (sql.includes('tournament_arbiters')) {
    return Number(params[0]) === T.id && Number(params[1]) === T.arbiterId ? { id: 5 } : null;
  }
  if (sql.includes('created_by FROM tournaments')) {
    return Number(params[0]) === T.id ? { created_by: T.ownerId } : null;
  }
  if (sql.includes('SELECT id FROM tournaments')) {
    return Number(params[0]) === T.id ? { id: T.id } : null;
  }
  if (sql.includes('FROM rounds r')) return { tournament_id: T.id, tid: T.id, created_by: T.ownerId };
  if (sql.includes('FROM incidents WHERE id')) return { tournament_id: T.id, id: params[0] };
  if (sql.includes('FROM team_matches WHERE id')) return { tournament_id: T.id, id: params[0] };
  if (sql.includes('FROM rounds WHERE id')) return { tournament_id: T.id };
  if (sql.includes('FROM teams WHERE id')) return { tournament_id: T.id, id: params[0] };
  if (sql.includes('FROM pairings p') || sql.includes('FROM pairings WHERE id')) {
    return { id: params[0], round_id: 4, tournament_id: T.id };
  }
  return null;
}

const fakeDb = {
  prepare: (sql) => ({
    get: async (...params) => { seen.selects.push(sql); return selectResult(sql, params); },
    all: async (...params) => { seen.selects.push(sql); return []; },
    run: async (...params) => { seen.mutations.push({ sql, params }); return { changes: 1, lastInsertRowid: 11 }; },
  }),
};

mock.module('../_src/db/index.js', { namedExports: { getDb: () => fakeDb } });

// ── Autenticación de juguete: el token es literalmente el id de usuario ─
mock.module('../_src/middleware/auth.js', {
  namedExports: {
    authenticate: (req, res, next) => {
      const raw = req.headers['x-test-user'];
      if (!raw) return res.status(401).json({ error: 'Token requerido' });
      const id = Number(raw);
      req.user = { id, role: id === T.adminId ? 'admin' : 'organizer' };
      next();
    },
    authorize: (...roles) => (req, res, next) =>
      roles.includes(req.user?.role) ? next() : res.status(403).json({ error: 'No autorizado para esta acción' }),
    generateToken: () => 'token',
  },
});

const incidentsRouter = (await import('../_src/routes/incidents.js')).default;
const matchesRouter = (await import('../_src/routes/matches.js')).default;
const roundsRouter = (await import('../_src/routes/rounds.js')).default;
const tournamentsRouter = (await import('../_src/routes/tournaments.js')).default;
const leaguesRouter = (await import('../_src/routes/leagues.js')).default;
const arbitersRouter = (await import('../_src/routes/arbiters.js')).default;
const externalRouter = (await import('../_src/routes/external.js')).default;

const app = express();
app.use(express.json());
app.use('/incidents', incidentsRouter);
app.use('/matches', matchesRouter);
app.use('/tournaments', tournamentsRouter);
app.use('/leagues', leaguesRouter);
app.use('/arbiters', arbitersRouter);
app.use('/external', externalRouter);
// rounds.js declara sus rutas con el prefijo incluido (`/rounds/:rid/...`),
// igual que hace api/_src/index.js al montarlo en '/'.
app.use(roundsRouter);
const server = app.listen(0);
const base = () => `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

async function call(method, path, { as, body } = {}) {
  const res = await fetch(base() + path, {
    method,
    headers: { 'content-type': 'application/json', ...(as ? { 'x-test-user': String(as) } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const WRITE_CASES = [
  ['PATCH', '/incidents/4', { status: 'resolved' }],
  ['DELETE', '/incidents/4', undefined],
  ['POST', '/incidents', { tournament_id: T.id, title: 'x' }],
  ['PUT', '/matches/3', { status: 'played' }],
  ['POST', '/matches', { tournament_id: T.id, home_team_id: 1, away_team_id: 2 }],
  ['POST', '/matches/3/pairings', { board: 1 }],
  ['PUT', '/matches/3/pairings/9', { result: '1' }],
  ['DELETE', '/matches/3/pairings/9', undefined],
  ['PATCH', '/rounds/4/result', { pairing_id: 9, result: '1' }],
  ['PATCH', '/arbiters/rounds/4/result', { pairing_id: 9, result: '1' }],
];

// Nivel owner: configurar el torneo, no operar dentro de él.
const OWNER_CASES = [
  ['PATCH', `/tournaments/${T.id}/players/3/category`, { category: 'A' }],
  ['PATCH', `/tournaments/${T.id}/players/3/penalty`, { points: 0.5 }],
  ['POST', '/leagues/1/tournaments', { tournament_id: T.id }],
  // Repartir permisos de árbitro es configuración del torneo.
  ['GET', `/arbiters/tournaments/${T.id}/arbiters`, undefined],
  ['POST', `/arbiters/tournaments/${T.id}/arbiters`, { user_id: 3 }],
  ['DELETE', `/arbiters/tournaments/${T.id}/arbiters/3`, undefined],
];

const ADMIN_CASES = [
  ['POST', '/external/clear-cache', {}],
];

describe('rutas de escritura: un tercero no pasa', () => {
  for (const [method, path, body] of [...WRITE_CASES, ...OWNER_CASES, ...ADMIN_CASES]) {
    it(`${method} ${path} → 403 sin tocar la BD`, async () => {
      seen.mutations.length = 0;
      const r = await call(method, path, { as: T.strangerId, body });
      assert.equal(r.status, 403, `${method} ${path} no pasa por la política de torneo (respondió ${r.status} ${JSON.stringify(r.json)})`);
      assert.deepEqual(seen.mutations, [], 'hubo escrituras pese al 403');
    });
  }

  it('sin token no hay acceso (401)', async () => {
    const r = await call('PATCH', '/incidents/4', { body: { status: 'resolved' } });
    assert.equal(r.status, 401);
  });
});

describe('rutas de escritura: dueño, árbitro y admin pasan el filtro de torneo', () => {
  for (const as of [T.ownerId, T.arbiterId, T.adminId]) {
    for (const [method, path, body] of WRITE_CASES) {
      it(`${method} ${path} como usuario ${as} no es 403`, async () => {
        const r = await call(method, path, { as, body });
        assert.notEqual(r.status, 403, `${method} ${path} bloqueó a ${as}: ${JSON.stringify(r.json)}`);
      });
    }
  }

  for (const as of [T.ownerId, T.adminId]) {
    for (const [method, path, body] of OWNER_CASES) {
      it(`${method} ${path} como usuario ${as} no es 403`, async () => {
        const r = await call(method, path, { as, body });
        assert.notEqual(r.status, 403, `${method} ${path} bloqueó a ${as}: ${JSON.stringify(r.json)}`);
      });
    }
  }

  it('el árbitro no configura torneos ajenos a su rol de owner', async () => {
    for (const [method, path, body] of OWNER_CASES) {
      const r = await call(method, path, { as: T.arbiterId, body });
      assert.equal(r.status, 403, `${method} ${path} dejó operar al árbitro como owner`);
    }
  });

  it('clear-cache solo lo atiende un admin', async () => {
    for (const [method, path, body] of ADMIN_CASES) {
      assert.equal((await call(method, path, { as: T.ownerId, body })).status, 403);
      assert.notEqual((await call(method, path, { as: T.adminId, body })).status, 403);
    }
  });
});

describe('rounds/:rid/result escribe solo dentro de la ronda', () => {
  it('el UPDATE va filtrado por round_id', async () => {
    seen.mutations.length = 0;
    await call('PATCH', '/rounds/4/result', { as: T.ownerId, body: { pairing_id: 9, result: '1' } });
    const update = seen.mutations.find((m) => /UPDATE pairings/.test(m.sql));
    assert.ok(update, 'no se ejecutó el UPDATE de pairings');
    assert.match(update.sql, /AND round_id = \?/);
    assert.deepEqual(update.params.map(String), ['1', '9', '4']);
  });
});
