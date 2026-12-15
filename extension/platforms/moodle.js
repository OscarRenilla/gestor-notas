/**
 * Extractor autocontenido para Moodle (3.x / 4.x).
 * Lee el resumen de calificaciones y los informes de usuario de cada curso
 * utilizando las cookies de sesión actuales del navegador.
 */
export async function extractMoodleRecords() {
  try {
    const MOODLE_MONTHS = {
      enero: 1, ene: 1, january: 1, jan: 1,
      febrero: 2, feb: 2, february: 2,
      marzo: 3, mar: 3, march: 3,
      abril: 4, abr: 4, april: 4, apr: 4,
      mayo: 5, may: 5,
      junio: 6, jun: 6, june: 6,
      julio: 7, jul: 7, july: 7,
      agosto: 8, ago: 8, august: 8, aug: 8,
      septiembre: 9, setiembre: 9, sep: 9, sept: 9, september: 9,
      octubre: 10, oct: 10, october: 10,
      noviembre: 11, nov: 11, november: 11,
      diciembre: 12, dic: 12, december: 12, dec: 12
    };

    const parseMoodleDateToIso = (raw) => {
      if (!raw) return null;
      const text = String(raw).trim();
      if (!text || text === "-" || text === "–") return null;

      const pad2 = (n) => String(n).padStart(2, "0");
      const isValidDate = (y, m, d) => {
        if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
        return d <= new Date(y, m, 0).getDate();
      };

      const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2})?)?$/i);
      if (isoMatch) {
        const y = Number(isoMatch[1]);
        const m = Number(isoMatch[2]);
        const d = Number(isoMatch[3]);
        if (!isValidDate(y, m, d)) return null;
        if (isoMatch[4] === undefined) return `${y}-${pad2(m)}-${pad2(d)}`;
        const hh = Number(isoMatch[4]);
        const mm = Number(isoMatch[5]);
        const ss = isoMatch[6] !== undefined ? Number(isoMatch[6]) : 0;
        if (hh > 23 || mm > 59 || ss > 59) return null;
        if (isoMatch[7]) return text;
        return `${y}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`;
      }

      const normalized = text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/^(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*,?\s*/i, "")
        .replace(/\s+/g, " ")
        .trim();

      const match = normalized.match(
        /^(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:de\s+|del\s+)?(\d{4})(?:[\s,]+(?:a\s+las\s+)?(\d{1,2}):(\d{2})(?:\s*(am|pm))?)?$/i
      );
      if (match) {
        const d = Number(match[1]);
        const m = MOODLE_MONTHS[match[2]];
        const y = Number(match[3]);
        if (!m || !isValidDate(y, m, d)) return null;
        if (match[4] === undefined) return `${y}-${pad2(m)}-${pad2(d)}`;

        let hh = Number(match[4]);
        const mm = Number(match[5]);
        const ampm = match[6]?.toLowerCase();
        if (mm > 59) return null;
        if (ampm) {
          if (hh < 1 || hh > 12) return null;
          if (ampm === "pm" && hh < 12) hh += 12;
          if (ampm === "am" && hh === 12) hh = 0;
        } else if (hh > 23) {
          return null;
        }
        return `${y}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:00`;
      }

      const slashMatch = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\s,·]+(\d{1,2}):(\d{2}))?$/);
      if (slashMatch) {
        const d = Number(slashMatch[1]);
        const m = Number(slashMatch[2]);
        const y = Number(slashMatch[3]);
        if (!isValidDate(y, m, d)) return null;
        if (slashMatch[4] === undefined) return `${y}-${pad2(m)}-${pad2(d)}`;
        const hh = Number(slashMatch[4]);
        const mm = Number(slashMatch[5]);
        if (hh > 23 || mm > 59) return null;
        return `${y}-${pad2(m)}-${pad2(d)}T${pad2(hh)}:${pad2(mm)}:00`;
      }

      return null;
    };

    const extractMoodleActivityDates = (root = document) => {
      const datesContainer = root.querySelector('[data-region="activity-dates"]');

      if (!datesContainer) {
        return {
          FechaApertura: null,
          FechaEntrega: null,
        };
      }

      const dateElements = datesContainer.querySelectorAll(":scope > div");

      let fechaApertura = null;
      let fechaEntrega = null;

      dateElements.forEach((element) => {
        const text = (element.innerText || element.textContent || "").trim();

        if (/^(?:Apertura|Opened):/i.test(text)) {
          fechaApertura = parseMoodleDateToIso(text.replace(/^(?:Apertura|Opened):\s*/i, "").trim());
        }

        if (/^(?:Cierre|Entrega|Due|Closes):/i.test(text)) {
          fechaEntrega = parseMoodleDateToIso(text.replace(/^(?:Cierre|Entrega|Due|Closes):\s*/i, "").trim());
        }
      });

      return {
        FechaApertura: fechaApertura,
        FechaEntrega: fechaEntrega,
      };
    };
    const cleanText = (value) =>
      String(value || "")
        .replace(/\s+/g, " ")
        .trim();

    const parseLocaleNumber = (str) => {
      const raw = cleanText(str);
      if (!raw || raw === "-" || raw === "–") return null;
      const match = raw.match(/-?\d[\d.,]*/);
      if (!match) return null;
      let numStr = match[0];
      const lastComma = numStr.lastIndexOf(",");
      const lastDot = numStr.lastIndexOf(".");
      if (lastComma !== -1 && lastDot !== -1) {
        if (lastComma > lastDot) {
          numStr = numStr.replace(/\./g, "").replace(",", ".");
        } else {
          numStr = numStr.replace(/,/g, "");
        }
      } else if (lastComma !== -1) {
        numStr = numStr.replace(",", ".");
      }
      const parsed = Number.parseFloat(numStr);
      return Number.isFinite(parsed) ? parsed : null;
    };

    const parseRange = (rangeText) => {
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
      const alt = cleanText(
        itemCell.querySelector("img.itemicon, img.icon")?.getAttribute("alt"),
      );
      if (alt) return alt;
      const url = String(href || "");
      if (url.includes("/mod/assign/")) return "Tarea";
      if (url.includes("/mod/quiz/")) return "Cuestionario";
      if (url.includes("/mod/forum/")) return "Foro";
      if (url.includes("/mod/workshop/")) return "Taller";
      if (url.includes("/mod/lesson/")) return "Lección";
      if (url.includes("/mod/lti/")) return "Actividad externa";
      return "-";
    };

    const resolveWwwRoot = () => {
      if (window.M?.cfg?.wwwroot) {
        return String(window.M.cfg.wwwroot).replace(/\/+$/, "");
      }
      const match = location.href.match(
        /^(https?:\/\/.+?)(?:\/(?:my|course|grade|mod|login|user)\b|\/$)/i,
      );
      return (match ? match[1] : location.origin).replace(/\/+$/, "");
    };

    if (
      document.body?.classList?.contains("notloggedin") ||
      /\/login\/index\.php/i.test(location.pathname)
    ) {
      return {
        ok: false,
        code: "NO_SESSION",
        error:
          "No hay una sesión activa en Moodle. Inicia sesión y vuelve a intentarlo.",
      };
    }

    const wwwroot = resolveWwwRoot();
    const isMoodleDom = Boolean(
      window.M?.cfg?.wwwroot ||
      document.querySelector(
        'meta[name="keywords"][content*="moodle" i], link[href*="theme/styles.php"], table.user-grade, body[id^="page-"]',
      ),
    );
    if (!isMoodleDom) {
      return {
        ok: false,
        code: "WRONG_DOMAIN",
        error: "Esta pestaña no parece ser una instancia de Moodle.",
      };
    }

    const coursesMap = new Map();
    const addCourse = (id, name) => {
      const cid = String(id || "").trim();
      if (!cid || !/^\d+$/.test(cid)) return;
      const cleanName = cleanText(name);
      if (!coursesMap.has(cid)) {
        coursesMap.set(cid, { id: cid, name: cleanName || `Curso ${cid}` });
      } else if (cleanName && coursesMap.get(cid).name === `Curso ${cid}`) {
        coursesMap.get(cid).name = cleanName;
      }
    };

    const parseCourseIdFromHref = (href) => {
      if (!href) return null;
      try {
        const u = new URL(href, location.href);
        if (
          u.pathname.includes("/grade/report/") ||
          u.pathname.includes("/course/view.php")
        ) {
          return u.searchParams.get("id");
        }
      } catch {
        return null;
      }
      return null;
    };

    // 1. Consultar resumen general de calificaciones de Moodle
    const overviewUrl = `${wwwroot}/grade/report/overview/index.php`;
    try {
      const res = await fetch(overviewUrl, { credentials: "same-origin" });
      if (res.redirected && /\/login\//i.test(res.url)) {
        return {
          ok: false,
          code: "NO_SESSION",
          error: "Tu sesión en Moodle ha caducado. Inicia sesión de nuevo.",
        };
      }
      if (res.ok) {
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        if (
          doc.body?.classList?.contains("notloggedin") ||
          doc.querySelector("form#login")
        ) {
          return {
            ok: false,
            code: "NO_SESSION",
            error:
              "No hay una sesión activa en Moodle. Inicia sesión y vuelve a intentarlo.",
          };
        }
        const links = doc.querySelectorAll(
          '#overview-grade a[href*="grade/report/user/index.php"], a[href*="grade/report/user/index.php?id="]',
        );
        for (const a of links) {
          const cid = parseCourseIdFromHref(a.getAttribute("href"));
          if (cid && cid !== "1") addCourse(cid, a.textContent);
        }
      }
    } catch {
      // Continuar con respaldos del DOM actual
    }

    // 2. Respaldo: cursos visibles en el DOM actual o curso actual abierto
    const currentCourseId = parseCourseIdFromHref(location.href);
    if (currentCourseId && currentCourseId !== "1") {
      const heading = document.querySelector(
        ".page-header-headings h1, #page-header h1, h1",
      )?.textContent;
      addCourse(currentCourseId, heading);
    }
    for (const a of document.querySelectorAll(
      'a[href*="grade/report/user/index.php"], a[href*="course/view.php?id="]',
    )) {
      const cid = parseCourseIdFromHref(a.getAttribute("href"));
      if (cid && cid !== "1") addCourse(cid, a.textContent);
    }

    const courses = [...coursesMap.values()];
    if (!courses.length) {
      return {
        ok: false,
        code: "NO_DELIVERABLES_IN_VIEW",
        error:
          "No se encontraron cursos con calificaciones en tu sesión de Moodle. Abre el Área personal o un curso y vuelve a intentarlo.",
      };
    }

    const extractCourseRows = (doc, course) => {
      const pageTitle = cleanText(
        doc.querySelector(".page-header-headings h1, #page-header h1, h1")
          ?.textContent,
      );
      const courseName =
        course.name && !course.name.startsWith("Curso ")
          ? course.name
          : pageTitle || course.name;

      const rows = doc.querySelectorAll(
        "table.user-grade tbody tr, table.user-grade tr",
      );
      const items = [];

      for (const row of rows) {
        if (
          row.classList.contains("category") ||
          row.classList.contains("isparent") ||
          row.querySelector(
            "td.baggt, td.baggb, th.baggt, th.baggb, .categoryitem, .courseitem",
          )
        ) {
          continue;
        }

        const itemCell = row.querySelector(
          "th.column-itemname, td.column-itemname, th.item, td.item",
        );
        const gradeCell = row.querySelector("td.column-grade, td.grade");
        if (!itemCell || !gradeCell) continue;

        const titleEl = itemCell.querySelector(".gradeitemheader, a");
        const title = cleanText(
          titleEl ? titleEl.textContent : itemCell.textContent,
        );
        if (!title) continue;

        const itemHref =
          itemCell.querySelector("a[href]")?.getAttribute("href") || "";
        const rangeText =
          row.querySelector("td.column-range, td.range")?.textContent || "";
        const pctText =
          row.querySelector("td.column-percentage, td.percentage")
            ?.textContent || "";
        const feedbackCell = row.querySelector(
          "td.column-feedback, td.feedback",
        );
        const feedback = cleanText(feedbackCell?.textContent) || null;

        const rawGrade = parseLocaleNumber(gradeCell.textContent);
        const range = parseRange(rangeText);
        const pctValue = parseLocaleNumber(pctText);

        let nota = null;
        const criterios = [];

        if (rawGrade !== null) {
          if (range && (range.min !== 0 || range.max !== 10)) {
            nota = Number(
              (((rawGrade - range.min) / (range.max - range.min)) * 10).toFixed(
                2,
              ),
            );
            criterios.push({
              criterio: "Calificación original en Moodle",
              maximo: range.max,
              obtenido: rawGrade,
            });
          } else if (!range && pctValue !== null && rawGrade > 10) {
            nota = Number(((pctValue / 100) * 10).toFixed(2));
            criterios.push({
              criterio: "Porcentaje en Moodle",
              maximo: 100,
              obtenido: pctValue,
            });
          } else {
            nota = Number(rawGrade.toFixed(2));
          }
        }

        if (pctValue !== null && criterios.length === 0) {
          criterios.push({
            criterio: "Porcentaje obtenido",
            maximo: 100,
            obtenido: pctValue,
          });
        }

        let estado = "PENDIENTE";
        if (nota !== null) {
          estado = nota >= 5 ? "APPROVED" : "SUSPENSO";
        }

        const modIdMatch = itemHref.match(/[?&]id=(\d+)/);
        const itemKey = modIdMatch
          ? `mod-${modIdMatch[1]}`
          : title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .slice(0, 60);

        items.push({
          id: `moodle:${location.hostname}:${course.id}:${itemKey}`,
          Plataforma: "Moodle",
          FechaApertura: null,
          FechaEntrega: null,
          _activityUrl: itemHref ? new URL(itemHref, wwwroot).href : null,
          Asignatura: courseName,
          Modulo: inferModuleType(itemCell, itemHref),
          Tarea: title,
          Estado: estado,
          Nota: nota,
          Feedback: feedback,
          Criterios: criterios,
        });
      }

      return items;
    };

    const fetchCourseGrades = async (course) => {
      const targetUrl = `${wwwroot}/grade/report/user/index.php?id=${encodeURIComponent(course.id)}`;
      if (
        location.href.includes(`/grade/report/user/index.php`) &&
        currentCourseId === course.id
      ) {
        return extractCourseRows(document, course);
      }

      const res = await fetch(targetUrl, { credentials: "same-origin" });
      if (res.redirected && /\/login\//i.test(res.url)) return [];
      if (!res.ok) return [];
      const html = await res.text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      if (doc.body?.classList?.contains("notloggedin") || doc.querySelector("form#login")) {
        return [];
      }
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

    
    // 3. Obtener las fechas de las páginas individuales de Moodle
    const dateCache = new Map();

    const enrichActivityDates = async item => {
      const activityUrl = item._activityUrl;

      if (!activityUrl) {
        delete item._activityUrl;
        return;
      }

      try {
        let datesPromise = dateCache.get(activityUrl);

        if (!datesPromise) {
          datesPromise = (async () => {
            const url = new URL(activityUrl, wwwroot);

            if (url.origin !== location.origin) {
              return {
                FechaApertura: null,
                FechaEntrega: null
              };
            }

            const response = await fetch(url.href, {
              credentials: 'same-origin'
            });

            if (!response.ok) {
              return {
                FechaApertura: null,
                FechaEntrega: null
              };
            }

            const html = await response.text();
            const doc = new DOMParser().parseFromString(
              html,
              'text/html'
            );

            return extractMoodleActivityDates(doc);
          })();

          dateCache.set(activityUrl, datesPromise);
        }

        const dates = await datesPromise;
        item.FechaApertura = dates.FechaApertura;
        item.FechaEntrega = dates.FechaEntrega;

      } catch (error) {
        console.warn(
          'No se pudieron obtener las fechas de:',
          activityUrl,
          error
        );
      }

      delete item._activityUrl;
    };

    const DATE_CONCURRENCY = 4;

    for (let i = 0; i < allItems.length; i += DATE_CONCURRENCY) {
      const batch = allItems.slice(i, i + DATE_CONCURRENCY);

      await Promise.all(
        batch.map(enrichActivityDates)
      );
    }

    const records = allItems.sort((a, b) =>
      a.Asignatura.localeCompare(b.Asignatura) ||
      a.Tarea.localeCompare(b.Tarea)
    );


    if (!records.length) {
      return {
        ok: false,
        code: "EMPTY_RESPONSE",
        error: "Moodle no devolvió elementos calificables en tus cursos.",
      };
    }

    return { ok: true, records };
  } catch (error) {
    return {
      ok: false,
      code: "EXTRACTION_ERROR",
      error:
        error?.message ||
        "Error inesperado al extraer calificaciones de Moodle.",
    };
  }
}
