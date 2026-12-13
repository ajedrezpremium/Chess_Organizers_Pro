import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { getDb, closeDb } from './db/supabase.js';
import { migrate } from './db/schema.js';
import config from './config.js';

import authRoutes from './routes/auth.js';
import tournamentRoutes from './routes/tournaments.js';
import playerRoutes from './routes/players.js';
import fideRoutes from './routes/fide.js';
import statsRoutes from './routes/stats.js';
import roundRoutes from './routes/rounds.js';
import publicRoutes from './routes/public.js';
import leagueRoutes from './routes/leagues.js';
import matchRoutes from './routes/matches.js';
import teamRoutes from './routes/teams.js';
import arbiterRoutes from './routes/arbiters.js';
import membershipRoutes from './routes/membership.js';
import validationRoutes from './routes/validation.js';
import stripeRoutes from './routes/stripe.js';
import apiKeysRoutes from './routes/apiKeys.js';
import webhookRoutes from './routes/webhooks.js';
import apiV1Routes from './routes/apiV1.js';
import externalRoutes from './routes/external.js';
import importRoutes from './routes/import.js';
import notificationRoutes from './routes/notifications.js';
import aiRoutes from './routes/ai.js';
import scanRoutes from './routes/scan.js';
import discoverRoutes from './routes/discover.js';
import groupRoutes from './routes/groups.js';
import incidentsRoutes from './routes/incidents.js';
import newsletterRoutes from './routes/newsletter.js';

const app = express();

// ── Health check (PRIMERO de todo) ─────────────────────────────────
// Un health que no consulta la BD no es un health: es un adorno. Se comprueba
// la conexión de verdad y se devuelve el dato que importa (torneos visibles).
async function dbHealth() {
  const db = getDb();
  await db.prepare('SELECT 1').get();
  const row = await db.prepare("SELECT COUNT(*) AS c FROM tournaments WHERE status IN ('active','finished')").get();
  return Number(row?.c || 0);
}

app.get('/health', async (req, res) => {
  try {
    const tournaments = await dbHealth();
    res.json({ status: 'ok', db: 'connected', tournaments });
  } catch (e) {
    res.status(503).json({ status: 'error', db: 'error' });
  }
});
app.get('/health/readiness', async (req, res) => {
  try {
    const tournaments = await dbHealth();
    res.json({ status: 'ready', db: 'connected', tournaments });
  } catch (e) {
    res.status(503).json({ status: 'not-ready', db: 'error' });
  }
});
app.get('/health/warm', async (req, res) => {
  try {
    const tournaments = await dbHealth();
    res.json({ status: 'warm', db: 'connected', tournaments });
  } catch (e) {
    res.status(503).json({ status: 'warm', db: 'error' });
  }
});

// ── sitemap.xml dinámico ───────────────────────────────────────────
// Se genera desde la BD para que cada torneo público tenga su URL. Sin esto,
// `/sitemap.xml` caía en el catch-all de la SPA y devolvía HTML.
app.get('/sitemap.xml', async (req, res) => {
  const configured = config.publicUrl && !config.publicUrl.includes('localhost') ? config.publicUrl : '';
  const base = (configured || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const staticPaths = ['/', '/public', '/public/players', '/public/organizers', '/pricing', '/legal/terms', '/legal/privacy'];
  let tournaments = [];
  try {
    const db = getDb();
    tournaments = await db.prepare(
      "SELECT id, updated_at FROM tournaments WHERE status IN ('active','finished') ORDER BY updated_at DESC LIMIT 5000"
    ).all();
  } catch (e) {
    // Un sitemap sin torneos sigue siendo un sitemap válido.
    console.error('sitemap: no se pudo leer torneos', e.message);
  }
  const isoDate = (v) => { if (!v) return ''; const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v).slice(0, 10) : d.toISOString().slice(0, 10); };
  const urlNode = (loc, lastmod) => `  <url>\n    <loc>${base}${loc}</loc>${lastmod ? `\n    <lastmod>${isoDate(lastmod)}</lastmod>` : ''}\n  </url>`;
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...staticPaths.map((p) => urlNode(p)),
    ...tournaments.map((t) => urlNode(`/public/tournament/${t.id}`, t.updated_at)),
    '</urlset>',
  ].join('\n');
  res.type('application/xml').send(body);
});

// ── Production security ────────────────────────────────────────────
app.set('trust proxy', 1);

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: config.nodeEnv === 'production' ? 200 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Intenta de nuevo en 15 minutos.' },
});

// ── Middleware global ───────────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin: config.cors.origin,
  credentials: true,
}));
// app.use(compression());
app.use(morgan(config.nodeEnv === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '5mb' }));
app.use('/auth', limiter);

// ── Rutas ──────────────────────────────────────────────────────────
app.use('/auth', authRoutes);
app.use('/tournaments', tournamentRoutes);
app.use('/players', playerRoutes);
app.use('/', roundRoutes);
app.use('/leagues', leagueRoutes);
app.use('/matches', matchRoutes);
app.use('/fide', fideRoutes);
app.use('/stats', statsRoutes);
app.use('/arbiters', arbiterRoutes);
app.use('/membership', membershipRoutes);
app.use('/validation', validationRoutes);
app.use('/stripe', stripeRoutes);
app.use('/api-keys', apiKeysRoutes);
app.use('/webhooks', webhookRoutes);
app.use('/api/v1', apiV1Routes);
app.use('/external', externalRoutes);
app.use('/import', importRoutes);
app.use('/notifications', notificationRoutes);
app.use('/ai', aiRoutes);
app.use('/scan', scanRoutes);
app.use('/discover', discoverRoutes);
app.use('/', groupRoutes);
app.use('/incidents', incidentsRoutes);
// `/newsletter` es una página de la SPA; la API vive en `/api/newsletter`.
app.use('/api/newsletter', newsletterRoutes);
app.use('/public', publicRoutes);
// Alias para el JSON que consume la propia SPA cuando su URL está ocupada por
// una página (`/public/organizers`). Mismas rutas de solo lectura.
app.use('/api/public', publicRoutes);

// ── Static assets + SPA fallback ────────────────────────────────────
const API_PREFIXES = ['/auth/', '/public/', '/api/', '/tournaments/', '/players/', '/fide/', '/stats/', '/health', '/pairings/', '/rounds/', '/membership/', '/validation/', '/stripe/', '/api/v1/', '/external/', '/webhooks/', '/api-keys/', '/import/', '/notifications/', '/leagues/', '/matches/', '/teams/', '/team_members/', '/groups/', '/incidents/', '/discover/', '/ai/', '/sitemap.xml'];
// 404 JSON para /api/* desconocido (antes del fallback SPA). Las rutas /api
// reales están montadas arriba; lo que llegue aquí no existe.
app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
app.use(express.static(config.clientDist));
app.use((req, res, next) => {
  if (req.method === 'GET' && !API_PREFIXES.some((p) => req.path.startsWith(p))) {
    return res.sendFile('index.html', { root: config.clientDist });
  }
  next();
});

app.use('/', teamRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// ── Error handler ──────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(err.status || 500).json({
    error: config.nodeEnv === 'production' ? 'Error interno del servidor' : err.message,
  });
});

// ── Migración de BD ────────────────────────────────────────────────
migrate().catch(e => console.error('Migration error:', e));

// ── Inicio (solo en standalone; Vercel serverless no ejecuta listen) ──
let server;
if (!process.env.VERCEL) {
  const db = getDb();
  server = app.listen(config.port, () => {
    console.log(`✅ Chess Organizers Pro API — puerto ${config.port} [${config.nodeEnv}]`);
    console.log(`🗄️  BD: ${config.db.url || config.db.path}`);
  });

  // ── Graceful shutdown ────────────────────────────────────────────
  function shutdown() {
    console.log('\n🛑 Cerrando servidor...');
    server.close(() => {
      closeDb();
      console.log('✅ Servidor detenido');
      process.exit(0);
    });
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

export default app;
