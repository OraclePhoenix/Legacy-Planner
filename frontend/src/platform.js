// The only file that knows whether this is the website or the iOS app.
// Screens call these functions and never check the platform themselves.
import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const isNative = Capacitor.isNativePlatform();

// The website is served next to its API. The iOS app is told where it is when it's built.
export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

const TOKEN_KEY = 'lp_token';
const Keychain = registerPlugin('Keychain');

export const secureStore = isNative
  ? {
    get: async () => (await Keychain.get({ key: TOKEN_KEY })).value,
    set: (token) => (token ? Keychain.set({ key: TOKEN_KEY, value: token }) : Keychain.remove({ key: TOKEN_KEY })),
  }
  : {
    get: async () => localStorage.getItem(TOKEN_KEY),
    set: async (token) => (token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY)),
  };

// Website: a download. iOS: the share sheet, from a temporary copy that is
// deleted afterwards because it holds people's details in plain text.
export async function saveTextFile(name, text, type) {
  if (!isNative) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }
  const file = { path: name, directory: Directory.Cache };
  const { uri } = await Filesystem.writeFile({ ...file, data: text, encoding: Encoding.UTF8 });
  try {
    await Share.share({ files: [uri] });
    return true;
  } catch (err) {
    if (/cancel/i.test(err.message)) return false;
    throw err;
  } finally {
    await Filesystem.deleteFile(file);
  }
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // iOS app pages don't get the clipboard API, but copying a selection works.
    const area = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
    (document.querySelector('dialog[open]') || document.body).append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

// Runs when the person comes back to the app after using something else.
export function onReturn(fn) {
  if (isNative) {
    const listener = App.addListener('resume', fn);
    return () => { listener.then((l) => l.remove()); };
  }
  const visible = () => { if (document.visibilityState === 'visible') fn(); };
  document.addEventListener('visibilitychange', visible);
  return () => document.removeEventListener('visibilitychange', visible);
}

export function startPlatform() {
  document.documentElement.classList.toggle('ios-app', isNative);
  // Lets the website open without a signal. The iOS app already carries its files,
  // and development skips it so stale files never get in the way.
  if (!isNative && import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}
