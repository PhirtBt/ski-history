// Lit le texte produit par le bouton « Partager » d'EXA Ski Tracker (Android, français).
// Un même texte peut contenir plusieurs enregistrements collés à la suite.

const MONTHS = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'];
const SPACES = /[\u00a0\u2007\u2009\u202f]/g;

const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function parseNumber(s) {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function parseDuration(s) {
  const p = s.split(':').map(Number);
  return p.length === 3 && p.every(Number.isFinite) ? p[0] * 3600 + p[1] * 60 + p[2] : null;
}

// Date locale, sans fuseau : c'est l'heure affichée par Ski Tracker.
const DATE = /(\d{1,2})\s+([a-z]+)\.?\s+(\d{4}),?\s+(\d{1,2}):(\d{2}):(\d{2})/;

export function parseDate(line) {
  const m = plain(line).match(DATE);
  if (!m) return null;
  const month = MONTHS.findIndex((x) => m[2].startsWith(x)) + 1;
  const day = Number(m[1]);
  const [h, min, s] = [m[4], m[5], m[6]].map(Number);
  if (!month || day < 1 || day > new Date(Number(m[3]), month, 0).getDate()) return null;
  if (h > 23 || min > 59 || s > 59) return null;
  const two = (n) => String(n).padStart(2, '0');
  return `${m[3]}-${two(month)}-${two(day)}T${two(h)}:${two(min)}:${two(s)}`;
}

const NUM = '(-?\\d[\\d ]*(?:[.,]\\d+)?)';
const field = (label, unit) => new RegExp(`^${label}\\s*:?\\s*${NUM}\\s*${unit}\\b`);
const time = (label) => new RegExp(`^${label}\\s*:?\\s*(\\d+:\\d{2}:\\d{2})`);

const FIELDS = [
  ['maxSpeed', field('vitesse max', 'km/h'), parseNumber],
  ['distDown', field('distance de descentes?', 'km'), parseNumber],
  ['timeDown', time('temps de descentes?'), parseDuration],
  ['distUp', field('distance de remontees?', 'km'), parseNumber],
  ['timeUp', time('temps de remontees?'), parseDuration],
  ['distTotal', field('distance totale?', 'km'), parseNumber],
  ['timeTotal', time('temps total'), parseDuration],
  // « Y complis le pause » : coquille de Ski Tracker, on accepte aussi la forme correcte.
  ['timePause', time('y compl?r?is l[ae]s? pauses?'), parseDuration],
  ['altMax', field('altitude max', 'm'), parseNumber],
  ['altMin', field('altitude min', 'm'), parseNumber],
];
const VERTICAL = [
  ['vertDown', field('descentes?', 'm'), parseNumber],
  ['vertUp', field('remontees?', 'm'), parseNumber],
  ['vertTotal', field('total', 'm'), parseNumber],
];
const ALL = [...FIELDS, ...VERTICAL].map(([k]) => k);

// Ski Tracker range parfois tout le dénivelé dans la mauvaise colonne : une remontée
// sans aucune descente sort avec « Descentes 181 m, Remontées 0 m ». On ne corrige que
// les cas certains, où un seul des deux sens a duré plus de zéro seconde.
export function fixVertical(s) {
  const onlyUp = s.timeUp > 0 && s.timeDown === 0 && s.distDown === 0;
  const onlyDown = s.timeDown > 0 && s.timeUp === 0 && s.distUp === 0;
  const swapped = (onlyUp && s.vertDown > 0 && s.vertUp === 0) || (onlyDown && s.vertUp > 0 && s.vertDown === 0);
  return swapped ? { ...s, vertDown: s.vertUp, vertUp: s.vertDown, vertFixed: true } : s;
}

function parseBlock(start, lines) {
  const s = { start };
  let vertical = false;
  for (const raw of lines) {
    const line = plain(raw).trim();
    if (/^(vertical distance|denivele|distance verticale)/.test(line)) { vertical = true; continue; }
    for (const [key, re, convert] of vertical ? VERTICAL : FIELDS) {
      const m = line.match(re);
      if (m && s[key] === undefined) { s[key] = convert(m[1]); break; }
    }
  }
  const missing = ALL.filter((k) => s[k] === undefined || s[k] === null);
  for (const k of missing) s[k] = null;
  return { session: fixVertical(s), missing };
}

// Un en-tête est une ligne datée qui ne porte pas déjà un champ connu.
export function parseShareText(text) {
  const lines = text.replace(SPACES, ' ').split(/\r?\n/);
  const blocks = [];
  for (const line of lines) {
    const start = parseDate(line);
    if (start) blocks.push({ start, title: line.trim(), lines: [] });
    else if (blocks.length) blocks[blocks.length - 1].lines.push(line);
  }
  const sessions = [];
  const errors = [];
  if (!blocks.length && text.trim()) {
    errors.push('Aucune date reconnue. Le texte doit commencer par « Mes données de l’application EXA Ski Tracker ».');
  }
  for (const b of blocks) {
    const { session, missing } = parseBlock(b.start, b.lines);
    // Sans distance ni durée, mieux vaut refuser que stocker une journée vide.
    if (session.distTotal === null || session.timeTotal === null) {
      errors.push(`${b.title.slice(-80)} : distance ou temps total introuvable, enregistrement ignoré.`);
      continue;
    }
    sessions.push({ ...session, missing, raw: [b.title, ...b.lines].join('\n').trim() });
  }
  return { sessions, errors };
}
