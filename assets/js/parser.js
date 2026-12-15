/**
 * Procesamiento, normalización, fusión incremental y exportación de registros académicos.
 */

const MONTH_MAP = {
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

function isValidCalendarDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) return false;
  const maxDay = new Date(year, month, 0).getDate();
  return day <= maxDay;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Parsea fechas ISO, textuales de Moodle (español/inglés) o DD/MM/YYYY
 * y devuelve un string ISO coherente sin desplazamientos de zona horaria.
 */
export function parseAcademicDate(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text || text === '-' || text === '–') return null;

  // 1. Formato ISO con fecha (YYYY-MM-DD o YYYY-MM-DDTHH:mm...)
  const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/i);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return null;

    if (isoMatch[4] === undefined) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    const hour = Number(isoMatch[4]);
    const minute = Number(isoMatch[5]);
    const second = isoMatch[6] !== undefined ? Number(isoMatch[6]) : 0;
    if (hour > 23 || minute > 59 || second > 59) return null;

    // Preservar offset explícito (Z o ±HH:MM) para fechas UTC de ThePower
    if (isoMatch[7]) {
      const parsed = new Date(text);
      return Number.isNaN(parsed.getTime()) ? null : text;
    }
    return `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
  }

  // 2. Formato textual español o inglés de Moodle:
  // Ej: "jueves, 29 de octubre de 2026, 13:15" o "29 October 2026, 1:15 PM"
  const normalizedText = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s*,?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const textualMatch = normalizedText.match(
    /^(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:de\s+|del\s+)?(\d{4})(?:[\s,]+(?:a\s+las\s+)?(\d{1,2}):(\d{2})(?:\s*(am|pm))?)?$/i
  );
  if (textualMatch) {
    const day = Number(textualMatch[1]);
    const month = MONTH_MAP[textualMatch[2].toLowerCase()];
    const year = Number(textualMatch[3]);
    if (!month || !isValidCalendarDate(year, month, day)) return null;

    if (textualMatch[4] === undefined) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }

    let hour = Number(textualMatch[4]);
    const minute = Number(textualMatch[5]);
    const ampm = textualMatch[6]?.toLowerCase();
    if (minute > 59) return null;
    if (ampm) {
      if (hour < 1 || hour > 12) return null;
      if (ampm === 'pm' && hour < 12) hour += 12;
      if (ampm === 'am' && hour === 12) hour = 0;
    } else if (hour > 23) {
      return null;
    }

    return `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:00`;
  }

  // 3. Formato DD/MM/YYYY [HH:mm]
  const slashMatch = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\s,·]+(\d{1,2}):(\d{2}))?(?:\s*h)?$/i);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return null;

    if (slashMatch[4] === undefined) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    const hour = Number(slashMatch[4]);
    const minute = Number(slashMatch[5]);
    if (hour > 23 || minute > 59) return null;
    return `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:00`;
  }

  // 4. Respaldo nativo para otros formatos estándar
  const fallback = new Date(text);
  if (Number.isNaN(fallback.getTime())) return null;
  return fallback.toISOString();
}

/**
 * Convierte una fecha normalizada a objeto Date local evitando desfases de día en YYYY-MM-DD.
 */
export function toSafeDate(dateValue) {
  if (!dateValue) return null;
  const normalized = parseAcademicDate(dateValue);
  if (!normalized) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    const [y, m, d] = normalized.split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0);
  }
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function computeTerm(isoDate, cutoffs) {
  if (!isoDate) return 'Sin fecha';
  const d = toSafeDate(isoDate);
  if (!d || isNaN(d)) return 'Sin fecha';

  const endT1 = new Date(`${cutoffs.t1}T23:59:59`);
  const endT2 = new Date(`${cutoffs.t2}T23:59:59`);
  const endT3 = new Date(`${cutoffs.t3}T23:59:59`);

  if (d <= endT1) return '1º Trimestre';
  if (d <= endT2) return '2º Trimestre';
  if (d <= endT3) return '3º Trimestre';
  return 'Fuera de curso';
}

export function formatShortDate(isoDate, locale = 'es-ES') {
  if (!isoDate) return '-';
  const d = toSafeDate(isoDate);
  if (!d || isNaN(d)) return '-';
  return d.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

export function formatDateTime(dateValue, locale = 'es-ES') {
  if (!dateValue) return '-';

  const normalized = parseAcademicDate(dateValue) || dateValue;
  const date = toSafeDate(normalized);
  if (!date || Number.isNaN(date.getTime())) {
    return formatShortDate(dateValue, locale);
  }

  const formattedDate = date.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });

  // Si el origen solo proporciona una fecha, no inventar una hora.
  const hasTime = /T\d{2}:\d{2}| \d{1,2}:\d{2}/.test(String(normalized));
  if (!hasTime) return formattedDate;

  const formattedTime = date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });

  return `${formattedDate} · ${formattedTime} h`;
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function normalizeRecord(raw, cutoffs) {
  const rawNota = raw.Nota !== undefined ? raw.Nota : raw.NotaNum;
  const parsedNota = typeof rawNota === 'number'
    ? rawNota
    : parseFloat(String(rawNota ?? '').replace(',', '.'));

  const fechaApertura = parseAcademicDate(raw.FechaApertura);
  const fechaRaw = parseAcademicDate(raw.FechaEntrega || raw.Fecha);
  const safeDate = fechaRaw ? toSafeDate(fechaRaw) : null;
  const ts = safeDate ? safeDate.getTime() : 0;

  let criterios = [];
  if (Array.isArray(raw.Criterios)) {
    criterios = raw.Criterios;
  } else if (typeof raw.Criterios === 'string' && raw.Criterios.trim()) {
    try {
      const parsedCrit = JSON.parse(raw.Criterios);
      if (Array.isArray(parsedCrit)) criterios = parsedCrit;
    } catch {
      criterios = raw.Criterios.split('|').map(part => {
        const match = part.trim().match(/^(.+?):\s*([^/]+)\/(.+)$/);
        if (!match) return null;
        const obt = Number.parseFloat(match[2].replace(',', '.'));
        const max = Number.parseFloat(match[3].replace(',', '.'));
        return {
          criterio: match[1].trim(),
          maximo: Number.isFinite(max) ? max : 0,
          obtenido: Number.isFinite(obt) ? obt : null
        };
      }).filter(Boolean);
    }
  }

  return {
    id: raw.id ? String(raw.id) : null,
    Plataforma: raw.Plataforma ? String(raw.Plataforma).trim() : null,
    Asignatura: raw.Asignatura || 'Sin asignatura',
    Modulo: raw.Modulo || '-',
    Tarea: raw.Tarea || '-',
    Estado: raw.Estado || '-',
    NotaNum: Number.isFinite(parsedNota) ? parsedNota : null,
    FechaApertura: fechaApertura,
    FechaEntrega: fechaRaw,
    FechaTimestamp: Number.isNaN(ts) ? 0 : ts,
    Trimestre: fechaRaw ? computeTerm(fechaRaw, cutoffs) : (raw.Trimestre || 'Sin fecha'),
    Feedback: raw.Feedback || null,
    Criterios: criterios
  };
}

function inferPlatformContext(record) {
  const platform = String(record.Plataforma || '').trim().toLowerCase();
  const idStr = String(record.id || '').trim();

  let inferredPlatform = platform;
  let instanceContext = '';

  if (idStr.startsWith('moodle:')) {
    const parts = idStr.split(':');
    inferredPlatform = inferredPlatform || 'moodle';
    // moodle:<host>:<courseId>:<itemKey>
    if (parts.length >= 3) {
      instanceContext = `${parts[1].toLowerCase()}:${parts[2].toLowerCase()}`;
    }
  } else if (idStr.startsWith('thepower:')) {
    inferredPlatform = inferredPlatform || 'thepower';
  }

  if (!instanceContext && (record.Instancia || record.CursoId)) {
    instanceContext = `${record.Instancia || ''}:${record.CursoId || ''}`.toLowerCase();
  }

  return { platform: inferredPlatform, context: instanceContext };
}

function getLegacyRecordKey(record) {
  return [record.Asignatura, record.Modulo, record.Tarea]
    .map(value => String(value || '').trim().toLowerCase())
    .join('|');
}

export function getFallbackRecordKey(record) {
  const { platform, context } = inferPlatformContext(record);
  const baseKey = getLegacyRecordKey(record);
  return `${platform}|${context}|${baseKey}`;
}

export function recordsDiffer(prev, next) {
  return (
    (prev.Plataforma || null) !== (next.Plataforma || null) ||
    (prev.Asignatura || '') !== (next.Asignatura || '') ||
    (prev.Modulo || '') !== (next.Modulo || '') ||
    (prev.Tarea || '') !== (next.Tarea || '') ||
    (prev.Estado || '') !== (next.Estado || '') ||
    (prev.NotaNum ?? null) !== (next.NotaNum ?? null) ||
    (prev.FechaApertura || null) !== (next.FechaApertura || null) ||
    (prev.FechaEntrega || null) !== (next.FechaEntrega || null) ||
    (prev.Trimestre || '') !== (next.Trimestre || '') ||
    (prev.Feedback || '') !== (next.Feedback || '') ||
    JSON.stringify(prev.Criterios || []) !== JSON.stringify(next.Criterios || [])
  );
}

export function mergeRecords(existingRecords, incomingRecords) {
  const merged = existingRecords.map(r => ({ ...r }));
  const indexById = new Map();
  const indexByFallback = new Map();
  const indexByLegacy = new Map();

  merged.forEach((record, index) => {
    if (record.id) indexById.set(record.id, index);
    indexByFallback.set(getFallbackRecordKey(record), index);
    const { platform } = inferPlatformContext(record);
    if (!platform) {
      indexByLegacy.set(getLegacyRecordKey(record), index);
    }
  });

  let added = 0;
  let updated = 0;
  let unchanged = 0;

  for (const incoming of incomingRecords) {
    const fallbackKey = getFallbackRecordKey(incoming);
    const legacyKey = getLegacyRecordKey(incoming);
    const incomingCtx = inferPlatformContext(incoming);

    let existingIndex = incoming.id && indexById.has(incoming.id)
      ? indexById.get(incoming.id)
      : undefined;

    if (existingIndex === undefined && indexByFallback.has(fallbackKey)) {
      existingIndex = indexByFallback.get(fallbackKey);
    }

    // Compatibilidad con registros antiguos sin plataforma ni contexto
    if (existingIndex === undefined && indexByLegacy.has(legacyKey)) {
      existingIndex = indexByLegacy.get(legacyKey);
    } else if (existingIndex === undefined && !incomingCtx.platform) {
      // Si el registro entrante tampoco tiene plataforma (p. ej. CSV antiguo), no cruzar plataformas distintas
      const match = merged.findIndex(r => getLegacyRecordKey(r) === legacyKey && !inferPlatformContext(r).platform);
      if (match !== -1) existingIndex = match;
    }

    if (existingIndex !== undefined) {
      const prev = merged[existingIndex];
      const next = {
        ...incoming,
        id: incoming.id || prev.id || null,
        Plataforma: incoming.Plataforma || prev.Plataforma || null
      };
      if (recordsDiffer(prev, next)) {
        updated++;
      } else {
        unchanged++;
      }
      merged[existingIndex] = next;
      if (next.id) indexById.set(next.id, existingIndex);
      indexByFallback.set(getFallbackRecordKey(next), existingIndex);
      indexByLegacy.delete(legacyKey);
    } else {
      const newIndex = merged.length;
      merged.push({ ...incoming });
      if (incoming.id) indexById.set(incoming.id, newIndex);
      indexByFallback.set(fallbackKey, newIndex);
      if (!incomingCtx.platform) indexByLegacy.set(legacyKey, newIndex);
      added++;
    }
  }

  return {
    records: merged,
    stats: {
      total: merged.length,
      incoming: incomingRecords.length,
      added,
      updated,
      unchanged
    }
  };
}

export function parseCSV(text, cutoffs) {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  const firstNewline = clean.search(/\r?\n/);
  const headerLine = firstNewline === -1 ? clean : clean.slice(0, firstNewline);
  const delimiter = headerLine.includes(';') ? ';' : ',';

  const rows = [];
  let currentRow = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (inQuotes && clean[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      currentRow.push(current.trim());
      current = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      currentRow.push(current.trim());
      if (currentRow.some(cell => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      current = '';
    } else {
      current += ch;
    }
  }
  currentRow.push(current.trim());
  if (currentRow.some(cell => cell !== '')) {
    rows.push(currentRow);
  }

  if (rows.length < 2) return [];

  const headers = rows[0];
  return rows.slice(1).map(values => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = values[idx] ?? '';
    });
    return normalizeRecord(obj, cutoffs);
  });
}

export function exportToCSV(records, filename) {
  const header = 'id;Plataforma;Trimestre;FechaApertura;FechaEntrega;Asignatura;Modulo;Tarea;Estado;Nota;Feedback;Criterios';
  const rows = records.map(r => {
    const nota = r.NotaNum !== null ? r.NotaNum.toString().replace('.', ',') : 'Sin calificar';
    const critSummary = (r.Criterios || [])
      .map(c => `${c.criterio}: ${c.obtenido ?? '-'}/${c.maximo}`)
      .join(' | ');

    return [
      r.id || '',
      r.Plataforma || '',
      r.Trimestre || '',
      r.FechaApertura || '',
      r.FechaEntrega || '',
      r.Asignatura || '',
      r.Modulo || '',
      r.Tarea || '',
      r.Estado || '',
      nota,
      r.Feedback || '',
      critSummary
    ]
      .map(v => `"${String(v).replace(/"/g, '""')}"`)
      .join(';');
  });

  const blob = new Blob(['\uFEFF' + [header, ...rows].join('\r\n')], {
    type: 'text/csv;charset=utf-8;'
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}
