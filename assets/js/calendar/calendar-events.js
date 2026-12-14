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
  EVENT_TYPE_LABELS,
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
  $('eventModalTitle').textContent = 'Nuevo evento';

  const today = getLocalDateKey(new Date());

  $('eventDate').value = today;
  $('eventEndDate').value = today;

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
  $('academicDetailInfo').classList.remove('hidden');

  const formattedDate = record.FechaEntrega ? formatDateTime(record.FechaEntrega) : 'Sin fecha';

  $('detailEventTitle').textContent = record.Tarea || 'Sin título';
  $('detailEventDate').textContent = formattedDate;
  $('detailEventType').textContent = 'Entrega académica';
  const eventTypeCard = $('detailEventType').closest('.event-detail-type-card');

  if (eventTypeCard) {
    eventTypeCard.style.setProperty('--event-color', '#3b82f6');
  }
  $('detailEventDescription').textContent = record.Asignatura || 'Sin asignatura';
  $('detailEventModule').textContent = record.Modulo || 'Sin módulo';
  $('detailEventStatus').textContent = record.Estado || 'Sin estado';
  $('detailEventGrade').textContent =
    record.NotaNum !== null && record.NotaNum !== undefined
      ? record.NotaNum
      : 'Sin calificación';

  const feedbackContainer = document.createElement('div');
  feedbackContainer.innerHTML = record.Feedback || '';
  $('detailEventFeedback').textContent =
    feedbackContainer.textContent.replace(/\s+/g, ' ').trim() || 'Sin feedback';

  const criteria = Array.isArray(record.Criterios) ? record.Criterios : [];
  const formattedCriteria = criteria.map(item => {
    if (item && typeof item === 'object') {
      const description = item.criterio || item.descripcion || item.nombre;
      const details = [];
      if (item.maximo != null && Number(item.maximo) > 0) details.push(`Máximo: ${item.maximo}`);
      if (item.obtenido != null) details.push(`Obtenido: ${item.obtenido}`);
      return [description || 'Criterio de evaluación', ...details].join(' · ');
    }
    return String(item);
  });

  $('detailEventCriteria').textContent = formattedCriteria.length
    ? formattedCriteria.join('\n')
    : 'Sin criterios de evaluación';

  $('eventDetailModal').classList.remove('hidden');
}

export function showEventDetails(eventId) {
  const event = state.calendarEvents.find(item => item.id === eventId);
  if (!event) return;

  $('btnEditEvent').classList.remove('hidden');
  $('btnDeleteEvent').classList.remove('hidden');
  $('academicDetailInfo').classList.add('hidden');

  state.selectedCalendarEventId = event.id;

  $('detailEventTitle').textContent = event.title;

  const formattedDate = formatLongDateFromKey(event.date);
  const endDate = event.endDate || event.date;
  const formattedEndDate = formatLongDateFromKey(endDate);

  const dateElement = $('detailEventDate');
  const allDayElement = $('detailEventAllDay');

  // Construir la línea de fechas y horarios.
  let scheduleText = formattedDate;

  if (event.allDay !== true && event.time) {
    scheduleText += ` · ${formatEventTime(event.time)}`;

    if (event.endTime) {
      scheduleText += ` hasta ${formatEventTime(event.endTime)}`;
    }
  }

  scheduleText += ` · ${formattedEndDate}`;

  dateElement.textContent = scheduleText;

  // Mostrar "Todo el día" debajo, cuando corresponda.
  allDayElement.classList.toggle('hidden', event.allDay !== true);

  $('detailEventType').textContent =
    EVENT_TYPE_LABELS[event.type] || 'Evento';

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
    event.description || 'Sin descripción';

  $('eventDetailModal').classList.remove('hidden');
}

function formatEventTime(time) {
  if (!time) return '';

  const [hours, minutes] = time.split(':').map(Number);
  const period = hours >= 12 ? 'pm' : 'am';
  const displayHours = hours % 12 || 12;

  return `${displayHours}:${String(minutes).padStart(2, '0')}${period}`;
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
  $('eventEndDate').value = event.endDate || '';
  $('eventEndTime').value = event.endTime || '';
  $('eventType').value = event.type;
  $('eventDescription').value = event.description || '';

  $('eventModalTitle').textContent = 'Editar evento';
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

    addNotification(
      'Nuevo evento',
      `Se ha creado "${title}" para el ${date}${time ? ` a las ${time}` : ''}.`,
      'success',
      {
        titleKey: 'eventCreatedTitle',
        key: 'eventCreatedMessage',
        values: {
          title,
          date,
          time: time ? ` a las ${time}` : ''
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