// Puente entre la extensión y la aplicación web. No recibe ni transmite tokens.
chrome.runtime.onMessage.addListener(message => {
  if (message?.type !== 'GESTOR_NOTAS_IMPORT_RECORDS' || !Array.isArray(message.records)) return;

  window.dispatchEvent(new CustomEvent('gestor-notas:import', {
    detail: {
      records: message.records,
      sourceName: typeof message.sourceName === 'string' ? message.sourceName : 'ThePower'
    }
  }));
});
