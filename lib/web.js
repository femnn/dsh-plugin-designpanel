// Companion plugin: serves the design panel's JSON API — plus a
// standalone panel page — on the dsh WebServer:
//
//   GET  /plugins/designpanel            the panel page (single-file HTML)
//   GET  /plugins/designpanel/api/state  the full current project + overview
//   GET  /plugins/designpanel/api/export the current project JSON (backup)
//   POST /plugins/designpanel/api/import replace the project with the
//                                        posted project JSON; structural
//                                        errors -> 400 with a precise
//                                        message, dangling links -> the
//                                        import still succeeds and the
//                                        dropped links come back as
//                                        `warnings`
//
// The primary UI is the client half (lib/client.js): a sidebar panel
// (sidebar.panellist id 'designpanel') opening the panel as a full page
// in the keyed `main` slot, fed by the /api routes above. The HTML page
// on this route remains as a direct/fallback page for opening the panel
// outside the Web UI shell. These routes are plain HTTP on the same
// origin as the Web UI — they inherit whatever network exposure the
// host's webServer bind has (loopback by default).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'designpanel-web';
export const inject = ['webServer', 'designpanel'];

export const PAGE_PATH = '/plugins/designpanel';

const here = path.dirname(fileURLToPath(import.meta.url));
let pageHtml = null;

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createHandler(store) {
  return async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const rest = url.pathname.slice(PAGE_PATH.length) || '/';
      if (req.method === 'GET' && (rest === '/' || rest === '')) {
        pageHtml ??= await fs.readFile(path.join(here, 'panel.html'), 'utf8');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(pageHtml);
        return;
      }
      if (req.method === 'GET' && rest === '/api/state') {
        sendJson(res, 200, { project: store.exportProject(), overview: store.overview() });
        return;
      }
      if (req.method === 'GET' && rest === '/api/export') {
        sendJson(res, 200, store.exportProject());
        return;
      }
      if (req.method === 'POST' && rest === '/api/import') {
        let payload;
        try {
          payload = JSON.parse((await readBody(req)) || '');
        } catch {
          sendJson(res, 400, { ok: false, error: '请求体不是合法 JSON，请检查文件内容' });
          return;
        }
        try {
          const result = await store.importProject(payload);
          sendJson(res, 200, { ok: true, frames: result.frames, warnings: result.warnings });
        } catch (err) {
          sendJson(res, 400, { ok: false, error: String(err?.message ?? err) });
        }
        return;
      }
      sendJson(res, 404, { error: 'not found', path: url.pathname });
    } catch (err) {
      sendJson(res, 400, { error: String(err?.message ?? err) });
    }
  };
}

export function apply(ctx) {
  const handler = createHandler(ctx.designpanel);
  ctx.effect(
    () => ctx.webServer.register({ kind: 'prefix', path: PAGE_PATH, handler }),
    'designpanel: panel routes',
  );
  console.log(`[designpanel] panel page at ${PAGE_PATH}`);
}
