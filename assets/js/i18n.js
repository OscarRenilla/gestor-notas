
const LANGUAGE_STORAGE_KEY = 'aulink_language';

const translations = {
  es: {
    language: 'Idioma de la página',
    spanish: 'Español',
    english: 'English',
    calendar: 'Calendario',
    backToNotes: 'Volver a notas',
    sync: 'Sincronizar notas',
    syncing: 'Sincronizando…',
    notifications: 'Notificaciones',
    recentActivity: 'Tu actividad reciente',
    markAllRead: 'Marcar todas como leídas',
    noNotifications: 'No tienes notificaciones.',
    close: 'Cerrar',
    settings: 'Datos y opciones',
    loadFile: 'Cargar JSON / CSV',
    termDates: 'Fechas trimestres',
    exportCSV: 'Exportar CSV',
    clear: 'Limpiar',
    help: 'Ayuda',
    extensionMissing: 'Extensión no detectada',
    extensionReady: 'Extensión lista · Abre ThePower',
    openCalendar: 'Abrir calendario',
    unread: 'sin leer',
    total: 'en total',
    notification: 'Notificación',
    extensionNotDetected: 'Extensión no detectada',
    extensionDetected: 'Extensión detectada',
    openThePower: 'Abre ThePower para sincronizar',
    syncSuccess: 'Sincronización completada correctamente',
    syncError: 'Error al sincronizar las notas',
    syncInProgress: 'Sincronizando notas…',
    detected: 'detectado',
    installExtensionHint: 'Instala la extensión de Chrome descargando el archivo Aulink-Extension.zip para sincronizar tus notas en un clic.',
    checkExtension: 'Comprobar extensión',
    platformDetectedHint: 'Plataforma detectada ({platform}). Pulsa el botón para importar y actualizar tus notas automáticamente. Asegúrate de tener {platform} abierto en la pantalla de tus TAREAS/ENTREGAS.',
    syncNow: 'Sincronizar notas ahora',
    extensionReadyHint: 'Extensión conectada. Abre app.thepowermba.com en otra pestaña y entra en tus entregas para sincronizar en un clic.',
    syncExtensionMissing: 'No se detecta la extensión de Chrome en esta pestaña. Descarga y descomprime Aulink-Extension.zip, carga la carpeta que contiene manifest.json en chrome://extensions (Modo desarrollador) y recarga esta página.',
    syncConnecting: 'Conectando con la plataforma compatible y obteniendo entregas…',
    syncTimeout: 'La extensión tardó demasiado en responder. Asegúrate de tener ThePower abierto e intenta de nuevo.',
    newRecords: '{count} nuevas',
    updatedRecords: '{count} actualizadas',
    firstImport: 'Primera importación: {count} entregas cargadas desde {platform}.',
    changesDetected: 'Cambios detectados: {changes}.',
    noChanges: 'No se han detectado cambios en las {count} entregas revisadas.',
    syncCompleted: 'Sincronización completada: {count} entregas revisadas. {message}',
    syncError: 'No se pudo completar la sincronización.',
    syncErrorTitle: 'Error de sincronización',
    syncNotificationTitle: 'Sincronización completada',
    eventDeletedTitle: 'Evento eliminado',
    eventDeletedMessage: 'Se ha eliminado "{title}".',
    eventUpdatedTitle: 'Evento actualizado',
    eventUpdatedMessage: 'Se ha actualizado "{title}".',
    eventCreatedTitle: 'Nuevo evento',
    eventCreatedMessage: 'Se ha creado "{title}" para el {date}{time}.',
    eventTitleDateRequired: 'Debes introducir un título y una fecha de inicio.',
    eventStartTimeRequired: 'Debes indicar una hora de inicio o marcar "Todo el día".',
    eventEndDateInvalid: 'La fecha de finalización no puede ser anterior a la de inicio.',
    eventEndTimeInvalid: 'La hora de finalización debe ser posterior a la de inicio.',
    eventUpdatedSuccess: 'Evento actualizado correctamente.',
    eventSavedSuccess: 'Evento guardado correctamente.',
    allSubjects: 'Todas las asignaturas',
    academicAssignment: 'Entrega académica',
    noSubject: 'Sin asignatura',
    noSearchResults: 'No se encontraron resultados.',
    delivery: 'Entrega',
    exam: 'Examen',
    study: 'Estudio',
    personal: 'Personal',
    reminder: 'Recordatorio',
  },

  en: {
    language: 'Page language',
    spanish: 'Spanish',
    english: 'English',
    calendar: 'Calendar',
    backToNotes: 'Back to grades',
    sync: 'Sync grades',
    syncing: 'Syncing…',
    notifications: 'Notifications',
    recentActivity: 'Your recent activity',
    markAllRead: 'Mark all as read',
    noNotifications: 'You have no notifications.',
    close: 'Close',
    settings: 'Data and settings',
    loadFile: 'Load JSON / CSV',
    termDates: 'Term dates',
    exportCSV: 'Export CSV',
    clear: 'Clear',
    help: 'Help',
    extensionMissing: 'Extension not detected',
    extensionReady: 'Extension ready · Open ThePower',
    openCalendar: 'Open calendar',
    unread: 'unread',
    total: 'in total',
    notification: 'Notification',
    extensionNotDetected: 'Extension not detected',
    extensionDetected: 'Extension detected',
    openThePower: 'Open ThePower to sync',
    syncSuccess: 'Sync completed successfully',
    syncError: 'Error synchronizing grades',
    syncInProgress: 'Syncing grades…',
    detected: 'detected',
    installExtensionHint: 'Install the Chrome extension by downloading Aulink-Extension.zip to sync your grades with one click.',
    checkExtension: 'Check extension',
    platformDetectedHint: 'Platform detected ({platform}). Click the button to import and update your grades automatically. Make sure {platform} is open on your ASSIGNMENTS page.',
    syncNow: 'Sync grades now',
    extensionReadyHint: 'Extension connected. Open app.thepowermba.com in another tab and go to your assignments to sync with one click.',
    syncExtensionMissing: 'The Chrome extension was not detected in this tab. Download and extract Aulink-Extension.zip, load the folder containing manifest.json in chrome://extensions (Developer mode), and reload this page.',
    syncConnecting: 'Connecting to the compatible platform and retrieving assignments…',
    syncTimeout: 'The extension took too long to respond. Make sure ThePower is open and try again.',
    newRecords: '{count} new',
    updatedRecords: '{count} updated',
    firstImport: 'First import: {count} assignments loaded from {platform}.',
    changesDetected: 'Changes detected: {changes}.',
    noChanges: 'No changes detected in the {count} assignments reviewed.',
    syncCompleted: 'Sync completed: {count} assignments reviewed. {message}',
    syncError: 'The synchronization could not be completed.',
    syncErrorTitle: 'Synchronization error',
    syncNotificationTitle: 'Synchronization completed',
    eventDeletedTitle: 'Event deleted',
    eventDeletedMessage: '"{title}" has been deleted.',
    eventUpdatedTitle: 'Event updated',
    eventUpdatedMessage: '"{title}" has been updated.',
    eventCreatedTitle: 'New event',
    eventCreatedMessage: '"{title}" has been created for {date}{time}.',
    eventTitleDateRequired: 'You must enter a title and a start date.',
    eventStartTimeRequired: 'You must specify a start time or select "All day".',
    eventEndDateInvalid: 'The end date cannot be earlier than the start date.',
    eventEndTimeInvalid: 'The end time must be later than the start time.',
    eventUpdatedSuccess: 'Event updated successfully.',
    eventSavedSuccess: 'Event saved successfully.',
    allSubjects: 'All subjects',
    academicAssignment: 'Academic assignment',
    noSubject: 'No subject',
    noSearchResults: 'No results found.',
    delivery: 'Assignment',
    exam: 'Exam',
    study: 'Study',
    personal: 'Personal',
    reminder: 'Reminder',
  }
};

let currentLanguage = 'es';

export function getLanguage() {
  return currentLanguage;
}

export function t(key) {
  return translations[currentLanguage]?.[key]
    ?? translations.es[key]
    ?? key;
}

export function setLanguage(language) {
  if (!translations[language]) return;

  currentLanguage = language;
  localStorage.setItem(LANGUAGE_STORAGE_KEY, language);

  document.documentElement.lang = language;
  translatePage();

  window.dispatchEvent(
    new CustomEvent('aulink:language-changed', {
      detail: { language }
    })
  );
}

export function translatePage() {
  document.querySelectorAll('[data-i18n]').forEach(element => {
    const key = element.dataset.i18n;
    element.textContent = t(key);
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
    element.placeholder = t(element.dataset.i18nPlaceholder);
  });

  document.querySelectorAll('[data-i18n-title]').forEach(element => {
    element.title = t(element.dataset.i18nTitle);
  });

  document.querySelectorAll('[data-i18n-aria-label]').forEach(element => {
    element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel));
  });
}

export function initLanguage() {
  const savedLanguage = localStorage.getItem(LANGUAGE_STORAGE_KEY);
  currentLanguage = translations[savedLanguage] ? savedLanguage : 'es';

  const selector = document.getElementById('languageSelect');

  if (selector) {
    selector.value = currentLanguage;

    selector.addEventListener('change', () => {
      setLanguage(selector.value);
    });
  }

  document.documentElement.lang = currentLanguage;
  translatePage();
}
