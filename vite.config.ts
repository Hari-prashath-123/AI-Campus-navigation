import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

let localToken = process.env.WAYFINDER_ADMIN_TOKEN || '';
try { localToken ||= parseEnv(readFileSync('.env.local', 'utf8')).WAYFINDER_ADMIN_TOKEN || ''; } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), { name: 'local-editor-origin', configureServer(server) { server.middlewares.use('/api', (req, res, next) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method || '') && req.headers.origin) { try { if (new URL(req.headers.origin).host !== req.headers.host) { res.statusCode = 403; res.end('Cross-origin write blocked'); return; } } catch { res.statusCode = 403; res.end('Invalid origin'); return; } } next(); }); } }],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    // Do not silently fall through to the API port if another dev server is running.
    strictPort: true,
    open: false,
    proxy: { '/api': { target: `http://127.0.0.1:${process.env.WAYFINDER_API_PORT || '3001'}`, configure(proxy) { proxy.on('proxyReq', request => { if (localToken) request.setHeader('X-Admin-Token', localToken); }); } } },
  },
});
