import { useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { useAction, useFeedback } from '../components/feedback.jsx';
import { Alert, Button, Card, FormSheet, Loaded, Modal, PageHead, PasswordField, Row, Rows, Status, TextField } from '../components/ui.jsx';
import { fillName, formatDateTime, useApi } from '../hooks.js';
import { T, t, tOr } from '../words.jsx';

const FINISHED = ['dispatching', 'sent', 'failed'];

function SendNow({ plan, required, onSent }) {
  const { user } = useAuth();
  const { notify } = useFeedback();
  const [step, setStep] = useState(0);
  const [phrase, setPhrase] = useState('');
  const [password, setPassword] = useState('');
  const close = () => { setStep(0); setPhrase(''); setPassword(''); };
  const people = new Set(plan.map((p) => p.contact.id)).size;

  const submit = async () => {
    await api('/activations', { method: 'POST', body: { password, confirmationPhrase: phrase } });
    close();
    onSent();
    notify(t('send.scheduled'));
  };

  return (
    <Card title={t('send.now')}>
      <p><T k="send.explain" hours={user.dispatchDelayHours} /></p>
      <p className="muted">{plan.length ? t('send.ready', { messages: t('send.messages', { count: plan.length }), people: t('send.people', { count: people }) }) : t('send.notReady')}</p>
      <div className="actions"><Button look="danger" disabled={plan.length === 0} onClick={() => setStep(1)}>{t('send.start')}</Button></div>

      <Modal open={step === 1} title={t('send.reviewTitle')} onClose={close}>
        <Rows>
          {plan.map(({ message, contact }) => (
            <Row key={`${message.id}-${contact.id}`} title={contact.name} detail={[contact.phone, contact.email].filter(Boolean).join(' · ')} note={fillName(message.body, contact.name)} />
          ))}
        </Rows>
        <div className="actions">
          <Button onClick={close}>{t('common.cancel')}</Button>
          <Button look="danger" onClick={() => setStep(2)}>{t('send.reviewOk')}</Button>
        </div>
      </Modal>
      <FormSheet open={step === 2} title={t('send.confirmTitle')} onClose={close} submit={submit} submitLabel={t('send.schedule')} look="danger" disabled={phrase !== required || !password}>
        <TextField label={t('send.phrase', { phrase: required })} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} required value={phrase} onChange={setPhrase} />
        <PasswordField value={password} onChange={setPassword} />
      </FormSheet>
    </Card>
  );
}

function InProgress({ current, onChanged }) {
  const { notify } = useFeedback();
  const [cancelling, setCancelling] = useState(false);
  const [password, setPassword] = useState('');
  const [run, busy] = useAction();
  const close = () => { setCancelling(false); setPassword(''); };

  const checkIn = async () => {
    await run(() => api('/me/check-in', { method: 'POST' }), t('send.checkedIn'));
    onChanged();
  };
  const submit = async () => {
    await api(`/activations/${current.id}/cancel`, { method: 'POST', body: { password } });
    close();
    onChanged();
    notify(t('send.cancelled'));
  };

  return (
    <Card title={t('send.current')} tone="urgent" aside={<Status value={current.status} words="send.status" />}>
      <p>{t(`send.statusExplain.${current.status}`)}</p>
      {current.checkInDeadline && current.status === 'checkin_pending' && <p><T k="send.deadline" date={formatDateTime(current.checkInDeadline)} /></p>}
      {current.dispatchAt && <p><T k="send.sendsAt" date={formatDateTime(current.dispatchAt)} /></p>}
      <div className="actions">
        {current.status !== 'dispatching' && <Button look={current.source === 'manual' ? 'primary' : 'quiet'} onClick={() => setCancelling(true)}>{t('send.cancelRun')}</Button>}
        {current.source !== 'manual' && current.status !== 'dispatching' && <Button look="primary" disabled={busy} onClick={checkIn}>{t('send.checkIn')}</Button>}
      </div>
      <FormSheet open={cancelling} title={t('send.cancelTitle')} onClose={close} cancelLabel={t('send.keep')} submit={submit} submitLabel={t('send.cancelRun')}>
        <p>{t('send.cancelExplain')}</p>
        <PasswordField value={password} onChange={setPassword} />
      </FormSheet>
    </Card>
  );
}

function deliveryNote(d) {
  return [
    t(`send.deliveryExplain.${d.status}`),
    d.attempts > 1 && t('send.attempts', { count: d.attempts }),
    d.status === 'retrying' && d.nextAttemptAt && t('send.nextTry', { date: formatDateTime(d.nextAttemptAt) }),
    d.error,
  ].filter(Boolean).join(' ');
}

function Deliveries({ run, receiptsOff, onClose }) {
  const deliveries = useApi(`/activations/${run.id}/deliveries`);
  return (
    <Modal open title={t('send.details')} onClose={onClose}>
      <Loaded query={deliveries} isEmpty={(d) => d.deliveries.length === 0} empty={t('send.detailsEmpty')}>
        {(d) => (
          <Rows>
            {d.deliveries.map((x) => (
              <Row key={x.id} title={x.contactName || t('send.deletedContact')} after={<Status value={x.status} words="send.delivery" />} note={deliveryNote(x)}
                detail={[x.templateName, t(`messages.channels.${x.channel}`)].filter(Boolean).join(' · ')} />
            ))}
          </Rows>
        )}
      </Loaded>
      {receiptsOff && <p className="hint">{t('send.receiptHint')}</p>}
      <div className="actions"><Button onClick={onClose}>{t('common.close')}</Button></div>
    </Modal>
  );
}

export default function Send() {
  const runs = useApi('/activations');
  const messages = useApi('/templates');
  const contacts = useApi('/contacts');
  const [details, setDetails] = useState(null);

  const byId = Object.fromEntries((contacts.data?.contacts || []).map((c) => [c.id, c]));
  const plan = (messages.data?.templates || []).flatMap((m) => m.contactIds.map((id) => ({ message: m, contact: byId[id] }))).filter((p) => p.contact);

  return (
    <>
      <PageHead title={t('screens.send')} />
      <Loaded query={runs}>
        {(d) => {
          const past = d.activations.filter((a) => a.id !== d.current?.id);
          return (
            <>
              {d.smsMode === 'mock' && <Alert kind="info">{t('send.mock')}</Alert>}
              {!d.notificationsEnabled && <Alert kind="warning">{t('send.off')}</Alert>}
              {d.current
                ? <InProgress current={d.current} onChanged={runs.reload} />
                : <SendNow plan={plan} required={d.confirmationPhrase} onSent={runs.reload} />}
              <Card title={t('send.past')}>
                {past.length === 0 && <p className="state">{t('send.pastEmpty')}</p>}
                <Rows>
                  {past.map((a) => (
                    <Row key={a.id} title={formatDateTime(a.createdAt)} after={<Status value={a.status} words="send.status" />}
                      detail={[t(`send.source.${a.source}`), a.cancelReason && tOr('send.reason', a.cancelReason, a.cancelReason)].filter(Boolean).join(' · ')}
                      note={FINISHED.includes(a.status) && <Button look="plain" onClick={() => setDetails(a)}>{t('send.details')}</Button>} />
                  ))}
                </Rows>
              </Card>
              {details && <Deliveries run={details} receiptsOff={!d.deliveryReceipts && d.smsMode === 'live'} onClose={() => setDetails(null)} />}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
