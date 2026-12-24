/* Studio AI Hub v4.11.0 — Home Emergency Personal ID Card (PIN-Free)
 * Shows essential emergency info (Photo, Name, Blood Group, Phone, Emergency Contact,
 * Email, Address, Height/Weight, Medical Note) directly on the Home screen so
 * responders can view & call in an emergency WITHOUT needing the Vault Master PIN.
 * Private documents (Aadhaar, PAN, DL, Passport) remain strictly encrypted inside Vault.
 */
(function () {
  'use strict';

  const ID_KEY = 'studio_ai_emergency_id_card';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toast(msg, type) {
    if (typeof window.showToast === 'function') window.showToast(msg, type || 'info');
  }

  function loadCard() {
    try {
      const raw = localStorage.getItem(ID_KEY);
      const obj = raw ? JSON.parse(raw) : null;
      return obj && typeof obj === 'object' ? obj : {};
    } catch { return {}; }
  }

  function saveCard(obj) {
    const clean = {
      visible: obj.visible !== false,
      fullName: String(obj.fullName || '').trim(),
      bloodGroup: String(obj.bloodGroup || '').trim(),
      dob: String(obj.dob || '').trim(),
      heightCm: String(obj.heightCm || '').trim(),
      weightKg: String(obj.weightKg || '').trim(),
      phone: String(obj.phone || '').trim(),
      emergencyName: String(obj.emergencyName || '').trim(),
      emergencyPhone: String(obj.emergencyPhone || '').trim(),
      email: String(obj.email || '').trim(),
      address: String(obj.address || '').trim(),
      city: String(obj.city || '').trim(),
      pincode: String(obj.pincode || '').trim(),
      medicalNote: String(obj.medicalNote || '').trim(),
      photo: String(obj.photo || ''),
      updatedAt: new Date().toISOString()
    };
    try {
      localStorage.setItem(ID_KEY, JSON.stringify(clean));
    } catch {
      // If photo pushed quota, retry without photo
      const fallback = Object.assign({}, clean, { photo: '' });
      try { localStorage.setItem(ID_KEY, JSON.stringify(fallback)); } catch {}
      toast('Saved details (photo too large for local storage)', 'warn');
    }
    render();
    return clean;
  }

  function syncFromVaultProfile(profileObj, visible) {
    if (!profileObj || typeof profileObj !== 'object') return;
    const prev = loadCard();
    if (visible === false) {
      saveCard(Object.assign({}, prev, { visible: false }));
      return;
    }
    saveCard({
      visible: true,
      fullName: profileObj.fullName || prev.fullName || '',
      bloodGroup: profileObj.bloodGroup || prev.bloodGroup || '',
      dob: profileObj.dob || prev.dob || '',
      heightCm: profileObj.heightCm || prev.heightCm || '',
      weightKg: profileObj.weightKg || prev.weightKg || '',
      phone: profileObj.phone || prev.phone || '',
      emergencyName: profileObj.emergencyName || prev.emergencyName || '',
      emergencyPhone: profileObj.emergencyPhone || prev.emergencyPhone || '',
      email: profileObj.email || prev.email || '',
      address: profileObj.address || prev.address || '',
      city: profileObj.city || prev.city || '',
      pincode: profileObj.pincode || prev.pincode || '',
      medicalNote: profileObj.medicalNote || prev.medicalNote || '',
      photo: profileObj.photo || prev.photo || ''
    });
  }

  function telHref(num) {
    const clean = String(num || '').replace(/[^\d+]/g, '');
    return clean ? `tel:${clean}` : '';
  }

  function initials(name) {
    const parts = String(name || 'ID').trim().split(/\s+/).filter(Boolean);
    return (parts[0]?.[0] || 'I') + (parts[1]?.[0] || '');
  }

  function compressImageToDataUrl(file, maxSide) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read image'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file'));
        img.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  function renderAvatar(d, sizeCls) {
    if (d.photo && d.photo.startsWith('data:image/')) {
      return `<img src="${esc(d.photo)}" alt="${esc(d.fullName || 'Profile photo')}" class="${sizeCls} rounded-2xl object-cover border-2 border-cyan-400/50 shadow-lg shrink-0 bg-slate-900" />`;
    }
    return `<div class="${sizeCls} rounded-2xl bg-gradient-to-br from-cyan-600/40 to-purple-600/40 border-2 border-cyan-400/40 flex items-center justify-center text-white font-bold text-xl shrink-0 select-none">${esc(initials(d.fullName).toUpperCase())}</div>`;
  }

  function renderHomeCard() {
    const mount = document.getElementById('home-emergency-id-root');
    if (!mount) return;
    const d = loadCard();
    const hasData = !!(d.fullName || d.phone || d.bloodGroup || d.emergencyPhone || d.email || d.address);
    const fullAddr = [d.address, d.city, d.pincode].filter(Boolean).join(', ');
    const phoneLink = telHref(d.phone);
    const emLink = telHref(d.emergencyPhone);

    // Sync compact 4th tile in Home grid
    const tileName = document.getElementById('dash-id-tile-name');
    const tileSub = document.getElementById('dash-id-tile-sub');
    if (tileName) tileName.textContent = d.fullName ? (d.bloodGroup ? `${d.bloodGroup} ID` : 'View ID') : 'Setup ID';
    if (tileSub) tileSub.textContent = d.emergencyPhone || d.phone || 'Emergency Card';

    if (d.visible === false) {
      mount.innerHTML = `
        <div class="rounded-2xl border border-slate-700/80 bg-studio-card/70 px-4 py-3 flex items-center justify-between gap-3 text-xs">
          <div class="text-slate-400">Emergency Personal ID Card is hidden from Home.</div>
          <button type="button" id="eid-btn-edit" class="px-3 py-1.5 rounded-xl bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/35 text-cyan-200 font-semibold shrink-0">Show / Edit ID Card</button>
        </div>`;
      mount.querySelector('#eid-btn-edit')?.addEventListener('click', openEditModal);
      return;
    }

    if (!hasData) {
      mount.innerHTML = `
        <section class="rounded-2xl border-2 border-dashed border-cyan-500/45 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-cyan-950/35 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div class="flex items-center gap-3.5 min-w-0">
            <div class="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-400/40 flex items-center justify-center shrink-0 text-2xl">🪪</div>
            <div class="min-w-0">
              <div class="text-[11px] font-bold uppercase tracking-wider text-rose-300">Emergency Personal ID Card</div>
              <div class="text-sm sm:text-base font-bold text-white mt-0.5">Add your Name, Photo, Blood Group &amp; Emergency Phone</div>
              <p class="text-xs text-slate-400 mt-0.5">അടിയന്തര സമയത്ത് PIN ഇല്ലാതെ തന്നെ മറ്റുള്ളവർക്ക് കാണാനും വിളിക്കാനും കഴിയുന്ന ഐഡി കാർഡ്.</p>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0 flex-wrap">
            <button type="button" id="eid-btn-edit" class="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold whitespace-nowrap">+ Setup Emergency ID</button>
          </div>
        </section>`;
      mount.querySelector('#eid-btn-edit')?.addEventListener('click', openEditModal);
      return;
    }

    mount.innerHTML = `
      <section class="rounded-2xl border-2 border-cyan-500/45 bg-gradient-to-br from-slate-900/98 via-slate-950/95 to-cyan-950/45 overflow-hidden shadow-xl shadow-cyan-950/25">
        <div class="px-4 py-2 bg-gradient-to-r from-rose-700/80 via-rose-600/65 to-slate-900/90 border-b border-rose-500/35 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-white">
            <span>🪪</span>
            <span>Emergency Personal ID Card</span>
          </div>
          <div class="flex items-center gap-1.5">
            ${d.bloodGroup ? `<span class="px-2 py-0.5 rounded-md bg-white text-rose-700 text-[11px] font-extrabold tracking-wide">🩸 ${esc(d.bloodGroup)}</span>` : ''}
            <button type="button" id="eid-btn-full" class="px-2.5 py-1 rounded-lg bg-slate-950/55 hover:bg-slate-950/80 text-[10.5px] font-semibold text-white">Full Screen</button>
            <button type="button" id="eid-btn-edit" class="px-2.5 py-1 rounded-lg bg-slate-950/55 hover:bg-slate-950/80 text-[10.5px] font-semibold text-cyan-200">Edit / Photo</button>
          </div>
        </div>

        <div class="p-4 sm:p-5 flex flex-col sm:flex-row gap-4 items-start sm:items-center">
          <button type="button" id="eid-avatar-btn" title="Tap to change photo" class="shrink-0 group relative cursor-pointer">
            ${renderAvatar(d, 'w-20 h-20 sm:w-24 sm:h-24')}
            <span class="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-slate-950/85 border border-slate-600 text-[9px] font-semibold text-cyan-200 opacity-90">📷</span>
          </button>

          <div class="flex-1 min-w-0 w-full space-y-2.5">
            <div class="flex flex-wrap items-baseline justify-between gap-2">
              <div class="min-w-0">
                <h3 class="text-lg sm:text-xl font-bold text-white leading-tight truncate">${esc(d.fullName || 'Your Name')}</h3>
                <div class="text-[11px] text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 tabular-nums">
                  ${d.heightCm ? `<span>Height: <strong class="text-white">${esc(d.heightCm)} cm</strong></span>` : ''}
                  ${d.weightKg ? `<span>Weight: <strong class="text-white">${esc(d.weightKg)} kg</strong></span>` : ''}
                  ${d.dob ? `<span>DOB: <strong class="text-white">${esc(d.dob)}</strong></span>` : ''}
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              ${d.phone ? `
                <div class="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-[10px] text-slate-400">Phone</div>
                    <div class="font-semibold text-white truncate tabular-nums">${esc(d.phone)}</div>
                  </div>
                  ${phoneLink ? `<a href="${esc(phoneLink)}" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold shrink-0">Call</a>` : ''}
                </div>` : ''}
              ${d.emergencyPhone ? `
                <div class="rounded-xl bg-rose-950/55 border border-rose-500/50 px-3 py-2 flex items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="text-[10px] text-rose-200 font-semibold">Emergency${d.emergencyName ? ' · ' + esc(d.emergencyName) : ''}</div>
                    <div class="font-bold text-white truncate tabular-nums">${esc(d.emergencyPhone)}</div>
                  </div>
                  ${emLink ? `<a href="${esc(emLink)}" class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10.5px] font-bold shrink-0">SOS Call</a>` : ''}
                </div>` : ''}
              ${d.email ? `
                <div class="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 min-w-0">
                  <div class="text-[10px] text-slate-400">Email</div>
                  <a href="mailto:${esc(d.email)}" class="font-semibold text-cyan-300 hover:underline truncate block">${esc(d.email)}</a>
                </div>` : ''}
              ${fullAddr ? `
                <div class="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 sm:col-span-2 lg:col-span-3 min-w-0">
                  <div class="text-[10px] text-slate-400">Address</div>
                  <div class="font-medium text-slate-100 break-words">${esc(fullAddr)}</div>
                </div>` : ''}
            </div>

            ${d.medicalNote ? `
              <div class="rounded-xl border border-amber-400/55 bg-amber-950/40 px-3 py-2 text-[11.5px] text-amber-100 leading-snug">
                <strong class="text-amber-300">⚠ Medical Alert:</strong> ${esc(d.medicalNote)}
              </div>` : ''}
          </div>
        </div>
      </section>`;

    mount.querySelector('#eid-btn-full')?.addEventListener('click', openFullScreen);
    mount.querySelector('#eid-btn-edit')?.addEventListener('click', openEditModal);
    mount.querySelector('#eid-avatar-btn')?.addEventListener('click', openEditModal);
  }

  function openFullScreen() {
    const d = loadCard();
    if (!d.fullName && !d.phone && !d.emergencyPhone) { openEditModal(); return; }
    let modal = document.getElementById('eid-fullscreen-modal');
    if (modal) modal.remove();
    const fullAddr = [d.address, d.city, d.pincode].filter(Boolean).join(', ');
    modal = document.createElement('div');
    modal.id = 'eid-fullscreen-modal';
    modal.className = 'fixed inset-0 z-[95] bg-slate-950/95 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto';
    modal.innerHTML = `
      <div class="w-full max-w-md rounded-3xl border-2 border-rose-500/70 bg-slate-900 overflow-hidden shadow-2xl">
        <div class="bg-rose-600 px-5 py-3 flex items-center justify-between gap-2 text-white">
          <div class="font-extrabold text-sm tracking-wide uppercase">🪪 Emergency Personal ID</div>
          <button type="button" id="eid-fs-close" class="px-2.5 py-1 rounded-lg bg-black/25 hover:bg-black/40 text-xs font-bold">Close ✕</button>
        </div>
        <div class="p-5 space-y-4">
          <div class="flex items-center gap-4">
            ${renderAvatar(d, 'w-24 h-24')}
            <div class="min-w-0">
              <div class="text-xl font-bold text-white leading-tight">${esc(d.fullName || 'Name')}</div>
              ${d.bloodGroup ? `<div class="inline-block mt-2 px-3 py-1 rounded-lg bg-rose-600 text-white text-sm font-extrabold">🩸 Blood Group: ${esc(d.bloodGroup)}</div>` : ''}
              ${(d.heightCm || d.weightKg) ? `<div class="text-xs text-slate-300 mt-1.5 tabular-nums">${d.heightCm ? d.heightCm + ' cm' : ''} ${d.weightKg ? '· ' + d.weightKg + ' kg' : ''}</div>` : ''}
            </div>
          </div>

          ${d.emergencyPhone ? `
            <a href="${esc(telHref(d.emergencyPhone))}" class="w-full py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-center text-sm block shadow-lg">
              📞 CALL EMERGENCY${d.emergencyName ? ': ' + esc(d.emergencyName) : ''} (${esc(d.emergencyPhone)})
            </a>` : ''}

          ${d.phone ? `
            <a href="${esc(telHref(d.phone))}" class="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-center text-sm block">
              📱 Call Phone: ${esc(d.phone)}
            </a>` : ''}

          <div class="space-y-2 text-xs">
            ${d.email ? `<div class="rounded-xl bg-slate-950/70 border border-slate-800 p-3"><div class="text-slate-400">Email</div><div class="text-cyan-300 font-semibold mt-0.5 break-all">${esc(d.email)}</div></div>` : ''}
            ${fullAddr ? `<div class="rounded-xl bg-slate-950/70 border border-slate-800 p-3"><div class="text-slate-400">Address</div><div class="text-white font-medium mt-0.5">${esc(fullAddr)}</div></div>` : ''}
            ${d.medicalNote ? `<div class="rounded-xl bg-amber-950/60 border border-amber-400/60 p-3"><div class="text-amber-300 font-bold">⚠ Medical / Allergy Alert</div><div class="text-amber-50 font-semibold mt-0.5">${esc(d.medicalNote)}</div></div>` : ''}
          </div>
          <div class="text-[11px] text-slate-400 text-center">No PIN needed for emergency viewing · Aadhaar / PAN / Passport stay locked inside Vault.</div>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    modal.querySelector('#eid-fs-close')?.addEventListener('click', () => modal.remove());
  }

  function openEditModal() {
    const d = loadCard();
    let pendingPhoto = d.photo || '';
    let modal = document.getElementById('eid-edit-modal');
    if (modal) modal.remove();
    modal = document.createElement('div');
    modal.id = 'eid-edit-modal';
    modal.className = 'fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4';
    modal.innerHTML = `
      <div class="bg-studio-card border border-cyan-500/35 rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
        <div class="flex items-start justify-between gap-2">
          <div>
            <h3 class="text-base font-bold text-white">🪪 Edit Emergency Personal ID Card</h3>
            <p class="text-[11px] text-slate-400 mt-0.5">ഹോം പേജിൽ എല്ലാവർക്കും (PIN ഇല്ലാതെ) എമർജൻസിയിൽ കാണാൻ കഴിയുന്ന വിവരങ്ങൾ.</p>
          </div>
          <button type="button" id="eid-ed-close" class="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800">✕</button>
        </div>

        <form id="eid-ed-form" class="space-y-3 text-xs">
          <div class="flex items-center gap-4 rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
            <div id="eid-ed-photo-preview">${renderAvatar(Object.assign({}, d, { photo: pendingPhoto }), 'w-16 h-16')}</div>
            <div class="space-y-1.5 flex-1">
              <div class="font-semibold text-white">Profile Photo (ഫോട്ടോ)</div>
              <div class="flex items-center gap-2 flex-wrap">
                <label class="cursor-pointer px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold">
                  Upload Photo
                  <input id="eid-photo-input" type="file" accept="image/*" class="hidden" />
                </label>
                <button type="button" id="eid-photo-clear" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold">Remove</button>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label class="space-y-1 text-slate-300">Full Name (പേര്) *
              <input name="fullName" type="text" required value="${esc(d.fullName || '')}" placeholder="Muhammed Rafi C.K" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300">Blood Group (ബ്ലഡ് ഗ്രൂപ്പ്)
              <select name="bloodGroup" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white">
                ${['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => `<option value="${bg}" ${d.bloodGroup === bg ? 'selected' : ''}>${bg || 'Select'}</option>`).join('')}
              </select>
            </label>
            <label class="space-y-1 text-slate-300">Phone Number (ഫോൺ)
              <input name="phone" type="tel" value="${esc(d.phone || '')}" placeholder="+91 98XXXXXXXX" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300">Email ID
              <input name="email" type="email" value="${esc(d.email || '')}" placeholder="name@email.com" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300">Emergency Contact Name
              <input name="emergencyName" type="text" value="${esc(d.emergencyName || '')}" placeholder="Family member name" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300">Emergency Phone (SOS)
              <input name="emergencyPhone" type="tel" value="${esc(d.emergencyPhone || '')}" placeholder="+91 XXXXXXXXXX" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300">Height (cm)
              <input name="heightCm" type="number" step="0.5" value="${esc(d.heightCm || '')}" placeholder="172" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300">Weight (kg)
              <input name="weightKg" type="number" step="0.1" value="${esc(d.weightKg || '')}" placeholder="72" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300 sm:col-span-2">Address (അഡ്രസ്സ്)
              <input name="address" type="text" value="${esc(d.address || '')}" placeholder="House Name, Street, Post" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300">City / District
              <input name="city" type="text" value="${esc(d.city || '')}" placeholder="Malappuram" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300">PIN Code
              <input name="pincode" type="text" value="${esc(d.pincode || '')}" placeholder="676121" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
            <label class="space-y-1 text-slate-300 sm:col-span-2">Medical / Allergy Alert (optional)
              <input name="medicalNote" type="text" value="${esc(d.medicalNote || '')}" placeholder="e.g. Post-PCI RCA stent, allergies, regular meds" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white" />
            </label>
          </div>

          <label class="flex items-center gap-2 text-slate-300 pt-1 cursor-pointer">
            <input name="visible" type="checkbox" class="accent-emerald-500" ${d.visible !== false ? 'checked' : ''} />
            <span>Show this ID Card on Home screen (PIN ഇല്ലാതെ എമർജൻസിയിൽ കാണാം)</span>
          </label>

          <div class="flex items-center justify-end gap-2 pt-2">
            <button type="button" id="eid-ed-cancel" class="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold">Cancel</button>
            <button type="submit" class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">Save ID Card</button>
          </div>
        </form>
      </div>`;
    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    modal.querySelector('#eid-ed-close')?.addEventListener('click', () => modal.remove());
    modal.querySelector('#eid-ed-cancel')?.addEventListener('click', () => modal.remove());
    modal.querySelector('#eid-photo-input')?.addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        pendingPhoto = await compressImageToDataUrl(f, 320);
        const prev = modal.querySelector('#eid-ed-photo-preview');
        if (prev) prev.innerHTML = renderAvatar(Object.assign({}, d, { photo: pendingPhoto }), 'w-16 h-16');
      } catch {
        toast('Could not load photo', 'warn');
      }
    });
    modal.querySelector('#eid-photo-clear')?.addEventListener('click', () => {
      pendingPhoto = '';
      const prev = modal.querySelector('#eid-ed-photo-preview');
      if (prev) prev.innerHTML = renderAvatar(Object.assign({}, d, { photo: '' }), 'w-16 h-16');
    });
    modal.querySelector('#eid-ed-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      saveCard({
        visible: fd.get('visible') === 'on',
        fullName: fd.get('fullName'),
        bloodGroup: fd.get('bloodGroup'),
        dob: d.dob || '',
        phone: fd.get('phone'),
        email: fd.get('email'),
        emergencyName: fd.get('emergencyName'),
        emergencyPhone: fd.get('emergencyPhone'),
        heightCm: fd.get('heightCm'),
        weightKg: fd.get('weightKg'),
        address: fd.get('address'),
        city: fd.get('city'),
        pincode: fd.get('pincode'),
        medicalNote: fd.get('medicalNote'),
        photo: pendingPhoto
      });
      modal.remove();
      toast('Emergency Personal ID Card saved on Home!', 'ok');
    });
  }

  function render() {
    renderHomeCard();
  }

  function init() {
    render();
    document.getElementById('btn-dash-id-tile')?.addEventListener('click', openFullScreen);
    window.addEventListener('studio-tab-changed', (ev) => {
      if (ev && ev.detail && ev.detail.tab === 'dashboard') render();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.getElementById('eid-fullscreen-modal')?.remove();
        document.getElementById('eid-edit-modal')?.remove();
      }
    });
  }

  window.EmergencyIdCard = {
    render,
    openFullScreen,
    openEditModal,
    syncFromVaultProfile,
    loadCard
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
