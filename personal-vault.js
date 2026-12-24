/* Studio AI Hub v4.11.0 — Encrypted Personal Details & ID Documents Vault
 * Stores Personal Details, Aadhaar, PAN, Driving Licence, Passport & custom IDs
 * plus uploaded Front/Back photos & PDFs ENCRYPTED on this device (AES-GCM-256 + IndexedDB).
 * Zero bytes are sent to any server. Locked behind the Vault Master PIN.
 */
(function () {
  'use strict';

  const PROFILE_ENC_KEY = 'studio_ai_vault_profile_enc';
  const DOCS_ENC_KEY = 'studio_ai_vault_docs_enc';
  const IDB_NAME = 'studio_ai_vault_files_db';
  const IDB_STORE = 'files';

  const FIXED_DOCS = [
    {
      id: 'aadhaar',
      title: 'Aadhaar Card (ആധാർ കാർഡ്)',
      short: 'Aadhaar',
      numLabel: 'Aadhaar Number (12 digits)',
      numPlaceholder: 'XXXX XXXX XXXX',
      fields: [
        { k: 'name', label: 'Name on Card', placeholder: 'Full name as on Aadhaar' },
        { k: 'dob', label: 'Date of Birth / Year', placeholder: 'DD/MM/YYYY' },
        { k: 'address', label: 'Address on Aadhaar', placeholder: 'House, Street, City, PIN' }
      ],
      accent: 'amber'
    },
    {
      id: 'pan',
      title: 'PAN Card (പാൻ കാർഡ്)',
      short: 'PAN',
      numLabel: 'PAN Number (10 characters)',
      numPlaceholder: 'ABCDE1234F',
      fields: [
        { k: 'name', label: 'Name on Card', placeholder: 'Full name as on PAN' },
        { k: 'fatherName', label: "Father's Name", placeholder: "Father's full name" },
        { k: 'dob', label: 'Date of Birth', placeholder: 'DD/MM/YYYY' }
      ],
      accent: 'cyan'
    },
    {
      id: 'dl',
      title: 'Driving Licence (ഡ്രൈവിംഗ് ലൈസൻസ്)',
      short: 'Driving Licence',
      numLabel: 'DL Number',
      numPlaceholder: 'KL10 20150000000',
      fields: [
        { k: 'name', label: 'Name on Licence', placeholder: 'Full name' },
        { k: 'validity', label: 'Valid Till (Expiry)', placeholder: 'DD/MM/YYYY' },
        { k: 'vehicleClass', label: 'Vehicle Class / RTO', placeholder: 'LMV, MCWG · KL-10' }
      ],
      accent: 'emerald'
    },
    {
      id: 'passport',
      title: 'Passport (പാസ്‌പോർട്ട്)',
      short: 'Passport',
      numLabel: 'Passport Number',
      numPlaceholder: 'A1234567',
      fields: [
        { k: 'name', label: 'Full Name (as in Passport)', placeholder: 'Surname / Given Name' },
        { k: 'issueDate', label: 'Date of Issue', placeholder: 'DD/MM/YYYY' },
        { k: 'expiryDate', label: 'Date of Expiry', placeholder: 'DD/MM/YYYY' },
        { k: 'issuePlace', label: 'Place of Issue / Nationality', placeholder: 'Kozhikode · Indian' }
      ],
      accent: 'purple'
    }
  ];

  const ACCENTS = {
    amber: { border: 'border-amber-500/45', head: 'text-amber-300', badge: 'bg-amber-500/15 text-amber-200 border-amber-400/35' },
    cyan: { border: 'border-cyan-500/45', head: 'text-cyan-300', badge: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35' },
    emerald: { border: 'border-emerald-500/45', head: 'text-emerald-300', badge: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35' },
    purple: { border: 'border-purple-500/45', head: 'text-purple-300', badge: 'bg-purple-500/15 text-purple-200 border-purple-400/35' },
    slate: { border: 'border-slate-700', head: 'text-slate-200', badge: 'bg-slate-700/40 text-slate-200 border-slate-600/40' }
  };

  let activeVaultSubTab = 'docs'; // 'profile' | 'docs' | 'items'
  let profileData = {};
  let docsData = { fixed: {}, custom: [] };
  let revealedNums = new Set();
  let editingDocId = null;
  let profileEditing = false;
  let blobUrlCache = new Map(); // fileId -> { url, type, name }
  let lightboxState = null; // { title, url, type, name, zoom }

  function vb() { return window.StudioVaultBridge || null; }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(msg, type) {
    const b = vb();
    if (b && typeof b.showToast === 'function') b.showToast(msg, type || 'info');
  }

  function maskNumber(val) {
    const s = String(val || '').trim();
    if (!s) return 'Not added';
    if (s.length <= 4) return '•'.repeat(s.length);
    return 'X'.repeat(Math.max(4, s.length - 4)).replace(/(.{4})/g, '$1 ').trim() + ' ' + s.slice(-4);
  }

  function fmtBytes(n) {
    const v = Number(n) || 0;
    if (v < 1024) return v + ' B';
    if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
    return (v / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function calcBmi(heightCm, weightKg) {
    const h = Number(heightCm);
    const w = Number(weightKg);
    if (!Number.isFinite(h) || !Number.isFinite(w) || h <= 50 || w <= 10) return null;
    const m = h / 100;
    const bmi = w / (m * m);
    const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal' : bmi < 30 ? 'Overweight' : 'Obese';
    return { val: bmi.toFixed(1), cat };
  }

  // --- IndexedDB for Encrypted On-Device File Blobs ---
  function openIdb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open local file storage'));
    });
  }

  async function idbPut(rec) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(rec);
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }

  async function idbGet(id) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => { db.close(); resolve(req.result || null); };
      req.onerror = () => { db.close(); reject(req.error); };
    });
  }

  async function idbDelete(id) {
    const db = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }

  async function idbClearAll() {
    try {
      const db = await openIdb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => { db.close(); resolve(true); };
        tx.onerror = () => { db.close(); reject(tx.error); };
      });
    } catch {}
  }

  async function encryptFileBytes(arrayBuf, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, arrayBuf);
    return { iv, cipher };
  }

  async function decryptFileBytes(rec, key) {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv }, key, rec.cipher);
    return plain;
  }

  function revokeAllBlobs() {
    blobUrlCache.forEach((v) => {
      try { if (v && v.url) URL.revokeObjectURL(v.url); } catch {}
    });
    blobUrlCache.clear();
  }

  async function getDecryptedBlobUrl(fileId) {
    const b = vb();
    const key = b ? b.getKey() : null;
    if (!key || !fileId) return null;
    if (blobUrlCache.has(fileId)) return blobUrlCache.get(fileId);
    const rec = await idbGet(fileId);
    if (!rec) return null;
    try {
      const plain = await decryptFileBytes(rec, key);
      const blob = new Blob([plain], { type: rec.type || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const info = { url, type: rec.type || 'application/octet-stream', name: rec.name || 'document' };
      blobUrlCache.set(fileId, info);
      return info;
    } catch {
      return null;
    }
  }

  // --- Encrypted Metadata Save/Load ---
  async function saveProfileEncrypted() {
    const b = vb();
    const key = b ? b.getKey() : null;
    if (!key) return;
    const payload = await b.encryptJson(profileData, key);
    b.storage.set(PROFILE_ENC_KEY, payload);
  }

  async function saveDocsEncrypted() {
    const b = vb();
    const key = b ? b.getKey() : null;
    if (!key) return;
    const payload = await b.encryptJson(docsData, key);
    b.storage.set(DOCS_ENC_KEY, payload);
  }

  async function onVaultUnlocked() {
    const b = vb();
    const key = b ? b.getKey() : null;
    if (!key) return;
    try {
      const encProf = b.storage.get(PROFILE_ENC_KEY, null);
      profileData = encProf ? await b.decryptJson(encProf, key) : {};
    } catch { profileData = {}; }
    try {
      const encDocs = b.storage.get(DOCS_ENC_KEY, null);
      const parsed = encDocs ? await b.decryptJson(encDocs, key) : null;
      docsData = parsed && typeof parsed === 'object'
        ? { fixed: parsed.fixed || {}, custom: Array.isArray(parsed.custom) ? parsed.custom : [] }
        : { fixed: {}, custom: [] };
    } catch { docsData = { fixed: {}, custom: [] }; }

    if (!profileData || typeof profileData !== 'object') profileData = {};
    if (profileData.fullName && profileData.showOnHome !== false && window.EmergencyIdCard && typeof window.EmergencyIdCard.syncFromVaultProfile === 'function') {
      window.EmergencyIdCard.syncFromVaultProfile(profileData, true);
    }
    profileEditing = !profileData.fullName;
    syncSubTabVisibility();
    render();
  }

  function onVaultLocked() {
    revokeAllBlobs();
    closeLightbox();
    profileData = {};
    docsData = { fixed: {}, custom: [] };
    revealedNums.clear();
    editingDocId = null;
    const mount = document.getElementById('vault-personal-docs-root');
    if (mount) mount.innerHTML = '';
  }

  async function onVaultReset() {
    onVaultLocked();
    const b = vb();
    if (b) {
      b.storage.remove(PROFILE_ENC_KEY);
      b.storage.remove(DOCS_ENC_KEY);
    }
    await idbClearAll();
  }

  function getDocRecord(docId) {
    const fixedDef = FIXED_DOCS.find((d) => d.id === docId);
    if (fixedDef) {
      if (!docsData.fixed[docId]) docsData.fixed[docId] = { number: '', localPath: '', fields: {}, files: {} };
      if (!docsData.fixed[docId].files) docsData.fixed[docId].files = {};
      if (!docsData.fixed[docId].fields) docsData.fixed[docId].fields = {};
      return docsData.fixed[docId];
    }
    const cust = docsData.custom.find((d) => d.id === docId);
    if (cust) {
      if (!cust.files) cust.files = {};
      return cust;
    }
    return null;
  }

  async function handleFileUpload(docId, side, file) {
    const b = vb();
    const key = b ? b.getKey() : null;
    if (!key) { toast('Unlock vault first to upload documents', 'warn'); return; }
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      toast('File too large (max 15 MB per file)', 'warn');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const { iv, cipher } = await encryptFileBytes(buf, key);
      const fileId = `vf_${docId}_${side}_${Date.now()}`;
      const rec = getDocRecord(docId);
      if (!rec) return;

      // Remove old encrypted blob for this side if replacing
      const oldMeta = rec.files[side];
      if (oldMeta && oldMeta.fileId) {
        try { await idbDelete(oldMeta.fileId); } catch {}
        const cached = blobUrlCache.get(oldMeta.fileId);
        if (cached && cached.url) {
          try { URL.revokeObjectURL(cached.url); } catch {}
          blobUrlCache.delete(oldMeta.fileId);
        }
      }

      await idbPut({
        id: fileId,
        iv,
        cipher,
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: file.size,
        uploadedAt: new Date().toISOString()
      });

      rec.files[side] = {
        fileId,
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: file.size,
        uploadedAt: new Date().toISOString()
      };
      if (!rec.localPath) rec.localPath = file.name;
      await saveDocsEncrypted();
      render();
      toast(`Encrypted & saved on device: ${file.name}`, 'ok');
    } catch (err) {
      toast(`Upload failed: ${err && err.message ? err.message : 'error'}`, 'err');
    }
  }

  async function removeFile(docId, side) {
    const rec = getDocRecord(docId);
    if (!rec || !rec.files || !rec.files[side]) return;
    const oldMeta = rec.files[side];
    try { await idbDelete(oldMeta.fileId); } catch {}
    const cached = blobUrlCache.get(oldMeta.fileId);
    if (cached && cached.url) {
      try { URL.revokeObjectURL(cached.url); } catch {}
      blobUrlCache.delete(oldMeta.fileId);
    }
    delete rec.files[side];
    await saveDocsEncrypted();
    render();
    toast('Encrypted file removed from device', 'info');
  }

  // --- Fullscreen Encrypted Document Viewer ---
  function closeLightbox() {
    lightboxState = null;
    const el = document.getElementById('pv-doc-lightbox');
    if (el) el.remove();
  }

  async function openDocViewer(docId, side, title) {
    const rec = getDocRecord(docId);
    const meta = rec && rec.files ? rec.files[side] : null;
    if (!meta || !meta.fileId) return;
    const info = await getDecryptedBlobUrl(meta.fileId);
    if (!info) {
      toast('Could not decrypt file — unlock vault with correct PIN', 'warn');
      return;
    }
    if (!String(info.type).startsWith('image/')) {
      const a = document.createElement('a');
      a.href = info.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = info.name || 'document';
      a.click();
      return;
    }
    lightboxState = { title: `${title} (${side === 'front' ? 'Front' : 'Back'})`, url: info.url, name: info.name, zoom: false };
    renderLightbox();
  }

  function renderLightbox() {
    let el = document.getElementById('pv-doc-lightbox');
    if (!lightboxState) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'pv-doc-lightbox';
      el.className = 'fixed inset-0 z-[9999] bg-slate-950/95 flex flex-col';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      document.body.appendChild(el);
    }
    el.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-slate-900 shrink-0">
        <div class="min-w-0">
          <div class="text-sm font-bold text-white truncate">${esc(lightboxState.title)}</div>
          <div class="text-[11px] text-slate-400 truncate">Decrypted locally in memory · ${esc(lightboxState.name)}</div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button type="button" id="pv-lb-zoom" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white">${lightboxState.zoom ? 'Fit' : 'Zoom'}</button>
          <a href="${esc(lightboxState.url)}" download="${esc(lightboxState.name)}" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-cyan-200">Download</a>
          <button type="button" id="pv-lb-close" class="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-semibold text-white">Close ✕</button>
        </div>
      </div>
      <div id="pv-lb-bg" class="flex-1 overflow-auto flex ${lightboxState.zoom ? 'items-start justify-start p-4' : 'items-center justify-center p-4'}">
        <img src="${esc(lightboxState.url)}" alt="${esc(lightboxState.title)}" class="${lightboxState.zoom ? 'max-w-none w-[150%] h-auto' : 'max-w-full max-h-full w-auto h-auto object-contain'} rounded-xl shadow-2xl" />
      </div>`;
    el.querySelector('#pv-lb-close')?.addEventListener('click', closeLightbox);
    el.querySelector('#pv-lb-zoom')?.addEventListener('click', () => { lightboxState.zoom = !lightboxState.zoom; renderLightbox(); });
    el.querySelector('#pv-lb-bg')?.addEventListener('click', (e) => { if (e.target && e.target.id === 'pv-lb-bg') closeLightbox(); });
  }

  // --- Sub-tab visibility (Personal Details | ID Cards | Passwords/Other) ---
  function syncSubTabVisibility() {
    const itemsPane = document.getElementById('vault-legacy-items-pane');
    if (itemsPane) itemsPane.classList.toggle('hidden', activeVaultSubTab !== 'items');
  }

  function renderProfileSection() {
    const p = profileData || {};
    const bmi = calcBmi(p.heightCm, p.weightKg);

    if (!profileEditing && p.fullName) {
      const rows = [
        ['Full Name', p.fullName],
        ['Date of Birth', p.dob],
        ['Gender', p.gender],
        ['Blood Group', p.bloodGroup],
        ['Height / Weight', (p.heightCm || p.weightKg) ? `${p.heightCm ? p.heightCm + ' cm' : '--'} · ${p.weightKg ? p.weightKg + ' kg' : '--'}${bmi ? ` (BMI ${bmi.val} · ${bmi.cat})` : ''}` : ''],
        ['Phone Number', p.phone],
        ['Emergency Contact', [p.emergencyName, p.emergencyPhone].filter(Boolean).join(' · ')],
        ['Email', p.email],
        ['Address', [p.address, p.city, p.pincode].filter(Boolean).join(', ')],
        ['Nationality', p.nationality],
        ['Occupation', p.occupation],
        ['Marital Status', p.maritalStatus],
        ['Medical / Allergy Note', p.medicalNote]
      ].filter((r) => r[1]);

      return `
        <section class="bg-studio-card border border-cyan-500/35 rounded-2xl p-4 sm:p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-base font-bold text-white flex items-center gap-2">
                <i data-lucide="user-round" class="w-4 h-4 text-cyan-400"></i>
                My Personal Details (ലോക്ക് ചെയ്ത് സേവ് ചെയ്തത്)
              </h3>
              <p class="text-xs text-slate-400 mt-0.5">Encrypted with your Master PIN · stored only on this device.</p>
            </div>
            <div class="flex items-center gap-2">
              <button type="button" id="pv-prof-copy" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-cyan-200">Copy Summary</button>
              <button type="button" id="pv-prof-edit" class="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold text-white">Edit Details</button>
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            ${rows.map(([lbl, val]) => `
              <div class="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div class="text-[10.5px] text-slate-400">${esc(lbl)}</div>
                <div class="text-sm font-semibold text-white mt-0.5 break-words">${esc(val)}</div>
              </div>`).join('')}
          </div>
        </section>`;
    }

    return `
      <section class="bg-studio-card border border-cyan-500/35 rounded-2xl p-4 sm:p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-bold text-white flex items-center gap-2">
              <i data-lucide="user-round" class="w-4 h-4 text-cyan-400"></i>
              Personal Details Form (പേഴ്സണൽ വിവരങ്ങൾ)
            </h3>
            <p class="text-xs text-slate-400 mt-0.5">പേര്, അഡ്രസ്സ്, ബ്ലഡ് ഗ്രൂപ്പ്, ഹൈറ്റ്, വെയിറ്റ്, ഫോൺ നമ്പർ എന്നിവ ഇവിടെ എൻക്രിപ്റ്റ് ചെയ്ത് സേവ് ചെയ്യാം.</p>
          </div>
          ${p.fullName ? `<button type="button" id="pv-prof-cancel" class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300">Cancel</button>` : ''}
        </div>
        <form id="pv-prof-form" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <label class="space-y-1 text-slate-300">Full Name (പേര്) *
            <input name="fullName" type="text" required value="${esc(p.fullName || '')}" placeholder="Muhammed Rafi C.K" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="space-y-1 text-slate-300">Date of Birth (ജനനത്തീയതി)
            <input name="dob" type="date" value="${esc(p.dob || '')}" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="space-y-1 text-slate-300">Gender
            <select name="gender" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white">
              ${['', 'Male', 'Female', 'Other'].map((g) => `<option value="${g}" ${p.gender === g ? 'selected' : ''}>${g || 'Select'}</option>`).join('')}
            </select>
          </label>
          <label class="space-y-1 text-slate-300">Blood Group (ബ്ലഡ് ഗ്രൂപ്പ്)
            <select name="bloodGroup" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white">
              ${['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => `<option value="${bg}" ${p.bloodGroup === bg ? 'selected' : ''}>${bg || 'Select Blood Group'}</option>`).join('')}
            </select>
          </label>
          <label class="space-y-1 text-slate-300">Height (cm) — ഉയരം
            <input name="heightCm" type="number" step="0.5" min="50" max="260" value="${esc(p.heightCm || '')}" placeholder="172" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="space-y-1 text-slate-300">Weight (kg) — ഭാരം
            <input name="weightKg" type="number" step="0.1" min="10" max="300" value="${esc(p.weightKg || '')}" placeholder="72" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="space-y-1 text-slate-300">Phone Number (ഫോൺ)
            <input name="phone" type="tel" value="${esc(p.phone || '')}" placeholder="+91 98XXXXXXXX" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="space-y-1 text-slate-300">Email
            <input name="email" type="email" value="${esc(p.email || '')}" placeholder="name@email.com" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="space-y-1 text-slate-300">Nationality
            <input name="nationality" type="text" value="${esc(p.nationality || '')}" placeholder="Indian" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="space-y-1 text-slate-300 sm:col-span-2">Address (അഡ്രസ്സ്)
            <input name="address" type="text" value="${esc(p.address || '')}" placeholder="House Name, Street, Post Office" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <div class="grid grid-cols-2 gap-2">
            <label class="space-y-1 text-slate-300">City / District
              <input name="city" type="text" value="${esc(p.city || '')}" placeholder="Malappuram" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300">PIN Code
              <input name="pincode" type="text" value="${esc(p.pincode || '')}" placeholder="676121" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
            </label>
          </div>
          <label class="space-y-1 text-slate-300">Emergency Contact Name
            <input name="emergencyName" type="text" value="${esc(p.emergencyName || '')}" placeholder="Family member name" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="space-y-1 text-slate-300">Emergency Phone
            <input name="emergencyPhone" type="tel" value="${esc(p.emergencyPhone || '')}" placeholder="+91 XXXXXXXXXX" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="space-y-1 text-slate-300">Occupation
            <input name="occupation" type="text" value="${esc(p.occupation || '')}" placeholder="Job / Profession" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="space-y-1 text-slate-300">Marital Status
            <select name="maritalStatus" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white">
              ${['', 'Married', 'Single', 'Other'].map((m) => `<option value="${m}" ${p.maritalStatus === m ? 'selected' : ''}>${m || 'Select'}</option>`).join('')}
            </select>
          </label>
          <label class="space-y-1 text-slate-300 sm:col-span-2">Allergies / Important Medical Note
            <input name="medicalNote" type="text" value="${esc(p.medicalNote || '')}" placeholder="e.g. Post-PCI RCA stent, allergies, regular meds" class="w-full bg-studio-card2 border border-studio-border rounded-xl px-3 py-2.5 text-sm text-white" />
          </label>
          <label class="sm:col-span-2 lg:col-span-3 flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-950/25 px-3 py-2.5 text-xs text-rose-100 cursor-pointer">
            <input name="showOnHome" type="checkbox" ${p.showOnHome !== false ? 'checked' : ''} class="w-4 h-4 accent-rose-500 shrink-0" />
            <span>Show on Home Emergency ID Card (PIN ഇല്ലാതെ എമർജൻസിയിൽ കാണാം — Name, Blood Group, Phone, Emergency Contact, Email, Address, Medical Note only; Aadhaar/PAN/DL/Passport stay locked)</span>
          </label>
          <div class="sm:col-span-2 lg:col-span-3 flex items-center justify-end gap-2 pt-1">
            <button type="submit" class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold">Encrypt &amp; Save Personal Details</button>
          </div>
        </form>
      </section>`;
  }

  function renderFileSlot(docId, side, title, meta) {
    const label = side === 'front' ? 'Front Side' : 'Back / Page 2';
    const fileId = meta && meta.fileId ? meta.fileId : '';
    const isImg = meta && String(meta.type || '').startsWith('image/');
    return `
      <div class="rounded-xl border border-slate-700/80 bg-slate-950/65 p-3 space-y-2.5 flex flex-col justify-between">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-bold text-slate-200">${label}</span>
          ${meta ? `<span class="text-[10px] text-emerald-300 font-semibold">🔒 Encrypted</span>` : `<span class="text-[10px] text-slate-500">Empty</span>`}
        </div>
        ${meta ? `
          <div class="pv-file-preview relative h-28 rounded-lg bg-slate-900 border border-slate-800 overflow-hidden flex items-center justify-center cursor-pointer" data-pv-view="${esc(docId)}|${esc(side)}|${esc(title)}" data-pv-file-id="${esc(fileId)}">
            ${isImg ? `<div class="text-[11px] text-slate-400">Decrypting preview...</div>` : `<div class="text-center p-2"><div class="text-2xl">📄</div><div class="text-[10px] text-cyan-300 truncate max-w-[160px]">${esc(meta.name)}</div></div>`}
          </div>
          <div class="text-[10.5px] text-slate-400 truncate" title="${esc(meta.name)}">${esc(meta.name)} · ${fmtBytes(meta.size)}</div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" class="pv-view-btn flex-1 px-2.5 py-1.5 rounded-lg bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-500/35 text-cyan-200 text-[11px] font-semibold" data-pv-view="${esc(docId)}|${esc(side)}|${esc(title)}">${isImg ? 'View / Zoom' : 'Open PDF'}</button>
            <label class="cursor-pointer px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold">
              Replace
              <input type="file" accept="image/*,application/pdf" class="hidden pv-file-input" data-doc-id="${esc(docId)}" data-side="${esc(side)}" />
            </label>
            <button type="button" class="pv-file-del px-2 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 text-[11px] font-semibold" data-doc-id="${esc(docId)}" data-side="${esc(side)}" title="Delete">✕</button>
          </div>
        ` : `
          <label class="cursor-pointer rounded-lg border border-dashed border-slate-600 hover:border-cyan-400 bg-slate-900/60 h-28 flex flex-col items-center justify-center gap-1.5 text-center p-3 transition">
            <span class="text-lg">📤</span>
            <span class="text-[11px] font-semibold text-cyan-200">Upload from Phone / PC</span>
            <span class="text-[10px] text-slate-400">Image or PDF · Max 15 MB</span>
            <input type="file" accept="image/*,application/pdf" class="hidden pv-file-input" data-doc-id="${esc(docId)}" data-side="${esc(side)}" />
          </label>
        `}
      </div>`;
  }

  function renderDocCard(def, isCustom) {
    const rec = getDocRecord(def.id) || { number: '', localPath: '', fields: {}, files: {} };
    const ac = ACCENTS[def.accent] || ACCENTS.slate;
    const isRev = revealedNums.has(def.id);
    const isEdit = editingDocId === def.id;
    const fileCount = ['front', 'back'].filter((s) => rec.files && rec.files[s]).length;

    return `
      <article class="bg-studio-card border-2 ${ac.border} rounded-2xl p-4 space-y-3.5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <h4 class="text-sm sm:text-base font-bold ${ac.head}">${esc(def.title)}</h4>
            <div class="text-[11px] text-slate-400 mt-0.5">${fileCount}/2 files encrypted on device</div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" class="pv-doc-edit-btn px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-white" data-doc-id="${esc(def.id)}">${isEdit ? 'Close' : 'Edit Details'}</button>
            ${isCustom ? `<button type="button" class="pv-custom-del px-2 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 text-[11px]" data-doc-id="${esc(def.id)}">✕</button>` : ''}
          </div>
        </div>

        <div class="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
          <span class="text-xs font-mono font-semibold text-white flex-1 truncate">${esc(isRev ? (rec.number || 'Not added') : maskNumber(rec.number))}</span>
          <button type="button" class="pv-num-rev text-slate-400 hover:text-white text-[11px] font-semibold px-1.5" data-doc-id="${esc(def.id)}">${isRev ? 'Hide' : 'Show'}</button>
          ${rec.number ? `<button type="button" class="pv-num-copy text-cyan-300 hover:text-cyan-200 text-[11px] font-semibold px-1.5" data-val="${esc(rec.number)}">Copy</button>` : ''}
        </div>

        ${isEdit ? `
          <form class="pv-doc-form space-y-2.5 rounded-xl border border-slate-700 bg-slate-950/65 p-3 text-xs" data-doc-id="${esc(def.id)}">
            <label class="block space-y-1 text-slate-300">${esc(def.numLabel || 'Document Number')}
              <input name="number" type="text" value="${esc(rec.number || '')}" placeholder="${esc(def.numPlaceholder || 'Enter number')}" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white font-mono" />
            </label>
            ${(def.fields || []).map((f) => `
              <label class="block space-y-1 text-slate-300">${esc(f.label)}
                <input name="field_${esc(f.k)}" type="text" value="${esc((rec.fields && rec.fields[f.k]) || '')}" placeholder="${esc(f.placeholder || '')}" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white" />
              </label>`).join('')}
            <label class="block space-y-1 text-slate-300">Local File Path / Folder Note (optional)
              <input name="localPath" type="text" value="${esc(rec.localPath || '')}" placeholder="e.g. Phone Files / Documents / IDs" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white" />
            </label>
            <button type="submit" class="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Encrypt &amp; Save ${esc(def.short || 'Document')}</button>
          </form>
        ` : `
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-300">
            ${(def.fields || []).filter((f) => rec.fields && rec.fields[f.k]).map((f) => `<div><span class="text-slate-500">${esc(f.label)}:</span> <strong class="text-slate-100">${esc(rec.fields[f.k])}</strong></div>`).join('')}
            ${rec.localPath ? `<div class="sm:col-span-2 text-slate-400 truncate">📁 Path/File: <span class="text-slate-200">${esc(rec.localPath)}</span></div>` : ''}
          </div>
        `}

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          ${renderFileSlot(def.id, 'front', def.title, rec.files ? rec.files.front : null)}
          ${renderFileSlot(def.id, 'back', def.title, rec.files ? rec.files.back : null)}
        </div>
      </article>`;
  }

  function renderDocsSection() {
    return `
      <div class="space-y-4">
        <div class="grid grid-cols-1 xl:grid-cols-2 gap-4">
          ${FIXED_DOCS.map((def) => renderDocCard(def, false)).join('')}
          ${(docsData.custom || []).map((c) => renderDocCard({
            id: c.id,
            title: c.title,
            short: c.title,
            numLabel: 'Document / ID Number',
            numPlaceholder: 'Enter ID number',
            fields: [
              { k: 'name', label: 'Name', placeholder: 'Name on document' },
              { k: 'validity', label: 'Validity / Notes', placeholder: 'Expiry date or notes' }
            ],
            accent: 'slate'
          }, true)).join('')}
        </div>

        <form id="pv-add-custom-form" class="bg-studio-card border border-slate-700 rounded-2xl p-4 space-y-2.5">
          <div class="text-xs font-bold text-white">+ Add Another ID / Document (Voter ID, Emirates ID, Insurance, RC, Visa)</div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <input id="pv-cust-title" type="text" required placeholder="Document name (e.g. Emirates ID)" class="bg-studio-card2 border border-studio-border rounded-xl px-3 py-2 text-white" />
            <input id="pv-cust-num" type="text" placeholder="ID Number (optional)" class="bg-studio-card2 border border-studio-border rounded-xl px-3 py-2 text-white font-mono" />
            <button type="submit" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold">+ Add Encrypted Card</button>
          </div>
        </form>
      </div>`;
  }

  async function hydratePreviews(mount) {
    const boxes = mount.querySelectorAll('.pv-file-preview[data-pv-file-id]');
    for (const box of boxes) {
      const fileId = box.getAttribute('data-pv-file-id');
      if (!fileId) continue;
      const info = await getDecryptedBlobUrl(fileId);
      if (!info) continue;
      if (String(info.type).startsWith('image/')) {
        box.innerHTML = `<img src="${esc(info.url)}" alt="${esc(info.name)}" class="w-full h-full object-contain" />`;
      }
    }
  }

  function render() {
    const mount = document.getElementById('vault-personal-docs-root');
    if (!mount) return;
    const b = vb();
    if (!b || !b.getKey()) {
      mount.innerHTML = '';
      return;
    }

    syncSubTabVisibility();
    const profFilled = profileData && profileData.fullName ? '✓' : '';
    const uploadedFilesCount =
      Object.values(docsData.fixed || {}).reduce((s, d) => s + Object.keys((d && d.files) || {}).length, 0) +
      (docsData.custom || []).reduce((s, d) => s + Object.keys((d && d.files) || {}).length, 0);

    const tabs = [
      { id: 'docs', label: `ID Cards & Uploads (${uploadedFilesCount} files)` },
      { id: 'profile', label: `Personal Details ${profFilled}` },
      { id: 'items', label: 'Passwords & Other Items' }
    ];

    let inner = '';
    if (activeVaultSubTab === 'profile') inner = renderProfileSection();
    else if (activeVaultSubTab === 'docs') inner = renderDocsSection();

    mount.innerHTML = `
      <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
        ${tabs.map((t) => `
          <button type="button" data-pv-tab="${t.id}" class="pv-subtab px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition ${activeVaultSubTab === t.id ? 'bg-slate-100 text-slate-950 border-slate-100' : 'bg-studio-card text-slate-300 border-studio-border hover:text-white'}">${esc(t.label)}</button>
        `).join('')}
      </div>
      ${inner}
    `;

    // Bind events
    mount.querySelectorAll('.pv-subtab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeVaultSubTab = btn.getAttribute('data-pv-tab') || 'docs';
        render();
      });
    });

    // Personal Details events
    mount.querySelector('#pv-prof-edit')?.addEventListener('click', () => { profileEditing = true; render(); });
    mount.querySelector('#pv-prof-cancel')?.addEventListener('click', () => { profileEditing = false; render(); });
    mount.querySelector('#pv-prof-copy')?.addEventListener('click', () => {
      const p = profileData || {};
      const bmi = calcBmi(p.heightCm, p.weightKg);
      const summary = [
        p.fullName && `Name: ${p.fullName}`,
        p.dob && `DOB: ${p.dob}`,
        p.bloodGroup && `Blood Group: ${p.bloodGroup}`,
        (p.heightCm || p.weightKg) && `Height/Weight: ${p.heightCm || '--'} cm / ${p.weightKg || '--'} kg${bmi ? ` (BMI ${bmi.val})` : ''}`,
        p.phone && `Phone: ${p.phone}`,
        (p.emergencyName || p.emergencyPhone) && `Emergency: ${[p.emergencyName, p.emergencyPhone].filter(Boolean).join(' ')}`,
        p.email && `Email: ${p.email}`,
        (p.address || p.city || p.pincode) && `Address: ${[p.address, p.city, p.pincode].filter(Boolean).join(', ')}`,
        p.medicalNote && `Medical Note: ${p.medicalNote}`
      ].filter(Boolean).join('\n');
      if (b && typeof b.copyText === 'function') b.copyText(summary);
    });
    mount.querySelector('#pv-prof-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const obj = {};
      fd.forEach((v, k) => { if (k !== 'showOnHome') obj[k] = String(v || '').trim(); });
      obj.showOnHome = fd.get('showOnHome') === 'on';
      profileData = obj;
      await saveProfileEncrypted();
      if (window.EmergencyIdCard && typeof window.EmergencyIdCard.syncFromVaultProfile === 'function') {
        window.EmergencyIdCard.syncFromVaultProfile(obj, obj.showOnHome);
      }
      profileEditing = false;
      render();
      toast(obj.showOnHome ? 'Saved & synced to Home Emergency ID Card!' : 'Personal details encrypted & saved!', 'ok');
    });

    // Doc card events
    mount.querySelectorAll('.pv-doc-edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-doc-id');
        editingDocId = editingDocId === id ? null : id;
        render();
      });
    });
    mount.querySelectorAll('.pv-num-rev').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-doc-id');
        if (revealedNums.has(id)) revealedNums.delete(id); else revealedNums.add(id);
        render();
      });
    });
    mount.querySelectorAll('.pv-num-copy').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-val') || '';
        if (b && typeof b.copyText === 'function') b.copyText(val);
      });
    });
    mount.querySelectorAll('.pv-doc-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const docId = form.getAttribute('data-doc-id');
        const rec = getDocRecord(docId);
        if (!rec) return;
        const fd = new FormData(form);
        rec.number = String(fd.get('number') || '').trim();
        rec.localPath = String(fd.get('localPath') || '').trim();
        if (!rec.fields) rec.fields = {};
        fd.forEach((v, k) => {
          if (k.startsWith('field_')) rec.fields[k.slice(6)] = String(v || '').trim();
        });
        await saveDocsEncrypted();
        editingDocId = null;
        render();
        toast('Document details encrypted & saved!', 'ok');
      });
    });
    mount.querySelectorAll('.pv-file-input').forEach((inp) => {
      inp.addEventListener('change', async () => {
        const file = inp.files && inp.files[0];
        if (!file) return;
        await handleFileUpload(inp.getAttribute('data-doc-id'), inp.getAttribute('data-side'), file);
      });
    });
    mount.querySelectorAll('.pv-file-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        removeFile(btn.getAttribute('data-doc-id'), btn.getAttribute('data-side'));
      });
    });
    mount.querySelectorAll('[data-pv-view]').forEach((el) => {
      el.addEventListener('click', () => {
        const parts = (el.getAttribute('data-pv-view') || '').split('|');
        openDocViewer(parts[0], parts[1], parts[2] || 'Document');
      });
    });
    mount.querySelectorAll('.pv-custom-del').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const docId = btn.getAttribute('data-doc-id');
        const cust = docsData.custom.find((c) => c.id === docId);
        if (cust && cust.files) {
          for (const side of Object.keys(cust.files)) {
            try { await idbDelete(cust.files[side].fileId); } catch {}
          }
        }
        docsData.custom = docsData.custom.filter((c) => c.id !== docId);
        await saveDocsEncrypted();
        render();
        toast('Document card removed', 'info');
      });
    });
    mount.querySelector('#pv-add-custom-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = (document.getElementById('pv-cust-title')?.value || '').trim();
      const num = (document.getElementById('pv-cust-num')?.value || '').trim();
      if (!title) return;
      const newDoc = { id: 'cust_' + Date.now(), title, number: num, localPath: '', fields: {}, files: {} };
      docsData.custom.push(newDoc);
      await saveDocsEncrypted();
      editingDocId = newDoc.id;
      render();
      toast(`Added encrypted card: ${title}`, 'ok');
    });

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons(); } catch {}
    }

    if (activeVaultSubTab === 'docs') {
      hydratePreviews(mount);
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lightboxState) closeLightbox();
  });

  window.PersonalVaultDocs = {
    onUnlocked: onVaultUnlocked,
    onLocked: onVaultLocked,
    onReset: onVaultReset,
    render,
    setSubTab: (t) => { activeVaultSubTab = t; render(); }
  };
})();
