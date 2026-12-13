import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { api } from '../api/client.js';
import { useI18n } from '../i18n/context.jsx';
import LangSwitcher from '../components/LangSwitcher.jsx';

const SYS_LABELS = { dutch: 'Suizo Holandés', roundrobin: 'Round Robin', burstein: 'Burstein', dubov: 'Dubov' };

export default function PublicTournamentsList() {
  const { t, locale } = useI18n();
  const fmtDate = (d) => {
    if (!d) return '';
    const dt = new Date(`${d}T00:00:00`);
    return Number.isNaN(dt.getTime()) ? d : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(dt);
  };
  const [tournaments, setTournaments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [federations, setFederations] = useState([]);
  const [globalStats, setGlobalStats] = useState(null);
  const [filters, setFilters] = useState({ status: '', federation: '', system: '', search: '', from: '', to: '', sort: 'created_at' });

  useEffect(() => {
    api.public.federations().then(setFederations).catch(() => {});
    api.public.stats().then(setGlobalStats).catch(() => {});
  }, []);

  const load = async (f) => {
    setLoading(true);
    try {
      const params = { limit: 50, ...f };
      const data = await api.public.listTournaments(params);
      const list = data.tournaments;
      // El backend siempre ordena por created_at DESC: el orden por nombre o
      // por jugadores se aplica aquí, sobre la ventana de 50 que se pidió.
      if (f.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
      if (f.sort === 'player_count') list.sort((a, b) => (b.player_count || 0) - (a.player_count || 0));
      setTournaments(list);
    } catch {} finally { setLoading(false); }
  };

  useEffect(() => { load(filters); }, []);

  const handleFilter = (key, value) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    load(next);
  };

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      <Helmet>
        <title>Torneos de ajedrez en vivo — Chess Organizers Pro</title>
        <meta name="description" content="Directorio de torneos de ajedrez con clasificaciones en vivo, resultados por ronda, emparejamientos y fichas de jugador." />
        <link rel="canonical" href="https://chess-organizers-pro.vercel.app/public" />
        <meta property="og:title" content="Torneos de ajedrez en vivo — Chess Organizers Pro" />
        <meta property="og:description" content="Clasificaciones y resultados de torneos de ajedrez, actualizados en directo." />
        <meta property="og:url" content="https://chess-organizers-pro.vercel.app/public" />
      </Helmet>
      <header className="border-b border-gray-800 bg-gray-900/80 backdrop-blur-sm sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/public" className="flex items-center gap-2 hover:opacity-80 transition">
            <span className="text-amber-500 text-xl">♛</span>
            <span className="font-bold text-white">{t('app.title')}</span>
          </Link>
          <div className="flex items-center gap-4 text-xs">
            <LangSwitcher />
            <span className="text-gray-300">{t('nav.tournaments')}</span>
            <Link to="/public/players" className="text-gray-400 hover:text-gray-200 transition">{t('nav.players')}</Link>
            <Link to="/public/organizers" className="text-gray-400 hover:text-gray-200 transition">Organizadores</Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8" aria-label="Listado de torneos">
        {/* Global stats */}
        {globalStats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            {[
              { label: 'Torneos', value: globalStats.total },
              { label: 'En vivo', value: globalStats.active },
              { label: 'Jugadores', value: globalStats.totalPlayers },
              { label: 'Organizadores', value: globalStats.totalOrganizers },
            ].map((s) => (
              <div key={s.label} className="bg-gray-900 border border-gray-800 rounded-xl p-4 text-center">
                <div className="text-2xl font-bold text-amber-500">{s.value}</div>
                <div className="text-xs text-gray-400 mt-0.5">{s.label}</div>
              </div>
            ))}
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-wrap gap-2 mb-6">
          <input placeholder="Buscar torneo..." aria-label="Buscar torneo"
            value={filters.search} onChange={(e) => handleFilter('search', e.target.value)}
            className="w-40 border border-gray-700 bg-gray-900 rounded-lg px-3 py-2 text-xs text-white outline-none focus:ring-2 focus:ring-amber-500 placeholder-gray-600" />
          <select aria-label="Estado" value={filters.status} onChange={(e) => handleFilter('status', e.target.value)}
            className="border border-gray-700 bg-gray-900 rounded-lg px-3 py-2 text-xs text-white outline-none focus:ring-2 focus:ring-amber-500">
            <option value="">Todos</option>
            <option value="active">{t('nav.live')}</option>
            <option value="finished">{t('nav.finished')}</option>
          </select>
          <select aria-label="Sistema" value={filters.system} onChange={(e) => handleFilter('system', e.target.value)}
            className="border border-gray-700 bg-gray-900 rounded-lg px-3 py-2 text-xs text-white outline-none focus:ring-2 focus:ring-amber-500">
            <option value="">Todos los sistemas</option>
            {Object.entries(SYS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select aria-label="Federación" value={filters.federation} onChange={(e) => handleFilter('federation', e.target.value)}
            className="border border-gray-700 bg-gray-900 rounded-lg px-3 py-2 text-xs text-white outline-none focus:ring-2 focus:ring-amber-500">
            <option value="">Todas las federaciones</option>
            {federations.map((f) => <option key={f.code} value={f.code}>{f.name}</option>)}
          </select>
          <select aria-label="Ordenar por" value={filters.sort} onChange={(e) => handleFilter('sort', e.target.value)}
            className="border border-gray-700 bg-gray-900 rounded-lg px-3 py-2 text-xs text-white outline-none focus:ring-2 focus:ring-amber-500">
            <option value="created_at">Más recientes</option>
            <option value="name">Nombre</option>
            <option value="player_count">Más jugadores</option>
          </select>
          <input type="date" aria-label="Desde" value={filters.from} onChange={(e) => handleFilter('from', e.target.value)}
            className="border border-gray-700 bg-gray-900 rounded-lg px-3 py-2 text-xs text-white outline-none focus:ring-2 focus:ring-amber-500 [color-scheme:dark]" title="Desde" />
          <input type="date" aria-label="Hasta" value={filters.to} onChange={(e) => handleFilter('to', e.target.value)}
            className="border border-gray-700 bg-gray-900 rounded-lg px-3 py-2 text-xs text-white outline-none focus:ring-2 focus:ring-amber-500 [color-scheme:dark]" title="Hasta" />
          <Link to="/public/players"
            className="border border-amber-700 text-amber-400 rounded-lg px-3 py-2 text-xs font-medium hover:bg-amber-900/30 transition">
            {t('nav.searchPlayer')}
          </Link>
        </div>

        {/* List */}
        {loading ? (
          <div className="grid gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-gray-900 border border-gray-800 rounded-xl p-5 animate-pulse">
                <div className="h-5 bg-gray-800 rounded w-48 mb-2" />
                <div className="h-4 bg-gray-800 rounded w-64" />
              </div>
            ))}
          </div>
        ) : tournaments.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <div className="text-6xl mb-4">♟</div>
            <p className="text-lg">{t('tournament.noResults')}</p>
          </div>
        ) : (
          <div className="grid gap-3">
            {tournaments.map((tr) => (
              <Link key={tr.id} to={`/public/tournament/${tr.id}`}
                className="bg-gray-900 border border-gray-800 rounded-xl p-5 hover:border-gray-700 hover:bg-gray-800/50 transition block"
                style={tr.primary_color ? { borderLeftColor: tr.primary_color, borderLeftWidth: '3px' } : {}}>
                <div className="flex items-center gap-3">
                  {tr.logo_url && <img src={tr.logo_url} alt="" loading="lazy" decoding="async" className="w-8 h-8 object-contain rounded shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="font-semibold text-white text-lg truncate">{tr.name}</h2>
                      <span className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-medium ${
                        tr.status === 'active' ? 'bg-green-900 text-green-300' : 'bg-blue-900 text-blue-300'
                      }`}>{tr.status === 'active' ? t('nav.live') : t('nav.finished')}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-sm text-gray-400">
                      <span>{SYS_LABELS[tr.system] || tr.system}</span>
                      <span>{t('tournament.roundsCount', { n: tr.n_rounds })}</span>
                      {tr.federation && <span>{tr.federation}</span>}
                      {tr.city && <span>{tr.city}</span>}
                      {tr.player_count > 0 && <span>{t('tournament.playerCount', { n: tr.player_count })}</span>}
                      {tr.start_date && <time dateTime={tr.start_date}>{fmtDate(tr.start_date)}</time>}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-gray-800 py-6 mt-8">
        <div className="max-w-6xl mx-auto px-4 text-center text-xs text-gray-600">{t('app.footer')}</div>
      </footer>
    </div>
  );
}
