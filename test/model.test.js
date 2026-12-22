import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShareText } from '../src/parser.js';
import { mergeSessions, seasonOf, groupDays, totals, bySeason, records, toCSV, toBackup, fromBackup } from '../src/model.js';
import { share, onlyLift } from './fixture.js';

const parse = (...a) => parseShareText(a.join('\n')).sessions;

test('réimporter ne crée pas de doublon', () => {
  const first = mergeSessions([], parse(share()));
  const again = mergeSessions(first.sessions, parse(share()));
  assert.deepEqual([again.sessions.length, again.added, again.ignored], [1, 0, 1]);
});

test('un partage plus long remplace le partage fait en cours de journée, jamais l’inverse', () => {
  const early = parse(share({ total: '1:00:00' }));
  const late = parse(share({ total: '5:00:00' }));
  assert.equal(mergeSessions(early, late).sessions[0].timeTotal, 18000);
  assert.equal(mergeSessions(early, late).updated, 1);
  assert.equal(mergeSessions(late, early).sessions[0].timeTotal, 18000);
});

test('une saison va de septembre à août', () => {
  assert.equal(seasonOf('2025-12-31'), '2025-2026');
  assert.equal(seasonOf('2026-01-01'), '2025-2026');
  assert.equal(seasonOf('2026-08-31'), '2025-2026');
  assert.equal(seasonOf('2026-09-01'), '2026-2027');
});

test('deux enregistrements du même jour forment une seule journée', () => {
  const days = groupDays(parse(share(), share({ date: '10 janv. 2026 14:00:00', speed: '70,1' })));
  assert.equal(days.length, 1);
  assert.deepEqual([days[0].distDown, days[0].maxSpeed, days[0].altMax], [42.6, 70.1, 2450]);
});

test('totaux, saisons et records', () => {
  const days = groupDays(parse(share(), share({ date: '20 déc. 2024 09:00:00', speed: '80,0' })));
  assert.equal(totals(days).distDown, 42.6);
  assert.deepEqual(bySeason(days).map((s) => s.season), ['2025-2026', '2024-2025']);
  assert.equal(records(days).find((r) => r.key === 'maxSpeed').day.date, '2024-12-20');
});

test('la moyenne n’est pas calculée sur une distance trop courte', () => {
  assert.equal(groupDays(parse(onlyLift))[0].avgDown, null);
  assert.ok(Math.abs(groupDays(parse(share()))[0].avgDown - 19.66) < 0.01);
});

test('sauvegarde puis restauration à l’identique, fichiers étrangers refusés', () => {
  const state = { sessions: parse(share(), onlyLift), places: { '2026-01-10': 'Les Saisies' } };
  const back = fromBackup(toBackup(state));
  assert.deepEqual({ sessions: back.sessions, places: back.places }, state);
  assert.equal(fromBackup('{"a":1}'), null);
  assert.equal(fromBackup('pas du json'), null);
});

test('le CSV s’ouvre dans Excel et neutralise les formules', () => {
  const csv = toCSV(groupDays(parse(share()), { '2026-01-10': '=1+1;"x"' }));
  assert.ok(csv.startsWith('\ufeffDébut;Station;'));
  assert.ok(csv.includes('2026-01-10 09:12:30;"\'=1+1;""x""";62,4;21,3'));
});
