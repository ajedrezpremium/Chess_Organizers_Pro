import { addToQueue } from '../utils/offlineQueue';
import { offlineDB } from '../utils/db';

const BASE = (import.meta.env.VITE_API_URL ?? '').includes('onrender.com') ? '' : (import.meta.env.VITE_API_URL ?? '');

let TOKEN = localStorage.getItem('token');

export function setToken(t) { TOKEN = t; if (t) localStorage.setItem('token', t); else localStorage.removeItem('token'); }
export function getToken() { return TOKEN; }

const REQUEST_TIMEOUT_MS = 30000;

async function request(method, path, body, { allowHtml = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (TOKEN) headers['Authorization'] = `Bearer ${TOKEN}`;

  // Solo un rechazo de `fetch` significa "no llegó respuesta": es el único
  // caso en el que encolamos una mutación o servimos desde la caché.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err?.name === 'AbortError') {
      throw { status: 0, message: `El servidor tardó más de ${REQUEST_TIMEOUT_MS / 1000} s en responder.` };
    }
    if (method !== 'GET') {
      await addToQueue(method, `${BASE}${path}`, body);
      return { ok: true, queued: true, message: 'Operación encolada para sincronizar.' };
    }
    const cached = await offlineDB.cacheGet(path);
    if (cached) return cached.data;
    throw err;
  }
  clearTimeout(timer);

  const text = await res.text();
  if (res.status === 503 && method === 'GET') {
    const cached = await offlineDB.cacheGet(path);
    if (cached) return cached.data;
  }
  if (!res.ok) {
    let msg;
    try { msg = JSON.parse(text).error; } catch { /* cuerpo no JSON */ }
    throw { status: res.status, message: msg || `Error ${res.status}` };
  }
  // Un rewrite de API que no existe acaba en el catch-all de la SPA: llega
  // 200 con HTML y el llamador lo tomaría por la respuesta del endpoint.
  // Los únicos dos métodos que piden HTML de verdad (boletín y reporte FIDE)
  // pasan `allowHtml`.
  if (!allowHtml && (res.headers.get('content-type') || '').includes('text/html')) {
    throw { status: res.status, message: `La API devolvió HTML en lugar de JSON (${path}).` };
  }
  try { return JSON.parse(text); } catch { return text; }
}

// Listen for SW messages to trigger queue sync
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', async (e) => {
    if (e.data?.type === 'QUEUE_MUTATION') {
      await addToQueue(e.data.payload.method, e.data.payload.path, e.data.payload.body);
    }
    if (e.data?.type === 'SYNC_QUEUE') {
      const { syncQueue } = await import('../utils/offlineQueue');
      syncQueue();
    }
  });
}

async function requestBlob(method, path) {
  const headers = {};
  if (TOKEN) headers['Authorization'] = `Bearer ${TOKEN}`;
  const res = await fetch(`${BASE}${path}`, { method, headers });
  if (!res.ok) {
    let msg;
    try { const j = await res.json(); msg = j.error; } catch { msg = `Error ${res.status}`; }
    throw { status: res.status, message: msg };
  }
  return res.blob();
}

export const api = {
  arbiter: {
    listTournaments: () => request('GET', '/arbiters/tournaments'),
    getTournament: (id) => request('GET', `/arbiters/tournaments/${id}`),
    setResult: (rid, pairingId, result) => request('PATCH', `/arbiters/rounds/${rid}/result`, { pairing_id: pairingId, result }),
    checkIn: (tpId) => request('POST', `/arbiters/players/${tpId}/check-in`),
    searchUsers: (q) => request('GET', `/arbiters/search-users?q=${encodeURIComponent(q)}`),
    listArbiters: (tid) => request('GET', `/arbiters/tournaments/${tid}/arbiters`),
    addArbiter: (tid, userId) => request('POST', `/arbiters/tournaments/${tid}/arbiters`, { user_id: userId }),
    removeArbiter: (tid, userId) => request('DELETE', `/arbiters/tournaments/${tid}/arbiters/${userId}`),
  },
  login: (e, p) => request('POST', '/auth/login', { email: e, password: p }),
  register: (e, p, n) => request('POST', '/auth/register', { email: e, password: p, name: n }),
  me: () => request('GET', '/auth/me'),

  listTournaments: () => request('GET', '/tournaments'),
  getTournament: (id) => request('GET', `/tournaments/${id}`),
  createTournament: (d) => request('POST', '/tournaments', d),
  updateTournament: (id, d) => request('PATCH', `/tournaments/${id}`, d),
  deleteTournament: (id) => request('DELETE', `/tournaments/${id}`),
  enrollPlayer: (tid, pid, seed) => request('POST', `/tournaments/${tid}/players`, { player_id: pid, seed_rank: seed }),
  listTournamentPlayers: (tid) => request('GET', `/tournaments/${tid}/players`),

  searchPlayers: (q) => request('GET', `/players?q=${encodeURIComponent(q)}`),
  getPlayer: (id) => request('GET', `/players/${id}`),
  createPlayer: (d) => request('POST', '/players', d),
  updatePlayer: (id, d) => request('PATCH', `/players/${id}`, d),

  listRounds: (tid) => request('GET', `/tournaments/${tid}/rounds`),
  generateRound: (tid) => request('POST', `/tournaments/${tid}/rounds/generate`),
  setResult: (rid, pairingId, result) => request('PATCH', `/rounds/${rid}/result`, { pairing_id: pairingId, result }),
  closeRound: (rid) => request('POST', `/rounds/${rid}/close`),
  publishRound: (rid) => request('POST', `/rounds/${rid}/publish`),
  standings: (tid) => request('GET', `/tournaments/${tid}/standings`),
  addPairing: (tid, rid, data) => request('POST', `/tournaments/${tid}/rounds/${rid}/pairings`, data),
  deletePairing: (pid) => request('DELETE', `/pairings/${pid}`),
  swapPairingColors: (pid) => request('PATCH', `/pairings/${pid}/swap`),

  listPlans: () => request('GET', '/membership/plans'),
  myMembership: () => request('GET', '/membership/my'),
  subscribe: (planSlug) => request('POST', '/membership/subscribe', { plan_slug: planSlug }),

  // ── Scanner quota ──────────────────────────────────────────────────
  scanQuota: () => request('GET', '/membership/scan-quota'),

  exportTrf: (tid) => request('GET', `/tournaments/${tid}/trf`),
  fideSubmit: (tid) => request('POST', `/fide/submit/${tid}`),
  fideReport: (tid) => request('GET', `/fide/report/${tid}`, null, { allowHtml: true }),
  scheduleRound: (rid, scheduled_at, duration) => request('PATCH', `/rounds/${rid}/schedule`, { scheduled_at, duration }),
  bulletin: (tid) => request('GET', `/tournaments/${tid}/bulletin`, null, { allowHtml: true }),

  fideSearch: (q) => request('GET', `/fide/search?q=${encodeURIComponent(q)}`),
  fideImport: (fideId) => request('POST', `/fide/import/${fideId}`),
  fideBulkImport: (ids) => request('POST', '/fide/bulk-import', { fide_ids: ids }),
  fideImportFederation: (fed, month) => request('POST', '/fide/bulk-import-fed', { federation: fed, month }),

  listTeams: (tid) => request('GET', `/tournaments/${tid}/teams`),
  createTeam: (tid, data) => request('POST', `/tournaments/${tid}/teams`, data),
  deleteTeam: (id) => request('DELETE', `/teams/${id}`),
  addTeamMember: (teamId, data) => request('POST', `/teams/${teamId}/members`, data),
  removeTeamMember: (id) => request('DELETE', `/team_members/${id}`),
  teamStandings: (tid) => request('GET', `/tournaments/${tid}/team-standings`),

  stripeCheckout: (data) => request('POST', '/stripe/create-checkout-session', data),
  stripePortal: (data) => request('POST', '/stripe/create-portal-session', data),

  // ── Grupos / Secciones ─────────────────────────────────────
  listGroups: (tid) => request('GET', `/tournaments/${tid}/groups`),
  createGroup: (tid, data) => request('POST', `/tournaments/${tid}/groups`, data),
  updateGroup: (gid, data) => request('PATCH', `/groups/${gid}`, data),
  deleteGroup: (gid) => request('DELETE', `/groups/${gid}`),
  assignGroup: (tid, playerId, groupId) => request('PATCH', `/tournaments/${tid}/groups/assign`, { player_id: playerId, group_id: groupId }),

  importPreviewCSV: (data) => request('POST', '/import/preview-csv', data),
  importPlayers: (tid, data) => request('POST', `/import/players/${tid}`, data),
  importTRF: (tid, data) => request('POST', `/import/trf/${tid}`, data),
  importSwissTXT: (tid, data) => request('POST', `/import/swiss-txt/${tid}`, data),

  getNotifications: (params) => request('GET', `/notifications?${new URLSearchParams(params)}`),
  markAllRead: () => request('PATCH', '/notifications/read-all'),
  markOneRead: (id) => request('PATCH', `/notifications/${id}/read`),

  // ── Discover / Ajustes de notificaciones ──
  discover: () => request('GET', '/discover'),
  getNotifySettings: () => request('GET', '/notifications/settings'),
  updateNotifySettings: (data) => request('PATCH', '/notifications/settings', data),
  testTelegram: (token, chatId) => request('POST', '/notifications/test-telegram', { token, chatId }),

  validate: (tid) => request('GET', `/validation/${tid}`),

  crosstab: (tid) => request('GET', `/stats/${tid}/crosstab`),
  performance: (tid) => request('GET', `/stats/${tid}/performance`),
  overview: (tid) => request('GET', `/stats/${tid}/overview`),
  progression: (tid) => request('GET', `/stats/${tid}/progression`),
  headToHead: (tid, p1, p2) => request('GET', `/stats/${tid}/head-to-head?p1=${p1}&p2=${p2}`),

  playerTournaments: () => request('GET', '/players/my-tournaments'),

  category: (tid, tpId, category) => request('PATCH', `/tournaments/${tid}/players/${tpId}/category`, { category }),
  penalty: (tid, tpId, points) => request('PATCH', `/tournaments/${tid}/players/${tpId}/penalty`, { points }),

  listRegistrations: (tid, status) => request('GET', `/tournaments/${tid}/registrations${status ? `?status=${status}` : ''}`),
  approveRegistration: (tid, reqId) => request('PATCH', `/tournaments/${tid}/registrations/${reqId}`, { action: 'approved' }),
  rejectRegistration: (tid, reqId) => request('PATCH', `/tournaments/${tid}/registrations/${reqId}`, { action: 'rejected' }),

  // ── Ligas ─────────────────────────────────────────────────
  listLeagues: () => request('GET', '/leagues'),
  getLeague: (id) => request('GET', `/leagues/${id}`),
  createLeague: (data) => request('POST', '/leagues', data),
  updateLeague: (id, data) => request('PUT', `/leagues/${id}`, data),
  deleteLeague: (id) => request('DELETE', `/leagues/${id}`),
  addLeagueTournament: (lid, tid, weight) => request('POST', `/leagues/${lid}/tournaments`, { tournament_id: tid, weight }),
  removeLeagueTournament: (lid, tid) => request('DELETE', `/leagues/${lid}/tournaments/${tid}`),
  calculateLeagueStandings: (id) => request('POST', `/leagues/${id}/calculate-standings`),

  // ── Team Matches ───────────────────────────────────────────
  listMatches: (tid) => request('GET', `/matches${tid ? `?tournament_id=${tid}` : ''}`),
  getMatch: (id) => request('GET', `/matches/${id}`),
  createMatch: (data) => request('POST', '/matches', data),
  updateMatch: (id, data) => request('PUT', `/matches/${id}`, data),
  deleteMatch: (id) => request('DELETE', `/matches/${id}`),
  addMatchPairing: (mid, data) => request('POST', `/matches/${mid}/pairings`, data),
  updateMatchPairingResult: (mid, pid, result) => request('PUT', `/matches/${mid}/pairings/${pid}`, { result }),
  removeMatchPairing: (mid, pid) => request('DELETE', `/matches/${mid}/pairings/${pid}`),

  askFide: (question, history, lang) => request('POST', '/ai/fide', { question, history, lang }),

  // ── External / Catalog ───────────────────────────────────────────
  external: {
    listTournaments: (params = {}) => request('GET', `/external/tournaments?${new URLSearchParams(params)}`),
    getSources: () => request('GET', '/external/sources'),
    importTournament: (source, externalId) => request('POST', '/external/import', { source, external_id: externalId }),
  },

  // ── Scanner / PGN Import ──────────────────────────────────────────
  scan: {
    upload: (formData) => request('POST', '/scan/upload', formData, true),
    status: (jobId) => request('GET', `/scan/${jobId}/status`),
    result: (jobId) => request('GET', `/scan/${jobId}/result`),
    importToTournament: (jobId, tournamentId, gameIds) => request('POST', `/scan/${jobId}/import`, { tournament_id: tournamentId, game_ids: gameIds }),
    listJobs: () => request('GET', '/scan/jobs'),
    export: (jobId, format) => requestBlob('GET', `/scan/${jobId}/export?format=${format}`),
  },

  public: {
      getTournament: (id) => request('GET', `/public/tournaments/${id}`),
      performance: (id) => request('GET', `/public/tournaments/${id}/performance`),
      registrationStatus: (id) => request('GET', `/public/tournaments/${id}/registration-status`),
    listTournaments: (params) => request('GET', `/public/tournaments?${new URLSearchParams(params)}`),
    getPlayers: (id) => request('GET', `/public/tournaments/${id}/players`),
    getRounds: (id, params) => request('GET', `/public/tournaments/${id}/rounds${params ? `?${new URLSearchParams(params)}` : ''}`),
    getStandings: (id, params) => request('GET', `/public/tournaments/${id}/standings${params ? `?${new URLSearchParams(params)}` : ''}`),
    register: (id, data) => request('POST', `/public/tournaments/${id}/register`, data),
    crosstab: (id) => request('GET', `/public/tournaments/${id}/crosstab`),
    headToHead: (id, p1, p2) => request('GET', `/public/tournaments/${id}/head-to-head?p1=${p1}&p2=${p2}`),
    searchPlayers: (q, page) => request('GET', `/public/players/search?q=${encodeURIComponent(q)}&page=${page||1}`),
    playerTournaments: (id) => request('GET', `/public/players/${id}/tournaments`),
    federations: () => request('GET', '/public/federations'),
    stats: () => request('GET', '/public/stats'),
    // `/public/organizers` y `/public/organizers/:id` son también las rutas de
    // las páginas SPA, y un rewrite de Vercel no puede dar HTML y JSON en la
    // misma URL. El JSON se mudó a `/api/public`; el resto de `/public` sigue
    // valiendo como endpoint.
    organizers: () => request('GET', '/api/public/organizers'),
    organizer: (id) => request('GET', `/api/public/organizers/${id}`),
  },

  incidents: {
    list: (tid) => request('GET', `/incidents?tournament_id=${tid}`),
    create: (data) => request('POST', '/incidents', data),
    update: (id, data) => request('PATCH', `/incidents/${id}`, data),
    remove: (id) => request('DELETE', `/incidents/${id}`),
  },

  newsletter: {
    subscribe: (email, locale) => request('POST', '/api/newsletter/subscribe', { email, locale }),
    count: () => request('GET', '/api/newsletter/subscribers'),
  },
};