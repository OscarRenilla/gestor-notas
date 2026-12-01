// Puente seguro entre la extensión de Chrome y la aplicación web Gestor de Notas.
// No recibe ni transmite tokens de sesión: solo transfiere registros normalizados y estado.
(() => {
  const isGestorNotas = Boolean(
    document.querySelector('meta[name="app-id"][content="gestor-notas"]') ||
    (document.getElementById('dashboard') && document.getElementById('onboarding'))
  );

  if (!isGestorNotas) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'EXT_PING_APP') {
        sendResponse({ ok: false, isGestorNotas: false });
      }
    });
    return;
  }

  document.documentElement.dataset.gestorNotasExtension = 'ready';

  function dispatchImport(payload) {
    if (!payload || !Array.isArray(payload.records) || payload.records.length === 0) return;

    window.dispatchEvent(new CustomEvent('gestor-notas:import', {
      detail: {
        records: payload.records,
        sourceName: typeof payload.sourceName === 'string' ? payload.sourceName : 'ThePower',
        platformId: payload.platformId || null,
        platformName: payload.platformName || 'ThePower',
        syncedAt: payload.syncedAt || new Date().toISOString()
      }
    }));
  }

  async function publishReadyStatus() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });
      const status = response?.ok ? response.status : null;
      window.dispatchEvent(new CustomEvent('gestor-notas:extension-ready', {
        detail: {
          available: true,
          version: status?.version || null,
          detectedTabs: status?.detectedTabs || [],
          supportedPlatforms: status?.supportedPlatforms || [],
          lastSync: status?.lastSync || null,
          autoSyncOnOpen: Boolean(status?.autoSyncOnOpen)
        }
      }));
      return status;
    } catch {
      window.dispatchEvent(new CustomEvent('gestor-notas:extension-ready', {
        detail: { available: true, detectedTabs: [], supportedPlatforms: [] }
      }));
      return null;
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'EXT_PING_APP') {
      sendResponse({ ok: true, isGestorNotas: true });
      return false;
    }

    if (message?.type === 'GESTOR_NOTAS_IMPORT_RECORDS') {
      dispatchImport(message);
      sendResponse({ ok: true });
      return false;
    }
  });

  window.addEventListener('gestor-notas:ping', () => {
    publishReadyStatus();
  });

  window.addEventListener('gestor-notas:request-sync', async () => {
    try {
      const result = await chrome.runtime.sendMessage({ type: 'WEB_REQUEST_SYNC' });
      window.dispatchEvent(new CustomEvent('gestor-notas:sync-result', {
        detail: result || { ok: false, error: 'Sin respuesta de la extensión.' }
      }));
      await publishReadyStatus();
    } catch (error) {
      window.dispatchEvent(new CustomEvent('gestor-notas:sync-result', {
        detail: {
          ok: false,
          error: error?.message || 'No se pudo comunicar con la extensión.'
        }
      }));
    }
  });

  async function initBridge() {
    const stored = await chrome.storage.local.get(['pendingImport', 'autoSyncOnOpen']);
    if (stored.pendingImport) {
      dispatchImport(stored.pendingImport);
      await chrome.storage.local.remove('pendingImport');
    }

    const status = await publishReadyStatus();

    if (!stored.pendingImport && stored.autoSyncOnOpen && status?.detectedTabs?.length > 0) {
      const result = await chrome.runtime.sendMessage({ type: 'WEB_REQUEST_SYNC' });
      window.dispatchEvent(new CustomEvent('gestor-notas:sync-result', {
        detail: result || { ok: false }
      }));
      await publishReadyStatus();
    }
  }

  initBridge();
})();
