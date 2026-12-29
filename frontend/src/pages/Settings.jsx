import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { useAction, useFeedback } from '../components/feedback.jsx';
import { Button, Card, FormBody, NumberField, PageHead, SwitchField, TextField } from '../components/ui.jsx';
import { useForm } from '../hooks.js';
import { t } from '../words.jsx';

// Each card saves only its own fields, so one invalid value can't block the rest.
function SettingsCard({ title, fields, before, children }) {
  const { user, setUser } = useAuth();
  const { notify } = useFeedback();
  const [form, bind] = useForm(Object.fromEntries(fields.map((f) => [f, user[f] ?? ''])));
  const submit = async () => {
    const body = { ...form, ...('phone' in form && { phone: form.phone || null }) };
    setUser((await api('/me', { method: 'PATCH', body })).user);
    notify(t('settings.saved'));
  };
  return <Card title={title}>{before}<FormBody submit={submit}>{children(bind, form)}</FormBody></Card>;
}

function Steps({ form }) {
  const step = (name, count) => t(`settings.steps.${name}`, { count });
  const steps = [
    step('away', form.inactivityDays), step('text'), step('wait', form.checkinGraceHours),
    form.requireAdminConfirmation && step('admin'),
    // The server asks an administrator when both are on.
    form.requireTrusteeConfirmation && !form.requireAdminConfirmation && step('trusted'),
    step('delay', form.dispatchDelayHours), step('send'),
  ].filter(Boolean);
  return (
    <div className="steps">
      <h3>{t('settings.stepsTitle')}</h3>
      <ol>{steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <p className="hint">{t('settings.stepsHint')}</p>
    </div>
  );
}

export default function Settings() {
  const { user, logout } = useAuth();
  const [run, busy] = useAction();
  const sendTest = () => run(
    () => api('/me/test-message', { method: 'POST', body: {} }),
    (res) => t(res.mode === 'mock' ? 'settings.testMock' : 'settings.testLive', { to: res.to }),
  );

  return (
    <>
      <PageHead title={t('screens.settings')} />
      <SettingsCard title={t('settings.profile')} fields={['name', 'phone']}>
        {(bind) => (
          <>
            <TextField label={t('settings.name')} autoComplete="name" required {...bind('name')} />
            <TextField label={t('settings.phone')} hint={t('settings.phoneHint')} type="tel" autoComplete="tel" {...bind('phone')} />
            {user.phone && <Button disabled={busy} onClick={sendTest}>{t('settings.testText')}</Button>}
          </>
        )}
      </SettingsCard>
      <SettingsCard title={t('settings.auto')} fields={['inactivityEnabled', 'inactivityDays', 'checkinGraceHours', 'dispatchDelayHours', 'requireAdminConfirmation', 'requireTrusteeConfirmation']}>
        {(bind, form) => (
          <>
            <SwitchField label={t('settings.autoOn')} {...bind('inactivityEnabled')} />
            <div className="fields">
              <NumberField label={t('settings.days')} min={7} max={365} {...bind('inactivityDays')} />
              <NumberField label={t('settings.grace')} min={24} max={720} {...bind('checkinGraceHours')} />
              <NumberField label={t('settings.delay')} min={1} max={168} {...bind('dispatchDelayHours')} />
            </div>
            <SwitchField label={t('settings.needAdmin')} {...bind('requireAdminConfirmation')} />
            <SwitchField label={t('settings.needTrusted')} {...bind('requireTrusteeConfirmation')} />
            <Steps form={form} />
          </>
        )}
      </SettingsCard>
      <SettingsCard title={t('settings.reminders')} fields={['remindersEnabled', 'reminderIntervalDays', 'reminderLookaheadDays']}>
        {(bind) => (
          <>
            <SwitchField label={t('settings.remindersOn')} {...bind('remindersEnabled')} />
            <div className="fields">
              <NumberField label={t('settings.remindersEvery')} min={1} max={30} {...bind('reminderIntervalDays')} />
              <NumberField label={t('settings.remindersWithin')} min={0} max={60} {...bind('reminderLookaheadDays')} />
            </div>
            <p className="hint">{t('settings.remindersHint')}</p>
          </>
        )}
      </SettingsCard>
      {/* Wide screens have this in the sidebar. */}
      <div className="only-narrow"><Button onClick={logout}>{t('common.signOut')}</Button></div>
    </>
  );
}
