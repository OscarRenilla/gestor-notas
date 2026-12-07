
import { extractThePowerRecords } from './thepower.js';
import { extractMoodleRecords } from './moodle.js';

export { extractThePowerRecords, extractMoodleRecords };

/**
 * Registro de plataformas educativas compatibles.
 * Cada extractor debe ser autocontenido porque se ejecuta
 * en el contexto MAIN de la pestaña del usuario.
 */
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

/**
 * Detector ligero en página para confirmar si una pestaña es Moodle.
 * Esta función se ejecuta directamente dentro de la página.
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
 * Comprueba si una URL podría pertenecer a Moodle.
 */
export function isLikelyMoodleUrl(url) {
  if (!url) return false;

  try {
    const parsed = new URL(url);

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }

    if (/(^|\.)thepowermba\.com$/i.test(parsed.hostname)) {
      return false;
    }

    if (
      parsed.hostname === 'gestor-notas-teal.vercel.app' ||
      parsed.hostname === 'oscarrenilla.github.io'
    ) {
      return false;
    }

    return (
      /(moodle|aulavirtual|aula-virtual|campus)/i.test(parsed.hostname) ||
      /(\/grade\/report\/|\/course\/view\.php|\/mod\/(assign|quiz|forum|workshop)\/|\/my\/?$)/i.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

/**
 * Busca una plataforma conocida a partir de su URL.
 * Moodle requiere que su origen haya sido autorizado previamente.
 */
export function matchPlatformByUrl(url, authorizedMoodleOrigins = []) {
  if (!url) return null;

  try {
    const parsed = new URL(url);

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }

    const staticMatch = PLATFORMS.find(
      platform => platform.hostPattern && platform.hostPattern.test(parsed.hostname)
    );

    if (staticMatch) return staticMatch;

    if (authorizedMoodleOrigins.includes(parsed.origin)) {
      return PLATFORMS.find(platform => platform.id === 'moodle') || null;
    }

    return null;
  } catch {
    return null;
  }
}
