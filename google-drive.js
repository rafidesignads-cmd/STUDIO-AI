import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
];

const FOLDER_MIME = 'application/vnd.google-apps.folder';

let auth = null;
let provider = null;
let isSigningIn = false;
// Keep OAuth access token strictly in memory (never in localStorage/sessionStorage).
let cachedAccessToken = null;
let currentUser = null;
let isCheckingAuth = true;
let needsAuth = true;
let hasLoadedOnce = false;
let folderStack = [{ id: 'root', name: 'My Drive' }];
let currentSearch = '';
let currentFiles = [];
let pendingConfirmAction = null;
let pendingRenameFile = null;

function $(id) {
  return document.getElementById(id);
}

function showNotice(msg, isError = false) {
  const el = $('drive-auth-notice');
  if (!el) return;
  if (!msg) {
    el.classList.add('hidden');
    el.textContent = '';
    return;
  }
  el.textContent = msg;
  el.className = isError
    ? 'text-xs rounded-xl px-3.5 py-2.5 bg-red-950/60 border border-red-500/40 text-red-200 max-w-md mx-auto'
    : 'text-xs rounded-xl px-3.5 py-2.5 bg-cyan-950/60 border border-cyan-500/40 text-cyan-200 max-w-md mx-auto';
  el.classList.remove('hidden');
}

function showBanner(msg, type = 'error', showReauth = false) {
  const bar = $('drive-status-banner');
  const txt = $('drive-status-banner-text');
  const reauth = $('btn-drive-reauth');
  if (!bar || !txt) return;
  if (!msg) {
    bar.classList.add('hidden');
    return;
  }
  txt.textContent = msg;
  bar.className =
    type === 'ok'
      ? 'flex items-center justify-between gap-2 flex-wrap rounded-xl px-3.5 py-2.5 text-xs bg-emerald-950/60 border border-emerald-500/40 text-emerald-200'
      : 'flex items-center justify-between gap-2 flex-wrap rounded-xl px-3.5 py-2.5 text-xs bg-red-950/60 border border-red-500/40 text-red-200';
  if (reauth) reauth.classList.toggle('hidden', !showReauth);
  bar.classList.remove('hidden');
}

function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (!Number.isFinite(num) || num <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = num;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

function getFileIconInfo(mimeType) {
  const m = String(mimeType || '');
  if (m === FOLDER_MIME) return { emoji: '📁', label: 'Folder' };
  if (m.includes('document')) return { emoji: '📄', label: 'Google Doc' };
  if (m.includes('spreadsheet')) return { emoji: '📊', label: 'Google Sheet' };
  if (m.includes('presentation')) return { emoji: '📽️', label: 'Google Slides' };
  if (m.includes('pdf')) return { emoji: '📕', label: 'PDF' };
  if (m.startsWith('image/')) return { emoji: '🖼️', label: 'Image' };
  if (m.startsWith('video/')) return { emoji: '🎬', label: 'Video' };
  if (m.startsWith('audio/')) return { emoji: '🎵', label: 'Audio' };
  if (m.includes('zip') || m.includes('compressed') || m.includes('archive')) return { emoji: '🗜️', label: 'Archive' };
  return { emoji: '📎', label: 'File' };
}

function renderAuthView() {
  const loading = $('drive-auth-loading');
  const signedOut = $('drive-signed-out');
  const workspace = $('drive-workspace');
  if (loading) loading.classList.toggle('hidden', !isCheckingAuth);
  if (signedOut) signedOut.classList.toggle('hidden', isCheckingAuth || !needsAuth);
  if (workspace) workspace.classList.toggle('hidden', isCheckingAuth || needsAuth);

  if (!needsAuth && currentUser) {
    const nameEl = $('drive-user-name');
    const emailEl = $('drive-user-email');
    const avatarEl = $('drive-user-avatar');
    if (nameEl) nameEl.textContent = currentUser.displayName || 'Google Account';
    if (emailEl) emailEl.textContent = currentUser.email || '';
    if (avatarEl) {
      if (currentUser.photoURL) {
        avatarEl.src = currentUser.photoURL;
        avatarEl.classList.remove('hidden');
      } else {
        avatarEl.classList.add('hidden');
      }
    }
  }

  const sidebarBadge = $('sidebar-drive-badge');
  if (sidebarBadge) {
    sidebarBadge.textContent = needsAuth ? 'OFF' : 'ON';
    sidebarBadge.className = needsAuth
      ? 'ml-auto text-[10px] px-1.5 py-0.5 rounded-full bg-slate-700/70 text-slate-300 font-semibold'
      : 'ml-auto text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold';
  }
}

function setSignInLoading(loading) {
  const btn = $('btn-drive-signin');
  const label = $('drive-signin-label');
  if (btn) btn.disabled = loading;
  if (label) label.textContent = loading ? 'Signing in...' : 'Sign in with Google';
}

function handleUnauthorized() {
  cachedAccessToken = null;
  needsAuth = true;
  renderAuthView();
  showNotice('Your Google Drive session expired. Please sign in again to continue.', true);
}

async function driveFetch(url, options = {}) {
  if (!cachedAccessToken) {
    handleUnauthorized();
    throw new Error('Authentication required');
  }
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${cachedAccessToken}`);
  const resp = await fetch(url, { ...options, headers });
  if (resp.status === 401) {
    handleUnauthorized();
    throw new Error('Session expired (401)');
  }
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const data = await resp.json();
      if (data && data.error && data.error.message) detail = data.error.message;
    } catch {}
    throw new Error(detail);
  }
  return resp;
}

function renderBreadcrumbs() {
  const el = $('drive-breadcrumbs');
  if (!el) return;
  el.innerHTML = '';
  if (currentSearch) {
    const span = document.createElement('span');
    span.className = 'text-xs font-semibold text-cyan-300';
    span.textContent = `Search results for "${currentSearch}"`;
    el.appendChild(span);
    return;
  }
  folderStack.forEach((crumb, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isLast = idx === folderStack.length - 1;
    btn.className = isLast
      ? 'text-xs font-semibold text-white cursor-default'
      : 'text-xs font-medium text-cyan-300 hover:text-cyan-200 underline-offset-2 hover:underline';
    btn.textContent = crumb.name;
    if (!isLast) {
      btn.addEventListener('click', () => {
        folderStack = folderStack.slice(0, idx + 1);
        loadDriveFiles();
      });
    }
    el.appendChild(btn);
    if (!isLast) {
      const sep = document.createElement('span');
      sep.className = 'text-xs text-slate-500';
      sep.textContent = '/';
      el.appendChild(sep);
    }
  });
}

function showSkeletons() {
  const list = $('drive-files-list');
  const empty = $('drive-empty-state');
  if (empty) empty.classList.add('hidden');
  if (!list) return;
  list.innerHTML = '';
  for (let i = 0; i < 6; i += 1) {
    const sk = document.createElement('div');
    sk.className = 'rounded-xl border border-studio-border bg-studio-bg/60 p-3.5 animate-pulse space-y-2.5';
    const r1 = document.createElement('div');
    r1.className = 'h-4 w-3/4 rounded bg-slate-700/70';
    const r2 = document.createElement('div');
    r2.className = 'h-3 w-1/2 rounded bg-slate-800';
    sk.appendChild(r1);
    sk.appendChild(r2);
    list.appendChild(sk);
  }
}

function openConfirmModal({ title, message, confirmLabel = 'Confirm', danger = true, onConfirm }) {
  const modal = $('modal-drive-confirm');
  const titleEl = $('drive-confirm-title');
  const msgEl = $('drive-confirm-message');
  const btn = $('btn-drive-confirm-ok');
  if (!modal || !titleEl || !msgEl || !btn) return;
  titleEl.textContent = title;
  msgEl.textContent = message;
  btn.textContent = confirmLabel;
  btn.className = danger
    ? 'px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold'
    : 'px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold';
  pendingConfirmAction = onConfirm;
  modal.classList.remove('hidden');
}

function closeConfirmModal() {
  const modal = $('modal-drive-confirm');
  if (modal) modal.classList.add('hidden');
  pendingConfirmAction = null;
}

function openRenameModal(file) {
  pendingRenameFile = file;
  const modal = $('modal-drive-rename');
  const input = $('drive-rename-input');
  if (!modal || !input) return;
  input.value = file.name || '';
  modal.classList.remove('hidden');
  setTimeout(() => input.focus(), 40);
}

async function downloadDriveFile(file) {
  showBanner('');
  const isGoogleDoc = String(file.mimeType || '').startsWith('application/vnd.google-apps.');
  if (isGoogleDoc) {
    if (file.webViewLink) {
      const a = document.createElement('a');
      a.href = file.webViewLink;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    }
    return;
  }
  try {
    const resp = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`);
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = file.name || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    showBanner(`Downloaded "${file.name}"`, 'ok');
  } catch (err) {
    showBanner(`Download failed: ${err.message}`, 'error', /401/.test(err.message));
  }
}

function renderFilesList(files) {
  const list = $('drive-files-list');
  const empty = $('drive-empty-state');
  const countEl = $('drive-item-count');
  if (countEl) countEl.textContent = `${files.length} item${files.length === 1 ? '' : 's'}`;
  if (!list) return;
  list.innerHTML = '';

  if (!files.length) {
    if (empty) {
      const et = $('drive-empty-text');
      if (et) {
        et.textContent = currentSearch
          ? `No files matched "${currentSearch}".`
          : 'This folder is empty. Upload a file or create a new folder to get started.';
      }
      empty.classList.remove('hidden');
    }
    return;
  }
  if (empty) empty.classList.add('hidden');

  files.forEach((file) => {
    const isFolder = file.mimeType === FOLDER_MIME;
    const info = getFileIconInfo(file.mimeType);

    const card = document.createElement('div');
    card.className = 'rounded-xl border border-studio-border bg-studio-bg/70 hover:border-cyan-500/40 p-3.5 flex flex-col justify-between gap-3 transition';

    const top = document.createElement('div');
    top.className = 'flex items-start gap-2.5 min-w-0';

    const icon = document.createElement('span');
    icon.className = 'text-xl leading-none shrink-0 mt-0.5';
    icon.textContent = info.emoji;

    const meta = document.createElement('div');
    meta.className = 'min-w-0 flex-1';

    const titleBtn = document.createElement('button');
    titleBtn.type = 'button';
    titleBtn.className = 'text-left text-sm font-semibold text-slate-100 hover:text-cyan-300 truncate block w-full';
    titleBtn.textContent = file.name || 'Untitled';
    titleBtn.title = file.name || 'Untitled';
    if (isFolder) {
      titleBtn.addEventListener('click', () => {
        currentSearch = '';
        const si = $('drive-search-input');
        if (si) si.value = '';
        folderStack.push({ id: file.id, name: file.name || 'Folder' });
        loadDriveFiles();
      });
    } else if (file.webViewLink) {
      titleBtn.addEventListener('click', () => {
        const a = document.createElement('a');
        a.href = file.webViewLink;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      });
    }

    const sub = document.createElement('div');
    sub.className = 'text-[11px] text-slate-400 mt-0.5 truncate';
    sub.textContent = [
      info.label,
      isFolder ? '' : formatBytes(file.size),
      formatDate(file.modifiedTime),
    ]
      .filter(Boolean)
      .join(' • ');

    meta.appendChild(titleBtn);
    meta.appendChild(sub);
    top.appendChild(icon);
    top.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1.5 flex-wrap pt-2 border-t border-studio-border/60';

    if (isFolder) {
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'px-2.5 py-1 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/30 text-cyan-200 text-[11px] font-medium';
      openBtn.textContent = 'Open';
      openBtn.addEventListener('click', () => titleBtn.click());
      actions.appendChild(openBtn);
    } else {
      if (file.webViewLink) {
        const viewA = document.createElement('a');
        viewA.href = file.webViewLink;
        viewA.target = '_blank';
        viewA.rel = 'noopener noreferrer';
        viewA.className = 'px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/30 text-blue-200 text-[11px] font-medium';
        viewA.textContent = 'Open';
        actions.appendChild(viewA);
      }
      if (!String(file.mimeType || '').startsWith('application/vnd.google-apps.')) {
        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-emerald-200 text-[11px] font-medium';
        dlBtn.textContent = 'Download';
        dlBtn.addEventListener('click', () => downloadDriveFile(file));
        actions.appendChild(dlBtn);
      }
    }

    const renBtn = document.createElement('button');
    renBtn.type = 'button';
    renBtn.className = 'px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[11px] font-medium';
    renBtn.textContent = 'Rename';
    renBtn.addEventListener('click', () => openRenameModal(file));
    actions.appendChild(renBtn);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ml-auto px-2 py-1 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/40 text-rose-300 text-[11px] font-medium';
    delBtn.textContent = 'Trash';
    delBtn.addEventListener('click', () => {
      openConfirmModal({
        title: `Move "${file.name}" to Trash?`,
        message: `Are you sure you want to move this ${isFolder ? 'folder and its contents' : 'file'} ("${file.name}") to your Google Drive Trash? You can restore it from Drive Trash within 30 days.`,
        confirmLabel: 'Move to Trash',
        danger: true,
        onConfirm: async () => {
          try {
            await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ trashed: true }),
            });
            showBanner(`Moved "${file.name}" to Trash.`, 'ok');
            await loadDriveFiles();
          } catch (err) {
            showBanner(`Could not move file to Trash: ${err.message}`, 'error', /401/.test(err.message));
          }
        },
      });
    });
    actions.appendChild(delBtn);

    card.appendChild(top);
    card.appendChild(actions);
    list.appendChild(card);
  });
}

async function loadDriveQuota() {
  const quotaEl = $('drive-storage-quota');
  if (!quotaEl || !cachedAccessToken) return;
  try {
    const resp = await driveFetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota');
    const data = await resp.json();
    const q = data.storageQuota || {};
    if (q.usage && q.limit) {
      quotaEl.textContent = `Storage: ${formatBytes(q.usage)} of ${formatBytes(q.limit)} used`;
    } else if (q.usage) {
      quotaEl.textContent = `Storage: ${formatBytes(q.usage)} used`;
    }
  } catch {
    quotaEl.textContent = '';
  }
}

async function loadDriveFiles() {
  if (!cachedAccessToken || needsAuth) return;
  showBanner('');
  renderBreadcrumbs();
  showSkeletons();

  const currentFolder = folderStack[folderStack.length - 1] || { id: 'root', name: 'My Drive' };
  const escapedSearch = currentSearch.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = currentSearch
    ? `name contains '${escapedSearch}' and trashed = false`
    : `'${currentFolder.id}' in parents and trashed = false`;

  const params = new URLSearchParams({
    q,
    pageSize: '40',
    orderBy: 'folder,modifiedTime desc',
    fields: 'files(id,name,mimeType,size,modifiedTime,webViewLink)',
  });

  try {
    const resp = await driveFetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`);
    const data = await resp.json();
    currentFiles = Array.isArray(data.files) ? data.files : [];
    renderFilesList(currentFiles);
    hasLoadedOnce = true;
    loadDriveQuota();
  } catch (err) {
    const list = $('drive-files-list');
    if (list) list.innerHTML = '';
    showBanner(`Failed to load Google Drive files: ${err.message}`, 'error', /401|expired/i.test(err.message));
  }
}

async function uploadSelectedFiles(fileList) {
  if (!fileList || !fileList.length) return;
  if (!cachedAccessToken) {
    handleUnauthorized();
    return;
  }
  const currentFolder = folderStack[folderStack.length - 1] || { id: 'root', name: 'My Drive' };
  showBanner(`Uploading ${fileList.length} file${fileList.length === 1 ? '' : 's'}...`, 'ok');

  let uploaded = 0;
  for (const file of Array.from(fileList)) {
    const metadata = {
      name: file.name,
      parents: currentFolder.id ? [currentFolder.id] : undefined,
    };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', file);
    try {
      await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', {
        method: 'POST',
        body: form,
      });
      uploaded += 1;
    } catch (err) {
      showBanner(`Upload failed for "${file.name}": ${err.message}`, 'error', /401/.test(err.message));
      return;
    }
  }
  showBanner(`Uploaded ${uploaded} file${uploaded === 1 ? '' : 's'} to ${currentFolder.name}.`, 'ok');
  await loadDriveFiles();
}

async function createDriveFolder(name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  const currentFolder = folderStack[folderStack.length - 1] || { id: 'root', name: 'My Drive' };
  try {
    await driveFetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: clean,
        mimeType: FOLDER_MIME,
        parents: currentFolder.id ? [currentFolder.id] : undefined,
      }),
    });
    showBanner(`Created folder "${clean}".`, 'ok');
    await loadDriveFiles();
  } catch (err) {
    showBanner(`Could not create folder: ${err.message}`, 'error', /401/.test(err.message));
  }
}

async function handleGoogleSignIn() {
  if (!auth || !provider) return;
  isSigningIn = true;
  setSignInLoading(true);
  showNotice('');
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential || !credential.accessToken) {
      throw new Error('Could not obtain Google Drive access token.');
    }
    cachedAccessToken = credential.accessToken;
    currentUser = result.user;
    needsAuth = false;
    isCheckingAuth = false;
    renderAuthView();
    await loadDriveFiles();
  } catch (err) {
    const msg =
      err && err.code === 'auth/popup-blocked'
        ? 'Sign-in pop-up was blocked by the browser. Please allow pop-ups and try again.'
        : 'Sign-in was cancelled or failed. Please try again.';
    showNotice(msg, true);
  } finally {
    isSigningIn = false;
    setSignInLoading(false);
  }
}

async function handleGoogleSignOut() {
  try {
    if (auth) await signOut(auth);
  } catch {}
  cachedAccessToken = null;
  currentUser = null;
  needsAuth = true;
  hasLoadedOnce = false;
  folderStack = [{ id: 'root', name: 'My Drive' }];
  currentSearch = '';
  currentFiles = [];
  const list = $('drive-files-list');
  if (list) list.innerHTML = '';
  const quotaEl = $('drive-storage-quota');
  if (quotaEl) quotaEl.textContent = '';
  showBanner('');
  renderAuthView();
}

function bindDriveUi() {
  $('btn-drive-signin')?.addEventListener('click', handleGoogleSignIn);
  $('btn-drive-reauth')?.addEventListener('click', handleGoogleSignIn);
  $('btn-drive-signout')?.addEventListener('click', handleGoogleSignOut);
  $('btn-drive-refresh')?.addEventListener('click', loadDriveFiles);

  $('drive-search-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    currentSearch = ($('drive-search-input')?.value || '').trim();
    loadDriveFiles();
  });

  $('btn-drive-search-clear')?.addEventListener('click', () => {
    currentSearch = '';
    const si = $('drive-search-input');
    if (si) si.value = '';
    loadDriveFiles();
  });

  $('btn-drive-upload')?.addEventListener('click', () => {
    $('drive-upload-input')?.click();
  });
  $('drive-upload-input')?.addEventListener('change', async (e) => {
    const files = e.target.files;
    await uploadSelectedFiles(files);
    e.target.value = '';
  });

  $('btn-drive-new-folder')?.addEventListener('click', () => {
    const modal = $('modal-drive-folder');
    const input = $('drive-folder-name-input');
    if (!modal || !input) return;
    input.value = '';
    modal.classList.remove('hidden');
    setTimeout(() => input.focus(), 40);
  });

  $('drive-folder-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = ($('drive-folder-name-input')?.value || '').trim();
    if (!val) return;
    $('modal-drive-folder')?.classList.add('hidden');
    await createDriveFolder(val);
  });

  $('drive-rename-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const file = pendingRenameFile;
    const newName = ($('drive-rename-input')?.value || '').trim();
    $('modal-drive-rename')?.classList.add('hidden');
    pendingRenameFile = null;
    if (!file || !newName || newName === file.name) return;
    openConfirmModal({
      title: 'Confirm Rename',
      message: `Rename "${file.name}" to "${newName}" in Google Drive?`,
      confirmLabel: 'Rename',
      danger: false,
      onConfirm: async () => {
        try {
          await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: newName }),
          });
          showBanner(`Renamed "${file.name}" to "${newName}".`, 'ok');
          await loadDriveFiles();
        } catch (err) {
          showBanner(`Rename failed: ${err.message}`, 'error', /401/.test(err.message));
        }
      },
    });
  });

  $('btn-drive-confirm-ok')?.addEventListener('click', async () => {
    const fn = pendingConfirmAction;
    closeConfirmModal();
    if (fn) await fn();
  });

  $('btn-drive-confirm-cancel')?.addEventListener('click', closeConfirmModal);

  window.addEventListener('studio-tab-changed', (ev) => {
    if (ev && ev.detail && ev.detail.tab === 'drive') {
      renderAuthView();
      if (!needsAuth && cachedAccessToken && !hasLoadedOnce) {
        loadDriveFiles();
      }
    }
  });
}

async function initGoogleDrive() {
  bindDriveUi();
  renderAuthView();
  try {
    const cfgResp = await fetch('/firebase-applet-config.json', { cache: 'no-store' });
    if (!cfgResp.ok) throw new Error('Firebase config unavailable');
    const firebaseConfig = await cfgResp.json();
    const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    auth = getAuth(app);

    provider = new GoogleAuthProvider();
    SCOPES.forEach((s) => provider.addScope(s));

    onAuthStateChanged(auth, (user) => {
      if (user && cachedAccessToken) {
        currentUser = user;
        needsAuth = false;
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        currentUser = null;
        needsAuth = true;
      }
      isCheckingAuth = false;
      renderAuthView();
    });
  } catch (err) {
    isCheckingAuth = false;
    needsAuth = true;
    renderAuthView();
    showNotice(`Unable to initialize Google Drive sign-in: ${err.message}`, true);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initGoogleDrive);
} else {
  initGoogleDrive();
}
