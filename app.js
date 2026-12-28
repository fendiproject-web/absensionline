// =====================================================================
// KONFIGURASI URL WEB APP GOOGLE APPS SCRIPT
// Ganti teks di dalam tanda kutip dengan URL hasil Deploy Apps Script Anda
// (Harus berakhiran /exec)
// Contoh: 'https://script.google.com/macros/s/AKfycbx123.../exec'
// =====================================================================
const GAS_WEB_APP_URL = 'PASTE_URL_WEB_APP_GAS_DI_SINI';

const STATUS_LABEL = {
  H: 'Hadir',
  S: 'Sakit',
  I: 'Izin',
  A: 'Alpha'
};

const state = {
  siswaAll: [],
  kelasList: [],
  existingAbsensi: {}, // key: NIS -> { status, keterangan, ... }
  draft: {},           // key: NIS -> { status, keterangan }
  selectedKelas: 'SEMUA',
  selectedDate: getTodayLocal(),
  duplicateMode: 'update',
  activeTab: 'input',
  isLoadingSiswa: false,
  isLoadingRekap: false,
  isSubmitting: false,
  rekapLoadedOnce: false
};

// Cache elemen DOM
const el = {};

document.addEventListener('DOMContentLoaded', () => {
  initElements();
  bindEvents();

  el.inputTanggal.value = state.selectedDate;
  el.rekapBulan.value = getCurrentMonthLocal();

  if (!isUrlConfigured()) {
    el.configBanner.classList.remove('hidden');
    setConnectionStatus('error', 'URL belum diatur');
    renderStudentEmpty('Atur GAS_WEB_APP_URL di file app.js untuk memuat data siswa.');
    return;
  }

  loadSiswa();
});

function initElements() {
  el.configBanner = document.getElementById('config-banner');
  el.connectionBadge = document.getElementById('connection-badge');
  el.connectionText = document.getElementById('connection-text');
  el.btnRefresh = document.getElementById('btn-refresh');

  el.pageInput = document.getElementById('page-input');
  el.pageRekap = document.getElementById('page-rekap');
  el.saveBar = document.getElementById('save-bar');
  el.navItems = document.querySelectorAll('.nav-item');

  el.inputKelas = document.getElementById('input-kelas');
  el.inputTanggal = document.getElementById('input-tanggal');
  el.countH = document.getElementById('count-h');
  el.countS = document.getElementById('count-s');
  el.countI = document.getElementById('count-i');
  el.countA = document.getElementById('count-a');
  el.countTotal = document.getElementById('count-total');
  el.btnSetHadir = document.getElementById('btn-set-hadir');
  el.btnResetDraft = document.getElementById('btn-reset-draft');

  el.dupBanner = document.getElementById('duplicate-banner');
  el.dupText = document.getElementById('duplicate-text');
  el.dupRadios = document.querySelectorAll('input[name="dupMode"]');

  el.studentList = document.getElementById('student-list');
  el.saveProgressText = document.getElementById('save-progress-text');
  el.btnSimpan = document.getElementById('btn-simpan');

  el.rekapKelas = document.getElementById('rekap-kelas');
  el.rekapBulan = document.getElementById('rekap-bulan');
  el.btnLoadRekap = document.getElementById('btn-load-rekap');
  el.rekapAvg = document.getElementById('rekap-avg');
  el.rekapTotalH = document.getElementById('rekap-total-h');
  el.rekapTotalSI = document.getElementById('rekap-total-si');
  el.rekapTotalA = document.getElementById('rekap-total-a');
  el.rekapHariEfektif = document.getElementById('rekap-hari-efektif');
  el.rekapTableBody = document.getElementById('rekap-table-body');

  el.toastContainer = document.getElementById('toast-container');
}

function bindEvents() {
  // Navigasi tab bawah
  el.navItems.forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
    });
  });

  // Tombol refresh header
  el.btnRefresh.addEventListener('click', () => {
    if (!isUrlConfigured()) return showToast('Atur GAS_WEB_APP_URL di app.js terlebih dahulu.', 'warning');
    if (state.activeTab === 'input') {
      loadSiswa();
    } else {
      loadRekap();
    }
  });

  // Filter Input Absen
  el.inputKelas.addEventListener('change', () => {
    state.selectedKelas = el.inputKelas.value;
    renderStudentList();
    updateDuplicateBanner();
    updateCounters();
  });

  el.inputTanggal.addEventListener('change', () => {
    if (!el.inputTanggal.value) {
      el.inputTanggal.value = getTodayLocal();
    }
    state.selectedDate = el.inputTanggal.value;
    if (isUrlConfigured()) {
      loadSiswa();
    }
  });

  // Aksi cepat
  el.btnSetHadir.addEventListener('click', setAllHadir);
  el.btnResetDraft.addEventListener('click', resetVisibleDraft);

  // Mode anti-duplikat
  el.dupRadios.forEach((radio) => {
    radio.addEventListener('change', () => {
      if (radio.checked) {
        state.duplicateMode = radio.value;
      }
    });
  });

  // Simpan absensi
  el.btnSimpan.addEventListener('click', handleSaveAbsensi);

  // Filter & tombol Rekap
  el.btnLoadRekap.addEventListener('click', loadRekap);
  el.rekapKelas.addEventListener('change', () => {
    if (state.rekapLoadedOnce && isUrlConfigured()) loadRekap();
  });
  el.rekapBulan.addEventListener('change', () => {
    if (state.rekapLoadedOnce && isUrlConfigured()) loadRekap();
  });
}

function switchTab(tab) {
  state.activeTab = tab;
  el.navItems.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  const isInput = tab === 'input';
  el.pageInput.classList.toggle('hidden', !isInput);
  el.saveBar.classList.toggle('hidden', !isInput);
  el.pageRekap.classList.toggle('hidden', isInput);

  if (!isInput && !state.rekapLoadedOnce && isUrlConfigured()) {
    loadRekap();
  }
}

/* ===========================
 * API FETCH HELPERS (NO google.script.run)
 * =========================== */

function isUrlConfigured() {
  return (
    typeof GAS_WEB_APP_URL === 'string' &&
    GAS_WEB_APP_URL.startsWith('https://script.google.com/') &&
    !GAS_WEB_APP_URL.includes('PASTE_URL_WEB_APP_GAS_DI_SINI')
  );
}

async function apiGet(params) {
  const url = new URL(GAS_WEB_APP_URL);
  Object.keys(params).forEach((key) => {
    if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
      url.searchParams.set(key, params[key]);
    }
  });

  const response = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow'
  });

  return parseGasResponse(response);
}

async function apiPost(payload) {
  // Header text/plain;charset=utf-8 wajib agar tidak memicu CORS preflight OPTIONS di GAS
  const response = await fetch(GAS_WEB_APP_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8'
    },
    body: JSON.stringify(payload)
  });

  return parseGasResponse(response);
}

async function parseGasResponse(response) {
  const rawText = await response.text();

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: gagal terhubung ke server Apps Script.`);
  }

  try {
    return JSON.parse(rawText);
  } catch (e) {
    // Umumnya terjadi jika Web App belum diatur aksesnya ke "Anyone / Siapa saja"
    throw new Error(
      'Respons bukan JSON. Pastikan Web App di-deploy dengan akses "Siapa saja" (Anyone) dan URL berakhiran /exec.'
    );
  }
}

/* ===========================
 * HALAMAN INPUT ABSEN
 * =========================== */

async function loadSiswa() {
  if (state.isLoadingSiswa) return;
  state.isLoadingSiswa = true;

  setConnectionStatus('loading', 'Memuat siswa...');
  setInputControlsDisabled(true);
  renderStudentLoading();

  try {
    const data = await apiGet({
      action: 'getSiswa',
      tanggal: state.selectedDate
    });

    if (data.status !== 'success') {
      throw new Error(data.message || 'Gagal memuat data siswa.');
    }

    state.siswaAll = Array.isArray(data.siswa) ? data.siswa : [];
    state.kelasList = Array.isArray(data.kelasList) ? data.kelasList : [];
    state.existingAbsensi = data.existingAbsensi || {};

    populateKelasSelects(state.kelasList);

    // Sinkronkan draft dengan data yang sudah tercatat pada tanggal terpilih
    const newDraft = {};
    state.siswaAll.forEach((s) => {
      const existing = state.existingAbsensi[s.nis];
      if (existing) {
        newDraft[s.nis] = {
          status: existing.status || '',
          keterangan: existing.keterangan || ''
        };
      } else {
        newDraft[s.nis] = { status: '', keterangan: '' };
      }
    });
    state.draft = newDraft;

    renderStudentList();
    updateDuplicateBanner();
    updateCounters();
    setConnectionStatus('ready', `${state.siswaAll.length} siswa aktif`);
  } catch (err) {
    console.error(err);
    setConnectionStatus('error', 'Gagal terhubung');
    renderStudentEmpty(err.message);
    showToast(err.message, 'error');
  } finally {
    state.isLoadingSiswa = false;
    setInputControlsDisabled(false);
  }
}

function populateKelasSelects(kelasList) {
  const prevInput = el.inputKelas.value || 'SEMUA';
  const prevRekap = el.rekapKelas.value || 'SEMUA';

  const optionsHtml =
    '<option value="SEMUA">Semua Kelas</option>' +
    kelasList
      .map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`)
      .join('');

  el.inputKelas.innerHTML = optionsHtml;
  el.rekapKelas.innerHTML = optionsHtml;

  el.inputKelas.value = kelasList.includes(prevInput) ? prevInput : 'SEMUA';
  el.rekapKelas.value = kelasList.includes(prevRekap) ? prevRekap : 'SEMUA';
  state.selectedKelas = el.inputKelas.value;
}

function getVisibleSiswa() {
  if (state.selectedKelas === 'SEMUA') return state.siswaAll;
  return state.siswaAll.filter((s) => s.kelas === state.selectedKelas);
}

function renderStudentLoading() {
  el.studentList.innerHTML = `
    <div class="state-box">
      <div class="loader-ring"></div>
      <p>Mengambil data siswa &amp; status absensi...</p>
    </div>
  `;
}

function renderStudentEmpty(message) {
  el.studentList.innerHTML = `
    <div class="state-box">
      <p>${escapeHtml(message)}</p>
    </div>
  `;
}

function renderStudentList() {
  const visible = getVisibleSiswa();

  if (visible.length === 0) {
    renderStudentEmpty('Tidak ada siswa aktif untuk filter kelas ini.');
    return;
  }

  const html = visible
    .map((s) => {
      const nisEsc = escapeHtml(s.nis);
      const entry = state.draft[s.nis] || { status: '', keterangan: '' };
      const existing = Boolean(state.existingAbsensi[s.nis]);
      const initials = getInitials(s.nama);
      const jkLabel = s.jenisKelamin ? ` • ${escapeHtml(s.jenisKelamin)}` : '';

      const buttons = ['H', 'S', 'I', 'A']
        .map((code) => {
          const activeClass = entry.status === code ? 'active' : '';
          return `<button type="button" class="status-btn ${activeClass}" data-nis="${nisEsc}" data-status="${code}">${code} • ${STATUS_LABEL[code]}</button>`;
        })
        .join('');

      return `
        <article class="student-card ${entry.status ? 'has-status' : ''}" data-card-nis="${nisEsc}">
          <div class="student-top">
            <div class="student-identity">
              <div class="avatar">${escapeHtml(initials)}</div>
              <div class="student-meta">
                <p class="student-name">${escapeHtml(s.nama)}</p>
                <p class="student-sub">NIS ${nisEsc} • ${escapeHtml(s.kelas)}${jkLabel}</p>
              </div>
            </div>
            ${existing ? '<span class="saved-tag">Tercatat</span>' : ''}
          </div>
          <div class="status-group">${buttons}</div>
          <input
            type="text"
            class="note-input"
            data-note-nis="${nisEsc}"
            placeholder="Keterangan opsional (mis. demam, izin keluarga)"
            value="${escapeHtml(entry.keterangan)}"
          >
        </article>
      `;
    })
    .join('');

  el.studentList.innerHTML = html;

  // Bind event per kartu tanpa render ulang saat mengetik keterangan
  el.studentList.querySelectorAll('.status-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isSubmitting) return;
      const nis = btn.dataset.nis;
      const status = btn.dataset.status;

      if (!state.draft[nis]) state.draft[nis] = { status: '', keterangan: '' };
      state.draft[nis].status = status;

      const card = btn.closest('.student-card');
      card.classList.add('has-status');
      card.querySelectorAll('.status-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.status === status);
      });

      updateCounters();
    });
  });

  el.studentList.querySelectorAll('.note-input').forEach((input) => {
    input.addEventListener('input', () => {
      const nis = input.dataset.noteNis;
      if (!state.draft[nis]) state.draft[nis] = { status: '', keterangan: '' };
      state.draft[nis].keterangan = input.value;
    });
  });
}

function setAllHadir() {
  const visible = getVisibleSiswa();
  if (visible.length === 0) return;

  visible.forEach((s) => {
    if (!state.draft[s.nis]) state.draft[s.nis] = { status: 'H', keterangan: '' };
    state.draft[s.nis].status = 'H';
  });

  renderStudentList();
  updateCounters();
  showToast(`${visible.length} siswa diset Hadir (H).`, 'success');
}

function resetVisibleDraft() {
  const visible = getVisibleSiswa();
  if (visible.length === 0) return;

  visible.forEach((s) => {
    state.draft[s.nis] = { status: '', keterangan: '' };
  });

  renderStudentList();
  updateCounters();
  showToast('Pilihan pada daftar saat ini direset.', 'warning');
}

function updateDuplicateBanner() {
  const visible = getVisibleSiswa();
  const savedCount = visible.filter((s) => Boolean(state.existingAbsensi[s.nis])).length;

  if (savedCount > 0) {
    el.dupText.textContent = `Perhatian: ${savedCount} siswa sudah memiliki absensi pada tanggal ${state.selectedDate}. Pilih tindakan saat menyimpan:`;
    el.dupBanner.classList.remove('hidden');
  } else {
    el.dupBanner.classList.add('hidden');
  }
}

function updateCounters() {
  const visible = getVisibleSiswa();
  const counts = { H: 0, S: 0, I: 0, A: 0 };
  let filled = 0;

  visible.forEach((s) => {
    const st = state.draft[s.nis]?.status;
    if (st && Object.prototype.hasOwnProperty.call(counts, st)) {
      counts[st] += 1;
      filled += 1;
    }
  });

  el.countH.textContent = counts.H;
  el.countS.textContent = counts.S;
  el.countI.textContent = counts.I;
  el.countA.textContent = counts.A;
  el.countTotal.textContent = visible.length;

  el.saveProgressText.textContent = `${filled} dari ${visible.length} siswa dipilih`;
}

async function handleSaveAbsensi() {
  if (state.isSubmitting || state.isLoadingSiswa) return;
  if (!isUrlConfigured()) {
    return showToast('Atur GAS_WEB_APP_URL di app.js terlebih dahulu.', 'warning');
  }

  const visible = getVisibleSiswa();
  const records = [];

  visible.forEach((s) => {
    const draftItem = state.draft[s.nis];
    if (draftItem && ['H', 'S', 'I', 'A'].includes(draftItem.status)) {
      records.push({
        nis: s.nis,
        nama: s.nama,
        kelas: s.kelas,
        tanggal: state.selectedDate,
        status: draftItem.status,
        keterangan: (draftItem.keterangan || '').trim()
      });
    }
  });

  if (records.length === 0) {
    return showToast('Pilih minimal satu status siswa (H/S/I/A) sebelum menyimpan.', 'warning');
  }

  const belumDipilih = visible.length - records.length;
  if (belumDipilih > 0) {
    const ok = confirm(
      `Ada ${belumDipilih} siswa belum dipilih statusnya. Tetap simpan ${records.length} siswa yang sudah dipilih?`
    );
    if (!ok) return;
  }

  // Mulai state loading (cegah double-submit)
  state.isSubmitting = true;
  setButtonLoading(el.btnSimpan, true, 'Menyimpan...');
  setInputControlsDisabled(true);
  setConnectionStatus('loading', 'Menyimpan absensi...');

  try {
    const result = await apiPost({
      action: 'simpanAbsensi',
      mode: state.duplicateMode,
      tanggal: state.selectedDate,
      records: records
    });

    if (result.status === 'error') {
      throw new Error(result.message || 'Server menolak data.');
    }

    const toastType = result.status === 'warning' ? 'warning' : 'success';
    showToast(result.message || 'Absensi berhasil disimpan.', toastType);

    // Perbarui cache eksisting lokal bila tidak dilewati
    if (result.status === 'success') {
      records.forEach((rec) => {
        if (state.duplicateMode === 'skip' && state.existingAbsensi[rec.nis]) return;
        state.existingAbsensi[rec.nis] = {
          tanggal: rec.tanggal,
          status: rec.status,
          keterangan: rec.keterangan
        };
      });
      // Tandai agar tab Rekap memuat data terbaru saat dibuka kembali
      state.rekapLoadedOnce = false;
      renderStudentList();
      updateDuplicateBanner();
    }

    setConnectionStatus('ready', `${state.siswaAll.length} siswa aktif`);
  } catch (err) {
    console.error(err);
    setConnectionStatus('error', 'Gagal menyimpan');
    showToast(err.message, 'error');
  } finally {
    state.isSubmitting = false;
    setButtonLoading(el.btnSimpan, false, 'Simpan Absensi');
    setInputControlsDisabled(false);
  }
}

/* ===========================
 * HALAMAN REKAP
 * =========================== */

async function loadRekap() {
  if (state.isLoadingRekap) return;
  if (!isUrlConfigured()) {
    return showToast('Atur GAS_WEB_APP_URL di app.js terlebih dahulu.', 'warning');
  }

  const kelas = el.rekapKelas.value || 'SEMUA';
  const bulan = el.rekapBulan.value || getCurrentMonthLocal();

  state.isLoadingRekap = true;
  setButtonLoading(el.btnLoadRekap, true, 'Memuat Rekap...');
  el.btnRefresh.disabled = true;
  setConnectionStatus('loading', 'Memuat rekap...');
  el.rekapTableBody.innerHTML =
    '<tr><td colspan="10" class="table-empty">Memuat data rekap...</td></tr>';

  try {
    const data = await apiGet({
      action: 'getRekap',
      kelas: kelas,
      bulan: bulan
    });

    if (data.status !== 'success') {
      throw new Error(data.message || 'Gagal mengambil rekap.');
    }

    if (Array.isArray(data.kelasList) && data.kelasList.length > 0 && state.kelasList.length === 0) {
      state.kelasList = data.kelasList;
      populateKelasSelects(data.kelasList);
      el.rekapKelas.value = kelas;
    }

    const summary = data.summary || {};
    el.rekapAvg.textContent = `${summary.rataRataPersen ?? 0}%`;
    el.rekapTotalH.textContent = summary.totalH ?? 0;
    el.rekapTotalSI.textContent = (summary.totalS ?? 0) + (summary.totalI ?? 0);
    el.rekapTotalA.textContent = summary.totalA ?? 0;
    el.rekapHariEfektif.textContent = `${summary.hariEfektif ?? 0} hari efektif tercatat`;

    renderRekapTable(Array.isArray(data.rekap) ? data.rekap : []);
    state.rekapLoadedOnce = true;
    setConnectionStatus('ready', `Rekap ${bulan}`);
  } catch (err) {
    console.error(err);
    setConnectionStatus('error', 'Gagal memuat rekap');
    el.rekapTableBody.innerHTML =
      `<tr><td colspan="10" class="table-empty">${escapeHtml(err.message)}</td></tr>`;
    showToast(err.message, 'error');
  } finally {
    state.isLoadingRekap = false;
    setButtonLoading(el.btnLoadRekap, false, 'Tampilkan Rekap');
    el.btnRefresh.disabled = false;
  }
}

function renderRekapTable(rows) {
  if (rows.length === 0) {
    el.rekapTableBody.innerHTML =
      '<tr><td colspan="10" class="table-empty">Belum ada data siswa atau absensi pada bulan ini.</td></tr>';
    return;
  }

  el.rekapTableBody.innerHTML = rows
    .map((r, idx) => {
      const pct = Number(r.persentase || 0);
      const badgeClass = pct >= 85 ? 'pct-high' : pct >= 70 ? 'pct-mid' : 'pct-low';

      return `
        <tr>
          <td class="num">${idx + 1}</td>
          <td>${escapeHtml(r.nis)}</td>
          <td>${escapeHtml(r.nama)}</td>
          <td>${escapeHtml(r.kelas)}</td>
          <td class="num">${r.H}</td>
          <td class="num">${r.S}</td>
          <td class="num">${r.I}</td>
          <td class="num">${r.A}</td>
          <td class="num">${r.totalHari}</td>
          <td class="num"><span class="pct-badge ${badgeClass}">${pct}%</span></td>
        </tr>
      `;
    })
    .join('');
}

/* ===========================
 * UTILITAS UI & TANGGAL
 * =========================== */

function setInputControlsDisabled(disabled) {
  el.btnRefresh.disabled = disabled;
  el.inputKelas.disabled = disabled;
  el.inputTanggal.disabled = disabled;
  el.btnSetHadir.disabled = disabled;
  el.btnResetDraft.disabled = disabled;
  el.btnSimpan.disabled = disabled;
}

function setButtonLoading(btn, isLoading, text) {
  const spinner = btn.querySelector('.btn-spinner');
  const label = btn.querySelector('.btn-label');
  btn.disabled = isLoading;
  if (spinner) spinner.classList.toggle('hidden', !isLoading);
  if (label && text) label.textContent = text;
}

function setConnectionStatus(mode, text) {
  el.connectionBadge.classList.remove('is-loading', 'is-error');
  if (mode === 'loading') el.connectionBadge.classList.add('is-loading');
  if (mode === 'error') el.connectionBadge.classList.add('is-error');
  el.connectionText.textContent = text;
}

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  el.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 3500);
}

function getTodayLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCurrentMonthLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
