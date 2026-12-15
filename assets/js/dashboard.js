/**
 * Gestión del panel principal (Dashboard): asignaturas, KPIs, filtros,
 * tabla de entregas, importación/exportación y modal de detalle.
 */

import { state } from './state.js';
import {
  computeTerm,
  formatShortDate,
  formatDateTime,
  escapeHtml,
  normalizeRecord,
  parseCSV,
  exportToCSV
} from './parser.js';
import {
  saveRecords,
  clearSavedRecords,
  saveTermCutoffs
} from './storage.js';
import { t, getLanguage } from './i18n.js';

function getActiveLocale() {
  return getLanguage() === 'en' ? 'en-GB' : 'es-ES';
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

const $ = id => document.getElementById(id);

let dashboardHandlers = {
  onRecordsLoaded: null
};

export function getTermCutoffs() {
  const t1 = $('dateT1')?.value || state.termCutoffs.t1;
  const t2 = $('dateT2')?.value || state.termCutoffs.t2;
  const t3 = $('dateT3')?.value || state.termCutoffs.t3;
  state.termCutoffs = { t1, t2, t3 };
  return state.termCutoffs;
}

export function applyTermCutoffsToInputs(cutoffs) {
  state.termCutoffs = { ...cutoffs };
  if ($('dateT1') && cutoffs.t1) $('dateT1').value = cutoffs.t1;
  if ($('dateT2') && cutoffs.t2) $('dateT2').value = cutoffs.t2;
  if ($('dateT3') && cutoffs.t3) $('dateT3').value = cutoffs.t3;
}

export function updateTermCounters() {
  $('countAll').textContent = `(${state.allRecords.length})`;
  $('countT1').textContent = `(${state.allRecords.filter(r => r.Trimestre === '1º Trimestre').length})`;
  $('countT2').textContent = `(${state.allRecords.filter(r => r.Trimestre === '2º Trimestre').length})`;
  $('countT3').textContent = `(${state.allRecords.filter(r => r.Trimestre === '3º Trimestre').length})`;
}

export function populateSubjectSelect() {
  const subjects = [...new Set(state.allRecords.map(r => r.Asignatura))].sort();
  const select = $('subjectSelect');
  if (!select) return;

  select.innerHTML = `<option value="">${escapeHtml(t('allSubjects'))}</option>`;
  subjects.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = s;
    select.appendChild(opt);
  });
}

export function renderSubjectCards(baseRecords) {
  const bySubject = {};
  baseRecords.forEach(r => {
    if (!bySubject[r.Asignatura]) bySubject[r.Asignatura] = [];
    bySubject[r.Asignatura].push(r);
  });

  const grid = $('subjectsGrid');
  if (!grid) return;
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
          <span>${escapeHtml(t('gradedCountOfTotal').replace('{graded}', graded.length).replace('{total}', items.length))}</span>
          <span>${escapeHtml(t('approvedCountShort').replace('{count}', items.filter(i => i.Estado === 'APPROVED').length))}</span>
        </div>
      `;

      card.addEventListener('click', () => {
        $('subjectSelect').value = $('subjectSelect').value === subject ? '' : subject;
        applyFilters();
      });

      grid.appendChild(card);
    });
}

function sortRecords() {
  const { key, asc } = state.sortState;
  state.filteredRecords.sort((a, b) => {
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
  const graded = state.filteredRecords.filter(r => r.NotaNum !== null);
  const approved = state.filteredRecords.filter(r => r.Estado === 'APPROVED').length;
  const pending = state.filteredRecords.filter(r => r.NotaNum === null).length;

  $('kpiTotal').textContent = state.filteredRecords.length;
  $('kpiApproved').textContent = t('kpiApprovedCount').replace('{count}', approved);
  $('kpiPending').textContent = pending;

  if (graded.length > 0) {
    const sum = graded.reduce((acc, r) => acc + r.NotaNum, 0);
    $('kpiAvg').textContent = (sum / graded.length).toFixed(2);
    $('kpiAvgSub').textContent = t('kpiAvgSubCount').replace('{count}', graded.length);
    $('kpiMax').textContent = Math.max(...graded.map(r => r.NotaNum)).toFixed(2);
    $('kpiMin').textContent = t('kpiMinValue').replace('{value}', Math.min(...graded.map(r => r.NotaNum)).toFixed(2));
  } else {
    $('kpiAvg').textContent = '-';
    $('kpiAvgSub').textContent = t('kpiAvgSubEmpty');
    $('kpiMax').textContent = '-';
    $('kpiMin').textContent = t('kpiMinEmpty');
  }
}

function renderTable() {
  const tbody = $('tableBody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (state.filteredRecords.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state">${escapeHtml(t('emptyTableMessage'))}</td></tr>`;
    return;
  }

  const locale = getActiveLocale();
  state.filteredRecords.forEach(r => {
    const tr = document.createElement('tr');

    let badgeClass = 'badge-other';
    if (r.Estado === 'APPROVED') badgeClass = 'badge-approved';
    else if (r.NotaNum === null) badgeClass = 'badge-pending';

    let gradeHtml = `<span class="grade-none">${escapeHtml(t('ungraded'))}</span>`;
    if (r.NotaNum !== null) {
      let cls = 'grade-mid';
      if (r.NotaNum >= 8.5) cls = 'grade-high';
      else if (r.NotaNum < 5) cls = 'grade-low';
      gradeHtml = `<span class="grade-pill ${cls}">${r.NotaNum.toFixed(2)}</span>`;
    }

    const hasDetails = r.Criterios.length > 0 || r.Feedback;
    const rubricTag = hasDetails ? `<span class="tag-rubric">${escapeHtml(t('viewRubric'))}</span>` : '';

    tr.innerHTML = `
      <td><span class="badge badge-term">${escapeHtml(r.Trimestre)}</span></td>
      <td class="date-cell">${formatDateTime(r.FechaEntrega, locale)}</td>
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

export function applyFilters() {
  const q = $('searchInput').value.toLowerCase().trim();
  const subject = $('subjectSelect').value;
  const status = $('statusSelect').value;
  const minG = $('minGrade').value !== '' ? parseFloat($('minGrade').value) : null;
  const maxG = $('maxGrade').value !== '' ? parseFloat($('maxGrade').value) : null;

  const termRecords = state.activeTerm
    ? state.allRecords.filter(r => r.Trimestre === state.activeTerm)
    : state.allRecords;

  state.filteredRecords = termRecords.filter(r => {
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

export function recalculateAllTerms() {
  const cutoffs = getTermCutoffs();
  state.allRecords = state.allRecords.map(r => ({
    ...r,
    Trimestre: r.FechaEntrega ? computeTerm(r.FechaEntrega, cutoffs) : r.Trimestre
  }));
  updateTermCounters();
  applyFilters();
}

export function loadRecords(records, sourceName = t('savedSession'), { persist = true, savedDate = null } = {}) {
  state.allRecords = records;
  const displayDate = savedDate || new Date().toLocaleString(getActiveLocale());

  if (persist) {
    saveRecords(records, sourceName, displayDate);
  }

  $('onboarding').classList.add('hidden');
  $('dashboard').classList.remove('hidden');
  $('btnToggleDates').classList.remove('hidden');
  $('btnExport').classList.remove('hidden');
  $('btnClear').classList.remove('hidden');
  $('lastUpdate').textContent = t('activeSourceLabel')
    .replace('{source}', sourceName)
    .replace('{count}', records.length)
    .replace('{date}', displayDate);

  populateSubjectSelect();
  dashboardHandlers.onRecordsLoaded?.();
  updateTermCounters();
  applyFilters();
}

export function openModal(record) {
  const locale = getActiveLocale();
  $('modalSubject').textContent = `${record.Asignatura} • ${record.Trimestre}`;
  $('modalTitle').textContent = record.Tarea;
  $('modalModule').textContent = `${t('module')}: ${record.Modulo} | ${t('colDate').replace(' ↕', '')}: ${formatDateTime(record.FechaEntrega, locale)}`;
  $('modalScore').textContent = record.NotaNum !== null ? record.NotaNum.toFixed(2) : 'S/C';

  const badgeClass = record.Estado === 'APPROVED' ? 'badge-approved' : 'badge-pending';
  $('modalStatusBadge').innerHTML = `<span class="badge ${badgeClass}">${escapeHtml(record.Estado)}</span>`;

  const criteriaContainer = $('modalCriteria');
  if (record.Criterios.length === 0) {
    criteriaContainer.innerHTML = `<p class="feedback-empty">${escapeHtml(t('noCriteriaRecorded'))}</p>`;
  } else {
    criteriaContainer.innerHTML = record.Criterios.map(c => {
      const obt = c.obtenido !== null && c.obtenido !== undefined ? Number(c.obtenido) : null;
      const max = Number(c.maximo) || 0;
      const pct = obt !== null && max > 0 ? Math.min(100, Math.max(0, (obt / max) * 100)) : 0;
      const scoreLabel = obt !== null ? `${obt} / ${max}` : t('pendingMaxLabel').replace('{max}', max);

      return `
        <div class="criterion-item">
          <div class="criterion-top">
            <span class="criterion-name">${escapeHtml(c.criterio)}</span>
            <span class="criterion-score">${escapeHtml(scoreLabel)}</span>
          </div>
          <div class="progress-bar progress-bar-compact">
            <div class="progress-fill" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  const feedbackContainer = $('modalFeedback');
  const feedbackText = extractPlainText(record.Feedback);
  if (feedbackText) {
    feedbackContainer.innerHTML = `<div class="feedback-box">${escapeHtml(feedbackText)}</div>`;
  } else {
    feedbackContainer.innerHTML = `<p class="feedback-empty">${escapeHtml(t('noFeedbackRecorded'))}</p>`;
  }

  $('detailModal').classList.remove('hidden');
}

export function closeModal() {
  $('detailModal')?.classList.add('hidden');
}

export function handleFile(file) {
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
        alert(t('invalidJsonFile'));
        return;
      }
    } else {
      records = parseCSV(content, cutoffs);
    }

    if (records.length === 0) {
      alert(t('noValidRecordsInFile'));
      return;
    }
    loadRecords(records, file.name);
  };
  reader.readAsText(file, 'UTF-8');
}

export function initDashboard({ onRecordsLoaded } = {}) {
  dashboardHandlers = { onRecordsLoaded: onRecordsLoaded || null };

  // Pestañas de trimestre
  document.querySelectorAll('.term-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.term-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.activeTerm = btn.dataset.term;

      const { t1, t2, t3 } = getTermCutoffs();
      const locale = getActiveLocale();
      const labels = {
        '': t('fullCourse'),
        '1º Trimestre': t('untilDateLabel').replace('{date}', formatShortDate(t1, locale)),
        '2º Trimestre': t('rangeDateLabel').replace('{from}', formatShortDate(t1, locale)).replace('{to}', formatShortDate(t2, locale)),
        '3º Trimestre': t('rangeDateLabel').replace('{from}', formatShortDate(t2, locale)).replace('{to}', formatShortDate(t3, locale))
      };
      $('termRangeLabel').textContent = labels[state.activeTerm] || '';
      applyFilters();
    });
  });

  $('btnToggleDates')?.addEventListener('click', () => $('datesPanel').classList.toggle('hidden'));

  $('btnApplyDates')?.addEventListener('click', () => {
    saveTermCutoffs(getTermCutoffs());
    recalculateAllTerms();
    $('datesPanel').classList.add('hidden');
  });

  // Carga de archivos y Drag & Drop
  $('fileInput')?.addEventListener('change', e => handleFile(e.target.files[0]));
  const dropzone = $('dropzone');
  if (dropzone) {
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
  }

  // Filtros y ordenación
  ['searchInput', 'subjectSelect', 'statusSelect', 'minGrade', 'maxGrade'].forEach(id => {
    $(id)?.addEventListener('input', applyFilters);
  });

  $('btnResetFilters')?.addEventListener('click', () => {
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
      if (state.sortState.key === key) state.sortState.asc = !state.sortState.asc;
      else {
        state.sortState.key = key;
        state.sortState.asc = true;
      }
      applyFilters();
    });
  });

  $('btnExport')?.addEventListener('click', () => {
    const filename = `notas_${state.activeTerm || 'curso'}_${new Date().toISOString().slice(0, 10)}.csv`;
    exportToCSV(state.filteredRecords, filename);
  });

  $('btnClear')?.addEventListener('click', () => {
    clearSavedRecords();
    location.reload();
  });

  $('btnCloseModal')?.addEventListener('click', closeModal);
  $('detailModal')?.addEventListener('click', e => {
    if (e.target === $('detailModal')) closeModal();
  });
}
