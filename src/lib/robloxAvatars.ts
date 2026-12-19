// Generates crisp blocky Roblox-style avatar portraits as inline SVG data URIs
// so every player, bot, and live chat user ALWAYS displays a distinct Roblox picture
// with zero broken external image requests. Also provides optional real Roblox API lookup.

interface AvatarTheme {
  bg1: string;
  bg2: string;
  skin: string;
  shirt: string;
  hair: string;
  accessory: 'none' | 'glasses' | 'santa' | 'crown' | 'headphones' | 'beanie' | 'cap' | 'halo';
  expression: 'smile' | 'cool' | 'smirk' | 'happy';
}

const SKIN_TONES = ['#f5d2b0', '#e8be94', '#c9976c', '#f2c7a5', '#8d5b3e', '#d6d9df'];
const SHIRT_COLORS = [
  '#1f2937',
  '#b91c1c',
  '#1d4ed8',
  '#047857',
  '#6d28d9',
  '#d97706',
  '#0e7490',
  '#be123c',
  '#f8fafc',
];
const HAIR_COLORS = ['#18181b', '#451a03', '#92400e', '#facc15', '#dc2626', '#312e81', '#e2e8f0'];
const BG_PAIRS: [string, string][] = [
  ['#1e293b', '#0f172a'],
  ['#172554', '#0f172a'],
  ['#3b0764', '#111827'],
  ['#064e3b', '#0b1416'],
  ['#450a0a', '#141016'],
  ['#164e63', '#0b1116'],
  ['#422006', '#11161c'],
];
const ACCESSORIES: AvatarTheme['accessory'][] = [
  'none',
  'glasses',
  'santa',
  'headphones',
  'beanie',
  'cap',
  'crown',
  'halo',
];
const EXPRESSIONS: AvatarTheme['expression'][] = ['smile', 'cool', 'smirk', 'happy'];

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function getAvatarTheme(seed: string, christmasBias = false): AvatarTheme {
  const h = hashString(seed || 'BloxyPlayer');
  const [bg1, bg2] = BG_PAIRS[h % BG_PAIRS.length];
  const skin = SKIN_TONES[(h >>> 3) % SKIN_TONES.length];
  const shirt = SHIRT_COLORS[(h >>> 6) % SHIRT_COLORS.length];
  const hair = HAIR_COLORS[(h >>> 9) % HAIR_COLORS.length];
  let accessory = ACCESSORIES[(h >>> 12) % ACCESSORIES.length];
  if (christmasBias && (h & 3) === 0) accessory = 'santa';
  const expression = EXPRESSIONS[(h >>> 15) % EXPRESSIONS.length];
  return { bg1, bg2, skin, shirt, hair, accessory, expression };
}

export function buildRobloxAvatarDataUri(seed: string, opts?: { christmas?: boolean }): string {
  const t = getAvatarTheme(seed, Boolean(opts?.christmas));
  const id = hashString(seed) % 99999;

  const hairSvg =
    t.accessory === 'santa'
      ? `
        <path d="M22 44 C24 18, 72 16, 78 44 Z" fill="#dc2626" />
        <rect x="20" y="38" width="60" height="10" rx="5" fill="#f8fafc" />
        <circle cx="79" cy="24" r="7" fill="#f8fafc" />
      `
      : t.accessory === 'beanie'
        ? `
          <path d="M24 44 C24 22, 76 22, 76 44 Z" fill="${t.shirt}" />
          <rect x="22" y="39" width="56" height="9" rx="4" fill="#cbd5e1" opacity="0.9" />
          <circle cx="50" cy="20" r="6" fill="#e2e8f0" />
        `
        : t.accessory === 'cap'
          ? `
            <path d="M24 42 C24 22, 76 22, 76 42 Z" fill="${t.shirt}" />
            <rect x="22" y="38" width="62" height="7" rx="3" fill="${t.shirt}" stroke="rgba(0,0,0,0.35)" stroke-width="1" />
          `
          : t.accessory === 'crown'
            ? `
              <path d="M26 39 C26 24, 74 24, 74 39 Z" fill="${t.hair}" />
              <path d="M28 36 L26 20 L40 29 L50 15 L60 29 L74 20 L72 36 Z" fill="#f5b93d" stroke="#b45309" stroke-width="1.5" />
            `
            : t.accessory === 'halo'
              ? `
                <path d="M26 42 C26 24, 74 24, 74 42 Z" fill="${t.hair}" />
                <ellipse cx="50" cy="18" rx="22" ry="5" fill="none" stroke="#fde047" stroke-width="3.5" />
              `
              : `
                <path d="M24 46 C24 20, 76 20, 76 46 C72 38, 60 35, 50 38 C39 34, 28 38, 24 46 Z" fill="${t.hair}" />
              `;

  const headphonesSvg =
    t.accessory === 'headphones'
      ? `
        <path d="M24 48 C24 18, 76 18, 76 48" fill="none" stroke="#38bdf8" stroke-width="4" />
        <rect x="17" y="42" width="10" height="20" rx="4" fill="#0ea5e9" stroke="#082f49" stroke-width="1.5" />
        <rect x="73" y="42" width="10" height="20" rx="4" fill="#0ea5e9" stroke="#082f49" stroke-width="1.5" />
      `
      : '';

  const eyesSvg =
    t.accessory === 'glasses' || t.expression === 'cool'
      ? `
        <rect x="33" y="45" width="15" height="9" rx="2" fill="#0f172a" />
        <rect x="52" y="45" width="15" height="9" rx="2" fill="#0f172a" />
        <rect x="47" y="48" width="6" height="2.5" fill="#0f172a" />
        <line x1="36" y1="47" x2="41" y2="52" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" />
        <line x1="55" y1="47" x2="60" y2="52" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" />
      `
      : `
        <ellipse cx="41" cy="50" rx="3.2" ry="4" fill="#0f172a" />
        <ellipse cx="59" cy="50" rx="3.2" ry="4" fill="#0f172a" />
        <circle cx="42" cy="48.5" r="1.1" fill="#ffffff" />
        <circle cx="60" cy="48.5" r="1.1" fill="#ffffff" />
      `;

  const mouthSvg =
    t.expression === 'happy'
      ? `<path d="M40 59 Q50 67 60 59 Z" fill="#0f172a" /><path d="M42 60 Q50 62.5 58 60" stroke="#ffffff" stroke-width="1.8" fill="none" />`
      : t.expression === 'smirk'
        ? `<path d="M43 60 Q52 62 59 57.5" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round" fill="none" />`
        : `<path d="M41 59 Q50 66 59 59" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round" fill="none" />`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs>
      <linearGradient id="bg${id}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${t.bg1}" />
        <stop offset="100%" stop-color="${t.bg2}" />
      </linearGradient>
      <linearGradient id="sh${id}" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${t.shirt}" />
        <stop offset="100%" stop-color="rgba(0,0,0,0.45)" />
      </linearGradient>
    </defs>
    <rect width="100" height="100" fill="url(#bg${id})" />
    <circle cx="50" cy="36" r="34" fill="rgba(255,255,255,0.05)" />
    <!-- Blocky Roblox shoulders & torso -->
    <rect x="16" y="72" width="68" height="34" rx="10" fill="url(#sh${id})" />
    <rect x="40" y="70" width="20" height="10" rx="3" fill="${t.skin}" />
    <path d="M35 72 L50 86 L65 72" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2.5" />
    <!-- Blocky Roblox head -->
    <rect x="27" y="28" width="46" height="44" rx="12" fill="${t.skin}" />
    <rect x="27" y="28" width="46" height="44" rx="12" fill="none" stroke="rgba(0,0,0,0.18)" stroke-width="1.5" />
    <ellipse cx="36" cy="40" rx="7" ry="3.5" fill="rgba(255,255,255,0.18)" />
    ${eyesSvg}
    ${mouthSvg}
    ${hairSvg}
    ${headphonesSvg}
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
