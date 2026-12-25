/**
 * =====================================================================
 * KONFIGURASI UTAMA v3 — PRESENSI, DASHBOARD & FOTO AKTIVITAS CS
 * =====================================================================
 * File ini dibaca bersama oleh:
 *  - index.html (Login & Dashboard Petugas + Upload Foto Aktivitas)
 *  - admin.html (Panel Admin + Preview Foto Aktivitas)
 *
 * CARA SAMBUNG KE GOOGLE SHEETS:
 * Tempel URL Web App Google Apps Script Anda (berakhiran /exec) di antara
 * tanda kutip pada GOOGLE_SCRIPT_URL di bawah ini, lalu Commit di GitHub.
 */

const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzERjcwagXnt_R5X_Y2mhMIBw0AWmohpMTNsfH4Ppzz5RAAWYjAEOOCinZMEgHr449Y4Q/exec"; // Contoh: "https://script.google.com/macros/s/AKfycb.../exec"

/**
 * Pengaturan & Akun Bawaan (hanya dipakai jika Mode Lokal / belum konek Sheets)
 */
const DEFAULT_SETTINGS = {
  officeName: "Kantor Pusat",
  officeLat: -8.650000,
  officeLng: 115.212629,
  maxRadius: 1000,
  adminPin: "1234",
  enableSimulation: true
};

const DEFAULT_STAFF = [
  { id: "STF-001", name: "Budi Santoso", phone: "081200000001", pin: "1234", area: "Shift Pagi - Lantai 1", status: "Aktif" },
  { id: "STF-002", name: "Siti Rahayu", phone: "081200000002", pin: "1234", area: "Shift Pagi - Lantai 2", status: "Aktif" },
  { id: "STF-003", name: "Agus Pratama", phone: "081200000003", pin: "1234", area: "Shift Siang - Lobi", status: "Aktif" }
];

window.PresensiCore = (function () {
  const KEYS = {
    RECORDS: "presensi_cs_v2_records",
    STAFF: "presensi_cs_v2_staff",
    ACTIVITIES: "presensi_cs_v2_activities",
    SETTINGS: "presensi_cs_v2_settings",
    LOCAL_URL: "presensi_cs_v2_gas_url",
    STAFF_SESSION: "presensi_cs_v2_staff_session"
  };

  function getConfigScriptUrl() {
    return (typeof GOOGLE_SCRIPT_URL === "string" ? GOOGLE_SCRIPT_URL : "").trim();
  }

  function getLocalScriptUrl() {
    try {
      return (localStorage.getItem(KEYS.LOCAL_URL) || "").trim();
    } catch (e) {
      return "";
    }
  }

  function setLocalScriptUrl(url) {
    try {
      const clean = (url || "").trim();
      if (clean) localStorage.setItem(KEYS.LOCAL_URL, clean);
      else localStorage.removeItem(KEYS.LOCAL_URL);
    } catch (e) {
      console.error("Gagal simpan URL lokal:", e);
    }
  }

  function getActiveScriptUrl() {
    return getConfigScriptUrl() || getLocalScriptUrl();
  }

  function getUrlSource() {
    if (getConfigScriptUrl()) return "config";
    if (getLocalScriptUrl()) return "local";
    return "none";
  }

  function normalizePhone(raw) {
    let digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.startsWith("62")) digits = "0" + digits.slice(2);
    else if (digits.startsWith("8")) digits = "0" + digits;
    return digits;
  }

  function formatPhoneDisplay(phone) {
    const p = normalizePhone(phone);
    if (p.length >= 10) {
      return p.replace(/(\d{4})(\d{4})(\d+)/, "$1-$2-$3");
    }
    return p || "-";
  }

  function getLocalISODate(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getCurrentMonthKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }

  function getLocalTimeString(dateObj = new Date()) {
    const h = String(dateObj.getHours()).padStart(2, "0");
    const m = String(dateObj.getMinutes()).padStart(2, "0");
    const s = String(dateObj.getSeconds()).padStart(2, "0");
    return `${h}:${m}:${s}`;
  }

  function formatDateIndonesian(isoDate) {
    if (!isoDate) return "-";
    const parts = String(isoDate).split("-");
    if (parts.length !== 3) return isoDate;
    const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(dt.getTime())) return isoDate;
    return dt.toLocaleDateString("id-ID", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric"
    });
  }

  function formatMonthIndonesian(ym) {
    if (!ym || !String(ym).includes("-")) return ym || "-";
    const parts = String(ym).split("-");
    const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
    if (isNaN(dt.getTime())) return ym;
    return dt.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  function formatDistance(meters) {
    const num = Number(meters);
    if (isNaN(num)) return "-";
    if (num >= 1000) return `${(num / 1000).toFixed(2).replace(".", ",")} km`;
    return `${Math.round(num).toLocaleString("id-ID")} m`;
  }

  function generateId(prefix = "PRS") {
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `${prefix}-${Date.now().toString().slice(-6)}-${rand}`;
  }

  function normalizeSettings(raw) {
    const merged = Object.assign({}, DEFAULT_SETTINGS, raw || {});
    merged.officeLat = parseFloat(merged.officeLat);
    merged.officeLng = parseFloat(merged.officeLng);
    merged.maxRadius = parseInt(merged.maxRadius, 10);
    if (isNaN(merged.officeLat)) merged.officeLat = DEFAULT_SETTINGS.officeLat;
    if (isNaN(merged.officeLng)) merged.officeLng = DEFAULT_SETTINGS.officeLng;
    if (isNaN(merged.maxRadius) || merged.maxRadius < 50) merged.maxRadius = DEFAULT_SETTINGS.maxRadius;
    merged.adminPin = String(merged.adminPin || DEFAULT_SETTINGS.adminPin).trim();
    merged.enableSimulation = merged.enableSimulation === true || merged.enableSimulation === "true" || merged.enableSimulation === "TRUE";
    return merged;
  }

  /* ==================== KOMPRESI FOTO CLIENT-SIDE ==================== */
  function compressImageFile(file, maxDimension = 1024, quality = 0.74) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith("image/")) {
        reject(new Error("File harus berupa gambar (JPG/PNG/WEBP)."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Gagal membaca file foto."));
      reader.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error("Format gambar tidak didukung browser."));
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxDimension || h > maxDimension) {
            if (w >= h) {
              h = Math.round((h * maxDimension) / w);
              w = maxDimension;
            } else {
              w = Math.round((w * maxDimension) / h);
              h = maxDimension;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          const approxKB = Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
          resolve({ dataUrl, width: w, height: h, sizeKB: approxKB });
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ==================== SESI PETUGAS ==================== */
  function saveStaffSession(phone, pin, remember) {
    const data = JSON.stringify({ phone: normalizePhone(phone), pin: String(pin).trim() });
    try {
      sessionStorage.setItem(KEYS.STAFF_SESSION, data);
      if (remember) localStorage.setItem(KEYS.STAFF_SESSION, data);
      else localStorage.removeItem(KEYS.STAFF_SESSION);
    } catch (e) {}
  }

  function getStaffSession() {
    try {
      const raw = sessionStorage.getItem(KEYS.STAFF_SESSION) || localStorage.getItem(KEYS.STAFF_SESSION);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.phone && parsed.pin) return parsed;
    } catch (e) {}
    return null;
  }

  function clearStaffSession() {
    try {
      sessionStorage.removeItem(KEYS.STAFF_SESSION);
      localStorage.removeItem(KEYS.STAFF_SESSION);
    } catch (e) {}
  }

  /* ==================== LOCAL STORAGE DB (FALLBACK) ==================== */
  function readLocalDB() {
    let records = [];
    let staff = DEFAULT_STAFF.map((s) => Object.assign({}, s));
    let activities = [];
    let settings = normalizeSettings(DEFAULT_SETTINGS);

    try {
      const r = localStorage.getItem(KEYS.RECORDS);
      if (r) { const p = JSON.parse(r); if (Array.isArray(p)) records = p; }
      const st = localStorage.getItem(KEYS.STAFF);
      if (st) { const p = JSON.parse(st); if (Array.isArray(p)) staff = p; }
      const ac = localStorage.getItem(KEYS.ACTIVITIES);
      if (ac) { const p = JSON.parse(ac); if (Array.isArray(p)) activities = p; }
      const se = localStorage.getItem(KEYS.SETTINGS);
      if (se) settings = normalizeSettings(JSON.parse(se));
    } catch (e) {
      console.error("Gagal membaca localStorage:", e);
    }

    return { records, staff, activities, settings };
  }

  function writeLocalDB(partial) {
    try {
      if (Array.isArray(partial.records)) localStorage.setItem(KEYS.RECORDS, JSON.stringify(partial.records));
      if (Array.isArray(partial.staff)) localStorage.setItem(KEYS.STAFF, JSON.stringify(partial.staff));
      if (Array.isArray(partial.activities)) localStorage.setItem(KEYS.ACTIVITIES, JSON.stringify(partial.activities));
      if (partial.settings && typeof partial.settings === "object") {
        localStorage.setItem(KEYS.SETTINGS, JSON.stringify(normalizeSettings(partial.settings)));
      }
    } catch (e) {
      throw new Error("Penyimpanan lokal penuh. Hubungkan Google Sheets agar foto disimpan ke Google Drive.");
    }
  }

  async function postGas(payload, customUrl) {
    const url = (customUrl || getActiveScriptUrl() || "").trim();
    if (!url) throw new Error("NO_GAS_URL");

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`Server mengembalikan HTTP ${res.status}`);

    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      throw new Error("Respon server bukan JSON yang valid. Pastikan Code.gs v3 sudah di-deploy sebagai versi baru.");
    }
    if (json.status === "error") {
      throw new Error(json.message || "Terjadi kesalahan di server Google Sheets.");
    }
    return json;
  }

  async function pingServer(customUrl) {
    const url = (customUrl || getActiveScriptUrl() || "").trim();
    if (!url) throw new Error("URL Web App masih kosong.");
    const sep = url.includes("?") ? "&" : "?";
    const res = await fetch(`${url}${sep}action=ping&_ts=${Date.now()}`, {
      method: "GET",
      cache: "no-store"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.status === "error") throw new Error(json.message || "Respon server error");
    return json;
  }

  /* ==================== API PETUGAS ==================== */
  function verifyLocalStaff(db, rawPhone, rawPin) {
    const phone = normalizePhone(rawPhone);
    const pin = String(rawPin || "").trim();
    if (!phone) throw new Error("Nomor HP wajib diisi.");
    if (!pin) throw new Error("PIN wajib diisi.");
    const found = db.staff.find((s) => normalizePhone(s.phone) === phone);
    if (!found) throw new Error("Nomor HP belum terdaftar. Hubungi Admin.");
    if (String(found.status || "").toLowerCase() !== "aktif") throw new Error("Akun Anda sedang dinonaktifkan.");
    if (String(found.pin || "").trim() !== pin) throw new Error("PIN salah.");
    return found;
  }

  async function staffLogin(phone, pin) {
    const normPhone = normalizePhone(phone);
    const cleanPin = String(pin || "").trim();
    const url = getActiveScriptUrl();

    if (url) {
      const data = await postGas({ action: "staffLogin", phone: normPhone, pin: cleanPin });
      return {
        mode: "sheets",
        staff: data.staff,
        settings: normalizeSettings(data.settings),
        records: Array.isArray(data.records) ? data.records : [],
        activities: Array.isArray(data.activities) ? data.activities : []
      };
    }

    const db = readLocalDB();
    const found = verifyLocalStaff(db, normPhone, cleanPin);
    const nameLower = found.name.toLowerCase();
    const records = db.records.filter((r) =>
      r.phone ? normalizePhone(r.phone) === normPhone : String(r.name || "").toLowerCase() === nameLower
    );
    const activities = db.activities.filter((a) =>
      a.phone ? normalizePhone(a.phone) === normPhone : String(a.name || "").toLowerCase() === nameLower
    );
    return {
      mode: "local",
      staff: { id: found.id, name: found.name, phone: found.phone, area: found.area, status: found.status },
      settings: db.settings,
      records,
      activities
    };
  }

  async function staffAddRecord(phone, pin, record) {
    const normPhone = normalizePhone(phone);
    const url = getActiveScriptUrl();
    const newRec = Object.assign({
      id: generateId("PRS"),
      date: getLocalISODate(),
      time: getLocalTimeString(),
      status: "Masuk",
      lat: 0,
      lng: 0,
      distance: 0,
      note: "",
      isSimulated: false,
      phone: normPhone
    }, record);

    if (url) {
      const res = await postGas({ action: "staffAddRecord", phone: normPhone, pin, record: newRec });
      return { mode: "sheets", record: res.record || newRec };
    }

    const db = readLocalDB();
    const found = verifyLocalStaff(db, normPhone, pin);
    newRec.name = found.name;
    newRec.phone = found.phone;
    db.records.unshift(newRec);
    writeLocalDB({ records: db.records });
    return { mode: "local", record: newRec };
  }

  async function staffAddActivity(phone, pin, activity) {
    const normPhone = normalizePhone(phone);
    const url = getActiveScriptUrl();
    const newAct = Object.assign({
      id: generateId("ACT"),
      date: getLocalISODate(),
      time: getLocalTimeString(),
      phone: normPhone,
      area: "",
      task: "",
      status: "Selesai",
      note: "",
      photoBase64: ""
    }, activity);

    if (url) {
      const res = await postGas({ action: "staffAddActivity", phone: normPhone, pin, activity: newAct });
      return { mode: "sheets", activity: res.activity || newAct };
    }

    const db = readLocalDB();
    const found = verifyLocalStaff(db, normPhone, pin);
    const localAct = {
      id: newAct.id,
      date: newAct.date,
      time: newAct.time,
      phone: found.phone,
      name: found.name,
      area: newAct.area,
      task: newAct.task,
      status: newAct.status,
      note: newAct.note,
      photoUrl: newAct.photoBase64 || "",
      photoThumbUrl: newAct.photoBase64 || ""
    };
    db.activities.unshift(localAct);
    writeLocalDB({ activities: db.activities });
    return { mode: "local", activity: localAct };
  }

  async function staffDeleteActivity(phone, pin, id) {
    const normPhone = normalizePhone(phone);
    const url = getActiveScriptUrl();

    if (url) {
      await postGas({ action: "staffDeleteActivity", phone: normPhone, pin, id });
      return { mode: "sheets", id };
    }

    const db = readLocalDB();
    verifyLocalStaff(db, normPhone, pin);
    db.activities = db.activities.filter((a) => String(a.id) !== String(id));
    writeLocalDB({ activities: db.activities });
    return { mode: "local", id };
  }

  async function staffChangePin(phone, oldPin, newPin) {
    const normPhone = normalizePhone(phone);
    const cleanNew = String(newPin || "").trim();
    if (!/^[A-Za-z0-9]{4,8}$/.test(cleanNew)) {
      throw new Error("PIN baru harus 4 sampai 8 huruf/angka tanpa spasi.");
    }
    const url = getActiveScriptUrl();

    if (url) {
      await postGas({ action: "staffChangePin", phone: normPhone, oldPin, newPin: cleanNew });
      return { mode: "sheets" };
    }

    const db = readLocalDB();
    const found = verifyLocalStaff(db, normPhone, oldPin);
    found.pin = cleanNew;
    writeLocalDB({ staff: db.staff });
    return { mode: "local" };
  }

  /* ==================== API ADMIN ==================== */
  function verifyLocalAdmin(db, adminPin) {
    if (String(adminPin || "").trim() !== String(db.settings.adminPin || "1234").trim()) {
      throw new Error("PIN Admin salah.");
    }
  }

  async function adminGetAll(adminPin) {
    const url = getActiveScriptUrl();
    if (url) {
      const data = await postGas({ action: "adminGetAll", adminPin });
      return {
        mode: "sheets",
        records: Array.isArray(data.records) ? data.records : [],
        staff: Array.isArray(data.staff) ? data.staff : [],
        activities: Array.isArray(data.activities) ? data.activities : [],
        settings: normalizeSettings(data.settings)
      };
    }

    const db = readLocalDB();
    verifyLocalAdmin(db, adminPin);
    return { mode: "local", ...db };
  }

  async function adminAddRecord(adminPin, record) {
    const url = getActiveScriptUrl();
    const rec = Object.assign({ id: generateId("PRS") }, record);
    if (url) {
      const res = await postGas({ action: "adminAddRecord", adminPin, record: rec });
      return { mode: "sheets", record: res.record || rec };
    }
    const db = readLocalDB();
    verifyLocalAdmin(db, adminPin);
    db.records.unshift(rec);
    writeLocalDB({ records: db.records });
    return { mode: "local", record: rec };
  }

  async function adminUpdateRecord(adminPin, record) {
    const url = getActiveScriptUrl();
    if (url) {
      const res = await postGas({ action: "adminUpdateRecord", adminPin, record });
      return { mode: "sheets", record: res.record || record };
    }
    const db = readLocalDB();
    verifyLocalAdmin(db, adminPin);
    const idx = db.records.findIndex((r) => String(r.id) === String(record.id));
    if (idx !== -1) db.records[idx] = record;
    else db.records.unshift(record);
    writeLocalDB({ records: db.records });
    return { mode: "local", record };
  }

  async function adminDeleteRecord(adminPin, id) {
    const url = getActiveScriptUrl();
    if (url) {
      await postGas({ action: "adminDeleteRecord", adminPin, id });
      return { mode: "sheets", id };
    }
    const db = readLocalDB();
    verifyLocalAdmin(db, adminPin);
    db.records = db.records.filter((r) => String(r.id) !== String(id));
    writeLocalDB({ records: db.records });
    return { mode: "local", id };
  }

  async function adminDeleteActivity(adminPin, id) {
    const url = getActiveScriptUrl();
    if (url) {
      await postGas({ action: "adminDeleteActivity", adminPin, id });
      return { mode: "sheets", id };
    }
    const db = readLocalDB();
    verifyLocalAdmin(db, adminPin);
    db.activities = db.activities.filter((a) => String(a.id) !== String(id));
    writeLocalDB({ activities: db.activities });
    return { mode: "local", id };
  }

  async function adminSaveStaff(adminPin, staffMember) {
    const url = getActiveScriptUrl();
    const clean = {
      id: String(staffMember.id || "").trim() || generateId("STF"),
      name: String(staffMember.name || "").trim(),
      phone: normalizePhone(staffMember.phone || ""),
      pin: String(staffMember.pin || "1234").trim(),
      area: String(staffMember.area || "").trim(),
      status: staffMember.status === "Nonaktif" ? "Nonaktif" : "Aktif"
    };
    if (!clean.name) throw new Error("Nama petugas wajib diisi.");
    if (!clean.phone || clean.phone.length < 8) throw new Error("Nomor HP minimal 8 digit.");
    if (!/^[A-Za-z0-9]{4,8}$/.test(clean.pin)) throw new Error("PIN harus 4 sampai 8 huruf/angka tanpa spasi.");

    if (url) {
      const res = await postGas({ action: "adminSaveStaff", adminPin, staffMember: clean });
      return { mode: "sheets", staffMember: res.staffMember || clean, staff: res.staff };
    }

    const db = readLocalDB();
    verifyLocalAdmin(db, adminPin);
    const dup = db.staff.find((s) => normalizePhone(s.phone) === clean.phone && String(s.id) !== String(clean.id));
    if (dup) throw new Error(`Nomor HP ${clean.phone} sudah dipakai oleh ${dup.name}.`);

    const idx = db.staff.findIndex((s) => String(s.id) === String(clean.id));
    if (idx !== -1) db.staff[idx] = clean;
    else db.staff.push(clean);
    writeLocalDB({ staff: db.staff });
    return { mode: "local", staffMember: clean, staff: db.staff };
  }

  async function adminDeleteStaff(adminPin, id) {
    const url = getActiveScriptUrl();
    if (url) {
      await postGas({ action: "adminDeleteStaff", adminPin, id });
      return { mode: "sheets", id };
    }
    const db = readLocalDB();
    verifyLocalAdmin(db, adminPin);
    db.staff = db.staff.filter((s) => String(s.id) !== String(id));
    writeLocalDB({ staff: db.staff });
    return { mode: "local", id };
  }

  async function adminSaveSettings(adminPin, settingsObj) {
    const normalized = normalizeSettings(settingsObj);
    const url = getActiveScriptUrl();
    if (url) {
      const res = await postGas({ action: "adminSaveSettings", adminPin, settings: normalized });
      return { mode: "sheets", settings: normalizeSettings(res.settings || normalized) };
    }
    const db = readLocalDB();
    verifyLocalAdmin(db, adminPin);
    writeLocalDB({ settings: normalized });
    return { mode: "local", settings: normalized };
  }

  return {
    DEFAULT_SETTINGS,
    DEFAULT_STAFF,
    getConfigScriptUrl,
    getLocalScriptUrl,
    setLocalScriptUrl,
    getActiveScriptUrl,
    getUrlSource,
    normalizePhone,
    formatPhoneDisplay,
    getLocalISODate,
    getCurrentMonthKey,
    getLocalTimeString,
    formatDateIndonesian,
    formatMonthIndonesian,
    escapeHtml,
    calculateDistance,
    formatDistance,
    generateId,
    normalizeSettings,
    compressImageFile,
    saveStaffSession,
    getStaffSession,
    clearStaffSession,
    pingServer,
    staffLogin,
    staffAddRecord,
    staffAddActivity,
    staffDeleteActivity,
    staffChangePin,
    adminGetAll,
    adminAddRecord,
    adminUpdateRecord,
    adminDeleteRecord,
    adminDeleteActivity,
    adminSaveStaff,
    adminDeleteStaff,
    adminSaveSettings
  };
})();
