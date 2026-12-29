import { useState } from 'react';
import { api } from '../api/client.js';
import { useAction, useFeedback } from '../components/feedback.jsx';
import { Button, Card, Loaded, PageHead, Row, Rows, SelectField, Status } from '../components/ui.jsx';
import { formatDateTime, useApi } from '../hooks.js';
import { optionsFrom, t } from '../words.jsx';

export default function Admin() {
  const [status, setStatus] = useState('awaiting_admin');
  const runs = useApi(`/admin/activations${status === 'all' ? '' : `?status=${status}`}`);
  const { confirm } = useFeedback();
  const [run, busy] = useAction();

  const act = async (a, action) => {
    const ask = action === 'confirm' ? 'confirmAsk' : 'rejectAsk';
    const done = action === 'confirm' ? 'confirmed' : 'rejected';
    if (!(await confirm({ text: t(`admin.${ask}`, { name: a.userName }), action: t(`admin.${action}`) }))) return;
    await run(() => api(`/admin/activations/${a.id}/${action}`, { method: 'POST' }), t(`admin.${done}`, { name: a.userName }));
    runs.reload();
  };

  return (
    <>
      <PageHead title={t('screens.admin')} intro={t('admin.intro')} />
      <Card>
        <SelectField label={t('admin.show')} options={optionsFrom('admin.filters')} value={status} onChange={setStatus} />
        <Loaded query={runs} isEmpty={(d) => d.activations.length === 0} empty={t('admin.empty')}>
          {({ activations }) => (
            <Rows>
              {activations.map((a) => (
                <Row key={a.id} title={a.userName} after={<Status value={a.status} words="send.status" />}
                  detail={[a.userEmail, t('admin.started', { date: formatDateTime(a.createdAt) }), a.dispatchAt && t('admin.sendsAt', { date: formatDateTime(a.dispatchAt) })].filter(Boolean).join(' · ')}
                  note={['awaiting_admin', 'checkin_pending', 'scheduled'].includes(a.status) && (
                    <span className="actions">
                      <Button disabled={busy} onClick={() => act(a, 'reject')}>{t('admin.reject')}</Button>
                      {a.status === 'awaiting_admin' && <Button look="danger" disabled={busy} onClick={() => act(a, 'confirm')}>{t('admin.confirm')}</Button>}
                    </span>
                  )} />
              ))}
            </Rows>
          )}
        </Loaded>
      </Card>
    </>
  );
}
