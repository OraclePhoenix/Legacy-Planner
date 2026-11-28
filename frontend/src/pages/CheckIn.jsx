import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { Alert } from '../components/ui.jsx';

// Opened from the link in a check-in text. Needs a tap, so a phone's link
// preview can't check someone in on their behalf.
export default function CheckIn() {
  const token = window.location.hash.slice(1);
  const [state, setState] = useState({});
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    try {
      const res = await api('/auth/check-in', { method: 'POST', body: { token } });
      setState({ done: res });
      window.history.replaceState(null, '', window.location.pathname);
    } catch (err) {
      setState({ error: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="card auth-card">
        <h1>Check in</h1>
        <Alert>{state.error}</Alert>
        {state.done ? (
          <Alert kind="info">
            Thanks{state.done.name ? `, ${state.done.name}` : ''}. You are checked in
            {state.done.cancelledRuns ? ' and your messages will not be sent.' : '.'}
          </Alert>
        ) : (
          <>
            <p>Tap the button to let Legacy Planner know you are fine. This stops any messages that were about to be sent because you had been away.</p>
            <button className="btn btn-primary" onClick={confirm} disabled={busy || !token}>I'm fine, check me in</button>
            {!token && <p className="hint">This link is incomplete. Open it again from the text, or sign in.</p>}
          </>
        )}
        <Link className="btn-link" to="/">Go to Legacy Planner</Link>
      </section>
    </main>
  );
}
