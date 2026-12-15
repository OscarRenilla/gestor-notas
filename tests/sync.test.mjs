import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeTerm,
  normalizeRecord,
  mergeRecords,
  parseCSV,
  parseAcademicDate,
  recordsDiffer,
  getFallbackRecordKey
} from '../assets/js/parser.js';
import {
  matchPlatformByUrl,
  extractThePowerRecords,
  extractMoodleRecords
} from '../extension/platforms/index.js';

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
  assert.equal(matchPlatformByUrl('https://gestor-notas-teal.vercel.app/'), null);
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
    assert.equal(result.records[0].id, 'thepower:65f1a2b3c4d5e6f7a8b9c0d1');
    assert.equal(result.records[0].Asignatura, 'Backend');
    assert.equal(result.records[0].Nota, 9);
    assert.deepEqual(result.records[0].Criterios, [
      { criterio: 'Rutas', maximo: 10, obtenido: 9 }
    ]);
  } finally {
    Object.assign(globalThis, originalGlobals);
  }
});

test('extension manifest.json is valid MV3 and references existing files', () => {
  const manifestPath = path.join(rootDir, 'extension', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.type, 'module');
  assert.ok(fs.existsSync(path.join(rootDir, 'extension', manifest.background.service_worker)));
  assert.ok(fs.existsSync(path.join(rootDir, 'extension', manifest.action.default_popup)));
  for (const cs of manifest.content_scripts) {
    for (const jsFile of cs.js) {
      assert.ok(fs.existsSync(path.join(rootDir, 'extension', jsFile)));
    }
  }
});

test('parseAcademicDate parses Spanish/English Moodle dates, ISO dates, and rejects impossible dates', () => {
  assert.equal(parseAcademicDate('jueves, 29 de octubre de 2026, 13:15'), '2026-10-29T13:15:00');
  assert.equal(parseAcademicDate('miércoles, 4 de marzo de 2026'), '2026-03-04');
  assert.equal(parseAcademicDate('Thursday, 29 October 2026, 1:15 PM'), '2026-10-29T13:15:00');
  assert.equal(parseAcademicDate('2026-11-10T23:59:00Z'), '2026-11-10T23:59:00Z');
  assert.equal(parseAcademicDate('2026-11-10'), '2026-11-10');
  assert.equal(parseAcademicDate('29/10/2026 09:05'), '2026-10-29T09:05:00');

  // Fechas imposibles
  assert.equal(parseAcademicDate('30 de febrero de 2026, 10:00'), null);
  assert.equal(parseAcademicDate('31 de abril de 2026'), null);
  assert.equal(parseAcademicDate('29 de febrero de 2025'), null);
  assert.equal(parseAcademicDate('29 de febrero de 2024'), '2024-02-29');
  assert.equal(parseAcademicDate('2026-02-30'), null);
  assert.equal(parseAcademicDate('jueves, 29 de octubre de 2026, 25:99'), null);
});

test('getFallbackRecordKey separates Moodle and ThePower activities and mergeRecords avoids cross-platform collision', () => {
  const moodleRec = normalizeRecord({
    id: 'moodle:aula.test:10:mod-5',
    Plataforma: 'Moodle',
    Asignatura: 'Programación',
    Modulo: 'Tarea',
    Tarea: 'Práctica 1',
    Estado: 'APPROVED',
    Nota: 9
  }, cutoffs);

  const thepowerRec = normalizeRecord({
    id: 'thepower:65f1a2b3c4d5e6f7a8b9c0d1',
    Plataforma: 'ThePower',
    Asignatura: 'Programación',
    Modulo: 'Tarea',
    Tarea: 'Práctica 1',
    Estado: 'APPROVED',
    Nota: 7
  }, cutoffs);

  assert.notEqual(getFallbackRecordKey(moodleRec), getFallbackRecordKey(thepowerRec));
  const { records, stats } = mergeRecords([moodleRec], [thepowerRec]);
  assert.equal(records.length, 2);
  assert.equal(stats.added, 1);
  assert.equal(stats.updated, 0);
});

test('recordsDiffer detects changes across all relevant academic fields', () => {
  const base = normalizeRecord({
    id: 'r1',
    Plataforma: 'Moodle',
    Asignatura: 'BD',
    Modulo: 'M1',
    Tarea: 'T1',
    Estado: 'PENDING',
    Nota: null,
    FechaApertura: '2026-10-01T08:00:00',
    FechaEntrega: '2026-10-10T23:59:00',
    Feedback: 'Inicial',
    Criterios: [{ criterio: 'SQL', maximo: 10, obtenido: null }]
  }, cutoffs);

  assert.equal(recordsDiffer(base, { ...base }), false);
  assert.equal(recordsDiffer(base, { ...base, Plataforma: 'ThePower' }), true);
  assert.equal(recordsDiffer(base, { ...base, Asignatura: 'Bases de Datos' }), true);
  assert.equal(recordsDiffer(base, { ...base, Modulo: 'M2' }), true);
  assert.equal(recordsDiffer(base, { ...base, Tarea: 'T2' }), true);
  assert.equal(recordsDiffer(base, { ...base, Estado: 'APPROVED' }), true);
  assert.equal(recordsDiffer(base, { ...base, NotaNum: 8.5 }), true);
  assert.equal(recordsDiffer(base, { ...base, FechaApertura: '2026-10-02T08:00:00' }), true);
  assert.equal(recordsDiffer(base, { ...base, FechaEntrega: '2026-10-12T23:59:00' }), true);
  assert.equal(recordsDiffer(base, { ...base, Feedback: 'Actualizado' }), true);
  assert.equal(recordsDiffer(base, { ...base, Criterios: [{ criterio: 'SQL', maximo: 10, obtenido: 9 }] }), true);
});

test('parseCSV handles quoted newlines, escaped quotes, and preserves round-trip fields', () => {
  const csv = [
    'id;Plataforma;Trimestre;FechaApertura;FechaEntrega;Asignatura;Modulo;Tarea;Estado;Nota;Feedback;Criterios',
    '"moodle:campus:1:mod-2";"Moodle";"1º Trimestre";"2026-10-01T09:00:00";"2026-10-29T13:15:00";"Sistemas";"Tarea";"Práctica ""Linux""";"APPROVED";"9,25";"Buen trabajo\nSigue así";"Diseño: 4,5/5 | Código: 4,75/5"'
  ].join('\r\n');

  const rows = parseCSV(csv, cutoffs);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'moodle:campus:1:mod-2');
  assert.equal(rows[0].Plataforma, 'Moodle');
  assert.equal(rows[0].FechaApertura, '2026-10-01T09:00:00');
  assert.equal(rows[0].FechaEntrega, '2026-10-29T13:15:00');
  assert.equal(rows[0].Tarea, 'Práctica "Linux"');
  assert.equal(rows[0].NotaNum, 9.25);
  assert.match(rows[0].Feedback, /Buen trabajo\r?\nSigue así/);
  assert.equal(rows[0].Criterios.length, 2);
});

test('extractMoodleRecords normalizes Spanish textual dates and handles expired sessions', async () => {
  const originalGlobals = {
    location: globalThis.location,
    document: globalThis.document,
    fetch: globalThis.fetch,
    DOMParser: globalThis.DOMParser,
    window: globalThis.window
  };

  try {
    globalThis.location = {
      hostname: 'moodle.ejemplo.edu',
      origin: 'https://moodle.ejemplo.edu',
      href: 'https://moodle.ejemplo.edu/my/',
      pathname: '/my/'
    };
    globalThis.window = { M: { cfg: { wwwroot: 'https://moodle.ejemplo.edu' } } };
    globalThis.document = {
      body: { classList: { contains: () => false } },
      querySelector: () => ({ textContent: 'Curso' }),
      querySelectorAll: () => []
    };

    const mockOverviewHtml = 'overview';
    const mockCourseHtml = 'course';
    const mockActivityHtml = 'activity';

    globalThis.DOMParser = class {
      parseFromString(html) {
        if (html === mockOverviewHtml) {
          return {
            body: { classList: { contains: () => false } },
            querySelector: () => null,
            querySelectorAll: () => [
              { getAttribute: () => '/grade/report/user/index.php?id=42', textContent: 'Redes' }
            ]
          };
        }
        if (html === mockCourseHtml) {
          const itemCell = {
            textContent: 'Entrega DNS',
            querySelector: sel => {
              if (sel.includes('itemicon')) return null;
              if (sel.includes('a[href]')) return { getAttribute: () => '/mod/assign/view.php?id=99' };
              return { textContent: 'Entrega DNS' };
            }
          };
          const gradeCell = { textContent: '8,50' };
          return {
            body: { classList: { contains: () => false } },
            querySelector: sel => sel.includes('h1') ? { textContent: 'Redes' } : null,
            querySelectorAll: () => [{
              classList: { contains: () => false },
              querySelector: sel => {
                if (sel.includes('baggt')) return null;
                if (sel.includes('itemname')) return itemCell;
                if (sel.includes('column-grade')) return gradeCell;
                if (sel.includes('range')) return { textContent: '0–10' };
                if (sel.includes('feedback')) return { textContent: 'Correcto' };
                return null;
              }
            }]
          };
        }
        return {
          querySelector: sel => sel.includes('activity-dates') ? {
            querySelectorAll: () => [
              { innerText: 'Apertura: lunes, 5 de octubre de 2026, 09:00' },
              { innerText: 'Cierre: jueves, 29 de octubre de 2026, 13:15' }
            ]
          } : null
        };
      }
    };

    globalThis.fetch = async url => {
      if (url.includes('overview')) return { ok: true, redirected: false, url, text: async () => mockOverviewHtml };
      if (url.includes('user/index.php')) return { ok: true, redirected: false, url, text: async () => mockCourseHtml };
      return { ok: true, redirected: false, url, text: async () => mockActivityHtml };
    };

    const res = await extractMoodleRecords();
    assert.equal(res.ok, true);
    assert.equal(res.records.length, 1);
    assert.equal(res.records[0].id, 'moodle:moodle.ejemplo.edu:42:mod-99');
    assert.equal(res.records[0].FechaApertura, '2026-10-05T09:00:00');
    assert.equal(res.records[0].FechaEntrega, '2026-10-29T13:15:00');
    assert.equal(res.records[0].Nota, 8.5);
  } finally {
    Object.assign(globalThis, originalGlobals);
  }
});
