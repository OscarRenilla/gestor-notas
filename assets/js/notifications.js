import { loadNotifications, saveNotifications } from './storage.js';
import { t, getLanguage } from './i18n.js';

const MAX_NOTIFICATIONS = 100;

export function addNotification(title, message, type = 'info', translationParams = null) {
  const notifications = loadNotifications();

  // Evitar duplicados consecutivos recientes (dentro de 5 segundos con mismo título y mensaje)
  const latest = notifications[0];
  if (
    latest &&
    latest.title === title &&
    latest.message === message &&
    latest.type === type &&
    Date.now() - new Date(latest.date).getTime() < 5000
  ) {
    return latest;
  }

  const notification = {
    id: typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `notification_${Date.now()}`,
    title,
    message,
    type,
    translationParams,
    date: new Date().toISOString(),
    read: false
  };

  notifications.unshift(notification);

  saveNotifications(notifications.slice(0, MAX_NOTIFICATIONS));

  window.dispatchEvent(
    new CustomEvent('aulink:notifications-updated')
  );

  return notification;
}

export function deleteNotification(id) {
  const notifications = loadNotifications().filter(n => n.id !== id);
  saveNotifications(notifications);
  window.dispatchEvent(new CustomEvent('aulink:notifications-updated'));
}

export function markNotificationAsRead(id) {
  const notifications = loadNotifications();
  const target = notifications.find(n => n.id === id);
  if (!target || target.read) return;
  target.read = true;
  saveNotifications(notifications);
  window.dispatchEvent(new CustomEvent('aulink:notifications-updated'));
}

function getNotificationIcon(type) {
  const icons = {
    success: '✔️',
    info: 'ℹ️',
    warning: '⚠️',
    error: '❌'
  };

  return icons[type] || icons.info;
}

function formatNotificationDate(date) {
  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return '';
  }

  const locale = getLanguage() === 'en' ? 'en-GB' : 'es-ES';

  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'short',
    timeStyle: 'short'
  }).format(parsedDate);
}

function renderNotifications() {
  const list = document.getElementById('notificationsList');
  const badge = document.getElementById('notificationBadge');
  const summary = document.getElementById('notificationsSummary');
  const markAllButton = document.getElementById('btnMarkAllRead');

  if (!list || !badge || !summary) return;

  const notifications = loadNotifications();
  const unreadCount = notifications.filter(n => !n.read).length;

  // Actualizar contador
  badge.textContent = unreadCount > 99 ? '99+' : unreadCount;
  badge.classList.toggle('hidden', unreadCount === 0);

  // Actualizar resumen
  summary.textContent =
    `${unreadCount} ${t('unread')} · ${notifications.length} ${t('total')}`;

  if (markAllButton) {
    markAllButton.disabled = unreadCount === 0;
  }

  // Limpiar lista
  list.replaceChildren();

  // Estado vacío
  if (notifications.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'notifications-empty';

    const icon = document.createElement('span');
    icon.textContent = '🔔';

    const message = document.createElement('p');
    message.textContent = t('noNotifications');

    empty.append(icon, message);
    list.appendChild(empty);
    return;
  }

  // Crear cada notificación
  notifications.forEach(notification => {
    const item = document.createElement('article');
    item.className = 'notification-item';

    if (!notification.read) {
      item.classList.add('unread');
    }

    const icon = document.createElement('div');
    icon.className = 'notification-icon';
    icon.textContent = getNotificationIcon(notification.type);

    const content = document.createElement('div');
    content.className = 'notification-content';

    const title = document.createElement('h4');
    const message = document.createElement('p');

    if (notification.translationParams) {
      const params = notification.translationParams;

      title.textContent = params.titleKey
        ? t(params.titleKey)
        : notification.title || t('notification');

      let translatedMessage = t(params.key);

      Object.entries(params.values || {}).forEach(([key, value]) => {
        translatedMessage = translatedMessage.replaceAll(
          `{${key}}`,
          String(value)
        );
      });

      message.textContent = translatedMessage;

    } else {
      title.textContent = notification.title || t('notification');
      message.textContent = notification.message || '';
    }

    const date = document.createElement('span');
    date.className = 'notification-date';
    date.textContent = formatNotificationDate(notification.date);

    content.append(title, message, date);

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'notification-delete-btn';
    deleteBtn.textContent = '✕';
    deleteBtn.setAttribute('aria-label', t('deleteNotification'));
    deleteBtn.title = t('deleteNotification');
    deleteBtn.addEventListener('click', ev => {
      ev.stopPropagation();
      deleteNotification(notification.id);
    });

    item.addEventListener('click', () => {
      markNotificationAsRead(notification.id);
    });

    item.append(icon, content, deleteBtn);
    list.appendChild(item);
  });
}

export function initNotifications() {
  const button = document.getElementById('btnNotifications');
  const panel = document.getElementById('notificationsPanel');
  const closeButton = document.getElementById('btnCloseNotifications');
  const markAllButton = document.getElementById('btnMarkAllRead');

  if (!button || !panel) {
    console.warn('No se han encontrado los elementos de notificaciones.');
    return;
  }

  function openPanel() {
    panel.classList.remove('hidden');
    button.setAttribute('aria-expanded', 'true');
    renderNotifications();
  }

  function closePanel() {
    panel.classList.add('hidden');
    button.setAttribute('aria-expanded', 'false');
  }

  button.addEventListener('click', () => {
    const isOpen = !panel.classList.contains('hidden');

    if (isOpen) {
      closePanel();
    } else {
      openPanel();
    }
  });

  closeButton?.addEventListener('click', closePanel);

  markAllButton?.addEventListener('click', () => {
    const notifications = loadNotifications().map(notification => ({
      ...notification,
      read: true
    }));

    saveNotifications(notifications);
    renderNotifications();

    window.dispatchEvent(
      new CustomEvent('aulink:notifications-updated')
    );
  });

  // Cerrar al pulsar fuera del panel
  document.addEventListener('click', event => {
    if (
      !panel.classList.contains('hidden') &&
      !event.target.closest('.notifications-wrapper')
    ) {
      closePanel();
    }
  });

  // Actualizar cuando se genere una notificación
  window.addEventListener('aulink:notifications-updated', renderNotifications);
  window.addEventListener('aulink:language-changed', renderNotifications);

  // Mostrar el contador al iniciar
  renderNotifications();
}
