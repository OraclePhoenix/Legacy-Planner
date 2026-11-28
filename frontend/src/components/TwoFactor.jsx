import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api } from '../api/client.js';
import { useAuth } from '../auth.jsx';
import { Alert, Field } from './ui.jsx';

function RecoveryCodes({ codes, onDone }) {
  return (
    <div>
      <Alert kind="warning">
        Save these recovery codes somewhere safe, such as with your will or in a password manager. Each one works once
        if you lose the phone with your authenticator app. They will not be shown again.
      </Alert>
      <ul className="codes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
      <div className="actions">
        <button type="button" className="btn" onClick={() => navigator.clipboard?.writeText(codes.join('\n'))}>Copy</button>
        <button type="button" className="btn btn-primary" onClick={onDone}>I've saved them</button>
      </div>
    </div>
  );
}

export default function TwoFactor() {
  const { user, setUser } = useAuth();
  const [step, setStep] = useState('idle');
  const [setup, setSetup] = useState(null);
  const [qr, setQr] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (setup) QRCode.toDataURL(setup.otpauthUrl, { margin: 1, width: 200 }).then(setQr);
  }, [setup]);

  const reset = () => { setStep('idle'); setPassword(''); setCode(''); setError(''); setSetup(null); setQr(''); };
  const run = (fn) => async (e) => {
    e.preventDefault();
    setError('');
    try { await fn(); } catch (err) { setError(err.message); }
  };

  const start = run(async () => {
    setSetup(await api('/me/two-factor/setup', { method: 'POST', body: { password } }));
    setStep('scan');
  });
  const enable = run(async () => {
    const res = await api('/me/two-factor/enable', { method: 'POST', body: { code } });
    setCodes(res.recoveryCodes);
    setUser({ ...user, twoFactorEnabled: true });
    reset();
  });
  const disable = run(async () => {
    await api('/me/two-factor/disable', { method: 'POST', body: { password, code } });
    setUser({ ...user, twoFactorEnabled: false });
    reset();
  });
  const newCodes = run(async () => {
    const res = await api('/me/two-factor/recovery-codes', { method: 'POST', body: { password, code } });
    setCodes(res.recoveryCodes);
    reset();
  });

  const passwordField = (
    <Field label="Your password" id="tfpw">
      <input id="tfpw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
    </Field>
  );
  const codeField = (
    <Field label="Code from your authenticator app (or a recovery code)" id="tfcode">
      <input id="tfcode" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" required />
    </Field>
  );

  return (
    <section className="card">
      <h2>Two-step sign-in {user.twoFactorEnabled && <span className="badge">On</span>}</h2>
      <p className="muted">
        Anyone who signs in to your account can schedule your messages. With two-step sign-in, they also need a code
        from an authenticator app on your phone (such as Google Authenticator, Microsoft Authenticator or 1Password).
      </p>
      <Alert>{error}</Alert>
      {codes && <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />}

      {!codes && !user.twoFactorEnabled && step === 'idle' && (
        <button type="button" className="btn" onClick={() => setStep('password')}>Turn on two-step sign-in</button>
      )}
      {step === 'password' && (
        <form onSubmit={start}>
          {passwordField}
          <div className="actions">
            <button type="button" className="btn" onClick={reset}>Cancel</button>
            <button className="btn btn-primary">Continue</button>
          </div>
        </form>
      )}
      {step === 'scan' && setup && (
        <form onSubmit={enable}>
          <p>Scan this with your authenticator app, then enter the 6-digit code it shows.</p>
          {qr && <img className="qr" src={qr} alt="QR code for your authenticator app" width={200} height={200} />}
          <p className="hint">Can't scan? Enter this key in the app: <code>{setup.secret.match(/.{1,4}/g).join(' ')}</code></p>
          <Field label="6-digit code" id="tfnew">
            <input id="tfnew" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required />
          </Field>
          <div className="actions">
            <button type="button" className="btn" onClick={reset}>Cancel</button>
            <button className="btn btn-primary">Turn on</button>
          </div>
        </form>
      )}

      {!codes && user.twoFactorEnabled && step === 'idle' && (
        <div className="actions">
          <button type="button" className="btn" onClick={() => setStep('codes')}>Make new recovery codes</button>
          <button type="button" className="btn btn-danger" onClick={() => setStep('disable')}>Turn off</button>
        </div>
      )}
      {(step === 'disable' || step === 'codes') && (
        <form onSubmit={step === 'disable' ? disable : newCodes}>
          {passwordField}
          {codeField}
          <div className="actions">
            <button type="button" className="btn" onClick={reset}>Cancel</button>
            <button className={`btn ${step === 'disable' ? 'btn-danger' : 'btn-primary'}`}>
              {step === 'disable' ? 'Turn off two-step sign-in' : 'Replace my recovery codes'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
