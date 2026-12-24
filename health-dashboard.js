/* Studio AI Hub v4.10.0 — Health-Only Medical Report & WHOOP Bluetooth HR/Strain
 * Contains ONLY health features (no network/system/PC tools).
 * Red boxes = Heavy Risk · Amber = Watch · Green boxes = Safe / Normal.
 * Non-diagnostic summary — always confirm treatment changes with cardiologist.
 */
(function () {
  'use strict';

  const PATIENT = {
    name: 'Muhammed Rafi Cherukunnath Ahammedkutty',
    shortName: 'Rafi C.K',
    ageGender: '40 Y / Male',
    mrNo: 'US5100000285118',
    tmtId: '24026234',
    labId: 'ARD168446',
    maxHrDefault: 180 // Predicted MHR from 27 Nov 2026 TMT report
  };

  const DOCTORS = [
    { name: 'Dr. Neoman Hamza MK', qual: 'MBBS, MD (MED), FSCAL, DM (Cardiology)', hospital: 'Metro Malabar Cardiac Centre LLP, Manjeri', date: 'Nov 2026', role: 'Blood Test, TMT & Active Rx' },
    { name: 'Dr. Atif Ur Rahman Khan Mumtaz', qual: 'Specialist Cardiology · SHA Lic: HPL008583', hospital: 'NMC Medical Centre Ltd, Sharjah, UAE', date: '31 Jul 2026', role: 'Cardiology Report, ECG & ECHO' },
    { name: 'Dr. Nigil Cletus', qual: 'OP No: 1280124', hospital: 'IGECH Hospital, Kochi', date: '05 Jan 2026', role: 'Previous Prescription' }
  ];

  // Active Medications — Nov 2026 (Dr. Neoman MK)
  const ACTIVE_MEDS = [
    {
      id: 'clopilet-a',
      name: 'Tab Clopilet A (75/150)',
      generic: 'Clopidogrel 75 mg + Aspirin 150 mg',
      timeBadge: 'Morning · 1-0-0 (രാവിലെ)',
      slot: 'morning',
      ml: 'സ്റ്റെന്റിന്റെ സുരക്ഷയ്ക്കും രക്തം കട്ടപിടിക്കാതിരിക്കാനും (ഭക്ഷണശേഷം).',
      en: 'Dual antiplatelet — protects the RCA stent & prevents clots'
    },
    {
      id: 'concor-25',
      name: 'Tab Concor (2.5)',
      generic: 'Bisoprolol 2.5 mg',
      timeBadge: 'Morning · 1-0-0 (രാവിലെ)',
      slot: 'morning',
      ml: 'ഹൃദയമിടിപ്പും രക്തസമ്മർദ്ദവും (BP) നിയന്ത്രിക്കാൻ.',
      en: 'Beta-blocker — keeps heart rate & blood pressure steady'
    },
    {
      id: 'roseday-f',
      name: 'Tab Roseday F (20)',
      generic: 'Rosuvastatin 20 mg + Fenofibrate',
      timeBadge: 'Night · 0-0-1 (രാത്രി)',
      slot: 'night',
      ml: 'കൊളസ്ട്രോളും ട്രൈഗ്ലിസറൈഡും കുറയ്ക്കാൻ, HDL മെച്ചപ്പെടുത്താൻ.',
      en: 'Dual lipid therapy — lowers LDL & TG, supports HDL'
    }
  ];

  // Previous Prescription — 05 Jan 2026 (Dr. Nigil Cletus)
  const PREV_MEDS = [
    { name: 'Clopilet A 150 mg Caps', dose: '0-1-0', qty: '60 days', note: 'Now taken as Clopilet A (75/150) 1-0-0 in the morning.' },
    { name: 'Itor 40 mg Tab', dose: '0-0-1', qty: '60 days', note: 'Atorvastatin 40 mg — switched to Roseday F (20) to target TG 214 & HDL 28.' },
    { name: 'Concor T 2.5 mg Tab', dose: '1-0-0', qty: '60 days', note: 'Fallback note: T. Telma 40 mg (1-0-0) + T. Concor 2.5 mg (1-0-0) × 60 days.' }
  ];

  // Blood Test Values — 25 Nov 2026, Neethi Lab Tirur (ARD168446)
  // st: 'risk' = Heavy Risk RED box · 'watch' = Amber Watch · 'safe' = SAFE GREEN box
  const LAB_GROUPS = [
    {
      title: 'Cholesterol & Lipid Profile (കൊളസ്ട്രോൾ)',
      sub: 'Neethi Lab Tirur · ARD168446 · 25 Nov 2026',
      items: [
        { name: 'Triglycerides', val: 214.0, unit: 'mg/dL', ref: '50 – 165', min: 0, max: 300, nLo: 50, nHi: 165, st: 'risk', lbl: 'HEAVY RISK · High ↑', ml: 'കൂടുതലാണ് — എണ്ണ, മധുരം കുറയ്ക്കുക, ദിവസേന നടക്കുക.' },
        { name: 'HDL (Good Cholesterol)', val: 28.0, unit: 'mg/dL', ref: '> 55 Optimal · < 35 Risk', min: 0, max: 80, nLo: 40, nHi: 80, st: 'risk', lbl: 'HEAVY RISK · Low ↓', ml: 'നല്ല കൊളസ്ട്രോൾ വളരെ കുറവാണ് — വ്യായാമം HDL കൂട്ടും.' },
        { name: 'VLDL Cholesterol', val: 42.8, unit: 'mg/dL', ref: '12 – 40', min: 0, max: 65, nLo: 12, nHi: 40, st: 'risk', lbl: 'HIGH · Above Ref ↑', ml: 'പരിധിക്ക് മുകളിലാണ് (ട്രൈഗ്ലിസറൈഡിനോട് ചേർന്നത്).' },
        { name: 'Total Chol / HDL Ratio', val: 5.3, unit: '', ref: '< 4.0 Normal · > 6 High Risk', min: 1, max: 8, nLo: 1, nHi: 4.0, st: 'watch', lbl: 'WATCH · Elevated', ml: 'HDL 28 ആയതിനാലാണ് അനുപാതം 5.3 ആയി ഉയർന്നത്.' },
        { name: 'LDL (Bad Cholesterol)', val: 78.2, unit: 'mg/dL', ref: '< 130 General', min: 0, max: 180, nLo: 0, nHi: 130, st: 'safe', lbl: 'SAFE · Normal', ml: 'സാധാരണ പരിധിയിൽ സേഫ് (Post-PCI ടാർഗറ്റ് <55–70 ഡോക്ടറോട് ചോദിക്കാം).' },
        { name: 'Total Cholesterol', val: 149.0, unit: 'mg/dL', ref: '< 200 Desirable', min: 80, max: 260, nLo: 80, nHi: 200, st: 'safe', lbl: 'SAFE · Normal', ml: 'മികച്ച സാധാരണ നിലയിലാണ്.' },
        { name: 'LDL / HDL Ratio', val: 2.8, unit: '', ref: '2.5 – 3.5', min: 1, max: 6, nLo: 2.5, nHi: 3.5, st: 'safe', lbl: 'SAFE · Normal', ml: 'സാധാരണ പരിധിയിലാണ്.' }
      ]
    },
    {
      title: 'Blood Sugar, Blood & Inflammation (ഷുഗർ & രക്തം)',
      sub: '25 Nov 2026',
      items: [
        { name: 'Fasting Blood Sugar (FBS)', val: 97.0, unit: 'mg/dL', ref: '70 – 110', min: 50, max: 150, nLo: 70, nHi: 110, st: 'safe', lbl: 'SAFE · Normal', ml: 'ഫാസ്റ്റിംഗ് ഷുഗർ സേഫ്, നല്ല നിലയിലാണ്.' },
        { name: 'Haemoglobin (Hb)', val: 14.5, unit: 'g/dL', ref: '12.5 – 18.5', min: 10, max: 20, nLo: 12.5, nHi: 18.5, st: 'safe', lbl: 'SAFE · Normal', ml: 'രക്തത്തിലെ ഹീമോഗ്ലോബിൻ മികച്ച നിലയിലാണ്.' },
        { name: 'CRP (Turbidimetry)', val: 2.5, unit: 'mg/L', ref: 'Up to 6.0', min: 0, max: 10, nLo: 0, nHi: 6.0, st: 'safe', lbl: 'SAFE · Normal', ml: 'വീക്ക സൂചകം സാധാരണ നിലയിലാണ്.' },
        { name: 'ESR', val: 8, unit: 'mm/hr', ref: '< 20', min: 0, max: 35, nLo: 0, nHi: 20, st: 'safe', lbl: 'SAFE · Normal', ml: 'സാധാരണ പരിധിയിലാണ്.' }
      ]
    },
    {
      title: 'Kidney Function & Electrolytes (വൃക്ക & ഇലക്ട്രോലൈറ്റ്)',
      sub: '25 Nov 2026',
      items: [
        { name: 'Potassium (K⁺)', val: 5.4, unit: 'mEq/L', ref: '3.5 – 5.6', min: 2.8, max: 6.2, nLo: 3.5, nHi: 5.6, st: 'watch', lbl: 'WATCH · High-Normal', ml: 'പരിധിക്കുള്ളിലാണെങ്കിലും മുകളിലെ അതിരിനടുത്ത് (5.6) — അടുത്ത ടെസ്റ്റിൽ ശ്രദ്ധിക്കുക.' },
        { name: 'Sodium (Na⁺)', val: 144.0, unit: 'mEq/L', ref: '135 – 150', min: 125, max: 158, nLo: 135, nHi: 150, st: 'safe', lbl: 'SAFE · Normal', ml: 'സാധാരണ നിലയിലാണ്.' },
        { name: 'Serum Creatinine', val: 1.1, unit: 'mg/dL', ref: '0.7 – 1.4', min: 0.4, max: 2.0, nLo: 0.7, nHi: 1.4, st: 'safe', lbl: 'SAFE · Normal', ml: 'വൃക്കയുടെ പ്രവർത്തനം സേഫ് നിലയിലാണ്.' },
        { name: 'Blood Urea', val: 20.0, unit: 'mg/dL', ref: '10 – 45', min: 0, max: 60, nLo: 10, nHi: 45, st: 'safe', lbl: 'SAFE · Normal', ml: 'സാധാരണ നിലയിലാണ്.' },
        { name: 'BUN', val: 9.3, unit: 'mg/dL', ref: '6 – 20', min: 0, max: 28, nLo: 6, nHi: 20, st: 'safe', lbl: 'SAFE · Normal', ml: 'സാധാരണ നിലയിലാണ്.' },
        { name: 'Serum Uric Acid', val: 5.4, unit: 'mg/dL', ref: '3.7 – 7.0', min: 2, max: 9, nLo: 3.7, nHi: 7.0, st: 'safe', lbl: 'SAFE · Normal', ml: 'സാധാരണ നിലയിലാണ്.' }
      ]
    }
  ];

  // TMT / Exercise ECG Stress Test — 27 Nov 2026 (Metro Malabar Cardiac Centre, Manjeri)
  const TMT_META = {
    facility: 'METRO MALABAR CARDIAC CENTRE Manjeri',
    patient: 'RAFI C.K (40 Y / M)',
    date: '27-11-2026',
    id: '24026234',
    protocol: 'Bruce',
    exerciseTime: '0:10:28',
    predictedMhr: 180,
    targetHr: 153,
    achievedMaxHr: 161,
    achievedPct: '89%',
    restHr: 77,
    restBp: '130/90',
    maxSbp: 180,
    maxBpHr: 28980,
    maxMets: 11.8,
    doctor: 'DR. NEOMAN M K (MBBS, MD(MED), DM (Cardiology))',
    device: 'Schiller Spandan CS 10 Version:6.0.1',
    note: '(Summary Report edited)'
  };

  const TMT_INTERPRETATION = [
    'NORMAL HR & BP RESPONSE',
    'NO ANGINA, ARRYTHMIA',
    'GOOD EFFORT TOLERANCE',
    'THR ACHIEVED',
    'NO ST-T CHANGES NOTED DURING STUDY',
    'TEST IS NEGATIVE FOR EXERCISE INDUCED ISCHEMIA AT ACHIEVED METS'
  ];

  const TMT_SCANS = [
    {
      src: '/assets/aistudio/IMG_9435_532c6ff5.jpeg',
      title: 'TMT Test Details & Protocol Table',
      caption: 'Sheet 1 · Bruce protocol stages, Speed, Grade, HR, BP, RPP, Max ST & ST Slope'
    },
    {
      src: '/assets/aistudio/IMG_9434_d5c31b75.jpeg',
      title: 'TMT Exercise Trend & Interpretation',
      caption: 'Sheet 2 · Exercise Trend graph, interpretation bullets & cardiologist signature'
    }
  ];

  const TMT_STAGES = [
    { label: 'Supine', short: 'Sup', time: '00:30', mets: 1.0, speed: 0, grade: 0, hr: 77, sbp: 130, dbp: 90, rpp: 10010, st: '2.48 V2', slope: '3.61 V2' },
    { label: 'PreTest', short: 'Pre', time: '00:18', mets: 1.0, speed: 1.6, grade: 0, hr: 75, sbp: 130, dbp: 90, rpp: 9750, st: '2.65 V2', slope: '3.82 V2' },
    { label: 'Stage 1', short: 'S1', time: '03:00', mets: 4.7, speed: 2.7, grade: 10, hr: 100, sbp: 130, dbp: 90, rpp: 13000, st: '2.48 V2', slope: '3.4 V2' },
    { label: 'Stage 2', short: 'S2', time: '03:00', mets: 7.0, speed: 4, grade: 12, hr: 119, sbp: 140, dbp: 90, rpp: 16660, st: '2.83 V2', slope: '3.61 V2' },
    { label: 'Stage 3', short: 'S3', time: '03:00', mets: 10.1, speed: 5.5, grade: 14, hr: 139, sbp: 150, dbp: 90, rpp: 20850, st: '2.3 V2', slope: '2.97 V2' },
    { label: 'Peak Exercise', short: 'Peak', time: '01:28', mets: 11.8, speed: 6.8, grade: 16, hr: 161, sbp: 150, dbp: 90, rpp: 24150, st: '1.95 V4', slope: '1.91 I' },
    { label: 'Recovery 1', short: 'R1', time: '02:00', mets: 1.0, speed: 0, grade: 0, hr: 103, sbp: 180, dbp: 90, rpp: 18540, st: '4.25 V2', slope: '5.73 V2' },
    { label: 'Recovery 2', short: 'R2', time: '02:00', mets: 1.0, speed: 0, grade: 0, hr: 94, sbp: 170, dbp: 90, rpp: 15980, st: '3.01 V2', slope: '4.03 V2' },
    { label: 'Recovery 3', short: 'R3', time: '02:00', mets: 1.0, speed: 0, grade: 0, hr: 91, sbp: 160, dbp: 90, rpp: 14560, st: '3.01 V2', slope: '4.25 V2' }
  ];

  // ECHO — 31 Jul 2026
  const ECHO_ROWS = [
    { p: 'LVIDd', v: '4.55 cm', r: '< 5.6 cm', st: 'safe', lbl: 'SAFE' },
    { p: 'LVIDs', v: '2.72 cm', r: '—', st: 'safe', lbl: 'SAFE' },
    { p: 'IVSd (Septal Wall)', v: '1.18 cm', r: '< 1.1 cm', st: 'watch', lbl: 'WATCH' },
    { p: 'LVPWd (Posterior Wall)', v: '1.09 cm', r: '< 1.1 cm', st: 'watch', lbl: 'WATCH' },
    { p: 'Aortic Root', v: '2.98 cm', r: '—', st: 'safe', lbl: 'SAFE' },
    { p: 'LA Size', v: '3.65 cm', r: '< 4.0 cm', st: 'safe', lbl: 'SAFE' },
    { p: 'RV / RA Size', v: '3.09 / 3.09 cm', r: '< 4.2 / 4.1', st: 'safe', lbl: 'SAFE' },
    { p: "Mitral E/A · E/E'", v: '1.19 · 9.20', r: 'Normal', st: 'safe', lbl: 'SAFE' },
    { p: 'Aortic Vmax / Max PG', v: '1.19 m/s · 5.66', r: 'Normal', st: 'safe', lbl: 'SAFE' },
    { p: 'Valves · RVSP', v: 'Trace MR/TR · 25', r: 'Normal', st: 'safe', lbl: 'SAFE' }
  ];

  const LIFE_KEY = 'studio_ai_health_life_updates_v1';
  let activeSection = 'overview';
  let tmtIdx = 5;
  let prevRxOpen = false;
  let tmtLightboxIdx = null;
  let tmtLightboxZoom = false;

  // --- Shared WHOOP / Standard BLE Heart Rate & Live Strain State ---
  let bleDevice = null;
  let bleChar = null;
  let bleConnected = false;
  let strainActive = false;
  let lastHrTs = 0;
  let strainTimer = null;

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function strainKey() { return `maya_bt_strain_${todayStr()}`; }
  function loadStrainState() {
    try {
      const s = JSON.parse(localStorage.getItem(strainKey()) || '{}');
      return { trimp: Number(s.trimp) || 0, seconds: Number(s.seconds) || 0, peakHr: Number(s.peakHr) || 0, avgHrSum: Number(s.avgHrSum) || 0, samples: Number(s.samples) || 0 };
    } catch { return { trimp: 0, seconds: 0, peakHr: 0, avgHrSum: 0, samples: 0 }; }
  }
  let strainState = loadStrainState();
  function saveStrainState() {
    try { localStorage.setItem(strainKey(), JSON.stringify(strainState)); } catch {}
  }
  function computeStrainScore(trimp) {
    // Logarithmic 0–21 cardiovascular strain curve driven by live HR TRIMP accumulation
    if (!Number.isFinite(trimp) || trimp <= 0) return 0;
    return Math.min(21, Math.round(21 * (1 - Math.exp(-trimp / 45)) * 10) / 10);
  }
  function fmtDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function updateStrainUi() {
    const score = computeStrainScore(strainState.trimp);
    const sVal = document.getElementById('bt-strain-val');
    const sTime = document.getElementById('bt-strain-time');
    const sPeak = document.getElementById('bt-strain-peak');
    const sBar = document.getElementById('bt-strain-bar');
    const sBtn = document.getElementById('btn-strain-connect');
    const hrBtn = document.getElementById('btn-hr-connect');
    if (sVal) sVal.textContent = score.toFixed(1);
    if (sTime) sTime.textContent = fmtDuration(strainState.seconds);
    if (sPeak) sPeak.textContent = strainState.peakHr ? `${strainState.peakHr} bpm` : '--';
    if (sBar) sBar.style.width = `${Math.min(100, (score / 21) * 100).toFixed(1)}%`;
    if (hrBtn) {
      hrBtn.textContent = bleConnected ? 'Disconnect HR (BLE)' : 'Live Heart Rate (WHOOP BT)';
      hrBtn.className = bleConnected
        ? 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition whitespace-nowrap'
        : 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition whitespace-nowrap';
    }
    if (sBtn) {
      sBtn.textContent = strainActive ? 'Stop Live Strain' : 'Live Strain (WHOOP BT)';
      sBtn.className = strainActive
        ? 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition whitespace-nowrap'
        : 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition whitespace-nowrap';
    }
  }

  function setBtStatus(msg) {
    const el = document.getElementById('hr-status-txt');
    if (el) el.textContent = msg;
  }

  function onHrNotification(ev) {
    const dv = ev.target.value;
    const flags = dv.getUint8(0);
    const bpm = (flags & 1) ? dv.getUint16(1, true) : dv.getUint8(1);
    const bpmEl = document.getElementById('hr-bpm-val');
    const zoneEl = document.getElementById('hr-zone-badge');
    const maxHr = Number(document.getElementById('hr-max-input')?.value || PATIENT.maxHrDefault);
    if (bpmEl) bpmEl.textContent = String(bpm);
    const pctHr = bpm / maxHr;
    const z = pctHr < 0.5 ? 0 : pctHr < 0.6 ? 1 : pctHr < 0.7 ? 2 : pctHr < 0.8 ? 3 : pctHr < 0.9 ? 4 : 5;
    if (zoneEl) zoneEl.textContent = `Zone ${z}`;

    const now = Date.now();
    if (strainActive) {
      const dtSec = lastHrTs ? Math.min(10, Math.max(0.5, (now - lastHrTs) / 1000)) : 1;
      const dtMin = dtSec / 60;
      const restHr = 77;
      const hrReserve = Math.max(0.05, Math.min(1.05, (bpm - restHr) / Math.max(40, maxHr - restHr)));
      // Banister TRIMP increment for male (0.64 * e^(1.92 * HRr))
      const dTrimp = dtMin * hrReserve * 0.64 * Math.exp(1.92 * hrReserve);
      strainState.trimp += dTrimp;
      strainState.seconds += dtSec;
      strainState.avgHrSum += bpm;
      strainState.samples += 1;
      if (bpm > strainState.peakHr) strainState.peakHr = bpm;
      saveStrainState();
      updateStrainUi();
    }
    lastHrTs = now;
  }

  function disconnectBle() {
    strainActive = false;
    bleConnected = false;
    lastHrTs = 0;
    if (strainTimer) { clearInterval(strainTimer); strainTimer = null; }
    try { if (bleChar) bleChar.removeEventListener('characteristicvaluechanged', onHrNotification); } catch {}
    try { if (bleDevice && bleDevice.gatt && bleDevice.gatt.connected) bleDevice.gatt.disconnect(); } catch {}
    bleChar = null;
    bleDevice = null;
    setBtStatus('Bluetooth disconnected. Enable Heart Rate Broadcast in WHOOP app.');
    updateStrainUi();
  }

  async function ensureBleConnected() {
    if (bleConnected && bleChar) return true;
    if (!navigator.bluetooth) {
      setBtStatus('Web Bluetooth not supported here — open in Chrome or Edge on Android / PC.');
      return false;
    }
    setBtStatus('Searching for WHOOP / Bluetooth HR sensor...');
    try {
      const dev = await navigator.bluetooth.requestDevice({
        filters: [{ services: ['heart_rate'] }],
        optionalServices: ['battery_service']
      });
      dev.addEventListener('gattserverdisconnected', () => {
        bleConnected = false;
        strainActive = false;
        if (strainTimer) { clearInterval(strainTimer); strainTimer = null; }
        setBtStatus('Sensor disconnected.');
        updateStrainUi();
      });
      const server = await dev.gatt.connect();
      const svc = await server.getPrimaryService('heart_rate');
      const ch = await svc.getCharacteristic('heart_rate_measurement');
      await ch.startNotifications();
      ch.addEventListener('characteristicvaluechanged', onHrNotification);
      bleDevice = dev;
      bleChar = ch;
      bleConnected = true;
      lastHrTs = Date.now();
      setBtStatus(`Connected: ${dev.name || 'WHOOP / BLE Sensor'}`);
      updateStrainUi();
      return true;
    } catch (err) {
      setBtStatus(`Bluetooth: ${err?.message || 'Cancelled'}`);
      return false;
    }
  }

  function startStrainTimer() {
    if (strainTimer) clearInterval(strainTimer);
    strainTimer = setInterval(() => {
      if (strainActive) updateStrainUi();
    }, 1000);
  }

  // --- Medical Report Storage & Helpers ---
  function medKey() { return `maya_health_medlog_${todayStr()}`; }
  function loadMedLog() {
    try { return JSON.parse(localStorage.getItem(medKey()) || '{}') || {}; } catch { return {}; }
  }
  function saveMedLog(o) {
    try { localStorage.setItem(medKey(), JSON.stringify(o)); } catch {}
  }
  function loadLifeLogs() {
    try {
      const arr = JSON.parse(localStorage.getItem(LIFE_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }
  function saveLifeLogs(arr) {
    try { localStorage.setItem(LIFE_KEY, JSON.stringify(arr.slice(0, 12))); } catch {}
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function pct(v, min, max) {
    return max <= min ? 0 : Math.max(2, Math.min(98, ((v - min) / (max - min)) * 100));
  }

  // Risk (RED) vs Watch (AMBER) vs Safe (GREEN) box styles
  function boxStyle(st) {
    if (st === 'risk') {
      return {
        card: 'border-2 border-red-500/80 bg-red-950/55 shadow-[0_0_20px_rgba(239,68,68,0.14)]',
        label: 'text-red-300',
        val: 'text-red-100',
        dot: 'bg-red-400'
      };
    }
    if (st === 'watch') {
      return {
        card: 'border border-amber-400/60 bg-amber-950/40',
        label: 'text-amber-300',
        val: 'text-amber-100',
        dot: 'bg-amber-300'
      };
    }
    return {
      card: 'border-2 border-emerald-500/65 bg-emerald-950/45 shadow-[0_0_16px_rgba(16,185,129,0.10)]',
      label: 'text-emerald-300',
      val: 'text-white',
      dot: 'bg-emerald-400'
    };
  }

  function injectStyles() {
    if (document.getElementById('hd-print-style')) return;
    const s = document.createElement('style');
    s.id = 'hd-print-style';
    s.textContent = `
      @media print {
        body * { visibility: hidden !important; }
        #health-hub-print-area, #health-hub-print-area * { visibility: visible !important; }
        #health-hub-print-area { position: absolute !important; left: 0; top: 0; width: 100%; padding: 16px; background: #fff !important; color: #0f172a !important; }
        #health-hub-print-area .hd-no-print { display: none !important; }
        #health-hub-print-area * { background: #fff !important; color: #0f172a !important; border-color: #cbd5e1 !important; box-shadow: none !important; }
      }
      .hd-scroll-hide::-webkit-scrollbar { display: none; }
      .hd-scroll-hide { scrollbar-width: none; }
    `;
    document.head.appendChild(s);
  }

  function renderEfRing(val) {
    const r = 42, c = 2 * Math.PI * r, off = c * (1 - val / 100);
    return `
      <div class="relative w-24 h-24 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 100 100" class="w-full h-full -rotate-90" aria-label="EF ${val} percent">
          <circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(16,185,129,0.2)" stroke-width="8" />
          <circle cx="50" cy="50" r="${r}" fill="none" stroke="#10b981" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" />
        </svg>
        <div class="absolute inset-0 flex flex-col items-center justify-center leading-tight">
          <span class="text-xl font-bold text-white tabular-nums">${val}%</span>
          <span class="text-[10px] font-semibold text-emerald-300">SAFE</span>
        </div>
      </div>`;
  }

  function renderTmtChart() {
    const w = 640, h = 215, pL = 42, pR = 18, pT = 18, pB = 30;
    const iW = w - pL - pR, iH = h - pT - pB;
    const xAt = (i) => pL + (i / (TMT_STAGES.length - 1)) * iW;
    const yAt = (v) => pT + iH - ((v - 50) / 150) * iH;
    const hrPts = TMT_STAGES.map((s, i) => `${xAt(i).toFixed(1)},${yAt(s.hr).toFixed(1)}`).join(' ');
    const bpPts = TMT_STAGES.map((s, i) => `${xAt(i).toFixed(1)},${yAt(s.sbp).toFixed(1)}`).join(' ');
    const cur = TMT_STAGES[tmtIdx];
    const grid = [60, 90, 120, 150, 180].map((v) =>
      `<line x1="${pL}" y1="${yAt(v).toFixed(1)}" x2="${w - pR}" y2="${yAt(v).toFixed(1)}" stroke="rgba(148,163,184,0.16)" stroke-dasharray="3 4"/>` +
      `<text x="${pL - 7}" y="${(yAt(v) + 3.5).toFixed(1)}" fill="#94a3b8" font-size="10" text-anchor="end">${v}</text>`
    ).join('');
    const hits = TMT_STAGES.map((s, i) => {
      const cx = xAt(i).toFixed(1), on = i === tmtIdx;
      return `<g class="hd-tmt-hit cursor-pointer" data-tmt-idx="${i}">
        <rect x="${(xAt(i) - iW / 18).toFixed(1)}" y="${pT}" width="${(iW / 9).toFixed(1)}" height="${iH + pB}" fill="transparent"/>
        <circle cx="${cx}" cy="${yAt(s.hr).toFixed(1)}" r="${on ? 5.5 : 3.5}" fill="${on ? '#38bdf8' : '#0284c7'}" stroke="#0f172a" stroke-width="1.8"/>
        <circle cx="${cx}" cy="${yAt(s.sbp).toFixed(1)}" r="${on ? 5 : 3}" fill="${on ? '#fbbf24' : '#d97706'}" stroke="#0f172a" stroke-width="1.6"/>
        <text x="${cx}" y="${h - 9}" fill="${on ? '#f8fafc' : '#94a3b8'}" font-weight="${on ? '700' : '500'}" font-size="10.5" text-anchor="middle">${esc(s.short)}</text>
      </g>`;
    }).join('');
    return `
      <div class="rounded-xl border border-emerald-500/40 bg-slate-950/70 p-3.5">
        <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 mb-2">
          <div class="flex items-center gap-4">
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-0.5 bg-sky-400 inline-block"></span>Heart Rate (bpm)</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-3 h-0.5 bg-amber-400 inline-block"></span>Systolic BP (mmHg)</span>
          </div>
          <span class="text-slate-400">Tap any stage</span>
        </div>
        <div class="overflow-x-auto">
          <svg viewBox="0 0 ${w} ${h}" class="w-full min-w-[460px] h-auto select-none">
            <rect x="${xAt(2).toFixed(1)}" y="${pT}" width="${(xAt(5) - xAt(2)).toFixed(1)}" height="${iH}" fill="rgba(16,185,129,0.06)"/>
            ${grid}
            <line x1="${xAt(tmtIdx).toFixed(1)}" y1="${pT}" x2="${xAt(tmtIdx).toFixed(1)}" y2="${pT + iH}" stroke="rgba(248,250,252,0.2)" stroke-width="1.5"/>
            <polyline points="${bpPts}" fill="none" stroke="#f59e0b" stroke-width="2.1" stroke-linejoin="round"/>
            <polyline points="${hrPts}" fill="none" stroke="#38bdf8" stroke-width="2.6" stroke-linejoin="round"/>
            ${hits}
          </svg>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 mt-2 pt-2 border-t border-slate-800 text-xs tabular-nums">
          <div><span class="text-slate-400 block text-[10.5px]">Stage</span><strong class="text-white">${esc(cur.label)} (${esc(cur.time)})</strong></div>
          <div><span class="text-slate-400 block text-[10.5px]">Heart Rate</span><strong class="text-sky-300">${cur.hr} bpm</strong></div>
          <div><span class="text-slate-400 block text-[10.5px]">BP</span><strong class="text-amber-300">${cur.sbp}/${cur.dbp} mmHg</strong></div>
          <div><span class="text-slate-400 block text-[10.5px]">METs</span><strong class="text-emerald-300">${cur.mets}</strong></div>
          <div><span class="text-slate-400 block text-[10.5px]">Speed</span><strong class="text-slate-200">${cur.speed} km/h</strong></div>
          <div><span class="text-slate-400 block text-[10.5px]">Grade</span><strong class="text-slate-200">${cur.grade}%</strong></div>
          <div><span class="text-slate-400 block text-[10.5px]">Max ST</span><strong class="text-slate-200">${esc(cur.st)}</strong></div>
          <div><span class="text-slate-400 block text-[10.5px]">ST Slope</span><strong class="text-slate-200">${esc(cur.slope)} mV/s</strong></div>
        </div>
      </div>`;
  }

  function renderTmtScansGrid(compact) {
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${TMT_SCANS.map((sc, idx) => `
          <button type="button" data-tmt-scan="${idx}" class="hd-tmt-scan-btn group text-left rounded-xl border border-emerald-500/40 bg-slate-950/75 hover:border-emerald-400 overflow-hidden transition-colors flex flex-col">
            <div class="relative w-full ${compact ? 'h-40' : 'aspect-[4/3] sm:aspect-[3/4] max-h-[380px]'} bg-slate-900 flex items-center justify-center overflow-hidden">
              <img src="${esc(sc.src)}" alt="${esc(sc.title)}" referrerpolicy="no-referrer" decoding="async"
                class="w-full h-full object-contain group-hover:scale-[1.02] transition-transform duration-200"
                onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
              <div class="hidden absolute inset-0 flex-col items-center justify-center gap-1.5 text-slate-400 text-xs p-4 text-center">
                <span class="font-semibold text-slate-200">Scan preview unavailable</span>
                <span>${esc(sc.title)}</span>
              </div>
              <span class="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-slate-950/85 border border-slate-700 text-[10.5px] font-semibold text-emerald-300 hd-no-print">Tap to zoom</span>
            </div>
            <div class="p-3 border-t border-slate-800">
              <div class="text-xs font-bold text-white">${esc(sc.title)}</div>
              <div class="text-[11px] text-slate-400 mt-0.5">${esc(sc.caption)}</div>
            </div>
          </button>
        `).join('')}
      </div>`;
  }

  function renderTmtQuickCard() {
    return `
      <section class="bg-studio-card border-2 border-emerald-500/55 rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-bold text-white flex items-center gap-2">
              <i data-lucide="file-heart" class="w-4 h-4 text-emerald-400 shrink-0"></i>
              TMT Report &amp; Original Scans (27 Nov 2026)
            </h3>
            <p class="text-xs text-slate-300 mt-0.5">SAFE · Negative for Ischemia · 11.8 METs · Bruce 10:28 · Dr. Neoman MK</p>
          </div>
          <button type="button" data-hd-open-tmt="1" class="hd-no-print inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap shrink-0">
            View Full TMT &amp; Table →
          </button>
        </div>
        ${renderTmtScansGrid(true)}
      </section>`;
  }

  function closeTmtLightbox() {
    tmtLightboxIdx = null;
    tmtLightboxZoom = false;
    const existing = document.getElementById('hd-tmt-lightbox');
    if (existing) existing.remove();
  }

  function openTmtLightbox(idx) {
    const safeIdx = Math.max(0, Math.min(TMT_SCANS.length - 1, Number(idx) || 0));
    tmtLightboxIdx = safeIdx;
    tmtLightboxZoom = false;
    renderTmtLightbox();
  }

  function renderTmtLightbox() {
    const existing = document.getElementById('hd-tmt-lightbox');
    if (tmtLightboxIdx === null) {
      if (existing) existing.remove();
      return;
    }
    const sc = TMT_SCANS[tmtLightboxIdx];
    let modal = existing;
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'hd-tmt-lightbox';
      modal.className = 'fixed inset-0 z-[9999] bg-slate-950/95 flex flex-col hd-no-print';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', 'Original TMT Report Scan Viewer');
      document.body.appendChild(modal);
    }
    modal.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-slate-900/95 shrink-0">
        <div class="min-w-0">
          <div class="text-sm font-bold text-white truncate">${esc(sc.title)} <span class="text-slate-400 font-normal">(${tmtLightboxIdx + 1}/${TMT_SCANS.length})</span></div>
          <div class="text-[11px] text-slate-400 truncate">${esc(sc.caption)}</div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button type="button" id="hd-lb-prev" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white">← Prev</button>
          <button type="button" id="hd-lb-next" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white">Next →</button>
          <button type="button" id="hd-lb-zoom" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white">${tmtLightboxZoom ? 'Fit' : 'Zoom'}</button>
          <button type="button" id="hd-lb-close" class="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-xs font-semibold text-white">Close ✕</button>
        </div>
      </div>
      <div id="hd-lb-backdrop" class="flex-1 overflow-auto flex ${tmtLightboxZoom ? 'items-start justify-start p-4' : 'items-center justify-center p-3 sm:p-6'}">
        <img src="${esc(sc.src)}" alt="${esc(sc.title)}" referrerpolicy="no-referrer"
          class="${tmtLightboxZoom ? 'max-w-none w-[160%] sm:w-[130%] h-auto' : 'max-w-full max-h-full w-auto h-auto object-contain'} rounded-lg shadow-2xl bg-slate-900"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
        <div class="hidden flex-col items-center justify-center gap-2 text-slate-300 text-sm p-8 text-center">
          <div class="font-bold text-white">Could not load TMT report image</div>
          <div class="text-xs text-slate-400">${esc(sc.title)}</div>
        </div>
      </div>`;

    modal.querySelector('#hd-lb-close')?.addEventListener('click', closeTmtLightbox);
    modal.querySelector('#hd-lb-prev')?.addEventListener('click', () => {
      tmtLightboxIdx = (tmtLightboxIdx - 1 + TMT_SCANS.length) % TMT_SCANS.length;
      tmtLightboxZoom = false;
      renderTmtLightbox();
    });
    modal.querySelector('#hd-lb-next')?.addEventListener('click', () => {
      tmtLightboxIdx = (tmtLightboxIdx + 1) % TMT_SCANS.length;
      tmtLightboxZoom = false;
      renderTmtLightbox();
    });
    modal.querySelector('#hd-lb-zoom')?.addEventListener('click', () => {
      tmtLightboxZoom = !tmtLightboxZoom;
      renderTmtLightbox();
    });
    modal.querySelector('#hd-lb-backdrop')?.addEventListener('click', (e) => {
      if (e.target && e.target.id === 'hd-lb-backdrop') closeTmtLightbox();
    });
  }

  function renderLabCard(item) {
    const c = boxStyle(item.st);
    const nS = pct(item.nLo, item.min, item.max);
    const nE = pct(item.nHi, item.min, item.max);
    const mk = pct(item.val, item.min, item.max);
    return `
      <div class="rounded-xl ${c.card} p-3.5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="text-sm font-semibold text-white leading-snug">${esc(item.name)}</div>
            <div class="text-[11px] text-slate-300/80 tabular-nums mt-0.5">Ref: ${esc(item.ref)}</div>
          </div>
          <div class="text-right shrink-0">
            <div class="text-lg font-bold ${c.val} tabular-nums leading-tight">${esc(item.val)}<span class="text-[11px] font-normal text-slate-300 ml-1">${esc(item.unit)}</span></div>
            <div class="text-[10.5px] font-bold ${c.label}">${esc(item.lbl)}</div>
          </div>
        </div>
        <div class="relative h-2 rounded-full bg-slate-900/90 my-2.5" aria-hidden="true">
          <div class="absolute top-0 bottom-0 rounded-full bg-emerald-500/30 border border-emerald-400/50" style="left:${nS}%;width:${Math.max(4, nE - nS)}%;"></div>
          <div class="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full ${c.dot} ring-2 ring-slate-950" style="left:${mk}%;"></div>
        </div>
        <div class="text-[11.5px] text-slate-100/90 leading-relaxed">${esc(item.ml)}</div>
      </div>`;
  }

  function renderMedsSection(medLog) {
    const taken = ACTIVE_MEDS.filter((m) => !!medLog[m.id]).length;
    return `
      <section id="hd-meds-section" class="bg-studio-card border border-studio-border rounded-2xl p-4 sm:p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-bold text-white flex items-center gap-2">
              <i data-lucide="pill" class="w-4 h-4 text-emerald-400 shrink-0"></i>
              Daily Medicines &amp; Schedule (കഴിക്കുന്ന മരുന്നുകളും സമയവും)
            </h3>
            <p class="text-xs text-slate-400 mt-0.5">Dr. Neoman MK · Metro Malabar Cardiac Centre · Nov 2026</p>
          </div>
          <div class="text-xs font-semibold tabular-nums text-slate-200 shrink-0">Today: <span class="text-emerald-300">${taken} / ${ACTIVE_MEDS.length}</span> taken</div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          ${ACTIVE_MEDS.map((m) => {
            const on = !!medLog[m.id];
            const slotCls = m.slot === 'morning' ? 'text-amber-300' : 'text-indigo-300';
            return `
              <label class="cursor-pointer rounded-xl ${on ? 'border-2 border-emerald-500/75 bg-emerald-950/45' : 'border border-slate-700/80 bg-slate-950/60'} p-4 flex flex-col justify-between gap-3 transition-colors hover:border-slate-500">
                <div>
                  <div class="flex items-start justify-between gap-2">
                    <span class="text-[11px] font-semibold ${slotCls}">${esc(m.timeBadge)}</span>
                    <input type="checkbox" class="hd-med-chk w-4 h-4 accent-emerald-500 shrink-0" data-med-id="${esc(m.id)}" ${on ? 'checked' : ''} />
                  </div>
                  <div class="text-sm font-bold text-white mt-2">${esc(m.name)}</div>
                  <div class="text-[11px] text-slate-400 mt-0.5">${esc(m.generic)}</div>
                  <p class="text-xs text-slate-200 leading-relaxed mt-2">${esc(m.ml)}</p>
                  <p class="text-[11px] text-slate-400 mt-0.5">${esc(m.en)}</p>
                </div>
                <div class="text-[11px] font-semibold pt-2 border-t border-slate-800 ${on ? 'text-emerald-300' : 'text-slate-400'}">${on ? '✓ Taken today' : 'Tap when taken today'}</div>
              </label>`;
          }).join('')}
        </div>
        <div class="border-t border-slate-800 pt-3">
          <button type="button" id="hd-prev-rx-btn" class="w-full flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white py-1">
            <span>Previous Prescription · 05 Jan 2026 (Dr. Nigil Cletus, IGECH Kochi)</span>
            <span class="text-slate-400">${prevRxOpen ? 'Hide' : 'Show'}</span>
          </button>
          ${prevRxOpen ? `
            <div class="mt-2.5 overflow-x-auto">
              <table class="w-full text-xs text-left min-w-[480px] border-collapse">
                <thead><tr class="border-b border-slate-800 text-slate-400"><th class="py-1.5 pr-3">Medicine</th><th class="py-1.5 pr-3">Dose</th><th class="py-1.5 pr-3">Qty</th><th class="py-1.5">Note / Switch</th></tr></thead>
                <tbody class="divide-y divide-slate-800/70 text-slate-200">
                  ${PREV_MEDS.map((p) => `<tr><td class="py-2 pr-3 font-medium text-white">${esc(p.name)}</td><td class="py-2 pr-3 tabular-nums">${esc(p.dose)}</td><td class="py-2 pr-3 tabular-nums text-slate-400">${esc(p.qty)}</td><td class="py-2 text-slate-300">${esc(p.note)}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>` : ''}
        </div>
      </section>`;
  }

  function renderLifeUpdateSection() {
    const logs = loadLifeLogs();
    const latest = logs[0] || null;
    return `
      <section id="hd-life-section" class="bg-studio-card border border-cyan-500/30 rounded-2xl p-4 sm:p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-bold text-white flex items-center gap-2">
              <i data-lucide="calendar-heart" class="w-4 h-4 text-cyan-400 shrink-0"></i>
              My Current Life Update (എന്റെ ഇപ്പോഴത്തെ ലൈഫ് അപ്‌ഡേറ്റ്)
            </h3>
            <p class="text-xs text-slate-400 mt-0.5">ഇന്നത്തെ BP, ഷുഗർ, നടത്തം, ഭാരം, ആരോഗ്യ അവസ്ഥ എന്നിവ ഇവിടെ രേഖപ്പെടുത്താം.</p>
          </div>
          ${latest ? `<span class="text-[11px] text-cyan-300 tabular-nums shrink-0">Last updated: ${esc(latest.dateLabel)}</span>` : `<span class="text-[11px] text-slate-400 shrink-0">Baseline: Nov 2026</span>`}
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs tabular-nums">
          <div class="rounded-xl border border-amber-400/55 bg-amber-950/35 p-3">
            <div class="text-[10.5px] text-amber-200/80">Latest BP</div>
            <div class="text-base font-bold text-amber-200 mt-0.5">${latest?.bp ? esc(latest.bp) : '114/7x'}</div>
            <div class="text-[10px] text-amber-200/70">${latest?.bp ? 'Today log' : 'Nov 2026 slip'}</div>
          </div>
          <div class="rounded-xl border-2 border-emerald-500/60 bg-emerald-950/40 p-3">
            <div class="text-[10.5px] text-emerald-200/80">Fasting Sugar</div>
            <div class="text-base font-bold text-emerald-200 mt-0.5">${latest?.sugar ? esc(latest.sugar) + ' mg/dL' : '97 mg/dL'}</div>
            <div class="text-[10px] text-emerald-200/70">${latest?.sugar ? 'Today log' : 'SAFE · 25 Nov'}</div>
          </div>
          <div class="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
            <div class="text-[10.5px] text-slate-400">Walking</div>
            <div class="text-base font-bold text-sky-300 mt-0.5">${latest?.walk ? esc(latest.walk) + ' min' : 'Target 30m'}</div>
            <div class="text-[10px] text-slate-500">For HDL ↑ TG ↓</div>
          </div>
          <div class="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
            <div class="text-[10.5px] text-slate-400">Weight</div>
            <div class="text-base font-bold text-white mt-0.5">${latest?.weight ? esc(latest.weight) + ' kg' : 'Add below'}</div>
            <div class="text-[10px] text-slate-500">Daily tracking</div>
          </div>
          <div class="rounded-xl border border-slate-700 bg-slate-950/60 p-3 col-span-2 sm:col-span-1">
            <div class="text-[10.5px] text-slate-400">Feeling</div>
            <div class="text-base font-bold text-white mt-0.5">${latest?.feeling ? esc(latest.feeling) : 'Steady'}</div>
            <div class="text-[10px] text-slate-400 truncate">${latest?.note ? esc(latest.note) : 'Post-PCI care'}</div>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs leading-relaxed">
          <div class="rounded-xl border-2 border-red-500/65 bg-red-950/40 p-3.5 space-y-1 text-red-50">
            <div class="font-bold text-red-300 mb-1">HEAVY RISK · പ്രധാന ശ്രദ്ധ വേണ്ടവ</div>
            <div>• <strong>TG 214 ↑ &amp; VLDL 42.8 ↑:</strong> എണ്ണ, മധുരം, മൈദ/അന്നജം കുറയ്ക്കുക.</div>
            <div>• <strong>HDL 28 ↓ (High Risk):</strong> ഡോക്ടർ സമ്മതിച്ച നടത്തം ദിവസവും 30–40 മിനിറ്റ്.</div>
            <div>• <strong>K⁺ 5.4 &amp; BP Rec 180/90:</strong> അടുത്ത ചെക്കപ്പിൽ ഡോക്ടറോട് ഉറപ്പായും ചർച്ച ചെയ്യുക.</div>
          </div>
          <div class="rounded-xl border-2 border-emerald-500/60 bg-emerald-950/40 p-3.5 space-y-1 text-emerald-50">
            <div class="font-bold text-emerald-300 mb-1">SAFE · നല്ല നിലയിലുള്ളവ</div>
            <div>• <strong>EF 70% &amp; TMT Negative (11.8 METs):</strong> ഹൃദയ പമ്പിംഗും വ്യായാമ ശേഷിയും മികച്ചത്.</div>
            <div>• <strong>Sugar 97 · Kidney Cr 1.1 · Hb 14.5 · CRP 2.5:</strong> എല്ലാം സേഫ്.</div>
            <div>• <strong>മരുന്നുകൾ:</strong> Clopilet A, Concor 2.5 (രാവിലെ), Roseday F 20 (രാത്രി) മുടക്കരുത്.</div>
          </div>
        </div>

        <form id="hd-life-form" class="hd-no-print rounded-xl border border-slate-700/70 bg-slate-950/70 p-3.5 space-y-3">
          <div class="text-xs font-semibold text-white">Update Today's Health Log (ഇന്നത്തെ അപ്‌ഡേറ്റ്)</div>
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <label class="space-y-1 text-slate-400">BP (e.g. 120/80)
              <input id="hd-in-bp" type="text" placeholder="120/80" value="${latest?.bp ? esc(latest.bp) : ''}" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white" />
            </label>
            <label class="space-y-1 text-slate-400">Sugar (mg/dL)
              <input id="hd-in-sugar" type="number" step="1" placeholder="97" value="${latest?.sugar ? esc(latest.sugar) : ''}" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white" />
            </label>
            <label class="space-y-1 text-slate-400">Weight (kg)
              <input id="hd-in-weight" type="number" step="0.1" placeholder="72.5" value="${latest?.weight ? esc(latest.weight) : ''}" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white" />
            </label>
            <label class="space-y-1 text-slate-400">Walk (min)
              <input id="hd-in-walk" type="number" step="1" placeholder="30" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white" />
            </label>
            <label class="space-y-1 text-slate-400">Sleep (hrs)
              <input id="hd-in-sleep" type="number" step="0.5" placeholder="7" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white" />
            </label>
            <label class="space-y-1 text-slate-400">Feeling
              <select id="hd-in-feeling" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-xs text-white">
                <option value="Good">Good (നല്ലത്)</option>
                <option value="Normal">Normal</option>
                <option value="Tired">Tired (ക്ഷീണം)</option>
                <option value="Needs Check">Needs Check</option>
              </select>
            </label>
          </div>
          <div class="flex flex-col sm:flex-row gap-2">
            <input id="hd-in-note" type="text" placeholder="ഇന്നത്തെ കുറിപ്പ് (e.g. 30 മിനിറ്റ് നടന്നു)..." class="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white" />
            <button type="submit" class="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold whitespace-nowrap">Save Life Update</button>
          </div>
        </form>

        ${logs.length ? `
          <div class="space-y-1.5 hd-no-print">
            <div class="text-[11px] font-semibold text-slate-400">Recent Saved Updates (${logs.length})</div>
            <div class="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/40 max-h-44 overflow-y-auto">
              ${logs.map((l, idx) => `
                <div class="flex items-center justify-between gap-2 px-3 py-2 text-xs tabular-nums">
                  <div class="min-w-0 text-slate-200">
                    <span class="text-slate-400 mr-2">${esc(l.dateLabel)}</span>
                    ${l.bp ? `<span class="text-amber-300 font-semibold mr-2">BP ${esc(l.bp)}</span>` : ''}
                    ${l.sugar ? `<span class="text-emerald-300 font-semibold mr-2">FBS ${esc(l.sugar)}</span>` : ''}
                    ${l.weight ? `<span class="text-white mr-2">${esc(l.weight)} kg</span>` : ''}
                    ${l.walk ? `<span class="text-sky-300 mr-2">${esc(l.walk)}m walk</span>` : ''}
                    <span class="text-slate-300">${esc(l.feeling || '')}${l.note ? ' — ' + esc(l.note) : ''}</span>
                  </div>
                  <button type="button" class="hd-del-log text-[11px] text-slate-500 hover:text-rose-400 shrink-0" data-log-idx="${idx}">Remove</button>
                </div>`).join('')}
            </div>
          </div>` : ''}
      </section>`;
  }

  function renderTabsArea() {
    const navs = [
      { id: 'overview', label: 'Medicines & Life' },
      { id: 'labs', label: 'Blood Tests (17)' },
      { id: 'tmt', label: 'TMT / ECG & ECHO' },
      { id: 'doctors', label: 'Doctors & Timeline' }
    ];
    const medLog = loadMedLog();
    let body = '';

    if (activeSection === 'overview') {
      body = `<div class="space-y-4">${renderMedsSection(medLog)}${renderTmtQuickCard()}${renderLifeUpdateSection()}</div>`;
    } else if (activeSection === 'labs') {
      body = `<div class="space-y-4">${LAB_GROUPS.map((g) => `
        <section class="bg-studio-card border border-studio-border rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div>
            <h3 class="text-base font-bold text-white">${esc(g.title)}</h3>
            <p class="text-xs text-slate-400 mt-0.5">${esc(g.sub)} · Red = Heavy Risk · Amber = Watch · Green = Safe</p>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">${g.items.map(renderLabCard).join('')}</div>
        </section>`).join('')}</div>`;
    } else if (activeSection === 'tmt') {
      body = `
        <section class="bg-studio-card border border-emerald-500/45 rounded-2xl p-4 sm:p-5 space-y-5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 class="text-base font-bold text-white">TMT / Exercise ECG Stress Test (${esc(TMT_META.date)})</h3>
              <p class="text-xs text-slate-400 mt-0.5">${esc(TMT_META.facility)} · ${esc(TMT_META.patient)} · ID ${esc(TMT_META.id)} · ${esc(TMT_META.protocol)} ${esc(TMT_META.exerciseTime)}</p>
            </div>
            <span class="text-xs font-bold text-emerald-300 shrink-0">SAFE · Negative for Ischemia</span>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs tabular-nums">
            <div class="rounded-xl border-2 border-emerald-500/60 bg-emerald-950/40 p-3">
              <div class="text-emerald-200/80">Max METs / Time</div>
              <div class="text-base font-bold text-white mt-0.5">${TMT_META.maxMets} · 10:28</div>
              <div class="text-[10.5px] text-emerald-200/80">Bruce Protocol</div>
            </div>
            <div class="rounded-xl border border-emerald-500/50 bg-emerald-950/35 p-3">
              <div class="text-emerald-200/80">Heart Rate</div>
              <div class="text-base font-bold text-sky-300 mt-0.5">${TMT_META.restHr} → ${TMT_META.achievedMaxHr} bpm</div>
              <div class="text-[10.5px] text-slate-300">${TMT_META.achievedPct} of MHR ${TMT_META.predictedMhr} · Target ${TMT_META.targetHr}</div>
            </div>
            <div class="rounded-xl border border-amber-400/60 bg-amber-950/40 p-3">
              <div class="text-amber-200/80">BP (Rest → Rec)</div>
              <div class="text-base font-bold text-amber-200 mt-0.5">${TMT_META.restBp} → ${TMT_META.maxSbp}/90</div>
              <div class="text-[10.5px] text-amber-200/75">WATCH · Peak 150/90</div>
            </div>
            <div class="rounded-xl border border-emerald-500/50 bg-emerald-950/35 p-3">
              <div class="text-emerald-200/80">Max BP × HR</div>
              <div class="text-base font-bold text-white mt-0.5">${TMT_META.maxBpHr.toLocaleString()}</div>
              <div class="text-[10.5px] text-emerald-200/80">RPP Peak 24,150</div>
            </div>
            <div class="rounded-xl border-2 border-emerald-500/60 bg-emerald-950/40 p-3 col-span-2 sm:col-span-1">
              <div class="text-emerald-200/80">Resting ECG</div>
              <div class="text-base font-bold text-emerald-300 mt-0.5">Sinus Rhythm</div>
              <div class="text-[10.5px] text-emerald-200/80">SAFE · Enzymes Neg</div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
            <div class="lg:col-span-2 rounded-xl border-2 border-emerald-500/65 bg-emerald-950/40 p-4 space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="font-bold text-emerald-300 text-sm">Doctor's Interpretation (SAFE · NEGATIVE)</div>
                <span class="text-[10.5px] text-emerald-200/80">${esc(TMT_META.device)}</span>
              </div>
              <p class="text-slate-100 leading-relaxed">
                Patient exercised according to <strong>Bruce Protocol</strong> for <strong>${esc(TMT_META.exerciseTime)}</strong> achieving a work level of <strong>${TMT_META.maxMets} METs</strong>. Resting HR <strong>${TMT_META.restHr} bpm</strong> rose to max HR <strong>${TMT_META.achievedMaxHr} bpm (${TMT_META.achievedPct} of Predicted MHR ${TMT_META.predictedMhr}, Target HR ${TMT_META.targetHr})</strong>. Resting BP <strong>${TMT_META.restBp} mmHg</strong> rose to max BP <strong>${TMT_META.maxSbp} mmHg</strong>.
              </p>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                ${TMT_INTERPRETATION.map((line) => `
                  <div class="flex items-start gap-2 text-emerald-100 font-semibold">
                    <span class="text-emerald-400 shrink-0">✓</span>
                    <span>${esc(line)}</span>
                  </div>`).join('')}
              </div>
              <div class="pt-2 border-t border-emerald-500/25 text-[11.5px] text-emerald-50/90 leading-relaxed">
                <strong>മലയാളം സംഗ്രഹം:</strong> വ്യായാമ സമയത്ത് നെഞ്ചുവേദനയോ, താളം തെറ്റലോ, ST-T മാറ്റങ്ങളോ ഉണ്ടായിട്ടില്ല. ഹൃദയത്തിന് നല്ല വ്യായാമ ശേഷിയുണ്ട് (<strong>11.8 METs</strong>), ഇസ്കീമിയയ്ക്ക് (രക്തയോട്ടക്കുറവിന്) തെളിവില്ല — ടെസ്റ്റ് <strong>നെഗറ്റീവ് (SAFE)</strong> ആണ്.
              </div>
              <div class="text-[10.5px] text-slate-300/85 pt-1">
                <strong>${esc(TMT_META.doctor)}</strong> · ${esc(TMT_META.note)}
              </div>
            </div>
            <div class="rounded-xl border border-amber-400/60 bg-amber-950/35 p-4 flex flex-col justify-between gap-2">
              <div class="space-y-1.5">
                <div class="font-bold text-amber-300 text-sm">WATCH · Recovery BP</div>
                <p class="text-amber-50/90 leading-relaxed">Peak Exercise BP <strong>150/90</strong> ആയിരുന്നത് <strong>Recovery 1</strong>-ൽ <strong>180/90</strong> ആയി ഉയർന്നു (Recovery 2: <strong>170/90</strong>, Recovery 3: <strong>160/90</strong>).</p>
                <p class="text-[11.5px] text-amber-100/85 leading-relaxed">അടുത്ത കാർഡിയോളജി ചെക്കപ്പിൽ ഡോക്ടറോട് ഈ റിക്കവറി ബിപി കൂടി കാണിക്കുക.</p>
              </div>
              <div class="text-[10.5px] text-amber-200/80 border-t border-amber-400/25 pt-2">Predicted MHR: ${TMT_META.predictedMhr} · Target HR: ${TMT_META.targetHr} · Achieved: ${TMT_META.achievedMaxHr}</div>
            </div>
          </div>

          ${renderTmtChart()}

          <div class="overflow-x-auto">
            <table class="w-full text-xs text-left min-w-[740px] border-collapse tabular-nums">
              <thead>
                <tr class="border-b border-slate-800 text-slate-400">
                  <th class="py-2 pr-3">Stage</th>
                  <th class="py-2 pr-3">Time</th>
                  <th class="py-2 pr-3 text-right">METs</th>
                  <th class="py-2 pr-3 text-right">Speed (km/h)</th>
                  <th class="py-2 pr-3 text-right">Grade (%)</th>
                  <th class="py-2 pr-3 text-right">HR (bpm)</th>
                  <th class="py-2 pr-3 text-right">BP (mmHg)</th>
                  <th class="py-2 pr-3 text-right">RPP</th>
                  <th class="py-2 pr-3 text-right">Max ST (mm)</th>
                  <th class="py-2 text-right">ST Slope (mV/s)</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800/70">
                ${TMT_STAGES.map((s, i) => `
                  <tr class="hd-tmt-row cursor-pointer ${i === tmtIdx ? 'bg-sky-500/15 text-white' : 'hover:bg-slate-800/40 text-slate-200'}" data-tmt-idx="${i}">
                    <td class="py-2 pr-3 font-semibold">${esc(s.label)}</td>
                    <td class="py-2 pr-3 text-slate-400">${esc(s.time)}</td>
                    <td class="py-2 pr-3 text-right">${s.mets}</td>
                    <td class="py-2 pr-3 text-right text-slate-300">${s.speed}</td>
                    <td class="py-2 pr-3 text-right text-slate-300">${s.grade}</td>
                    <td class="py-2 pr-3 text-right font-semibold text-sky-300">${s.hr}</td>
                    <td class="py-2 pr-3 text-right font-semibold ${s.sbp >= 170 ? 'text-amber-300' : 'text-amber-200'}">${s.sbp}/${s.dbp}</td>
                    <td class="py-2 pr-3 text-right text-slate-300">${s.rpp.toLocaleString()}</td>
                    <td class="py-2 pr-3 text-right text-slate-300">${esc(s.st)}</td>
                    <td class="py-2 text-right text-slate-300">${esc(s.slope)}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>

          <div class="pt-4 border-t border-slate-800 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 class="text-base font-bold text-white">Original TMT Report Scans (2)</h4>
                <p class="text-xs text-slate-400 mt-0.5">യഥാർത്ഥ റിപ്പോർട്ട് ഫോട്ടോകൾ — വലുതാക്കി കാണാൻ ടാപ്പ് ചെയ്യുക.</p>
              </div>
              <button type="button" data-tmt-scan="0" class="hd-tmt-scan-btn hd-no-print self-start sm:self-auto px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-emerald-300">Open Fullscreen Viewer</button>
            </div>
            ${renderTmtScansGrid(false)}
          </div>
          <div class="pt-4 border-t border-slate-800 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center gap-4">
              ${renderEfRing(70)}
              <div>
                <h4 class="text-base font-bold text-white">Echocardiogram (ECHO) · 31 Jul 2026</h4>
                <p class="text-xs text-slate-200 mt-1 leading-relaxed">NMC Sharjah · Preserved LV function (<strong>EF 70%</strong>, <strong>FS 40%</strong>). No RWMA, no effusion, no thrombus. Trace MR &amp; Trace TR (RVSP 25 mmHg). ഹൃദയത്തിന്റെ പമ്പിംഗ് സേഫ് &amp; മികച്ചതാണ്.</p>
              </div>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-xs text-left border-collapse tabular-nums">
                <thead><tr class="border-b border-slate-800 text-slate-400"><th class="py-1.5 pr-3">Measurement</th><th class="py-1.5 pr-3 text-right">Value</th><th class="py-1.5 pr-3 text-right">Ref</th><th class="py-1.5 text-right">Status</th></tr></thead>
                <tbody class="divide-y divide-slate-800/70">
                  ${ECHO_ROWS.map((r) => `<tr class="${r.st === 'watch' ? 'bg-amber-950/35' : 'bg-emerald-950/20'}"><td class="py-2 pr-3 text-slate-200">${esc(r.p)}</td><td class="py-2 pr-3 text-right font-semibold text-white">${esc(r.v)}</td><td class="py-2 pr-3 text-right text-slate-400">${esc(r.r)}</td><td class="py-2 text-right font-bold ${r.st === 'watch' ? 'text-amber-300' : 'text-emerald-300'}">${esc(r.lbl)}</td></tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </section>`;
    } else {
      body = `
        <section class="bg-studio-card border border-studio-border rounded-2xl p-4 sm:p-5 space-y-4">
          <h3 class="text-base font-bold text-white">Doctors &amp; Medical Timeline</h3>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
            ${DOCTORS.map((d) => `
              <div class="rounded-xl border border-slate-800 bg-slate-950/50 p-3.5 space-y-1">
                <div class="text-[11px] font-semibold text-sky-300">${esc(d.date)} · ${esc(d.role)}</div>
                <div class="text-sm font-bold text-white">${esc(d.name)}</div>
                <div class="text-[11px] text-slate-400">${esc(d.qual)}</div>
                <div class="text-xs text-slate-300 pt-1">${esc(d.hospital)}</div>
              </div>`).join('')}
          </div>
          <div class="space-y-1.5 text-xs text-slate-300 leading-relaxed pt-2 border-t border-slate-800">
            <div><strong class="text-white">2024:</strong> Post-ACS — PCI stent to RCA. Known Hyperlipidemia &amp; Ischemic Heart Disease (LCX &amp; LAD diffuse disease).</div>
            <div><strong class="text-white">05 Jan 2026:</strong> Dr. Nigil Cletus (IGECH Kochi) Rx: Clopilet A 150, Itor 40, Concor T 2.5.</div>
            <div><strong class="text-white">31 Jul 2026:</strong> NMC Sharjah cardiac review — Resting ECG Sinus Rhythm, Enzymes Negative, ECHO EF 70%.</div>
            <div><strong class="text-white">25–27 Nov 2026:</strong> Neethi Lab blood panel (ARD168446), Metro Malabar TMT (Negative, 11.8 METs), latest Rx switching lipid therapy to Roseday F (20).</div>
          </div>
        </section>`;
    }

    return `
      <nav class="flex items-center gap-1.5 overflow-x-auto hd-scroll-hide pb-1 hd-no-print" aria-label="Health report sections">
        ${navs.map((n) => `
          <button type="button" data-hd-sec="${n.id}" class="px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${activeSection === n.id ? 'bg-slate-100 text-slate-950 border-slate-100' : 'bg-slate-900/70 text-slate-300 border-slate-700/70 hover:text-white'}">${esc(n.label)}</button>
        `).join('')}
      </nav>
      ${body}`;
  }

  function render() {
    injectStyles();
    const mount = document.getElementById('hd-dynamic-root');
    if (!mount) return;
    mount.innerHTML = renderTabsArea();

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons(); } catch {}
    }

    mount.querySelectorAll('[data-hd-sec]').forEach((b) => {
      b.addEventListener('click', () => { activeSection = b.getAttribute('data-hd-sec') || 'overview'; render(); });
    });

    mount.querySelectorAll('.hd-med-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const log = loadMedLog();
        const id = chk.getAttribute('data-med-id');
        if (chk.checked) log[id] = true; else delete log[id];
        saveMedLog(log);
        updateTopMedBadge();
        render();
      });
    });

    mount.querySelector('#hd-prev-rx-btn')?.addEventListener('click', () => { prevRxOpen = !prevRxOpen; render(); });

    mount.querySelectorAll('.hd-tmt-hit, .hd-tmt-row').forEach((el) => {
      el.addEventListener('click', () => { tmtIdx = Number(el.getAttribute('data-tmt-idx')) || 0; render(); });
    });

    mount.querySelectorAll('.hd-tmt-scan-btn').forEach((el) => {
      el.addEventListener('click', () => { openTmtLightbox(Number(el.getAttribute('data-tmt-scan')) || 0); });
    });

    mount.querySelectorAll('[data-hd-open-tmt]').forEach((el) => {
      el.addEventListener('click', () => { openTmtTab(); });
    });

    mount.querySelector('#hd-life-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const now = new Date();
      const entry = {
        ts: now.toISOString(),
        dateLabel: now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) + ' ' + now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        bp: (document.getElementById('hd-in-bp')?.value || '').trim(),
        sugar: (document.getElementById('hd-in-sugar')?.value || '').trim(),
        weight: (document.getElementById('hd-in-weight')?.value || '').trim(),
        walk: (document.getElementById('hd-in-walk')?.value || '').trim(),
        sleep: (document.getElementById('hd-in-sleep')?.value || '').trim(),
        feeling: document.getElementById('hd-in-feeling')?.value || 'Good',
        note: (document.getElementById('hd-in-note')?.value || '').trim()
      };
      const logs = loadLifeLogs();
      logs.unshift(entry);
      saveLifeLogs(logs);
      syncTopCardsFromLife();
      render();
      if (typeof window.showToast === 'function') window.showToast('Life update saved', 'ok');
    });

    mount.querySelectorAll('.hd-del-log').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-log-idx'));
        const logs = loadLifeLogs();
        if (idx >= 0 && idx < logs.length) {
          logs.splice(idx, 1);
          saveLifeLogs(logs);
          syncTopCardsFromLife();
          render();
        }
      });
    });
  }

  function updateTopMedBadge() {
    const el = document.getElementById('hd-top-med-count');
    if (!el) return;
    const log = loadMedLog();
    const taken = ACTIVE_MEDS.filter((m) => !!log[m.id]).length;
    el.textContent = `${taken}/${ACTIVE_MEDS.length} today`;
  }

  function syncTopCardsFromLife() {
    const latest = loadLifeLogs()[0] || null;
    const bpEl = document.getElementById('hd-card-bp-val');
    const sugarEl = document.getElementById('hd-card-sugar-val');
    const wtEl = document.getElementById('hd-profile-weight-val');
    if (bpEl) bpEl.textContent = latest?.bp || '114/7x';
    if (sugarEl) sugarEl.textContent = latest?.sugar || '97';
    if (wtEl) wtEl.textContent = latest?.weight ? `${latest.weight} kg` : 'Add in Life Log';
  }

  function init() {
    updateTopMedBadge();
    syncTopCardsFromLife();
    updateStrainUi();
    render();

    document.getElementById('hd-btn-print')?.addEventListener('click', () => {
      try { window.print(); } catch {}
    });
    document.getElementById('hd-btn-log-life')?.addEventListener('click', () => {
      activeSection = 'overview';
      render();
      setTimeout(() => {
        document.getElementById('hd-life-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    });

    // Button 1: Live Heart Rate (WHOOP Bluetooth)
    document.getElementById('btn-hr-connect')?.addEventListener('click', async () => {
      if (bleConnected) {
        disconnectBle();
        return;
      }
      await ensureBleConnected();
    });

    // Button 2: Live Strain (WHOOP Bluetooth — computes 0-21 strain from live HR stream)
    document.getElementById('btn-strain-connect')?.addEventListener('click', async () => {
      if (strainActive) {
        strainActive = false;
        if (strainTimer) { clearInterval(strainTimer); strainTimer = null; }
        setBtStatus(bleConnected ? 'Live Strain paused (HR still streaming).' : 'Live Strain stopped.');
        updateStrainUi();
        return;
      }
      const ok = await ensureBleConnected();
      if (!ok) return;
      strainActive = true;
      lastHrTs = Date.now();
      startStrainTimer();
      setBtStatus(`Tracking Live Strain from ${bleDevice?.name || 'WHOOP / BLE Sensor'} HR`);
      updateStrainUi();
    });

    document.getElementById('btn-strain-reset')?.addEventListener('click', () => {
      strainState = { trimp: 0, seconds: 0, peakHr: 0, avgHrSum: 0, samples: 0 };
      saveStrainState();
      updateStrainUi();
      setBtStatus(bleConnected ? 'Strain reset to 0.0 (live session continues).' : 'Strain reset to 0.0.');
    });
  }

  function openTmtTab(openScanIdx) {
    activeSection = 'tmt';
    render();
    setTimeout(() => {
      document.getElementById('hd-dynamic-root')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    if (typeof openScanIdx === 'number') {
      openTmtLightbox(openScanIdx);
    }
  }

  document.addEventListener('keydown', (e) => {
    if (tmtLightboxIdx === null) return;
    if (e.key === 'Escape') closeTmtLightbox();
    else if (e.key === 'ArrowLeft') {
      tmtLightboxIdx = (tmtLightboxIdx - 1 + TMT_SCANS.length) % TMT_SCANS.length;
      tmtLightboxZoom = false;
      renderTmtLightbox();
    } else if (e.key === 'ArrowRight') {
      tmtLightboxIdx = (tmtLightboxIdx + 1) % TMT_SCANS.length;
      tmtLightboxZoom = false;
      renderTmtLightbox();
    }
  });

  window.HealthHubDashboard = { render, syncTopCardsFromLife, disconnectBle, openTmtTab, openTmtLightbox };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
