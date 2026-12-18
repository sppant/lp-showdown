/// <reference types="vitest" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// VITE_BASE_PATH: "/" for a custom domain or user site, "/<repo>/" for a project site.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  let base = env.VITE_BASE_PATH || '/';
  if (!base.startsWith('/')) base = '/' + base;
  if (!base.endsWith('/')) base += '/';

  // Order matters: specific aliases must come before the catch-all '@'.
  const alias: { find: string | RegExp; replacement: string }[] = [];
  // `npm run dev:fixtures` swaps the data layer for in-memory fixtures so the UI can be
  // developed without a Supabase project. Never used by `npm run build`.
  if (mode === 'fixtures') {
    alias.push({ find: /^@\/lib\/api$/, replacement: path.resolve(__dirname, 'src/dev/fixtureApi.ts') });
    alias.push({ find: /^@\/lib\/auth$/, replacement: path.resolve(__dirname, 'src/dev/fixtureAuth.tsx') });
  }
  alias.push({ find: /^@\//, replacement: path.resolve(__dirname, 'src') + '/' });

  return {
    base,
    plugins: [react()],
    resolve: { alias },
    server: { fs: { allow: ['.'] } },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
      include: ['tests/**/*.test.{ts,tsx}'],
      testTimeout: 60000,
      hookTimeout: 120000,
    },
  };
});
