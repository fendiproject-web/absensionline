// =====================================================================
// TEMPEL URL WEB APP GOOGLE APPS SCRIPT DI SINI (berakhiran /exec)
// =====================================================================
const GAS_WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbyg_RAHlbsHkX78ueCCvtkzv1ZTvZXcnNGSUddsh6Xhd1Vm4Di22KidKzC82g4nH8g/exec';

const state = {
  user: JSON.parse(localStorage.getItem('absen_user') || 'null'),
  data: { users: [], siswa: [], penugasan: [], jadwal: [], absensiHariIni: [], kelasList: [] },
  ddValues: {},
  manualDraft: {},
  qrScanner: null,
  isScanning: false,
  lastScanText: ''
};

document.addEventListener('DOMContentLoaded', () => {
  initClock();
  bindEvents();

  if (state.user) {
    enterApp();
  }
});

function initClock() {
  const tick = () => {
    const el = document.getElementById('live-clock');
    if (el) {
      el.textContent = new Date().toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false });
    }
  };
  tick();
  setInterval(tick, 1000);
}

function bindEvents() {
  // Login
  document.getElementById('toggle-pass').addEventListener('click', () => {
    const inp = document.getElementById('login-password');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  });
  document.getElementById('login-form').addEventListener('submit', handleLogin);
  document.getElementById('btn-logout').addEventListener('click', () => {
    stopScanner();
    localStorage.removeItem('absen_user');
    state.user = null;
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('login-view').classList.remove('hidden');
  });

  // Sidebar & mobile menu
  document.getElementById('btn-menu').addEventListener('click', () => toggleSidebar(true));
  document.getElementById('sidebar-backdrop').addEventListener('click', () => toggleSidebar(false));
  document.querySelectorAll('.side-link').forEach(btn => {
    btn.addEventListener('click', () => {
      switchPage(btn.dataset.page);
      toggleSidebar(false);
    });
  });

  // Close custom dropdown when clicking outside
  document.addEventListener('click', e => {
    if (!e.target.closest('.custom-dd')) {
      document.querySelectorAll('.custom-dd.open').forEach(d => d.classList.remove('open'));
    }
  });

  // Global search filter
  document.getElementById('global-search').addEventListener('input', () => {
    renderQrCards();
    renderManualList();
  });

  // Dashboard
  document.getElementById('dash-bulan').value = new Date().toISOString().slice(0, 7);
  document.getElementById('btn-refresh-dash').addEventListener('click', loadAnalisis);
  document.getElementById('btn-auto-alpha').addEventListener('click', async () => {
    const res = await apiPost({ action: 'runAutoAlpha', tanggal: document.getElementById('absen-tanggal').value });
    toast(res.message, res.status === 'success' ? 'ok' : 'err');
    loadBootstrap();
    loadAnalisis();
  });

  // Absen mode toggle
  document.getElementById('absen-tanggal').value = new Date().toISOString().slice(0, 10);
  document.querySelectorAll('.mode-btn').forEach(b => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      const isScan = b.dataset.mode === 'scan';
      document.getElementById('panel-scan').classList.toggle('hidden', !isScan);
      document.getElementById('panel-manual').classList.toggle('hidden', isScan);
      if (!isScan) {
        stopScanner();
        renderManualList();
      }
    });
  });

  // QR Scan
  document.getElementById('btn-start-scan').addEventListener('click', startScanner);
  document.getElementById('btn-stop-scan').addEventListener('click', stopScanner);
  document.getElementById('btn-nis-quick').addEventListener('click', () => {
    const nis = document.getElementById('input-nis-quick').value.trim();
    if (nis) processScanNis(nis);
  });
  document.getElementById('input-nis-quick').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const nis = e.target.value.trim();
      if (nis) processScanNis(nis);
    }
  });

  // Manual Absen
  document.getElementById('btn-all-hadir').addEventListener('click', () => {
    getFilteredManualSiswa().forEach(s => { state.manualDraft[s.nis] = 'H'; });
    renderManualList();
    toast('Semua siswa pada jadwal ini diset Hadir.', 'ok');
  });
  document.getElementById('btn-simpan-manual').addEventListener('click', saveManualAbsensi);

  // Siswa Modal
  document.getElementById('btn-open-add-siswa').addEventListener('click', () => {
    document.getElementById('modal-siswa').classList.remove('hidden');
  });
  document.getElementById('btn-close-siswa').addEventListener('click', () => {
    document.getElementById('modal-siswa').classList.add('hidden');
  });
  document.getElementById('form-siswa').addEventListener('submit', async e => {
    e.preventDefault();
    const res = await apiPost({
      action: 'saveSiswa',
      nis: document.getElementById('sw-nis').value.trim(),
      nama: document.getElementById('sw-nama').value.trim(),
      kelas: document.getElementById('sw-kelas').value.trim()
    });
    toast(res.message, res.status === 'success' ? 'ok' : 'err');
    if (res.status === 'success') {
      e.target.reset();
      document.getElementById('modal-siswa').classList.add('hidden');
      loadBootstrap();
    }
  });

  // Owner Forms
  document.getElementById('form-jadwal').addEventListener('submit', handleSaveJadwal);
  document.getElementById('form-user').addEventListener('submit', handleSaveUser);
  document.getElementById('form-penugasan').addEventListener('submit', handleSavePenugasan);
  document.getElementById('form-profil').addEventListener('submit', handleUpdateProfile);
}

/* ====== API HELPERS (CORS-SAFE) ====== */
async function apiGet(params) {
  const url = new URL(GAS_WEB_APP_URL);
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') url.searchParams.set(k, v); });
  const res = await fetch(url.toString(), { method: 'GET', redirect: 'follow' });
  return JSON.parse(await res.text());
}

async function apiPost(payload) {
  const res = await fetch(GAS_WEB_APP_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  return JSON.parse(await res.text());
}

/* ====== LOGIN & APP INIT ====== */
async function handleLogin(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-login');
  btn.disabled = true;
  btn.querySelector('.btn-spinner').classList.remove('hidden');

  try {
    const res = await apiPost({
      action: 'login',
      email: document.getElementById('login-email').value.trim(),
      password: document.getElementById('login-password').value.trim()
    });
    if (res.status !== 'success') throw new Error(res.message);

    state.user = res.user;
    localStorage.setItem('absen_user', JSON.stringify(res.user));
    toast('Login berhasil!', 'ok');
    enterApp();
  } catch (err) {
    toast(err.message || 'Gagal login. Cek URL GAS.', 'err');
  } finally {
    btn.disabled = false;
    btn.querySelector('.btn-spinner').classList.add('hidden');
  }
}

function enterApp() {
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');

  const isOwner = state.user.role === 'OWNER';
  document.getElementById('sidebar-role').textContent = state.user.role;
  document.getElementById('top-user-name').textContent = state.user.nama;
  document.getElementById('top-avatar').textContent = state.user.nama.charAt(0).toUpperCase();
  document.getElementById('prof-nama').value = state.user.nama;

  document.querySelectorAll('.owner-only').forEach(el => el.classList.toggle('hidden', !isOwner));

  loadBootstrap();
  loadAnalisis();
}

async function loadBootstrap() {
  try {
    const tanggal = document.getElementById('absen-tanggal').value;
    const res = await apiGet({ action: 'getBootstrap', tanggal });
    if (res.status !== 'success') throw new Error(res.message);
    state.data = res;

    buildDropdowns();
    renderManualList();
    renderQrCards();
    renderJadwalTable();
    renderUsersTable();
    renderPenugasanTable();
  } catch (err) {
    toast('Gagal memuat data: ' + err.message, 'err');
  }
}

/* ====== CUSTOM DROPDOWN BUILDER (NON-NATIVE) ====== */
function renderCustomDropdown(id, options, defaultVal, onChange) {
  const wrap = document.getElementById(id);
  if (!wrap) return;
  const current = state.ddValues[id] ?? defaultVal ?? (options[0]?.value ?? '');
  state.ddValues[id] = current;
  const activeOpt = options.find(o => o.value === current) || options[0] || { label: wrap.dataset.placeholder || 'Pilih' };

  wrap.innerHTML = `
    <button type="button" class="dd-trigger">
      <span>${esc(activeOpt.label)}</span>
      <span class="dd-arrow">▾</span>
    </button>
    <div class="dd-menu">
      ${options.map(o => `<div class="dd-option ${o.value === current ? 'selected' : ''}" data-val="${esc(o.value)}">${esc(o.label)}</div>`).join('')}
    </div>
  `;

  wrap.querySelector('.dd-trigger').addEventListener('click', () => {
    document.querySelectorAll('.custom-dd.open').forEach(d => { if (d !== wrap) d.classList.remove('open'); });
    wrap.classList.toggle('open');
  });

  wrap.querySelectorAll('.dd-option').forEach(opt => {
    opt.addEventListener('click', () => {
      state.ddValues[id] = opt.dataset.val;
      wrap.classList.remove('open');
      renderCustomDropdown(id, options, opt.dataset.val, onChange);
      if (onChange) onChange(opt.dataset.val);
    });
  });
}

function buildDropdowns() {
  const kelasOpts = [{ value: 'SEMUA', label: 'Semua Kelas' }, ...state.data.kelasList.map(k => ({ value: k, label: k }))];
  renderCustomDropdown('dd-dash-kelas', kelasOpts, 'SEMUA', loadAnalisis);
  renderCustomDropdown('dd-qr-kelas', kelasOpts, 'SEMUA', renderQrCards);

  const jadwalVisible = state.user.role === 'OWNER'
    ? state.data.jadwal
    : state.data.jadwal.filter(j => j.userIdGuru === state.user.userId);
  const jadwalOpts = jadwalVisible.map(j => ({
    value: j.idJadwal,
    label: `${j.kelas} — ${j.mapel} (${j.jamMulai}-${j.jamSelesai})`
  }));
  if (jadwalOpts.length === 0) jadwalOpts.push({ value: '', label: 'Belum ada jadwal' });
  renderCustomDropdown('dd-absen-jadwal', jadwalOpts, jadwalOpts[0].value, renderManualList);

  const hariOpts = ['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'].map(h => ({ value: h, label: h }));
  renderCustomDropdown('dd-jdw-hari', hariOpts, state.data.serverTime?.hari || 'Senin');

  const guruOpts = state.data.users.map(u => ({ value: u.userId, label: `${u.nama} (${u.role})` }));
  renderCustomDropdown('dd-jdw-guru', guruOpts, guruOpts[0]?.value || '');
  renderCustomDropdown('dd-tgs-guru', guruOpts, guruOpts[0]?.value || '');
  renderCustomDropdown('dd-usr-role', [
    { value: 'GURU', label: 'Guru / Wali Kelas' },
    { value: 'ADMIN', label: 'Admin' },
    { value: 'OWNER', label: 'Owner / Kepala Sekolah' }
  ], 'GURU');
  renderCustomDropdown('dd-tgs-tipe', [
    { value: 'MAPEL', label: 'Guru Mata Pelajaran' },
    { value: 'WALIKELAS', label: 'Wali Kelas (Semua Mapel)' }
  ], 'MAPEL');
}

/* ====== DASHBOARD ANALISIS ====== */
async function loadAnalisis() {
  const kelas = state.ddValues['dd-dash-kelas'] || 'SEMUA';
  const bulan = document.getElementById('dash-bulan').value;
  try {
    const res = await apiGet({ action: 'getAnalisis', kelas, bulan });
    if (res.status !== 'success') throw new Error(res.message);

    document.getElementById('kpi-h').textContent = res.totals.H;
    document.getElementById('kpi-l').textContent = res.totals.L;
    document.getElementById('kpi-si').textContent = res.totals.S + res.totals.I;
    document.getElementById('kpi-a').textContent = res.totals.A;

    // Render Bar Chart
    const chart = document.getElementById('class-chart');
    if (res.kelasStats.length === 0) {
      chart.innerHTML = '<p class="muted">Belum ada data absensi pada bulan ini.</p>';
    } else {
      const maxPct = Math.max(...res.kelasStats.map(k => k.persenHadir));
      chart.innerHTML = res.kelasStats.map(k => `
        <div class="bar-col ${k.persenHadir === maxPct && maxPct > 0 ? 'top' : ''}">
          <span class="bar-val">${k.persenHadir}%</span>
          <div class="bar-track"><div class="bar-fill" style="height:${Math.max(6, k.persenHadir)}%"></div></div>
          <span class="bar-label">${esc(k.kelas)}</span>
        </div>
      `).join('');
    }

    // Render Table
    const tbody = document.getElementById('analisis-tbody');
    tbody.innerHTML = res.siswaStats.length === 0
      ? '<tr><td colspan="9" class="empty-cell">Belum ada data.</td></tr>'
      : res.siswaStats.map(s => `
        <tr>
          <td>${esc(s.nis)}</td><td><b>${esc(s.nama)}</b></td><td>${esc(s.kelas)}</td>
          <td>${s.H}</td><td>${s.L}</td><td>${s.S}</td><td>${s.I}</td><td>${s.A}</td>
          <td><span class="badge-pct">${s.persenHadir}%</span></td>
        </tr>`).join('');
  } catch (err) {
    toast(err.message, 'err');
  }
}

/* ====== SCAN QR & MANUAL ABSEN ====== */
function startScanner() {
  if (state.isScanning || typeof Html5Qrcode === 'undefined') return toast('Scanner belum siap.', 'err');
  state.qrScanner = new Html5Qrcode('qr-reader');
  state.qrScanner.start(
    { facingMode: 'environment' },
    { fps: 10, qrbox: { width: 220, height: 220 } },
    decodedText => {
      if (decodedText === state.lastScanText) return;
      state.lastScanText = decodedText;
      setTimeout(() => { state.lastScanText = ''; }, 3000);
      processScanNis(decodedText.trim());
    }
  ).then(() => {
    state.isScanning = true;
    document.getElementById('btn-start-scan').classList.add('hidden');
    document.getElementById('btn-stop-scan').classList.remove('hidden');
  }).catch(() => toast('Izin kamera ditolak atau tidak tersedia.', 'err'));
}

function stopScanner() {
  if (state.qrScanner && state.isScanning) {
    state.qrScanner.stop().catch(() => {});
    state.isScanning = false;
  }
  document.getElementById('btn-start-scan').classList.remove('hidden');
  document.getElementById('btn-stop-scan').classList.add('hidden');
}

async function processScanNis(nis) {
  const resBox = document.getElementById('scan-result');
  resBox.classList.remove('hidden');
  resBox.textContent = 'Memproses scan...';

  const res = await apiPost({
    action: 'scanAbsen',
    nis,
    idJadwal: state.ddValues['dd-absen-jadwal'] || '',
    tanggal: document.getElementById('absen-tanggal').value,
    userIdGuru: state.user.userId,
    namaGuru: state.user.nama
  });

  resBox.textContent = res.message;
  document.getElementById('input-nis-quick').value = '';
  toast(res.message, res.status === 'success' ? 'ok' : 'err');
}

function getFilteredManualSiswa() {
  const jId = state.ddValues['dd-absen-jadwal'];
  const jadwal = state.data.jadwal.find(j => j.idJadwal === jId);
  const q = document.getElementById('global-search').value.toLowerCase();
  return state.data.siswa.filter(s => {
    if (jadwal && s.kelas !== jadwal.kelas) return false;
    if (q && !`${s.nama} ${s.nis} ${s.kelas}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

function renderManualList() {
  const list = document.getElementById('manual-list');
  const siswa = getFilteredManualSiswa();
  list.innerHTML = siswa.length === 0
    ? '<p class="muted">Tidak ada siswa untuk jadwal ini.</p>'
    : siswa.map(s => {
      const cur = state.manualDraft[s.nis] || '';
      return `
        <div class="st-card">
          <div><div class="st-name">${esc(s.nama)}</div><div class="st-meta">NIS ${esc(s.nis)} • ${esc(s.kelas)}</div></div>
          <div class="st-btns">
            ${['H','L','S','I','A'].map(st => `<button type="button" class="st-btn ${cur===st?'active':''}" data-nis="${esc(s.nis)}" data-s="${st}">${st}</button>`).join('')}
          </div>
        </div>`;
    }).join('');

  list.querySelectorAll('.st-btn').forEach(b => {
    b.addEventListener('click', () => {
      state.manualDraft[b.dataset.nis] = b.dataset.s;
      renderManualList();
    });
  });
}

async function saveManualAbsensi() {
  const jId = state.ddValues['dd-absen-jadwal'];
  const jadwal = state.data.jadwal.find(j => j.idJadwal === jId);
  const records = getFilteredManualSiswa()
    .filter(s => state.manualDraft[s.nis])
    .map(s => ({
      nis: s.nis, namaSiswa: s.nama, kelas: s.kelas,
      mapel: jadwal ? jadwal.mapel : 'Umum',
      idJadwal: jadwal ? jadwal.idJadwal : 'MANUAL',
      status: state.manualDraft[s.nis]
    }));

  if (records.length === 0) return toast('Pilih status minimal 1 siswa.', 'err');
  const res = await apiPost({
    action: 'simpanAbsensi',
    tanggal: document.getElementById('absen-tanggal').value,
    userIdGuru: state.user.userId,
    namaGuru: state.user.nama,
    records
  });
  toast(res.message, res.status === 'success' ? 'ok' : 'err');
}

/* ====== KARTU QR SISWA & DOWNLOAD PNG ====== */
function renderQrCards() {
  const grid = document.getElementById('qr-cards-grid');
  const filterKelas = state.ddValues['dd-qr-kelas'] || 'SEMUA';
  const q = document.getElementById('global-search').value.toLowerCase();
  const list = state.data.siswa.filter(s =>
    (filterKelas === 'SEMUA' || s.kelas === filterKelas) &&
    (!q || `${s.nama} ${s.nis} ${s.kelas}`.toLowerCase().includes(q))
  );

  grid.innerHTML = list.map(s => `
    <div class="qr-card">
      <div class="qr-box" id="qr-${esc(s.nis)}"></div>
      <div class="qr-name">${esc(s.nama)}</div>
      <div class="qr-meta">NIS: ${esc(s.nis)} • ${esc(s.kelas)}</div>
      <button type="button" class="btn-soft-teal btn-sm" onclick="downloadQrCard('${esc(s.nis)}','${esc(s.nama)}','${esc(s.kelas)}')">Download Kartu</button>
    </div>`).join('');

  if (typeof QRCode !== 'undefined') {
    list.forEach(s => {
      const box = document.getElementById(`qr-${s.nis}`);
      if (box) new QRCode(box, { text: s.nis, width: 120, height: 120 });
    });
  }
}

window.downloadQrCard = function(nis, nama, kelas) {
  const qrCanvas = document.querySelector(`#qr-${nis} canvas`);
  if (!qrCanvas) return toast('QR belum siap.', 'err');

  const card = document.createElement('canvas');
  card.width = 420; card.height = 520;
  const ctx = card.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 420, 520);
  ctx.fillStyle = '#249c96'; ctx.fillRect(0, 0, 420, 82);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('KARTU ABSENSI SISWA', 210, 50);

  ctx.drawImage(qrCanvas, 100, 118, 220, 220);

  ctx.fillStyle = '#0f2537'; ctx.font = 'bold 26px sans-serif'; ctx.fillText(nama, 210, 395);
  ctx.fillStyle = '#6c8093'; ctx.font = '20px sans-serif';
  ctx.fillText(`NIS: ${nis}`, 210, 432);
  ctx.fillText(`Kelas: ${kelas}`, 210, 464);

  const a = document.createElement('a');
  a.download = `QR-${nis}-${nama.replace(/\s+/g, '_')}.png`;
  a.href = card.toDataURL('image/png');
  a.click();
};

/* ====== OWNER CRUD ====== */
async function handleSaveJadwal(e) {
  e.preventDefault();
  const guru = state.data.users.find(u => u.userId === state.ddValues['dd-jdw-guru']);
  const res = await apiPost({
    action: 'saveJadwal',
    hari: state.ddValues['dd-jdw-hari'],
    kelas: document.getElementById('jdw-kelas').value.trim(),
    mapel: document.getElementById('jdw-mapel').value.trim(),
    userIdGuru: guru?.userId || '',
    namaGuru: guru?.nama || '',
    jamMulai: document.getElementById('jdw-mulai').value,
    batasTerlambat: document.getElementById('jdw-batas').value,
    jamSelesai: document.getElementById('jdw-selesai').value
  });
  toast(res.message, res.status === 'success' ? 'ok' : 'err');
  if (res.status === 'success') { e.target.reset(); loadBootstrap(); }
}

function renderJadwalTable() {
  document.getElementById('jadwal-tbody').innerHTML = state.data.jadwal.map(j => `
    <tr>
      <td>${esc(j.hari)}</td><td>${esc(j.kelas)}</td><td>${esc(j.mapel)}</td><td>${esc(j.namaGuru)}</td>
      <td>${esc(j.jamMulai)}</td><td>${esc(j.batasTerlambat)}</td><td>${esc(j.jamSelesai)}</td>
      <td><button class="btn-danger" onclick="delJadwal('${esc(j.idJadwal)}')">Hapus</button></td>
    </tr>`).join('') || '<tr><td colspan="8" class="empty-cell">Belum ada jadwal.</td></tr>';
}
window.delJadwal = async id => { const r = await apiPost({ action: 'deleteJadwal', idJadwal: id }); toast(r.message, 'ok'); loadBootstrap(); };

async function handleSaveUser(e) {
  e.preventDefault();
  const res = await apiPost({
    action: 'saveUser',
    userId: document.getElementById('usr-id').value,
    nama: document.getElementById('usr-nama').value.trim(),
    email: document.getElementById('usr-email').value.trim(),
    password: document.getElementById('usr-pass').value.trim(),
    role: state.ddValues['dd-usr-role']
  });
  toast(res.message, res.status === 'success' ? 'ok' : 'err');
  if (res.status === 'success') { e.target.reset(); document.getElementById('usr-id').value = ''; loadBootstrap(); }
}

function renderUsersTable() {
  document.getElementById('users-tbody').innerHTML = state.data.users.map(u => `
    <tr>
      <td><b>${esc(u.nama)}</b></td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${esc(u.status)}</td>
      <td><button class="btn-danger" onclick="delUser('${esc(u.userId)}')">Hapus</button></td>
    </tr>`).join('');
}
window.delUser = async id => { const r = await apiPost({ action: 'deleteUser', userId: id }); toast(r.message, 'ok'); loadBootstrap(); };

async function handleSavePenugasan(e) {
  e.preventDefault();
  const guru = state.data.users.find(u => u.userId === state.ddValues['dd-tgs-guru']);
  const res = await apiPost({
    action: 'savePenugasan',
    userId: guru?.userId || '',
    namaGuru: guru?.nama || '',
    tipe: state.ddValues['dd-tgs-tipe'],
    kelas: document.getElementById('tgs-kelas').value.trim(),
    mapel: document.getElementById('tgs-mapel').value.trim()
  });
  toast(res.message, res.status === 'success' ? 'ok' : 'err');
  if (res.status === 'success') { e.target.reset(); loadBootstrap(); }
}

function renderPenugasanTable() {
  document.getElementById('penugasan-tbody').innerHTML = state.data.penugasan.map(t => `
    <tr>
      <td>${esc(t.namaGuru)}</td><td>${esc(t.tipe)}</td><td>${esc(t.kelas)}</td><td>${esc(t.mapel)}</td>
      <td><button class="btn-danger" onclick="delTgs('${esc(t.idTugas)}')">Hapus</button></td>
    </tr>`).join('') || '<tr><td colspan="5" class="empty-cell">Belum ada penugasan.</td></tr>';
}
window.delTgs = async id => { const r = await apiPost({ action: 'deletePenugasan', idTugas: id }); toast(r.message, 'ok'); loadBootstrap(); };

async function handleUpdateProfile(e) {
  e.preventDefault();
  const res = await apiPost({
    action: 'updateProfile',
    userId: state.user.userId,
    nama: document.getElementById('prof-nama').value.trim(),
    password: document.getElementById('prof-pass').value.trim()
  });
  toast(res.message, res.status === 'success' ? 'ok' : 'err');
  if (res.status === 'success') {
    state.user = res.user;
    localStorage.setItem('absen_user', JSON.stringify(res.user));
    document.getElementById('top-user-name').textContent = res.user.nama;
    document.getElementById('prof-pass').value = '';
  }
}

/* ====== NAV & UTIL ====== */
function switchPage(page) {
  document.querySelectorAll('.side-link').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  document.querySelectorAll('.view-page').forEach(p => p.classList.add('hidden'));
  document.getElementById(`page-${page}`).classList.remove('hidden');
  if (page !== 'absen') stopScanner();
  if (page === 'dashboard') loadAnalisis();
  if (page === 'qr-siswa') renderQrCards();
}

function toggleSidebar(open) {
  document.getElementById('sidebar').classList.toggle('open', open);
  document.getElementById('sidebar-backdrop').classList.toggle('hidden', !open);
}

function toast(msg, type = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.getElementById('toast-wrap').appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function esc(v) {
  return String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
