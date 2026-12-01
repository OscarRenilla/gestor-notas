import { PLATFORMS, matchPlatformByUrl } from './platforms.js';

export const DEFAULT_APP_URL = 'https://oscarrenilla.github.io/gestor-notas/';
export const APP_URL_PATTERNS = [
  'https://oscarrenilla.github.io/gestor-notas/*',
  'http://localhost/*',
  'http://127.0.0.1/*'
];

const STORAGE_KEYS = {
  PENDING_IMPORT: 'pendingImport',
  LAST_SYNC: 'lastSync',
  AUTO_SYNC: 'autoSyncOnOpen'
};

async function getDetectedPlatformTabs() {
  const urlPatterns = PLATFORMS.flatMap(p => p.urlPatterns);
  const tabs = await chrome.tabs.query({ url: urlPatterns });
  const matched = [];

  for (const tab of tabs) {
    const platform = matchPlatformByUrl(tab.url);
    if (!platform || tab.id === undefined) continue;
    matched.push({
      tabId: tab.id,
      windowId: tab.windowId,
      active: Boolean(tab.active),
      url: tab.url,
      title: tab.title || platform.name,
      platformId: platform.id,
      platformName: platform.name
    });
  }

  // Priorizar pestaña activa en la ventana actual, luego activas en otras ventanas
  matched.sort((a, b) => Number(b.active) - Number(a.active));
  return matched;
}

async function updateActionBadge() {
  try {
    const detected = await getDetectedPlatformTabs();
    if (detected.length > 0) {
      await chrome.action.setBadgeText({ text: 'ON' });
      await chrome.action.setBadgeBackgroundColor({ color: '#10b981' });
    } else {
      await chrome.action.setBadgeText({ text: '' });
    }
  } catch {
    // Ignorar errores de badge durante inicialización del service worker
  }
}

async function findGestorAppTab() {
  const candidates = await chrome.tabs.query({ url: APP_URL_PATTERNS });
  if (!candidates.length) return null;

  // Preferir la pestaña activa o la que corresponda explícitamente al gestor
  const sorted = [...candidates].sort((a, b) => Number(b.active) - Number(a.active));

  for (const tab of sorted) {
    if (tab.id === undefined) continue;
    try {
      const pong = await chrome.tabs.sendMessage(tab.id, { type: 'EXT_PING_APP' });
      if (pong?.isGestorNotas) return tab;
    } catch {
      // Puede ser otro localhost o una pestaña aún cargando
      if (tab.url?.startsWith(DEFAULT_APP_URL)) return tab;
    }
  }

  return null;
}

async function deliverToApp({ records, sourceName, platformId, platformName, syncedAt }, { targetTabId = null, focusApp = false } = {}) {
  const message = {
    type: 'GESTOR_NOTAS_IMPORT_RECORDS',
    records,
    sourceName,
    platformId,
    platformName,
    syncedAt
  };

  if (targetTabId !== null) {
    await chrome.tabs.sendMessage(targetTabId, message);
    return { deliveredTo: 'existing-tab', tabId: targetTabId };
  }

  const existingTab = await findGestorAppTab();
  if (existingTab?.id !== undefined) {
    try {
      await chrome.tabs.sendMessage(existingTab.id, message);
      if (focusApp) {
        await chrome.tabs.update(existingTab.id, { active: true });
        if (existingTab.windowId !== undefined) {
          await chrome.windows.update(existingTab.windowId, { focused: true });
        }
      }
      return { deliveredTo: 'existing-tab', tabId: existingTab.id };
    } catch {
      // Si el content script no respondió, guardar pendiente y recargar la pestaña
      await chrome.storage.local.set({ [STORAGE_KEYS.PENDING_IMPORT]: message });
      await chrome.tabs.reload(existingTab.id);
      if (focusApp) await chrome.tabs.update(existingTab.id, { active: true });
      return { deliveredTo: 'reloaded-tab', tabId: existingTab.id };
    }
  }

  // No hay ninguna pestaña del gestor abierta: guardar pendiente y abrir el gestor
  await chrome.storage.local.set({ [STORAGE_KEYS.PENDING_IMPORT]: message });
  const newTab = await chrome.tabs.create({ url: DEFAULT_APP_URL, active: true });
  return { deliveredTo: 'new-tab', tabId: newTab.id };
}

async function runSync({ targetTabId = null, preferredPlatformTabId = null, focusApp = false } = {}) {
  const detectedTabs = await getDetectedPlatformTabs();
  if (!detectedTabs.length) {
    return {
      ok: false,
      code: 'NO_PLATFORM_TAB',
      error: 'No hay ninguna plataforma compatible abierta. Abre app.thepowermba.com en la pantalla de tareas/entregas.'
    };
  }

  const chosenTab = (preferredPlatformTabId !== null
    ? detectedTabs.find(t => t.tabId === preferredPlatformTabId)
    : null) || detectedTabs[0];

  const platform = PLATFORMS.find(p => p.id === chosenTab.platformId);
  if (!platform) {
    return {
      ok: false,
      code: 'UNSUPPORTED_PLATFORM',
      error: 'Plataforma no compatible.'
    };
  }

  let executionResult;
  try {
    const [execution] = await chrome.scripting.executeScript({
      target: { tabId: chosenTab.tabId },
      world: 'MAIN',
      func: platform.extractor
    });
    executionResult = execution?.result;
  } catch (error) {
    return {
      ok: false,
      code: 'SCRIPT_INJECTION_FAILED',
      error: error?.message || 'No se pudo acceder a la pestaña de la plataforma.'
    };
  }

  if (!executionResult?.ok || !Array.isArray(executionResult.records)) {
    return {
      ok: false,
      code: executionResult?.code || 'EXTRACTION_FAILED',
      error: executionResult?.error || 'No se pudieron obtener entregas desde la plataforma.'
    };
  }

  const syncedAt = new Date().toISOString();
  const payload = {
    records: executionResult.records,
    sourceName: `Sincronización con ${platform.name}`,
    platformId: platform.id,
    platformName: platform.name,
    syncedAt
  };

  await chrome.storage.local.set({
    [STORAGE_KEYS.LAST_SYNC]: {
      syncedAt,
      platformId: platform.id,
      platformName: platform.name,
      count: executionResult.records.length
    }
  });

  const delivery = await deliverToApp(payload, { targetTabId, focusApp });

  return {
    ok: true,
    count: executionResult.records.length,
    platformId: platform.id,
    platformName: platform.name,
    syncedAt,
    delivery
  };
}

async function getStatus() {
  const [detectedTabs, appTab, stored] = await Promise.all([
    getDetectedPlatformTabs(),
    findGestorAppTab(),
    chrome.storage.local.get([STORAGE_KEYS.LAST_SYNC, STORAGE_KEYS.AUTO_SYNC])
  ]);

  const manifest = chrome.runtime.getManifest();
  return {
    version: manifest.version,
    supportedPlatforms: PLATFORMS.map(({ id, name, defaultUrl }) => ({ id, name, defaultUrl })),
    detectedTabs,
    appTabOpen: Boolean(appTab),
    lastSync: stored[STORAGE_KEYS.LAST_SYNC] || null,
    autoSyncOnOpen: Boolean(stored[STORAGE_KEYS.AUTO_SYNC])
  };
}

chrome.runtime.onInstalled.addListener(() => {
  updateActionBadge();
});

chrome.runtime.onStartup.addListener(() => {
  updateActionBadge();
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    updateActionBadge();
  }
});

chrome.tabs.onRemoved.addListener(() => {
  updateActionBadge();
});

chrome.tabs.onActivated.addListener(() => {
  updateActionBadge();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case 'GET_STATUS': {
        const status = await getStatus();
        sendResponse({ ok: true, status });
        break;
      }

      case 'SET_AUTO_SYNC': {
        const enabled = Boolean(message.enabled);
        await chrome.storage.local.set({ [STORAGE_KEYS.AUTO_SYNC]: enabled });
        sendResponse({ ok: true, autoSyncOnOpen: enabled });
        break;
      }

      case 'EXT_SYNC_FROM_POPUP': {
        const result = await runSync({
          preferredPlatformTabId: message.preferredPlatformTabId ?? null,
          focusApp: message.focusApp !== false
        });
        sendResponse(result);
        break;
      }

      case 'WEB_REQUEST_SYNC': {
        const senderTabId = sender.tab?.id ?? null;
        const result = await runSync({
          targetTabId: senderTabId,
          focusApp: false
        });
        sendResponse(result);
        break;
      }

      case 'OPEN_URL': {
        if (typeof message.url === 'string' && message.url.startsWith('https://')) {
          const tab = await chrome.tabs.create({ url: message.url, active: true });
          sendResponse({ ok: true, tabId: tab.id });
        } else {
          sendResponse({ ok: false, error: 'URL no permitida.' });
        }
        break;
      }

      case 'OPEN_OR_FOCUS_APP': {
        const existingTab = await findGestorAppTab();
        if (existingTab?.id !== undefined) {
          await chrome.tabs.update(existingTab.id, { active: true });
          if (existingTab.windowId !== undefined) {
            await chrome.windows.update(existingTab.windowId, { focused: true });
          }
          sendResponse({ ok: true, tabId: existingTab.id });
        } else {
          const newTab = await chrome.tabs.create({ url: DEFAULT_APP_URL, active: true });
          sendResponse({ ok: true, tabId: newTab.id });
        }
        break;
      }

      default:
        sendResponse({ ok: false, error: 'Acción desconocida.' });
    }
  })().catch(error => {
    sendResponse({ ok: false, error: error?.message || 'Error interno en la extensión.' });
  });

  return true;
});
