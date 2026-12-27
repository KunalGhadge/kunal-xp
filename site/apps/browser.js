// Kunal Explorer: a period web browser that shows project pages in an iframe behind a fake address.
// The real embed URL is never shown in the UI: the address bar and status bar only ever show kunal.xp URLs.
import {
  h, setupRoot, menubar, toolbar, statusbar, addressbar, msgbox, popupMenu, iconSVG,
  embedSrc, fakeUrl, visibleProjects, detectType, openProject, thumbEl, repoUrlOf, githubSlug, liveUrlOf,
} from './projects.kit.js';
import resume from '../lib/resume-data.js';

const HOME_URL = 'http://www.kunal.xp/';
const DEFAULT_GH_URL = 'https://github.com/KunalGhadge';
const DEFAULT_LI_URL = 'https://www.linkedin.com/in/kunal-ghadge-11a6b6366/';
const LOAD_TIMEOUT = 15000;
const FRAME_BLOCKED_HOST = /(^|\.)(velxio\.dev|github\.com|linkedin\.com)$/i;
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

function parseAddress(raw, projects) {
  const trimmed = String(raw || '').trim();
  const s = trimmed.toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (s === 'kunal.xp' || s === 'kunal.xp/projects' || s === 'kunal.xp/index.html' || s === 'home' || s === 'about:home') return { kind: 'home' };
  if (s === 'github' || s === 'github.com/kunalghadge' || s === 'kunal.xp/github') return { kind: 'github' };
  const gr = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100})\/?$/i);
  if (gr) return { kind: 'repo', repo: { slug: gr[1], name: gr[1].split('/')[1], html_url: `https://github.com/${gr[1]}` } };
  if (s === 'linkedin' || s.startsWith('linkedin.com/in/kunal-ghadge') || s === 'kunal.xp/linkedin') return { kind: 'linkedin' };
  const m = s.match(/^kunal\.xp\/projects\/([a-z0-9._-]+)$/);
  if (m && projects.some((p) => p.id === m[1])) return { kind: 'project', id: m[1] };
  return { kind: 'error', address: trimmed };
}

export default {
  id: 'browser',
  title: 'Kunal Explorer',
  icon: 'browser',
  size: [880, 600],
  minSize: [420, 300],
  single: false,
  resizable: true,
  mount(root, ctx) {
    const bag = setupRoot(root);
    let projects = [];
    let ghUrl = DEFAULT_GH_URL;
    let liUrl = DEFAULT_LI_URL;
    let loaded = false;
    const hist = []; let hi = -1;   // history entries + index
    let loading = false; let loadTimer = 0;
    let frame = null;

    // ---------------------------------------------------------------- chrome
    const menus = menubar([
      { label: '&File', items: [
        { label: '&New Window', shortcut: 'Ctrl+N', action: () => ctx.openApp('browser', {}) },
        { sep: true },
        { label: '&Close', action: () => ctx.close() },
      ] },
      { label: '&Edit', items: [
        { label: '&Copy Address', action: () => copyAddress() },
        { label: '&Find on This Page...', disabled: true },
      ] },
      { label: '&View', items: [
        { label: '&Stop', shortcut: 'Esc', disabled: () => !loading, action: () => stop() },
        { label: '&Refresh', shortcut: 'F5', action: () => refresh() },
        { sep: true },
        { label: 'Status &Bar', checked: () => !status.hidden, action: () => { status.hidden = !status.hidden; } },
      ] },
      { label: 'F&avorites', items: [
        { label: 'Projects home', action: () => nav({ kind: 'home' }) },
        { label: 'GitHub (@KunalGhadge)', action: () => nav({ kind: 'github' }) },
        { label: 'LinkedIn (Kunal Ghadge)', action: () => nav({ kind: 'linkedin' }) },
        { sep: true },
        ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => ({
          get label() { return projects[i] ? projects[i].title : ''; },
          hidden: () => !projects[i],
          action: () => projects[i] && openFromHere(projects[i]),
        })),
      ] },
      { label: '&Tools', items: [
        { label: 'Internet &Options...', action: () => msgbox(root, { title: 'Internet Options', icon: 'info32', text: 'Your connection to kunal.xp is excellent.\nNo settings needed.' }) },
      ] },
      { label: '&Help', items: [
        { label: '&About Kunal Explorer', action: () => msgbox(root, { title: 'About Kunal Explorer', icon: 'info32', text: 'Kunal Explorer, version 1.0\n\nBrowses the projects on www.kunal.xp.\nThe rest of the internet is out of office today.' }) },
      ] },
    ], { logo: false });
    const throbber = h('span', { class: 'br-throbber', 'aria-hidden': 'true', html: throbberSVG() });
    menus.append(throbber);

    const tools = toolbar([
      { id: 'back', icon: 'back', label: 'Back', title: 'Back', action: () => go(-1) },
      { id: 'backList', cls: 'br-drop', title: 'Recent pages', arrow: true, action: () => histMenu(-1) },
      { id: 'fwd', icon: 'forward', title: 'Forward', action: () => go(1) },
      { id: 'fwdList', cls: 'br-drop', title: 'Next pages', arrow: true, action: () => histMenu(1) },
      { id: 'stop', icon: 'stop', title: 'Stop', action: () => stop() },
      { id: 'refresh', icon: 'refresh', title: 'Refresh', action: () => refresh() },
      { id: 'home', icon: 'home', title: 'Home', action: () => nav({ kind: 'home' }) },
      '|',
      { id: 'projects', icon: 'folder', label: 'My Projects', action: () => ctx.openApp('projects') },
    ]);
    const addr = addressbar({ icon: 'web', value: HOME_URL, editable: true, onGo: (v) => goAddress(v) });
    const view = h('div', { class: 'br-view' });
    const zone = h('span', { class: 'br-zone' });
    const prog = h('span', { class: 'br-prog', hidden: true }, h('span'));
    const status = statusbar([{ text: 'Done', flex: true }, { node: prog, width: 116 }, { node: zone, width: 150 }]);
    root.append(menus, tools, addr, view, status);

    // ---------------------------------------------------------------- history
    const cur = () => hist[hi] || null;
    const projectOf = (e) => (e && e.kind === 'project' ? projects.find((p) => p.id === e.id) : null);
    function urlOf(e) {
      if (!e) return HOME_URL;
      if (e.kind === 'project') return fakeUrl(e.id);
      if (e.kind === 'repo') return e.repo?.html_url || `https://github.com/${e.repo?.slug || ''}`;
      if (e.kind === 'github') return ghUrl;
      if (e.kind === 'linkedin') return liUrl;
      if (e.kind === 'error') return e.address;
      return HOME_URL;
    }
    function titleOf(e) {
      if (!e) return 'Projects home';
      if (e.kind === 'project') return projectOf(e)?.title || 'Project';
      if (e.kind === 'repo') return `${e.repo?.name || e.repo?.slug || 'Repository'} - GitHub`;
      if (e.kind === 'github') return 'GitHub · KunalGhadge';
      if (e.kind === 'linkedin') return 'LinkedIn · Kunal Ghadge';
      if (e.kind === 'error') return 'Cannot find server';
      return 'Projects home';
    }
    function nav(e, push = true) {
      if (push) { hist.splice(hi + 1); hist.push(e); hi = hist.length - 1; }
      show(e);
    }
    function go(d) { const n = hi + d; if (n < 0 || n >= hist.length) return; hi = n; show(hist[hi]); }
    function histMenu(dir) {
      const items = [];
      if (dir < 0) for (let i = hi - 1; i >= 0 && items.length < 9; i--) items.push({ i });
      else for (let i = hi + 1; i < hist.length && items.length < 9; i++) items.push({ i });
      if (!items.length) return;
      popupMenu(root, dir < 0 ? tools.btns.backList : tools.btns.fwdList, items.map(({ i }) => ({ label: titleOf(hist[i]), action: () => { hi = i; show(hist[i]); } })));
    }
    function goAddress(v) {
      if (!v) return;
      const e = parseAddress(v, projects);
      if (e.kind === 'project') {
        const p = projectOf(e);
        if (p && detectType(p) !== 'page') { openProject(ctx, p); addr.set(urlOf(cur())); return; }
      }
      nav(e);
    }
    function openFromHere(p) {
      if (detectType(p) !== 'page') { openProject(ctx, p); return; }
      nav({ kind: 'project', id: p.id });
    }
    function refresh() { const e = cur(); if (e) show(e); }
    function stop() {
      if (!loading) return;
      finishLoading(true);
      if (frame && !frame._loaded) { // nothing arrived yet: show the stopped page
        frame.remove(); frame = null;
        view.append(stoppedPage());
      }
    }
    function copyAddress() {
      const u = urlOf(cur());
      if (navigator.clipboard) navigator.clipboard.writeText(u).then(() => setStatus('Address copied')).catch(() => {});
    }

    // ---------------------------------------------------------------- loading state
    function setStatus(t) { status.set(0, t); }
    function startLoading(u) {
      loading = true;
      root.classList.add('br-loading');
      prog.hidden = false;
      setStatus(`Opening page ${u}...`);
      clearTimeout(loadTimer);
      loadTimer = setTimeout(() => finishLoading(), LOAD_TIMEOUT);
      updateButtons();
    }
    function finishLoading(stopped = false) {
      loading = false;
      clearTimeout(loadTimer);
      root.classList.remove('br-loading');
      prog.hidden = true;
      view.querySelector('.br-loader')?.remove();
      setStatus(stopped ? 'Stopped' : 'Done');
      updateButtons();
    }
    function updateButtons() {
      const canB = hi > 0, canF = hi < hist.length - 1;
      tools.btns.back.disabled = !canB; tools.btns.backList.disabled = !canB;
      tools.btns.fwd.disabled = !canF; tools.btns.fwdList.disabled = !canF;
      tools.btns.back.setIcon(canB ? 'back' : 'backOff');
      tools.btns.fwd.setIcon(canF ? 'forward' : 'forwardOff');
      tools.btns.stop.disabled = !loading;
    }
    function setZone(internet) {
      zone.innerHTML = internet ? `${iconSVG('globe', 16)}<span>Internet</span>` : `${iconSVG('computer', 16)}<span>Kunal XP</span>`;
    }

    function buildProjBar(p, infoText) {
      const live = liveUrlOf(p), repo = repoUrlOf(p);
      return h('div', { class: 'br-projbar' },
        h('span', { class: 'br-projbar-msg', text: infoText }),
        h('div', { class: 'br-projbar-acts' },
          live ? h('a', { class: 'br-projbar-btn pri', href: live, target: '_blank', rel: 'noopener noreferrer', text: 'Open Live Site ↗' }) : null,
          repo ? h('a', { class: live ? 'br-projbar-btn' : 'br-projbar-btn pri', href: repo, target: '_blank', rel: 'noopener noreferrer', text: 'GitHub Repo ↗' }) : null));
    }

    function repoPage(p, slug, infoText) {
      const repoUrl = repoUrlOf(p) || `https://github.com/${slug}`;
      const wrap = h('div', { class: 'ghr-wrap' });
      const head = h('div', { class: 'ghr-head' },
        h('div', { style: 'flex:1;min-width:220px' },
          h('h1', { class: 'ghr-title' },
            h('a', { href: repoUrl, target: '_blank', rel: 'noopener noreferrer', style: 'color:inherit;text-decoration:none', text: slug })),
          h('p', { class: 'ghr-sub', text: String(p.description || '').replace(/\n?GitHub:\s*https?:\/\/\S+/gi, '').trim() || 'Repository on GitHub.' }),
          h('div', { class: 'ghr-badges' },
            p.category ? h('span', { class: 'ghr-badge', text: p.category }) : null,
            p.year ? h('span', { class: 'ghr-badge', text: p.year }) : null)),
        h('div', { class: 'br-projbar-acts' },
          liveUrlOf(p) ? h('a', { class: 'br-projbar-btn', href: liveUrlOf(p), target: '_blank', rel: 'noopener noreferrer', text: 'Open Live Site ↗' }) : null,
          h('a', { class: 'br-projbar-btn pri', href: repoUrl, target: '_blank', rel: 'noopener noreferrer', text: 'Open on GitHub ↗' })));
      const filesBox = h('div', { class: 'ghr-files' },
        h('div', { class: 'ghr-fhead' }, h('span', { text: 'Repository files' }), h('span', { style: 'font-weight:400;color:#57606a', text: 'Fetching from GitHub...' })));
      const rmBody = h('div', { class: 'ghr-rmbody' }, h('p', { text: 'Loading README.md...' }));
      const rmBox = h('section', { class: 'ghr-readme' }, h('h2', { class: 'ghr-rmh', text: 'README.md' }), rmBody);
      wrap.append(head, filesBox, rmBox);

      const container = h('div', { style: 'display:flex;flex-direction:column;flex:1;min-height:0' }, buildProjBar(p, infoText), wrap);

      if (slug) {
        const entry = cur();
        const apiBase = `https://api.github.com/repos/${slug}`;
        Promise.all([
          fetch(apiBase).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch(`${apiBase}/contents`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch(`${apiBase}/readme`, { headers: { Accept: 'application/vnd.github.raw+json' } }).then((r) => (r.ok ? r.text() : null)).catch(() => null),
        ]).then(([meta, contents, readmeMd]) => {
          if (!alive || cur() !== entry) return;
          if (meta) {
            const sub = head.querySelector('.ghr-sub');
            if (meta.description && sub) sub.textContent = meta.description;
            const bWrap = head.querySelector('.ghr-badges');
            bWrap.textContent = '';
            [meta.language, meta.stargazers_count ? `★ ${meta.stargazers_count} stars` : null, meta.forks_count ? `${meta.forks_count} forks` : null, meta.fork ? 'Fork' : null, meta.default_branch ? `branch: ${meta.default_branch}` : null]
              .filter(Boolean).forEach((lbl) => bWrap.append(h('span', { class: 'ghr-badge', text: lbl })));
          }
          if (Array.isArray(contents) && contents.length) {
            const sorted = [...contents].sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
            filesBox.querySelector('.ghr-fhead span:last-child').textContent = `${sorted.length} items`;
            for (const item of sorted.slice(0, 20)) {
              filesBox.append(h('div', { class: 'ghr-frow' },
                h('span', { text: item.type === 'dir' ? '📁' : '📄' }),
                h('a', { href: item.html_url || `${repoUrl}/blob/main/${item.path}`, target: '_blank', rel: 'noopener noreferrer', text: item.name })));
            }
          } else {
            filesBox.remove();
          }
          rmBody.textContent = '';
          if (readmeMd) {
            renderSimpleMd(rmBody, readmeMd);
          } else {
            rmBody.append(h('p', { text: String(p.description || 'Open this repository on GitHub to view source code and documentation.').replace(/\n?GitHub:\s*https?:\/\/\S+/gi, '').trim() }));
          }
          finishLoading();
        }).catch(() => { if (alive && cur() === entry) finishLoading(); });
      }
      return container;
    }

    function renderSimpleMd(host, md) {
      const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
      let inCode = false, codeBuf = [];
      for (const raw of lines.slice(0, 260)) {
        if (/^```/.test(raw.trim())) {
          if (inCode) { host.append(h('pre', {}, h('code', { text: codeBuf.join('\n') }))); codeBuf = []; inCode = false; }
          else inCode = true;
          continue;
        }
        if (inCode) { codeBuf.push(raw); continue; }
        const line = raw.trim();
        if (!line) continue;
        if (/^###\s+/.test(line)) host.append(h('h3', { text: line.replace(/^###\s+/, '') }));
        else if (/^##\s+/.test(line)) host.append(h('h2', { text: line.replace(/^##\s+/, '') }));
        else if (/^#\s+/.test(line)) host.append(h('h1', { text: line.replace(/^#\s+/, '') }));
        else if (!/^<|^\s*!\[/.test(line)) {
          const clean = line.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)').replace(/[*_`]/g, '');
          host.append(h('p', { style: 'margin:0 0 8px', text: clean }));
        }
      }
      if (inCode && codeBuf.length) host.append(h('pre', {}, h('code', { text: codeBuf.join('\n') })));
    }

    // ---------------------------------------------------------------- pages
    function show(e) {
      finishLoading();
      if (frame) { frame.remove(); frame = null; }
      view.textContent = '';
      addr.set(urlOf(e), e.kind === 'project' || e.kind === 'repo' || e.kind === 'github' || e.kind === 'linkedin' ? 'web' : 'computer');
      ctx.setTitle(`${titleOf(e)} - Kunal Explorer`);
      if (e.kind === 'project') {
        const p = projectOf(e);
        if (!p) { view.append(errorPage(urlOf(e))); setZone(false); setStatus('Done'); updateButtons(); return; }
        setZone(true);
        const live = liveUrlOf(p), repo = repoUrlOf(p), raw = embedSrc(p.url);
        const slug = githubSlug(repo || raw);
        const blocked = !live || FRAME_BLOCKED_HOST.test(hostOf(raw));
        if (blocked && slug) {
          const info = live ? `${hostOf(live)} blocks embedded frames — showing GitHub repository` : 'No Vercel deployment — showing GitHub repository';
          startLoading(repo || p.url);
          view.append(repoPage(p, slug, info));
          updateButtons();
          return;
        }
        const src = raw;
        const info = repo ? `${p.title} · Live preview (${hostOf(live)})` : `${p.title} (${hostOf(live)})`;
        frame = h('iframe', {
          class: 'xp-iframe br-frame', title: p.title, src,
          allow: 'fullscreen; autoplay; encrypted-media; picture-in-picture; clipboard-write',
          allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', loading: 'eager',
        });
        frame._loaded = false;
        frame.addEventListener('load', () => { if (frame) frame._loaded = true; finishLoading(); });
        view.append(buildProjBar(p, info), h('div', { class: 'br-frame-wrap' }, frame, loaderEl(p)));
        startLoading(urlOf(e));
      } else if (e.kind === 'repo') {
        const r = e.repo || {};
        const slug = r.slug || githubSlug(r.html_url);
        const repoHref = r.html_url || `https://github.com/${slug}`;
        const pObj = { title: r.name || slug, description: r.description || '', url: r.homepage || '', repo: repoHref };
        setZone(true);
        startLoading(repoHref);
        view.append(repoPage(pObj, slug, `GitHub repository · ${slug}`));
      } else if (e.kind === 'github') {
        setZone(true);
        frame = h('iframe', {
          class: 'xp-iframe br-frame', title: titleOf(e), src: '/api/github-frame',
          allow: 'fullscreen; clipboard-write',
          allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', loading: 'eager',
        });
        frame._loaded = false;
        frame.addEventListener('load', () => { if (frame) frame._loaded = true; finishLoading(); });
        view.append(h('div', { class: 'br-frame-wrap' }, frame, loaderEl({ title: 'GitHub · KunalGhadge', url: ghUrl })));
        startLoading(ghUrl);
      } else if (e.kind === 'linkedin') {
        setZone(true);
        flashLoad(() => view.append(linkedinPage()));
      } else if (e.kind === 'error') {
        setZone(false);
        flashLoad(() => view.append(errorPage(e.address)));
      } else {
        setZone(false);
        flashLoad(() => view.append(homePage()));
      }
      updateButtons();
    }
    // in-app pages "load" for a beat so the throbber feels alive
    function flashLoad(render) {
      startLoading(urlOf(cur()));
      render();
      loadTimer = setTimeout(() => finishLoading(), 280);
    }
    function loaderEl(p) {
      return h('div', { class: 'br-loader' },
        h('div', { class: 'br-loader-card' },
          h('span', { class: 'br-loader-globe', html: throbberSVG() }),
          h('div', {}, h('b', { text: `Opening ${p.title}` }), h('span', { text: p.url || fakeUrl(p.id) }))));
    }
    function link(text, onClick, statusText) {
      const a = h('a', { href: '#', class: 'br-link', text });
      a.addEventListener('click', (ev) => { ev.preventDefault(); onClick(); });
      a.addEventListener('mouseenter', () => setStatus(statusText));
      a.addEventListener('mouseleave', () => setStatus(loading ? status.parts[0].textContent : 'Done'));
      a.addEventListener('focus', () => setStatus(statusText));
      return a;
    }
    function homePage() {
      const list = projects;
      const page = h('div', { class: 'br-page br-home' });
      page.append(
        h('header', { class: 'br-home-head' },
          h('div', { class: 'br-home-mark', html: throbberSVG() }),
          h('div', {}, h('h1', { text: 'Projects home' }), h('p', { text: 'AI/ML, hardware tooling and software projects by Kunal Ghadge. Pick a project to open it here.' }))));
      const grid = h('div', { class: 'br-cards' });
      if (!loaded) grid.append(h('p', { class: 'br-muted', text: 'Loading projects...' }));
      else if (!list.length) grid.append(h('p', { class: 'br-muted', text: 'No projects are published yet. Check back soon.' }));
      for (const p of list) {
        const t = detectType(p);
        const live = liveUrlOf(p), repo = repoUrlOf(p);
        const cleanDesc = String(p.description || '').replace(/\n?GitHub:\s*https?:\/\/\S+/gi, '').trim();
        const card = h('article', { class: 'br-card' });
        const open = () => openFromHere(p);
        const th = h('button', { class: 'br-card-thumb', type: 'button', 'aria-label': `Open ${p.title}` }, thumbEl(p, 132, 99));
        th.addEventListener('click', open);
        th.addEventListener('mouseenter', () => setStatus(fakeUrl(p.id)));
        th.addEventListener('mouseleave', () => setStatus('Done'));
        card.append(th, h('div', { class: 'br-card-body' },
          h('h2', {}, link(p.title, open, fakeUrl(p.id))),
          h('p', { class: 'br-card-meta', text: [p.category, p.year, live ? hostOf(live) : 'GitHub Repo', t === 'page' ? null : (t === 'video' ? 'Video' : 'Picture')].filter(Boolean).join(' · ') }),
          cleanDesc ? h('p', { class: 'br-card-desc', text: cleanDesc }) : null,
          h('p', { class: 'br-card-links' },
            link(live ? 'Preview ›' : 'Open Repo ›', open, fakeUrl(p.id)),
            live ? h('a', { class: 'br-link', href: live, target: '_blank', rel: 'noopener noreferrer', text: 'Live Site ↗' }) : null,
            repo ? h('a', { class: 'br-link', href: repo, target: '_blank', rel: 'noopener noreferrer', text: 'GitHub Repo ↗' }) : null)));
        grid.append(card);
      }
      page.append(h('h2', { class: 'br-sec', text: 'Featured projects' }), grid,
        h('h2', { class: 'br-sec', text: 'Elsewhere on this desktop' }),
        h('p', { class: 'br-quick' },
          link('GitHub (@KunalGhadge)', () => nav({ kind: 'github' }), ghUrl), ' · ',
          link('My Resume', () => ctx.openApp('resume'), 'Open My Resume'), ' · ',
          link('About Me', () => ctx.openApp('about'), 'Open About Me'), ' · ',
          link('Contact Me', () => ctx.openApp('contact'), 'Open Mail')),
        h('footer', { class: 'br-foot', text: 'www.kunal.xp · Best viewed with Kunal Explorer at any resolution' }));
      return page;
    }
    function linkedinPage() {
      if (!document.getElementById('li-preview-css')) {
        const st = document.createElement('style');
        st.id = 'li-preview-css';
        st.textContent = `
.li-root{background:#f4f2ee;color:rgba(0,0,0,.9);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;padding:0;min-height:100%}
.li-nav{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid rgba(0,0,0,.08);padding:6px 16px}
.li-nav-in{max-width:940px;margin:0 auto;display:flex;align-items:center;gap:12px;justify-content:space-between}
.li-nav-l{display:flex;align-items:center;gap:8px;flex:1;min-width:0}
.li-logo{width:30px;height:30px;border-radius:4px;background:#0a66c2;color:#fff;font-weight:800;font-size:17px;display:grid;place-items:center;flex:none;letter-spacing:-.5px}
.li-search{background:#edf3f8;border-radius:4px;padding:6px 12px;font-size:12px;color:rgba(0,0,0,.62);max-width:240px;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.li-nav-links{display:flex;gap:14px;align-items:center}
.li-nav-btn{background:none;border:none;padding:4px 6px;font:11px/1.2 inherit;color:rgba(0,0,0,.66);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px}
.li-nav-btn:hover,.li-nav-btn.on{color:#000;font-weight:600}
.li-grid{max-width:940px;margin:16px auto 0;padding:0 16px 28px;display:grid;grid-template-columns:minmax(0,1fr) 248px;gap:16px;align-items:start}
@media (max-width:740px){.li-grid{grid-template-columns:1fr}.li-nav-links{gap:8px}}
.li-card{background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:8px;overflow:hidden;margin-bottom:10px}
.li-pad{padding:16px 20px}
.li-cover{height:132px;background:linear-gradient(125deg,#1d3c5e 0%,#2d5c88 45%,#a0b4b7 100%);position:relative}
.li-cover::after{content:"";position:absolute;inset:0;background:radial-gradient(circle at 82% 28%,rgba(255,255,255,.22),transparent 42%),radial-gradient(circle at 18% 80%,rgba(10,102,194,.35),transparent 50%)}
.li-hero-body{padding:0 20px 18px;position:relative}
.li-top-row{display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
.li-av{width:112px;height:112px;border-radius:50%;background:linear-gradient(145deg,#0a66c2,#004182);color:#fff;border:4px solid #fff;margin-top:-58px;display:grid;place-items:center;font-size:34px;font-weight:700;position:relative;z-index:2;box-shadow:0 2px 8px rgba(0,0,0,.12);flex:none}
.li-affil{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:rgba(0,0,0,.85);padding-top:8px;text-align:right}
.li-crest{width:24px;height:24px;border-radius:4px;background:#edf3f8;color:#0a66c2;display:grid;place-items:center;font-weight:800;font-size:10px;flex:none;border:1px solid rgba(10,102,194,.18)}
.li-name{margin:10px 0 3px;font-size:21px;font-weight:700;color:rgba(0,0,0,.92);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.li-badge-pill{font-size:11px;font-weight:600;color:#0a66c2;background:#edf3f8;border:1px solid rgba(10,102,194,.22);border-radius:999px;padding:2px 9px}
.li-hl{margin:0 0 6px;font-size:14px;line-height:1.4;color:rgba(0,0,0,.88)}
.li-loc{margin:0 0 12px;font-size:12px;color:rgba(0,0,0,.6)}
.li-loc a{color:#0a66c2;font-weight:600;text-decoration:none}
.li-loc a:hover{text-decoration:underline}
.li-btns{display:flex;gap:8px;flex-wrap:wrap}
.li-pill{border-radius:999px;padding:7px 16px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid transparent;line-height:1.2}
.li-pill.pri{background:#0a66c2;color:#fff}.li-pill.pri:hover{background:#004182}
.li-pill.sec{background:#fff;color:#0a66c2;border-color:#0a66c2}.li-pill.sec:hover{background:#edf3f8}
.li-pill.mut{background:#fff;color:rgba(0,0,0,.72);border-color:rgba(0,0,0,.4)}.li-pill.mut:hover{background:#f3f2ef}
.li-note{margin:12px 0 0;padding:8px 11px;border-radius:6px;background:#f8fafc;border:1px solid #e2e8f0;font-size:11px;color:#475569;line-height:1.4}
.li-h2{margin:0 0 10px;font-size:17px;font-weight:700;color:rgba(0,0,0,.9)}
.li-p{margin:0;font-size:13px;line-height:1.52;color:rgba(0,0,0,.84)}
.li-feat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.li-feat{border:1px solid rgba(0,0,0,.12);border-radius:8px;padding:12px;background:#fff;display:flex;flex-direction:column;gap:5px}
.li-feat:hover{border-color:#0a66c2;box-shadow:0 2px 8px rgba(0,0,0,.06)}
.li-feat-k{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#0a66c2}
.li-feat-t{font-size:13px;font-weight:700;color:rgba(0,0,0,.9);text-decoration:none;cursor:pointer;background:none;border:none;padding:0;text-align:left}
.li-feat-t:hover{color:#0a66c2;text-decoration:underline}
.li-feat-d{font-size:12px;line-height:1.4;color:rgba(0,0,0,.66);margin:0;flex:1}
.li-edu-row{display:flex;gap:12px;align-items:flex-start}
.li-edu-ico{width:42px;height:42px;border-radius:6px;background:#edf3f8;color:#0a66c2;display:grid;place-items:center;font-weight:800;font-size:13px;flex:none;border:1px solid rgba(10,102,194,.18)}
.li-sk-row{padding:9px 0;border-top:1px solid rgba(0,0,0,.08)}
.li-sk-row:first-of-type{border-top:none;padding-top:2px}
.li-sk-lbl{font-size:13px;font-weight:600;color:rgba(0,0,0,.9);margin-bottom:3px}
.li-sk-items{font-size:12px;color:rgba(0,0,0,.65);line-height:1.45}
.li-side-card{background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:8px;padding:14px 16px;margin-bottom:10px}
.li-side-h{margin:0 0 6px;font-size:14px;font-weight:700;color:rgba(0,0,0,.88)}
.li-side-url{font-size:11px;color:rgba(0,0,0,.6);word-break:break-all;margin:0 0 10px}
.li-side-list{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.li-side-item{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:8px;border-top:1px solid rgba(0,0,0,.08);font-size:12px}
.li-side-item:first-child{border-top:none;padding-top:0}
.li-side-btn{background:none;border:1px solid rgba(0,0,0,.35);border-radius:999px;padding:3px 10px;font-size:11px;font-weight:600;cursor:pointer;color:rgba(0,0,0,.75)}
.li-side-btn:hover{background:#edf3f8;border-color:#0a66c2;color:#0a66c2}
`;
        document.head.appendChild(st);
      }

      const openLi = () => window.open(liUrl, '_blank', 'noopener,noreferrer');
      const page = h('div', { class: 'br-page li-root' });

      const navBar = h('header', { class: 'li-nav' },
        h('div', { class: 'li-nav-in' },
          h('div', { class: 'li-nav-l' },
            h('span', { class: 'li-logo', text: 'in' }),
            h('div', { class: 'li-search', text: 'Kunal Ghadge' })),
          h('nav', { class: 'li-nav-links', 'aria-label': 'Profile shortcuts' },
            h('button', { class: 'li-nav-btn on', type: 'button', text: 'Profile', onClick: () => page.scrollTo({ top: 0, behavior: 'smooth' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Projects', onClick: () => nav({ kind: 'home' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'GitHub', onClick: () => nav({ kind: 'github' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Resume', onClick: () => ctx.openApp('resume') }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Contact', onClick: () => ctx.openApp('contact') }))));

      const eduOrg = resume.education[0]?.org || 'MGM College of Engineering & Technology';
      const hero = h('section', { class: 'li-card' },
        h('div', { class: 'li-cover' }),
        h('div', { class: 'li-hero-body' },
          h('div', { class: 'li-top-row' },
            h('div', { class: 'li-av', text: 'KG' }),
            h('div', { class: 'li-affil' },
              h('span', { class: 'li-crest', text: 'BE' }),
              h('span', { text: eduOrg }))),
          h('h1', { class: 'li-name' },
            h('span', { text: resume.name }),
            h('span', { class: 'li-badge-pill', text: 'Profile Preview' })),
          h('p', { class: 'li-hl', text: 'BE Computer Engineering – Artificial Intelligence and Machine Learning | Exploring AI/ML, Software Development & AI-Powered Products' }),
          h('p', { class: 'li-loc' },
            `${resume.location} · `,
            link('Contact info', () => ctx.openApp('contact'), 'Open Contact Me')),
          h('div', { class: 'li-btns' },
            h('button', { class: 'li-pill pri', type: 'button', text: 'View Full LinkedIn Profile ↗', onClick: openLi }),
            h('button', { class: 'li-pill sec', type: 'button', text: 'GitHub (@KunalGhadge)', onClick: () => nav({ kind: 'github' }) }),
            h('button', { class: 'li-pill mut', type: 'button', text: 'My Resume', onClick: () => ctx.openApp('resume') })),
          h('p', {
            class: 'li-note',
            text: 'Note: LinkedIn blocks embedded iframes, so this is a native profile preview built from verified portfolio data — not the live LinkedIn website.',
          })));

      const aboutSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'About' }),
        h('p', { class: 'li-p', text: resume.summary }));

      const selList = (projects.length ? projects : []).slice(0, 4);
      const featSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Featured Projects' }),
        selList.length
          ? h('div', { class: 'li-feat-grid' }, selList.map((p) => h('article', { class: 'li-feat' },
            h('span', { class: 'li-feat-k', text: [p.category, p.year].filter(Boolean).join(' · ') }),
            h('button', { class: 'li-feat-t', type: 'button', text: p.title, onClick: () => openFromHere(p) }),
            h('p', { class: 'li-feat-d', text: (p.description || '').split('\n')[0] }),
            link('Open in Kunal Explorer ›', () => openFromHere(p), fakeUrl(p.id)))))
          : h('p', { class: 'li-p', text: 'Open My Projects or GitHub to browse repositories.' }));

      const eduSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Education' }),
        resume.education.map((ed) => h('div', { class: 'li-edu-row' },
          h('div', { class: 'li-edu-ico', text: 'MGM' }),
          h('div', {},
            h('div', { style: 'font-size:14px;font-weight:700;color:rgba(0,0,0,.9)', text: ed.org }),
            h('div', { style: 'font-size:13px;color:rgba(0,0,0,.85)', text: ed.title }),
            h('div', { style: 'font-size:12px;color:rgba(0,0,0,.6)', text: [ed.location, ed.dates].filter(Boolean).join(' · ') }),
            ed.note ? h('p', { style: 'margin:4px 0 0;font-size:12px;color:rgba(0,0,0,.72)', text: ed.note }) : null))));

      const skillsSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Skills' }),
        (resume.skills || []).map((g) => h('div', { class: 'li-sk-row' },
          h('div', { class: 'li-sk-lbl', text: g.label }),
          h('div', { class: 'li-sk-items', text: g.items.join(' · ') }))));

      const mainCol = h('div', {}, hero, aboutSec, featSec, eduSec, skillsSec);

      const sideCol = h('aside', {},
        h('div', { class: 'li-side-card' },
          h('h3', { class: 'li-side-h', text: 'Public profile & URL' }),
          h('p', { class: 'li-side-url', text: liUrl }),
          h('button', { class: 'li-pill pri', type: 'button', style: 'width:100%', text: 'View Full LinkedIn Profile ↗', onClick: openLi })),
        h('div', { class: 'li-side-card' },
          h('h3', { class: 'li-side-h', text: 'More on Kunal XP' }),
          h('div', { class: 'li-side-list' },
            h('div', { class: 'li-side-item' }, h('span', { text: 'GitHub (@KunalGhadge)' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => nav({ kind: 'github' }) })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'My Projects' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('projects') })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'My Resume' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('resume') })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'Contact Me' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('contact') })))));

      page.append(navBar, h('div', { class: 'li-grid' }, mainCol, sideCol));
      return page;
    }
    function githubPage() {
      const page = h('div', { class: 'br-page br-home' });
      const handle = (ghUrl.match(/github\.com\/([A-Za-z0-9-]+)/i) || [])[1] || 'KunalGhadge';
      const head = h('header', { class: 'br-home-head' },
        h('div', { class: 'br-home-mark', html: throbberSVG() }),
        h('div', { style: 'flex:1;min-width:0' },
          h('h1', { text: `Kunal Ghadge (@${handle})` }),
          h('p', { text: 'BE Computer Engineering (AI & ML) · Exploring AI/ML, software development, and building AI-powered products.' })),
        h('button', {
          class: 'xp-btn default',
          type: 'button',
          text: 'Open on GitHub ↗',
          onClick: () => window.open(ghUrl, '_blank', 'noopener,noreferrer'),
        }));
      const grid = h('div', { class: 'br-cards' }, h('p', { class: 'br-muted', text: 'Loading repositories from GitHub...' }));
      page.append(head, h('h2', { class: 'br-sec', text: 'GitHub Repositories' }), grid,
        h('footer', { class: 'br-foot', text: `${ghUrl} · Open any live demo inside Kunal Explorer or view source on GitHub` }));

      const renderRepos = (user, repos) => {
        if (!alive || cur()?.kind !== 'github') return;
        if (user && user.bio) head.querySelector('p').textContent = user.bio;
        grid.textContent = '';
        for (const r of repos) {
          const match = projects.find((p) => p.url && r.homepage && p.url.replace(/\/$/, '') === r.homepage.replace(/\/$/, ''));
          const openDemo = () => (match ? nav({ kind: 'project', id: match.id }) : window.open(r.homepage || r.html_url, '_blank', 'noopener,noreferrer'));
          const slug = `${handle}/${r.name}`;
          const openRepo = () => nav({ kind: 'repo', repo: { slug, name: r.name, html_url: r.html_url, homepage: r.homepage || '' } });
          const card = h('article', { class: 'br-card' });
          card.append(h('div', { class: 'br-card-body' },
            h('h2', {}, link(r.name, openRepo, r.html_url)),
            h('p', { class: 'br-card-meta', text: [r.language, r.fork ? 'Fork' : null, r.stargazers_count ? `★ ${r.stargazers_count}` : null].filter(Boolean).join(' · ') }),
            r.description ? h('p', { class: 'br-card-desc', text: r.description }) : null,
            h('p', { class: 'br-card-links' },
              r.homepage && /^https?:\/\//i.test(r.homepage)
                ? link('Open live demo ›', openDemo, r.homepage)
                : link('Open repo ›', openRepo, r.html_url),
              h('a', { class: 'br-link', href: r.html_url, target: '_blank', rel: 'noopener noreferrer', text: 'GitHub ↗' }))));
          grid.append(card);
        }
        finishLoading();
      };

      startLoading(ghUrl);
      Promise.all([
        fetch(`https://api.github.com/users/${encodeURIComponent(handle)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch(`https://api.github.com/users/${encodeURIComponent(handle)}/repos?sort=updated&per_page=40`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]).then(([user, repos]) => {
        if (Array.isArray(repos) && repos.length) {
          renderRepos(user, repos.filter((r) => r && r.name !== handle).slice(0, 24));
        } else {
          renderRepos(null, projects.map((p) => ({
            name: p.title,
            description: (p.description || '').split('\n')[0],
            html_url: repoUrlOf(p) || ghUrl,
            homepage: liveUrlOf(p),
            language: p.category,
          })));
        }
      });
      return page;
    }
    function linkedinPage() {
      if (!document.getElementById('li-preview-css')) {
        const st = document.createElement('style');
        st.id = 'li-preview-css';
        st.textContent = `
.li-root{background:#f4f2ee;color:rgba(0,0,0,.9);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;padding:0;min-height:100%}
.li-nav{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid rgba(0,0,0,.08);padding:6px 16px}
.li-nav-in{max-width:940px;margin:0 auto;display:flex;align-items:center;gap:12px;justify-content:space-between}
.li-nav-l{display:flex;align-items:center;gap:8px;flex:1;min-width:0}
.li-logo{width:30px;height:30px;border-radius:4px;background:#0a66c2;color:#fff;font-weight:800;font-size:17px;display:grid;place-items:center;flex:none;letter-spacing:-.5px}
.li-search{background:#edf3f8;border-radius:4px;padding:6px 12px;font-size:12px;color:rgba(0,0,0,.62);max-width:240px;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.li-nav-links{display:flex;gap:14px;align-items:center}
.li-nav-btn{background:none;border:none;padding:4px 6px;font:11px/1.2 inherit;color:rgba(0,0,0,.66);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px}
.li-nav-btn:hover,.li-nav-btn.on{color:#000;font-weight:600}
.li-grid{max-width:940px;margin:16px auto 0;padding:0 16px 28px;display:grid;grid-template-columns:minmax(0,1fr) 248px;gap:16px;align-items:start}
@media (max-width:740px){.li-grid{grid-template-columns:1fr}.li-nav-links{gap:8px}}
.li-card{background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:8px;overflow:hidden;margin-bottom:10px}
.li-pad{padding:16px 20px}
.li-cover{height:132px;background:linear-gradient(125deg,#1d3c5e 0%,#2d5c88 45%,#a0b4b7 100%);position:relative}
.li-cover::after{content:"";position:absolute;inset:0;background:radial-gradient(circle at 82% 28%,rgba(255,255,255,.22),transparent 42%),radial-gradient(circle at 18% 80%,rgba(10,102,194,.35),transparent 50%)}
.li-hero-body{padding:0 20px 18px;position:relative}
.li-top-row{display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
.li-av{width:112px;height:112px;border-radius:50%;background:linear-gradient(145deg,#0a66c2,#004182);color:#fff;border:4px solid #fff;margin-top:-58px;display:grid;place-items:center;font-size:34px;font-weight:700;position:relative;z-index:2;box-shadow:0 2px 8px rgba(0,0,0,.12);flex:none}
.li-affil{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:rgba(0,0,0,.85);padding-top:8px;text-align:right}
.li-crest{width:24px;height:24px;border-radius:4px;background:#edf3f8;color:#0a66c2;display:grid;place-items:center;font-weight:800;font-size:10px;flex:none;border:1px solid rgba(10,102,194,.18)}
.li-name{margin:10px 0 3px;font-size:21px;font-weight:700;color:rgba(0,0,0,.92);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.li-badge-pill{font-size:11px;font-weight:600;color:#0a66c2;background:#edf3f8;border:1px solid rgba(10,102,194,.22);border-radius:999px;padding:2px 9px}
.li-hl{margin:0 0 6px;font-size:14px;line-height:1.4;color:rgba(0,0,0,.88)}
.li-loc{margin:0 0 12px;font-size:12px;color:rgba(0,0,0,.6)}
.li-loc a{color:#0a66c2;font-weight:600;text-decoration:none}
.li-loc a:hover{text-decoration:underline}
.li-btns{display:flex;gap:8px;flex-wrap:wrap}
.li-pill{border-radius:999px;padding:7px 16px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid transparent;line-height:1.2}
.li-pill.pri{background:#0a66c2;color:#fff}.li-pill.pri:hover{background:#004182}
.li-pill.sec{background:#fff;color:#0a66c2;border-color:#0a66c2}.li-pill.sec:hover{background:#edf3f8}
.li-pill.mut{background:#fff;color:rgba(0,0,0,.72);border-color:rgba(0,0,0,.4)}.li-pill.mut:hover{background:#f3f2ef}
.li-note{margin:12px 0 0;padding:8px 11px;border-radius:6px;background:#f8fafc;border:1px solid #e2e8f0;font-size:11px;color:#475569;line-height:1.4}
.li-h2{margin:0 0 10px;font-size:17px;font-weight:700;color:rgba(0,0,0,.9)}
.li-p{margin:0;font-size:13px;line-height:1.52;color:rgba(0,0,0,.84)}
.li-feat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.li-feat{border:1px solid rgba(0,0,0,.12);border-radius:8px;padding:12px;background:#fff;display:flex;flex-direction:column;gap:5px}
.li-feat:hover{border-color:#0a66c2;box-shadow:0 2px 8px rgba(0,0,0,.06)}
.li-feat-k{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#0a66c2}
.li-feat-t{font-size:13px;font-weight:700;color:rgba(0,0,0,.9);text-decoration:none;cursor:pointer;background:none;border:none;padding:0;text-align:left}
.li-feat-t:hover{color:#0a66c2;text-decoration:underline}
.li-feat-d{font-size:12px;line-height:1.4;color:rgba(0,0,0,.66);margin:0;flex:1}
.li-edu-row{display:flex;gap:12px;align-items:flex-start}
.li-edu-ico{width:42px;height:42px;border-radius:6px;background:#edf3f8;color:#0a66c2;display:grid;place-items:center;font-weight:800;font-size:13px;flex:none;border:1px solid rgba(10,102,194,.18)}
.li-sk-row{padding:9px 0;border-top:1px solid rgba(0,0,0,.08)}
.li-sk-row:first-of-type{border-top:none;padding-top:2px}
.li-sk-lbl{font-size:13px;font-weight:600;color:rgba(0,0,0,.9);margin-bottom:3px}
.li-sk-items{font-size:12px;color:rgba(0,0,0,.65);line-height:1.45}
.li-side-card{background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:8px;padding:14px 16px;margin-bottom:10px}
.li-side-h{margin:0 0 6px;font-size:14px;font-weight:700;color:rgba(0,0,0,.88)}
.li-side-url{font-size:11px;color:rgba(0,0,0,.6);word-break:break-all;margin:0 0 10px}
.li-side-list{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.li-side-item{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:8px;border-top:1px solid rgba(0,0,0,.08);font-size:12px}
.li-side-item:first-child{border-top:none;padding-top:0}
.li-side-btn{background:none;border:1px solid rgba(0,0,0,.35);border-radius:999px;padding:3px 10px;font-size:11px;font-weight:600;cursor:pointer;color:rgba(0,0,0,.75)}
.li-side-btn:hover{background:#edf3f8;border-color:#0a66c2;color:#0a66c2}
`;
        document.head.appendChild(st);
      }

      const openLi = () => window.open(liUrl, '_blank', 'noopener,noreferrer');
      const page = h('div', { class: 'br-page li-root' });

      const navBar = h('header', { class: 'li-nav' },
        h('div', { class: 'li-nav-in' },
          h('div', { class: 'li-nav-l' },
            h('span', { class: 'li-logo', text: 'in' }),
            h('div', { class: 'li-search', text: 'Kunal Ghadge' })),
          h('nav', { class: 'li-nav-links', 'aria-label': 'Profile shortcuts' },
            h('button', { class: 'li-nav-btn on', type: 'button', text: 'Profile', onClick: () => page.scrollTo({ top: 0, behavior: 'smooth' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Projects', onClick: () => nav({ kind: 'home' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'GitHub', onClick: () => nav({ kind: 'github' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Resume', onClick: () => ctx.openApp('resume') }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Contact', onClick: () => ctx.openApp('contact') }))));

      const eduOrg = resume.education[0]?.org || 'MGM College of Engineering & Technology';
      const hero = h('section', { class: 'li-card' },
        h('div', { class: 'li-cover' }),
        h('div', { class: 'li-hero-body' },
          h('div', { class: 'li-top-row' },
            h('div', { class: 'li-av', text: 'KG' }),
            h('div', { class: 'li-affil' },
              h('span', { class: 'li-crest', text: 'BE' }),
              h('span', { text: eduOrg }))),
          h('h1', { class: 'li-name' },
            h('span', { text: resume.name }),
            h('span', { class: 'li-badge-pill', text: 'Profile Preview' })),
          h('p', { class: 'li-hl', text: 'BE Computer Engineering – Artificial Intelligence and Machine Learning | Exploring AI/ML, Software Development & AI-Powered Products' }),
          h('p', { class: 'li-loc' },
            `${resume.location} · `,
            link('Contact info', () => ctx.openApp('contact'), 'Open Contact Me')),
          h('div', { class: 'li-btns' },
            h('button', { class: 'li-pill pri', type: 'button', text: 'View Full LinkedIn Profile ↗', onClick: openLi }),
            h('button', { class: 'li-pill sec', type: 'button', text: 'GitHub (@KunalGhadge)', onClick: () => nav({ kind: 'github' }) }),
            h('button', { class: 'li-pill mut', type: 'button', text: 'My Resume', onClick: () => ctx.openApp('resume') })),
          h('p', {
            class: 'li-note',
            text: 'Note: LinkedIn blocks embedded iframes, so this is a native profile preview built from verified portfolio data — not the live LinkedIn website.',
          })));

      const aboutSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'About' }),
        h('p', { class: 'li-p', text: resume.summary }));

      const selList = (projects.length ? projects : []).slice(0, 4);
      const featSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Featured Projects' }),
        selList.length
          ? h('div', { class: 'li-feat-grid' }, selList.map((p) => h('article', { class: 'li-feat' },
            h('span', { class: 'li-feat-k', text: [p.category, p.year].filter(Boolean).join(' · ') }),
            h('button', { class: 'li-feat-t', type: 'button', text: p.title, onClick: () => openFromHere(p) }),
            h('p', { class: 'li-feat-d', text: (p.description || '').split('\n')[0] }),
            link('Open in Kunal Explorer ›', () => openFromHere(p), fakeUrl(p.id)))))
          : h('p', { class: 'li-p', text: 'Open My Projects or GitHub to browse repositories.' }));

      const eduSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Education' }),
        resume.education.map((ed) => h('div', { class: 'li-edu-row' },
          h('div', { class: 'li-edu-ico', text: 'MGM' }),
          h('div', {},
            h('div', { style: 'font-size:14px;font-weight:700;color:rgba(0,0,0,.9)', text: ed.org }),
            h('div', { style: 'font-size:13px;color:rgba(0,0,0,.85)', text: ed.title }),
            h('div', { style: 'font-size:12px;color:rgba(0,0,0,.6)', text: [ed.location, ed.dates].filter(Boolean).join(' · ') }),
            ed.note ? h('p', { style: 'margin:4px 0 0;font-size:12px;color:rgba(0,0,0,.72)', text: ed.note }) : null))));

      const skillsSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Skills' }),
        (resume.skills || []).map((g) => h('div', { class: 'li-sk-row' },
          h('div', { class: 'li-sk-lbl', text: g.label }),
          h('div', { class: 'li-sk-items', text: g.items.join(' · ') }))));

      const mainCol = h('div', {}, hero, aboutSec, featSec, eduSec, skillsSec);

      const sideCol = h('aside', {},
        h('div', { class: 'li-side-card' },
          h('h3', { class: 'li-side-h', text: 'Public profile & URL' }),
          h('p', { class: 'li-side-url', text: liUrl }),
          h('button', { class: 'li-pill pri', type: 'button', style: 'width:100%', text: 'View Full LinkedIn Profile ↗', onClick: openLi })),
        h('div', { class: 'li-side-card' },
          h('h3', { class: 'li-side-h', text: 'More on Kunal XP' }),
          h('div', { class: 'li-side-list' },
            h('div', { class: 'li-side-item' }, h('span', { text: 'GitHub (@KunalGhadge)' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => nav({ kind: 'github' }) })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'My Projects' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('projects') })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'My Resume' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('resume') })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'Contact Me' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('contact') })))));

      page.append(navBar, h('div', { class: 'li-grid' }, mainCol, sideCol));
      return page;
    }
    function errorPage(address) {
      const page = h('div', { class: 'br-page br-error' });
      page.append(
        h('div', { class: 'br-err-head' }, h('span', { class: 'br-err-ico', html: errorPageIcon() }), h('h1', { text: 'This page cannot be displayed' })),
        h('p', { text: 'The page you asked for isn\'t on the kunal.xp network. Kunal Explorer can only show pages on www.kunal.xp.' }),
        h('p', { class: 'br-err-addr' }, h('span', { text: 'Address: ' }), h('code', { text: address || '(blank)' })),
        h('hr'),
        h('p', { text: 'Please try the following:' }),
        h('ul', {},
          h('li', {}, 'Click the ', link('Home', () => nav({ kind: 'home' }), HOME_URL), ' button to see every project.'),
          h('li', {}, 'Check the address for typing mistakes. Project pages look like ', h('code', { text: 'www.kunal.xp/projects/…' }), '.'),
          h('li', {}, 'Click the ', link('Back', () => go(-1), 'Go back'), ' button to try another link.'),
          h('li', {}, 'Looking for the person behind all this? Try ', link('Contact Me', () => ctx.openApp('contact'), 'Open Mail'), '.')),
        h('p', { class: 'br-err-small', text: 'Cannot find server · Kunal Explorer' }));
      return page;
    }
    function linkedinPage() {
      if (!document.getElementById('li-preview-css')) {
        const st = document.createElement('style');
        st.id = 'li-preview-css';
        st.textContent = `
.li-root{background:#f4f2ee;color:rgba(0,0,0,.9);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;padding:0;min-height:100%}
.li-nav{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid rgba(0,0,0,.08);padding:6px 16px}
.li-nav-in{max-width:940px;margin:0 auto;display:flex;align-items:center;gap:12px;justify-content:space-between}
.li-nav-l{display:flex;align-items:center;gap:8px;flex:1;min-width:0}
.li-logo{width:30px;height:30px;border-radius:4px;background:#0a66c2;color:#fff;font-weight:800;font-size:17px;display:grid;place-items:center;flex:none;letter-spacing:-.5px}
.li-search{background:#edf3f8;border-radius:4px;padding:6px 12px;font-size:12px;color:rgba(0,0,0,.62);max-width:240px;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.li-nav-links{display:flex;gap:14px;align-items:center}
.li-nav-btn{background:none;border:none;padding:4px 6px;font:11px/1.2 inherit;color:rgba(0,0,0,.66);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px}
.li-nav-btn:hover,.li-nav-btn.on{color:#000;font-weight:600}
.li-grid{max-width:940px;margin:16px auto 0;padding:0 16px 28px;display:grid;grid-template-columns:minmax(0,1fr) 248px;gap:16px;align-items:start}
@media (max-width:740px){.li-grid{grid-template-columns:1fr}.li-nav-links{gap:8px}}
.li-card{background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:8px;overflow:hidden;margin-bottom:10px}
.li-pad{padding:16px 20px}
.li-cover{height:132px;background:linear-gradient(125deg,#1d3c5e 0%,#2d5c88 45%,#a0b4b7 100%);position:relative}
.li-cover::after{content:"";position:absolute;inset:0;background:radial-gradient(circle at 82% 28%,rgba(255,255,255,.22),transparent 42%),radial-gradient(circle at 18% 80%,rgba(10,102,194,.35),transparent 50%)}
.li-hero-body{padding:0 20px 18px;position:relative}
.li-top-row{display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
.li-av{width:112px;height:112px;border-radius:50%;background:linear-gradient(145deg,#0a66c2,#004182);color:#fff;border:4px solid #fff;margin-top:-58px;display:grid;place-items:center;font-size:34px;font-weight:700;position:relative;z-index:2;box-shadow:0 2px 8px rgba(0,0,0,.12);flex:none}
.li-affil{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:rgba(0,0,0,.85);padding-top:8px;text-align:right}
.li-crest{width:24px;height:24px;border-radius:4px;background:#edf3f8;color:#0a66c2;display:grid;place-items:center;font-weight:800;font-size:10px;flex:none;border:1px solid rgba(10,102,194,.18)}
.li-name{margin:10px 0 3px;font-size:21px;font-weight:700;color:rgba(0,0,0,.92);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.li-badge-pill{font-size:11px;font-weight:600;color:#0a66c2;background:#edf3f8;border:1px solid rgba(10,102,194,.22);border-radius:999px;padding:2px 9px}
.li-hl{margin:0 0 6px;font-size:14px;line-height:1.4;color:rgba(0,0,0,.88)}
.li-loc{margin:0 0 12px;font-size:12px;color:rgba(0,0,0,.6)}
.li-loc a{color:#0a66c2;font-weight:600;text-decoration:none}
.li-loc a:hover{text-decoration:underline}
.li-btns{display:flex;gap:8px;flex-wrap:wrap}
.li-pill{border-radius:999px;padding:7px 16px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid transparent;line-height:1.2}
.li-pill.pri{background:#0a66c2;color:#fff}.li-pill.pri:hover{background:#004182}
.li-pill.sec{background:#fff;color:#0a66c2;border-color:#0a66c2}.li-pill.sec:hover{background:#edf3f8}
.li-pill.mut{background:#fff;color:rgba(0,0,0,.72);border-color:rgba(0,0,0,.4)}.li-pill.mut:hover{background:#f3f2ef}
.li-note{margin:12px 0 0;padding:8px 11px;border-radius:6px;background:#f8fafc;border:1px solid #e2e8f0;font-size:11px;color:#475569;line-height:1.4}
.li-h2{margin:0 0 10px;font-size:17px;font-weight:700;color:rgba(0,0,0,.9)}
.li-p{margin:0;font-size:13px;line-height:1.52;color:rgba(0,0,0,.84)}
.li-feat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.li-feat{border:1px solid rgba(0,0,0,.12);border-radius:8px;padding:12px;background:#fff;display:flex;flex-direction:column;gap:5px}
.li-feat:hover{border-color:#0a66c2;box-shadow:0 2px 8px rgba(0,0,0,.06)}
.li-feat-k{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#0a66c2}
.li-feat-t{font-size:13px;font-weight:700;color:rgba(0,0,0,.9);text-decoration:none;cursor:pointer;background:none;border:none;padding:0;text-align:left}
.li-feat-t:hover{color:#0a66c2;text-decoration:underline}
.li-feat-d{font-size:12px;line-height:1.4;color:rgba(0,0,0,.66);margin:0;flex:1}
.li-edu-row{display:flex;gap:12px;align-items:flex-start}
.li-edu-ico{width:42px;height:42px;border-radius:6px;background:#edf3f8;color:#0a66c2;display:grid;place-items:center;font-weight:800;font-size:13px;flex:none;border:1px solid rgba(10,102,194,.18)}
.li-sk-row{padding:9px 0;border-top:1px solid rgba(0,0,0,.08)}
.li-sk-row:first-of-type{border-top:none;padding-top:2px}
.li-sk-lbl{font-size:13px;font-weight:600;color:rgba(0,0,0,.9);margin-bottom:3px}
.li-sk-items{font-size:12px;color:rgba(0,0,0,.65);line-height:1.45}
.li-side-card{background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:8px;padding:14px 16px;margin-bottom:10px}
.li-side-h{margin:0 0 6px;font-size:14px;font-weight:700;color:rgba(0,0,0,.88)}
.li-side-url{font-size:11px;color:rgba(0,0,0,.6);word-break:break-all;margin:0 0 10px}
.li-side-list{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.li-side-item{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:8px;border-top:1px solid rgba(0,0,0,.08);font-size:12px}
.li-side-item:first-child{border-top:none;padding-top:0}
.li-side-btn{background:none;border:1px solid rgba(0,0,0,.35);border-radius:999px;padding:3px 10px;font-size:11px;font-weight:600;cursor:pointer;color:rgba(0,0,0,.75)}
.li-side-btn:hover{background:#edf3f8;border-color:#0a66c2;color:#0a66c2}
`;
        document.head.appendChild(st);
      }

      const openLi = () => window.open(liUrl, '_blank', 'noopener,noreferrer');
      const page = h('div', { class: 'br-page li-root' });

      const navBar = h('header', { class: 'li-nav' },
        h('div', { class: 'li-nav-in' },
          h('div', { class: 'li-nav-l' },
            h('span', { class: 'li-logo', text: 'in' }),
            h('div', { class: 'li-search', text: 'Kunal Ghadge' })),
          h('nav', { class: 'li-nav-links', 'aria-label': 'Profile shortcuts' },
            h('button', { class: 'li-nav-btn on', type: 'button', text: 'Profile', onClick: () => page.scrollTo({ top: 0, behavior: 'smooth' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Projects', onClick: () => nav({ kind: 'home' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'GitHub', onClick: () => nav({ kind: 'github' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Resume', onClick: () => ctx.openApp('resume') }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Contact', onClick: () => ctx.openApp('contact') }))));

      const eduOrg = resume.education[0]?.org || 'MGM College of Engineering & Technology';
      const hero = h('section', { class: 'li-card' },
        h('div', { class: 'li-cover' }),
        h('div', { class: 'li-hero-body' },
          h('div', { class: 'li-top-row' },
            h('div', { class: 'li-av', text: 'KG' }),
            h('div', { class: 'li-affil' },
              h('span', { class: 'li-crest', text: 'BE' }),
              h('span', { text: eduOrg }))),
          h('h1', { class: 'li-name' },
            h('span', { text: resume.name }),
            h('span', { class: 'li-badge-pill', text: 'Profile Preview' })),
          h('p', { class: 'li-hl', text: 'BE Computer Engineering – Artificial Intelligence and Machine Learning | Exploring AI/ML, Software Development & AI-Powered Products' }),
          h('p', { class: 'li-loc' },
            `${resume.location} · `,
            link('Contact info', () => ctx.openApp('contact'), 'Open Contact Me')),
          h('div', { class: 'li-btns' },
            h('button', { class: 'li-pill pri', type: 'button', text: 'View Full LinkedIn Profile ↗', onClick: openLi }),
            h('button', { class: 'li-pill sec', type: 'button', text: 'GitHub (@KunalGhadge)', onClick: () => nav({ kind: 'github' }) }),
            h('button', { class: 'li-pill mut', type: 'button', text: 'My Resume', onClick: () => ctx.openApp('resume') })),
          h('p', {
            class: 'li-note',
            text: 'Note: LinkedIn blocks embedded iframes, so this is a native profile preview built from verified portfolio data — not the live LinkedIn website.',
          })));

      const aboutSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'About' }),
        h('p', { class: 'li-p', text: resume.summary }));

      const selList = (projects.length ? projects : []).slice(0, 4);
      const featSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Featured Projects' }),
        selList.length
          ? h('div', { class: 'li-feat-grid' }, selList.map((p) => h('article', { class: 'li-feat' },
            h('span', { class: 'li-feat-k', text: [p.category, p.year].filter(Boolean).join(' · ') }),
            h('button', { class: 'li-feat-t', type: 'button', text: p.title, onClick: () => openFromHere(p) }),
            h('p', { class: 'li-feat-d', text: (p.description || '').split('\n')[0] }),
            link('Open in Kunal Explorer ›', () => openFromHere(p), fakeUrl(p.id)))))
          : h('p', { class: 'li-p', text: 'Open My Projects or GitHub to browse repositories.' }));

      const eduSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Education' }),
        resume.education.map((ed) => h('div', { class: 'li-edu-row' },
          h('div', { class: 'li-edu-ico', text: 'MGM' }),
          h('div', {},
            h('div', { style: 'font-size:14px;font-weight:700;color:rgba(0,0,0,.9)', text: ed.org }),
            h('div', { style: 'font-size:13px;color:rgba(0,0,0,.85)', text: ed.title }),
            h('div', { style: 'font-size:12px;color:rgba(0,0,0,.6)', text: [ed.location, ed.dates].filter(Boolean).join(' · ') }),
            ed.note ? h('p', { style: 'margin:4px 0 0;font-size:12px;color:rgba(0,0,0,.72)', text: ed.note }) : null))));

      const skillsSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Skills' }),
        (resume.skills || []).map((g) => h('div', { class: 'li-sk-row' },
          h('div', { class: 'li-sk-lbl', text: g.label }),
          h('div', { class: 'li-sk-items', text: g.items.join(' · ') }))));

      const mainCol = h('div', {}, hero, aboutSec, featSec, eduSec, skillsSec);

      const sideCol = h('aside', {},
        h('div', { class: 'li-side-card' },
          h('h3', { class: 'li-side-h', text: 'Public profile & URL' }),
          h('p', { class: 'li-side-url', text: liUrl }),
          h('button', { class: 'li-pill pri', type: 'button', style: 'width:100%', text: 'View Full LinkedIn Profile ↗', onClick: openLi })),
        h('div', { class: 'li-side-card' },
          h('h3', { class: 'li-side-h', text: 'More on Kunal XP' }),
          h('div', { class: 'li-side-list' },
            h('div', { class: 'li-side-item' }, h('span', { text: 'GitHub (@KunalGhadge)' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => nav({ kind: 'github' }) })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'My Projects' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('projects') })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'My Resume' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('resume') })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'Contact Me' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('contact') })))));

      page.append(navBar, h('div', { class: 'li-grid' }, mainCol, sideCol));
      return page;
    }
    function stoppedPage() {
      const page = h('div', { class: 'br-page br-error' });
      page.append(
        h('div', { class: 'br-err-head' }, h('span', { class: 'br-err-ico', html: iconSVG('stop', 32) }), h('h1', { text: 'Navigation was stopped' })),
        h('p', {}, 'The page didn\'t finish loading. ', link('Refresh', () => refresh(), 'Refresh this page'), ' to try again.'));
      return page;
    }
    function linkedinPage() {
      if (!document.getElementById('li-preview-css')) {
        const st = document.createElement('style');
        st.id = 'li-preview-css';
        st.textContent = `
.li-root{background:#f4f2ee;color:rgba(0,0,0,.9);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;padding:0;min-height:100%}
.li-nav{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid rgba(0,0,0,.08);padding:6px 16px}
.li-nav-in{max-width:940px;margin:0 auto;display:flex;align-items:center;gap:12px;justify-content:space-between}
.li-nav-l{display:flex;align-items:center;gap:8px;flex:1;min-width:0}
.li-logo{width:30px;height:30px;border-radius:4px;background:#0a66c2;color:#fff;font-weight:800;font-size:17px;display:grid;place-items:center;flex:none;letter-spacing:-.5px}
.li-search{background:#edf3f8;border-radius:4px;padding:6px 12px;font-size:12px;color:rgba(0,0,0,.62);max-width:240px;width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.li-nav-links{display:flex;gap:14px;align-items:center}
.li-nav-btn{background:none;border:none;padding:4px 6px;font:11px/1.2 inherit;color:rgba(0,0,0,.66);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px}
.li-nav-btn:hover,.li-nav-btn.on{color:#000;font-weight:600}
.li-grid{max-width:940px;margin:16px auto 0;padding:0 16px 28px;display:grid;grid-template-columns:minmax(0,1fr) 248px;gap:16px;align-items:start}
@media (max-width:740px){.li-grid{grid-template-columns:1fr}.li-nav-links{gap:8px}}
.li-card{background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:8px;overflow:hidden;margin-bottom:10px}
.li-pad{padding:16px 20px}
.li-cover{height:132px;background:linear-gradient(125deg,#1d3c5e 0%,#2d5c88 45%,#a0b4b7 100%);position:relative}
.li-cover::after{content:"";position:absolute;inset:0;background:radial-gradient(circle at 82% 28%,rgba(255,255,255,.22),transparent 42%),radial-gradient(circle at 18% 80%,rgba(10,102,194,.35),transparent 50%)}
.li-hero-body{padding:0 20px 18px;position:relative}
.li-top-row{display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
.li-av{width:112px;height:112px;border-radius:50%;background:linear-gradient(145deg,#0a66c2,#004182);color:#fff;border:4px solid #fff;margin-top:-58px;display:grid;place-items:center;font-size:34px;font-weight:700;position:relative;z-index:2;box-shadow:0 2px 8px rgba(0,0,0,.12);flex:none}
.li-affil{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:rgba(0,0,0,.85);padding-top:8px;text-align:right}
.li-crest{width:24px;height:24px;border-radius:4px;background:#edf3f8;color:#0a66c2;display:grid;place-items:center;font-weight:800;font-size:10px;flex:none;border:1px solid rgba(10,102,194,.18)}
.li-name{margin:10px 0 3px;font-size:21px;font-weight:700;color:rgba(0,0,0,.92);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.li-badge-pill{font-size:11px;font-weight:600;color:#0a66c2;background:#edf3f8;border:1px solid rgba(10,102,194,.22);border-radius:999px;padding:2px 9px}
.li-hl{margin:0 0 6px;font-size:14px;line-height:1.4;color:rgba(0,0,0,.88)}
.li-loc{margin:0 0 12px;font-size:12px;color:rgba(0,0,0,.6)}
.li-loc a{color:#0a66c2;font-weight:600;text-decoration:none}
.li-loc a:hover{text-decoration:underline}
.li-btns{display:flex;gap:8px;flex-wrap:wrap}
.li-pill{border-radius:999px;padding:7px 16px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid transparent;line-height:1.2}
.li-pill.pri{background:#0a66c2;color:#fff}.li-pill.pri:hover{background:#004182}
.li-pill.sec{background:#fff;color:#0a66c2;border-color:#0a66c2}.li-pill.sec:hover{background:#edf3f8}
.li-pill.mut{background:#fff;color:rgba(0,0,0,.72);border-color:rgba(0,0,0,.4)}.li-pill.mut:hover{background:#f3f2ef}
.li-note{margin:12px 0 0;padding:8px 11px;border-radius:6px;background:#f8fafc;border:1px solid #e2e8f0;font-size:11px;color:#475569;line-height:1.4}
.li-h2{margin:0 0 10px;font-size:17px;font-weight:700;color:rgba(0,0,0,.9)}
.li-p{margin:0;font-size:13px;line-height:1.52;color:rgba(0,0,0,.84)}
.li-feat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
.li-feat{border:1px solid rgba(0,0,0,.12);border-radius:8px;padding:12px;background:#fff;display:flex;flex-direction:column;gap:5px}
.li-feat:hover{border-color:#0a66c2;box-shadow:0 2px 8px rgba(0,0,0,.06)}
.li-feat-k{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#0a66c2}
.li-feat-t{font-size:13px;font-weight:700;color:rgba(0,0,0,.9);text-decoration:none;cursor:pointer;background:none;border:none;padding:0;text-align:left}
.li-feat-t:hover{color:#0a66c2;text-decoration:underline}
.li-feat-d{font-size:12px;line-height:1.4;color:rgba(0,0,0,.66);margin:0;flex:1}
.li-edu-row{display:flex;gap:12px;align-items:flex-start}
.li-edu-ico{width:42px;height:42px;border-radius:6px;background:#edf3f8;color:#0a66c2;display:grid;place-items:center;font-weight:800;font-size:13px;flex:none;border:1px solid rgba(10,102,194,.18)}
.li-sk-row{padding:9px 0;border-top:1px solid rgba(0,0,0,.08)}
.li-sk-row:first-of-type{border-top:none;padding-top:2px}
.li-sk-lbl{font-size:13px;font-weight:600;color:rgba(0,0,0,.9);margin-bottom:3px}
.li-sk-items{font-size:12px;color:rgba(0,0,0,.65);line-height:1.45}
.li-side-card{background:#fff;border:1px solid rgba(0,0,0,.1);border-radius:8px;padding:14px 16px;margin-bottom:10px}
.li-side-h{margin:0 0 6px;font-size:14px;font-weight:700;color:rgba(0,0,0,.88)}
.li-side-url{font-size:11px;color:rgba(0,0,0,.6);word-break:break-all;margin:0 0 10px}
.li-side-list{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.li-side-item{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:8px;border-top:1px solid rgba(0,0,0,.08);font-size:12px}
.li-side-item:first-child{border-top:none;padding-top:0}
.li-side-btn{background:none;border:1px solid rgba(0,0,0,.35);border-radius:999px;padding:3px 10px;font-size:11px;font-weight:600;cursor:pointer;color:rgba(0,0,0,.75)}
.li-side-btn:hover{background:#edf3f8;border-color:#0a66c2;color:#0a66c2}
`;
        document.head.appendChild(st);
      }

      const openLi = () => window.open(liUrl, '_blank', 'noopener,noreferrer');
      const page = h('div', { class: 'br-page li-root' });

      const navBar = h('header', { class: 'li-nav' },
        h('div', { class: 'li-nav-in' },
          h('div', { class: 'li-nav-l' },
            h('span', { class: 'li-logo', text: 'in' }),
            h('div', { class: 'li-search', text: 'Kunal Ghadge' })),
          h('nav', { class: 'li-nav-links', 'aria-label': 'Profile shortcuts' },
            h('button', { class: 'li-nav-btn on', type: 'button', text: 'Profile', onClick: () => page.scrollTo({ top: 0, behavior: 'smooth' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Projects', onClick: () => nav({ kind: 'home' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'GitHub', onClick: () => nav({ kind: 'github' }) }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Resume', onClick: () => ctx.openApp('resume') }),
            h('button', { class: 'li-nav-btn', type: 'button', text: 'Contact', onClick: () => ctx.openApp('contact') }))));

      const eduOrg = resume.education[0]?.org || 'MGM College of Engineering & Technology';
      const hero = h('section', { class: 'li-card' },
        h('div', { class: 'li-cover' }),
        h('div', { class: 'li-hero-body' },
          h('div', { class: 'li-top-row' },
            h('div', { class: 'li-av', text: 'KG' }),
            h('div', { class: 'li-affil' },
              h('span', { class: 'li-crest', text: 'BE' }),
              h('span', { text: eduOrg }))),
          h('h1', { class: 'li-name' },
            h('span', { text: resume.name }),
            h('span', { class: 'li-badge-pill', text: 'Profile Preview' })),
          h('p', { class: 'li-hl', text: 'BE Computer Engineering – Artificial Intelligence and Machine Learning | Exploring AI/ML, Software Development & AI-Powered Products' }),
          h('p', { class: 'li-loc' },
            `${resume.location} · `,
            link('Contact info', () => ctx.openApp('contact'), 'Open Contact Me')),
          h('div', { class: 'li-btns' },
            h('button', { class: 'li-pill pri', type: 'button', text: 'View Full LinkedIn Profile ↗', onClick: openLi }),
            h('button', { class: 'li-pill sec', type: 'button', text: 'GitHub (@KunalGhadge)', onClick: () => nav({ kind: 'github' }) }),
            h('button', { class: 'li-pill mut', type: 'button', text: 'My Resume', onClick: () => ctx.openApp('resume') })),
          h('p', {
            class: 'li-note',
            text: 'Note: LinkedIn blocks embedded iframes, so this is a native profile preview built from verified portfolio data — not the live LinkedIn website.',
          })));

      const aboutSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'About' }),
        h('p', { class: 'li-p', text: resume.summary }));

      const selList = (projects.length ? projects : []).slice(0, 4);
      const featSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Featured Projects' }),
        selList.length
          ? h('div', { class: 'li-feat-grid' }, selList.map((p) => h('article', { class: 'li-feat' },
            h('span', { class: 'li-feat-k', text: [p.category, p.year].filter(Boolean).join(' · ') }),
            h('button', { class: 'li-feat-t', type: 'button', text: p.title, onClick: () => openFromHere(p) }),
            h('p', { class: 'li-feat-d', text: (p.description || '').split('\n')[0] }),
            link('Open in Kunal Explorer ›', () => openFromHere(p), fakeUrl(p.id)))))
          : h('p', { class: 'li-p', text: 'Open My Projects or GitHub to browse repositories.' }));

      const eduSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Education' }),
        resume.education.map((ed) => h('div', { class: 'li-edu-row' },
          h('div', { class: 'li-edu-ico', text: 'MGM' }),
          h('div', {},
            h('div', { style: 'font-size:14px;font-weight:700;color:rgba(0,0,0,.9)', text: ed.org }),
            h('div', { style: 'font-size:13px;color:rgba(0,0,0,.85)', text: ed.title }),
            h('div', { style: 'font-size:12px;color:rgba(0,0,0,.6)', text: [ed.location, ed.dates].filter(Boolean).join(' · ') }),
            ed.note ? h('p', { style: 'margin:4px 0 0;font-size:12px;color:rgba(0,0,0,.72)', text: ed.note }) : null))));

      const skillsSec = h('section', { class: 'li-card li-pad' },
        h('h2', { class: 'li-h2', text: 'Skills' }),
        (resume.skills || []).map((g) => h('div', { class: 'li-sk-row' },
          h('div', { class: 'li-sk-lbl', text: g.label }),
          h('div', { class: 'li-sk-items', text: g.items.join(' · ') }))));

      const mainCol = h('div', {}, hero, aboutSec, featSec, eduSec, skillsSec);

      const sideCol = h('aside', {},
        h('div', { class: 'li-side-card' },
          h('h3', { class: 'li-side-h', text: 'Public profile & URL' }),
          h('p', { class: 'li-side-url', text: liUrl }),
          h('button', { class: 'li-pill pri', type: 'button', style: 'width:100%', text: 'View Full LinkedIn Profile ↗', onClick: openLi })),
        h('div', { class: 'li-side-card' },
          h('h3', { class: 'li-side-h', text: 'More on Kunal XP' }),
          h('div', { class: 'li-side-list' },
            h('div', { class: 'li-side-item' }, h('span', { text: 'GitHub (@KunalGhadge)' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => nav({ kind: 'github' }) })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'My Projects' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('projects') })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'My Resume' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('resume') })),
            h('div', { class: 'li-side-item' }, h('span', { text: 'Contact Me' }), h('button', { class: 'li-side-btn', type: 'button', text: 'Open', onClick: () => ctx.openApp('contact') })))));

      page.append(navBar, h('div', { class: 'li-grid' }, mainCol, sideCol));
      return page;
    }

    // ---------------------------------------------------------------- keys
    bag.on(root, 'keydown', (e) => {
      if (e.key === 'Escape' && loading) { e.preventDefault(); stop(); }
      else if (e.key === 'F5') { e.preventDefault(); refresh(); }
      else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (e.altKey && e.key === 'Home') { e.preventDefault(); nav({ kind: 'home' }); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') { e.preventDefault(); addr.input.focus(); addr.input.select(); }
    });

    // ---------------------------------------------------------------- start
    let alive = true;
    const first = ctx.args && ctx.args.projectId ? { kind: 'project', id: ctx.args.projectId }
      : ctx.args && ctx.args.github ? { kind: 'github' }
      : ctx.args && ctx.args.linkedin ? { kind: 'linkedin' }
      : { kind: 'home' };
    updateButtons();
    setZone(false);
    hist.push(first); hi = 0;
    if (first.kind === 'home' || first.kind === 'github' || first.kind === 'linkedin') show(first);
    else { addr.set(fakeUrl(first.id), 'web'); startLoading(fakeUrl(first.id)); }
    ctx.site.then((site) => {
      if (!alive) return;
      if (site && site.settings && site.settings.github) ghUrl = site.settings.github;
      if (site && site.settings && site.settings.linkedin) liUrl = site.settings.linkedin;
      projects = visibleProjects(site);
      loaded = true;
      if (cur()?.kind !== 'github' && cur()?.kind !== 'linkedin') show(cur());
    }).catch(() => { loaded = true; if (alive && cur()?.kind !== 'github' && cur()?.kind !== 'linkedin') show(cur()); });

    return {
      unmount() { alive = false; clearTimeout(loadTimer); bag.dispose(); },
      onArgs(a) {
        if (a && a.projectId) nav({ kind: 'project', id: a.projectId });
        else if (a && a.github) nav({ kind: 'github' });
        else if (a && a.linkedin) nav({ kind: 'linkedin' });
      },
    };
  },
};

// Original animated throbber: a voxel globe with an orbiting comet (animates while .br-loading).
let svgId = 0;
function throbberSVG() {
  const u = 'brg' + (++svgId);
  return `<svg viewBox="0 0 32 32" width="30" height="30" class="br-throb-svg">
    <defs><radialGradient id="${u}" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#c8ecff"/><stop offset=".55" stop-color="#3c8fe0"/><stop offset="1" stop-color="#174f9e"/></radialGradient></defs>
    <circle cx="16" cy="16" r="10" fill="url(#${u})" stroke="#123f80" stroke-width=".9"/>
    <g fill="#55b83c" stroke="#2a7a20" stroke-width=".5">
      <rect x="9" y="10" width="4" height="3"/><rect x="11" y="13" width="3" height="3"/><rect x="17" y="9" width="4" height="2.6"/>
      <rect x="16" y="17" width="5" height="3"/><rect x="18" y="20" width="2.6" height="2.4"/><rect x="8" y="17" width="3" height="2.4"/>
    </g>
    <ellipse cx="13" cy="11" rx="5" ry="2.6" fill="#fff" opacity=".35"/>
    <g class="br-orbit"><ellipse cx="16" cy="16" rx="14.4" ry="5.4" fill="none" stroke="#ffcf2e" stroke-width="1.1" stroke-dasharray="2 2.2" opacity=".85" transform="rotate(-24 16 16)"/>
    <circle cx="29" cy="10.6" r="2.2" fill="#ffcf2e" stroke="#c48a00" stroke-width=".6"/></g>
  </svg>`;
}
function errorPageIcon() {
  const u = 'bre' + (++svgId);
  return `<svg viewBox="0 0 40 40" width="40" height="40"><defs><linearGradient id="${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#dfe4ec"/></linearGradient></defs>
    <path d="M7 3h18l8 8v25a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" fill="url(#${u})" stroke="#6d7a8f"/><path d="M25 3v7a1 1 0 0 0 1 1h7" fill="#dfe6f2" stroke="#6d7a8f"/>
    <path d="M11 15h14M11 19h12M11 23h9" stroke="#9aa6bb" stroke-width="1.2"/>
    <circle cx="27" cy="28" r="8.4" fill="#e3461f" stroke="#a52a0c"/><path d="M23.6 24.6l6.8 6.8M30.4 24.6l-6.8 6.8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>`;
}
