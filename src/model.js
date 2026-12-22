// Calculs sur les enregistrements : aucune dépendance au navigateur.

export const BACKUP_VERSION = 1;
const NUMERIC = ['maxSpeed', 'distDown', 'timeDown', 'distUp', 'timeUp', 'distTotal', 'timeTotal',
  'timePause', 'altMax', 'altMin', 'vertDown', 'vertUp', 'vertTotal'];

// L'heure de début identifie un enregistrement. Un partage fait en cours de journée est
// remplacé par un partage ultérieur, plus long ; jamais l'inverse.
export function mergeSessions(existing, incoming) {
  const map = new Map(existing.map((s) => [s.start, s]));
  const result = { added: 0, updated: 0, ignored: 0 };
  for (const s of incoming) {
    const old = map.get(s.start);
    if (!old) { map.set(s.start, s); result.added++; }
    else if (s.timeTotal > old.timeTotal) { map.set(s.start, s); result.updated++; }
    else result.ignored++;
  }
  const sessions = [...map.values()].sort((a, b) => a.start.localeCompare(b.start));
  return { sessions, ...result };
}

export function seasonOf(date) {
  const [y, m] = date.split('-').map(Number);
  const first = m >= 9 ? y : y - 1;
  return `${first}-${first + 1}`;
}

const known = (list, key) => list.map((x) => x[key]).filter((v) => v !== null && v !== undefined);
const sum = (list, key) => {
  const v = known(list, key);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) * 10) / 10 : null;
};
const max = (list, key) => { const v = known(list, key); return v.length ? Math.max(...v) : null; };
const min = (list, key) => { const v = known(list, key); return v.length ? Math.min(...v) : null; };

function aggregate(list) {
  const out = {};
  for (const k of NUMERIC) out[k] = sum(list, k);
  out.maxSpeed = max(list, 'maxSpeed');
  out.altMax = max(list, 'altMax');
  out.altMin = min(list, 'altMin');
  // Calculée ici, absente du texte. Sous 1 km, l'arrondi à 0,1 km la rendrait fausse.
  out.avgDown = out.distDown >= 1 && out.timeDown > 0 ? (out.distDown / out.timeDown) * 3600 : null;
  return out;
}

export function groupDays(sessions, places = {}) {
  const byDate = new Map();
  for (const s of sessions) {
    const date = s.start.slice(0, 10);
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(s);
  }
  return [...byDate].map(([date, list]) => ({
    date, season: seasonOf(date), place: places[date] || '', sessions: list, ...aggregate(list),
  })).sort((a, b) => a.date.localeCompare(b.date));
}

export const totals = (days) => ({ days: days.length, ...aggregate(days) });

export function bySeason(days) {
  return [...new Set(days.map((d) => d.season))].sort().reverse()
    .map((season) => ({ season, ...totals(days.filter((d) => d.season === season)) }));
}

export function records(days) {
  const best = (key) => days.reduce((b, d) => (d[key] > (b ? b[key] : 0) ? d : b), null);
  return ['maxSpeed', 'distDown', 'vertDown', 'altMax'].map((key) => ({ key, day: best(key) })).filter((r) => r.day);
}

export function toCSV(days) {
  const cols = [
    ['Début', (s) => s.start.replace('T', ' ')], ['Station', (s, d) => d.place],
    ['Vitesse max (km/h)', 'maxSpeed'], ['Distance descentes (km)', 'distDown'],
    ['Distance remontées (km)', 'distUp'], ['Distance totale (km)', 'distTotal'],
    ['Temps descentes (s)', 'timeDown'], ['Temps remontées (s)', 'timeUp'],
    ['Temps pause (s)', 'timePause'], ['Temps total (s)', 'timeTotal'],
    ['Altitude max (m)', 'altMax'], ['Altitude min (m)', 'altMin'],
    ['Dénivelé descentes (m)', 'vertDown'], ['Dénivelé remontées (m)', 'vertUp'],
  ];
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return String(v).replace('.', ',');
    // Un tableur exécuterait un texte commençant par =, +, - ou @.
    const t = /^[=+\-@\t]/.test(v) ? `'${v}` : v;
    return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const rows = days.flatMap((d) => d.sessions.map((s) =>
    cols.map(([, get]) => cell(typeof get === 'string' ? s[get] : get(s, d))).join(';')));
  // BOM et point-virgule : ouverture directe dans Excel en français.
  return '\ufeff' + [cols.map(([n]) => n).join(';'), ...rows].join('\r\n') + '\r\n';
}

export const toBackup = (state) => JSON.stringify({
  app: 'ski-history', version: BACKUP_VERSION, sessions: state.sessions, places: state.places,
}, null, 2);

export function fromBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (data?.app !== 'ski-history' || data.version !== BACKUP_VERSION || !Array.isArray(data.sessions)) return null;
  const sessions = [];
  for (const s of data.sessions) {
    if (typeof s?.start !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s.start)) continue;
    const clean = { start: s.start };
    for (const k of NUMERIC) clean[k] = Number.isFinite(s[k]) ? s[k] : null;
    if (clean.timeTotal === null || clean.distTotal === null) continue;
    if (s.vertFixed === true) clean.vertFixed = true;
    clean.missing = NUMERIC.filter((k) => clean[k] === null);
    clean.raw = typeof s.raw === 'string' ? s.raw : '';
    sessions.push(clean);
  }
  const places = Object.fromEntries(Object.entries(data.places || {})
    .filter(([d, p]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && typeof p === 'string'));
  return { sessions, places, skipped: data.sessions.length - sessions.length };
}
