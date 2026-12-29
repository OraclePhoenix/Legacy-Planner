import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { Button, Card, Loaded, PageHead, Row, Rows } from '../components/ui.jsx';
import { formatDateTime, useApi } from '../hooks.js';
import { t, tOr } from '../words.jsx';

const LIMIT = 25;
const plain = (value) => [value].flat().join(', ').replace(/_/g, ' ');

// What else the server recorded, minus ids that mean nothing to a reader.
function detailsOf({ details }) {
  return Object.entries(details || {})
    .filter(([key, value]) => !/id$/i.test(key) && value !== null && (typeof value !== 'object' || Array.isArray(value)))
    .map(([key, value]) => (key === 'reason' ? tOr('send.reason', value, plain(value)) : `${plain(key)}: ${plain(value)}`))
    .join(' · ');
}

export default function Activity() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const log = useApi(`/audit?page=${page}&limit=${LIMIT}`);
  const who = (e) => (e.actor_id === user.id ? t('activity.you') : e.actor_name || t('activity.system'));

  return (
    <>
      <PageHead title={t('screens.activity')} intro={t('activity.intro')} />
      <Card>
        <Loaded query={log} isEmpty={(d) => d.total === 0} empty={t('activity.empty')}>
          {({ entries, total }) => {
            const pages = Math.max(1, Math.ceil(total / LIMIT));
            return (
              <>
                <Rows>
                  {entries.map((e) => (
                    <Row key={e.id} title={tOr('activity.events', e.action, e.action)} detail={`${formatDateTime(e.created_at)} · ${who(e)}`}
                      note={detailsOf(e)} />
                  ))}
                </Rows>
                {pages > 1 && (
                  <nav className="actions" aria-label={t('activity.pages')}>
                    <span className="muted">{t('activity.page', { page, pages })}</span>
                    <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('activity.previous')}</Button>
                    <Button disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('activity.next')}</Button>
                  </nav>
                )}
              </>
            );
          }}
        </Loaded>
      </Card>
    </>
  );
}
