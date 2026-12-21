(function () {
  const nativeGetItem = Storage.prototype.getItem;
  const nativeSetItem = Storage.prototype.setItem;
  let writeQueue = Promise.resolve();
  let remotePersistenceAvailable = false;

  function showPersistenceError(error) {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', () => showPersistenceError(error), { once: true });
      return;
    }
    let notice = document.getElementById('persistence-error');
    if (!notice) {
      notice = document.createElement('div');
      notice.id = 'persistence-error';
      notice.setAttribute('role', 'alert');
      notice.style.cssText = 'position:fixed;z-index:9999;inset:auto 12px 12px 12px;padding:12px 16px;background:#7f1d1d;color:#fff;border-radius:8px;font:14px system-ui,sans-serif;box-shadow:0 2px 12px #0004';
      document.body.appendChild(notice);
    }
    notice.textContent = `Data persistence error: ${error.message}. Make sure the app is running with npm start.`;
  }

  async function initialize() {
    try {
      const response = await fetch('/api/state');
      if (response.status === 404) return;
      if (!response.ok) throw new Error(`Could not load saved data (HTTP ${response.status})`);
      remotePersistenceAvailable = true;
      let state = await response.json();

      if (Object.keys(state).length === 0) {
        const legacyState = {};
        for (let index = 0; index < localStorage.length; index += 1) {
          const key = localStorage.key(index);
          if (key && /^fm_[a-z_]+$/.test(key)) {
            const value = nativeGetItem.call(localStorage, key);
            if (value !== null) legacyState[key] = value;
          }
        }
        if (Object.keys(legacyState).length > 0) {
          const migration = await fetch('/api/state', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(legacyState)
          });
          if (!migration.ok) throw new Error(`Could not migrate browser data (HTTP ${migration.status})`);
          state = await migration.json();
        }
      }

      for (const [key, value] of Object.entries(state)) {
        nativeSetItem.call(localStorage, key, value);
      }
    } catch (error) {
      showPersistenceError(error);
    }
  }

  Storage.prototype.setItem = function (key, value) {
    nativeSetItem.call(this, key, value);
    if (!remotePersistenceAvailable || this !== localStorage || !/^fm_[a-z_]+$/.test(String(key))) return;
    const serializedValue = String(value);
    writeQueue = writeQueue.then(async () => {
      const response = await fetch(`/api/state/${encodeURIComponent(key)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: serializedValue }),
        keepalive: true
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || `Could not save data (HTTP ${response.status})`);
      }
    }).catch(showPersistenceError);
  };

  window.fmStorageReady = initialize();
})();
