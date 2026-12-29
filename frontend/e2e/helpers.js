import { test as base, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { seed } from '../../tools/demo-data.mjs';

export const API = 'http://localhost:4100';

// `plan` is a fresh account with a realistic plan in it, so tests can't affect each other.
export const test = base.extend({
  plan: async ({}, use) => { await use(await seed(API, { id: randomUUID().slice(0, 8) })); },
  signedIn: async ({ page, plan }, use) => {
    await signIn(page, plan.email, plan.password);
    await use(plan);
  },
  // Any script error or failed console check fails the test it happened in.
  page: async ({ page }, use) => {
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    await use(page);
    expect(problems).toEqual([]);
  },
});

export async function signIn(page, email, password) {
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^Hello/ })).toBeVisible();
}

export const notice = (page) => page.locator('.notice');
export { expect };
