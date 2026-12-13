import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

// Torneo 7, creado por el usuario 1. El usuario 2 es árbitro asignado.
const FAKE = { tournamentId: 7, ownerId: 1, arbiterId: 2, adminId: 9 };

function fakeGet(sql, params) {
  if (sql.includes('tournament_arbiters')) {
    return Number(params[0]) === FAKE.tournamentId && Number(params[1]) === FAKE.arbiterId
      ? { id: 5 } : null;
  }
  if (sql.includes('created_by FROM tournaments')) {
    return Number(params[0]) === FAKE.tournamentId ? { created_by: FAKE.ownerId } : null;
  }
  if (sql.includes('SELECT id FROM tournaments')) {
    return Number(params[0]) === FAKE.tournamentId ? { id: FAKE.tournamentId } : null;
  }
  throw new Error('SQL no previsto en la prueba: ' + sql);
}

const fakeDb = {
  prepare: (sql) => ({
    get: async (...params) => fakeGet(sql, params),
    all: async () => [],
    run: async () => ({ changes: 0 }),
  }),
};

mock.module('../api/_src/db/index.js', { namedExports: { getDb: () => fakeDb } });

const { requireTournamentOwner, requireTournamentStaff, isTournamentOwner, isTournamentStaff } =
  await import('../api/_src/middleware/tournamentAccess.js');

function run(mw, req) {
  return new Promise((resolve) => {
    const res = {
      _code: 0,
      status(code) { this._code = code; return this; },
      json(body) { resolve({ code: this._code, body }); },
    };
    mw(req, res, () => resolve({ code: 200 }));
  });
}

const user = (id, role = 'organizer') => ({ user: { id, role } });

describe('política de acceso por torneo', () => {
  it('distingue owner, árbitro y tercero', async () => {
    assert.equal(await isTournamentOwner(fakeDb, FAKE.tournamentId, FAKE.ownerId), true);
    assert.equal(await isTournamentOwner(fakeDb, FAKE.tournamentId, FAKE.arbiterId), false);
    assert.equal(await isTournamentStaff(fakeDb, FAKE.tournamentId, FAKE.arbiterId), true);
    assert.equal(await isTournamentStaff(fakeDb, FAKE.tournamentId, 3), false);
    assert.equal(await isTournamentStaff(fakeDb, null, FAKE.ownerId), false);
  });

  it('requireTournamentOwner deja pasar al dueño y al admin', async () => {
    const mw = requireTournamentOwner({ fromParam: 'id' });
    assert.equal((await run(mw, { ...user(FAKE.ownerId), params: { id: 7 } })).code, 200);
    assert.equal((await run(mw, { ...user(FAKE.adminId, 'admin'), params: { id: 7 } })).code, 200);
  });

  it('requireTournamentOwner bloquea al árbitro (configurar el torneo no es operar dentro)', async () => {
    const mw = requireTournamentOwner({ fromParam: 'id' });
    const r = await run(mw, { ...user(FAKE.arbiterId), params: { id: 7 } });
    assert.equal(r.code, 403);
  });

  it('requireTournamentStaff deja pasar a owner y árbitro', async () => {
    const mw = requireTournamentStaff({ fromParam: 'id' });
    assert.equal((await run(mw, { ...user(FAKE.ownerId), params: { id: 7 } })).code, 200);
    assert.equal((await run(mw, { ...user(FAKE.arbiterId), params: { id: 7 } })).code, 200);
  });

  it('un tercero no toca un torneo ajeno', async () => {
    const r = await run(requireTournamentStaff({ fromParam: 'id' }), { ...user(3), params: { id: 7 } });
    assert.equal(r.code, 403);
    assert.match(r.body.error, /No autorizado/);
  });

  it('400 sin id, 404 con torneo inexistente, 401 sin usuario', async () => {
    const mw = requireTournamentStaff({ fromParam: 'id' });
    assert.equal((await run(mw, { ...user(FAKE.ownerId), params: {} })).code, 400);
    assert.equal((await run(mw, { ...user(FAKE.ownerId), params: { id: 999 } })).code, 404);
    assert.equal((await run(mw, { params: { id: 7 } })).code, 401);
  });

  it('la resolución por cuerpo vale igual que por parámetro', async () => {
    const mw = requireTournamentStaff({ fromBody: 'tournament_id' });
    assert.equal((await run(mw, { ...user(FAKE.arbiterId), body: { tournament_id: '7' } })).code, 200);
    assert.equal((await run(mw, { ...user(3), body: { tournament_id: '7' } })).code, 403);
  });

  it('resolve() puede sustituir el 400 por un 404 propio', async () => {
    const mw = requireTournamentStaff({
      resolve: async () => null,
      notFound: 'Incidencia no encontrada',
    });
    const r = await run(mw, { ...user(FAKE.ownerId), params: { id: 1 } });
    assert.equal(r.code, 404);
    assert.equal(r.body.error, 'Incidencia no encontrada');
  });

  it('un torneo id-decoy de otro usuario sigue dando 403', async () => {
    // El id llega como string de un path param: la comparación no debe fallar por tipo.
    const mw = requireTournamentStaff({ fromParam: 'id' });
    assert.equal((await run(mw, { ...user(FAKE.arbiterId), params: { id: '7' } })).code, 200);
    assert.equal((await run(mw, { ...user(3), params: { id: '7' } })).code, 403);
  });
});
