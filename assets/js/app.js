/**
 * Punto de entrada y orquestación global de Gestor de Notas / Aulink.
 * Coordina inicialización, cambio de vistas, comunicación con la extensión y eventos globales.
 */

import { state } from './state.js';
import { normalizeRecord, mergeRecords } from './parser.js';
import { loadSavedRecords, loadTermCutoffs } from './storage.js';
import { addNotification } from './notifications.js';
import { initNotifications } from './notifications.js';
import {
  initDashboard,
  loadRecords,
  getTermCutoffs,
  applyTermCutoffsToInputs,
  closeModal
} from './dashboard.js';
import {
  initCalendar,
  renderCalendar,
  populateCalendarSubjectFilter,
  closeCalendarModals
} from './calendar/calendar.js';

const $ = id => document.getElementById(id);
let syncBannerTimeoutId = null;

const THEME_STORAGE_KEY = 'aulink_theme';

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;

  const icon = $('themeToggleIcon');
  const text = $('themeToggleText');
  const button = $('btnThemeToggle');

  if (!icon || !text || !button) return;

  if (theme === 'dark') {
    icon.textContent = '☀️';
    text.textContent = 'Modo claro';
    button.setAttribute('aria-label', 'Cambiar a modo claro');
    button.title = 'Cambiar a modo claro';
  } else {
    icon.textContent = '🌙';
    text.textContent = 'Modo oscuro';
    button.setAttribute('aria-label', 'Cambiar a modo oscuro');
    button.title = 'Cambiar a modo oscuro';
  }
}

function initTheme() {
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);

  const systemTheme = window.matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark';

  const initialTheme =
    savedTheme === 'light' || savedTheme === 'dark'
      ? savedTheme
      : systemTheme;

  applyTheme(initialTheme);
}

function toggleTheme() {
  const currentTheme = document.documentElement.dataset.theme;
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

  applyTheme(newTheme);
  localStorage.setItem(THEME_STORAGE_KEY, newTheme);
}

function showCalendarView() {
  $('onboarding').classList.add('hidden');
  $('dashboard').classList.add('hidden');
  $('calendarView').classList.remove('hidden');

  // Cambiar el botón de cabecera
  $('btnCalendarIcon').textContent = '←';
  $('btnCalendarText').textContent = 'Volver a notas';
  $('btnCalendar').setAttribute('aria-label', 'Volver a notas');
  $('btnCalendar').title = 'Volver a notas';

  renderCalendar();
}

function showDashboardView() {
  $('calendarView').classList.add('hidden');

  if (state.allRecords.length > 0) {
    $('dashboard').classList.remove('hidden');
  } else {
    $('onboarding').classList.remove('hidden');
  }

  // Restaurar el botón de cabecera
  $('btnCalendarIcon').textContent = '📅';
  $('btnCalendarText').textContent = 'Calendario';
  $('btnCalendar').setAttribute('aria-label', 'Abrir calendario');
  $('btnCalendar').title = 'Abrir calendario';
}

function showSyncBanner(message, type = 'info', actionLink = null) {
  const banner = $('syncBanner');
  const textEl = $('syncBannerText');
  const actionEl = $('syncBannerAction');

  if (!banner || !textEl) return;

  // Cancelar cualquier temporizador anterior.
  if (syncBannerTimeoutId) {
    clearTimeout(syncBannerTimeoutId);
    syncBannerTimeoutId = null;
  }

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

  // Los mensajes de éxito desaparecen automáticamente a los 10 segundos.
  if (type === 'ok') {
    syncBannerTimeoutId = setTimeout(() => {
      banner.classList.add('hidden');
      syncBannerTimeoutId = null;
    }, 10000);
  }
}

function hideSyncBanner() {
  if (syncBannerTimeoutId) {
    clearTimeout(syncBannerTimeoutId);
    syncBannerTimeoutId = null;
  }

  $('syncBanner')?.classList.add('hidden');
}

function setSyncLoading(loading) {
  state.isSyncing = loading;
  if (state.syncTimeoutId) {
    clearTimeout(state.syncTimeoutId);
    state.syncTimeoutId = null;
  }

  [$('btnSyncExtension'), $('btnOnboardingSync')].forEach(btn => {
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
  const detected = state.extensionState.detectedTabs || [];

  if (!state.extensionState.available) {
    if (statusPill) {
      statusPill.textContent = 'Extensión no detectada';
      statusPill.className = 'ext-badge ext-badge-warn';
    }
    if (onboardingHint) {
      onboardingHint.textContent =
        'Instala la extensión de Chrome descargando el archivo Aulink-Extension.zip para sincronizar tus notas en un clic.';
    }
    onboardingInstallGuide?.classList.remove('hidden');
    if (onboardingBtn) onboardingBtn.dataset.defaultLabel = 'Comprobar extensión';
  } else if (detected.length > 0) {
    const platformName = detected[0].platformName || 'ThePower';
    if (statusPill) {
      statusPill.textContent = `${platformName} detectado`;
      statusPill.className = 'ext-badge ext-badge-ok';
    }
    if (onboardingHint) {
      onboardingHint.textContent =
        `Plataforma detectada (${platformName}). Pulsa el botón para importar y actualizar tus notas automáticamente. Asegúrate de tener ${platformName} abierto en la pantalla de tus TAREAS/ENTREGAS.`;
    }
    onboardingInstallGuide?.classList.add('hidden');
    if (onboardingBtn) onboardingBtn.dataset.defaultLabel = 'Sincronizar notas ahora';
  } else {
    if (statusPill) {
      statusPill.textContent = 'Extensión lista · Abre ThePower';
      statusPill.className = 'ext-badge ext-badge-idle';
    }
    if (onboardingHint) {
      onboardingHint.textContent =
        'Extensión conectada. Abre app.thepowermba.com en otra pestaña y entra en tus entregas para sincronizar en un clic.';
    }
    onboardingInstallGuide?.classList.add('hidden');
    if (onboardingBtn) onboardingBtn.dataset.defaultLabel = 'Sincronizar notas ahora';
  }

  if (!state.isSyncing) {
    setSyncLoading(false);
  }
}

function triggerOneClickSync() {
  if (state.isSyncing) return;

  if (!state.extensionState.available) {
    window.dispatchEvent(new CustomEvent('gestor-notas:ping'));
    showSyncBanner(
      'No se detecta la extensión de Chrome en esta pestaña. Descarga y descomprime Aulink-Extension.zip, carga la carpeta que contiene manifest.json en chrome://extensions (Modo desarrollador) y recarga esta página.',
      'warn'
    );
    return;
  }

  setSyncLoading(true);
  showSyncBanner('Conectando con la plataforma compatible y obteniendo entregas…', 'info');

  state.syncTimeoutId = setTimeout(() => {
    if (!state.isSyncing) return;
    setSyncLoading(false);
    showSyncBanner(
      'La extensión tardó demasiado en responder. Asegúrate de tener ThePower abierto e intenta de nuevo.',
      'warn',
      { href: 'https://app.thepowermba.com/', label: 'Abrir ThePower' }
    );
  }, 20000);

  window.dispatchEvent(new CustomEvent('gestor-notas:request-sync'));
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

function registerExtensionBridgeEvents() {
  window.addEventListener('gestor-notas:extension-ready', event => {
    const detail = event.detail || {};
    state.extensionState = {
      available: detail.available !== false,
      detectedTabs: Array.isArray(detail.detectedTabs) ? detail.detectedTabs : [],
      lastSync: detail.lastSync || null
    };
    updateExtensionUI();
  });

  if (document.documentElement.dataset.gestorNotasExtension === 'ready') {
    state.extensionState.available = true;
    updateExtensionUI();
    window.dispatchEvent(new CustomEvent('gestor-notas:ping'));
  } else {
    updateExtensionUI();
    window.dispatchEvent(new CustomEvent('gestor-notas:ping'));
    setTimeout(() => {
      if (!state.extensionState.available) {
        window.dispatchEvent(new CustomEvent('gestor-notas:ping'));
      }
    }, 350);
  }

  // Recibir registros enviados por la extensión sin exponer tokens de sesión.
  window.addEventListener('gestor-notas:import', event => {
    const incoming = event.detail?.records;
    if (!Array.isArray(incoming) || incoming.length === 0) return;

    const cutoffs = getTermCutoffs();
    const normalized = incoming.map(record => normalizeRecord(record, cutoffs));
    const sourceName = event.detail?.sourceName || 'Sincronización con ThePower';

    const previousRecords = state.allRecords;
    const comparison = mergeRecords(previousRecords, normalized);

    const { added, updated, unchanged } = comparison.stats;

    let finalRecords = normalized;

    if (previousRecords.length > 0 && event.detail?.mode !== 'replace') {
      finalRecords = comparison.records;
    }

    const platformName = event.detail?.platformName || 'la plataforma';

    const changes = [];

    if (added > 0) {
      changes.push(`${added} nuevas`);
    }

    if (updated > 0) {
      changes.push(`${updated} actualizadas`);
    }

    let changeMessage;

    if (previousRecords.length === 0) {
      changeMessage = `Primera importación: ${normalized.length} entregas cargadas desde ${platformName}.`;
    } else if (changes.length > 0) {
      changeMessage = `Cambios detectados: ${changes.join(', ')}.`;
    } else {
      changeMessage = `No se han detectado cambios en las ${unchanged} entregas revisadas.`;
    }

    const summaryText =
      `Sincronización completada: ${normalized.length} entregas revisadas. ${changeMessage}`;

    loadRecords(finalRecords, sourceName, { persist: true });

    addNotification(
      'Sincronización completada',
      changeMessage,
      added > 0 || updated > 0 ? 'success' : 'info'
    );

    setSyncLoading(false);
    showSyncBanner(summaryText, 'ok');
  });


  window.addEventListener('gestor-notas:sync-result', event => {
    const result = event.detail;

    setSyncLoading(false);

    if (!result) return;

    if (!result.ok) {
      const needsPlatform =
        result.code === 'NO_PLATFORM_TAB' ||
        result.code === 'NO_SESSION';

      showSyncBanner(
        result.error || 'No se pudo completar la sincronización.',
        'error',
        needsPlatform
          ? { href: 'https://app.thepowermba.com/', label: 'Abrir ThePower' }
          : null
      );

      addNotification(
        'Error de sincronización',
        result.error || 'No se pudo completar la sincronización.',
        'error'
      );
    }
  });
}

function registerGlobalEvents() {
  const optionsMenu = document.querySelector('.header-options-menu');

  document.addEventListener('click', event => {
    if (optionsMenu && !optionsMenu.contains(event.target)) {
      optionsMenu.removeAttribute('open');
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (optionsMenu) optionsMenu.removeAttribute('open');
      closeModal();
      closeInstallModal();
      closeCalendarModals();
    }
  });

  $('btnSyncExtension')?.addEventListener('click', triggerOneClickSync);
  $('btnOnboardingSync')?.addEventListener('click', triggerOneClickSync);
  $('btnInstallHelp')?.addEventListener('click', openInstallModal);
  $('btnCloseSyncBanner')?.addEventListener('click', hideSyncBanner);
  $('btnCloseInstallModal')?.addEventListener('click', closeInstallModal);
  $('installModal')?.addEventListener('click', e => {
    if (e.target === $('installModal')) closeInstallModal();
  });

  $('btnCalendar')?.addEventListener('click', () => {
    if ($('calendarView').classList.contains('hidden')) {
      showCalendarView();
    } else {
      showDashboardView();
    }
  });
  $('btnThemeToggle')?.addEventListener('click', toggleTheme);

  document.addEventListener('click', async e => {
    const copyBtn = e.target instanceof Element ? e.target.closest('[data-copy-chrome-url]') : null;
    if (!copyBtn) return;
    try {
      await navigator.clipboard.writeText('chrome://extensions');
      copyBtn.textContent = '¡Copiado!';
      setTimeout(() => {
        copyBtn.textContent = 'Copiar chrome://extensions';
      }, 2000);
    } catch {
      alert('Copia manualmente: chrome://extensions');
    }
  });

  $('btnCopyScript')?.addEventListener('click', async () => {
    const code = $('extractorCode').textContent;
    const btn = $('btnCopyScript');
    try {
      await navigator.clipboard.writeText(code);
      btn.textContent = '¡Script copiado!';
      setTimeout(() => {
        btn.textContent = 'Copiar script';
      }, 2200);
    } catch {
      alert('No se pudo copiar automáticamente. Despliega el código y cópialo manualmente.');
    }
  });
}

function init() {
  initTheme();

  // 1. Restaurar fechas de corte antes de normalizar registros guardados
  const cutoffs = loadTermCutoffs();
  applyTermCutoffsToInputs(cutoffs);

  // 2. Inicializar módulos principales
  initDashboard({
    onRecordsLoaded: populateCalendarSubjectFilter
  });
  initCalendar();

  // 3. Registrar eventos globales y puente con la extensión
  registerGlobalEvents();
  registerExtensionBridgeEvents();

  // 4. Restaurar sesión previa guardada en localStorage
  const saved = loadSavedRecords(getTermCutoffs());
  if (saved) {
    loadRecords(saved.records, saved.sourceName, {
      persist: false,
      savedDate: saved.date
    });
  }

  initNotifications();
}

init();
