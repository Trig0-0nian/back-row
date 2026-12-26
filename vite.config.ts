import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Lists every built file for the service worker, so the app opens offline. */
function offline(): Plugin {
  let out = 'dist';
  return {
    name: 'offline-list',
    apply: 'build',
    configResolved(c) {
      out = c.build.outDir;
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string): void => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f);
          if (statSync(p).isDirectory()) walk(p);
          else if (!/sw\.js$|og\.png$|\.map$/.test(f)) files.push(p);
        }
      };
      walk(out);
      const tag = createHash('sha256');
      for (const f of files.sort()) tag.update(readFileSync(f));
      const list = files.map((f) => `./${relative(out, f).split('\\').join('/')}`);
      const sw = readFileSync('src/worker/sw.template.txt', 'utf8')
        .replace('__VERSION__', tag.digest('hex').slice(0, 12))
        .replace("['__FILES__']", JSON.stringify(['./', ...list]));
      writeFileSync(join(out, 'sw.js'), sw);
    },
  };
}

/** Link previews need a full address, so use the site's own when it is known. */
function preview(site: string): Plugin {
  return {
    name: 'preview-image',
    transformIndexHtml: (html) => (site ? html.replace('content="./og.png"', `content="${site.replace(/\/$/, '')}/og.png"`) : html),
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), offline(), preview(loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL ?? '')],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
}));
