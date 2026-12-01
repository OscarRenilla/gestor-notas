import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeTerm, normalizeRecord, mergeRecords, parseCSV } from '../parser.js';
import { matchPlatformByUrl, extractThePowerRecords } from '../extension/platforms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const cutoffs = { t1: '2026-11-23', t2: '2027-02-19', t3: '2027-06-18' };

test('normalizeRecord preserves id and parses Spanish decimal strings', () => {
  const rec = normalizeRecord(
    {
      id: 'abc123def456abc123def456',
      Asignatura: 'Desarrollo Web',
      Modulo: 'UD1',
      Tarea: 'Práctica 1',
      Estado: 'APPROVED',
      Nota: '8,75',
      FechaEntrega: '2026-10-15T12:00:00.000Z',
      Feedback: 'Buen trabajo',
      Criterios: [{ criterio: 'Código', maximo: 10, obtenido: 8.75 }]
    },
    cutoffs
  );

  assert.equal(rec.id, 'abc123def456abc123def456');
  assert.equal(rec.NotaNum, 8.75);
  assert.equal(rec.Trimestre, '1º Trimestre');
  assert.equal(rec.Criterios.length, 1);
});

test('computeTerm assigns terms according to cutoff dates', () => {
  assert.equal(computeTerm('2026-11-23T10:00:00Z', cutoffs), '1º Trimestre');
  assert.equal(computeTerm('2026-12-01T10:00:00Z', cutoffs), '2º Trimestre');
  assert.equal(computeTerm('2027-03-10T10:00:00Z', cutoffs), '3º Trimestre');
  assert.equal(computeTerm('2027-07-01T10:00:00Z', cutoffs), 'Fuera de curso');
  assert.equal(computeTerm(null, cutoffs), 'Sin fecha');
});

test('mergeRecords updates existing grades by id, upgrades fallback CSV rows, and adds new deliverables', () => {
  const existing = [
    normalizeRecord({
      id: '65f1a2b3c4d5e6f7a8b9c0d1',
      Asignatura: 'Bases de Datos',
      Modulo: 'M1',
      Tarea: 'SQL Básico',
      Estado: 'PENDING',
      Nota: null,
      FechaEntrega: '2026-10-01T10:00:00Z'
    }, cutoffs),
    normalizeRecord({
      Asignatura: 'Sistemas',
      Modulo: 'M2',
      Tarea: 'Bash Script',
      Estado: 'SUBMITTED',
      Nota: null,
      FechaEntrega: '2026-10-05T10:00:00Z'
    }, cutoffs)
  ];

  const incoming = [
    normalizeRecord({
      id: '65f1a2b3c4d5e6f7a8b9c0d1',
      Asignatura: 'Bases de Datos',
      Modulo: 'M1',
      Tarea: 'SQL Básico',
      Estado: 'APPROVED',
      Nota: 9.2,
      FechaEntrega: '2026-10-01T10:00:00Z',
      Feedback: 'Excelente'
    }, cutoffs),
    normalizeRecord({
      id: '65f1a2b3c4d5e6f7a8b9c0d2',
      Asignatura: 'Sistemas',
      Modulo: 'M2',
      Tarea: 'Bash Script',
      Estado: 'APPROVED',
      Nota: 8.0,
      FechaEntrega: '2026-10-05T10:00:00Z'
    }, cutoffs),
    normalizeRecord({
      id: '65f1a2b3c4d5e6f7a8b9c0d3',
      Asignatura: 'Programación',
      Modulo: 'M1',
      Tarea: 'POO',
      Estado: 'PENDING',
      Nota: null,
      FechaEntrega: '2026-12-01T10:00:00Z'
    }, cutoffs)
  ];

  const { records, stats } = mergeRecords(existing, incoming);
  assert.equal(stats.total, 3);
  assert.equal(stats.added, 1);
  assert.equal(stats.updated, 2);
  assert.equal(stats.unchanged, 0);
  assert.equal(records[0].NotaNum, 9.2);
  assert.equal(records[1].id, '65f1a2b3c4d5e6f7a8b9c0d2');
  assert.equal(records[2].Trimestre, '2º Trimestre');
});

test('parseCSV parses semicolon-delimited exported rows', () => {
  const csv = [
    'Trimestre;FechaEntrega;Asignatura;Modulo;Tarea;Estado;Nota',
    '"1º Trimestre";"2026-10-10";"Programación";"UD1";"Bucles";"APPROVED";"9,5"'
  ].join('\n');

  const rows = parseCSV(csv, cutoffs);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].Asignatura, 'Programación');
  assert.equal(rows[0].NotaNum, 9.5);
});

test('matchPlatformByUrl detects ThePower domains and ignores unrelated URLs', () => {
  assert.equal(matchPlatformByUrl('https://app.thepowermba.com/challenges')?.id, 'thepower');
  assert.equal(matchPlatformByUrl('https://thepowermba.com/')?.id, 'thepower');
  assert.equal(matchPlatformByUrl('https://evilthepowermba.com/'), null);
  assert.equal(matchPlatformByUrl('chrome://extensions/'), null);
  assert.equal(matchPlatformByUrl('https://oscarrenilla.github.io/gestor-notas/'), null);
});

test('extractThePowerRecords returns structured records in mocked DOM environment', async () => {
  const originalGlobals = {
    location: globalThis.location,
    localStorage: globalThis.localStorage,
    document: globalThis.document,
    fetch: globalThis.fetch
  };

  try {
    globalThis.location = { hostname: 'app.thepowermba.com' };
    globalThis.localStorage = {
      token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature',
      getItem(k) { return this[k] || null; }
    };
    globalThis.document = {
      querySelectorAll() {
        return [
          { href: 'https://app.thepowermba.com/challenge/65f1a2b3c4d5e6f7a8b9c0d1' },
          { href: 'https://app.thepowermba.com/challenge/65f1a2b3c4d5e6f7a8b9c0d1' }
        ];
      }
    };
    globalThis.fetch = async () => ({
      ok: true,
      async json() {
        return {
          title: 'Reto API REST',
          promotion: { title: 'Backend' },
          module: { name: 'Node' },
          availableDates: { endDate: '2026-11-10T23:59:00Z' },
          evaluationCriteria: [{ _id: 'c1', criteria: 'Rutas', score: 10 }],
          deliverable: {
            status: 'APPROVED',
            score: '9.0',
            feedback: 'Muy limpio',
            scoreByCriteria: [{ _id: 'c1', score: 9 }]
          }
        };
      }
    });

    const result = await extractThePowerRecords();
    assert.equal(result.ok, true);
    assert.equal(result.records.length, 1);
    assert.equal(result.records[0].id, '65f1a2b3c4d5e6f7a8b9c0d1');
    assert.equal(result.records[0].Asignatura, 'Backend');
    assert.equal(result.records[0].Nota, 9);
    assert.deepEqual(result.records[0].Criterios, [
      { criterio: 'Rutas', maximo: 10, obtenido: 9 }
    ]);
  } finally {
    Object.assign(globalThis, originalGlobals);
  }
});

test('extension manifest.json is valid MV3 with minimal permissions and existing icons', () => {
  const manifestPath = path.join(rootDir, 'extension', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.type, 'module');
  assert.deepEqual(manifest.permissions, ['scripting', 'storage']);
  assert.ok(fs.existsSync(path.join(rootDir, 'extension', manifest.background.service_worker)));
  assert.ok(fs.existsSync(path.join(rootDir, 'extension', manifest.action.default_popup)));

  const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  for (const iconRel of Object.values(manifest.icons || {})) {
    const iconPath = path.join(rootDir, 'extension', iconRel);
    assert.ok(fs.existsSync(iconPath), `Missing icon: ${iconRel}`);
    const head = fs.readFileSync(iconPath).subarray(0, 8);
    assert.ok(head.equals(pngHeader), `Invalid PNG signature: ${iconRel}`);
  }

  for (const cs of manifest.content_scripts) {
    for (const jsFile of cs.js) {
      assert.ok(fs.existsSync(path.join(rootDir, 'extension', jsFile)));
    }
  }
});
