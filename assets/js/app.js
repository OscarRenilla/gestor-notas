/**
 * Punto de entrada y orquestación global de Gestor de Notas / Aulink.
 * Coordina inicialización, cambio de vistas, comunicación con la extensión y eventos globales.
 */

import { state } from './state.js';
import { normalizeRecord, mergeRecords } from './parser.js';
import { loadSavedRecords, loadTermCutoffs } from './storage.js';
import { addNotification } from './notifications.js';
import { initNotifications } from './notifications.js';
import { initLanguage, t } from './i18n.js';
import {
  initDashboard,
  loadRecords,
  getTermCutoffs,
  applyTermCutoffsToInputs,
  applyFilters,
  populateSubjectSelect,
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
let currentSyncBanner = null;

const THEME_STORAGE_KEY = 'aulink_theme';

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;

  const icon = $('themeToggleIcon');
  const text = $('themeToggleText');
  const button = $('btnThemeToggle');

  if (!icon || !text || !button) return;

  if (theme === 'dark') {
    icon.textContent = '☀️';
    text.textContent = t('lightMode');
    button.setAttribute('aria-label', t('switchToLight'));
    button.title = t('switchToLight');
  } else {
    icon.textContent = '🌙';
    text.textContent = t('darkMode');
    button.setAttribute('aria-label', t('switchToDark'));
    button.title = t('switchToDark');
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

function updateCalendarButtonLanguage() {
  const isCalendarVisible = !$('calendarView').classList.contains('hidden');

  if (isCalendarVisible) {
    $('btnCalendarText').textContent = t('backToNotes');
    $('btnCalendar').setAttribute('aria-label', t('backToNotes'));
    $('btnCalendar').title = t('backToNotes');
  } else {
    $('btnCalendarText').textContent = t('calendar');
    $('btnCalendar').setAttribute('aria-label', t('openCalendar'));
    $('btnCalendar').title = t('openCalendar');
  }
}

function showCalendarView() {
  $('onboarding').classList.add('hidden');
  $('dashboard').classList.add('hidden');
  $('calendarView').classList.remove('hidden');

  // Cambiar el botón de cabecera
  $('btnCalendarIcon').textContent = '📊';
  $('btnCalendarText').textContent = t('backToNotes');
  $('btnCalendar').setAttribute('aria-label', t('backToNotes'));
  $('btnCalendar').title = t('backToNotes');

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
  $('btnCalendarText').textContent = t('calendar');
  $('btnCalendar').setAttribute('aria-label', t('openCalendar'));
  $('btnCalendar').title = t('openCalendar');
}

function showSyncBanner(message, type = 'info', actionLink = null, translationParams = null) {
  const banner = $('syncBanner');
  const textEl = $('syncBannerText');
  const actionEl = $('syncBannerAction');

  if (!banner || !textEl) return;

  // Cancelar cualquier temporizador anterior.
  if (syncBannerTimeoutId) {
    clearTimeout(syncBannerTimeoutId);
    syncBannerTimeoutId = null;
  }

  currentSyncBanner = {
    message,
    type,
    actionLink,
    translationParams
  };

  if (translationParams) {
    message = t(translationParams.key);

    const values = { ...(translationParams.values || {}) };

    // Traducir primero el mensaje interior, si existe.
    if (translationParams.nested) {
      const nested = translationParams.nested;
      let nestedMessage = t(nested.key);

      Object.entries(nested.values || {}).forEach(([key, value]) => {
        nestedMessage = nestedMessage.replaceAll(`{${key}}`, String(value));
      });

      values[nested.placeholder || 'message'] = nestedMessage;
    }

    // Sustituir los parámetros del mensaje principal.
    Object.entries(values).forEach(([key, value]) => {
      message = message.replaceAll(`{${key}}`, String(value));
    });

    if (actionLink?.translationKey) {
      actionLink.label = t(actionLink.translationKey);
    }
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
    btn.classList.toggle('is-loading', loading);
    btn.setAttribute('aria-busy', String(loading));

    const labelEl = btn.querySelector('.sync-btn-label');

    if (labelEl) {
      labelEl.textContent = loading
        ? t('syncInProgress')
        : btn.dataset.defaultLabel;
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
      statusPill.textContent = t('extensionNotDetected');
      statusPill.className = 'ext-badge ext-badge-warn';
    }

    if (onboardingHint) {
      onboardingHint.textContent = t('installExtensionHint');
    }

    onboardingInstallGuide?.classList.remove('hidden');

    if (onboardingBtn) {
      onboardingBtn.dataset.defaultLabel = t('checkExtension');
    }

  } else if (detected.length > 0) {
    const platformName = detected[0].platformName || 'ThePower';

    if (statusPill) {
      statusPill.textContent = `${platformName} ${t('detected')}`;
      statusPill.className = 'ext-badge ext-badge-ok';
    }

    if (onboardingHint) {
      onboardingHint.textContent = t('platformDetectedHint')
        .replace('{platform}', platformName);
    }

    onboardingInstallGuide?.classList.add('hidden');

    if (onboardingBtn) {
      onboardingBtn.dataset.defaultLabel = t('syncNow');
    }

  } else {
    if (statusPill) {
      statusPill.textContent = t('extensionReady');
      statusPill.className = 'ext-badge ext-badge-idle';
    }

    if (onboardingHint) {
      onboardingHint.textContent = t('extensionReadyHint');
    }

    onboardingInstallGuide?.classList.add('hidden');

    if (onboardingBtn) {
      onboardingBtn.dataset.defaultLabel = t('syncNow');
    }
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
      t('syncExtensionMissing'),
      'warn',
      null,
      { key: 'syncExtensionMissing' }
    ); return;
  }

  setSyncLoading(true);
  showSyncBanner(
    t('syncConnecting'),
    'info',
    null,
    { key: 'syncConnecting' }
  );

  state.syncTimeoutId = setTimeout(() => {
    if (!state.isSyncing) return;

    setSyncLoading(false);

    showSyncBanner(
      t('syncTimeout'),
      'warn',
      {
        href: 'https://app.thepowermba.com/',
        label: t('openThePower'),
        translationKey: 'openThePower'
      },
      { key: 'syncTimeout' }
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
      changes.push(t('newRecords').replace('{count}', added));
    }

    if (updated > 0) {
      changes.push(t('updatedRecords').replace('{count}', updated));
    }

    let changeMessage;
    let changeTranslation;

    if (previousRecords.length === 0) {
      changeTranslation = {
        key: 'firstImport',
        values: {
          count: normalized.length,
          platform: platformName
        }
      };
    } else if (changes.length > 0) {
      changeTranslation = {
        key: 'changesDetected',
        values: {
          changes: changes.join(', ')
        }
      };
    } else {
      changeTranslation = {
        key: 'noChanges',
        values: {
          count: unchanged
        }
      };
    }

    changeMessage = t(changeTranslation.key);

    Object.entries(changeTranslation.values).forEach(([key, value]) => {
      changeMessage = changeMessage.replaceAll(`{${key}}`, value);
    });

    const summaryText = t('syncCompleted')
      .replace('{count}', normalized.length)
      .replace('{message}', changeMessage);
    loadRecords(finalRecords, sourceName, { persist: true });

    addNotification(
      t('syncNotificationTitle'),
      changeMessage,
      added > 0 || updated > 0 ? 'success' : 'info',
      {
        titleKey: 'syncNotificationTitle',
        key: changeTranslation.key,
        values: changeTranslation.values
      }
    );

    setSyncLoading(false);
    showSyncBanner(
      summaryText,
      'ok',
      null,
      {
        key: 'syncCompleted',
        values: {
          count: normalized.length
        },
        nested: {
          key: changeTranslation.key,
          values: changeTranslation.values,
          placeholder: 'message'
        }
      }
    );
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
        result.error || t('syncError'),
        'error',
        needsPlatform
          ? { href: 'https://app.thepowermba.com/', label: t('openThePower') }
          : null
      );

      addNotification(
        t('syncErrorTitle'),
        result.error || t('syncError'),
        'error',
        result.error
          ? null
          : {
              titleKey: 'syncErrorTitle',
              key: 'syncError',
              values: {}
            }
      );
    }
  });
}

function registerGlobalEvents() {
  window.addEventListener('aulink:language-changed', () => {
    applyTheme(document.documentElement.dataset.theme || 'dark');
    updateCalendarButtonLanguage();
    updateExtensionUI();
    populateSubjectSelect();
    populateCalendarSubjectFilter();
    if (state.allRecords.length > 0) {
      applyFilters();
    }
    if (!$('calendarView')?.classList.contains('hidden')) {
      renderCalendar();
    }

    if (currentSyncBanner) {
      const {
        message,
        type,
        actionLink,
        translationParams
      } = currentSyncBanner;

      showSyncBanner(
        message,
        type,
        actionLink,
        translationParams
      );
    }
  });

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
      copyBtn.textContent = t('copied');
      setTimeout(() => {
        copyBtn.textContent = t('copyChromeUrl');
      }, 2000);
    } catch {
      alert(t('copyManualChromeUrl'));
    }
  });

  $('btnCopyScript')?.addEventListener('click', async () => {
    const code = $('extractorCode').textContent;
    const btn = $('btnCopyScript');
    try {
      await navigator.clipboard.writeText(code);
      btn.textContent = t('scriptCopied');
      setTimeout(() => {
        btn.textContent = t('copyScript');
      }, 2200);
    } catch {
      alert(t('copyScriptError'));
    }
  });
}

function init() {
  initLanguage();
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
