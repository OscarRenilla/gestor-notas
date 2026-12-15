import {
  PLATFORMS,
  detectMoodleInPage,
  isLikelyMoodleUrl,
  matchPlatformByUrl
} from './platforms/index.js';

export const DEFAULT_APP_URL = 'https://gestor-notas-teal.vercel.app/';
export const APP_URL_PATTERNS = [
  'https://gestor-notas-teal.vercel.app/*',
  'https://oscarrenilla.github.io/gestor-notas/*',
  'http://localhost/*',
  'http://127.0.0.1/*'
];

const STORAGE_KEYS = {
  PENDING_IMPORT: 'pendingImport',
  LAST_SYNC: 'lastSync',
  AUTO_SYNC: 'autoSyncOnOpen',
  MOODLE_ORIGINS: 'authorizedMoodleOrigins'
};

async function getAuthorizedMoodleOrigins() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.MOODLE_ORIGINS);
  const rawOrigins = Array.isArray(stored[STORAGE_KEYS.MOODLE_ORIGINS])
    ? stored[STORAGE_KEYS.MOODLE_ORIGINS]
    : [];

  const verified = [];
  for (const origin of rawOrigins) {
    try {
      const hasPerm = await chrome.permissions.contains({ origins: [`${origin}/*`] });
      if (hasPerm) verified.push(origin);
    } catch {
      // Ignorar orígenes inválidos
    }
  }

  if (verified.length !== rawOrigins.length) {
    await chrome.storage.local.set({ [STORAGE_KEYS.MOODLE_ORIGINS]: verified });
  }
  return verified;
}

async function getDetectedPlatformTabs() {
  const [tabs, moodleOrigins] = await Promise.all([
    chrome.tabs.query({}),
    getAuthorizedMoodleOrigins()
  ]);

  const matched = [];

  for (const tab of tabs) {
    if (tab.id === undefined || !tab.url) continue;

    let origin = null;
    let hostname = '';
    try {
      const u = new URL(tab.url);
      origin = u.origin;
      hostname = u.hostname;
    } catch {
      continue;
    }

    const platform = matchPlatformByUrl(tab.url, moodleOrigins);
    if (platform) {
      matched.push({
        tabId: tab.id,
        windowId: tab.windowId,
        active: Boolean(tab.active),
        url: tab.url,
        origin,
        hostname,
        title: tab.title || platform.name,
        platformId: platform.id,
        platformName: platform.id === 'moodle' ? `Moodle (${hostname})` : platform.name,
        needsOriginAuth: false
      });
      continue;
    }

    if (isLikelyMoodleUrl(tab.url)) {
      matched.push({
        tabId: tab.id,
        windowId: tab.windowId,
        active: Boolean(tab.active),
        url: tab.url,
        origin,
        hostname,
        title: tab.title || 'Moodle',
        platformId: 'moodle',
        platformName: `Moodle (${hostname})`,
        needsOriginAuth: true
      });
    }
  }

  // Priorizar pestaña activa y pestañas ya autorizadas
  matched.sort((a, b) => {
    if (a.needsOriginAuth !== b.needsOriginAuth) return Number(a.needsOriginAuth) - Number(b.needsOriginAuth);
    return Number(b.active) - Number(a.active);
  });
  return matched;
}

async function updateActionBadge() {
  try {
    const detected = await getDetectedPlatformTabs();
    if (detected.length > 0) {
      await chrome.action.setBadgeText({ text: 'ON' });
      await chrome.action.setBadgeBackgroundColor({
        color: detected.some(d => !d.needsOriginAuth) ? '#10b981' : '#f59e0b'
      });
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

  const sorted = [...candidates].sort((a, b) => Number(b.active) - Number(a.active));

  for (const tab of sorted) {
    if (tab.id === undefined) continue;
    try {
      const pong = await chrome.tabs.sendMessage(tab.id, { type: 'EXT_PING_APP' });
      if (pong?.isGestorNotas) return tab;
    } catch {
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
      await chrome.storage.local.set({ [STORAGE_KEYS.PENDING_IMPORT]: message });
      await chrome.tabs.reload(existingTab.id);
      if (focusApp) await chrome.tabs.update(existingTab.id, { active: true });
      return { deliveredTo: 'reloaded-tab', tabId: existingTab.id };
    }
  }

  await chrome.storage.local.set({ [STORAGE_KEYS.PENDING_IMPORT]: message });
  const newTab = await chrome.tabs.create({ url: DEFAULT_APP_URL, active: true });
  return { deliveredTo: 'new-tab', tabId: newTab.id };
}

async function extractFromTab(tabInfo) {
  const platform = PLATFORMS.find(p => p.id === tabInfo.platformId);
  if (!platform) {
    return { ok: false, code: 'UNSUPPORTED_PLATFORM', error: 'Plataforma no compatible.' };
  }

  try {
    const [execution] = await chrome.scripting.executeScript({
      target: { tabId: tabInfo.tabId },
      world: 'MAIN',
      func: platform.extractor
    });
    const res = execution?.result;
    if (!res?.ok || !Array.isArray(res.records)) {
      return {
        ok: false,
        code: res?.code || 'EXTRACTION_FAILED',
        error: res?.error || `No se pudieron obtener calificaciones desde ${tabInfo.platformName}.`
      };
    }
    return { ok: true, records: res.records, platformName: tabInfo.platformName, platformId: platform.id };
  } catch (error) {
    return {
      ok: false,
      code: 'SCRIPT_INJECTION_FAILED',
      error: error?.message || `No se pudo acceder a la pestaña de ${tabInfo.platformName}.`
    };
  }
}

let isSyncInProgress = false;

async function runSync(options = {}) {
  if (isSyncInProgress) {
    return {
      ok: false,
      code: 'SYNC_IN_PROGRESS',
      error: 'Ya hay una sincronización en curso. Espera unos segundos.'
    };
  }

  isSyncInProgress = true;
  try {
    return await executeSync(options);
  } finally {
    isSyncInProgress = false;
  }
}

async function executeSync({ targetTabId = null, preferredPlatformTabId = null, preferredPlatformId = null, preferredPlatformName = null, syncAll = false, focusApp = false } = {}) {
  const detectedTabs = await getDetectedPlatformTabs();

  let targets = [];
  if (preferredPlatformTabId !== null) {
    const specific = detectedTabs.find(t => t.tabId === preferredPlatformTabId);
    if (specific) {
      targets = [specific];
    } else if (preferredPlatformId) {
      targets = [{
        tabId: preferredPlatformTabId,
        platformId: preferredPlatformId,
        platformName: preferredPlatformName || preferredPlatformId
      }];
    }
  } else if (syncAll) {
    targets = detectedTabs.filter(t => !t.needsOriginAuth || t.active);
  }

  if (!targets.length && !detectedTabs.length) {
    return {
      ok: false,
      code: 'NO_PLATFORM_TAB',
      error: 'No hay ninguna plataforma compatible abierta (ThePower o Moodle).'
    };
  }

  if (!targets.length) {
    // Si viene de la web (targetTabId !== null), usar pestañas autorizadas; si ninguna lo está, avisar
    const authorizedTabs = detectedTabs.filter(t => !t.needsOriginAuth);
    if (targetTabId !== null && !authorizedTabs.length) {
      return {
        ok: false,
        code: 'MOODLE_AUTH_REQUIRED',
        error: `Moodle detectado (${detectedTabs[0].hostname}), pero necesita permiso una vez. Abre la pestaña de Moodle y pulsa el icono de la extensión para autorizarlo o sincronizar.`
      };
    }
    targets = authorizedTabs.length ? (syncAll ? authorizedTabs : [authorizedTabs[0]]) : [detectedTabs[0]];
  }

  const allRecords = [];
  const syncedNames = [];
  const errors = [];

  for (const tabInfo of targets) {
    const res = await extractFromTab(tabInfo);
    if (res.ok) {
      allRecords.push(...res.records);
      syncedNames.push(res.platformName);
    } else {
      errors.push(`${tabInfo.platformName}: ${res.error}`);
    }
  }

  if (!allRecords.length) {
    return {
      ok: false,
      code: 'EXTRACTION_FAILED',
      error: errors[0] || 'No se pudieron obtener registros de las plataformas detectadas.'
    };
  }

  const uniqueNames = [...new Set(syncedNames)];
  const combinedName = uniqueNames.join(' + ');
  const syncedAt = new Date().toISOString();

  const payload = {
    records: allRecords,
    sourceName: `Sincronización con ${combinedName}`,
    platformId: targets.length === 1 ? targets[0].platformId : 'multi',
    platformName: combinedName,
    syncedAt
  };

  await chrome.storage.local.set({
    [STORAGE_KEYS.LAST_SYNC]: {
      syncedAt,
      platformId: payload.platformId,
      platformName: combinedName,
      count: allRecords.length
    }
  });

  const delivery = await deliverToApp(payload, { targetTabId, focusApp });

  return {
    ok: true,
    count: allRecords.length,
    platformId: payload.platformId,
    platformName: combinedName,
    syncedAt,
    warnings: errors,
    delivery
  };
}

async function getStatus() {
  const [detectedTabs, appTab, stored, moodleOrigins] = await Promise.all([
    getDetectedPlatformTabs(),
    findGestorAppTab(),
    chrome.storage.local.get([STORAGE_KEYS.LAST_SYNC, STORAGE_KEYS.AUTO_SYNC]),
    getAuthorizedMoodleOrigins()
  ]);

  const manifest = chrome.runtime.getManifest();
  return {
    version: manifest.version,
    supportedPlatforms: PLATFORMS.map(({ id, name, defaultUrl }) => ({ id, name, defaultUrl })),
    detectedTabs,
    authorizedMoodleOrigins: moodleOrigins,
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

      case 'REGISTER_MOODLE_ORIGIN': {
        const origin = typeof message.origin === 'string' ? message.origin.trim() : '';
        if (!origin.startsWith('http://') && !origin.startsWith('https://')) {
          sendResponse({ ok: false, error: 'Origen no válido.' });
          break;
        }
        const stored = await chrome.storage.local.get(STORAGE_KEYS.MOODLE_ORIGINS);
        const current = Array.isArray(stored[STORAGE_KEYS.MOODLE_ORIGINS])
          ? stored[STORAGE_KEYS.MOODLE_ORIGINS]
          : [];
        if (!current.includes(origin)) {
          current.push(origin);
          await chrome.storage.local.set({ [STORAGE_KEYS.MOODLE_ORIGINS]: current });
        }
        await updateActionBadge();
        sendResponse({ ok: true, authorizedMoodleOrigins: current });
        break;
      }

      case 'DETECT_ACTIVE_MOODLE': {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!activeTab?.id) {
          sendResponse({ ok: false, error: 'No se encontró ninguna pestaña activa.' });
          break;
        }
        try {
          const [execution] = await chrome.scripting.executeScript({
            target: { tabId: activeTab.id },
            world: 'MAIN',
            func: detectMoodleInPage
          });
          const res = execution?.result;
          if (!res?.isMoodle) {
            sendResponse({ ok: false, error: 'Esta pestaña no parece ser un Moodle.' });
            break;
          }
          sendResponse({
            ok: true,
            tabId: activeTab.id,
            origin: res.origin,
            title: res.title
          });
        } catch (error) {
          sendResponse({
            ok: false,
            error: error?.message || 'No se pudo inspeccionar la pestaña actual.'
          });
        }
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
          preferredPlatformId: message.preferredPlatformId ?? null,
          preferredPlatformName: message.preferredPlatformName ?? null,
          syncAll: Boolean(message.syncAll),
          focusApp: message.focusApp !== false
        });
        sendResponse(result);
        break;
      }

      case 'WEB_REQUEST_SYNC': {
        const senderTabId = sender.tab?.id ?? null;
        const result = await runSync({
          targetTabId: senderTabId,
          syncAll: true,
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
