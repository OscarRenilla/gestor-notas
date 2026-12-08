/**
 * Renderizado de todas las vistas del calendario:
 * vista anual, mensual, semanal, diaria, agenda y mini calendario.
 */

import { state } from '../state.js';
import {
  EVENT_TYPE_ICONS,
  WEEKDAYS_FULL,
  WEEKDAYS_SHORT,
  getLocalDateKey
} from './calendar-utils.js';
import {
  getCalendarEventsForDate,
  showDeliveryDetails,
  showEventDetails
} from './calendar-events.js';
import { formatDateTime } from '../parser.js';

const $ = id => document.getElementById(id);

function createAcademicEventElement(record, { asButton = false, stopPropagation = false } = {}) {
  const el = document.createElement(asButton ? 'button' : 'div');
  if (asButton) el.type = 'button';

  el.className = 'calendar-event academic-event';

  const formattedDate = formatDateTime(record.FechaEntrega);
  const timeMatch = formattedDate.match(/·\s*(\d{2}:\d{2})/);
  const time = timeMatch ? ` · ${timeMatch[1]}` : '';

  el.textContent = `📚 ${record.Tarea}${time}`;
  el.title = `${record.Asignatura} - ${record.Tarea}${time}`;

  el.style.cursor = 'pointer';

  el.addEventListener('click', clickEvent => {
    if (stopPropagation) clickEvent.stopPropagation();
    showDeliveryDetails(record);
  });

  return el;
}

function createManualEventElement(manualEvent, { asButton = false, stopPropagation = false } = {}) {
  const el = document.createElement(asButton ? 'button' : 'div');
  if (asButton) el.type = 'button';

  el.className = `calendar-event manual-event ${manualEvent.type}`;

  const icon = EVENT_TYPE_ICONS[manualEvent.type] || '📌';
  const time = manualEvent.time ? ` · ${manualEvent.time}` : '';

  el.textContent = `${icon} ${manualEvent.title}${time}`;

  el.title = manualEvent.description
    ? `${manualEvent.title}${time} - ${manualEvent.description}`
    : `${manualEvent.title}${time}`;

  el.style.cursor = 'pointer';

  el.addEventListener('click', clickEvent => {
    if (stopPropagation) clickEvent.stopPropagation();
    showEventDetails(manualEvent.id);
  });

  return el;
}

export function renderMiniCalendar() {
  const grid = $('miniCalendarGrid');
  if (!grid) return;

  grid.innerHTML = '';

  const year = state.calendarDate.getFullYear();
  const month = state.calendarDate.getMonth();

  const miniMonth = $('miniCalendarMonth');
  if (miniMonth) {
    miniMonth.textContent = state.calendarDate.toLocaleDateString('es-ES', {
      month: 'long',
      year: 'numeric'
    });
  }

  WEEKDAYS_SHORT.forEach(weekday => {
    const header = document.createElement('div');
    header.className = 'mini-calendar-weekday';
    header.textContent = weekday;
    grid.appendChild(header);
  });

  const firstDay = new Date(year, month, 1);
  const startDay = (firstDay.getDay() + 6) % 7;
  const startDate = new Date(year, month, 1 - startDay);

  const todayKey = getLocalDateKey(new Date());
  const selectedKey = getLocalDateKey(state.calendarDate);

  for (let i = 0; i < 42; i++) {
    const currentDate = new Date(startDate);
    currentDate.setDate(startDate.getDate() + i);

    const dateKey = getLocalDateKey(currentDate);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mini-calendar-day';
    button.textContent = currentDate.getDate();

    if (currentDate.getMonth() !== month) button.classList.add('other-month');
    if (dateKey === todayKey) button.classList.add('today');
    if (dateKey === selectedKey) button.classList.add('selected');

    button.setAttribute(
      'aria-label',
      currentDate.toLocaleDateString('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      })
    );

    button.addEventListener('click', () => {
      state.calendarDate = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth(),
        currentDate.getDate()
      );
      renderCalendar();
    });

    grid.appendChild(button);
  }
}

export function renderMonthCalendar() {
  const grid = $('calendarGrid');
  if (!grid) return;

  grid.innerHTML = '';
  grid.classList.remove('year-view', 'week-view', 'day-view', 'agenda-view');

  WEEKDAYS_SHORT.forEach(weekday => {
    const header = document.createElement('div');
    header.className = 'calendar-weekday';
    header.textContent = weekday;
    grid.appendChild(header);
  });

  const year = state.calendarDate.getFullYear();
  const month = state.calendarDate.getMonth();

  $('calendarMonth').textContent = state.calendarDate.toLocaleDateString('es-ES', {
    month: 'long',
    year: 'numeric'
  });

  renderMiniCalendar();

  const firstDay = new Date(year, month, 1);
  const startDay = (firstDay.getDay() + 6) % 7;
  const startDate = new Date(year, month, 1 - startDay);
  const todayKey = getLocalDateKey(new Date());

  for (let i = 0; i < 42; i++) {
    const currentDate = new Date(startDate);
    currentDate.setDate(startDate.getDate() + i);

    const dateKey = getLocalDateKey(currentDate);
    const day = document.createElement('div');
    day.className = 'calendar-day';

    if (currentDate.getMonth() !== month) day.classList.add('other-month');
    if (dateKey === todayKey) day.classList.add('today');

    day.innerHTML = `
      <div class="calendar-day-number">
        <span>${currentDate.getDate()}</span>
        <span class="calendar-event-count hidden"></span>
      </div>
    `;

    const dayEvents = getCalendarEventsForDate(currentDate);

    dayEvents.deliveries.forEach(record => {
      day.appendChild(createAcademicEventElement(record, { asButton: false, stopPropagation: true }));
    });

    dayEvents.manualEvents.forEach(manualEvent => {
      day.appendChild(createManualEventElement(manualEvent, { asButton: false, stopPropagation: true }));
    });

    const countElement = day.querySelector('.calendar-event-count');
    if (dayEvents.total > 0) {
      countElement.textContent = dayEvents.total;
      countElement.classList.remove('hidden');
    }

    grid.appendChild(day);
  }
}

export function renderYearCalendar() {
  const grid = $('calendarGrid');
  if (!grid) return;

  const year = state.calendarDate.getFullYear();
  grid.innerHTML = '';
  grid.classList.add('year-view');

  $('calendarMonth').textContent = String(year);
  renderMiniCalendar();

  const todayKey = getLocalDateKey(new Date());

  for (let month = 0; month < 12; month++) {
    const monthCard = document.createElement('div');
    monthCard.className = 'year-month-card';

    const monthDate = new Date(year, month, 1);
    const monthTitle = document.createElement('button');
    monthTitle.type = 'button';
    monthTitle.className = 'year-month-title';
    monthTitle.textContent = monthDate.toLocaleDateString('es-ES', { month: 'long' });

    monthTitle.addEventListener('click', () => {
      state.calendarDate = new Date(year, month, 1);
      state.calendarViewMode = 'month';
      $('calendarViewMode').value = 'month';
      renderCalendar();
    });

    monthCard.appendChild(monthTitle);

    const monthGrid = document.createElement('div');
    monthGrid.className = 'year-month-grid';

    WEEKDAYS_SHORT.forEach(label => {
      const weekday = document.createElement('span');
      weekday.className = 'year-weekday';
      weekday.textContent = label;
      monthGrid.appendChild(weekday);
    });

    const firstDay = new Date(year, month, 1);
    const offset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    for (let i = 0; i < offset; i++) {
      const empty = document.createElement('span');
      empty.className = 'year-day empty';
      monthGrid.appendChild(empty);
    }

    for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber++) {
      const date = new Date(year, month, dayNumber);
      const dateKey = getLocalDateKey(date);
      const events = getCalendarEventsForDate(date);

      const dayButton = document.createElement('button');
      dayButton.type = 'button';
      dayButton.className = 'year-day';
      dayButton.textContent = dayNumber;

      if (dateKey === todayKey) dayButton.classList.add('today');
      if (events.total > 0) {
        dayButton.classList.add('has-events');
        dayButton.title = `${events.total} evento(s)`;
      }

      dayButton.addEventListener('click', () => {
        state.calendarDate = date;
        state.calendarViewMode = 'month';
        $('calendarViewMode').value = 'month';
        renderCalendar();
      });

      monthGrid.appendChild(dayButton);
    }

    monthCard.appendChild(monthGrid);
    grid.appendChild(monthCard);
  }
}

export function renderWeekCalendar() {
  const grid = $('calendarGrid');
  if (!grid) return;

  grid.innerHTML = '';
  grid.classList.remove('year-view');
  grid.classList.add('week-view');

  const startDate = new Date(state.calendarDate);
  const dayOffset = (startDate.getDay() + 6) % 7;
  startDate.setDate(startDate.getDate() - dayOffset);
  startDate.setHours(0, 0, 0, 0);

  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + 6);

  const formatRangeDate = date => date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  $('calendarMonth').textContent = `${formatRangeDate(startDate)} – ${formatRangeDate(endDate)}`;
  renderMiniCalendar();

  const todayKey = getLocalDateKey(new Date());

  for (let i = 0; i < 7; i++) {
    const currentDate = new Date(startDate);
    currentDate.setDate(startDate.getDate() + i);

    const dateKey = getLocalDateKey(currentDate);
    const events = getCalendarEventsForDate(currentDate);

    const column = document.createElement('div');
    column.className = 'week-day-column';
    if (dateKey === todayKey) column.classList.add('today');

    const header = document.createElement('div');
    header.className = 'week-day-header';
    header.innerHTML = `
      <span>${WEEKDAYS_FULL[i]}</span>
      <strong>${currentDate.getDate()}</strong>
    `;
    column.appendChild(header);

    const eventsContainer = document.createElement('div');
    eventsContainer.className = 'week-day-events';

    events.deliveries.forEach(record => {
      eventsContainer.appendChild(createAcademicEventElement(record, { asButton: true }));
    });

    events.manualEvents.forEach(manualEvent => {
      eventsContainer.appendChild(createManualEventElement(manualEvent, { asButton: true }));
    });

    if (events.total === 0) {
      const emptyMessage = document.createElement('span');
      emptyMessage.className = 'week-empty-message';
      emptyMessage.textContent = 'Sin eventos';
      eventsContainer.appendChild(emptyMessage);
    }

    column.appendChild(eventsContainer);
    grid.appendChild(column);
  }
}

export function renderDayCalendar() {
  const grid = $('calendarGrid');
  if (!grid) return;

  grid.innerHTML = '';
  grid.classList.remove('year-view', 'week-view');
  grid.classList.add('day-view');

  const currentDate = new Date(state.calendarDate);
  currentDate.setHours(0, 0, 0, 0);

  const dateKey = getLocalDateKey(currentDate);
  const events = getCalendarEventsForDate(currentDate);

  $('calendarMonth').textContent = currentDate.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  renderMiniCalendar();

  const container = document.createElement('div');
  container.className = 'day-view-container';

  const header = document.createElement('div');
  header.className = 'day-view-header';
  header.innerHTML = `
    <span>${currentDate.toLocaleDateString('es-ES', { weekday: 'long' })}</span>
    <strong>${currentDate.getDate()}</strong>
  `;
  if (dateKey === getLocalDateKey(new Date())) header.classList.add('today');
  container.appendChild(header);

  const eventsContainer = document.createElement('div');
  eventsContainer.className = 'day-view-events';

  events.deliveries.forEach(record => {
    eventsContainer.appendChild(createAcademicEventElement(record, { asButton: true }));
  });

  events.manualEvents.forEach(manualEvent => {
    eventsContainer.appendChild(createManualEventElement(manualEvent, { asButton: true }));
  });

  if (events.total === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.className = 'day-empty-message';
    emptyMessage.textContent = 'No hay eventos para este día.';
    eventsContainer.appendChild(emptyMessage);
  }

  container.appendChild(eventsContainer);
  grid.appendChild(container);
}

export function renderAgendaCalendar() {
  const grid = $('calendarGrid');
  if (!grid) return;

  grid.innerHTML = '';
  grid.classList.remove('year-view', 'week-view', 'day-view');
  grid.classList.add('agenda-view');

  $('calendarMonth').textContent = 'Agenda';
  renderMiniCalendar();

  const container = document.createElement('div');
  container.className = 'agenda-view-container';

  const startDate = new Date(state.calendarDate);
  startDate.setHours(0, 0, 0, 0);

  const daysToShow = 60;
  const eventsByDate = new Map();

  for (let i = 0; i < daysToShow; i++) {
    const currentDate = new Date(startDate);
    currentDate.setDate(startDate.getDate() + i);

    const events = getCalendarEventsForDate(currentDate);
    if (events.total > 0) {
      eventsByDate.set(getLocalDateKey(currentDate), {
        date: currentDate,
        deliveries: events.deliveries,
        manualEvents: events.manualEvents
      });
    }
  }

  if (eventsByDate.size === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.className = 'agenda-empty-message';
    emptyMessage.textContent = 'No hay eventos próximos.';
    container.appendChild(emptyMessage);
  }

  eventsByDate.forEach(dayEvents => {
    const daySection = document.createElement('section');
    daySection.className = 'agenda-day-section';

    const dateHeader = document.createElement('h3');
    dateHeader.className = 'agenda-date-header';
    dateHeader.textContent = dayEvents.date.toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    daySection.appendChild(dateHeader);

    dayEvents.deliveries.forEach(record => {
      const eventElement = document.createElement('button');
      eventElement.type = 'button';
      eventElement.className = 'agenda-event academic-event';

      const iconEl = document.createElement('span');
      iconEl.className = 'agenda-event-icon';
      iconEl.textContent = '📚';

      const contentEl = document.createElement('span');
      contentEl.className = 'agenda-event-content';
      const titleEl = document.createElement('strong');
      titleEl.textContent = record.Tarea;
      const subtitleEl = document.createElement('small');

      const formattedDate = formatDateTime(record.FechaEntrega);
      const timeMatch = formattedDate.match(/·\s*(\d{2}:\d{2})/);
      const time = timeMatch ? ` · ${timeMatch[1]}` : '';

      subtitleEl.textContent = `${record.Asignatura || 'Entrega académica'}${time}`;

      contentEl.append(titleEl, subtitleEl);

      eventElement.append(iconEl, contentEl);
      eventElement.addEventListener('click', () => showDeliveryDetails(record));
      daySection.appendChild(eventElement);
    });

    dayEvents.manualEvents.forEach(manualEvent => {
      const eventElement = document.createElement('button');
      eventElement.type = 'button';
      eventElement.className = `agenda-event manual-event ${manualEvent.type}`;

      const iconEl = document.createElement('span');
      iconEl.className = 'agenda-event-icon';
      iconEl.textContent = EVENT_TYPE_ICONS[manualEvent.type] || '📌';

      const contentEl = document.createElement('span');
      contentEl.className = 'agenda-event-content';
      const titleEl = document.createElement('strong');
      titleEl.textContent = manualEvent.title;
      const subtitleEl = document.createElement('small');

      const details = [];

      if (manualEvent.time) {
        details.push(`🕒 ${manualEvent.time}`);
      }

      details.push(manualEvent.description || 'Evento personal');

      subtitleEl.textContent = details.join(' · ');

      contentEl.append(titleEl, subtitleEl);

      eventElement.append(iconEl, contentEl);
      eventElement.addEventListener('click', () => showEventDetails(manualEvent.id));
      daySection.appendChild(eventElement);
    });

    container.appendChild(daySection);
  });

  grid.appendChild(container);
}

export function renderCalendar() {
  const grid = $('calendarGrid');
  if (!grid) return;

  grid.classList.remove('year-view', 'week-view', 'day-view', 'agenda-view');

  switch (state.calendarViewMode) {
    case 'year':
      renderYearCalendar();
      break;
    case 'month':
      renderMonthCalendar();
      break;
    case 'week':
      renderWeekCalendar();
      break;
    case 'day':
      renderDayCalendar();
      break;
    case 'agenda':
      renderAgendaCalendar();
      break;
    default:
      renderMonthCalendar();
      break;
  }
}
