import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import structure from './design/structure.json' with { type: 'json' };
import theme from './design/theme.json' with { type: 'json' };

// Fills the %NAME% placeholders in index.html from the design files.
const page = {
  APP_NAME: structure.app.name,
  APP_DESCRIPTION: structure.app.description,
  BG_LIGHT: theme.color.bg.light,
  BG_DARK: theme.color.bg.dark,
};
const designInHtml = {
  name: 'design-in-html',
  transformIndexHtml: (html) => html.replace(/%([A-Z_]+)%/g, (whole, key) => page[key] ?? whole),
};

// The iOS app isn't served next to its API, so its build has to say where the API is.
function checkApiAddress(mode) {
  const url = loadEnv(mode, process.cwd()).VITE_API_URL || '';
  if (!/^(https:\/\/|http:\/\/localhost(:|\/|$))/.test(url)) {
    throw new Error('Set VITE_API_URL to the address of your Legacy Planner server for the iOS build, such as https://planner.example.com');
  }
}

export default defineConfig(({ mode }) => {
  if (mode === 'ios') checkApiAddress(mode);
  return {
    plugins: [react(), designInHtml],
    css: { transformer: 'lightningcss', lightningcss: { drafts: { customMedia: true } } },
    server: {
      port: 3000,
      proxy: { '/api': process.env.VITE_API_PROXY || 'http://localhost:4000' },
    },
  };
});
