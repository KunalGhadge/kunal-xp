// About Me: who Kunal Ghadge is, at a glance.
import { h, setupRoot, iconSVG } from './projects.kit.js';
import resume from '../lib/resume-data.js';

// Neutral voxel developer portrait (replacing the original camera-holding portrait).
const PORTRAIT = [
  '.......hhhhhh.......',
  '.....hhhhhhhhhh.....',
  '....hhHHhhhhhhhhh...',
  '...hhhhhhhhhhhhhhh..',
  '...hhhsssssssssshh..',
  '...hhssssssssssssh..',
  '...hhsbbssssbbsssh..',
  '...hhssssssssssssh..',
  '...hhsssbbbbbbsssh..',
  '....ssssssssssss....',
  '.......SssssS.......',
  '...ccccccccccccc....',
  '..cccccccccccccccc..',
  '.cccccccccccccccccc.',
  '.ccKKKKKKKKKKKKKKcc.',
  '.ccKllllllllllllKcc.',
  '.ccKlLLLLLLLLLLlKcc.',
  '.ccKlLLggggggLLlKcc.',
  '.ccKKKKKKKKKKKKKKcc.',
  'cCccccccccccccccccCc',
];
const PAL = {
  h: '#2a211c', H: '#54433a', s: '#b97a4c', S: '#94582f', b: '#1f232b',
  K: '#59606d', l: '#9aa3b3', L: '#2f6cc4', g: '#cde8ff',
  c: '#3a404c', C: '#272c35',
};

export function drawPortrait(px = 96) {
  const dpr = Math.min(2, window.devicePixelRatio || 1) || 1;
  const c = document.createElement('canvas');
  c.width = px * dpr; c.height = px * dpr;
  c.style.width = px + 'px'; c.style.height = px + 'px';
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', 'Neutral pixel avatar for Kunal Ghadge');
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  // sky + hill backdrop
  const sky = g.createLinearGradient(0, 0, 0, px);
  sky.addColorStop(0, '#2f7cf0'); sky.addColorStop(.62, '#8cc3ff'); sky.addColorStop(1, '#d8edff');
  g.fillStyle = sky; g.fillRect(0, 0, px, px);
  const cell = Math.floor(px / 22);
  const cols = Math.ceil(px / cell);
  for (let x = 0; x < cols; x++) {
    const top = Math.round(px * 0.66 + Math.sin(x * 0.42 + 1.2) * cell * 1.4);
    for (let y = top; y < px; y += cell) {
      g.fillStyle = ((x + Math.floor(y / cell)) % 3 === 0) ? '#46ad35' : '#3c9d2c';
      g.fillRect(x * cell, y, cell, cell);
    }
    g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x * cell, top, cell, 1);
  }
  // little cloud
  g.fillStyle = 'rgba(255,255,255,.9)';
  [[2, 3, 4], [3, 2, 2], [15, 4, 4], [16, 3, 2]].forEach(([x, y, w]) => g.fillRect(x * cell, y * cell, w * cell, cell));
  // figure
  const ox = Math.round((px - 20 * cell) / 2), oy = px - 20 * cell;
  PORTRAIT.forEach((row, r) => [...row].forEach((ch, i) => {
    const col = PAL[ch]; if (!col) return;
    const x = ox + i * cell, y = oy + r * cell;
    g.fillStyle = col; g.fillRect(x, y, cell, cell);
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, y, cell, 1);
    g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x, y + cell - 1, cell, 1);
  }));
  return c;
}

// small original badge icons for highlight cards
const BADGES = {
  education: `<svg viewBox="0 0 32 32" width="32" height="32"><defs><linearGradient id="kxab1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7db8ff"/><stop offset="1" stop-color="#1f5fd0"/></linearGradient></defs>
    <path d="M16 5L3 12l13 7 13-7z" fill="url(#kxab1)" stroke="#16449a"/><path d="M8 15v7c0 2.5 3.6 4.5 8 4.5s8-2 8-4.5v-7" fill="#e9eef8" stroke="#6d7a8f"/>
    <path d="M27 13v8" stroke="#f7c21e" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  ai: `<svg viewBox="0 0 32 32" width="32" height="32">
    <rect x="6" y="6" width="20" height="20" rx="3" fill="#e9eef8" stroke="#16449a" stroke-width="1.4"/>
    <circle cx="12" cy="13" r="2.2" fill="#2f9be0"/><circle cx="20" cy="13" r="2.2" fill="#3caa3c"/><circle cx="16" cy="20" r="2.2" fill="#f7c21e"/>
    <path d="M12 13h8M12 13l4 7M20 13l-4 7" stroke="#5b616c" stroke-width="1.2"/></svg>`,
  hardware: `<svg viewBox="0 0 32 32" width="32" height="32">
    <rect x="8" y="8" width="16" height="16" rx="2" fill="#3c9d2c" stroke="#1e5c15"/>
    <rect x="12" y="12" width="8" height="8" fill="#272c35"/>
    <path d="M12 4v4M16 4v4M20 4v4M12 24v4M16 24v4M20 24v4M4 12h4M4 16h4M4 20h4M24 12h4M24 16h4M24 20h4" stroke="#7d8696" stroke-width="1.6"/></svg>`,
  web: `<svg viewBox="0 0 32 32" width="32" height="32"><defs><linearGradient id="kxab3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e4e8ef"/></linearGradient></defs>
    <rect x="3" y="4" width="26" height="20" rx="1.5" fill="url(#kxab3)" stroke="#5b616c"/><rect x="2" y="3" width="28" height="3" rx="1" fill="#2457c9"/>
    <path d="M10 13l-3 3 3 3M22 13l3 3-3 3M18 11l-4 10" stroke="#1f5fd0" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>`,
};

export default {
  id: 'about',
  title: 'About Me',
  icon: 'about',
  size: [660, 590],
  minSize: [360, 320],
  single: true,
  resizable: true,
  mount(root, ctx) {
    const bag = setupRoot(root);
    const nameEl = h('h1', { class: 'ab-name', text: resume.name });
    const nickEl = h('span', { class: 'ab-nick', text: `"${resume.nickname}"` });
    const roleEl = h('p', { class: 'ab-role', text: resume.tagline.replace(/\s*\|\s*/g, ' · ') });
    const locEl = h('p', { class: 'ab-loc' }, h('span', { class: 'ab-pin', 'aria-hidden': 'true' }), h('span', { text: resume.location }));
    const bioEl = h('p', { class: 'ab-bio', text: resume.summary });

    const cards = resume.highlights.map((hl) => h('article', { class: 'ab-card' },
      h('span', { class: 'ab-badge', html: BADGES[hl.key] || '' }),
      h('div', { class: 'ab-card-text' }, h('h3', { text: hl.title }), h('p', { text: hl.text }))));

    const chips = resume.chips.map((c) => h('li', { class: 'ab-chip', text: c }));

    const btnResume = h('button', { class: 'xp-btn default', type: 'button' }, h('span', { html: iconSVG('doc', 16) }), 'Open My Resume');
    const btnProjects = h('button', { class: 'xp-btn', type: 'button' }, h('span', { html: iconSVG('folder', 16) }), 'View My Projects');
    const btnContact = h('button', { class: 'xp-btn', type: 'button' }, h('span', { html: iconSVG('mail', 16) }), 'Contact Me');
    const btnLinked = h('button', { class: 'xp-btn', type: 'button', hidden: true }, h('span', { html: iconSVG('linkedin', 16) }), 'LinkedIn');
    btnResume.addEventListener('click', () => ctx.openApp('resume'));
    btnProjects.addEventListener('click', () => ctx.openApp('projects'));
    btnContact.addEventListener('click', () => ctx.openApp('contact'));

    const avatar = h('div', { class: 'ab-avatar' });
    avatar.append(drawPortrait(96));

    root.append(
      h('div', { class: 'ab-scroll' },
        h('header', { class: 'ab-head' },
          avatar,
          h('div', { class: 'ab-id' }, h('div', { class: 'ab-nameline' }, nameEl, nickEl), roleEl, locEl)),
        h('div', { class: 'ab-body' },
          h('section', { class: 'ab-sec' }, h('h2', { text: 'About me' }), bioEl),
          h('section', { class: 'ab-sec' }, h('h2', { text: 'Highlights' }), h('div', { class: 'ab-cards' }, cards)),
          h('section', { class: 'ab-sec' }, h('h2', { text: 'Skills' }), h('ul', { class: 'ab-chips' }, chips)))),
      h('footer', { class: 'ab-actions' }, btnResume, btnProjects, btnContact, btnLinked));

    let alive = true;
    ctx.site.then((site) => {
      if (!alive) return;
      const s = (site && site.settings) || {};
      if (s.displayName) nameEl.textContent = s.displayName;
      if (s.nickname) nickEl.textContent = `"${s.nickname}"`;
      if (s.role) roleEl.textContent = s.role;
      if (s.location) locEl.lastChild.textContent = s.location;
      if (s.about) bioEl.textContent = s.about;
      if (s.linkedin) {
        btnLinked.hidden = false;
        btnLinked.addEventListener('click', () => window.open(s.linkedin, '_blank', 'noopener'));
      }
    }).catch(() => {});

    return {
      unmount() { alive = false; bag.dispose(); },
      onFocus() {},
    };
  },
};
