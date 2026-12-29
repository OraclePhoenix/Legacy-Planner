import structure from '../design/structure.json';

export const APP = structure.app;

const allowed = (screen, user) => !screen.role || screen.role === user?.role;

export function screensFor(user) {
  return Object.entries(structure.screens).filter(([, s]) => allowed(s, user)).map(([id, s]) => ({ id, ...s }));
}

export function sectionsFor(user) {
  const screens = Object.fromEntries(screensFor(user).map((s) => [s.id, s]));
  return structure.sections.map((section) => {
    const own = section.screens.map((id) => screens[id]).filter(Boolean);
    return { ...section, screens: own, path: own[0].path };
  });
}

export const pathOf = (id) => structure.screens[id].path;
export const sectionAt = (sections, pathname) => sections.find((s) => s.screens.some((x) => x.path === pathname));
