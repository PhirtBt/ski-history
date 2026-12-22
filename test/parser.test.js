import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShareText, parseDate } from '../src/parser.js';
import { share, onlyLift } from './fixture.js';

test('lit tous les champs d’un partage', () => {
  const { sessions: [s], errors } = parseShareText(share());
  assert.deepEqual(errors, []);
  const { raw, ...rest } = s;
  assert.deepEqual(rest, {
    start: '2026-01-10T09:12:30', maxSpeed: 62.4, distDown: 21.3, timeDown: 3900, distUp: 14.2,
    timeUp: 6010, distTotal: 35.5, timeTotal: 16215, timePause: 6305, altMax: 2450, altMin: 1300,
    vertDown: 5120, vertUp: 5080, vertTotal: 10200, missing: [],
  });
  assert.match(raw, /Vitesse max/);
});

test('reconnaît les douze mois abrégés et refuse les dates impossibles', () => {
  const months = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  months.forEach((m, i) => assert.equal(parseDate(`x, 5 ${m} 2025 08:01:02`), `2025-${String(i + 1).padStart(2, '0')}-05T08:01:02`));
  assert.equal(parseDate('31 févr. 2026 10:00:00'), null);
  assert.equal(parseDate('5 mars 2026 25:00:00'), null);
});

test('lit plusieurs partages collés à la suite', () => {
  const { sessions } = parseShareText(`${share()}\n\n${onlyLift}`);
  assert.deepEqual(sessions.map((s) => s.start), ['2026-01-10T09:12:30', '2026-02-03T10:00:00']);
});

test('remet le dénivelé dans le bon sens quand il n’y a eu que de la remontée', () => {
  const { sessions: [s] } = parseShareText(onlyLift);
  assert.deepEqual([s.vertDown, s.vertUp, s.vertFixed], [0, 195, true]);
  assert.equal(parseShareText(share()).sessions[0].vertFixed, undefined);
});

test('un bloc illisible n’empêche pas de lire les autres', () => {
  const { sessions, errors } = parseShareText(`Ski Tracker, 1 mars 2026 10:00:00\nrien ici\n${share()}`);
  assert.equal(sessions.length, 1);
  assert.equal(errors.length, 1);
});

test('signale un texte sans rapport, et ne convertit pas des miles en km', () => {
  assert.equal(parseShareText('bonjour').errors.length, 1);
  assert.equal(parseShareText(share().replace(/ km\b(?!\/)/g, ' mi')).sessions.length, 0);
});

test('un champ absent vaut null, pas zéro', () => {
  const { sessions: [s] } = parseShareText(share().replace(/Altitude max.*\n/, ''));
  assert.equal(s.altMax, null);
  assert.deepEqual(s.missing, ['altMax']);
});
