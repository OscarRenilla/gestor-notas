/**
 * Estado centralizado de la aplicación Gestor de Notas / Aulink.
 * Todos los módulos leen y actualizan esta única fuente de verdad.
 */

export const DEFAULT_TERM_CUTOFFS = {
  t1: '2026-11-23',
  t2: '2027-02-19',
  t3: '2027-06-18'
};

export function createDefaultCalendarFilters() {
  return {
    academico: true,
    examen: true,
    estudio: true,
    personal: true,
    recordatorio: true
  };
}

export function createDefaultCalendarAcademicFilters() {
  return {
    subject: '',
    status: '',
    minGrade: '',
    maxGrade: ''
  };
}

export const state = {
  // Datos académicos y vista del dashboard
  allRecords: [],
  filteredRecords: [],
  activeTerm: '',
  termCutoffs: { ...DEFAULT_TERM_CUTOFFS },
  sortState: { key: 'FechaTimestamp', asc: false },

  // Estado de sincronización con la extensión
  extensionState: {
    available: false,
    detectedTabs: [],
    lastSync: null
  },
  isSyncing: false,
  syncTimeoutId: null,

  // Estado del calendario
  calendarEvents: [],
  selectedCalendarEventId: null,
  pendingDeleteEventId: null,
  calendarDate: new Date(),
  calendarViewMode: 'month',
  activeCalendarFilters: createDefaultCalendarFilters(),
  calendarAcademicFilters: createDefaultCalendarAcademicFilters()
};

export function resetCalendarAcademicFiltersState() {
  state.calendarAcademicFilters = createDefaultCalendarAcademicFilters();
}
