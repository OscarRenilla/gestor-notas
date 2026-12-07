/**
 * Coordinador principal del módulo de calendario académico.
 * Carga el estado persistido e inicializa renderizado, navegación y eventos.
 */

import { state } from '../state.js';
import { loadCalendarEvents, loadCalendarFilters } from '../storage.js';
import { renderCalendar } from './calendar-render.js';
import { initCalendarNavigation } from './calendar-navigation.js';
import {
  initCalendarEvents,
  populateCalendarSubjectFilter,
  closeEventModal,
  closeEventDetails,
  closeDeleteEventModal
} from './calendar-events.js';

export { populateCalendarSubjectFilter, renderCalendar };

export function closeCalendarModals() {
  closeEventModal();
  closeEventDetails();
  closeDeleteEventModal();
}

export function initCalendar() {
  state.calendarEvents = loadCalendarEvents();
  state.activeCalendarFilters = loadCalendarFilters();

  initCalendarNavigation();
  initCalendarEvents({
    onCalendarChange: renderCalendar
  });
}
