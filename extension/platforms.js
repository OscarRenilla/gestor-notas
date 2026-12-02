/**
 * Registro de plataformas educativas compatibles.
 * Cada plataforma define cómo detectarse y un extractor autocontenido que se
 * ejecuta en el contexto MAIN de la pestaña del usuario.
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
        id: `thepower:${id}`,
        Plataforma: 'ThePower',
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
        error: 'La plataforma no ha devuelto entregas accesibles para tu sesión actual.'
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

/**
 * Detector ligero en página para confirmar si una pestaña abierta es Moodle.
 */
export function detectMoodleInPage() {
  const cfgRoot = window.M?.cfg?.wwwroot;
  const hasMarkers = Boolean(
    cfgRoot ||
    document.querySelector(
      'meta[name="keywords"][content*="moodle" i], link[href*="theme/styles.php"], table.user-grade, #page-grade-report-user-index, #page-grade-report-overview-index'
    )
  );
  return {
    isMoodle: hasMarkers,
    origin: location.origin,
    title: document.title || location.hostname
  };
}

/**
 * Extractor autocontenido para Moodle (3.x / 4.x).
 * Lee el resumen de calificaciones y los informes de usuario de cada curso
 * utilizando las cookies de sesión actuales del navegador.
 */
export async function extractMoodleRecords() {
  try {
    const cleanText = value => String(value || '').replace(/\s+/g, ' ').trim();

    const parseLocaleNumber = str => {
      const raw = cleanText(str);
      if (!raw || raw === '-' || raw === '–') return null;
      const match = raw.match(/-?\d[\d.,]*/);
      if (!match) return null;
      let numStr = match[0];
      const lastComma = numStr.lastIndexOf(',');
      const lastDot = numStr.lastIndexOf('.');
      if (lastComma !== -1 && lastDot !== -1) {
        if (lastComma > lastDot) {
          numStr = numStr.replace(/\./g, '').replace(',', '.');
        } else {
          numStr = numStr.replace(/,/g, '');
        }
      } else if (lastComma !== -1) {
        numStr = numStr.replace(',', '.');
      }
      const parsed = Number.parseFloat(numStr);
      return Number.isFinite(parsed) ? parsed : null;
    };

    const parseRange = rangeText => {
      const raw = cleanText(rangeText);
      if (!raw) return null;
      const matches = raw.match(/-?\d[\d.,]*/g);
      if (!matches || matches.length < 2) return null;
      const min = parseLocaleNumber(matches[0]);
      const max = parseLocaleNumber(matches[matches.length - 1]);
      if (min === null || max === null || max <= min) return null;
      return { min, max };
    };

    const inferModuleType = (itemCell, href) => {
      const alt = cleanText(itemCell.querySelector('img.itemicon, img.icon')?.getAttribute('alt'));
      if (alt) return alt;
      const url = String(href || '');
      if (url.includes('/mod/assign/')) return 'Tarea';
      if (url.includes('/mod/quiz/')) return 'Cuestionario';
      if (url.includes('/mod/forum/')) return 'Foro';
      if (url.includes('/mod/workshop/')) return 'Taller';
      if (url.includes('/mod/lesson/')) return 'Lección';
      if (url.includes('/mod/lti/')) return 'Actividad externa';
      return '-';
    };

    const resolveWwwRoot = () => {
      if (window.M?.cfg?.wwwroot) {
        return String(window.M.cfg.wwwroot).replace(/\/+$/, '');
      }
      const match = location.href.match(/^(https?:\/\/.+?)(?:\/(?:my|course|grade|mod|login|user)\b|\/$)/i);
      return (match ? match[1] : location.origin).replace(/\/+$/, '');
    };

    if (
      document.body?.classList?.contains('notloggedin') ||
      /\/login\/index\.php/i.test(location.pathname)
    ) {
      return {
        ok: false,
        code: 'NO_SESSION',
        error: 'No hay una sesión activa en Moodle. Inicia sesión y vuelve a intentarlo.'
      };
    }

    const wwwroot = resolveWwwRoot();
    const isMoodleDom = Boolean(
      window.M?.cfg?.wwwroot ||
      document.querySelector(
        'meta[name="keywords"][content*="moodle" i], link[href*="theme/styles.php"], table.user-grade, body[id^="page-"]'
      )
    );
    if (!isMoodleDom) {
      return {
        ok: false,
        code: 'WRONG_DOMAIN',
        error: 'Esta pestaña no parece ser una instancia de Moodle.'
      };
    }

    const coursesMap = new Map();
    const addCourse = (id, name) => {
      const cid = String(id || '').trim();
      if (!cid || !/^\d+$/.test(cid)) return;
      const cleanName = cleanText(name);
      if (!coursesMap.has(cid)) {
        coursesMap.set(cid, { id: cid, name: cleanName || `Curso ${cid}` });
      } else if (cleanName && coursesMap.get(cid).name === `Curso ${cid}`) {
        coursesMap.get(cid).name = cleanName;
      }
    };

    const parseCourseIdFromHref = href => {
      if (!href) return null;
      try {
        const u = new URL(href, location.href);
        if (u.pathname.includes('/grade/report/') || u.pathname.includes('/course/view.php')) {
          return u.searchParams.get('id');
        }
      } catch {
        return null;
      }
      return null;
    };

    // 1. Consultar resumen general de calificaciones de Moodle
    const overviewUrl = `${wwwroot}/grade/report/overview/index.php`;
    try {
      const res = await fetch(overviewUrl, { credentials: 'same-origin' });
      if (res.redirected && /\/login\//i.test(res.url)) {
        return {
          ok: false,
          code: 'NO_SESSION',
          error: 'Tu sesión en Moodle ha caducado. Inicia sesión de nuevo.'
        };
      }
      if (res.ok) {
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        if (doc.body?.classList?.contains('notloggedin') || doc.querySelector('form#login')) {
          return {
            ok: false,
            code: 'NO_SESSION',
            error: 'No hay una sesión activa en Moodle. Inicia sesión y vuelve a intentarlo.'
          };
        }
        const links = doc.querySelectorAll('#overview-grade a[href*="grade/report/user/index.php"], a[href*="grade/report/user/index.php?id="]');
        for (const a of links) {
          const cid = parseCourseIdFromHref(a.getAttribute('href'));
          if (cid && cid !== '1') addCourse(cid, a.textContent);
        }
      }
    } catch {
      // Continuar con respaldos del DOM actual
    }

    // 2. Respaldo: cursos visibles en el DOM actual o curso actual abierto
    const currentCourseId = parseCourseIdFromHref(location.href);
    if (currentCourseId && currentCourseId !== '1') {
      const heading = document.querySelector('.page-header-headings h1, #page-header h1, h1')?.textContent;
      addCourse(currentCourseId, heading);
    }
    for (const a of document.querySelectorAll('a[href*="grade/report/user/index.php"], a[href*="course/view.php?id="]')) {
      const cid = parseCourseIdFromHref(a.getAttribute('href'));
      if (cid && cid !== '1') addCourse(cid, a.textContent);
    }

    const courses = [...coursesMap.values()];
    if (!courses.length) {
      return {
        ok: false,
        code: 'NO_DELIVERABLES_IN_VIEW',
        error: 'No se encontraron cursos con calificaciones en tu sesión de Moodle. Abre el Área personal o un curso y vuelve a intentarlo.'
      };
    }

    const extractCourseRows = (doc, course) => {
      const pageTitle = cleanText(
        doc.querySelector('.page-header-headings h1, #page-header h1, h1')?.textContent
      );
      const courseName = course.name && !course.name.startsWith('Curso ')
        ? course.name
        : (pageTitle || course.name);

      const rows = doc.querySelectorAll('table.user-grade tbody tr, table.user-grade tr');
      const items = [];

      for (const row of rows) {
        if (
          row.classList.contains('category') ||
          row.classList.contains('isparent') ||
          row.querySelector('td.baggt, td.baggb, th.baggt, th.baggb, .categoryitem, .courseitem')
        ) {
          continue;
        }

        const itemCell = row.querySelector('th.column-itemname, td.column-itemname, th.item, td.item');
        const gradeCell = row.querySelector('td.column-grade, td.grade');
        if (!itemCell || !gradeCell) continue;

        const titleEl = itemCell.querySelector('.gradeitemheader, a');
        const title = cleanText(titleEl ? titleEl.textContent : itemCell.textContent);
        if (!title) continue;

        const itemHref = itemCell.querySelector('a[href]')?.getAttribute('href') || '';
        const rangeText = row.querySelector('td.column-range, td.range')?.textContent || '';
        const pctText = row.querySelector('td.column-percentage, td.percentage')?.textContent || '';
        const feedbackCell = row.querySelector('td.column-feedback, td.feedback');
        const feedback = cleanText(feedbackCell?.textContent) || null;

        const rawGrade = parseLocaleNumber(gradeCell.textContent);
        const range = parseRange(rangeText);
        const pctValue = parseLocaleNumber(pctText);

        let nota = null;
        const criterios = [];

        if (rawGrade !== null) {
          if (range && (range.min !== 0 || range.max !== 10)) {
            nota = Number((((rawGrade - range.min) / (range.max - range.min)) * 10).toFixed(2));
            criterios.push({
              criterio: 'Calificación original en Moodle',
              maximo: range.max,
              obtenido: rawGrade
            });
          } else if (!range && pctValue !== null && rawGrade > 10) {
            nota = Number(((pctValue / 100) * 10).toFixed(2));
            criterios.push({
              criterio: 'Porcentaje en Moodle',
              maximo: 100,
              obtenido: pctValue
            });
          } else {
            nota = Number(rawGrade.toFixed(2));
          }
        }

        if (pctValue !== null && criterios.length === 0) {
          criterios.push({
            criterio: 'Porcentaje obtenido',
            maximo: 100,
            obtenido: pctValue
          });
        }

        let estado = 'PENDIENTE';
        if (nota !== null) {
          estado = nota >= 5 ? 'APPROVED' : 'SUSPENSO';
        }

        const modIdMatch = itemHref.match(/[?&]id=(\d+)/);
        const itemKey = modIdMatch
          ? `mod-${modIdMatch[1]}`
          : title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);

        items.push({
          id: `moodle:${location.hostname}:${course.id}:${itemKey}`,
          Plataforma: 'Moodle',
          FechaEntrega: null,
          Asignatura: courseName,
          Modulo: inferModuleType(itemCell, itemHref),
          Tarea: title,
          Estado: estado,
          Nota: nota,
          Feedback: feedback,
          Criterios: criterios
        });
      }

      return items;
    };

    const fetchCourseGrades = async course => {
      const targetUrl = `${wwwroot}/grade/report/user/index.php?id=${encodeURIComponent(course.id)}`;
      if (location.href.includes(`/grade/report/user/index.php`) && currentCourseId === course.id) {
        return extractCourseRows(document, course);
      }

      const res = await fetch(targetUrl, { credentials: 'same-origin' });
      if (!res.ok) return [];
      const html = await res.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return extractCourseRows(doc, course);
    };

    const CONCURRENCY = 4;
    const allItems = [];
    for (let i = 0; i < courses.length; i += CONCURRENCY) {
      const batch = courses.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.all(batch.map(fetchCourseGrades));
      for (const items of batchResults) {
        allItems.push(...items);
      }
    }

    const records = allItems.sort((a, b) =>
      a.Asignatura.localeCompare(b.Asignatura) || a.Tarea.localeCompare(b.Tarea)
    );

    if (!records.length) {
      return {
        ok: false,
        code: 'EMPTY_RESPONSE',
        error: 'Moodle no devolvió elementos calificables en tus cursos.'
      };
    }

    return { ok: true, records };
  } catch (error) {
    return {
      ok: false,
      code: 'EXTRACTION_ERROR',
      error: error?.message || 'Error inesperado al extraer calificaciones de Moodle.'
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
  },
  {
    id: 'moodle',
    name: 'Moodle',
    defaultUrl: null,
    urlPatterns: [],
    hostPattern: null,
    extractor: extractMoodleRecords
  }
];

export function isLikelyMoodleUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (/(^|\.)thepowermba\.com$/i.test(parsed.hostname)) return false;
    if (parsed.hostname === 'https://gestor-notas-teal.vercel.app/') return false;
    return (
      /(moodle|aulavirtual|aula-virtual|campus)/i.test(parsed.hostname) ||
      /(\/grade\/report\/|\/course\/view\.php|\/mod\/(assign|quiz|forum|workshop)\/|\/my\/?$)/i.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export function matchPlatformByUrl(url, authorizedMoodleOrigins = []) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

    const staticMatch = PLATFORMS.find(p => p.hostPattern && p.hostPattern.test(parsed.hostname));
    if (staticMatch) return staticMatch;

    if (authorizedMoodleOrigins.includes(parsed.origin)) {
      return PLATFORMS.find(p => p.id === 'moodle') || null;
    }

    return null;
  } catch {
    return null;
  }
}
