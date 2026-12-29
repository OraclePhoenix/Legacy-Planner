import AxeBuilder from '@axe-core/playwright';
import structure from '../design/structure.json' with { type: 'json' };
import words from '../design/words.json' with { type: 'json' };
import { expect, test } from './helpers.js';

const screens = Object.entries(structure.screens).filter(([, s]) => !s.role);

const problems = async (page) => (await new AxeBuilder({ page }).analyze()).violations
  .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);

test('the same sections lead to every screen', async ({ page, signedIn, isMobile }) => {
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const section of structure.sections) {
    const open = section.screens.filter((id) => !structure.screens[id].role);
    for (const id of open) {
      const name = words.screens[id];
      if (isMobile || open.length === 1) await nav.getByRole('link', { name: words.sections[section.id], exact: true }).first().click();
      if (open.length > 1) {
        const list = isMobile ? page.getByRole('navigation', { name: 'In this section' }) : nav;
        await list.getByRole('link', { name, exact: true }).click();
      }
      await expect(page).toHaveURL(new RegExp(`${structure.screens[id].path}$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(id === 'home' ? /^Hello/ : name);
    }
  }
});

for (const colorScheme of ['light', 'dark']) {
  test(`every screen fits and is accessible in ${colorScheme}`, async ({ page, signedIn }) => {
    test.slow();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const [id, { path }] of screens) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      const spill = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(spill, `${id} scrolls sideways`).toBe(0);
      expect(await problems(page), id).toEqual([]);
    }
  });
}

test('sheets and sign-in are accessible and fit a small phone with large text', async ({ page, signedIn }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '24px'; }));
  for (const [path, button] of [['/checklist', 'Add task'], ['/contacts', 'Add contact'], ['/messages', 'Write a message'], ['/vault', 'Add a note']]) {
    await page.goto(path);
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await problems(page), path).toEqual([]);
    expect(await page.evaluate(() => {
      const d = document.querySelector('dialog[open]');
      return Math.max(d.scrollWidth - d.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    }), `${path} scrolls sideways`).toBe(0);
  }
});

test('buttons and fields are big enough to tap', async ({ page, signedIn }) => {
  for (const [id, { path }] of screens) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const small = await page.evaluate(() => [...document.querySelectorAll('main button, main input:not([type=checkbox]):not([type=file]), main select')]
      .filter((el) => el.offsetParent && el.getBoundingClientRect().height < 43.5).map((el) => el.outerHTML.slice(0, 80)));
    expect(small, id).toEqual([]);
  }
});
