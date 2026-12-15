/**
 * Renderizado de todas las vistas del calendario:
 * vista anual, mensual, semanal, diaria, agenda y mini calendario.
 */

import { state } from '../state.js';
import {
  EVENT_TYPE_ICONS,
  WEEKDAYS_FULL,
  WEEKDAYS_FULL_EN,
  WEEKDAYS_SHORT,
  WEEKDAYS_SHORT_EN,
  getLocalDateKey
} from './calendar-utils.js';
import {
  getCalendarEventsForDate,
  showDeliveryDetails,
  showEventDetails
} from './calendar-events.js';
import { parseAcademicDate, toSafeDate } from '../parser.js';
import { getLanguage, t } from '../i18n.js';

const $ = id => document.getElementById(id);

function getActiveLocale() {
  return getLanguage() === 'en' ? 'en-GB' : 'es-ES';
}

function getWeekdaysShort() {
  return getLanguage() === 'en' ? WEEKDAYS_SHORT_EN : WEEKDAYS_SHORT;
}

function getWeekdaysFull() {
  return getLanguage() === 'en' ? WEEKDAYS_FULL_EN : WEEKDAYS_FULL;
}

function getEventTime(event) {
  if (event.allDay === true) {
    return null;
  }

  if (event.time) {
    return event.time;
  }

  if (event.FechaEntrega) {
    const normalized = parseAcademicDate(event.FechaEntrega) || String(event.FechaEntrega);
    if (!/T\d{2}:\d{2}| \d{1,2}:\d{2}/.test(normalized)) {
      return null;
    }
    const date = toSafeDate(normalized);
    if (!date) return null;
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  return null;
}

function sortCalendarEvents(deliveries, manualEvents) {
  const events = [
    ...deliveries.map(event => ({
      data: event,
      type: 'delivery'
    })),
    ...manualEvents.map(event => ({
      data: event,
      type: 'manual'
    }))
  ];

  return events.sort((a, b) => {
    const timeA = getEventTime(a.data);
    const timeB = getEventTime(b.data);

    // Los eventos sin hora aparecen al final
    if (!timeA && !timeB) return 0;
    if (!timeA) return 1;
    if (!timeB) return -1;

    return timeA.localeCompare(timeB);
  });
}

function dateToOrdinal(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000;
}


function getMonthMultidayLayout(startDate) {
  const visibleStart = getLocalDateKey(startDate);
  const visibleStartOrdinal = dateToOrdinal(visibleStart);
  const visibleEndOrdinal = visibleStartOrdinal + 41;

  const occupiedLanes = Array.from({ length: 6 }, () => []);
  const segments = [];
  const dayLaneCounts = Array(42).fill(0);

  const events = state.calendarEvents
    .filter(event => {
      const endDate = event.endDate || event.date;

      return (
        endDate > event.date &&
        state.activeCalendarFilters[event.type] === true &&
        dateToOrdinal(event.date) <= visibleEndOrdinal &&
        dateToOrdinal(endDate) >= visibleStartOrdinal
      );
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  events.forEach(event => {
    const eventStart = dateToOrdinal(event.date);
    const eventEnd = dateToOrdinal(event.endDate || event.date);

    const startOffset = Math.max(0, eventStart - visibleStartOrdinal);
    const endOffset = Math.min(41, eventEnd - visibleStartOrdinal);

    for (
      let week = Math.floor(startOffset / 7);
      week <= Math.floor(endOffset / 7);
      week++
    ) {
      const weekStart = week * 7;

      const columnStart = Math.max(startOffset, weekStart) - weekStart;
      const columnEnd = Math.min(endOffset, weekStart + 6) - weekStart;

      let lane = 0;

      while (
        occupiedLanes[week][lane] &&
        occupiedLanes[week][lane].some(range =>
          columnStart <= range.end && columnEnd >= range.start
        )
      ) {
        lane++;
      }

      if (!occupiedLanes[week][lane]) {
        occupiedLanes[week][lane] = [];
      }

      occupiedLanes[week][lane].push({
        start: columnStart,
        end: columnEnd
      });

      // Reservar espacio únicamente en los días
      // que atraviesa este tramo de la barra.
      for (
        let column = columnStart;
        column <= columnEnd;
        column++
      ) {
        const dayIndex = weekStart + column;

        dayLaneCounts[dayIndex] = Math.max(
          dayLaneCounts[dayIndex],
          lane + 1
        );
      }

      segments.push({
        event,
        week,
        weekStart,
        columnStart,
        columnEnd,
        lane
      });
    }
  });

  return {
    segments,
    laneCounts: occupiedLanes.map(lanes => lanes.length),
    dayLaneCounts
  };
}

function renderMonthMultidayEvents(layer, startDate, layout) {
  layout.segments.forEach(segment => {
    const {
      event,
      weekStart,
      columnStart,
      columnEnd,
      lane
    } = segment;

    const firstDate = new Date(startDate);
    firstDate.setDate(
      firstDate.getDate() + weekStart + columnStart
    );

    const lastDate = new Date(startDate);
    lastDate.setDate(
      lastDate.getDate() + weekStart + columnEnd
    );

    const firstCell = layer.parentElement.querySelector(
      `.calendar-day[data-date="${getLocalDateKey(firstDate)}"]`
    );

    const lastCell = layer.parentElement.querySelector(
      `.calendar-day[data-date="${getLocalDateKey(lastDate)}"]`
    );

    if (!firstCell || !lastCell) return;

    const layerRect = layer.getBoundingClientRect?.();
    const firstRect = firstCell.getBoundingClientRect?.();
    const lastRect = lastCell.getBoundingClientRect?.();
    if (!layerRect || !firstRect || !lastRect || layerRect.width === 0) return;

    const bar = document.createElement('button');
    bar.type = 'button';
    bar.className = `calendar-multiday-bar ${event.type}`;

    if (event.allDay === true) {
      bar.classList.add('all-day-event');
    }

    const eventLabel = event.allDay === true
      ? `${event.title} · ${t('allDay')}`
      : event.title;

    bar.textContent = eventLabel;
    bar.title = eventLabel;

    bar.style.left = `${firstRect.left - layerRect.left + 2}px`;
    bar.style.top = `${firstRect.top - layerRect.top + 42 + lane * 25}px`;
    bar.style.width = `${lastRect.right - firstRect.left - 4}px`;

    bar.addEventListener('click', clickEvent => {
      clickEvent.stopPropagation();
      showEventDetails(event.id);
    });

    layer.appendChild(bar);
  });
}


function renderWeekMultidayEvents(layer, startDate, layout) {
  // En la vista semanal solo necesitamos el primer tramo.
  layout.segments
    .filter(segment => segment.week === 0)
    .forEach(segment => {
      const {
        event,
        columnStart,
        columnEnd,
        lane
      } = segment;

      const firstDate = new Date(startDate);
      firstDate.setDate(firstDate.getDate() + columnStart);

      const lastDate = new Date(startDate);
      lastDate.setDate(lastDate.getDate() + columnEnd);

      const firstKey = getLocalDateKey(firstDate);
      const lastKey = getLocalDateKey(lastDate);

      const firstColumn = layer.parentElement.querySelector(
        `.week-day-column[data-date="${firstKey}"]`
      );

      const lastColumn = layer.parentElement.querySelector(
        `.week-day-column[data-date="${lastKey}"]`
      );

      if (!firstColumn || !lastColumn) return;

      const firstEvents = firstColumn.querySelector('.week-day-events');

      if (!firstEvents) return;

      const layerRect = layer.getBoundingClientRect?.();
      const firstRect = firstColumn.getBoundingClientRect?.();
      const lastRect = lastColumn.getBoundingClientRect?.();
      const eventsRect = firstEvents.getBoundingClientRect?.();
      if (!layerRect || !firstRect || !lastRect || !eventsRect || layerRect.width === 0) return;

      const bar = document.createElement('button');
      bar.type = 'button';
      bar.className = `calendar-multiday-bar ${event.type}`;

      if (event.allDay === true) {
        bar.classList.add('all-day-event');
      }

      const eventLabel = event.allDay === true
        ? `${event.title} · ${t('allDay')}`
        : event.title;

      bar.textContent = eventLabel;
      bar.title = eventLabel;

      bar.style.left = `${firstRect.left - layerRect.left + 2}px`;
      bar.style.top = `${eventsRect.top - layerRect.top + 8 + lane * 25}px`;
      bar.style.width = `${lastRect.right - firstRect.left - 4}px`;

      bar.addEventListener('click', clickEvent => {
        clickEvent.stopPropagation();
        showEventDetails(event.id);
      });

      layer.appendChild(bar);
    });
}

function createAcademicEventElement(record, { asButton = false, stopPropagation = false } = {}) {
  const el = document.createElement(asButton ? 'button' : 'div');
  if (asButton) el.type = 'button';

  el.className = 'calendar-event academic-event';

  const timeValue = getEventTime(record);
  const time = timeValue ? ` · ${timeValue}` : '';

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

  if (manualEvent.allDay === true) {
    el.classList.add('all-day-event');
  }

  const icon = EVENT_TYPE_ICONS[manualEvent.type] || '📌';

  const time = manualEvent.allDay === true
    ? ` · ${t('allDay')}`
    : manualEvent.time
      ? ` · ${manualEvent.time}${manualEvent.endTime ? `–${manualEvent.endTime}` : ''}`
      : '';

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
    miniMonth.textContent = state.calendarDate.toLocaleDateString(getActiveLocale(), {
      month: 'long',
      year: 'numeric'
    });
  }

  getWeekdaysShort().forEach(weekday => {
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
      currentDate.toLocaleDateString(getActiveLocale(), {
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

  getWeekdaysShort().forEach(weekday => {
    const header = document.createElement('div');
    header.className = 'calendar-weekday';
    header.textContent = weekday;
    grid.appendChild(header);
  });

  const year = state.calendarDate.getFullYear();
  const month = state.calendarDate.getMonth();

  $('calendarMonth').textContent = state.calendarDate.toLocaleDateString(getActiveLocale(), {
    month: 'long',
    year: 'numeric'
  });

  renderMiniCalendar();

  const eventsLayer = document.createElement('div');
  eventsLayer.className = 'calendar-multiday-layer';
  const firstDay = new Date(year, month, 1);
  const startDay = (firstDay.getDay() + 6) % 7;
  const startDate = new Date(year, month, 1 - startDay);
  const multidayLayout = getMonthMultidayLayout(startDate);
  const todayKey = getLocalDateKey(new Date());

  for (let i = 0; i < 42; i++) {
    const currentDate = new Date(startDate);
    currentDate.setDate(startDate.getDate() + i);

    const dateKey = getLocalDateKey(currentDate);
    const day = document.createElement('div');
    day.className = 'calendar-day';
    day.dataset.date = dateKey;

    if (currentDate.getMonth() !== month) day.classList.add('other-month');
    if (dateKey === todayKey) day.classList.add('today');

    day.innerHTML = `
      <div class="calendar-day-number">
        <span>${currentDate.getDate()}</span>
        <span class="calendar-event-indicator hidden"></span>
      </div>
    `;

    const dayEvents = getCalendarEventsForDate(currentDate);

    const reservedSpace = multidayLayout.dayLaneCounts[i] * 25;

    const eventsContainer = document.createElement('div');
    eventsContainer.className = 'calendar-day-events';
    eventsContainer.style.paddingTop = `${reservedSpace}px`;

    day.appendChild(eventsContainer);

    sortCalendarEvents(dayEvents.deliveries, dayEvents.manualEvents)
      .forEach(event => {
        let eventElement;

        if (event.type === 'delivery') {
          eventElement = createAcademicEventElement(event.data, {
            asButton: false,
            stopPropagation: true
          });
        } else {
          // Los eventos de varios días se dibujan como barras.
          if (event.data.endDate && event.data.endDate > event.data.date) {
            return;
          }

          eventElement = createManualEventElement(event.data, {
            asButton: false,
            stopPropagation: true
          });
        }

        eventElement.style.marginTop = '0';

        eventsContainer.appendChild(eventElement);
      });

    const indicator = day.querySelector('.calendar-event-indicator');

    if (dayEvents.total > 0) {
      indicator.classList.remove('hidden');
    }

    grid.appendChild(day);
  }
  grid.appendChild(eventsLayer);
  renderMonthMultidayEvents(
    eventsLayer,
    startDate,
    multidayLayout
  );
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
    monthTitle.textContent = monthDate.toLocaleDateString(getActiveLocale(), { month: 'long' });

    monthTitle.addEventListener('click', () => {
      state.calendarDate = new Date(year, month, 1);
      state.calendarViewMode = 'month';
      $('calendarViewMode').value = 'month';
      renderCalendar();
    });

    monthCard.appendChild(monthTitle);

    const monthGrid = document.createElement('div');
    monthGrid.className = 'year-month-grid';

    getWeekdaysShort().forEach(label => {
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
        dayButton.title = `${events.total} ${t('eventsCount')}`;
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

  const formatRangeDate = date => date.toLocaleDateString(getActiveLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  $('calendarMonth').textContent = `${formatRangeDate(startDate)} – ${formatRangeDate(endDate)}`;
  renderMiniCalendar();

  const eventsLayer = document.createElement('div');
  eventsLayer.className = 'week-multiday-layer';

  const multidayLayout = getMonthMultidayLayout(startDate);

  const todayKey = getLocalDateKey(new Date());

  for (let i = 0; i < 7; i++) {
    const currentDate = new Date(startDate);
    currentDate.setDate(startDate.getDate() + i);

    const dateKey = getLocalDateKey(currentDate);
    const events = getCalendarEventsForDate(currentDate);

    const column = document.createElement('div');
    column.className = 'week-day-column';
    column.dataset.date = dateKey;
    if (dateKey === todayKey) column.classList.add('today');

    const header = document.createElement('div');
    header.className = 'week-day-header';
    header.innerHTML = `
      <span>${getWeekdaysFull()[i]}</span>
        <strong>${currentDate.getDate()}</strong>
    `;
    column.appendChild(header);

    const eventsContainer = document.createElement('div');
    eventsContainer.className = 'week-day-events';

    const reservedSpace = multidayLayout.dayLaneCounts[i] * 25;
    eventsContainer.style.paddingTop = `${8 + reservedSpace}px`;

    sortCalendarEvents(events.deliveries, events.manualEvents)
      .forEach(event => {
        if (event.type === 'delivery') {
          eventsContainer.appendChild(
            createAcademicEventElement(event.data, { asButton: true })
          );
        } else {
          // Los eventos multidía se representarán mediante barras.
          if (event.data.endDate && event.data.endDate > event.data.date) {
            return;
          }

          eventsContainer.appendChild(
            createManualEventElement(event.data, { asButton: true })
          );
        }
      });

    if (events.total === 0) {
      const emptyMessage = document.createElement('span');
      emptyMessage.className = 'week-empty-message';
      emptyMessage.textContent = t('noEventsWeek');
      eventsContainer.appendChild(emptyMessage);
    }

    column.appendChild(eventsContainer);
    grid.appendChild(column);
  }
  grid.appendChild(eventsLayer);

  renderWeekMultidayEvents(
    eventsLayer,
    startDate,
    multidayLayout
  );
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

  $('calendarMonth').textContent = currentDate.toLocaleDateString(getActiveLocale(), {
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
    <span>${currentDate.toLocaleDateString(getActiveLocale(), { weekday: 'long' })}</span>
    <strong>${currentDate.getDate()}</strong>
  `;
  if (dateKey === getLocalDateKey(new Date())) header.classList.add('today');
  container.appendChild(header);

  const eventsContainer = document.createElement('div');
  eventsContainer.className = 'day-view-events';

  sortCalendarEvents(events.deliveries, events.manualEvents)
    .forEach(event => {
      if (event.type === 'delivery') {
        eventsContainer.appendChild(
          createAcademicEventElement(event.data, { asButton: true })
        );
      } else {
        const manualEvent = event.data;
        const eventElement = createManualEventElement(manualEvent, {
          asButton: true
        });

        const eventEndDate = manualEvent.endDate || manualEvent.date;

        if (eventEndDate > manualEvent.date) {
          const startDate = new Date(`${manualEvent.date}T00:00:00`);
          const endDate = new Date(`${eventEndDate}T00:00:00`);

          const formatDay = date => date.toLocaleDateString(getActiveLocale(), {
            day: 'numeric',
            month: 'short'
          });

          const durationInfo = document.createElement('small');
          durationInfo.className = 'day-event-duration';

          if (dateKey === manualEvent.date) {
            durationInfo.textContent =
              `📅 ${t('startsToday')} · ${t('untilDate').replace('{date}', formatDay(endDate))}`;
          } else if (dateKey === eventEndDate) {
            durationInfo.textContent =
              `📅 ${t('endsToday')} · ${t('fromDate').replace('{date}', formatDay(startDate))}`;
          } else {
            durationInfo.textContent =
              `📅 ${t('continues')} · ${formatDay(startDate)} – ${formatDay(endDate)}`;
          }

          eventElement.appendChild(durationInfo);
        }

        eventsContainer.appendChild(eventElement);
      }
    });

  if (events.total === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.className = 'day-empty-message';
    emptyMessage.textContent = t('noEventsDay');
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

  $('calendarMonth').textContent = t('viewAgenda');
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
    emptyMessage.textContent = t('noUpcomingEvents');
    container.appendChild(emptyMessage);
  }

  eventsByDate.forEach(dayEvents => {
    const daySection = document.createElement('section');
    daySection.className = 'agenda-day-section';

    const dateHeader = document.createElement('h3');
    dateHeader.className = 'agenda-date-header';
    dateHeader.textContent = dayEvents.date.toLocaleDateString(getActiveLocale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    daySection.appendChild(dateHeader);


    sortCalendarEvents(dayEvents.deliveries, dayEvents.manualEvents)
      .forEach(event => {
        if (event.type === 'delivery') {
          const record = event.data;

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

          const timeValue = getEventTime(record);
          const time = timeValue ? ` · ${timeValue}` : '';

          subtitleEl.textContent = `${record.Asignatura || t('academicAssignment')}${time}`;

          contentEl.append(titleEl, subtitleEl);
          eventElement.append(iconEl, contentEl);

          eventElement.addEventListener('click', () => showDeliveryDetails(record));

          daySection.appendChild(eventElement);

        } else {
          const manualEvent = event.data;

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

          const eventEndDate = manualEvent.endDate || manualEvent.date;

          const agendaDateKey = getLocalDateKey(dayEvents.date);

          const isMultiday = eventEndDate > manualEvent.date;

          let eventStatus = '';

          if (isMultiday) {
            if (agendaDateKey === manualEvent.date) {
              eventStatus = t('startsToday');
            } else if (agendaDateKey === eventEndDate) {
              eventStatus = t('endsToday');
            } else {
              eventStatus = t('inProgress');
            }
          }

          if (eventStatus) {
            const statusEl = document.createElement('span');
            statusEl.className = 'agenda-event-status';
            statusEl.textContent = eventStatus;

            titleEl.appendChild(statusEl);
          }

          const dateRange = eventEndDate !== manualEvent.date
            ? `📅 ${manualEvent.date} – ${eventEndDate}`
            : '';

          const details = [];

          if (dateRange) {
            details.push(dateRange);
          }

          if (manualEvent.allDay === true) {
            details.push(`📅 ${t('allDay')}`);
          } else if (manualEvent.time) {
            const timeRange = manualEvent.endTime
              ? `${manualEvent.time}–${manualEvent.endTime}`
              : manualEvent.time;

            details.push(`🕒 ${timeRange}`);
          }

          details.push(manualEvent.description || t('personalEvent'));

          subtitleEl.textContent = details.join(' · ');

          contentEl.append(titleEl, subtitleEl);
          eventElement.append(iconEl, contentEl);

          eventElement.addEventListener('click', () => showEventDetails(manualEvent.id));

          daySection.appendChild(eventElement);
        }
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
