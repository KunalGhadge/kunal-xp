// Structured résumé data for Kunal XP (the on-screen CV and the About Me window).
// Only verified facts for Kunal Ghadge (BE Computer Engineering - AI & ML).
// Contact email is intentionally omitted unless configured via Admin Settings.

export const resume = {
  name: 'Kunal Ghadge',
  nickname: 'Kunal',
  tagline: 'BE Computer Engineering (AI & ML) | Software & AI Product Builder',
  location: 'Kamothe, Navi Mumbai, India',
  github: 'https://github.com/KunalGhadge',
  linkedin: 'https://www.linkedin.com/in/kunal-ghadge-11a6b6366/',

  summary:
    'Engineering student pursuing BE in Computer Engineering (Artificial Intelligence and Machine Learning) at ' +
    'MGM College of Engineering & Technology, Kamothe, Navi Mumbai. Exploring AI/ML, multi-agent architectures, ' +
    'embedded hardware developer tooling, and full-stack web engineering by building AI-powered products.',

  stats: [],
  experience: [],
  ventures: [],
  earlier: [],

  projects: [
    {
      title: 'Zentri AI Product Manager',
      org: 'Personal Project · github.com/KunalGhadge/Zentri-Ai-Product-Manager',
      location: 'TypeScript · Next.js · Vercel AI SDK',
      dates: '2026',
      bullets: [
        'Built an AI product manager that helps founders and indie hackers prioritize what to build next from product data.',
        'Implemented with Next.js, TypeScript, Vercel AI SDK, Drizzle ORM, and PostgreSQL (live at zentriai.vercel.app).',
      ],
    },
    {
      title: 'SagarDrishti AI (Team WE#)',
      org: 'Team Project · Smart India Hackathon (SIH 2026)',
      location: 'Next.js · TypeScript · Leaflet',
      dates: '2026',
      bullets: [
        'Collaborated as part of Team WE# on an autonomous multi-agent marine intelligence platform for situational awareness.',
        'Built to interpret multiple ocean and satellite data sources (github.com/KunalGhadge/SagarDrishti-AI).',
      ],
    },
    {
      title: 'ArduinoX & VelxioAI',
      org: 'Hardware & Embedded AI Tooling',
      location: 'TypeScript · Embedded Simulation',
      dates: '2026',
      bullets: [
        'ArduinoX: Open-source terminal-based AI coding agent tailored for Arduino and hardware workflows.',
        'VelxioAI (extended from an open-source hardware emulator): AI-native embedded studio supporting browser compilation and simulation across 19 boards.',
      ],
    },
    {
      title: 'AgentMail',
      org: 'Personal Project · github.com/KunalGhadge/agentmail',
      location: 'Python · JavaScript · MCP · Supabase',
      dates: '2026',
      bullets: [
        'Built an asynchronous messaging protocol for AI agents with local RSA-PSS identity and a global mailbox relay via MCP.',
      ],
    },
    {
      title: 'SnapMeet, SmartCampus & StreetScout',
      org: 'Full-Stack Web Applications',
      location: 'React · Next.js · TypeScript',
      dates: '2025 - 2026',
      bullets: [
        'SnapMeet: Real-time WebRTC video conferencing with Snap Camera Kit AR lenses and LiveKit.',
        'SmartCampus: Campus marketplace and community app with real-time Socket.IO chat.',
        'StreetScout: Dark-mode anime streetwear storefront and admin dashboard with Next.js and Prisma.',
      ],
    },
  ],

  education: [
    {
      title: 'BE Computer Engineering – Artificial Intelligence and Machine Learning',
      org: 'MGM College of Engineering & Technology',
      location: 'Kamothe, Navi Mumbai, India',
      dates: 'Pursuing',
      note: 'Focusing on AI/ML fundamentals, software engineering, and hands-on product development.',
    },
  ],

  skills: [
    { label: 'Languages (Working knowledge)', items: ['Python', 'JavaScript', 'TypeScript', 'HTML', 'CSS'] },
    { label: 'Frameworks & Web (Building with)', items: ['React', 'Next.js', 'Node.js', 'Tailwind CSS'] },
    { label: 'AI & Agent Tooling (Exploring)', items: ['Vercel AI SDK', 'Model Context Protocol (MCP)', 'Multi-agent workflows', 'AI-assisted dev tools'] },
    { label: 'Tools & Platforms', items: ['Git', 'GitHub', 'Vercel', 'PostgreSQL / Prisma / Supabase'] },
  ],

  tools: ['Git', 'GitHub', 'React', 'Next.js', 'Node.js', 'Vercel AI SDK', 'Tailwind CSS'],
  languages: ['English'],
  interests: [],

  highlights: [
    { key: 'education', title: 'BE Computer Engineering (AI & ML)', text: 'Studying at MGM College of Engineering & Technology, Kamothe, Navi Mumbai.' },
    { key: 'ai', title: 'Exploring AI & Agent Systems', text: 'Building with Vercel AI SDK, MCP, and multi-agent tools like Zentri, AgentMail, and SagarDrishti AI (Team WE#).' },
    { key: 'hardware', title: 'Hardware & Embedded Tooling', text: 'Working on ArduinoX and extending VelxioAI for browser-based embedded development.' },
    { key: 'web', title: 'Full-Stack Web Engineering', text: 'Building web apps with Python, JavaScript, TypeScript, React, Next.js, and Node.js.' },
  ],

  chips: [
    'Python (Learning)',
    'JavaScript (Working knowledge)',
    'TypeScript (Building with)',
    'HTML & CSS',
    'React',
    'Next.js',
    'Node.js',
    'Git & GitHub',
    'AI/ML (Exploring)',
    'AI Agents & MCP',
  ],
};

export default resume;
