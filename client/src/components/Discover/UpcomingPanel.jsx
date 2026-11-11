import { useMemo, useState } from 'react';
import { Card, CardHeader, Tabs, Badge } from '../../design-system/ui.jsx';
import { STATUS_STYLES } from '../../design-system/tokens.js';
import { sourceName } from '../../data/chessSources.js';
import { useI18n } from '../../i18n/context.jsx';

export default function UpcomingPanel({ items = [], live = false }) {
  const { t } = useI18n();
  const [tab, setTab] = useState('all');
  const sources = useMemo(() => ['all', ...new Set(items.map((i) => i.source))], [items]);
  const list = tab === 'all' ? items : items.filter((i) => i.source === tab);
  return (
    <Card>
      <CardHeader title={t('dp.dpUpTitle')} subtitle={t('dp.dpUpSub')}
        action={<span className="text-[10px] text-gray-400">{list.length} {t('dp.dpEvents')}{live ? ' · ● LIVE' : ''}</span>} />
      <div className="px-4 pt-3">
        <Tabs tabs={sources.map((s) => ({ key: s, label: s === 'all' ? t('dp.dpTabAll') : sourceName(s) }))} value={tab} onChange={setTab} />
      </div>
      <div className="p-4 grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {list.map((tr) => {
          const web = tr.officialUrl || tr.broadcastUrl || '';
          return (
            <div key={tr.id} className="border border-gray-200 dark:border-fide-700 rounded-xl p-3 hover:shadow-md transition">
              {web ? (
                <a href={web} target="_blank" rel="noreferrer" title={t('dp.dpWebOfficial', { name: tr.name })}
                  className="font-bold text-xs dark:text-white truncate block hover:text-amber-600 dark:hover:text-amber-400 hover:underline">{tr.name}</a>
              ) : (
                <h4 className="font-bold text-xs dark:text-white truncate">{tr.name}</h4>
              )}
              <p className="text-[11px] text-gray-500 dark:text-fide-400 mt-1">📅 {tr.date} · 📍 {tr.city}</p>
              <p className="text-[11px] text-gray-500 dark:text-fide-400">♟ {tr.system} · ⏱ {tr.rhythm || '—'} · 🏷️ {tr.level || t('dp.dpOpenDefault')}</p>
              <div className="mt-2 flex items-center gap-2">
                <Badge tone={STATUS_STYLES.upcoming}>{t('dp.dpUpcomingBadge')}</Badge>
                <span className="text-[10px] text-gray-400">{sourceName(tr.source)}</span>
                <span className="ml-auto flex items-center gap-2">
                  {web && (
                    <a href={web} target="_blank" rel="noreferrer" title={t('dp.dpWebTitle')}
                      className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline">{t('dp.dpWebsite')}</a>
                  )}
                </span>
              </div>
            </div>
          );
        })}
        {list.length === 0 && <p className="text-xs text-gray-400 col-span-full text-center py-4">{t('dp.dpUpEmpty')}</p>}
      </div>
    </Card>
  );
}
