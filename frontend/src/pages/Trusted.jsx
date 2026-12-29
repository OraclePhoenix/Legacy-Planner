import { useState } from 'react';
import { api } from '../api/client.js';
import { useAction, useFeedback } from '../components/feedback.jsx';
import { Alert, Button, Card, CheckField, FormBody, FormSheet, Loaded, Modal, PageHead, PasswordField, Status, SwitchField, TextField } from '../components/ui.jsx';
import { formatDateTime, useApi, useForm } from '../hooks.js';
import { T, t } from '../words.jsx';
import { NoteGroups } from './Vault.jsx';

function MyContacts() {
  const trusted = useApi('/trustees');
  const { notify, confirm } = useFeedback();
  const [run] = useAction();
  const [form, bind, setForm] = useForm({ email: '', canConfirm: false });

  const add = async () => {
    await api('/trustees', { method: 'POST', body: { ...form, canReport: true } });
    setForm({ email: '', canConfirm: false });
    trusted.reload();
    notify(t('trusted.added'));
  };
  const update = (person, changes) => run(async () => {
    await api(`/trustees/${person.id}`, { method: 'PATCH', body: changes });
    await trusted.reload();
  });
  const remove = async (person) => {
    if (!(await confirm({ text: t('trusted.removeConfirm', { name: person.name || person.email }), action: t('trusted.remove') }))) return;
    await run(() => api(`/trustees/${person.id}`, { method: 'DELETE' }), t('trusted.removed'));
    trusted.reload();
  };

  return (
    <Card title={t('trusted.mine')}>
      <p className="muted">{t('trusted.mineIntro')}</p>
      <Loaded query={trusted} isEmpty={(d) => d.trustees.length === 0} empty={t('trusted.mineEmpty')}>
        {({ trustees }) => trustees.map((p) => (
          <article key={p.id} className="person">
            <div className="card-head"><h3>{p.name || p.email}</h3><Status value={p.status} words="trusted.status" /></div>
            {p.name && <p className="muted">{p.email}</p>}
            <SwitchField label={t('trusted.canReport')} value={p.canReport} onChange={(canReport) => update(p, { canReport })} />
            <SwitchField label={t('trusted.canConfirm')} value={p.canConfirm} onChange={(canConfirm) => update(p, { canConfirm })} />
            <Button look="plain" className="btn btn-plain btn-delete" onClick={() => remove(p)}>{t('trusted.remove')}</Button>
          </article>
        ))}
      </Loaded>
      <div className="person">
        <h3>{t('trusted.add')}</h3>
        <FormBody submit={add} submitLabel={t('trusted.add')}>
          <TextField label={t('trusted.email')} type="email" required autoComplete="off" {...bind('email')} />
          <CheckField label={t('trusted.canConfirm')} {...bind('canConfirm')} />
        </FormBody>
      </div>
    </Card>
  );
}

const STATUS_LINE = {
  checkin_pending: (r) => t('trusted.checkinUntil', { date: formatDateTime(r.checkInDeadline) }),
  awaiting_trustee: () => t('trusted.needsConfirm'),
  awaiting_admin: () => t('trusted.needsAdmin'),
  scheduled: (r) => t('trusted.sendsAt', { date: formatDateTime(r.dispatchAt) }),
  dispatching: () => t('trusted.sendingNow'),
};

const actionPath = {
  report: (p) => `/trustees/people/${p.id}/report`,
  confirm: (p) => `/trustees/people/${p.id}/activations/${p.currentRun.id}/confirm`,
  withdraw: (p) => `/trustees/people/${p.id}/activations/${p.currentRun.id}/withdraw`,
};

function actionsFor(person) {
  const run = person.currentRun;
  if (!run) return person.canReport ? ['report'] : [];
  return [
    run.status === 'awaiting_trustee' && person.canConfirm && !run.reportedByMe && 'confirm',
    run.reportedByMe && run.status !== 'dispatching' && 'withdraw',
  ].filter(Boolean);
}

function ActionSheet({ kind, person, onClose, onDone }) {
  const { notify } = useFeedback();
  const [password, setPassword] = useState('');
  const submit = async () => {
    await api(actionPath[kind](person), { method: 'POST', body: { password } });
    onDone();
    notify(t('trusted.done', { name: person.name }));
  };
  return (
    <FormSheet open title={t(`trusted.${kind}.title`)} onClose={onClose} submit={submit} submitLabel={t(`trusted.${kind}.submit`)} look={kind === 'withdraw' ? 'primary' : 'danger'}>
      <p>{t(`trusted.${kind}.explain`, { name: person.name })}</p>
      <PasswordField value={password} onChange={setPassword} />
    </FormSheet>
  );
}

function PeopleWhoTrustMe() {
  const invites = useApi('/trustees/invitations');
  const people = useApi('/trustees/people');
  const [action, setAction] = useState(null);
  const [notes, setNotes] = useState(null);
  const [run, busy] = useAction();
  const waiting = invites.data?.invitations || [];

  const answer = (invite, verb) => run(async () => {
    await api(`/trustees/invitations/${invite.id}/${verb}`, { method: 'POST' });
    await Promise.all([invites.reload(), people.reload()]);
  });
  const read = (p) => run(async () => setNotes(await api(`/trustees/people/${p.id}/vault`)));

  return (
    <Card title={t('trusted.theirs')}>
      {waiting.map((invite) => (
        <Alert key={invite.id} kind="info">
          <T k={invite.canConfirm ? 'trusted.inviteConfirm' : 'trusted.invite'} name={invite.ownerName} />
          <div className="actions">
            <Button disabled={busy} onClick={() => answer(invite, 'decline')}>{t('trusted.decline')}</Button>
            <Button look="primary" disabled={busy} onClick={() => answer(invite, 'accept')}>{t('trusted.accept')}</Button>
          </div>
        </Alert>
      ))}
      <Loaded query={people} isEmpty={(d) => d.people.length === 0} empty={waiting.length === 0 && t('trusted.theirsEmpty')}>
        {(d) => d.people.map((p) => (
          <article key={p.id} className="person">
            <div className="card-head"><h3>{p.name}</h3>{p.currentRun && <Status value={p.currentRun.status} words="send.status" />}</div>
            <p className="muted">{p.email}</p>
            <p>{p.currentRun ? STATUS_LINE[p.currentRun.status]?.(p.currentRun) : t('trusted.nothing')}</p>
            {p.vaultAvailable && <p>{t('trusted.notesReady', { name: p.name })}</p>}
            <div className="actions">
              {actionsFor(p).map((kind) => <Button key={kind} look={kind === 'confirm' ? 'danger' : 'quiet'} onClick={() => setAction({ kind, person: p })}>{t(`trusted.${kind}.open`)}</Button>)}
              {p.vaultAvailable && <Button look="primary" disabled={busy} onClick={() => read(p)}>{t('trusted.readNotes')}</Button>}
            </div>
          </article>
        ))}
      </Loaded>
      {notes && (
        <Modal open title={t('trusted.notesTitle', { name: notes.name })} onClose={() => setNotes(null)}>
          <NoteGroups entries={notes.entries} wrap={(label, rows) => <section key={label}><h3>{label}</h3>{rows}</section>} />
          <div className="actions"><Button onClick={() => setNotes(null)}>{t('common.close')}</Button></div>
        </Modal>
      )}
      {action && <ActionSheet {...action} onClose={() => setAction(null)} onDone={() => { setAction(null); people.reload(); }} />}
    </Card>
  );
}

export default function Trusted() {
  return (
    <>
      <PageHead title={t('screens.trusted')} />
      <MyContacts />
      <PeopleWhoTrustMe />
    </>
  );
}
