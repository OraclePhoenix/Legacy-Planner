import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Shell from './components/Shell.jsx';
import { Button } from './components/ui.jsx';
import { screensFor } from './structure.js';
import { t } from './words.jsx';
import Activity from './pages/Activity.jsx';
import Admin from './pages/Admin.jsx';
import CheckIn from './pages/CheckIn.jsx';
import Checklist from './pages/Checklist.jsx';
import Contacts from './pages/Contacts.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Messages from './pages/Messages.jsx';
import Security from './pages/Security.jsx';
import Send from './pages/Send.jsx';
import Settings from './pages/Settings.jsx';
import Trusted from './pages/Trusted.jsx';
import Vault from './pages/Vault.jsx';

// One page per screen in design/structure.json, by id.
const PAGES = {
  home: Home, checklist: Checklist, contacts: Contacts, trusted: Trusted, messages: Messages, vault: Vault,
  send: Send, settings: Settings, security: Security, activity: Activity, admin: Admin,
};

export default function App() {
  const { user, status, retry } = useAuth();
  const { pathname } = useLocation();
  if (pathname === '/check-in') return <CheckIn />;
  if (status === 'loading') return <p className="center">{t('common.loading')}</p>;
  if (status === 'failed' && !user) {
    return (
      <main className="center">
        <p>{t('common.noConnection')}</p>
        <Button onClick={retry}>{t('common.tryAgain')}</Button>
      </main>
    );
  }
  if (!user) return <Login />;

  return (
    <Shell>
      <Routes>
        {screensFor(user).map(({ id, path }) => {
          const Page = PAGES[id];
          return <Route key={id} path={path} element={<Page />} />;
        })}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}
