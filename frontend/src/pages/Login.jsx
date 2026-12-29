import { useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { useFeedback } from '../components/feedback.jsx';
import { Mark } from '../components/Mark.jsx';
import { Alert, Button, Card, PasswordField, TextField } from '../components/ui.jsx';
import { useForm } from '../hooks.js';
import { APP } from '../structure.js';
import { t } from '../words.jsx';

const FIELDS = {
  login: ['email', 'password'],
  register: ['name', 'email', 'password'],
  forgot: ['email'],
  reset: ['email', 'code', 'password'],
  code: ['totp'],
};

export default function Login() {
  const { signIn } = useAuth();
  const { notify } = useFeedback();
  const [mode, setMode] = useState('login');
  const [form, bind, setForm] = useForm({ name: '', email: '', password: '', code: '', totp: '' });
  const [message, setMessage] = useState({});
  const [busy, setBusy] = useState(false);
  const go = (next) => { setMode(next); setMessage({}); };
  const has = (field) => FIELDS[mode].includes(field);

  // Shown as a notice, because signing in replaces this screen.
  const login = async (extra) => {
    const data = await signIn('login', { email: form.email, password: form.password, ...extra });
    if (data.twoFactorRequired) {
      setForm({ ...form, totp: '' });
      go('code');
    } else if (data.recoveryCodesLeft !== undefined) notify(t('signIn.recoveryUsed', { count: data.recoveryCodesLeft }));
    else if (data.cancelledInactivityRuns) notify(t('signIn.welcomeBack'));
  };

  const submitters = {
    login: () => login(),
    code: () => login({ code: form.totp }),
    register: () => signIn('register', { name: form.name, email: form.email, password: form.password }),
    forgot: async () => {
      await api('/auth/forgot-password', { method: 'POST', body: { email: form.email } });
      setForm({ ...form, password: '', code: '' });
      setMode('reset');
      setMessage({ info: t('signIn.codeSent') });
    },
    reset: async () => {
      await api('/auth/reset-password', { method: 'POST', body: { email: form.email, code: form.code, password: form.password } });
      await login();
    },
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage({});
    try {
      await submitters[mode]();
    } catch (err) {
      setMessage({ error: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="door">
      <Card as="form" onSubmit={submit}>
        <Mark />
        <h1>{APP.name}</h1>
        <p className="muted">{t(`signIn.${mode}.intro`)}</p>
        <Alert>{message.error}</Alert>
        <Alert kind="info">{message.info}</Alert>
        {has('name') && <TextField label={t('signIn.name')} autoComplete="name" required {...bind('name')} />}
        {has('email') && <TextField label={t('signIn.email')} type="email" autoComplete="email" autoCapitalize="none" required {...bind('email')} />}
        {has('code') && <TextField label={t('signIn.resetCode')} inputMode="numeric" autoComplete="one-time-code" pattern="\s*\d{6}\s*" required {...bind('code')} />}
        {has('totp') && <TextField label={t('signIn.codeLabel')} autoComplete="one-time-code" autoCapitalize="none" autoFocus required {...bind('totp')} />}
        {has('password') && <PasswordField label={t(mode === 'reset' ? 'signIn.newPassword' : 'signIn.password')} fresh={mode !== 'login'} {...bind('password')} />}
        <Button type="submit" look="primary" disabled={busy}>{t(`signIn.${mode}.submit`)}</Button>
        {mode === 'login' && <Button look="plain" onClick={() => go('forgot')}>{t('signIn.toForgot')}</Button>}
        {mode === 'reset' && <Button look="plain" onClick={() => go('forgot')}>{t('signIn.resend')}</Button>}
        {mode === 'login'
          ? <Button look="plain" onClick={() => go('register')}>{t('signIn.toRegister')}</Button>
          : <Button look="plain" onClick={() => go('login')}>{t('signIn.toLogin')}</Button>}
        {(mode === 'forgot' || mode === 'reset') && <p className="hint">{t('signIn.noPhone')}</p>}
      </Card>
    </main>
  );
}
