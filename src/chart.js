// Graphique d'une mesure, une place par journée. Altitude : un sommet par journée,
// de l'altitude minimale à la maximale. Autres mesures : barres depuis zéro.
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...children) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
};

export function ticks(lo, hi, count = 4) {
  const span = hi - lo || 1;
  const pow = 10 ** Math.floor(Math.log10(span / count));
  const step = [1, 2, 5, 10].map((x) => x * pow).find((s) => span / s <= count);
  const out = [];
  for (let i = Math.floor(lo / step); ; i++) {
    out.push(Number((i * step).toFixed(6)));
    if (i * step >= hi) return out;
  }
}

const dayLabel = (d, options) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...options });

export function drawChart(root, days, m, { longDate, num, openDay }) {
  const highs = days.map(m.high).filter((v) => v !== null);
  if (!highs.length) { root.textContent = 'Aucune valeur pour cette mesure.'; return; }
  const lows = m.peaks ? days.map((d) => m.low(d) ?? m.high(d)).filter((v) => v !== null) : [0];
  const scale = ticks(Math.min(...lows), Math.max(...highs));
  const lo = scale[0], hi = scale[scale.length - 1];
  // L'échelle est un dessin à part, pour rester visible quand les barres défilent.
  const H = 240, top = 12, bottom = 28, axisWidth = 52, room = root.clientWidth - axisWidth;
  const slot = Math.min(Math.max(room / days.length, 26), 160);
  const width = Math.max(room, slot * days.length);
  const y = (v) => top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom);
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;

  const chart = svg('svg', { width, height: H, role: 'group', 'aria-label': m.title });
  const axis = svg('svg', { width: axisWidth, height: H, 'aria-hidden': 'true' });
  for (const v of scale) {
    const label = svg('text', { x: axisWidth - 8, y: y(v) + 4, 'text-anchor': 'end' });
    label.textContent = num(v, Number.isInteger(v) ? 0 : 1);
    chart.append(svg('line', { class: 'grid', x1: 0, x2: width, y1: y(v), y2: y(v) }));
    axis.append(label);
  }
  const every = Math.ceil(56 / slot);
  days.forEach((d, i) => {
    const x = i * slot, mid = x + slot / 2;
    const g = svg('g', { class: 'slot', tabindex: 0, role: 'button', 'aria-label': `${longDate(d.date)} : ${m.text(d)}` },
      svg('rect', { x, y: top, width: slot, height: H - top - bottom, fill: 'transparent' }));
    const high = m.high(d);
    if (high !== null) {
      const a = y(high), b = y(m.peaks ? m.low(d) ?? high : 0);
      if (m.peaks) {
        const h = slot / 2 - 1;
        g.append(svg('path', { class: 'mark', d: `M${mid - h} ${b}L${mid} ${Math.min(a, b - 2)}L${mid + h} ${b}Z` }));
      } else if (high > 0) {
        const w = Math.min(24, slot - 4) / 2, r = Math.min(4, b - a);
        g.append(svg('path', { class: 'mark', d: `M${mid - w} ${b}V${a + r}Q${mid - w} ${a} ${mid - w + r} ${a}H${mid + w - r}Q${mid + w} ${a} ${mid + w} ${a + r}V${b}Z` }));
      }
    }
    const show = () => {
      const strong = document.createElement('strong');
      strong.textContent = m.text(d);
      tip.replaceChildren(strong, `${dayLabel(d.date, { year: 'numeric' })}${d.place ? `, ${d.place}` : ''}`);
      tip.hidden = false;
      const at = axisWidth + mid - scroll.scrollLeft - tip.offsetWidth / 2;
      tip.style.left = `${Math.max(0, Math.min(at, root.clientWidth - tip.offsetWidth))}px`;
    };
    const hide = () => { tip.hidden = true; };
    g.addEventListener('pointerenter', show);
    g.addEventListener('pointerleave', hide);
    g.addEventListener('focus', show);
    g.addEventListener('blur', hide);
    g.addEventListener('click', () => openDay(d.date));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDay(d.date); } });
    chart.append(g);
    // Compté depuis la dernière journée, la plus consultée ; bords recalés pour ne rien couper.
    if ((days.length - 1 - i) % every === 0) {
      const x0 = Math.min(Math.max(mid, 26), width - 26);
      const label = svg('text', { x: x0, y: H - 8, 'text-anchor': 'middle' });
      label.textContent = dayLabel(d.date);
      chart.append(label);
    }
  });
  const scroll = document.createElement('div');
  scroll.className = 'scroll';
  scroll.append(chart);
  const caption = document.createElement('p');
  caption.className = 'note';
  caption.textContent = `${m.title}${m.peaks || m.label === 'Dénivelé' ? ', en mètres' : m.label === 'Distance' ? ', en kilomètres' : ', en km/h'}`;
  const frame = document.createElement('div');
  frame.className = 'frame';
  frame.append(axis, scroll);
  root.replaceChildren(caption, frame, tip);
  scroll.scrollLeft = scroll.scrollWidth;
}
