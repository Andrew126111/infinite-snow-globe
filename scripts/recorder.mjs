/**
 * Lets record.html save what you read into src/story/recordings. Only in the dev server on your own
 * computer: the built site contains neither this nor the page.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NAME = /^[a-z]{3,10}-\d{1,2}$/;
const TYPES = { 'audio/mp4': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg' };
const LIMIT = 20e6;

export function recorder() {
  let folder = '';
  const files = () => {
    mkdirSync(folder, { recursive: true });
    return readdirSync(folder).filter((f) => /\.(mp3|m4a|ogg|webm|wav)$/.test(f));
  };
  return {
    name: 'story-recorder',
    apply: 'serve',
    configResolved(c) {
      folder = join(c.root, 'src/story/recordings');
    },
    configureServer(server) {
      server.middlewares.use('/__takes', (req, res) => {
        const answer = (code, body) => {
          res.writeHead(code, { 'content-type': 'application/json' });
          res.end(JSON.stringify(body));
        };
        if (req.method === 'GET') return answer(200, files());
        const id = req.url.slice(1), type = TYPES[(req.headers['content-type'] ?? '').split(';')[0]];
        // other websites cannot send this header, so they cannot write here
        if (req.method !== 'POST' || req.headers['x-story'] !== 'take' || !NAME.test(id) || !type) return answer(400, 'no');
        const parts = [];
        let size = 0;
        req.on('data', (d) => {
          size += d.length;
          if (size <= LIMIT) parts.push(d);
        });
        req.on('end', () => {
          if (!size || size > LIMIT) return answer(400, 'empty or too long');
          for (const f of files()) if (f.replace(/\.\w+$/, '') === id) rmSync(join(folder, f)); // the new take replaces the old one
          writeFileSync(join(folder, `${id}.${type}`), Buffer.concat(parts));
          answer(200, files());
        });
      });
    },
    // a new recording must not reload the page you are recording on; the site finds it at its next visit
    hotUpdate: {
      order: 'post',
      handler({ file, modules }) {
        if (!file.startsWith(folder)) return;
        for (const m of modules) this.environment.moduleGraph.invalidateModule(m);
        return [];
      },
    },
  };
}
