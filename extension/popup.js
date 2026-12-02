const syncButton = document.getElementById('syncButton');
const openPlatformBtn = document.getElementById('openPlatformBtn');
const openAppBtn = document.getElementById('openAppBtn');
const authMoodleBtn = document.getElementById('authMoodleBtn');
const detectMoodleBtn = document.getElementById('detectMoodleBtn');
const platformSelect = document.getElementById('platformSelect');
const autoSyncToggle = document.getElementById('autoSyncToggle');
const platformDot = document.getElementById('platformDot');
const platformName = document.getElementById('platformName');
const platformHint = document.getElementById('platformHint');
const statusEl = document.getElementById('status');
const lastSyncInfo = document.getElementById('lastSyncInfo');
const extVersion = document.getElementById('extVersion');

let currentStatus = null;
let manualMoodleTab = null;

function setStatus(message, type = 'info') {
  statusEl.textContent = message;
  statusEl.className = message ? type : '';
}

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getAllDetectedTabs() {
  const detected = [...(currentStatus?.detectedTabs || [])];
  if (manualMoodleTab && !detected.some(t => t.tabId === manualMoodleTab.tabId)) {
    detected.unshift(manualMoodleTab);
  }
  return detected;
}

function updateSelectedUI() {
  const detected = getAllDetectedTabs();
  const selectedVal = platformSelect.hidden ? String(detected[0]?.tabId ?? '') : platformSelect.value;
  const selectedTab = selectedVal === 'all'
    ? null
    : detected.find(t => String(t.tabId) === selectedVal) || detected[0];

  if (selectedTab?.platformId === 'moodle' && selectedTab.needsOriginAuth) {
    authMoodleBtn.hidden = false;
    authMoodleBtn.dataset.origin = selectedTab.origin;
  } else {
    authMoodleBtn.hidden = true;
    delete authMoodleBtn.dataset.origin;
  }
}

function renderStatus(status) {
  currentStatus = status;
  if (status.version) extVersion.textContent = `v${status.version}`;

  const detected = getAllDetectedTabs();
  if (detected.length > 0) {
    const primary = detected[0];
    platformDot.classList.add('ready');
    platformName.textContent = detected.length > 1
      ? `${detected.length} plataformas abiertas`
      : primary.platformName;

    if (detected.length > 1) {
      platformSelect.hidden = false;
      platformSelect.innerHTML = '';
      const allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.textContent = `Todas las plataformas (${detected.length})`;
      platformSelect.appendChild(allOpt);

      for (const tab of detected) {
        const opt = document.createElement('option');
        opt.value = String(tab.tabId);
        opt.textContent = tab.platformName;
        platformSelect.appendChild(opt);
      }
      platformHint.textContent = 'Puedes sincronizar todas a la vez o elegir una concreta.';
    } else {
      platformSelect.hidden = true;
      platformHint.textContent = primary.platformId === 'moodle'
        ? (primary.needsOriginAuth
          ? 'Moodle detectado en esta pestaña. Pulsa Sincronizar (o Autorizar para hacerlo también desde la web).'
          : 'Moodle autorizado. Listo para sincronizar tus cursos en un clic.')
        : (primary.active
          ? 'Pestaña activa lista. Asegúrate de estar en Tareas/Entregas.'
          : 'Pestaña abierta en segundo plano. Listo para sincronizar en un clic.');
    }

    openPlatformBtn.hidden = true;
    detectMoodleBtn.hidden = true;
    syncButton.disabled = false;
    updateSelectedUI();
  } else {
    platformDot.classList.remove('ready');
    platformName.textContent = 'Sin plataforma detectada';
    platformHint.textContent = 'Abre ThePower o entra en tu Moodle y pulsa Detectar Moodle.';
    platformSelect.hidden = true;
    openPlatformBtn.hidden = false;
    detectMoodleBtn.hidden = false;
    authMoodleBtn.hidden = true;
    syncButton.disabled = true;
  }

  autoSyncToggle.checked = Boolean(status.autoSyncOnOpen);

  if (status.lastSync) {
    lastSyncInfo.textContent = `Última: ${formatTime(status.lastSync.syncedAt)} (${status.lastSync.count})`;
  } else {
    lastSyncInfo.textContent = 'Sin sincronizaciones';
  }

  openAppBtn.textContent = status.appTabOpen ? 'Ir al Gestor' : 'Abrir Gestor';
}

async function refreshStatus() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });
    if (response?.ok) {
      renderStatus(response.status);
    } else {
      setStatus('No se pudo consultar el estado de la extensión.', 'err');
    }
  } catch (error) {
    setStatus(error?.message || 'Error al inicializar la extensión.', 'err');
  }
}

platformSelect.addEventListener('change', updateSelectedUI);

authMoodleBtn.addEventListener('click', async () => {
  const origin = authMoodleBtn.dataset.origin;
  if (!origin) return;

  try {
    const granted = await chrome.permissions.request({ origins: [`${origin}/*`] });
    if (!granted) {
      setStatus('Permiso cancelado. Puedes seguir sincronizando desde este botón cuando estés en Moodle.', 'info');
      return;
    }

    await chrome.runtime.sendMessage({ type: 'REGISTER_MOODLE_ORIGIN', origin });
    if (manualMoodleTab?.origin === origin) {
      manualMoodleTab.needsOriginAuth = false;
    }
    setStatus(`Moodle autorizado (${new URL(origin).hostname}). Ya puedes sincronizarlo también con 1 clic desde la web.`, 'ok');
    await refreshStatus();
  } catch (error) {
    setStatus(error?.message || 'No se pudo autorizar el dominio de Moodle.', 'err');
  }
});

detectMoodleBtn.addEventListener('click', async () => {
  setStatus('Comprobando si la pestaña actual es Moodle…', 'info');
  try {
    const res = await chrome.runtime.sendMessage({ type: 'DETECT_ACTIVE_MOODLE' });
    if (!res?.ok) {
      setStatus(res?.error || 'La pestaña actual no parece ser un Moodle.', 'err');
      return;
    }

    const hostname = new URL(res.origin).hostname;
    manualMoodleTab = {
      tabId: res.tabId,
      active: true,
      origin: res.origin,
      hostname,
      title: res.title,
      platformId: 'moodle',
      platformName: `Moodle (${hostname})`,
      needsOriginAuth: !(currentStatus?.authorizedMoodleOrigins || []).includes(res.origin)
    };
    setStatus(`Moodle detectado (${hostname}). Pulsa "Sincronizar notas ahora".`, 'ok');
    renderStatus(currentStatus);
  } catch (error) {
    setStatus(error?.message || 'Error al detectar Moodle.', 'err');
  }
});

syncButton.addEventListener('click', async () => {
  const detected = getAllDetectedTabs();
  if (!detected.length) return;

  syncButton.disabled = true;
  setStatus('Obteniendo calificaciones y actualizando el gestor…', 'info');

  try {
    const selectedVal = platformSelect.hidden ? String(detected[0].tabId) : platformSelect.value;
    const syncAll = selectedVal === 'all';
    const selectedTab = syncAll ? null : detected.find(t => String(t.tabId) === selectedVal);

    const result = await chrome.runtime.sendMessage({
      type: 'EXT_SYNC_FROM_POPUP',
      preferredPlatformTabId: selectedTab ? selectedTab.tabId : null,
      preferredPlatformId: selectedTab ? selectedTab.platformId : null,
      preferredPlatformName: selectedTab ? selectedTab.platformName : null,
      syncAll,
      focusApp: true
    });

    if (!result?.ok) {
      setStatus(result?.error || 'No se pudo completar la sincronización.', 'err');
      return;
    }

    const actionText = result.delivery?.deliveredTo === 'new-tab'
      ? 'Gestor abierto e importación completada'
      : 'Gestor actualizado';
    const warnSuffix = result.warnings?.length ? `\nAviso: ${result.warnings.join(' | ')}` : '';
    setStatus(`${actionText}: ${result.count} registros desde ${result.platformName}.${warnSuffix}`, 'ok');
    await refreshStatus();
  } catch (error) {
    setStatus(error?.message || 'Error inesperado durante la sincronización.', 'err');
  } finally {
    syncButton.disabled = !(getAllDetectedTabs().length > 0);
  }
});

openPlatformBtn.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'OPEN_URL', url: 'https://app.thepowermba.com/' });
  window.close();
});

openAppBtn.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'OPEN_OR_FOCUS_APP' });
  window.close();
});

autoSyncToggle.addEventListener('change', async () => {
  await chrome.runtime.sendMessage({
    type: 'SET_AUTO_SYNC',
    enabled: autoSyncToggle.checked
  });
});

refreshStatus();
