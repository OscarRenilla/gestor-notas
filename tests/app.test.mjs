import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { state, DEFAULT_TERM_CUTOFFS } from '../assets/js/state.js';
import {
  STORAGE_KEY,
  DATES_KEY,
  CALENDAR_EVENTS_KEY,
  CALENDAR_FILTERS_KEY,
  loadSavedRecords,
  saveRecords,
  loadTermCutoffs,
  saveTermCutoffs,
  loadCalendarEvents,
  saveCalendarEvents,
  loadCalendarFilters,
  saveCalendarFilters,
  normalizeCalendarEvent
} from '../assets/js/storage.js';
import { normalizeRecord, formatDateTime } from '../assets/js/parser.js';
import {
  getLocalDateKey,
  extractRecordDateKey,
  normalizeText
} from '../assets/js/calendar/calendar-utils.js';
import { matchesCalendarAcademicFilters, getCalendarEventsForDate, formatEventScheduleText } from '../assets/js/calendar/calendar-events.js';
import { setLanguage, getLanguage, t } from '../assets/js/i18n.js';
import { addNotification, markNotificationAsRead, deleteNotification } from '../assets/js/notifications.js';
import { renderCalendar } from '../assets/js/calendar/calendar-render.js';
import {
  changeCalendarPeriod,
  shiftMiniCalendarMonth,
  goToToday,
  setCalendarViewMode
} from '../assets/js/calendar/calendar-navigation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function createMockLocalStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    },
    setItem(key, value) {
      store[key] = String(value);
    },
    removeItem(key) {
      delete store[key];
    },
    clear() {
      for (const k of Object.keys(store)) delete store[k];
    }
  };
}

test('index.html references existing relative CSS and ES6 JS assets without leading slashes', () => {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const cssMatches = [...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"?]+)(?:\?[^"]*)?"/g)].map(m => m[1]);
  const jsMatches = [...html.matchAll(/<script\s+type="module"\s+src="([^"?]+)(?:\?[^"]*)?"/g)].map(m => m[1]);

  assert.deepEqual(cssMatches, [
    'assets/css/base.css',
    'assets/css/layout.css',
    'assets/css/components.css',
    'assets/css/dashboard.css',
    'assets/css/calendar.css',
    'assets/css/notifications.css'
  ]);
  assert.deepEqual(jsMatches, ['assets/js/app.js']);

  for (const relPath of [...cssMatches, ...jsMatches]) {
    assert.ok(!relPath.startsWith('/'), `Path must be relative for GitHub Pages: ${relPath}`);
    assert.ok(fs.existsSync(path.join(rootDir, relPath)), `Missing asset: ${relPath}`);
  }
});

test('CSS variables and both dark and light theme blocks exist in base.css', () => {
  const baseCss = fs.readFileSync(path.join(rootDir, 'assets/css/base.css'), 'utf8');
  assert.match(baseCss, /:root\s*\{/);
  assert.match(baseCss, /\[data-theme="light"\]\s*\{/);
  assert.match(baseCss, /--bg:/);
  assert.match(baseCss, /--surface:/);
  assert.match(baseCss, /--text:/);
  assert.match(baseCss, /--accent:/);
});

test('all JS modules under assets/js have valid ES6 syntax and no circular imports', () => {
  const jsRoot = path.join(rootDir, 'assets/js');
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) files.push(full);
    }
  }
  walk(jsRoot);

  const graph = new Map();
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const deps = [];
    for (const match of content.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const resolved = path.resolve(path.dirname(file), match[1]);
      assert.ok(fs.existsSync(resolved), `Broken import ${match[1]} in ${file}`);
      deps.push(resolved);
    }
    graph.set(file, deps);
  }

  // Detección de ciclos con DFS
  const visiting = new Set();
  const visited = new Set();
  function dfs(node) {
    if (visiting.has(node)) throw new Error(`Circular dependency detected at ${node}`);
    if (visited.has(node)) return;
    visiting.add(node);
    for (const dep of graph.get(node) || []) dfs(dep);
    visiting.delete(node);
    visited.add(node);
  }
  for (const file of files) dfs(file);
});

test('normalizeRecord preserves grades when re-normalizing persisted records with NotaNum', () => {
  const saved = {
    id: 'thepower:123',
    Asignatura: 'Sistemas',
    Modulo: 'UD2',
    Tarea: 'Práctica',
    Estado: 'APPROVED',
    NotaNum: 8.5,
    FechaEntrega: '2026-11-10T18:00:00Z'
  };

  const reloaded = normalizeRecord(saved, DEFAULT_TERM_CUTOFFS);
  assert.equal(reloaded.NotaNum, 8.5);
  assert.equal(reloaded.Trimestre, '1º Trimestre');
});

test('storage.js persists and restores records, term cutoffs, legacy calendar events and filters', () => {
  const originalLS = globalThis.localStorage;
  globalThis.localStorage = createMockLocalStorage();

  try {
    saveTermCutoffs({ t1: '2026-11-20', t2: '2027-02-15', t3: '2027-06-15' });
    const cutoffs = loadTermCutoffs();
    assert.equal(cutoffs.t1, '2026-11-20');

    const record = normalizeRecord({
      id: 'r1',
      Asignatura: 'Programación',
      Modulo: 'M1',
      Tarea: 'Reto 1',
      Estado: 'APPROVED',
      Nota: 9.25,
      FechaEntrega: '2026-10-12T10:30:00Z'
    }, cutoffs);

    saveRecords([record], 'TestSource', '12/10/2026');
    const loaded = loadSavedRecords(cutoffs);
    assert.equal(loaded.sourceName, 'TestSource');
    assert.equal(loaded.records.length, 1);
    assert.equal(loaded.records[0].NotaNum, 9.25);

    // Simular evento antiguo sin id ni description y con tipo desconocido
    globalThis.localStorage.setItem(
      CALENDAR_EVENTS_KEY,
      JSON.stringify([
        { title: 'Evento antiguo', date: '2026-11-15' },
        { id: 'ev-2', title: 'Examen Final', date: '2026-11-18', type: 'examen', description: 'Tema 1-4' }
      ])
    );

    const events = loadCalendarEvents();
    assert.equal(events.length, 2);
    assert.ok(events[0].id);
    assert.equal(events[0].type, 'personal');
    assert.equal(events[0].description, '');
    assert.equal(events[1].id, 'ev-2');

    saveCalendarEvents(events);
    assert.equal(JSON.parse(globalThis.localStorage.getItem(CALENDAR_EVENTS_KEY)).length, 2);

    saveCalendarFilters({ academico: true, examen: false, estudio: true, personal: true, recordatorio: false });
    const filters = loadCalendarFilters();
    assert.equal(filters.examen, false);
    assert.equal(filters.academico, true);
    assert.equal(filters.recordatorio, false);
    assert.equal(STORAGE_KEY, 'thepower_grades_data_v3');
    assert.equal(DATES_KEY, 'thepower_term_dates_v1');
    assert.equal(CALENDAR_FILTERS_KEY, 'aulink_calendar_filters_v1');
  } finally {
    globalThis.localStorage = originalLS;
  }
});

test('calendar utils & filtering match academic and manual events accurately', () => {
  const d = new Date(2026, 10, 15);
  assert.equal(getLocalDateKey(d), '2026-11-15');
  assert.equal(extractRecordDateKey('2026-11-15T23:59:00Z'), '2026-11-15');
  assert.equal(normalizeText('Programación Ágil'), 'programacion agil');
  assert.match(formatDateTime('2026-11-15T14:30:00'), /15\/11\/2026 · 14:30 h/);
  assert.equal(formatDateTime('2026-11-15'), '15/11/2026');

  state.allRecords = [
    normalizeRecord({
      id: 'a1',
      Asignatura: 'Acceso a Datos',
      Modulo: 'UD1',
      Tarea: 'Hibernate',
      Estado: 'APPROVED',
      Nota: 8.5,
      FechaEntrega: '2026-11-15T23:59:00Z'
    }, DEFAULT_TERM_CUTOFFS),
    normalizeRecord({
      id: 'a2',
      Asignatura: 'Sistemas',
      Modulo: 'UD2',
      Tarea: 'Docker',
      Estado: 'PENDING',
      Nota: null,
      FechaEntrega: '2026-11-15T23:59:00Z'
    }, DEFAULT_TERM_CUTOFFS)
  ];

  state.calendarEvents = [
    normalizeCalendarEvent({
      id: 'm1',
      title: 'Repaso Hibernate',
      date: '2026-11-15',
      type: 'estudio',
      description: 'Mapeos'
    })
  ];

  state.activeCalendarFilters = {
    academico: true,
    examen: true,
    estudio: true,
    personal: true,
    recordatorio: true
  };
  state.calendarAcademicFilters = { subject: 'Acceso a Datos', status: 'CALIFICADA', minGrade: '7', maxGrade: '10' };

  assert.equal(matchesCalendarAcademicFilters(state.allRecords[0]), true);
  assert.equal(matchesCalendarAcademicFilters(state.allRecords[1]), false);

  const dayEvents = getCalendarEventsForDate(new Date(2026, 10, 15));
  assert.equal(dayEvents.deliveries.length, 1);
  assert.equal(dayEvents.manualEvents.length, 1);
  assert.equal(dayEvents.total, 2);
});

function createMinimalDomEnvironment() {
  const elementsById = new Map();

  function makeElement(tagName = 'div') {
    const classes = new Set();
    const attrs = new Map();
    const listeners = new Map();
    const el = {
      tagName: tagName.toUpperCase(),
      children: [],
      textContent: '',
      value: '',
      title: '',
      type: '',
      style: {},
      dataset: {},
      className: '',
      classList: {
        add: (...names) => names.forEach(n => classes.add(n)),
        remove: (...names) => names.forEach(n => classes.delete(n)),
        contains: name => classes.has(name)
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: k => attrs.get(k) ?? null,
      addEventListener: (ev, fn) => {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      appendChild: child => {
        el.children.push(child);
        return child;
      },
      append: (...nodes) => {
        nodes.forEach(n => el.children.push(n));
      },
      querySelector: selector => {
        if (selector === '.calendar-event-count') {
          return el._countEl || (el._countEl = makeElement('span'));
        }
        if (selector === '.calendar-event-indicator') {
          return el._indicatorEl || (el._indicatorEl = makeElement('span'));
        }
        return null;
      },
      set innerHTML(val) {
        this._innerHTML = val;
        if (val === '') this.children = [];
      },
      get innerHTML() {
        return this._innerHTML || '';
      }
    };
    return el;
  }

  for (const id of ['calendarGrid', 'calendarMonth', 'miniCalendarGrid', 'miniCalendarMonth', 'calendarViewMode']) {
    elementsById.set(id, makeElement('div'));
  }

  return {
    document: {
      getElementById: id => elementsById.get(id) || null,
      createElement: tag => makeElement(tag)
    },
    elementsById
  };
}

test('calendar-render and calendar-navigation render all 5 views and navigate dates without errors', () => {
  const originalDocument = globalThis.document;
  const { document, elementsById } = createMinimalDomEnvironment();
  globalThis.document = document;

  try {
    state.calendarDate = new Date(2026, 10, 15);
    state.allRecords = [
      normalizeRecord({
        id: 'ev-acad-1',
        Asignatura: 'Programación',
        Modulo: 'UD3',
        Tarea: 'Entrega POO',
        Estado: 'APPROVED',
        Nota: 9.0,
        FechaEntrega: '2026-11-15T20:00:00Z'
      }, DEFAULT_TERM_CUTOFFS)
    ];
    state.calendarEvents = [
      normalizeCalendarEvent({
        id: 'ev-man-1',
        title: 'Estudio Java',
        date: '2026-11-16',
        type: 'estudio',
        description: 'Interfaces'
      })
    ];
    state.activeCalendarFilters = {
      academico: true,
      examen: true,
      estudio: true,
      personal: true,
      recordatorio: true
    };
    state.calendarAcademicFilters = { subject: '', status: '', minGrade: '', maxGrade: '' };

    // Verificar las 5 vistas
    for (const mode of ['month', 'year', 'week', 'day', 'agenda']) {
      setCalendarViewMode(mode);
      const grid = elementsById.get('calendarGrid');
      assert.ok(grid.children.length > 0, `View ${mode} should render content`);
      assert.ok(elementsById.get('miniCalendarGrid').children.length > 0, `Mini calendar should render in ${mode}`);
    }

    // Verificar navegación en vista mensual y mini calendario
    setCalendarViewMode('month');
    state.calendarDate = new Date(2026, 10, 15);
    changeCalendarPeriod(1);
    assert.equal(state.calendarDate.getMonth(), 11);

    shiftMiniCalendarMonth(-1);
    assert.equal(state.calendarDate.getMonth(), 10);

    // Verificar botón Hoy
    state.calendarDate = new Date(2020, 0, 1);
    goToToday();
    assert.equal(state.calendarDate.getFullYear(), new Date().getFullYear());
  } finally {
    globalThis.document = originalDocument;
  }
});

test('i18n translates between Spanish (default) and English and has no duplicate keys', () => {
  const originalLS = globalThis.localStorage;
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;
  globalThis.localStorage = createMockLocalStorage();
  globalThis.document = {
    documentElement: { lang: 'es' },
    querySelectorAll: () => []
  };
  globalThis.window = { dispatchEvent: () => {} };

  try {
    setLanguage('es');
    assert.equal(getLanguage(), 'es');
    assert.equal(t('calendar'), 'Calendario');

    setLanguage('en');
    assert.equal(getLanguage(), 'en');
    assert.equal(t('calendar'), 'Calendar');
    assert.equal(t('backToNotes'), 'Back to grades');

    const i18nSrc = fs.readFileSync(path.join(rootDir, 'assets/js/i18n.js'), 'utf8');
    const esBlock = i18nSrc.split('en: {')[0];
    const keys = [...esBlock.matchAll(/^\s{4}([a-zA-Z0-9_]+):/gm)].map(m => m[1]);
    assert.equal(keys.length, new Set(keys).size, 'No duplicate keys allowed in i18n.js es block');
  } finally {
    setLanguage('es');
    globalThis.localStorage = originalLS;
    globalThis.document = originalDocument;
    globalThis.window = originalWindow;
  }
});

test('notifications.js creates, deduplicates, marks as read, and deletes notifications', () => {
  const originalLS = globalThis.localStorage;
  const originalWindow = globalThis.window;
  globalThis.localStorage = createMockLocalStorage();
  globalThis.window = { dispatchEvent: () => {} };

  try {
    const n1 = addNotification('Sync', 'Done', 'success');
    const n2 = addNotification('Sync', 'Done', 'success');
    assert.equal(n1.id, n2.id, 'Rapid identical notifications should be deduplicated');

    markNotificationAsRead(n1.id);
    const savedAfterRead = JSON.parse(globalThis.localStorage.getItem('aulink_notifications_v1'));
    assert.equal(savedAfterRead[0].read, true);

    deleteNotification(n1.id);
    const savedAfterDelete = JSON.parse(globalThis.localStorage.getItem('aulink_notifications_v1'));
    assert.equal(savedAfterDelete.length, 0);
  } finally {
    globalThis.localStorage = originalLS;
    globalThis.window = originalWindow;
  }
});

test('formatEventScheduleText formats single-day, multi-day, cross-month, and cross-year events without repeating dates', () => {
  const single = formatEventScheduleText({
    date: '2026-12-15',
    endDate: '2026-12-15',
    time: '10:00',
    endTime: '12:00',
    allDay: false
  });
  assert.match(single, /10:00/);
  assert.match(single, /12:00/);
  assert.equal((single.match(/2026/g) || []).length, 1);

  const crossYear = formatEventScheduleText({
    date: '2026-12-30',
    endDate: '2027-01-02',
    allDay: true
  });
  assert.match(crossYear, /2026/);
  assert.match(crossYear, /2027/);
});
