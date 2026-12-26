// Lapisan PWA: service worker, penyimpanan permanen, dan cadangan semua kelas.
(function () {
  'use strict';
  const DB = 'PhysicsOralAssessmentLocal', STORE = 'appSnapshots', FORMAT = 'foa-backup';
  // Kunci penyimpanan yang dipakai masing-masing aplikasi kelas (jangan diubah).
  const CLASSES = {
    x:   { label: 'Kelas X',   db: 'foa_fisika_fase_e_v1_x', ls: 'foa_fisika_fase_e_v1' },
    xi:  { label: 'Kelas XI',  db: 'foa_fluida_v1_xi',       ls: 'foa_fluida_v1' },
    xii: { label: 'Kelas XII', db: 'foa_fluida_v1_xii',      ls: 'foa_fluida_v1_xii' }
  };

  /* ---------- tampilan ---------- */
  const box = document.createElement('div');
  box.id = 'pwa-backup';
  box.style.cssText = 'width:min(100%,900px);text-align:center;border-top:1px solid #ffffff40;padding-top:6px';
  box.innerHTML =
    '<button type="button" class="back" id="bk-save">&#11015; Unduh cadangan</button> ' +
    '<button type="button" class="back" id="bk-load">&#11014; Pulihkan dari berkas</button>' +
    '<input type="file" id="bk-file" accept=".json,application/json" hidden>' +
    '<p id="bk-status" style="font-size:13px;margin:10px 0 0"></p>';
  document.getElementById('choose').appendChild(box);
  const $ = id => document.getElementById(id);

  /* ---------- service worker & penyimpanan permanen ---------- */
  const state = { offline: 'menyiapkan mode offline...', persist: '' };
  const show = () => { $('bk-status').textContent = [state.offline, state.persist].filter(Boolean).join(' · '); };
  show();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then(() => navigator.serviceWorker.ready)
      .then(async () => {
        const names = (await caches.keys()).filter(n => n.startsWith('foa-pwa-'));
        state.offline = 'Siap dipakai offline (' + names.map(n => n.slice(8)).join(', ') + ')';
        show();
      })
      .catch(err => { state.offline = 'Mode offline gagal disiapkan'; show(); console.warn(err); });
  } else {
    state.offline = 'Mode offline hanya aktif lewat alamat https';
    show();
  }

  async function askPersist() {
    if (!navigator.storage || !navigator.storage.persist) return;
    try {
      const ok = (await navigator.storage.persisted()) || (await navigator.storage.persist());
      state.persist = ok ? 'penyimpanan permanen aktif' : 'penyimpanan belum permanen, rutinlah mencadangkan';
      show();
    } catch (e) { console.warn(e); }
  }
  askPersist();
  window.addEventListener('appinstalled', askPersist);

  /* ---------- akses data ---------- */
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

  async function readAll() {
    const db = await openDb(), out = {};
    try {
      for (const k in CLASSES) {
        const rec = await new Promise((res, rej) => {
          const r = db.transaction(STORE, 'readonly').objectStore(STORE).get(CLASSES[k].db);
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        });
        let data = rec && rec.data;
        if (!data) { try { data = JSON.parse(localStorage.getItem(CLASSES[k].ls)); } catch (e) {} }
        if (data && Array.isArray(data.students)) out[k] = data;
      }
    } finally { db.close(); }
    return out;
  }

  async function writeAll(classes) {
    const db = await openDb();
    try {
      // Satu transaksi: semua kelas tersimpan, atau tidak ada yang berubah.
      await new Promise((res, rej) => {
        const tx = db.transaction(STORE, 'readwrite');
        for (const k in classes) tx.objectStore(STORE).put({ id: CLASSES[k].db, data: classes[k], updatedAt: Date.now() });
        tx.oncomplete = res;
        tx.onerror = tx.onabort = () => rej(tx.error || new Error('transaksi dibatalkan'));
      });
    } finally { db.close(); }
    for (const k in classes) {
      try { localStorage.setItem(CLASSES[k].ls, JSON.stringify(classes[k])); }
      catch (e) { localStorage.removeItem(CLASSES[k].ls); }
    }
  }

  /* ---------- validasi ---------- */
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  function validate(b) {
    if (isObj(b) && Array.isArray(b.students))
      throw new Error('Ini cadangan satu kelas. Pulihkan lewat tombol di dalam kelas tersebut.');
    if (!isObj(b) || b.format !== FORMAT || b.version !== 1 || !isObj(b.classes))
      throw new Error('Bukan berkas cadangan aplikasi ini.');
    const keys = Object.keys(b.classes);
    if (!keys.length) throw new Error('Berkas cadangan kosong.');
    for (const k of keys) {
      if (!Object.prototype.hasOwnProperty.call(CLASSES, k)) throw new Error('Kelas tidak dikenal di berkas cadangan.');
      const d = b.classes[k];
      if (!isObj(d) || !Array.isArray(d.students) || !d.students.every(isObj) ||
          !Array.isArray(d.bank) || !d.bank.every(isObj) ||
          !isObj(d.sess) || !isObj(d.set) || !isObj(d.set.m))
        throw new Error('Data ' + CLASSES[k].label + ' rusak atau tidak lengkap.');
    }
    return keys;
  }

  // PIN pembuat, sama dengan yang dipakai tombol cadangan di dalam kelas.
  function cyrb53(str, seed = 0) {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  let pinOk = false;
  function checkPin() {
    if (pinOk || window.__foaAdminAuthorized === true) return true;
    const p = prompt('Fungsi ini hanya untuk pembuat aplikasi. Masukkan PIN:');
    if (p === null) return false;
    if (cyrb53(p.trim()) === 8042601720589619) return (pinOk = true);
    alert('PIN salah.');
    return false;
  }

  /* ---------- unduh & pulihkan ---------- */
  $('bk-save').onclick = async () => {
    if (!checkPin()) return;
    try {
      const classes = await readAll();
      if (!Object.keys(classes).length) return alert('Belum ada data. Buka salah satu kelas dulu.');
      const now = new Date(), p = n => String(n).padStart(2, '0');
      const stamp = now.getFullYear() + '-' + p(now.getMonth() + 1) + '-' + p(now.getDate()) + '_' + p(now.getHours()) + p(now.getMinutes());
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ format: FORMAT, version: 1, created: now.toISOString(), classes })], { type: 'application/json' }));
      a.download = 'cadangan_fisika_oral_' + stamp + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch (e) { alert('Cadangan gagal dibuat: ' + e.message); }
  };

  $('bk-load').onclick = () => { if (checkPin()) $('bk-file').click(); };

  $('bk-file').onchange = async function () {
    const file = this.files[0];
    this.value = '';
    if (!file) return;
    let backup, keys;
    try {
      try { backup = JSON.parse(await file.text()); }
      catch (e) { throw new Error('Berkas bukan JSON yang utuh.'); }
      keys = validate(backup);
    } catch (e) { return alert(e.message + ' Data tidak diubah.'); }
    const info = keys.map(k => CLASSES[k].label + ': ' + backup.classes[k].students.length + ' siswa, ' + backup.classes[k].bank.length + ' soal').join('\n');
    if (!confirm('Isi cadangan (' + String(backup.created).slice(0, 10) + '):\n' + info + '\n\nData kelas tersebut di perangkat ini akan DIGANTI. Lanjutkan?')) return;
    // Tutup aplikasi kelas yang sedang terbuka agar tidak menimpa hasil pemulihan.
    document.getElementById('frames').textContent = '';
    try {
      await writeAll(backup.classes);
      alert('Data berhasil dipulihkan. Aplikasi akan dimuat ulang.');
    } catch (e) { alert('Pemulihan gagal: ' + e.message); }
    location.reload();
  };
})();
