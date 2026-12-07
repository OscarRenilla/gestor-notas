/**
 * Navegación temporal del calendario: cambio de periodo según vista activa,
 * mini calendario, botón Hoy y selector de modo de vista.
 */

import { state } from '../state.js';
import { renderCalendar } from './calendar-render.js';

const $ = id => document.getElementById(id);

export function changeCalendarPeriod(amount) {
  switch (state.calendarViewMode) {
    case 'year':
      state.calendarDate.setFullYear(state.calendarDate.getFullYear() + amount);
      break;

    case 'month': {
      const currentDay = state.calendarDate.getDate();
      state.calendarDate.setDate(1);
      state.calendarDate.setMonth(state.calendarDate.getMonth() + amount);
      const lastDay = new Date(
        state.calendarDate.getFullYear(),
        state.calendarDate.getMonth() + 1,
        0
      ).getDate();
      state.calendarDate.setDate(Math.min(currentDay, lastDay));
      break;
    }

    case 'week':
      state.calendarDate.setDate(state.calendarDate.getDate() + (amount * 7));
      break;

    case 'day':
      state.calendarDate.setDate(state.calendarDate.getDate() + amount);
      break;

    case 'agenda':
      state.calendarDate.setDate(state.calendarDate.getDate() + (amount * 30));
      break;

    default:
      state.calendarDate.setMonth(state.calendarDate.getMonth() + amount);
      break;
  }

  renderCalendar();
}

export function shiftMiniCalendarMonth(amount) {
  const currentDay = state.calendarDate.getDate();
  state.calendarDate.setDate(1);
  state.calendarDate.setMonth(state.calendarDate.getMonth() + amount);
  const lastDay = new Date(
    state.calendarDate.getFullYear(),
    state.calendarDate.getMonth() + 1,
    0
  ).getDate();
  state.calendarDate.setDate(Math.min(currentDay, lastDay));
  renderCalendar();
}

export function goToToday() {
  state.calendarDate = new Date();
  renderCalendar();
}

export function setCalendarViewMode(mode) {
  state.calendarViewMode = mode;
  renderCalendar();
}

export function initCalendarNavigation() {
  $('btnPrevMonth')?.addEventListener('click', () => changeCalendarPeriod(-1));
  $('btnNextMonth')?.addEventListener('click', () => changeCalendarPeriod(1));

  // Un único listener para las flechas del mini calendario (evita doble salto)
  $('miniCalendarPrev')?.addEventListener('click', () => shiftMiniCalendarMonth(-1));
  $('miniCalendarNext')?.addEventListener('click', () => shiftMiniCalendarMonth(1));

  $('btnToday')?.addEventListener('click', goToToday);

  $('calendarViewMode')?.addEventListener('change', event => {
    setCalendarViewMode(event.target.value);
  });
}
