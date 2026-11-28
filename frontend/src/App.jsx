import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Checklist from './pages/Checklist.jsx';
import Contacts from './pages/Contacts.jsx';
import Messages from './pages/Messages.jsx';
import SendPage from './pages/Send.jsx';
import Activity from './pages/Activity.jsx';
import Trusted from './pages/Trusted.jsx';
import Settings from './pages/Settings.jsx';
import Admin from './pages/Admin.jsx';
import CheckIn from './pages/CheckIn.jsx';
import Vault from './pages/Vault.jsx';

const NAV = [
  ['/', 'Dashboard'],
  ['/checklist', 'Checklist'],
  ['/contacts', 'Contacts'],
  ['/messages', 'Messages'],
  ['/vault', 'For my people'],
  ['/send', 'Send'],
  ['/trusted', 'Emergency contacts'],
  ['/activity', 'Activity'],
  ['/settings', 'Settings'],
];

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  return online;
}

export default function App() {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  const online = useOnline();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [location.pathname]);
  if (location.pathname === '/check-in') {
    return <Routes><Route path="*" element={<CheckIn />} /></Routes>;
  }
  if (loading) return <p className="center">Loading…</p>;
  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  return (
    <div className="layout">
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <span className="brand">Legacy Planner</span>
        <button className="btn menu-toggle" aria-expanded={menuOpen} aria-controls="main-nav" onClick={() => setMenuOpen(!menuOpen)}>
          Menu
        </button>
        <nav id="main-nav" aria-label="Main" className={menuOpen ? 'open' : ''}>
          {NAV.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}
          {user.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <button className="btn-link" onClick={logout}>Sign out</button>
      </header>
      {!online && <div className="offline" role="status">You're offline. Changes can't be saved until you're connected again.</div>}
      <main id="main" className="content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/checklist" element={<Checklist />} />
          <Route path="/contacts" element={<Contacts />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/vault" element={<Vault />} />
          <Route path="/send" element={<SendPage />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="/trusted" element={<Trusted />} />
          <Route path="/settings" element={<Settings />} />
          {user.role === 'admin' && <Route path="/admin" element={<Admin />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
