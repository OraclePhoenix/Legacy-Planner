import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api, session } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { useFeedback } from '../components/feedback.jsx';
import { Alert, Button, Card, FormBody, PageHead, PasswordField, TextField } from '../components/ui.jsx';
import { useForm } from '../hooks.js';
import { copyText } from '../platform.js';
import { t } from '../words.jsx';

const EMPTY = { password: '', code: '' };

function RecoveryCodes({ codes, onDone }) {
  const { notify } = useFeedback();
  const copy = async () => {
    if (await copyText(codes.join('\n'))) notify(t('security.copied'));
    else notify(t('security.copyFailed'), 'error');
  };
  return (
    <>
      <Alert kind="warning">{t('security.saveCodes')}</Alert>
      <ul className="codes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
      <div className="actions">
        <Button onClick={copy}>{t('security.copy')}</Button>
        <Button look="primary" onClick={onDone}>{t('security.savedCodes')}</Button>
      </div>
    </>
  );
}

function TwoStep() {
  const { user, setUser } = useAuth();
  const { notify } = useFeedback();
  const [step, setStep] = useState('idle');
  const [setup, setSetup] = useState(null);
  const [qr, setQr] = useState('');
  const [codes, setCodes] = useState(null);
  const [form, bind, setForm] = useForm(EMPTY);

  useEffect(() => {
    if (setup) QRCode.toDataURL(setup.otpauthUrl, { margin: 1, width: 400 }).then(setQr);
  }, [setup]);

  const reset = () => { setStep('idle'); setForm(EMPTY); setSetup(null); setQr(''); };
  const post = (path, body) => api(`/me/two-factor/${path}`, { method: 'POST', body });

  const start = async () => {
    setSetup(await post('setup', { password: form.password }));
    setStep('scan');
  };
  const enable = async () => {
    setCodes((await post('enable', { code: form.code })).recoveryCodes);
    setUser({ ...user, twoFactorEnabled: true });
    reset();
    notify(t('security.enabled'));
  };
  const disable = async () => {
    await post('disable', form);
    setUser({ ...user, twoFactorEnabled: false });
    reset();
    notify(t('security.disabled'));
  };
  const replaceCodes = async () => {
    setCodes((await post('recovery-codes', form)).recoveryCodes);
    reset();
  };

  const body = () => {
    if (codes) return <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />;
    if (step === 'password') {
      return <FormBody key={step} submit={start} submitLabel={t('security.continue')} onCancel={reset}><PasswordField {...bind('password')} /></FormBody>;
    }
    if (step === 'scan') {
      return (
        <FormBody key={step} submit={enable} submitLabel={t('security.enable')} onCancel={reset}>
          <p>{t('security.scan')}</p>
          {qr && <img className="qr" src={qr} alt={t('security.qrAlt')} width={200} height={200} />}
          <p className="hint">{t('security.cantScan')} <code>{setup.secret.match(/.{1,4}/g).join(' ')}</code></p>
          <TextField label={t('security.code')} inputMode="numeric" autoComplete="one-time-code" required {...bind('code')} />
        </FormBody>
      );
    }
    if (step === 'disable' || step === 'codes') {
      const off = step === 'disable';
      return (
        <FormBody key={step} submit={off ? disable : replaceCodes} look={off ? 'danger' : 'primary'} onCancel={reset}
          submitLabel={t(off ? 'security.disableSubmit' : 'security.newCodesSubmit')}>
          <PasswordField {...bind('password')} />
          <TextField label={t('security.codeOrRecovery')} autoComplete="one-time-code" autoCapitalize="none" required {...bind('code')} />
        </FormBody>
      );
    }
    return (
      <div className="actions">
        {user.twoFactorEnabled ? (
          <>
            <Button onClick={() => setStep('disable')}>{t('security.disable')}</Button>
            <Button onClick={() => setStep('codes')}>{t('security.newCodes')}</Button>
          </>
        ) : <Button look="primary" onClick={() => setStep('password')}>{t('security.turnOn')}</Button>}
      </div>
    );
  };

  return (
    <Card title={t('security.twoStep')} aside={<span className={`status status-${user.twoFactorEnabled ? 'good' : 'waiting'}`}>{t(user.twoFactorEnabled ? 'security.on' : 'security.off')}</span>}>
      <p className="muted">{t('security.twoStepIntro')}</p>
      {body()}
    </Card>
  );
}

function ChangePassword() {
  const { notify } = useFeedback();
  const [form, bind, setForm] = useForm({ currentPassword: '', password: '' });
  const submit = async () => {
    await session.set((await api('/me/password', { method: 'POST', body: form })).token);
    setForm({ currentPassword: '', password: '' });
    notify(t('security.changed'));
  };
  return (
    <Card title={t('security.password')}>
      <FormBody submit={submit} submitLabel={t('security.change')}>
        <PasswordField label={t('security.current')} {...bind('currentPassword')} />
        <PasswordField label={t('security.new')} fresh {...bind('password')} />
      </FormBody>
    </Card>
  );
}

export default function Security() {
  return (
    <>
      <PageHead title={t('screens.security')} />
      <TwoStep />
      <ChangePassword />
    </>
  );
}
