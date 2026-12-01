/**
 * Registro de plataformas educativas compatibles.
 * Cada plataforma define cómo detectarse a partir de la URL y un extractor
 * autocontenido que se ejecuta en el contexto MAIN de la pestaña del usuario.
 */

/**
 * Extractor autocontenido para ThePower / Prometeo.
 * El token de sesión se lee únicamente en memoria dentro de la pestaña y nunca
 * sale de ella ni se almacena.
 */
export async function extractThePowerRecords() {
  try {
    if (!location.hostname.endsWith('thepowermba.com')) {
      return {
        ok: false,
        code: 'WRONG_DOMAIN',
        error: 'Abre app.thepowermba.com y entra en tus tareas o entregas.'
      };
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
    if (!token) {
      return {
        ok: false,
        code: 'NO_SESSION',
        error: 'No se encontró una sesión activa en ThePower. Inicia sesión y vuelve a intentarlo.'
      };
    }

    const ids = [...new Set(
      [...document.querySelectorAll('a[href]')]
        .map(anchor => anchor.href.match(/[a-f0-9]{24}/i)?.[0])
        .filter(Boolean)
    )];

    if (!ids.length) {
      return {
        ok: false,
        code: 'NO_DELIVERABLES_IN_VIEW',
        error: 'No se encontraron entregas visibles en esta pantalla de ThePower. Entra en la sección de tareas/entregas y vuelve a sincronizar.'
      };
    }

    const fetchChallenge = async id => {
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
    };

    const CONCURRENCY = 8;
    const results = [];
    for (let i = 0; i < ids.length; i += CONCURRENCY) {
      const batch = ids.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.all(batch.map(fetchChallenge));
      results.push(...batchResults);
    }

    const records = results
      .filter(Boolean)
      .sort((a, b) => a.Asignatura.localeCompare(b.Asignatura));

    if (!records.length) {
      return {
        ok: false,
        code: 'EMPTY_RESPONSE',
        error: 'La plataforma no ha devuelto entregas accesibles para tu sesión actual. Comprueba que estas en la sección de tareas/entregas y que tu sesión es válida, luego vuelve a intentarlo.'
      };
    }

    return { ok: true, records };
  } catch (error) {
    return {
      ok: false,
      code: 'EXTRACTION_ERROR',
      error: error?.message || 'Error inesperado al extraer las entregas de ThePower.'
    };
  }
}

export const PLATFORMS = [
  {
    id: 'thepower',
    name: 'ThePower / Prometeo',
    defaultUrl: 'https://app.thepowermba.com/',
    urlPatterns: ['https://*.thepowermba.com/*'],
    hostPattern: /(^|\.)thepowermba\.com$/i,
    extractor: extractThePowerRecords
  }
];

export function matchPlatformByUrl(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return PLATFORMS.find(p => p.hostPattern.test(parsed.hostname)) || null;
  } catch {
    return null;
  }
}
