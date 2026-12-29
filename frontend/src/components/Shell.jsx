import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { APP, sectionAt, sectionsFor } from '../structure.js';
import { t } from '../words.jsx';
import { Icon } from './icons.jsx';
import { Mark } from './Mark.jsx';
import { Button } from './ui.jsx';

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

// The frame around every screen. Wide: a sidebar listing every screen by
// section. Narrow, and in the iOS app: a tab bar of sections, with the screens
// of the current section as tabs above the content.
export default function Shell({ children }) {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const online = useOnline();
  const sections = sectionsFor(user);
  const current = sectionAt(sections, pathname);

  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    const screen = current?.screens.find((s) => s.path === pathname);
    document.title = screen ? `${t(`screens.${screen.id}`)} · ${APP.name}` : APP.name;
  }, [pathname, current]);

  return (
    <div className="shell">
      <a className="skip" href="#main">{t('common.skip')}</a>
      <nav className="nav" aria-label={t('common.mainNav')}>
        <p className="brand"><Mark />{APP.name}</p>
        <ul>
          {sections.map((section) => (
            <li key={section.id}>
              <NavLink to={section.path} end className={section === current ? 'here' : ''} aria-current={section === current ? 'true' : undefined}>
                <Icon name={section.icon} /><span>{t(`sections.${section.id}`)}</span>
              </NavLink>
              {section.screens.length > 1 && (
                <ul>
                  {section.screens.map((s) => <li key={s.id}><NavLink to={s.path} end>{t(`screens.${s.id}`)}</NavLink></li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <Button look="plain" onClick={logout}>{t('common.signOut')}</Button>
      </nav>
      <div className="stage">
        {!online && <div className="offline" role="status">{t('common.offline')}</div>}
        {current?.screens.length > 1 && (
          <nav className="tabs" aria-label={t('common.sectionNav')}>
            {current.screens.map((s) => <NavLink key={s.id} to={s.path} end>{t(`screens.${s.id}`)}</NavLink>)}
          </nav>
        )}
        <main id="main" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}
