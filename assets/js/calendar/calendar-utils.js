/**
 * Utilidades compartidas del calendario: constantes visuales, fechas, normalización y toasts.
 */

import { parseAcademicDate, toSafeDate } from '../parser.js';
import { getLanguage } from '../i18n.js';

export const WEEKDAYS_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const WEEKDAYS_SHORT_EN = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const WEEKDAYS_FULL = [
  'Lunes', 'Martes', 'Miércoles', 'Jueves',
  'Viernes', 'Sábado', 'Domingo'
];

export const WEEKDAYS_FULL_EN = [
  'Monday', 'Tuesday', 'Wednesday', 'Thursday',
  'Friday', 'Saturday', 'Sunday'
];

export const EVENT_TYPE_ICONS = {
  examen: '📝',
  estudio: '📖',
  personal: '👤',
  recordatorio: '🔔'
};

export const EVENT_TYPE_LABELS = {
  examen: 'Examen',
  estudio: 'Estudio',
  personal: 'Personal',
  recordatorio: 'Recordatorio'
};

export function getLocalDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function extractRecordDateKey(dateValue) {
  if (!dateValue) return '';
  const normalized = parseAcademicDate(dateValue);
  if (!normalized) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(normalized)) {
    return normalized.slice(0, 10);
  }
  const parsed = toSafeDate(normalized);
  return parsed ? getLocalDateKey(parsed) : '';
}

export function formatLongDateFromKey(dateKey, locale) {
  if (!dateKey) return '-';
  const parts = String(dateKey).split('-');
  if (parts.length !== 3) return dateKey;

  const [year, month, day] = parts;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (Number.isNaN(date.getTime())) return dateKey;

  const activeLocale = locale || (getLanguage() === 'en' ? 'en-GB' : 'es-ES');
  return date.toLocaleDateString(activeLocale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

export function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function generateEventId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `aulink-toast ${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, 3000);
}
