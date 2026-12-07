/**
 * Procesamiento, normalización, fusión incremental y exportación de registros académicos.
 */

export function computeTerm(isoDate, cutoffs) {
  if (!isoDate) return 'Sin fecha';
  const d = new Date(isoDate);
  if (isNaN(d)) return 'Sin fecha';

  const endT1 = new Date(`${cutoffs.t1}T23:59:59`);
  const endT2 = new Date(`${cutoffs.t2}T23:59:59`);
  const endT3 = new Date(`${cutoffs.t3}T23:59:59`);

  if (d <= endT1) return '1º Trimestre';
  if (d <= endT2) return '2º Trimestre';
  if (d <= endT3) return '3º Trimestre';
  return 'Fuera de curso';
}

export function formatShortDate(isoDate) {
  if (!isoDate) return '-';
  const d = new Date(isoDate);
  if (isNaN(d)) return '-';
  return d.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

export function formatDateTime(dateValue) {
  if (!dateValue) return '-';

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return formatShortDate(dateValue);
  }

  const formattedDate = date.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });

  // Si el origen solo proporciona una fecha, no inventar una hora.
  const hasTime = /T\d{2}:\d{2}| \d{1,2}:\d{2}/.test(String(dateValue));
  if (!hasTime) return formattedDate;

  const formattedTime = date.toLocaleTimeString('es-ES', {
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

  const fechaRaw = raw.FechaEntrega || null;
  const ts = fechaRaw ? new Date(fechaRaw).getTime() : 0;

  return {
    id: raw.id ? String(raw.id) : null,
    Plataforma: raw.Plataforma || null,
    Asignatura: raw.Asignatura || 'Sin asignatura',
    Modulo: raw.Modulo || '-',
    Tarea: raw.Tarea || '-',
    Estado: raw.Estado || '-',
    NotaNum: Number.isFinite(parsedNota) ? parsedNota : null,
    FechaApertura: raw.FechaApertura || null,
    FechaEntrega: fechaRaw,
    FechaTimestamp: Number.isNaN(ts) ? 0 : ts,
    Trimestre: fechaRaw ? computeTerm(fechaRaw, cutoffs) : (raw.Trimestre || 'Sin fecha'),
    Feedback: raw.Feedback || null,
    Criterios: Array.isArray(raw.Criterios) ? raw.Criterios : []
  };
}

function getFallbackRecordKey(record) {
  return [record.Asignatura, record.Modulo, record.Tarea]
    .map(value => String(value || '').trim().toLowerCase())
    .join('|');
}

function recordsDiffer(prev, next) {
  return (
    prev.NotaNum !== next.NotaNum ||
    prev.Estado !== next.Estado ||
    prev.FechaEntrega !== next.FechaEntrega ||
    prev.Trimestre !== next.Trimestre ||
    (prev.Feedback || '') !== (next.Feedback || '') ||
    JSON.stringify(prev.Criterios || []) !== JSON.stringify(next.Criterios || [])
  );
}

export function mergeRecords(existingRecords, incomingRecords) {
  const merged = existingRecords.map(r => ({ ...r }));
  const indexById = new Map();
  const indexByFallback = new Map();

  merged.forEach((record, index) => {
    if (record.id) indexById.set(record.id, index);
    indexByFallback.set(getFallbackRecordKey(record), index);
  });

  let added = 0;
  let updated = 0;
  let unchanged = 0;

  for (const incoming of incomingRecords) {
    const fallbackKey = getFallbackRecordKey(incoming);
    let existingIndex = incoming.id && indexById.has(incoming.id)
      ? indexById.get(incoming.id)
      : undefined;

    if (existingIndex === undefined && indexByFallback.has(fallbackKey)) {
      existingIndex = indexByFallback.get(fallbackKey);
    }

    if (existingIndex !== undefined) {
      const prev = merged[existingIndex];
      const next = {
        ...incoming,
        id: incoming.id || prev.id || null
      };
      if (recordsDiffer(prev, next)) {
        updated++;
      } else {
        unchanged++;
      }
      merged[existingIndex] = next;
      if (next.id) indexById.set(next.id, existingIndex);
      indexByFallback.set(getFallbackRecordKey(next), existingIndex);
    } else {
      const newIndex = merged.length;
      merged.push({ ...incoming });
      if (incoming.id) indexById.set(incoming.id, newIndex);
      indexByFallback.set(fallbackKey, newIndex);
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
  const lines = clean.split(/\r?\n/);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes(';') ? ';' : ',';

  const parseLine = (line) => {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = parseLine(lines[0]);
  return lines.slice(1).filter(Boolean).map(line => {
    const values = parseLine(line);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = values[idx] ?? '';
    });
    return normalizeRecord(obj, cutoffs);
  });
}

export function exportToCSV(records, filename) {
  const header = 'Trimestre;Fecha;Asignatura;Modulo;Tarea;Estado;Nota;Criterios';
  const rows = records.map(r => {
    const nota = r.NotaNum !== null ? r.NotaNum.toString().replace('.', ',') : 'Sin calificar';
    const critSummary = r.Criterios
      .map(c => `${c.criterio}: ${c.obtenido ?? '-'}/${c.maximo}`)
      .join(' | ');

    return [
      r.Trimestre,
      formatShortDate(r.FechaEntrega),
      r.Asignatura,
      r.Modulo,
      r.Tarea,
      r.Estado,
      nota,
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
