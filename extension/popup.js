const APP_URL = 'https://oscarrenilla.github.io/gestor-notas/';
const button = document.getElementById('syncButton');
const status = document.getElementById('status');

// Esta función se ejecuta en la pestaña de ThePower mediante scripting.executeScript.
// El token se utiliza únicamente en memoria y no se devuelve ni se almacena.
async function extractThePowerRecords() {
  if (!location.hostname.endsWith('thepowermba.com')) {
    throw new Error('Abre app.thepowermba.com en la pestaña actual y entra en tus entregas.');
  }

  const getToken = async () => {
    for (const key of Object.keys(localStorage)) {
      const value = localStorage.getItem(key);
      if (!value || !value.includes('eyJ')) continue;
      const match = value.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
      if (match) return match[0];
    }

    return new Promise(resolve => {
      const request = indexedDB.open('firebaseLocalStorageDb');
      request.onerror = () => resolve(null);
      request.onsuccess = () => {
        try {
          const transaction = request.result.transaction('firebaseLocalStorage', 'readonly');
          const store = transaction.objectStore('firebaseLocalStorage');
          const getAll = store.getAll();
          getAll.onerror = () => resolve(null);
          getAll.onsuccess = () => {
            const entry = getAll.result.find(item => item?.value?.stsTokenManager?.accessToken);
            resolve(entry?.value?.stsTokenManager?.accessToken || null);
          };
        } catch {
          resolve(null);
        }
      };
    });
  };

  const token = await getToken();
  if (!token) throw new Error('No se encontró una sesión activa. Cierra sesión y vuelve a entrar en ThePower.');

  const ids = [...new Set(
    [...document.querySelectorAll('a[href]')]
      .map(anchor => anchor.href.match(/[a-f0-9]{24}/i)?.[0])
      .filter(Boolean)
  )];
  if (!ids.length) throw new Error('No se encontraron entregas en esta pantalla. Abre la sección de tareas/entregas.');

  const results = await Promise.all(ids.map(async id => {
    const response = await fetch(`https://api.thepowermba.com/api/challenges/${id}?liveEventsLimit=3`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
    });
    if (!response.ok) return null;

    const data = await response.json();
    const scoreValue = data?.deliverable?.score;
    const score = scoreValue !== undefined && scoreValue !== null && scoreValue !== ''
      ? Number.parseFloat(scoreValue)
      : null;
    const date = data?.availableDates?.endDate || data?.deliverable?.updatedAt || data?.createdAt || null;
    const scoreByCriteria = new Map(
      (data?.deliverable?.scoreByCriteria || []).map(item => [item._id, item.score])
    );
    const criteria = (data?.evaluationCriteria || []).map(item => ({
      criterio: item.criteria,
      maximo: item.score,
      obtenido: scoreByCriteria.has(item._id) ? scoreByCriteria.get(item._id) : null
    }));

    return {
      id,
      FechaEntrega: date,
      Asignatura: data?.promotion?.title || 'Sin asignatura',
      Modulo: data?.module?.name || '-',
      Tarea: data?.title || id,
      Estado: data?.deliverable?.status || data?.status || '-',
      Nota: Number.isFinite(score) ? score : null,
      Feedback: data?.deliverable?.feedback || null,
      Criterios: criteria
    };
  }));

  const records = results.filter(Boolean).sort((a, b) => a.Asignatura.localeCompare(b.Asignatura));
  if (!records.length) throw new Error('La plataforma no ha devuelto entregas.');
  return records;
}

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Conectando con ThePower…';
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab?.id) throw new Error('No se pudo identificar la pestaña actual.');

    const [execution] = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      world: 'MAIN',
      func: extractThePowerRecords
    });
    const records = execution?.result;
    if (!Array.isArray(records) || !records.length) throw new Error('No se recibieron registros de ThePower.');

    const appTabs = await chrome.tabs.query({ url: `${APP_URL}*` });
    const appTab = appTabs.find(tab => tab.id !== undefined);
    if (!appTab?.id) {
      throw new Error('No encuentro el gestor abierto. Abre primero la página publicada del Gestor de Notas y vuelve a intentarlo.');
    }

    await chrome.tabs.sendMessage(appTab.id, {
      type: 'GESTOR_NOTAS_IMPORT_RECORDS',
      records,
      sourceName: 'Sincronización con ThePower'
    });
    status.textContent = `Importación completada: ${records.length} entregas enviadas al gestor.`;
  } catch (error) {
    status.textContent = error?.message || 'No se pudo completar la importación.';
  } finally {
    button.disabled = false;
  }
});
