/**
 * Gestión de eventos del calendario: filtros, búsqueda, entregas académicas,
 * creación, edición, detalles y eliminación de eventos manuales.
 */

import { state, resetCalendarAcademicFiltersState } from '../state.js';
import { formatDateTime } from '../parser.js';
import { saveCalendarEvents, saveCalendarFilters } from '../storage.js';
import { addNotification } from '../notifications.js';
import { t, getLanguage } from '../i18n.js';
import {
  extractRecordDateKey,
  formatLongDateFromKey,
  generateEventId,
  getLocalDateKey,
  normalizeText,
  showToast
} from './calendar-utils.js';

const $ = id => document.getElementById(id);

let eventHandlers = {
  onCalendarChange: null
};

let eventDurationDays = 0;
let isUpdatingEndDate = false;

function parseDateKeyToUtcMs(dateKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function addDaysToDateKey(dateKey, days) {
  const utcMs = parseDateKeyToUtcMs(dateKey);
  if (utcMs === null) return '';
  const dt = new Date(utcMs + days * 86400000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diffDateKeysInDays(startKey, endKey) {
  const startMs = parseDateKeyToUtcMs(startKey);
  const endMs = parseDateKeyToUtcMs(endKey);
  if (startMs === null || endMs === null) return 0;
  return Math.max(0, Math.round((endMs - startMs) / 86400000));
}

function extractPlainText(html) {
  if (!html) return '';
  const raw = String(html);
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    return (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
  }
  return raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function getEventTypeLabel(type) {
  const map = {
    examen: 'exam',
    estudio: 'study',
    personal: 'personal',
    recordatorio: 'reminder'
  };
  return t(map[type] || type || 'eventLabel');
}

export function formatEventScheduleText(event) {
  const locale = getLanguage() === 'en' ? 'en-GB' : 'es-ES';
  const startKey = event.date;
  const endKey = event.endDate || event.date;
  const isAllDay = event.allDay === true;

  const startMs = parseDateKeyToUtcMs(startKey);
  const endMs = parseDateKeyToUtcMs(endKey);
  if (startMs === null) return startKey || '-';

  const startDate = new Date(startMs);
  const endDate = endMs !== null ? new Date(endMs) : startDate;

  const timeRange = !isAllDay && event.time
    ? `${formatEventTime(event.time)}${event.endTime ? ` – ${formatEventTime(event.endTime)}` : ''}`
    : '';

  if (endKey <= startKey) {
    const longStart = formatLongDateFromKey(startKey, locale);
    return timeRange ? `${longStart} · ${timeRange}` : longStart;
  }

  const sameYear = startDate.getUTCFullYear() === endDate.getUTCFullYear();
  const sameMonth = sameYear && startDate.getUTCMonth() === endDate.getUTCMonth();

  const fmtStart = sameYear
    ? (sameMonth
      ? startDate.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
      : startDate.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }))
    : startDate.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  const fmtEnd = endDate.toLocaleDateString(locale, {
    weekday: sameYear ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });

  const dateRangeText = `${fmtStart} – ${fmtEnd}`;
  return timeRange ? `${dateRangeText} · ${timeRange}` : dateRangeText;
}

export function matchesCalendarAcademicFilters(record) {
  const filters = state.calendarAcademicFilters;

  if (filters.subject && record.Asignatura !== filters.subject) {
    return false;
  }

  if (filters.status === 'CALIFICADA' && record.NotaNum == null) {
    return false;
  }

  if (filters.status === 'SIN_CALIFICAR' && record.NotaNum != null) {
    return false;
  }

  if (
    filters.status &&
    filters.status !== 'CALIFICADA' &&
    filters.status !== 'SIN_CALIFICAR' &&
    record.Estado !== filters.status
  ) {
    return false;
  }

  const minGrade = filters.minGrade !== '' ? Number(filters.minGrade) : null;
  if (minGrade !== null && (record.NotaNum == null || record.NotaNum < minGrade)) {
    return false;
  }

  const maxGrade = filters.maxGrade !== '' ? Number(filters.maxGrade) : null;
  if (maxGrade !== null && (record.NotaNum == null || record.NotaNum > maxGrade)) {
    return false;
  }

  return true;
}

export function getCalendarEventsForDate(date) {
  const dateKey = getLocalDateKey(date);

  const deliveries = state.allRecords.filter(record => {
    if (!state.activeCalendarFilters.academico) return false;
    if (!record.FechaEntrega) return false;
    if (extractRecordDateKey(record.FechaEntrega) !== dateKey) return false;
    return matchesCalendarAcademicFilters(record);
  });

  const manualEvents = state.calendarEvents.filter(event => {
    const startDate = event.date;
    const endDate = event.endDate || event.date;

    return (
      dateKey >= startDate &&
      dateKey <= endDate &&
      state.activeCalendarFilters[event.type] === true
    );
  });

  return {
    deliveries,
    manualEvents,
    total: deliveries.length + manualEvents.length
  };
}

export function populateCalendarSubjectFilter() {
  const select = $('calendarSubjectFilter');
  if (!select) return;

  const selectedSubject = select.value;
  const subjects = [...new Set(
    state.allRecords
      .map(record => record.Asignatura)
      .filter(subject => subject && subject.trim())
  )].sort((a, b) => a.localeCompare(b, 'es'));

  select.innerHTML = `<option value="">${t('allSubjects')}</option>`;

  subjects.forEach(subject => {
    const option = document.createElement('option');
    option.value = subject;
    option.textContent = subject;
    select.appendChild(option);
  });

  select.value = subjects.includes(selectedSubject) ? selectedSubject : '';
}

export function searchCalendarEvents() {
  const input = $('calendarSearchInput');
  const resultsContainer = $('calendarSearchResults');
  if (!input || !resultsContainer) return;

  const query = normalizeText(input.value);
  resultsContainer.innerHTML = '';

  if (!query) {
    resultsContainer.classList.add('hidden');
    return;
  }

  const results = [];

  if (state.activeCalendarFilters.academico) {
    state.allRecords.forEach(record => {
      const searchableText = normalizeText(
        `${record.Tarea} ${record.Asignatura} ${record.Modulo}`
      );
      const dateKey = extractRecordDateKey(record.FechaEntrega);

      if (searchableText.includes(query) && dateKey && matchesCalendarAcademicFilters(record)) {
        results.push({
          kind: 'academic',
          title: record.Tarea || t('academicAssignment'),
          subtitle: record.Asignatura || record.Modulo || t('noSubject'),
          date: dateKey,
          record
        });
      }
    });
  }

  state.calendarEvents.forEach(event => {
    if (state.activeCalendarFilters[event.type] !== true) return;

    const searchableText = normalizeText(`${event.title} ${event.description}`);
    if (searchableText.includes(query)) {
      results.push({
        kind: 'manual',
        title: event.title,
        subtitle: event.description || event.type,
        date: event.date,
        event
      });
    }
  });

  results.sort((a, b) => a.date.localeCompare(b.date));
  resultsContainer.classList.remove('hidden');

  if (results.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'calendar-search-empty';
    empty.textContent = t('noSearchResults');
    resultsContainer.appendChild(empty);
    return;
  }

  results.forEach(result => {
    const item = document.createElement('div');
    item.className = 'calendar-search-result';
    item.tabIndex = 0;
    item.setAttribute('role', 'button');

    const title = document.createElement('span');
    title.className = 'calendar-search-result-title';
    title.textContent = result.title;

    const date = new Date(`${result.date}T12:00:00`);
    const formattedDate = Number.isNaN(date.getTime())
      ? result.date
      : date.toLocaleDateString(getLanguage() === 'en' ? 'en-GB' : 'es-ES', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });

    const meta = document.createElement('span');
    meta.className = 'calendar-search-result-meta';
    const eventTypeKey = {
      examen: 'exam',
      estudio: 'study',
      personal: 'personal',
      recordatorio: 'reminder'
    };

    const category = result.kind === 'academic'
      ? `📚 ${t('delivery')}`
      : `📌 ${t(eventTypeKey[result.event.type] || result.event.type)}`;
    const eventTime = result.kind === 'manual' && result.event.time
      ? ` · ${result.event.time}`
      : '';

    meta.textContent = `${category} · ${result.subtitle} · ${formattedDate}${eventTime}`;

    item.appendChild(title);
    item.appendChild(meta);

    const openResult = () => {
      state.calendarDate = new Date(`${result.date}T12:00:00`);
      eventHandlers.onCalendarChange?.();
      resultsContainer.classList.add('hidden');

      if (result.kind === 'academic') {
        showDeliveryDetails(result.record);
      } else {
        showEventDetails(result.event.id);
      }
    };

    item.addEventListener('click', openResult);
    item.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openResult();
      }
    });

    resultsContainer.appendChild(item);
  });
}

export function openEventModal() {
  $('eventForm').reset();
  $('eventId').value = '';
  $('eventModalTitle').textContent = t('newEvent');

  const today = getLocalDateKey(new Date());

  $('eventDate').value = today;
  $('eventEndDate').value = today;
  eventDurationDays = 0;

  // Todo el día activado por defecto
  $('eventAllDay').checked = true;
  toggleAllDayFields();

  $('eventModal').classList.remove('hidden');
  $('eventTitle').focus();
}

export function closeEventModal() {
  $('eventModal')?.classList.add('hidden');
}

export function showDeliveryDetails(record) {
  state.selectedCalendarEventId = null;

  $('btnEditEvent').classList.add('hidden');
  $('btnDeleteEvent').classList.add('hidden');
  $('detailEventDescriptionSection')?.classList.add('hidden');
  $('academicDetailInfo').classList.remove('hidden');
  $('detailEventAllDay')?.classList.add('hidden');

  const locale = getLanguage() === 'en' ? 'en-GB' : 'es-ES';
  const formattedDate = record.FechaEntrega ? formatDateTime(record.FechaEntrega, locale) : t('noDate');

  $('detailEventTitle').textContent = record.Tarea || t('noTitle');
  $('detailEventDate').textContent = formattedDate;
  $('detailEventType').textContent = t('academicAssignment');
  const eventTypeCard = $('detailEventType').closest('.event-detail-type-card');

  if (eventTypeCard) {
    eventTypeCard.style.setProperty('--event-color', '#3b82f6');
  }

  if ($('detailEventSubject')) {
    $('detailEventSubject').textContent = record.Asignatura || t('noSubject');
  }
  $('detailEventModule').textContent = record.Modulo || t('noModule');
  if ($('detailEventTask')) {
    $('detailEventTask').textContent = record.Tarea || t('noTitle');
  }
  $('detailEventStatus').textContent = record.Estado || t('noStatus');
  $('detailEventGrade').textContent =
    record.NotaNum !== null && record.NotaNum !== undefined
      ? Number(record.NotaNum).toFixed(2)
      : t('ungraded');

  const feedbackText = extractPlainText(record.Feedback);
  $('detailEventFeedback').textContent = feedbackText || t('noFeedback');

  const criteria = Array.isArray(record.Criterios) ? record.Criterios : [];
  const formattedCriteria = criteria.map(item => {
    if (item && typeof item === 'object') {
      const description = item.criterio || item.descripcion || item.nombre;
      const details = [];
      if (item.maximo != null && Number(item.maximo) > 0) details.push(`${t('maxLabel')}: ${item.maximo}`);
      if (item.obtenido != null) details.push(`${t('obtainedLabel')}: ${item.obtenido}`);
      return [description || t('evaluationCriterion'), ...details].join(' · ');
    }
    return String(item);
  });

  $('detailEventCriteria').textContent = formattedCriteria.length
    ? formattedCriteria.join('\n')
    : t('noCriteria');

  $('eventDetailModal').classList.remove('hidden');
}

export function showEventDetails(eventId) {
  const event = state.calendarEvents.find(item => item.id === eventId);
  if (!event) return;

  $('btnEditEvent').classList.remove('hidden');
  $('btnDeleteEvent').classList.remove('hidden');
  $('detailEventDescriptionSection')?.classList.remove('hidden');
  $('academicDetailInfo').classList.add('hidden');

  state.selectedCalendarEventId = event.id;

  $('detailEventTitle').textContent = event.title;

  const dateElement = $('detailEventDate');
  const allDayElement = $('detailEventAllDay');

  dateElement.textContent = formatEventScheduleText(event);

  // Mostrar "Todo el día" debajo, cuando corresponda.
  allDayElement.classList.toggle('hidden', event.allDay !== true);

  $('detailEventType').textContent = getEventTypeLabel(event.type);

  const eventColors = {
    entrega: '#3b82f6',
    estudio: '#10b981',
    examen: '#ef4444',
    personal: '#a855f7',
    recordatorio: '#eab308'
  };

  const eventTypeCard = $('detailEventType')
    .closest('.event-detail-type-card');

  if (eventTypeCard) {
    eventTypeCard.style.setProperty(
      '--event-color',
      eventColors[event.type] || '#8b5cf6'
    );
  }

  $('detailEventDescription').textContent =
    event.description || t('noDescription');

  $('eventDetailModal').classList.remove('hidden');
}

function formatEventTime(time) {
  if (!time) return '';
  if (getLanguage() === 'es') return `${time} h`;

  const [hours, minutes] = time.split(':').map(Number);
  const period = hours >= 12 ? 'pm' : 'am';
  const displayHours = hours % 12 || 12;

  return `${displayHours}:${String(minutes).padStart(2, '0')} ${period}`;
}

export function closeEventDetails() {
  $('eventDetailModal')?.classList.add('hidden');
  state.selectedCalendarEventId = null;
}

export function editCalendarEvent(eventId) {
  const event = state.calendarEvents.find(item => item.id === eventId);
  if (!event) return;

  $('eventId').value = event.id;
  $('eventTitle').value = event.title;
  $('eventDate').value = event.date;
  $('eventTime').value = event.time || '';
  $('eventEndDate').value = event.endDate || event.date;
  $('eventEndTime').value = event.endTime || '';
  $('eventType').value = event.type;
  $('eventDescription').value = event.description || '';

  eventDurationDays = diffDateKeysInDays(event.date, event.endDate || event.date);

  $('eventModalTitle').textContent = t('editEvent');
  $('eventModal').classList.remove('hidden');
  $('eventTitle').focus();

  document.getElementById('eventAllDay').checked = event.allDay === true;
  toggleAllDayFields();
}

export function deleteCalendarEvent(eventId) {
  const event = state.calendarEvents.find(item => item.id === eventId);
  if (!event) return;

  state.pendingDeleteEventId = eventId;
  $('deleteEventTitle').textContent = event.title;
  $('deleteEventModal').classList.remove('hidden');
}

export function closeDeleteEventModal() {
  $('deleteEventModal')?.classList.add('hidden');
  state.pendingDeleteEventId = null;
}

export function confirmDeleteCalendarEvent() {
  if (!state.pendingDeleteEventId) return;

  const eventId = state.pendingDeleteEventId;
  const deletedEvent = state.calendarEvents.find(
    item => item.id === eventId
  );

  if (!deletedEvent) return;

  state.calendarEvents = state.calendarEvents.filter(
    item => item.id !== eventId
  );

  saveCalendarEvents(state.calendarEvents);

  addNotification(
    'Evento eliminado',
    `Se ha eliminado "${deletedEvent.title}".`,
    'warning',
    {
      titleKey: 'eventDeletedTitle',
      key: 'eventDeletedMessage',
      values: {
        title: deletedEvent.title
      }
    }
  );

  closeDeleteEventModal();
  closeEventDetails();
  eventHandlers.onCalendarChange?.();
}


export function handleEventSubmit(event) {
  event.preventDefault();

  const id = $('eventId').value;
  const title = $('eventTitle').value.trim();
  const date = $('eventDate').value;
  const allDay = $('eventAllDay').checked;
  const time = allDay ? '' : $('eventTime').value;
  const endDateInput = $('eventEndDate').value;
  const endTime = allDay ? '' : $('eventEndTime').value;
  const type = $('eventType').value;
  const description = $('eventDescription').value.trim();

  if (!title || !date) {
    showToast(t('eventTitleDateRequired'), 'error'); return;
  }

  // Si no es un evento de todo el día, la hora de inicio es obligatoria.
  if (!allDay && !time) {
    showToast(t('eventStartTimeRequired'), 'error');
    $('eventTime').focus();
    return;
  }

  // Si se indica hora de finalización sin fecha,
  // se considera que termina el mismo día.
  const endDate = endDateInput || (endTime ? date : '');

  // Validar que la fecha final no sea anterior a la inicial.
  if (endDate && endDate < date) {
    showToast(t('eventEndDateInvalid'), 'error');
    return;
  }

  // Validar las horas cuando el evento comienza y termina el mismo día.
  if (
    endDate === date &&
    time &&
    endTime &&
    endTime <= time
  ) {
    showToast(t('eventEndTimeInvalid'), 'error');
    return;
  }

  if (id) {
    const existingEvent = state.calendarEvents.find(item => item.id === id);
    if (!existingEvent) return;

    existingEvent.title = title;
    existingEvent.date = date;
    existingEvent.time = time;
    existingEvent.endDate = endDate;
    existingEvent.endTime = endTime;
    existingEvent.allDay = allDay;
    existingEvent.type = type;
    existingEvent.description = description;

    addNotification(
      'Evento actualizado',
      `Se ha actualizado "${title}".`,
      'info',
      {
        titleKey: 'eventUpdatedTitle',
        key: 'eventUpdatedMessage',
        values: {
          title
        }
      }
    );
  } else {
    state.calendarEvents.push({
      id: generateEventId(),
      title,
      date,
      time,
      endDate,
      endTime,
      allDay,
      type,
      description
    });

    const formattedTime = time ? t('atTimePrefix').replace('{time}', time) : '';
    addNotification(
      t('eventCreatedTitle'),
      t('eventCreatedMessage').replace('{title}', title).replace('{date}', date).replace('{time}', formattedTime),
      'success',
      {
        titleKey: 'eventCreatedTitle',
        key: 'eventCreatedMessage',
        values: {
          title,
          date,
          time: formattedTime
        }
      }
    );
  }

  saveCalendarEvents(state.calendarEvents);
  closeEventModal();
  eventHandlers.onCalendarChange?.();

  showToast(
    id ? t('eventUpdatedSuccess') : t('eventSavedSuccess'),
    'success'
  );
}

export function initCalendarEvents({ onCalendarChange } = {}) {
  eventHandlers = { onCalendarChange: onCalendarChange || null };

  document.getElementById('eventAllDay')
    ?.addEventListener('change', toggleAllDayFields);

  // Filtros laterales por categoría
  document.querySelectorAll('.calendar-filter').forEach(filter => {
    filter.checked = state.activeCalendarFilters[filter.value] !== false;

    filter.addEventListener('change', () => {
      state.activeCalendarFilters[filter.value] = filter.checked;
      saveCalendarFilters(state.activeCalendarFilters);
      eventHandlers.onCalendarChange?.();
      searchCalendarEvents();
    });
  });

  // Filtros académicos del calendario
  $('calendarSubjectFilter')?.addEventListener('change', event => {
    state.calendarAcademicFilters.subject = event.target.value;
    eventHandlers.onCalendarChange?.();
    searchCalendarEvents();
  });

  $('calendarStatusFilter')?.addEventListener('change', event => {
    state.calendarAcademicFilters.status = event.target.value;
    eventHandlers.onCalendarChange?.();
    searchCalendarEvents();
  });

  $('calendarMinGrade')?.addEventListener('input', event => {
    state.calendarAcademicFilters.minGrade = event.target.value;
    eventHandlers.onCalendarChange?.();
    searchCalendarEvents();
  });

  $('calendarMaxGrade')?.addEventListener('input', event => {
    state.calendarAcademicFilters.maxGrade = event.target.value;
    eventHandlers.onCalendarChange?.();
    searchCalendarEvents();
  });

  $('eventDate')?.addEventListener('change', event => {
    const newStart = event.target.value;
    const endInput = $('eventEndDate');
    if (!newStart || !endInput || isUpdatingEndDate) return;

    const shiftedEnd = addDaysToDateKey(newStart, eventDurationDays);
    if (shiftedEnd) {
      isUpdatingEndDate = true;
      endInput.value = shiftedEnd;
      isUpdatingEndDate = false;
    }
  });

  $('eventEndDate')?.addEventListener('change', event => {
    if (isUpdatingEndDate) return;
    const startVal = $('eventDate')?.value;
    const endVal = event.target.value;
    if (!startVal || !endVal) return;
    if (endVal >= startVal) {
      eventDurationDays = diffDateKeysInDays(startVal, endVal);
    }
  });

  $('btnToggleCalendarFilters')?.addEventListener('click', () => {
    const panel = $('calendarAdvancedFilters');
    const toggleBtn = $('btnToggleCalendarFilters');
    if (!panel || !toggleBtn) return;

    const isCollapsed = panel.classList.toggle('collapsed');
    const isExpanded = !isCollapsed;

    panel.setAttribute('aria-hidden', String(isCollapsed));
    toggleBtn.setAttribute('aria-expanded', String(isExpanded));
    toggleBtn.classList.toggle('active', isExpanded);
    const label = isExpanded ? t('hideFilters') : t('showFilters');
    toggleBtn.setAttribute('aria-label', label);
    toggleBtn.title = label;

    if (isCollapsed) {
      resetCalendarAcademicFiltersState();
      if ($('calendarSubjectFilter')) $('calendarSubjectFilter').value = '';
      if ($('calendarStatusFilter')) $('calendarStatusFilter').value = '';
      if ($('calendarMinGrade')) $('calendarMinGrade').value = '';
      if ($('calendarMaxGrade')) $('calendarMaxGrade').value = '';
      if ($('calendarSearchInput')) $('calendarSearchInput').value = '';
      $('calendarSearchResults')?.classList.add('hidden');
      eventHandlers.onCalendarChange?.();
    }
  });

  $('btnResetCalendarFilters')?.addEventListener('click', () => {
    resetCalendarAcademicFiltersState();
    $('calendarSubjectFilter').value = '';
    $('calendarStatusFilter').value = '';
    $('calendarMinGrade').value = '';
    $('calendarMaxGrade').value = '';

    eventHandlers.onCalendarChange?.();
    searchCalendarEvents();
  });

  // Búsqueda global del calendario
  $('calendarSearchInput')?.addEventListener('input', searchCalendarEvents);

  // Gestión de eventos manuales y modales
  $('btnAddEvent')?.addEventListener('click', openEventModal);
  $('btnCloseEventModal')?.addEventListener('click', closeEventModal);
  $('btnCancelEvent')?.addEventListener('click', closeEventModal);
  $('eventForm')?.addEventListener('submit', handleEventSubmit);

  $('eventModal')?.addEventListener('click', event => {
    if (event.target === $('eventModal')) closeEventModal();
  });

  $('btnCloseEventDetail')?.addEventListener('click', closeEventDetails);
  $('eventDetailModal')?.addEventListener('click', event => {
    if (event.target === $('eventDetailModal')) closeEventDetails();
  });

  $('btnEditEvent')?.addEventListener('click', () => {
    if (!state.selectedCalendarEventId) return;
    const eventId = state.selectedCalendarEventId;
    closeEventDetails();
    editCalendarEvent(eventId);
  });

  $('btnDeleteEvent')?.addEventListener('click', () => {
    if (!state.selectedCalendarEventId) return;
    deleteCalendarEvent(state.selectedCalendarEventId);
  });

  $('btnCloseDeleteModal')?.addEventListener('click', closeDeleteEventModal);
  $('btnCancelDelete')?.addEventListener('click', closeDeleteEventModal);
  $('btnConfirmDelete')?.addEventListener('click', confirmDeleteCalendarEvent);

  $('deleteEventModal')?.addEventListener('click', event => {
    if (event.target === $('deleteEventModal')) closeDeleteEventModal();
  });
}

function toggleAllDayFields() {
  const allDayCheckbox = document.getElementById('eventAllDay');
  const timeFields = document.getElementById('eventTimeFields');
  const eventTime = document.getElementById('eventTime');
  const eventEndTime = document.getElementById('eventEndTime');

  if (!allDayCheckbox || !timeFields) return;

  const isAllDay = allDayCheckbox.checked;

  timeFields.style.display = isAllDay ? 'none' : '';

  if (isAllDay) {
    eventTime.value = '';
    eventEndTime.value = '';
  }
}