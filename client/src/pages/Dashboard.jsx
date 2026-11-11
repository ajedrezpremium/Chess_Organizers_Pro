import { useState, useEffect, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api/client.js';
import { useI18n } from '../i18n/context.jsx';
import { CardSkeleton } from '../components/Skeleton.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import { useToast } from '../components/Toast.jsx';
import NotificationSettings from '../components/NotificationSettings.jsx';
import MyTournamentsList from '../components/Dashboard/MyTournamentsList.jsx';
import DemoTournamentsPanel from '../components/Dashboard/DemoTournamentsPanel.jsx';
import GuidedTour from '../components/GuidedTour.jsx';
import ActiveTournamentsFeed from '../components/Dashboard/ActiveTournamentsFeed.jsx';
import ArbiterControlCenter from '../components/ArbiterControlCenter.jsx';

const STATUS_STYLES = {
  active: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  finished: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  cancelled: 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300 border-red-200 dark:border-red-800',
  demo: 'bg-fide-100 text-fide-700 dark:bg-fide-900/50 dark:text-fide-300 border-fide-200 dark:border-fide-800',
};

export default function Dashboard() {
  const { t } = useI18n();
  const location = useLocation();
  const [myTournaments, setMyTournaments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [tab, setTab] = useState('tournaments');
  const [tourRun, setTourRun] = useState(false);
  const [selectedTournamentId, setSelectedTournamentId] = useState(null);
  const [controlData, setControlData] = useState({ rounds: [], players: [] });
  const { toast } = useToast();

  const fetchData = useCallback(() => {
    setLoading(true);
    const timeout = setTimeout(() => { setLoading(false); }, 5000);
    api.listTournaments().then((d) => setMyTournaments(d.tournaments)).catch(() => {}).finally(() => { clearTimeout(timeout); setLoading(false); });
  }, []);

  useEffect(() => { fetchData(); }, [location.key]);

  useEffect(() => {
    if (!loading) {
      try { if (!localStorage.getItem('cop-tour-done-v1')) setTourRun(true); } catch {}
    }
  }, [loading]);

  const closeTour = () => { try { localStorage.setItem('cop-tour-done-v1', '1'); } catch {} setTourRun(false); };

  const tourSteps = [
    { selector: null, title: t('tour.welcomeTitle'), text: t('tour.welcomeText') },
    { selector: '[data-tour="proheader"]', title: t('tour.s1Title'), text: t('tour.s1Text') },
    { selector: '[data-tour="tournaments"]', title: t('tour.s2Title'), text: t('tour.s2Text') },
    { selector: '[data-tour="demo"]', title: t('tour.s3Title'), text: t('tour.s3Text') },
    { selector: '[data-tour="tabs"]', title: t('tour.s4Title'), text: t('tour.s4Text') },
    { selector: null, title: t('tour.finaleTitle'), text: t('tour.finaleText'), cta: { label: t('tour.finaleCta'), to: '/pricing' } },
  ];

  useEffect(() => {
    if (myTournaments.length && !selectedTournamentId) setSelectedTournamentId(myTournaments[0].id);
  }, [myTournaments, selectedTournamentId]);

  useEffect(() => {
    if (!selectedTournamentId) return;
    api.listRounds(selectedTournamentId).then((d) => setControlData((prev) => ({ ...prev, rounds: d.rounds || d }))).catch(() => {});
    api.listTournamentPlayers(selectedTournamentId).then((d) => setControlData((prev) => ({ ...prev, players: d.players || d }))).catch(() => {});
  }, [selectedTournamentId]);

  useEffect(() => {
    const onShow = (e) => { if (e.persisted) fetchData(); };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, [fetchData]);

  const handleDelete = async (id) => {
    try {
      await api.deleteTournament(id);
      setMyTournaments((prev) => prev.filter((item) => item.id !== id));
      toast.success(t('dashboard.tournamentDeleted'));
    } catch (e) { toast.error(e.message); }
  };

  const handleOpenTournament = (tournament) => {
    if (tournament.source && tournament.source !== 'internal') {
      // source_url lo escribe el organizador: si no es http(s) o relativa, se
      // cae al enlace interno en vez de abrir lo que sea que diga la URL.
      const url = /^(https?:\/\/|\/)/.test(tournament.source_url || '') ? tournament.source_url : `/public/tournament/${tournament.id}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = `/app/tournament/${tournament.id}`;
    }
  };

  const handleSelectDemo = (demo) => {
    // Clonar torneo demo y redirigir a edición
    toast.info(t('dashboard.cloningDemo'));
    api.createTournament({
      name: demo.name.replace('🏆 ', '').replace('🌐 ', '').replace('🏟️ ', ''),
      system: demo.system,
      n_rounds: demo.n_rounds,
      start_date: demo.start_date,
      end_date: demo.end_date,
      city: demo.city,
      federation: demo.federation,
      time_control: demo.time_control,
      rated: demo.rated,
      chief_arbiter: demo.chief_arbiter,
      description: demo.description,
      status: 'pending',
      primary_color: demo.primary_color,
      secondary_color: demo.secondary_color,
    }).then((result) => {
      window.location.href = `/app/tournament/${result.id}`;
    }).catch((e) => toast.error(e.message));
  };

  if (loading) return (
    <div className="animate-fadeIn">
      <div className="mb-8">
        <div className="animate-pulse"><div className="h-8 w-48 bg-gray-200 dark:bg-fide-700 rounded-lg mb-2" /><div className="h-4 w-32 bg-gray-200 dark:bg-fide-700 rounded" /></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-6">
          <CardSkeleton className="h-64" />
          <CardSkeleton className="h-64" />
        </div>
        <div className="lg:col-span-7 space-y-6">
          <CardSkeleton className="h-72" />
          <CardSkeleton className="h-96" />
        </div>
      </div>
    </div>
  );

  const activeCount = myTournaments.filter((item) => item.status === 'active').length;
  const finishedCount = myTournaments.filter((item) => item.status === 'finished').length;
  const pendingCount = myTournaments.filter((item) => item.status === 'pending').length;
  const selectedTournament = myTournaments.find((m) => String(m.id) === String(selectedTournamentId));

  return (
    <div className="animate-fadeIn">
      {/* Pro header — 3 botones + icono evento chessorganizers.com */}
      <div data-tour="proheader" className="flex flex-wrap items-center gap-2 mb-5">
        <div className="flex items-center gap-2">
          <Link to="/catalog?status=active" title="En directo — torneos en juego" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-bold tracking-widest hover:bg-emerald-500 transition shadow-sm hover:shadow-md active:scale-95"><span className="w-2 h-2 rounded-full bg-white animate-pulse" /> {t('dashboard.live')} <span className="bg-white text-emerald-700 px-1.5 py-0.5 rounded-full text-[10px]">{activeCount}</span></Link>
          <Link to="/catalog?status=pending" title="Próximos — torneos pendientes" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500 text-black text-xs font-bold tracking-widest hover:bg-amber-400 transition shadow-sm hover:shadow-md active:scale-95"><span className="w-2 h-2 rounded-full bg-black" /> {t('dashboard.upcoming')} <span className="bg-black text-amber-400 px-1.5 py-0.5 rounded-full text-[10px]">{pendingCount}</span></Link>
          <Link to="/catalog?status=finished" title="Historial — torneos finalizados (pasados)" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sky-600 text-white text-xs font-bold tracking-widest hover:bg-sky-500 transition shadow-sm hover:shadow-md active:scale-95"><span className="w-2 h-2 rounded-full bg-white" /> {t('dashboard.history')} <span className="bg-white text-sky-700 px-1.5 py-0.5 rounded-full text-[10px]">{finishedCount}</span></Link>
        </div>
        <a href="https://chessorganizers.com" target="_blank" rel="noopener noreferrer" title="Evento — chessorganizers.com" className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-br from-amber-500 to-amber-700 text-white text-sm font-bold shadow-sm hover:shadow-md hover:scale-105 transition">♛</a>
        <button onClick={() => setTourRun(true)} title="Tour guiado" className="inline-flex items-center h-8 px-3 rounded-full border border-fide-600 text-fide-300 text-xs font-bold hover:border-amber-400 hover:text-amber-300 transition">🎯 Tour</button>
      </div>

      {/* Nav tabs */}
      <div data-tour="tabs" className="flex gap-1 border-b border-fide-700/50 mb-6">
        <button onClick={() => setTab('tournaments')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition ${tab === 'tournaments' ? 'border-amber-500 text-amber-400' : 'border-transparent text-fide-400 hover:text-fide-300'}`}>{t('dashboard.tabTournaments')}</button>
        <button onClick={() => setTab('notifications')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition ${tab === 'notifications' ? 'border-amber-500 text-amber-400' : 'border-transparent text-fide-400 hover:text-fide-300'}`}>{t('dashboard.notifications')}</button>
      </div>

      {tab === 'notifications' ? (
        <NotificationSettings />
      ) : (
        <>
          {/* 🎯 CENTRO DE CONTROL ARBITRAL — P1 imprescindible */}
          {myTournaments.length > 0 && selectedTournamentId && (
            <div className="mb-4">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <label className="text-xs font-bold tracking-widest opacity-60">🎯 Centro de Control — Torneo:</label>
                <select value={selectedTournamentId} onChange={(e) => setSelectedTournamentId(e.target.value)} className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-fide-600 bg-white dark:bg-fide-800 text-sm min-w-[220px]">
                  {myTournaments.map((m) => <option key={m.id} value={m.id}>{m.name} — {m.status}</option>)}
                </select>
                <Link to={`/app/tournament/${selectedTournamentId}`} className="text-xs text-amber-600 hover:underline">Abrir gestión →</Link>
                {selectedTournament?.status === 'pending' ? (
                  <span title={t('arbiter.pendingHint')} className="text-xs bg-gray-300 dark:bg-fide-700 text-gray-500 dark:text-fide-400 px-2 py-1 rounded-full font-bold cursor-not-allowed">⚖️ Panel árbitro 🔒</span>
                ) : (
                  <Link to={`/arbiter/tournament/${selectedTournamentId}`} className="text-xs bg-amber-500 text-black px-2 py-1 rounded-full font-bold hover:bg-amber-400">⚖️ Panel árbitro</Link>
                )}
              </div>
              <ArbiterControlCenter tournament={myTournaments.find((m) => m.id === selectedTournamentId)} rounds={controlData.rounds} players={controlData.players} />
            </div>
          )}

          {/* LAYOUT LIMPIO — Sin columna derecha redundante (header ya tiene EN DIRECTO, Escanear y botones LIVE/PRÓXIMOS/HISTORIAL) */}
          <div className="space-y-6 max-w-3xl mx-auto">
              {/* 1. Mis Torneos (MI HISTORIAL) */}
              <div data-tour="tournaments">
              <MyTournamentsList
                tournaments={myTournaments}
                onOpen={handleOpenTournament}
                emptyMessage={t('dashboard.noTournaments')}
              />
              </div>

              {/* 2. Torneos Demo Preconfigurados (3 modalidades) */}
              <div data-tour="demo">
              <DemoTournamentsPanel onOpen={handleSelectDemo} />
              </div>

              {/* 3. 10 Torneos ACTIVOS — Efecto Llamada */}
              <ActiveTournamentsFeed
                title={`🔥 ${t('dashboard.activeFeedTitle')}`}
                subtitle={t('dashboard.activeFeedSubtitle')}
                linkTo="/catalog?status=active"
                linkText={t('dashboard.viewAllActive')}
                limit={10}
                onOpen={handleOpenTournament}
              />
          </div>
        </>
      )}

      {tourRun && <GuidedTour steps={tourSteps} onClose={closeTour} />}

      <ConfirmModal
        open={!!deleteTarget}
        title={t('dashboard.deleteTitle')}
        message={t('dashboard.deleteConfirm', { name: deleteTarget?.name })}
        confirmLabel={t('common.delete')}
        variant="danger"
        onConfirm={() => handleDelete(deleteTarget?.id)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}