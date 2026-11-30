// One immutable, numbered revision per successful upload. A conditional insert
// prevents two devices that saw the same parent from overwriting one another.
const cloudPrefix = 'upakovka.v1.';
const accountKey = 'upakovka.cloud.account';
const enabledKey = 'upakovka.cloud.enabled';
let cloudSdk;
let cloudUser;
let syncTimer;
let syncing = false;
let pendingSync = false;

function cloudStatus(message) {
  byId('cloud-message').textContent = message;
}

function loadCloudSdk() {
  if (!cloudSdk) {
    cloudSdk = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './vendor/puter/puter-2.6.5.js';
      script.onload = () => resolve(window.puter);
      script.onerror = () => { cloudSdk = null; script.remove(); reject(new Error('SDK')); };
      document.head.append(script);
    });
  }
  return cloudSdk;
}

function scheduleCloudSync() {
  if (!cloudUser) return;
  pendingSync = true;
  byId('save').textContent = 'Ожидает синхронизации';
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncProjects, 1400);
}

async function fingerprint(json) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}

async function syncProjects() {
  if (!cloudUser || syncing) return;
  const user = cloudUser;
  syncing = true;
  pendingSync = false;
  const sdk = window.puter;
  const activeSession = () => cloudUser === user && localStorage.getItem(enabledKey) === 'yes';
  try {
    if (!sdk.auth.isSignedIn() || (await sdk.auth.getUser()).uuid !== user.uuid) throw new Error('account');
    const keys = await sdk.kv.list(cloudPrefix + '*');
    const latest = new Map();
    for (const key of keys) {
      const match = /^upakovka\.v1\.([a-f0-9-]{36})\.(\d+)$/.exec(key);
      if (match) latest.set(match[1], Math.max(latest.get(match[1]) || 0, Number(match[2])));
    }
    for (const id of new Set([...projects.keys(), ...latest.keys()])) {
      if (!activeSession()) return;
      const metaKey = 'upakovka.cloud.base.' + user.uuid + '.' + id;
      const base = JSON.parse(localStorage.getItem(metaKey) || 'null');
      const rev = latest.get(id) || 0;
      // Another tab can have recorded a newer revision since this listing.
      if (base && base.rev > rev) { pendingSync = true; continue; }
      const before = JSON.stringify(projects.get(id));
      const hash = before && await fingerprint(before);
      const key = cloudPrefix + id + '.';
      if (rev && rev !== base?.rev) {
        const incoming = validatedProject(await sdk.kv.get(key + rev));
        const json = JSON.stringify(incoming);
        const incomingHash = await fingerprint(json);
        if (!activeSession()) return;
        if (JSON.stringify(projects.get(id)) !== before || localStorage.getItem(metaKey) !== (base ? JSON.stringify(base) : null)) {
          pendingSync = true;
          continue;
        }
        if (incomingHash !== hash) {
          if (before && hash !== base?.hash) {
            const copy = JSON.parse(before);
            copy.project += ' (параллельная правка)';
            const copyId = crypto.randomUUID();
            localStorage.setItem(projectPrefix + copyId, JSON.stringify(copy));
            projects.set(copyId, copy);
            pendingSync = true;
          }
          localStorage.setItem(projectPrefix + id, json);
          projects.set(id, incoming);
          if (id === currentId) {
            state = incoming;
            renderProject();
          }
          projectOptions();
        }
        localStorage.setItem(metaKey, JSON.stringify({ rev, hash: incomingHash }));
      } else if (before && hash !== base?.hash) {
        if (!activeSession()) return;
        const inserted = await sdk.kv.set(key + (rev + 1), JSON.parse(before), { onlyIfAbsent: true });
        if (!activeSession()) return;
        if (inserted === true) localStorage.setItem(metaKey, JSON.stringify({ rev: rev + 1, hash }));
        else if (inserted === false) pendingSync = true;
        else throw new Error('upload');
        if (JSON.stringify(projects.get(id)) !== before) pendingSync = true;
      }
    }
    if (activeSession() && !pendingSync) {
      byId('save').textContent = 'Сохранено в облаке';
      cloudStatus('Проекты синхронизированы · ' + user.username);
    }
  } catch {
    if (cloudUser === user) {
      byId('save').textContent = 'Облако недоступно';
      cloudStatus('Не удалось завершить синхронизацию. Проверьте интернет и вход в Puter, затем нажмите «Обновить сейчас». Локальные проекты доступны.');
    }
  } finally {
    syncing = false;
    if (pendingSync && activeSession()) scheduleCloudSync();
  }
}

function connectionButtons(connected) {
  byId('cloud-connect').hidden = connected;
  byId('cloud-refresh').hidden = !connected;
  byId('cloud-pause').hidden = !connected;
}

async function connectCloud(interactive) {
  const button = byId('cloud-connect');
  button.disabled = true;
  try {
    const sdk = window.puter ?? await loadCloudSdk();
    if (!sdk.auth.isSignedIn()) {
      if (!interactive) throw new Error('login');
      await sdk.auth.signIn();
    }
    const user = await sdk.auth.getUser();
    if (!user?.uuid || user.is_temp) {
      sdk.auth.signOut();
      throw new Error('login');
    }
    const bound = localStorage.getItem(accountKey);
    if (bound && user.uuid !== bound) {
      sdk.auth.signOut();
      cloudStatus('Войдите в тот аккаунт Puter, с которым связаны проекты этого браузера.');
      return;
    }
    localStorage.setItem(accountKey, user.uuid);
    localStorage.setItem(enabledKey, 'yes');
    cloudUser = user;
    connectionButtons(true);
    cloudStatus('Синхронизация проектов…');
    await syncProjects();
  } catch {
    cloudStatus('Для подключения откройте сайт в обычном браузере, разрешите окно входа и войдите в постоянный аккаунт Puter.');
  } finally {
    button.disabled = false;
  }
}

function bindCloud() {
  byId('cloud-connect').onclick = () => connectCloud(true);
  byId('cloud-refresh').onclick = syncProjects;
  byId('cloud-pause').onclick = () => {
    localStorage.removeItem(enabledKey);
    cloudUser = null;
    clearTimeout(syncTimer);
    window.puter?.auth.signOut();
    connectionButtons(false);
    cloudStatus('Синхронизация на этом устройстве отключена.');
    byId('save').textContent = 'Сохранено на устройстве';
  };
  byId('cloud-panel').ontoggle = () => {
    if (byId('cloud-panel').open) loadCloudSdk().catch(() => cloudStatus('Не удалось загрузить подключение к Puter.'));
  };
  window.addEventListener('online', syncProjects);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || pendingSync) syncProjects();
  });
  setInterval(() => { if (!document.hidden && cloudUser) syncProjects(); }, 30000);
  try {
    if (localStorage.getItem(enabledKey) === 'yes') connectCloud(false);
  } catch { /* Local editing also works when browser storage is blocked. */ }
}
