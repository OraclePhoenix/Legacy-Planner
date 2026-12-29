import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { Mark } from '../components/Mark.jsx';
import { Alert, Button, Card } from '../components/ui.jsx';
import { t } from '../words.jsx';

// Opened from the link in a check-in text. Needs a tap, so a phone's link
// preview can't check someone in on their behalf.
export default function CheckIn() {
  const token = window.location.hash.slice(1);
  const [state, setState] = useState({});
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    try {
      const done = await api('/auth/check-in', { method: 'POST', body: { token } });
      setState({ done });
      window.history.replaceState(null, '', window.location.pathname);
    } catch (err) {
      setState({ error: err.message });
    } finally {
      setBusy(false);
    }
  };

  const { done, error } = state;
  return (
    <main className="door">
      <Card>
        <Mark />
        <h1>{t('checkIn.title')}</h1>
        <Alert>{error}</Alert>
        {done ? (
          <Alert kind="info">
            {done.name ? t('checkIn.done', { name: done.name }) : t('checkIn.doneNoName')} {done.cancelledRuns ? t('checkIn.stopped') : ''}
          </Alert>
        ) : (
          <>
            <p>{t('checkIn.intro')}</p>
            <Button look="primary" onClick={confirm} disabled={busy || !token}>{t('checkIn.submit')}</Button>
            {!token && <p className="hint">{t('checkIn.incomplete')}</p>}
          </>
        )}
        <Link to="/">{t('checkIn.toApp')}</Link>
      </Card>
    </main>
  );
}
