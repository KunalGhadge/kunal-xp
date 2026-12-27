// GitHub: opens Kunal Ghadge's GitHub profile inside a Kunal Explorer window on the desktop.
// Uses the GitHub REST API for live profile/repo data with a verified fallback, plus a direct "Open on GitHub" button
// (because github.com blocks raw iframe embedding via X-Frame-Options).
import { h, setupRoot, menubar, toolbar, statusbar, addressbar, msgbox, iconSVG } from './projects.kit.js';

const DEFAULT_GH = 'https://github.com/KunalGhadge';

const STYLE = `
.gh-wrap { flex:1 1 auto; min-height:0; overflow:auto; background:#f6f8fa; color:#1f2328; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Tahoma,sans-serif; padding:18px 20px 24px; }
.gh-head { display:flex; gap:16px; align-items:center; background:#fff; border:1px solid #d0d7de; border-radius:6px; padding:16px; flex-wrap:wrap; }
.gh-av { width:72px; height:72px; border-radius:50%; border:1px solid #d0d7de; background:#0d1117; object-fit:cover; flex:none; }
.gh-id { flex:1 1 220px; min-width:0; }
.gh-name { margin:0; font-size:20px; font-weight:700; color:#1f2328; }
.gh-login { margin:2px 0 6px; font-size:13px; color:#656d76; }
.gh-bio { margin:0; font-size:13px; line-height:1.45; color:#1f2328; }
.gh-stats { display:flex; gap:14px; margin-top:8px; font-size:12px; color:#656d76; flex-wrap:wrap; }
.gh-stats b { color:#1f2328; }
.gh-open { flex:none; padding:7px 14px; font-size:12px; font-weight:600; cursor:pointer; }
.gh-sec { margin:18px 0 10px; font-size:13px; font-weight:700; color:#1f2328; text-transform:uppercase; letter-spacing:.03em; }
.gh-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:10px; }
.gh-card { background:#fff; border:1px solid #d0d7de; border-radius:6px; padding:12px; display:flex; flex-direction:column; gap:6px; transition:border-color .15s; }
.gh-card:hover { border-color:#0969da; }
.gh-card-top { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; }
.gh-repo { font-size:13px; font-weight:600; color:#0969da; text-decoration:none; word-break:break-word; }
.gh-repo:hover { text-decoration:underline; }
.gh-badge { font-size:10px; padding:1px 6px; border:1px solid #d0d7de; border-radius:10px; color:#656d76; flex:none; }
.gh-desc { margin:0; font-size:12px; line-height:1.4; color:#656d76; flex:1; }
.gh-meta { display:flex; gap:10px; align-items:center; font-size:11px; color:#656d76; flex-wrap:wrap; }
.gh-demo { margin-left:auto; color:#0969da; background:none; border:none; padding:0; font:inherit; font-weight:600; cursor:pointer; text-decoration:underline; }
`;

function ensureCss() {
  if (document.getElementById('gh-app-css')) return;
  const s = document.createElement('style');
  s.id = 'gh-app-css';
  s.textContent = STYLE;
  document.head.appendChild(s);
}

const FALLBACK_REPOS = [
  { name: 'Zentri-Ai-Product-Manager', description: 'AI product manager helping founders decide what to build next using product data.', html_url: 'https://github.com/KunalGhadge/Zentri-Ai-Product-Manager', homepage: 'https://zentriai.vercel.app', language: 'TypeScript', stargazers_count: 2 },
  { name: 'arduinox', description: 'Open-source terminal AI coding agent optimized for Arduino and hardware development.', html_url: 'https://github.com/KunalGhadge/arduinox', language: 'TypeScript', stargazers_count: 0 },
  { name: 'SagarDrishti-AI', description: 'Team WE# (SIH 2026): Autonomous multi-agent marine intelligence platform.', html_url: 'https://github.com/KunalGhadge/SagarDrishti-AI', homepage: 'https://sagardrishtiai.vercel.app', language: 'TypeScript', stargazers_count: 1 },
  { name: 'velxioAI', description: 'AI-Native Embedded Hardware Studio & Emulator (extended from open-source) across 19 boards.', html_url: 'https://github.com/KunalGhadge/velxioAI', homepage: 'https://velxio.dev', language: 'TypeScript', fork: true, stargazers_count: 0 },
  { name: 'agentmail', description: 'Sovereign identity & asynchronous messaging protocol for AI agents via MCP.', html_url: 'https://github.com/KunalGhadge/agentmail', language: 'JavaScript', stargazers_count: 0 },
  { name: 'SnapMeet', description: 'Real-time WebRTC video conferencing with Snap Camera Kit AR lenses.', html_url: 'https://github.com/KunalGhadge/SnapMeet', homepage: 'https://snapmeet-pi.vercel.app', language: 'TypeScript', stargazers_count: 0 },
  { name: 'SmartCampus', description: 'Campus marketplace and community web app with real-time Socket.IO chat.', html_url: 'https://github.com/KunalGhadge/SmartCampus', homepage: 'https://smart-campus-pearl.vercel.app', language: 'TypeScript', stargazers_count: 0 },
  { name: 'streetscout', description: 'Dark-mode anime streetwear storefront and admin panel.', html_url: 'https://github.com/KunalGhadge/streetscout', homepage: 'https://streetscout-tau.vercel.app', language: 'TypeScript', stargazers_count: 0 },
  { name: 'crockicks', description: 'Interactive 3D footwear configurator with WebGL model-viewer.', html_url: 'https://github.com/KunalGhadge/crockicks', homepage: 'https://crockicks.vercel.app', language: 'HTML', stargazers_count: 0 },
  { name: 'PhonkCTRL-Studio', description: 'Neo-brutalist landing page for an underground music label.', html_url: 'https://github.com/KunalGhadge/PhonkCTRL-Studio', homepage: 'https://phonk-ctrl-studio.vercel.app', language: 'TypeScript', stargazers_count: 0 },
  { name: 'PropertyLink', description: 'White-label, mobile-first real estate platform with WhatsApp deep links.', html_url: 'https://github.com/KunalGhadge/PropertyLink', homepage: 'https://property-link-ten.vercel.app', language: 'TypeScript', stargazers_count: 0 },
  { name: 'DOT-Studio-AI', description: 'AI-powered coding platform integrating generative AI models.', html_url: 'https://github.com/KunalGhadge/DOT-Studio-AI', homepage: 'https://dot-studio-ai.vercel.app', language: 'TypeScript', stargazers_count: 0 },
];

export default {
  id: 'github',
  title: 'GitHub - Kunal Explorer',
  icon: 'github',
  size: [860, 580],
  minSize: [400, 300],
  single: true,
  resizable: true,
  mount(root, ctx) {
    ensureCss();
    const bag = setupRoot(root);
    let ghUrl = DEFAULT_GH;
    let siteProjects = [];
    let alive = true;

    const menus = menubar([
      { label: '&File', items: [
        { label: '&Open on GitHub.com', action: () => window.open(ghUrl, '_blank', 'noopener,noreferrer') },
        { sep: true },
        { label: '&Close', action: () => ctx.close() },
      ] },
      { label: '&View', items: [
        { label: '&Refresh', shortcut: 'F5', action: () => load() },
        { sep: true },
        { label: 'Status &Bar', checked: () => !status.hidden, action: () => { status.hidden = !status.hidden; } },
      ] },
      { label: '&Help', items: [
        { label: '&About GitHub', action: () => msgbox(root, { title: 'About GitHub', icon: 'info32', text: `Kunal Ghadge's GitHub profile (${ghUrl}) inside Kunal Explorer.` }) },
      ] },
    ], { logo: false });

    const tools = toolbar([
      { id: 'refresh', icon: 'refresh', label: 'Refresh', action: () => load() },
      { id: 'projects', icon: 'folder', label: 'My Projects', action: () => ctx.openApp('projects') },
      '|',
      { id: 'open', icon: 'web', label: 'Open github.com', action: () => window.open(ghUrl, '_blank', 'noopener,noreferrer') },
    ]);

    const addr = addressbar({ icon: 'web', value: DEFAULT_GH, editable: false });
    const wrap = h('div', { class: 'gh-wrap xp-scroll' });
    const zone = h('span', { class: 'br-zone', html: `${iconSVG('globe', 16)}<span>GitHub</span>` });
    const status = statusbar([{ text: 'Loading GitHub profile...', flex: true }, { node: zone, width: 130 }]);
    root.append(menus, tools, addr, wrap, status);

    function usernameFrom(url) {
      const m = String(url || '').match(/github\.com\/([A-Za-z0-9-]+)/i);
      return (m && m[1]) || 'KunalGhadge';
    }

    function render(user, repos) {
      if (!alive) return;
      wrap.textContent = '';
      const login = (user && user.login) || usernameFrom(ghUrl);
      const name = (user && user.name) || 'Kunal Ghadge';
      const bio = (user && user.bio) || 'BE Computer Engineering (AI & ML) · Exploring AI/ML, software development, and building AI-powered products.';

      const head = h('header', { class: 'gh-head' },
        user && user.avatar_url ? h('img', { class: 'gh-av', src: user.avatar_url, alt: name }) : null,
        h('div', { class: 'gh-id' },
          h('h1', { class: 'gh-name', text: name }),
          h('div', { class: 'gh-login', text: `@${login}` }),
          h('p', { class: 'gh-bio', text: bio }),
          h('div', { class: 'gh-stats' },
            user && user.public_repos != null ? h('span', {}, h('b', { text: String(user.public_repos) }), ' repositories') : null,
            user && user.followers != null ? h('span', {}, h('b', { text: String(user.followers) }), ' followers') : null,
            user && user.following != null ? h('span', {}, h('b', { text: String(user.following) }), ' following') : null,
          )
        ),
        h('button', {
          class: 'xp-btn default gh-open',
          type: 'button',
          text: 'Open on GitHub ↗',
          onClick: () => window.open(ghUrl, '_blank', 'noopener,noreferrer'),
        })
      );

      const grid = h('div', { class: 'gh-grid' });
      for (const r of repos) {
        const card = h('article', { class: 'gh-card' },
          h('div', { class: 'gh-card-top' },
            h('a', { class: 'gh-repo', href: r.html_url, target: '_blank', rel: 'noopener noreferrer', text: r.name }),
            r.fork ? h('span', { class: 'gh-badge', text: 'Fork' }) : null
          ),
          h('p', { class: 'gh-desc', text: r.description || 'Repository on GitHub.' }),
          h('div', { class: 'gh-meta' },
            r.language ? h('span', { text: r.language }) : null,
            r.stargazers_count ? h('span', { text: `★ ${r.stargazers_count}` }) : null,
            r.homepage && /^https?:\/\//i.test(r.homepage)
              ? h('button', {
                class: 'gh-demo',
                type: 'button',
                text: 'Open live demo',
                onClick: () => {
                  const match = siteProjects.find((p) => p.url === r.homepage);
                  if (match) ctx.openApp('browser', { projectId: match.id });
                  else window.open(r.homepage, '_blank', 'noopener,noreferrer');
                },
              })
              : h('a', {
                class: 'gh-demo',
                href: r.html_url,
                target: '_blank',
                rel: 'noopener noreferrer',
                text: 'Open repo ↗',
              })
          )
        );
        grid.append(card);
      }

      wrap.append(head, h('h2', { class: 'gh-sec', text: 'Repositories' }), grid);
      status.set(0, 'Done');
    }

    async function load() {
      status.set(0, 'Connecting to GitHub...');
      const userHandle = usernameFrom(ghUrl);
      try {
        const [uRes, rRes] = await Promise.all([
          fetch(`https://api.github.com/users/${encodeURIComponent(userHandle)}`),
          fetch(`https://api.github.com/users/${encodeURIComponent(userHandle)}/repos?sort=updated&per_page=40`),
        ]);
        const user = uRes.ok ? await uRes.json() : null;
        const repos = rRes.ok ? await rRes.json() : null;
        if (Array.isArray(repos) && repos.length) {
          render(user, repos.filter((r) => r && r.name !== userHandle).slice(0, 24));
          return;
        }
      } catch (_) { /* fallback below */ }
      render({ login: userHandle, name: 'Kunal Ghadge' }, FALLBACK_REPOS);
      status.set(0, 'Done (offline snapshot)');
    }

    ctx.site.then((site) => {
      if (!alive) return;
      siteProjects = (site && site.projects) || [];
      const g = site && site.settings && site.settings.github;
      if (g) {
        ghUrl = g;
        addr.set(g);
      }
      load();
    }).catch(() => load());

    return {
      unmount() { alive = false; bag.dispose(); },
      onFocus() {},
    };
  },
};
