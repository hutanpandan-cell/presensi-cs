/**
 * =====================================================================
 * KONFIGURASI UTAMA — PRESENSI CLEANING SERVICE
 * =====================================================================
 * File ini dibaca bersama oleh:
 *  - index.html (Halaman Petugas)
 *  - admin.html (Halaman Admin)
 *
 * CARA SAMBUNG KE GOOGLE SHEETS (NANTI):
 * Cukup tempel URL Web App Google Apps Script Anda di antara tanda kutip
 * pada variabel GOOGLE_SCRIPT_URL di bawah ini, lalu Commit di GitHub.
 * Otomatis HP semua petugas & layar Admin langsung terhubung.
 */

const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzERjcwagXnt_R5X_Y2mhMIBw0AWmohpMTNsfH4Ppzz5RAAWYjAEOOCinZMEgHr449Y4Q/exec"; // Contoh: "https://script.google.com/macros/s/AKfycb.../exec"

/**
 * Pengaturan bawaan (dipakai saat pertama kali dibuka sebelum diubah di Admin)
 */
const DEFAULT_SETTINGS = {
  officeName: "Kantor Pusat",
  officeLat: -8.650000,
  officeLng: 115.212629,
  maxRadius: 1000, // dalam meter (1000 meter = 1 Km)
  adminPin: "1234",
  enableSimulation: true
};

const DEFAULT_STAFF = [
  "Budi Santoso",
  "Siti Rahayu",
  "Agus Pratama",
  "Dewi Lestari",
  "Hendra Wijaya"
];

/**
 * Modul Inti Bersama (LocalStorage + Sinkronisasi Google Sheets)
 */
window.PresensiCore = (function () {
  const KEYS = {
    RECORDS: "presensi_cs_records_v2",
    STAFF: "presensi_cs_staff_v2",
    SETTINGS: "presensi_cs_settings_v2",
    LOCAL_URL: "presensi_cs_gas_url_v2"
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
      if (clean) {
        localStorage.setItem(KEYS.LOCAL_URL, clean);
      } else {
        localStorage.removeItem(KEYS.LOCAL_URL);
      }
    } catch (e) {
      console.error("Gagal menyimpan URL lokal:", e);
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

  function getLocalISODate(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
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

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Rumus Haversine untuk menghitung jarak dua koordinat dalam meter
  function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) *
        Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  function formatDistance(meters) {
    const num = Number(meters);
    if (isNaN(num)) return "-";
    if (num >= 1000) {
      return `${(num / 1000).toFixed(2).replace(".", ",")} km`;
    }
    return `${Math.round(num).toLocaleString("id-ID")} m`;
  }

  function generateId() {
    const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `PRS-${Date.now().toString().slice(-6)}-${rand}`;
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

  function readLocalState() {
    let records = [];
    let staff = [...DEFAULT_STAFF];
    let settings = normalizeSettings(DEFAULT_SETTINGS);

    try {
      const rawRec = localStorage.getItem(KEYS.RECORDS);
      if (rawRec) {
        const parsed = JSON.parse(rawRec);
        if (Array.isArray(parsed)) records = parsed;
      }
      const rawStaff = localStorage.getItem(KEYS.STAFF);
      if (rawStaff) {
        const parsed = JSON.parse(rawStaff);
        if (Array.isArray(parsed)) staff = parsed;
      }
      const rawSet = localStorage.getItem(KEYS.SETTINGS);
      if (rawSet) {
        settings = normalizeSettings(JSON.parse(rawSet));
      }
    } catch (e) {
      console.error("Gagal membaca localStorage:", e);
    }

    return { records, staff, settings };
  }

  function writeLocalState({ records, staff, settings }) {
    try {
      if (Array.isArray(records)) {
        localStorage.setItem(KEYS.RECORDS, JSON.stringify(records));
      }
      if (Array.isArray(staff)) {
        localStorage.setItem(KEYS.STAFF, JSON.stringify(staff));
      }
      if (settings && typeof settings === "object") {
        localStorage.setItem(KEYS.SETTINGS, JSON.stringify(normalizeSettings(settings)));
      }
    } catch (e) {
      console.error("Gagal menulis localStorage:", e);
    }
  }

  async function loadAllData() {
    const url = getActiveScriptUrl();
    const localData = readLocalState();

    if (!url) {
      return { ...localData, mode: "local", synced: false };
    }

    try {
      const sep = url.includes("?") ? "&" : "?";
      const res = await fetch(`${url}${sep}action=getAll&_ts=${Date.now()}`, {
        method: "GET",
        cache: "no-store"
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.status === "error") throw new Error(json.message || "Error dari server");

      const records = Array.isArray(json.records) ? json.records : localData.records;
      const staff = Array.isArray(json.staff) && json.staff.length > 0 ? json.staff : localData.staff;
      const settings = json.settings && Object.keys(json.settings).length > 0
        ? normalizeSettings(json.settings)
        : localData.settings;

      writeLocalState({ records, staff, settings });
      return { records, staff, settings, mode: "sheets", synced: true };
    } catch (err) {
      console.warn("Gagal sinkronisasi Google Sheets, fallback ke lokal:", err);
      return { ...localData, mode: "sheets-error", synced: false, error: err.message };
    }
  }

  async function postToSheets(payload, customUrl) {
    const url = (customUrl || getActiveScriptUrl() || "").trim();
    if (!url) {
      return { ok: true, mode: "local" };
    }

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      throw new Error(`Server mengembalikan HTTP ${res.status}`);
    }

    const text = await res.text();
    let json = { status: "ok" };
    try {
      json = JSON.parse(text);
    } catch (e) {
      // Beberapa deployment mengembalikan teks polos jika tidak diformat JSON
    }
    if (json.status === "error") {
      throw new Error(json.message || "Gagal menyimpan ke Google Sheets");
    }
    return { ok: true, mode: "sheets", data: json };
  }

  async function addRecord(record) {
    const state = readLocalState();
    const newRecord = {
      id: record.id || generateId(),
      name: String(record.name || "").trim(),
      date: record.date || getLocalISODate(),
      time: record.time || getLocalTimeString(),
      status: record.status || "Masuk",
      lat: Number(record.lat),
      lng: Number(record.lng),
      distance: Math.round(Number(record.distance) || 0),
      note: String(record.note || "").trim(),
      isSimulated: Boolean(record.isSimulated)
    };

    const result = await postToSheets({ action: "addRecord", record: newRecord });
    state.records.unshift(newRecord);
    writeLocalState({ records: state.records });
    return { record: newRecord, mode: result.mode };
  }

  async function updateRecord(record) {
    const state = readLocalState();
    const result = await postToSheets({ action: "updateRecord", record });
    const idx = state.records.findIndex((r) => String(r.id) === String(record.id));
    if (idx !== -1) {
      state.records[idx] = record;
    } else {
      state.records.unshift(record);
    }
    writeLocalState({ records: state.records });
    return { record, mode: result.mode };
  }

  async function deleteRecord(id) {
    const state = readLocalState();
    const result = await postToSheets({ action: "deleteRecord", id });
    const filtered = state.records.filter((r) => String(r.id) !== String(id));
    writeLocalState({ records: filtered });
    return { id, mode: result.mode };
  }

  async function saveStaffList(staffList) {
    const cleanList = [...new Set(staffList.map((s) => String(s).trim()).filter(Boolean))];
    const result = await postToSheets({ action: "saveStaff", staff: cleanList });
    writeLocalState({ staff: cleanList });
    return { staff: cleanList, mode: result.mode };
  }

  async function saveSettings(settingsObj) {
    const normalized = normalizeSettings(settingsObj);
    const result = await postToSheets({ action: "saveSettings", settings: normalized });
    writeLocalState({ settings: normalized });
    return { settings: normalized, mode: result.mode };
  }

  async function testConnection(url) {
    const clean = (url || "").trim();
    if (!clean) throw new Error("URL Web App masih kosong.");
    const sep = clean.includes("?") ? "&" : "?";
    const res = await fetch(`${clean}${sep}action=getAll&_ts=${Date.now()}`, {
      method: "GET",
      cache: "no-store"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.status === "error") throw new Error(json.message || "Respon error");
    return json;
  }

  return {
    DEFAULT_SETTINGS,
    DEFAULT_STAFF,
    getConfigScriptUrl,
    getLocalScriptUrl,
    setLocalScriptUrl,
    getActiveScriptUrl,
    getUrlSource,
    getLocalISODate,
    getLocalTimeString,
    formatDateIndonesian,
    escapeHtml,
    calculateDistance,
    formatDistance,
    generateId,
    normalizeSettings,
    readLocalState,
    writeLocalState,
    loadAllData,
    addRecord,
    updateRecord,
    deleteRecord,
    saveStaffList,
    saveSettings,
    testConnection
  };
})();
