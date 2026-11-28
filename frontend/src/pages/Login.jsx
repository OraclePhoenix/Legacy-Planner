import { useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { Alert, Field } from '../components/ui.jsx';

const SUBTITLE = {
  login: 'Sign in to your plan.',
  register: 'Create your account.',
  forgot: 'We will text a reset code to the mobile number saved in your settings.',
  reset: 'Enter the code we texted you and choose a new password.',
};

export default function Login() {
  const { signIn } = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', code: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const go = (next) => { setMode(next); setError(''); setNotice(''); };

  const welcome = (data) => {
    if (data.cancelledInactivityRuns) setNotice('Welcome back. A pending inactivity notification was cancelled.');
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (mode === 'login') welcome(await signIn('login', { email: form.email, password: form.password }));
      else if (mode === 'register') await signIn('register', { name: form.name, email: form.email, password: form.password });
      else if (mode === 'forgot') {
        await api('/auth/forgot-password', { method: 'POST', body: { email: form.email } });
        setForm({ ...form, password: '', code: '' });
        setMode('reset');
        setNotice('If that account has a mobile number saved, a 6-digit code is on its way. It works for 15 minutes.');
      } else if (mode === 'reset') {
        await api('/auth/reset-password', { method: 'POST', body: { email: form.email, code: form.code, password: form.password } });
        welcome(await signIn('login', { email: form.email, password: form.password }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const newPassword = mode === 'register' || mode === 'reset';

  return (
    <main className="auth-page">
      <form className="card auth-card" onSubmit={submit}>
        <h1>Legacy Planner</h1>
        <p className="muted">{SUBTITLE[mode]}</p>
        <Alert>{error}</Alert>
        <Alert kind="info">{notice}</Alert>
        {mode === 'register' && (
          <Field label="Name" id="name"><input id="name" value={form.name} onChange={set('name')} required autoComplete="name" /></Field>
        )}
        <Field label="Email" id="email"><input id="email" type="email" value={form.email} onChange={set('email')} required autoComplete="email" /></Field>
        {mode === 'reset' && (
          <Field label="Code from the text" id="code">
            <input id="code" value={form.code} onChange={set('code')} required inputMode="numeric" autoComplete="one-time-code" pattern="\s*\d{6}\s*" />
          </Field>
        )}
        {mode !== 'forgot' && (
          <Field label={mode === 'reset' ? 'New password' : 'Password'} id="password" hint={newPassword ? 'At least 10 characters, with a letter and a number.' : null}>
            <input id="password" type="password" value={form.password} onChange={set('password')} required
              autoComplete={newPassword ? 'new-password' : 'current-password'} aria-describedby={newPassword ? 'password-hint' : undefined} />
          </Field>
        )}
        <button className="btn btn-primary" disabled={busy}>
          {{ login: 'Sign in', register: 'Create account', forgot: 'Text me a code', reset: 'Set new password' }[mode]}
        </button>
        {mode === 'login' && <button type="button" className="btn-link" onClick={() => go('forgot')}>Forgot your password?</button>}
        {mode === 'reset' && <button type="button" className="btn-link" onClick={() => go('forgot')}>Send a new code</button>}
        <button type="button" className="btn-link" onClick={() => go(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'New here? Create an account' : 'Back to sign in'}
        </button>
        {(mode === 'forgot' || mode === 'reset') && (
          <p className="hint">No mobile number on your account? Whoever runs your Legacy Planner server can set a temporary password for you.</p>
        )}
      </form>
    </main>
  );
}
