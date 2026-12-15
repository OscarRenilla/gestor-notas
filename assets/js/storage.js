/**
 * Persistencia centralizada en localStorage con compatibilidad hacia atrás.
 * Mantiene intactas las claves y formatos previos.
 */

import { DEFAULT_TERM_CUTOFFS, createDefaultCalendarFilters } from './state.js';
import { normalizeRecord } from './parser.js';

export const STORAGE_KEY = 'thepower_grades_data_v3';
export const DATES_KEY = 'thepower_term_dates_v1';
export const CALENDAR_EVENTS_KEY = 'aulink_calendar_events_v1';
export const CALENDAR_FILTERS_KEY = 'aulink_calendar_filters_v1';
export const NOTIFICATIONS_KEY = 'aulink_notifications_v1';

const VALID_EVENT_TYPES = new Set(['examen', 'estudio', 'personal', 'recordatorio']);

function generateFallbackId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function safeSetItem(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    console.error(`Error al guardar en localStorage (${key}):`, error);
    return false;
  }
}

export function normalizeCalendarEvent(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const title = String(raw.title || '').trim();
  const date = String(raw.date || '').slice(0, 10);

  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  const time = typeof raw.time === 'string' ? raw.time : '';
  const rawEndDate = typeof raw.endDate === 'string'
    ? raw.endDate.slice(0, 10)
    : '';
  const endDate = /^\d{4}-\d{2}-\d{2}$/.test(rawEndDate) && rawEndDate >= date
    ? rawEndDate
    : '';
  const endTime = typeof raw.endTime === 'string'
    ? raw.endTime
    : '';

  return {
    id: raw.id ? String(raw.id) : generateFallbackId(),
    title,
    date,
    time,
    endDate,
    endTime,
    allDay: raw.allDay === true,
    type: VALID_EVENT_TYPES.has(raw.type) ? raw.type : 'personal',
    description: typeof raw.description === 'string' ? raw.description : ''
  };
}

export function loadSavedRecords(cutoffs = DEFAULT_TERM_CUTOFFS) {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return null;

    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed?.records) || parsed.records.length === 0) {
      return null;
    }

    return {
      records: parsed.records.map(r => normalizeRecord(r, cutoffs)),
      sourceName: parsed.sourceName || 'Sesión guardada',
      date: parsed.date || null
    };
  } catch (error) {
    console.error('Error al cargar los registros guardados:', error);
    return null;
  }
}

export function saveRecords(records, sourceName, date) {
  return safeSetItem(
    STORAGE_KEY,
    JSON.stringify({ records, sourceName, date })
  );
}

export function clearSavedRecords() {
  localStorage.removeItem(STORAGE_KEY);
}

export function loadTermCutoffs() {
  const cutoffs = { ...DEFAULT_TERM_CUTOFFS };
  try {
    const savedDates = localStorage.getItem(DATES_KEY);
    if (!savedDates) return cutoffs;

    const parsed = JSON.parse(savedDates);
    if (parsed?.t1) cutoffs.t1 = parsed.t1;
    if (parsed?.t2) cutoffs.t2 = parsed.t2;
    if (parsed?.t3) cutoffs.t3 = parsed.t3;
  } catch {
    // Mantener fechas por defecto si el JSON almacenado es inválido
  }
  return cutoffs;
}

export function saveTermCutoffs(cutoffs) {
  return safeSetItem(DATES_KEY, JSON.stringify(cutoffs));
}

export function loadCalendarEvents() {
  try {
    const savedEvents = localStorage.getItem(CALENDAR_EVENTS_KEY);
    const parsed = savedEvents ? JSON.parse(savedEvents) : [];
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map(normalizeCalendarEvent)
      .filter(Boolean);
  } catch (error) {
    console.error('Error al cargar los eventos:', error);
    return [];
  }
}

export function saveCalendarEvents(events) {
  return safeSetItem(CALENDAR_EVENTS_KEY, JSON.stringify(events));
}

export function loadCalendarFilters() {
  const defaults = createDefaultCalendarFilters();
  try {
    const savedFilters = localStorage.getItem(CALENDAR_FILTERS_KEY);
    if (!savedFilters) return defaults;

    const parsed = JSON.parse(savedFilters);
    return {
      academico: parsed.academico !== false,
      examen: parsed.examen !== false,
      estudio: parsed.estudio !== false,
      personal: parsed.personal !== false,
      recordatorio: parsed.recordatorio !== false
    };
  } catch (error) {
    console.error('Error al cargar los filtros:', error);
    return defaults;
  }
}

export function saveCalendarFilters(filters) {
  return safeSetItem(CALENDAR_FILTERS_KEY, JSON.stringify(filters));
}

export function loadNotifications() {
  try {
    const saved = localStorage.getItem(NOTIFICATIONS_KEY);
    const parsed = saved ? JSON.parse(saved) : [];

    return Array.isArray(parsed)
      ? parsed.filter(n => n && typeof n === 'object')
      : [];
  } catch (error) {
    console.error('Error al cargar las notificaciones:', error);
    return [];
  }
}

export function saveNotifications(notifications) {
  return safeSetItem(
    NOTIFICATIONS_KEY,
    JSON.stringify(notifications)
  );
}