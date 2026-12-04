import {
  computeTerm,
  formatShortDate,
  normalizeRecord,
  mergeRecords,
  parseCSV,
  exportToCSV
} from './parser.js?v=20261201b';

const STORAGE_KEY = 'thepower_grades_data_v3';
const DATES_KEY = 'thepower_term_dates_v1';
const CALENDAR_EVENTS_KEY = 'aulink_calendar_events_v1';
const CALENDAR_FILTERS_KEY = 'aulink_calendar_filters_v1';

let calendarEvents = [];
let selectedCalendarEventId = null;
let allRecords = [];
let filteredRecords = [];
let activeTerm = '';
let calendarDate = new Date();
let sortState = { key: 'FechaTimestamp', asc: false };
let extensionState = {
  available: false,
  detectedTabs: [],
  lastSync: null
};
let isSyncing = false;
let syncTimeoutId = null;

// Filtros activos del calendario
let activeCalendarFilters = {
  academico: true,
  examen: true,
  estudio: true,
  personal: true,
  recordatorio: true
};

let calendarAcademicFilters = {
  subject: '',
  status: '',
  minGrade: '',
  maxGrade: ''
};

const $ = id => document.getElementById(id);

function getTermCutoffs() {
  return {
    t1: $('dateT1').value || '2026-11-23',
    t2: $('dateT2').value || '2027-02-19',
    t3: $('dateT3').value || '2027-06-18'
  };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDateTime(dateValue) {
  if (!dateValue) return '-';

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) {
    return formatShortDate(dateValue);
  }

  const formattedDate = date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });

  // Si el origen solo proporciona una fecha, no inventar una hora.
  const hasTime = /T\d{2}:\d{2}| \d{1,2}:\d{2}/.test(String(dateValue));

  if (!hasTime) return formattedDate;

  const formattedTime = date.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });

  return `${formattedDate} · ${formattedTime} h`;
}

function loadRecords(records, sourceName = 'Sesión guardada', { persist = true, savedDate = null } = {}) {
  allRecords = records;
  const displayDate = savedDate || new Date().toLocaleString('es-ES');

  if (persist) {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ records, sourceName, date: displayDate })
    );
  }

  $('onboarding').classList.add('hidden');
  $('dashboard').classList.remove('hidden');
  $('btnToggleDates').classList.remove('hidden');
  $('btnExport').classList.remove('hidden');
  $('btnClear').classList.remove('hidden');
  $('lastUpdate').textContent = `Origen activo: ${sourceName} · ${records.length} registros (${displayDate})`;

  populateSubjectSelect();
  populateCalendarSubjectFilter();
  updateTermCounters();
  applyFilters();
}

function showSyncBanner(message, type = 'info', actionLink = null) {
  const banner = $('syncBanner');
  const textEl = $('syncBannerText');
  const actionEl = $('syncBannerAction');
  if (!banner || !textEl) return;

  banner.className = `sync-banner sync-banner-${type}`;
  textEl.textContent = message;

  if (actionEl) {
    if (actionLink?.href && actionLink?.label) {
      actionEl.href = actionLink.href;
      actionEl.textContent = actionLink.label;
      actionEl.classList.remove('hidden');
    } else {
      actionEl.classList.add('hidden');
    }
  }

  banner.classList.remove('hidden');
}

function hideSyncBanner() {
  const banner = $('syncBanner');
  if (banner) banner.classList.add('hidden');
}

function setSyncLoading(loading) {
  isSyncing = loading;
  if (syncTimeoutId) {
    clearTimeout(syncTimeoutId);
    syncTimeoutId = null;
  }

  const headerBtn = $('btnSyncExtension');
  const onboardingBtn = $('btnOnboardingSync');
  [headerBtn, onboardingBtn].forEach(btn => {
    if (!btn) return;
    btn.disabled = loading;
    const labelEl = btn.querySelector('.sync-btn-label');
    if (labelEl) {
      labelEl.textContent = loading ? 'Sincronizando…' : btn.dataset.defaultLabel;
    }
  });
}

function updateExtensionUI() {
  const statusPill = $('extensionStatusBadge');
  const onboardingHint = $('onboardingExtHint');
  const onboardingInstallGuide = $('onboardingInstallGuide');
  const onboardingBtn = $('btnOnboardingSync');
  const detected = extensionState.detectedTabs || [];

  if (!extensionState.available) {
    if (statusPill) {
      statusPill.textContent = 'Extensión no detectada';
      statusPill.className = 'ext-badge ext-badge-warn';
    }
    if (onboardingHint) {
      onboardingHint.textContent = 'Instala la extensión de Chrome incluida en la carpeta extension/ para sincronizar tus notas en un clic.';
    }
    if (onboardingInstallGuide) onboardingInstallGuide.classList.remove('hidden');
    if (onboardingBtn) onboardingBtn.dataset.defaultLabel = 'Comprobar extensión';
  } else if (detected.length > 0) {
    const platformName = detected[0].platformName || 'ThePower';
    if (statusPill) {
      statusPill.textContent = `${platformName} detectado`;
      statusPill.className = 'ext-badge ext-badge-ok';
    }
    if (onboardingHint) {
      onboardingHint.textContent = `Plataforma detectada (${platformName}). Pulsa el botón para importar y actualizar tus notas automáticamente.`;
    }
    if (onboardingInstallGuide) onboardingInstallGuide.classList.add('hidden');
    if (onboardingBtn) onboardingBtn.dataset.defaultLabel = 'Sincronizar notas ahora';
  } else {
    if (statusPill) {
      statusPill.textContent = 'Extensión lista · Abre ThePower';
      statusPill.className = 'ext-badge ext-badge-idle';
    }
    if (onboardingHint) {
      onboardingHint.textContent = 'Extensión conectada. Abre app.thepowermba.com en otra pestaña y entra en tus entregas para sincronizar en un clic.';
    }
    if (onboardingInstallGuide) onboardingInstallGuide.classList.add('hidden');
    if (onboardingBtn) onboardingBtn.dataset.defaultLabel = 'Sincronizar notas ahora';
  }

  if (!isSyncing) {
    setSyncLoading(false);
  }
}

function triggerOneClickSync() {
  if (isSyncing) return;

  if (!extensionState.available) {
    window.dispatchEvent(new CustomEvent('gestor-notas:ping'));
    showSyncBanner(
      'No se detecta la extensión de Chrome en esta pestaña. Carga la carpeta extension/ en chrome://extensions (Modo desarrollador) y recarga esta página.',
      'warn'
    );
    return;
  }

  setSyncLoading(true);
  showSyncBanner('Conectando con la plataforma compatible y obteniendo entregas…', 'info');

  syncTimeoutId = setTimeout(() => {
    if (!isSyncing) return;
    setSyncLoading(false);
    showSyncBanner(
      'La extensión tardó demasiado en responder. Asegúrate de tener ThePower abierto e intenta de nuevo.',
      'warn',
      { href: 'https://app.thepowermba.com/', label: 'Abrir ThePower' }
    );
  }, 20000);

  window.dispatchEvent(new CustomEvent('gestor-notas:request-sync'));
}

function recalculateAllTerms() {
  const cutoffs = getTermCutoffs();
  allRecords = allRecords.map(r => ({
    ...r,
    Trimestre: r.FechaEntrega ? computeTerm(r.FechaEntrega, cutoffs) : r.Trimestre
  }));
  updateTermCounters();
  applyFilters();
}

function updateTermCounters() {
  $('countAll').textContent = `(${allRecords.length})`;
  $('countT1').textContent = `(${allRecords.filter(r => r.Trimestre === '1º Trimestre').length})`;
  $('countT2').textContent = `(${allRecords.filter(r => r.Trimestre === '2º Trimestre').length})`;
  $('countT3').textContent = `(${allRecords.filter(r => r.Trimestre === '3º Trimestre').length})`;
}

function populateSubjectSelect() {
  const subjects = [...new Set(allRecords.map(r => r.Asignatura))].sort();
  const select = $('subjectSelect');
  select.innerHTML = '<option value="">Todas las asignaturas</option>';
  subjects.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = s;
    select.appendChild(opt);
  });
}


function populateCalendarSubjectFilter() {
  const select = $('calendarSubjectFilter');

  if (!select) return;

  const selectedSubject = select.value;

  const subjects = [...new Set(
    allRecords
      .map(record => record.Asignatura)
      .filter(subject => subject && subject.trim())
  )].sort((a, b) => a.localeCompare(b, 'es'));

  select.innerHTML = '<option value="">Todas las asignaturas</option>';

  subjects.forEach(subject => {
    const option = document.createElement('option');
    option.value = subject;
    option.textContent = subject;
    select.appendChild(option);
  });

  select.value = subjects.includes(selectedSubject)
    ? selectedSubject
    : '';
}


function renderSubjectCards(baseRecords) {
  const bySubject = {};
  baseRecords.forEach(r => {
    if (!bySubject[r.Asignatura]) bySubject[r.Asignatura] = [];
    bySubject[r.Asignatura].push(r);
  });

  const grid = $('subjectsGrid');
  grid.innerHTML = '';

  Object.entries(bySubject)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .forEach(([subject, items]) => {
      const graded = items.filter(i => i.NotaNum !== null);
      const avg = graded.length
        ? graded.reduce((acc, i) => acc + i.NotaNum, 0) / graded.length
        : null;

      const card = document.createElement('div');
      card.className = 'subject-card';
      if ($('subjectSelect').value === subject) card.classList.add('active');

      const pct = avg !== null ? Math.min(100, Math.max(0, avg * 10)) : 0;

      card.innerHTML = `
        <div class="subject-top">
          <div class="subject-name">${escapeHtml(subject)}</div>
          <div class="subject-avg">${avg !== null ? avg.toFixed(2) : 'S/C'}</div>
        </div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="subject-meta">
          <span>${graded.length}/${items.length} calificadas</span>
          <span>${items.filter(i => i.Estado === 'APPROVED').length} aprobadas</span>
        </div>
      `;

      card.addEventListener('click', () => {
        $('subjectSelect').value = $('subjectSelect').value === subject ? '' : subject;
        applyFilters();
      });

      grid.appendChild(card);
    });
}

function applyFilters() {
  const q = $('searchInput').value.toLowerCase().trim();
  const subject = $('subjectSelect').value;
  const status = $('statusSelect').value;
  const minG = $('minGrade').value !== '' ? parseFloat($('minGrade').value) : null;
  const maxG = $('maxGrade').value !== '' ? parseFloat($('maxGrade').value) : null;

  const termRecords = activeTerm
    ? allRecords.filter(r => r.Trimestre === activeTerm)
    : allRecords;

  filteredRecords = termRecords.filter(r => {
    if (subject && r.Asignatura !== subject) return false;
    if (status === 'CALIFICADA' && r.NotaNum === null) return false;
    if (status === 'SIN_CALIFICAR' && r.NotaNum !== null) return false;
    if (status && status !== 'CALIFICADA' && status !== 'SIN_CALIFICAR' && r.Estado !== status) return false;
    if (minG !== null && (r.NotaNum === null || r.NotaNum < minG)) return false;
    if (maxG !== null && (r.NotaNum === null || r.NotaNum > maxG)) return false;
    if (q && !`${r.Asignatura} ${r.Modulo} ${r.Tarea}`.toLowerCase().includes(q)) return false;
    return true;
  });

  sortRecords();
  updateKPIs();
  renderSubjectCards(termRecords);
  renderTable();
}


function searchCalendarEvents() {
  const input = $('calendarSearchInput');
  const resultsContainer = $('calendarSearchResults');

  if (!input || !resultsContainer) return;

  const normalizeText = (value) => {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  };

  const query = normalizeText(input.value);

  resultsContainer.innerHTML = '';

  if (!query) {
    resultsContainer.classList.add('hidden');
    return;
  }

  const results = [];

  // Buscar entregas académicas en todos los trimestres.
  if (activeCalendarFilters.academico) {
    allRecords.forEach(record => {
      const searchableText = normalizeText(
        `${record.Tarea} ${record.Asignatura} ${record.Modulo}`
      );

      const dateKey = String(record.FechaEntrega || '').slice(0, 10);

      if (
        searchableText.includes(query) &&
        dateKey &&
        matchesCalendarAcademicFilters(record)
      ) {
        results.push({
          kind: 'academic',
          title: record.Tarea || 'Entrega académica',
          subtitle: record.Asignatura || record.Modulo || 'Sin asignatura',
          date: dateKey,
          record
        });
      }
    });
  }

  // Buscar eventos manuales de todas las fechas.
  calendarEvents.forEach(event => {
    if (activeCalendarFilters[event.type] !== true) return;

    const searchableText = normalizeText(
      `${event.title} ${event.description}`
    );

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

  // Ordenar resultados por fecha.
  results.sort((a, b) => a.date.localeCompare(b.date));

  resultsContainer.classList.remove('hidden');

  if (results.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'calendar-search-empty';
    empty.textContent = 'No se encontraron resultados.';
    resultsContainer.appendChild(empty);
    return;
  }

  // Crear cada resultado.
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
      : date.toLocaleDateString('es-ES', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });

    const meta = document.createElement('span');
    meta.className = 'calendar-search-result-meta';

    const category = result.kind === 'academic'
      ? '📚 Entrega'
      : `📌 ${result.event.type}`;

    meta.textContent = `${category} · ${result.subtitle} · ${formattedDate}`;

    item.appendChild(title);
    item.appendChild(meta);

    const openResult = () => {
      calendarDate = new Date(`${result.date}T12:00:00`);

      renderCalendar();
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

function sortRecords() {
  const { key, asc } = sortState;
  filteredRecords.sort((a, b) => {
    let va = a[key];
    let vb = b[key];
    if (key === 'NotaNum' || key === 'FechaTimestamp') {
      va = va ?? -1;
      vb = vb ?? -1;
      return asc ? va - vb : vb - va;
    }
    return asc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
  });
}

function updateKPIs() {
  const graded = filteredRecords.filter(r => r.NotaNum !== null);
  const approved = filteredRecords.filter(r => r.Estado === 'APPROVED').length;
  const pending = filteredRecords.filter(r => r.NotaNum === null).length;

  $('kpiTotal').textContent = filteredRecords.length;
  $('kpiApproved').textContent = `${approved} aprobadas`;
  $('kpiPending').textContent = pending;

  if (graded.length > 0) {
    const sum = graded.reduce((acc, r) => acc + r.NotaNum, 0);
    $('kpiAvg').textContent = (sum / graded.length).toFixed(2);
    $('kpiAvgSub').textContent = `Sobre ${graded.length} calificadas`;
    $('kpiMax').textContent = Math.max(...graded.map(r => r.NotaNum)).toFixed(2);
    $('kpiMin').textContent = `Mínima: ${Math.min(...graded.map(r => r.NotaNum)).toFixed(2)}`;
  } else {
    $('kpiAvg').textContent = '-';
    $('kpiAvgSub').textContent = '0 entregas calificadas';
    $('kpiMax').textContent = '-';
    $('kpiMin').textContent = 'Mínima: -';
  }
}

function renderTable() {
  const tbody = $('tableBody');
  tbody.innerHTML = '';

  if (filteredRecords.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No hay entregas que coincidan con los filtros actuales.</td></tr>';
    return;
  }

  filteredRecords.forEach(r => {
    const tr = document.createElement('tr');

    let badgeClass = 'badge-other';
    if (r.Estado === 'APPROVED') badgeClass = 'badge-approved';
    else if (r.NotaNum === null) badgeClass = 'badge-pending';

    let gradeHtml = '<span class="grade-none">Sin calificar</span>';
    if (r.NotaNum !== null) {
      let cls = 'grade-mid';
      if (r.NotaNum >= 8.5) cls = 'grade-high';
      else if (r.NotaNum < 5) cls = 'grade-low';
      gradeHtml = `<span class="grade-pill ${cls}">${r.NotaNum.toFixed(2)}</span>`;
    }

    const hasDetails = r.Criterios.length > 0 || r.Feedback;
    const rubricTag = hasDetails ? '<span class="tag-rubric">Ver rúbrica</span>' : '';

    tr.innerHTML = `
      <td><span class="badge badge-term">${escapeHtml(r.Trimestre)}</span></td>
      <td class="date-cell">${formatDateTime(r.FechaEntrega)}</td>
      <td><strong>${escapeHtml(r.Asignatura)}</strong></td>
      <td>${escapeHtml(r.Modulo)}</td>
      <td>${escapeHtml(r.Tarea)}${rubricTag}</td>
      <td><span class="badge ${badgeClass}">${escapeHtml(r.Estado)}</span></td>
      <td>${gradeHtml}</td>
    `;

    tr.addEventListener('click', () => openModal(r));
    tbody.appendChild(tr);
  });
}

function openModal(record) {
  $('modalSubject').textContent = `${record.Asignatura} • ${record.Trimestre}`;
  $('modalTitle').textContent = record.Tarea;
  $('modalModule').textContent = `Módulo: ${record.Modulo} | Fecha: ${formatDateTime(record.FechaEntrega)}`;
  $('modalScore').textContent = record.NotaNum !== null ? record.NotaNum.toFixed(2) : 'S/C';

  const badgeClass = record.Estado === 'APPROVED' ? 'badge-approved' : 'badge-pending';
  $('modalStatusBadge').innerHTML = `<span class="badge ${badgeClass}">${escapeHtml(record.Estado)}</span>`;

  const criteriaContainer = $('modalCriteria');
  if (record.Criterios.length === 0) {
    criteriaContainer.innerHTML = '<p class="feedback-empty">Esta entrega no tiene criterios de evaluación registrados.</p>';
  } else {
    criteriaContainer.innerHTML = record.Criterios.map(c => {
      const obt = c.obtenido !== null && c.obtenido !== undefined ? Number(c.obtenido) : null;
      const max = Number(c.maximo) || 0;
      const pct = obt !== null && max > 0 ? Math.min(100, Math.max(0, (obt / max) * 100)) : 0;
      const scoreLabel = obt !== null ? `${obt} / ${max}` : `Pendiente (máx. ${max})`;

      return `
        <div class="criterion-item">
          <div class="criterion-top">
            <span class="criterion-name">${escapeHtml(c.criterio)}</span>
            <span class="criterion-score">${scoreLabel}</span>
          </div>
          <div class="progress-bar progress-bar-compact">
            <div class="progress-fill" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  const feedbackContainer = $('modalFeedback');
  if (record.Feedback && String(record.Feedback).trim() !== '') {
    const temp = document.createElement('div');
    temp.innerHTML = record.Feedback;
    feedbackContainer.innerHTML = `<div class="feedback-box">${escapeHtml(temp.textContent || record.Feedback)}</div>`;
  } else {
    feedbackContainer.innerHTML = '<p class="feedback-empty">El profesor no dejó comentarios escritos en esta entrega.</p>';
  }

  $('detailModal').classList.remove('hidden');
}

function closeModal() {
  $('detailModal').classList.add('hidden');
}

function openInstallModal() {
  const modal = $('installModal');
  const body = $('installModalBody');
  const guide = $('onboardingInstallGuide');
  if (!modal || !body || !guide) return;

  body.innerHTML = '';
  const cloned = guide.cloneNode(true);
  cloned.removeAttribute('id');
  cloned.classList.remove('hidden');
  body.appendChild(cloned);
  modal.classList.remove('hidden');
}

function closeInstallModal() {
  $('installModal')?.classList.add('hidden');
}
// =========================================
// CALENDARIO ACADÉMICO
// =========================================

function showCalendar() {
  $('onboarding').classList.add('hidden');
  $('dashboard').classList.add('hidden');
  $('calendarView').classList.remove('hidden');

  renderCalendar();
}

function showDashboard() {
  $('calendarView').classList.add('hidden');

  if (allRecords.length > 0) {
    $('dashboard').classList.remove('hidden');
  } else {
    $('onboarding').classList.remove('hidden');
  }
}

function getLocalDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}


function matchesCalendarAcademicFilters(record) {
  const filters = calendarAcademicFilters;

  // Filtrar por asignatura.
  if (filters.subject && record.Asignatura !== filters.subject) {
    return false;
  }

  // Filtrar por estado.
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

  // Filtrar por nota mínima.
  const minGrade = filters.minGrade !== ''
    ? Number(filters.minGrade)
    : null;

  if (
    minGrade !== null &&
    (record.NotaNum == null || record.NotaNum < minGrade)
  ) {
    return false;
  }

  // Filtrar por nota máxima.
  const maxGrade = filters.maxGrade !== ''
    ? Number(filters.maxGrade)
    : null;

  if (
    maxGrade !== null &&
    (record.NotaNum == null || record.NotaNum > maxGrade)
  ) {
    return false;
  }

  return true;
}

function renderMiniCalendar() {
  const grid = $('miniCalendarGrid');

  if (!grid) return;

  grid.innerHTML = '';

  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();

  const miniMonth = $('miniCalendarMonth');

  if (miniMonth) {
    miniMonth.textContent = calendarDate.toLocaleDateString('es-ES', {
      month: 'long',
      year: 'numeric'
    });
  }

  const weekdays = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

  // Encabezados de los días de la semana.
  weekdays.forEach(weekday => {
    const header = document.createElement('div');
    header.className = 'mini-calendar-weekday';
    header.textContent = weekday;
    grid.appendChild(header);
  });

  // Calcular el primer día visible del mini calendario.
  const firstDay = new Date(year, month, 1);
  const startDay = (firstDay.getDay() + 6) % 7;
  const startDate = new Date(year, month, 1 - startDay);

  const todayKey = getLocalDateKey(new Date());
  const selectedKey = getLocalDateKey(calendarDate);

  // Generar las seis semanas.
  for (let i = 0; i < 42; i++) {
    const currentDate = new Date(startDate);
    currentDate.setDate(startDate.getDate() + i);

    const dateKey = getLocalDateKey(currentDate);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mini-calendar-day';
    button.textContent = currentDate.getDate();

    if (currentDate.getMonth() !== month) {
      button.classList.add('other-month');
    }

    if (dateKey === todayKey) {
      button.classList.add('today');
    }

    if (dateKey === selectedKey) {
      button.classList.add('selected');
    }

    button.setAttribute(
      'aria-label',
      currentDate.toLocaleDateString('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      })
    );

    // Al pulsar un día, actualizar el calendario principal.
    button.addEventListener('click', () => {
      calendarDate = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth(),
        currentDate.getDate()
      );

      renderCalendar();
    });

    grid.appendChild(button);
  }
}

function renderCalendar() {
  const grid = $('calendarGrid');

  // Mantener los encabezados de los días de la semana.
  grid.querySelectorAll('.calendar-day').forEach(day => day.remove());

  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();

  $('calendarMonth').textContent = calendarDate.toLocaleDateString('es-ES', {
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

    if (currentDate.getMonth() !== month) {
      day.classList.add('other-month');
    }

    if (dateKey === todayKey) {
      day.classList.add('today');
    }

    day.innerHTML = `
      <div class="calendar-day-number">
        <span>${currentDate.getDate()}</span>
        <span class="calendar-event-count hidden"></span>
      </div>
    `;


    // Mostrar entregas que cumplan los filtros académicos.
    const deliveries = allRecords.filter(record => {
      // Comprobar si las entregas académicas están activadas.
      if (!activeCalendarFilters.academico) return false;

      if (!record.FechaEntrega) return false;

      // Comprobar que la entrega corresponde a este día.
      if (String(record.FechaEntrega).slice(0, 10) !== dateKey) {
        return false;
      }

      // Aplicar asignatura, estado y rango de notas.
      return matchesCalendarAcademicFilters(record);
    });


    deliveries.forEach(record => {
      const event = document.createElement('div');

      event.className = 'calendar-event academic-event';
      event.textContent = `📚 ${record.Tarea}`;
      event.title = `${record.Asignatura} - ${record.Tarea}`;
      event.style.cursor = 'pointer';

      event.addEventListener('click', (clickEvent) => {
        clickEvent.stopPropagation();
        showDeliveryDetails(record);
      });

      day.appendChild(event);
    });

    // Mostrar eventos creados manualmente
    const manualEvents = calendarEvents.filter(event => {
      return (
        event.date === dateKey &&
        activeCalendarFilters[event.type] === true
      );
    });

    manualEvents.forEach(manualEvent => {
      const eventElement = document.createElement('div');

      eventElement.className = `calendar-event manual-event ${manualEvent.type}`;

      const icons = {
        examen: '📝',
        estudio: '📖',
        personal: '👤',
        recordatorio: '🔔'
      };

      eventElement.textContent =
        `${icons[manualEvent.type] || '📌'} ${manualEvent.title}`;

      eventElement.title = manualEvent.description
        ? `${manualEvent.title} - ${manualEvent.description}`
        : manualEvent.title;

      eventElement.style.cursor = 'pointer';

      eventElement.addEventListener('click', (event) => {
        event.stopPropagation();
        showEventDetails(manualEvent.id);
      });

      day.appendChild(eventElement);
    });

    // Actualizar el contador de eventos del día.
    const eventCount = deliveries.length + manualEvents.length;
    const countElement = day.querySelector('.calendar-event-count');

    if (eventCount > 0) {
      countElement.textContent = eventCount;
      countElement.classList.remove('hidden');
    }

    grid.appendChild(day);
  }
}

function changeCalendarMonth(amount) {
  calendarDate.setMonth(calendarDate.getMonth() + amount);
  renderCalendar();
}

// =========================================
// GESTIÓN DE EVENTOS MANUALES
// =========================================

function loadCalendarEvents() {
  try {
    const savedEvents = localStorage.getItem(CALENDAR_EVENTS_KEY);
    calendarEvents = savedEvents ? JSON.parse(savedEvents) : [];

    if (!Array.isArray(calendarEvents)) {
      calendarEvents = [];
    }
  } catch (error) {
    console.error('Error al cargar los eventos:', error);
    calendarEvents = [];
  }
}

// =========================================
// PERSISTENCIA DE FILTROS DEL CALENDARIO
// =========================================

function loadCalendarFilters() {
  try {
    const savedFilters = localStorage.getItem(CALENDAR_FILTERS_KEY);

    if (savedFilters) {
      const parsedFilters = JSON.parse(savedFilters);

      activeCalendarFilters = {
        academico: parsedFilters.academico !== false,
        examen: parsedFilters.examen !== false,
        estudio: parsedFilters.estudio !== false,
        personal: parsedFilters.personal !== false,
        recordatorio: parsedFilters.recordatorio !== false
      };
    }
  } catch (error) {
    console.error('Error al cargar los filtros:', error);
  }
}

function saveCalendarFilters() {
  localStorage.setItem(
    CALENDAR_FILTERS_KEY,
    JSON.stringify(activeCalendarFilters)
  );
}

function saveCalendarEvents() {
  localStorage.setItem(
    CALENDAR_EVENTS_KEY,
    JSON.stringify(calendarEvents)
  );
}

function openEventModal() {
  $('eventForm').reset();
  $('eventId').value = '';

  $('eventModalTitle').textContent = 'Nuevo evento';
  $('eventDate').value = getLocalDateKey(new Date());

  $('eventModal').classList.remove('hidden');
  $('eventTitle').focus();
}

// =========================================
// DETALLES DE ENTREGAS ACADÉMICAS
// =========================================

function showDeliveryDetails(record) {
  selectedCalendarEventId = null;

  // Ocultar las acciones de edición y eliminación.
  $('btnEditEvent').classList.add('hidden');
  $('btnDeleteEvent').classList.add('hidden');

  // Mostrar la información académica.
  $('academicDetailInfo').classList.remove('hidden');

  // Formatear la fecha de entrega.
  const formattedDate = record.FechaEntrega
    ? formatDateTime(record.FechaEntrega)
    : 'Sin fecha';

  $('detailEventTitle').textContent = record.Tarea || 'Sin título';
  $('detailEventDate').textContent = formattedDate;
  $('detailEventType').textContent = 'Entrega académica';
  $('detailEventDescription').textContent =
    record.Asignatura || 'Sin asignatura';

  $('detailEventModule').textContent = record.Modulo || 'Sin módulo';
  $('detailEventStatus').textContent = record.Estado || 'Sin estado';

  $('detailEventGrade').textContent =
    record.NotaNum !== null && record.NotaNum !== undefined
      ? record.NotaNum
      : 'Sin calificación';


  const feedbackContainer = document.createElement('div');

  feedbackContainer.innerHTML = record.Feedback || '';

  $('detailEventFeedback').textContent = feedbackContainer.textContent
    .replace(/\s+/g, ' ')
    .trim() || 'Sin feedback';


  const criteria = Array.isArray(record.Criterios)
    ? record.Criterios
    : [];

  const formattedCriteria = criteria.map(item => {
    if (item && typeof item === 'object') {
      const description = item.criterio || item.descripcion || item.nombre;

      const details = [];

      if (item.maximo != null && Number(item.maximo) > 0) {
        details.push(`Máximo: ${item.maximo}`);
      }

      if (item.obtenido != null) {
        details.push(`Obtenido: ${item.obtenido}`);
      }

      return [
        description || 'Criterio de evaluación',
        ...details
      ].join(' · ');
    }

    return String(item);
  });

  $('detailEventCriteria').textContent = formattedCriteria.length
    ? formattedCriteria.join('\n')
    : 'Sin criterios de evaluación';


  $('eventDetailModal').classList.remove('hidden');
}

// =========================================
// MOSTRAR DETALLES DEL EVENTO
// =========================================

function showEventDetails(eventId) {
  const event = calendarEvents.find(item => item.id === eventId);

  if (!event) return;

  $('btnEditEvent').classList.remove('hidden');
  $('btnDeleteEvent').classList.remove('hidden');
  $('academicDetailInfo').classList.add('hidden');

  selectedCalendarEventId = event.id;

  const types = {
    examen: 'Examen',
    estudio: 'Estudio',
    personal: 'Personal',
    recordatorio: 'Recordatorio'
  };

  const [year, month, day] = event.date.split('-');

  const formattedDate = new Date(
    Number(year),
    Number(month) - 1,
    Number(day)
  ).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  $('detailEventTitle').textContent = event.title;
  $('detailEventDate').textContent = formattedDate;
  $('detailEventType').textContent = types[event.type] || 'Evento';
  $('detailEventDescription').textContent =
    event.description || 'Sin descripción';

  $('eventDetailModal').classList.remove('hidden');
}

function closeEventDetails() {
  $('eventDetailModal').classList.add('hidden');
  selectedCalendarEventId = null;
}

// =========================================
// EDITAR EVENTOS
// =========================================

function editCalendarEvent(eventId) {
  const event = calendarEvents.find(item => item.id === eventId);

  if (!event) return;

  $('eventId').value = event.id;
  $('eventTitle').value = event.title;
  $('eventDate').value = event.date;
  $('eventType').value = event.type;
  $('eventDescription').value = event.description || '';

  $('eventModalTitle').textContent = 'Editar evento';

  $('eventModal').classList.remove('hidden');
  $('eventTitle').focus();
}

// =========================================
// ELIMINAR EVENTOS
// =========================================

// =========================================
// CONFIRMACIÓN DE ELIMINACIÓN
// =========================================

let pendingDeleteEventId = null;

function deleteCalendarEvent(eventId) {
  const event = calendarEvents.find(item => item.id === eventId);

  if (!event) return;

  pendingDeleteEventId = eventId;

  $('deleteEventTitle').textContent = event.title;
  $('deleteEventModal').classList.remove('hidden');
}

function closeDeleteEventModal() {
  $('deleteEventModal').classList.add('hidden');
  pendingDeleteEventId = null;
}

function confirmDeleteCalendarEvent() {
  if (!pendingDeleteEventId) return;

  const eventId = pendingDeleteEventId;

  calendarEvents = calendarEvents.filter(
    item => item.id !== eventId
  );

  saveCalendarEvents();

  closeDeleteEventModal();
  closeEventDetails();

  renderCalendar();
}

function closeEventModal() {
  $('eventModal').classList.add('hidden');
}

// =========================================
// NOTIFICACIONES DE AULINK
// =========================================

function showToast(message, type = 'success') {
  const toast = document.createElement('div');

  toast.className = `aulink-toast ${type}`;
  toast.textContent = message;

  document.body.appendChild(toast);

  // Mostrar la notificación.
  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  // Ocultarla después de 3 segundos.
  setTimeout(() => {
    toast.classList.remove('show');

    setTimeout(() => {
      toast.remove();
    }, 300);
  }, 3000);
}

function handleEventSubmit(event) {
  event.preventDefault();

  const id = $('eventId').value;
  const title = $('eventTitle').value.trim();
  const date = $('eventDate').value;
  const type = $('eventType').value;
  const description = $('eventDescription').value.trim();

  if (!title || !date) {
    showToast('Debes introducir un título y una fecha.', 'error');
    return;
  }

  if (id) {
    const existingEvent = calendarEvents.find(item => item.id === id);

    if (!existingEvent) return;

    existingEvent.title = title;
    existingEvent.date = date;
    existingEvent.type = type;
    existingEvent.description = description;
  } else {
    calendarEvents.push({
      id: crypto.randomUUID(),
      title,
      date,
      type,
      description
    });
  }

  saveCalendarEvents();
  closeEventModal();
  renderCalendar();

  showToast(
    id ? 'Evento actualizado correctamente.' : 'Evento guardado correctamente.',
    'success'
  );
}

function handleFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const content = e.target.result;
    const cutoffs = getTermCutoffs();
    let records = [];

    if (file.name.toLowerCase().endsWith('.json')) {
      try {
        const parsed = JSON.parse(content);
        if (Array.isArray(parsed)) records = parsed.map(r => normalizeRecord(r, cutoffs));
      } catch {
        alert('El archivo JSON no tiene un formato válido.');
        return;
      }
    } else {
      records = parseCSV(content, cutoffs);
    }

    if (records.length === 0) {
      alert('No se encontraron registros válidos en el archivo.');
      return;
    }
    loadRecords(records, file.name);
  };
  reader.readAsText(file, 'UTF-8');
}

function init() {
  loadCalendarEvents();
  loadCalendarFilters();

  // Cerrar el menú de opciones al hacer clic fuera
  const optionsMenu = document.querySelector('.header-options-menu');

  document.addEventListener('click', (event) => {
    if (
      optionsMenu &&
      !optionsMenu.contains(event.target)
    ) {
      optionsMenu.removeAttribute('open');
    }
  });

  // Cerrar el menú al pulsar Escape
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && optionsMenu) {
      optionsMenu.removeAttribute('open');
    }
  });

  // Detectar disponibilidad de la extensión de Chrome
  window.addEventListener('gestor-notas:extension-ready', event => {
    const detail = event.detail || {};
    extensionState = {
      available: detail.available !== false,
      detectedTabs: Array.isArray(detail.detectedTabs) ? detail.detectedTabs : [],
      lastSync: detail.lastSync || null
    };
    updateExtensionUI();
  });

  if (document.documentElement.dataset.gestorNotasExtension === 'ready') {
    extensionState.available = true;
    updateExtensionUI();
    window.dispatchEvent(new CustomEvent('gestor-notas:ping'));
  } else {
    updateExtensionUI();
    window.dispatchEvent(new CustomEvent('gestor-notas:ping'));
    setTimeout(() => {
      if (!extensionState.available) {
        window.dispatchEvent(new CustomEvent('gestor-notas:ping'));
      }
    }, 350);
  }

  // Recibir registros enviados por la extensión de Chrome desde la plataforma.
  // El token de sesión nunca llega a esta página: solo recibimos las entregas.
  window.addEventListener('gestor-notas:import', event => {
    const incoming = event.detail?.records;
    if (!Array.isArray(incoming) || incoming.length === 0) return;

    const cutoffs = getTermCutoffs();
    const normalized = incoming.map(record => normalizeRecord(record, cutoffs));
    const sourceName = event.detail?.sourceName || 'Sincronización con ThePower';

    let finalRecords = normalized;
    let summaryText = `Sincronización completada: ${normalized.length} entregas cargadas desde ${event.detail?.platformName || 'ThePower'}.`;

    if (allRecords.length > 0 && event.detail?.mode !== 'replace') {
      const merged = mergeRecords(allRecords, normalized);
      finalRecords = merged.records;
      const { added, updated, incoming: incomingCount } = merged.stats;
      summaryText = `Sincronización completada: ${incomingCount} entregas revisadas (${added} nuevas, ${updated} actualizadas). Total: ${finalRecords.length}.`;
    }

    loadRecords(finalRecords, sourceName, { persist: true });
    setSyncLoading(false);
    showSyncBanner(summaryText, 'ok');
  });

  window.addEventListener('gestor-notas:sync-result', event => {
    const result = event.detail;
    setSyncLoading(false);
    if (!result) return;

    if (!result.ok) {
      const needsPlatform = result.code === 'NO_PLATFORM_TAB' || result.code === 'NO_SESSION';
      showSyncBanner(
        result.error || 'No se pudo completar la sincronización.',
        'error',
        needsPlatform ? { href: 'https://app.thepowermba.com/', label: 'Abrir ThePower' } : null
      );
    }
  });

  $('btnSyncExtension')?.addEventListener('click', triggerOneClickSync);
  // Navegación del calendario
  $('btnCalendar')?.addEventListener('click', showCalendar);
  $('btnBackToDashboard')?.addEventListener('click', showDashboard);

  $('btnPrevMonth')?.addEventListener('click', () => {
    changeCalendarMonth(-1);
  });

  $('btnNextMonth')?.addEventListener('click', () => {
    changeCalendarMonth(1);
  });

  // Navegación del mini calendario lateral.
  $('miniCalendarPrev').addEventListener('click', () => {
    changeCalendarMonth(-1);
  });

  $('miniCalendarNext').addEventListener('click', () => {
    changeCalendarMonth(1);
  });

  $('btnToday')?.addEventListener('click', () => {
    calendarDate = new Date();
    renderCalendar();
  });
  $('btnOnboardingSync')?.addEventListener('click', triggerOneClickSync);
  $('btnInstallHelp')?.addEventListener('click', openInstallModal);
  $('btnCloseSyncBanner')?.addEventListener('click', hideSyncBanner);

  // =========================================
  // FILTROS DEL CALENDARIO
  // =========================================

  document.querySelectorAll('.calendar-filter').forEach(filter => {

    // Recuperar el estado guardado.
    filter.checked = activeCalendarFilters[filter.value] !== false;

    // Guardar los cambios cuando el usuario modifica un filtro.
    filter.addEventListener('change', () => {
      activeCalendarFilters[filter.value] = filter.checked;

      saveCalendarFilters();
      renderCalendar();
      searchCalendarEvents();
    });

  });


  // Filtros académicos del calendario
  $('calendarSubjectFilter')?.addEventListener('change', event => {
    calendarAcademicFilters.subject = event.target.value;
    renderCalendar();
    searchCalendarEvents();
  });

  $('calendarStatusFilter')?.addEventListener('change', event => {
    calendarAcademicFilters.status = event.target.value;
    renderCalendar();
    searchCalendarEvents();
  });

  $('calendarMinGrade')?.addEventListener('input', event => {
    calendarAcademicFilters.minGrade = event.target.value;
    renderCalendar();
    searchCalendarEvents();
  });

  $('calendarMaxGrade')?.addEventListener('input', event => {
    calendarAcademicFilters.maxGrade = event.target.value;
    renderCalendar();
    searchCalendarEvents();
  });


  $('btnResetCalendarFilters')?.addEventListener('click', () => {
    // Restablecer el estado de los filtros.
    calendarAcademicFilters = {
      subject: '',
      status: '',
      minGrade: '',
      maxGrade: ''
    };

    // Restablecer los controles visuales.
    $('calendarSubjectFilter').value = '';
    $('calendarStatusFilter').value = '';
    $('calendarMinGrade').value = '';
    $('calendarMaxGrade').value = '';

    // Actualizar calendario y búsqueda.
    renderCalendar();
    searchCalendarEvents();
  });


  // Búsqueda global del calendario
  $('calendarSearchInput')?.addEventListener('input', searchCalendarEvents);

  // Gestión de eventos manuales
  $('btnAddEvent')?.addEventListener('click', openEventModal);

  $('btnCloseEventModal')?.addEventListener('click', closeEventModal);
  $('btnCancelEvent')?.addEventListener('click', closeEventModal);

  $('eventForm')?.addEventListener('submit', handleEventSubmit);

  $('eventModal')?.addEventListener('click', (event) => {
    if (event.target === $('eventModal')) {
      closeEventModal();
    }
  });

  // Detalles de eventos
  $('btnCloseEventDetail')?.addEventListener(
    'click',
    closeEventDetails
  );

  // Acciones desde los detalles del evento
  $('btnEditEvent')?.addEventListener('click', () => {
    if (!selectedCalendarEventId) return;

    const eventId = selectedCalendarEventId;

    closeEventDetails();
    editCalendarEvent(eventId);
  });

  // Confirmación de eliminación
  $('btnCloseDeleteModal')?.addEventListener(
    'click',
    closeDeleteEventModal
  );

  $('btnCancelDelete')?.addEventListener(
    'click',
    closeDeleteEventModal
  );

  $('btnConfirmDelete')?.addEventListener(
    'click',
    confirmDeleteCalendarEvent
  );

  // Cerrar al pulsar fuera de la ventana
  $('deleteEventModal')?.addEventListener('click', (event) => {
    if (event.target === $('deleteEventModal')) {
      closeDeleteEventModal();
    }
  });

  $('btnDeleteEvent')?.addEventListener('click', () => {
    if (!selectedCalendarEventId) return;

    deleteCalendarEvent(selectedCalendarEventId);
  });

  $('eventDetailModal')?.addEventListener('click', (event) => {
    if (event.target === $('eventDetailModal')) {
      closeEventDetails();
    }
  });

  // Restaurar fechas de corte guardadas
  const savedDates = localStorage.getItem(DATES_KEY);
  if (savedDates) {
    try {
      const d = JSON.parse(savedDates);
      if (d.t1) $('dateT1').value = d.t1;
      if (d.t2) $('dateT2').value = d.t2;
      if (d.t3) $('dateT3').value = d.t3;
    } catch { }
  }

  // Pestañas de trimestre
  document.querySelectorAll('.term-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.term-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeTerm = btn.dataset.term;

      const { t1, t2, t3 } = getTermCutoffs();
      const labels = {
        '': 'Curso completo',
        '1º Trimestre': `Hasta el ${formatShortDate(t1)}`,
        '2º Trimestre': `Del ${formatShortDate(t1)} al ${formatShortDate(t2)}`,
        '3º Trimestre': `Del ${formatShortDate(t2)} al ${formatShortDate(t3)}`
      };
      $('termRangeLabel').textContent = labels[activeTerm] || '';
      applyFilters();
    });
  });

  $('btnToggleDates').addEventListener('click', () => $('datesPanel').classList.toggle('hidden'));

  $('btnApplyDates').addEventListener('click', () => {
    localStorage.setItem(DATES_KEY, JSON.stringify(getTermCutoffs()));
    recalculateAllTerms();
    $('datesPanel').classList.add('hidden');
  });

  // Carga de archivos y Drag & Drop
  $('fileInput').addEventListener('change', e => handleFile(e.target.files[0]));
  const dropzone = $('dropzone');
  dropzone.addEventListener('click', () => $('fileInput').click());
  dropzone.addEventListener('dragover', e => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', e => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    handleFile(e.dataTransfer.files[0]);
  });

  // Filtros y ordenación
  ['searchInput', 'subjectSelect', 'statusSelect', 'minGrade', 'maxGrade'].forEach(id => {
    $(id).addEventListener('input', applyFilters);
  });

  $('btnResetFilters').addEventListener('click', () => {
    $('searchInput').value = '';
    $('subjectSelect').value = '';
    $('statusSelect').value = '';
    $('minGrade').value = '';
    $('maxGrade').value = '';
    applyFilters();
  });

  document.querySelectorAll('th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      if (sortState.key === key) sortState.asc = !sortState.asc;
      else {
        sortState.key = key;
        sortState.asc = true;
      }
      applyFilters();
    });
  });

  $('btnExport').addEventListener('click', () => {
    const filename = `notas_${activeTerm || 'curso'}_${new Date().toISOString().slice(0, 10)}.csv`;
    exportToCSV(filteredRecords, filename);
  });

  $('btnClear').addEventListener('click', () => {
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  });

  $('btnCloseModal').addEventListener('click', closeModal);
  $('detailModal').addEventListener('click', e => {
    if (e.target === $('detailModal')) closeModal();
  });
  $('btnCloseInstallModal')?.addEventListener('click', closeInstallModal);
  $('installModal')?.addEventListener('click', e => {
    if (e.target === $('installModal')) closeInstallModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeModal();
      closeInstallModal();
    }
  });
  document.addEventListener('click', async e => {
    const copyBtn = e.target instanceof Element ? e.target.closest('[data-copy-chrome-url]') : null;
    if (!copyBtn) return;
    try {
      await navigator.clipboard.writeText('chrome://extensions');
      copyBtn.textContent = '¡Copiado!';
      setTimeout(() => { copyBtn.textContent = 'Copiar chrome://extensions'; }, 2000);
    } catch {
      alert('Copia manualmente: chrome://extensions');
    }
  });

  // Restaurar sesión previa
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed.records?.length) {
        const cutoffs = getTermCutoffs();
        const normalized = parsed.records.map(r => normalizeRecord(r, cutoffs));
        loadRecords(normalized, parsed.sourceName || 'Sesión guardada', {
          persist: false,
          savedDate: parsed.date || null
        });
      }
    } catch { }
  }

  // evento para el botón Copiar script (alternativa manual)
  $('btnCopyScript')?.addEventListener('click', async () => {
    const code = $('extractorCode').textContent;
    const btn = $('btnCopyScript');
    try {
      await navigator.clipboard.writeText(code);
      btn.textContent = '¡Script copiado!';
      setTimeout(() => { btn.textContent = 'Copiar script'; }, 2200);
    } catch {
      alert('No se pudo copiar automáticamente. Despliega el código y cópialo manualmente.');
    }
  });
}

init();