// GET /api/github-frame[?repo=owner/name] -> renders a public GitHub profile or repository page inside Kunal Explorer's same-origin iframe.
import { methodNotAllowed, fetchT, readCapped } from './_lib/http.js';
import { getSite } from './_lib/store.js';

const CACHE_MS = 10 * 60_000;
const cache = new Map();
const REPO_RE = /^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/;

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  let handle = 'KunalGhadge';
  try {
    const gh = (await getSite()).settings?.github || '';
    const m = gh.match(/github\.com\/([A-Za-z0-9-]{1,39})/i);
    if (m) handle = m[1];
  } catch { /* use default */ }

  let repoParam = '';
  try {
    const u = new URL(req.url || '/', 'http://localhost');
    const raw = (u.searchParams.get('repo') || '').trim().replace(/^\/+|\/+$/g, '');
    if (raw && REPO_RE.test(raw)) repoParam = raw;
  } catch { /* ignore */ }

  const ghPath = repoParam || handle;
  const ghHref = `https://github.com/${ghPath}`;
  const hit = cache.get(ghPath);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.end(hit.html);
  }

  try {
    const r = await fetchT(ghHref, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    }, 8000);
    if (!r.ok) throw new Error(`github ${r.status}`);
    let html = await readCapped(r, 4 * 1024 * 1024);
    // Inject <base> so all GitHub stylesheets, assets, and links resolve to github.com and open links cleanly
    html = html.replace(/<head([^>]*)>/i, '<head$1><base href="https://github.com/" target="_blank">');
    cache.set(ghPath, { at: Date.now(), html });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.end(html);
  } catch (e) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(`<!doctype html><html><body style="font-family:Tahoma,sans-serif;padding:24px;background:#0d1117;color:#e6edf3;">
      <h2>GitHub · ${ghPath}</h2>
      <p>Could not load live GitHub preview right now.</p>
      <p><a href="${ghHref}" target="_blank" rel="noopener noreferrer" style="color:#58a6ff;">Open ${ghHref} ↗</a></p>
    </body></html>`);
  }
}
