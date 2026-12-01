const syncButton = document.getElementById('syncButton');
const openPlatformBtn = document.getElementById('openPlatformBtn');
const openAppBtn = document.getElementById('openAppBtn');
const autoSyncToggle = document.getElementById('autoSyncToggle');
const platformDot = document.getElementById('platformDot');
const platformName = document.getElementById('platformName');
const platformHint = document.getElementById('platformHint');
const statusEl = document.getElementById('status');
const lastSyncInfo = document.getElementById('lastSyncInfo');
const extVersion = document.getElementById('extVersion');

let currentStatus = null;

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

function renderStatus(status) {
  currentStatus = status;
  if (status.version) extVersion.textContent = `v${status.version}`;

  const detected = status.detectedTabs || [];
  if (detected.length > 0) {
    const primary = detected[0];
    platformDot.classList.add('ready');
    platformName.textContent = primary.platformName;
    platformHint.textContent = primary.active
      ? 'Pestaña activa lista. Asegúrate de estar en Tareas/Entregas.'
      : 'Pestaña abierta en segundo plano. Listo para sincronizar en un clic.';
    openPlatformBtn.hidden = true;
    syncButton.disabled = false;
  } else {
    platformDot.classList.remove('ready');
    platformName.textContent = 'Sin plataforma detectada';
    platformHint.textContent = 'Abre app.thepowermba.com e inicia sesión en tus entregas.';
    openPlatformBtn.hidden = false;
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

syncButton.addEventListener('click', async () => {
  syncButton.disabled = true;
  setStatus('Obteniendo entregas y actualizando el gestor…', 'info');

  try {
    const preferredTab = currentStatus?.detectedTabs?.[0]?.tabId ?? null;
    const result = await chrome.runtime.sendMessage({
      type: 'EXT_SYNC_FROM_POPUP',
      preferredPlatformTabId: preferredTab,
      focusApp: true
    });

    if (!result?.ok) {
      setStatus(result?.error || 'No se pudo completar la sincronización.', 'err');
      return;
    }

    const actionText = result.delivery?.deliveredTo === 'new-tab'
      ? 'Gestor abierto e importación completada'
      : 'Gestor actualizado';
    setStatus(`${actionText}: ${result.count} entregas sincronizadas.`, 'ok');
    await refreshStatus();
  } catch (error) {
    setStatus(error?.message || 'Error inesperado durante la sincronización.', 'err');
  } finally {
    syncButton.disabled = !(currentStatus?.detectedTabs?.length > 0);
  }
});

openPlatformBtn.addEventListener('click', async () => {
  const defaultUrl = currentStatus?.supportedPlatforms?.[0]?.defaultUrl || 'https://app.thepowermba.com/';
  await chrome.runtime.sendMessage({ type: 'OPEN_URL', url: defaultUrl });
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
