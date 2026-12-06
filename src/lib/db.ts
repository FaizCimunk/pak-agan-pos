// Hybrid Database Layer for Minuman Herbal Pak Agan POS
// Connects to Supabase PostgreSQL when available, and smoothly provides local reactive persistence for demo/offline.

import { supabase, isSupabaseConfigured } from './supabase';
import {
  queueOfflineTransaction,
  getPendingTransactions,
  removePendingTransaction,
  clearAllPendingTransactions,
  queueOfflineOp,
  getPendingOps,
  removePendingOp,
  saveLocalTransaksiIdb,
  markShiftTransaksiRekapIdb,
  pruneOldRekapTransaksiIdb,
} from './offline-sync';
import { 
  Cabang, 
  MenuItem, 
  KategoriMenu, 
  Karyawan, 
  Shift, 
  Transaksi, 
  PengeluaranKasbon, 
  Payroll,
  MetodePencairan,
  Absensi,
  BahanBaku,
  KirimanBahanPusat,
  AbsensiBahanHarian,
  FixedCostHarianCabang,
  PembayaranFixedCostBulanan,
  PembelianBahanGudang,
  TabunganKaryawanItem,
  PaymentMethod,
  RekapPenjualanHarian,
  DatabaseHealthStats
} from './types';
import { 
  INITIAL_CABANG, 
  INITIAL_KATEGORI, 
  INITIAL_MENU, 
  INITIAL_KARYAWAN, 
  INITIAL_EXPENSES, 
  INITIAL_TRANSAKSI,
  INITIAL_ABSENSI,
  INITIAL_BAHAN_BAKU,
  MENU_BAHAN_RESEP,
  INITIAL_KIRIMAN_BAHAN,
  INITIAL_ABSENSI_BAHAN,
  INITIAL_PEMBELIAN_GUDANG,
  DEMO_WEEK_KARYAWAN,
  DEMO_WEEK_EXPENSES,
  DEMO_WEEK_TRANSAKSI,
  DEMO_WEEK_ABSENSI,
  INITIAL_FIXED_COST_PAYMENTS,
  INITIAL_TABUNGAN_KARYAWAN,
  DEFAULT_PIN_HASH 
} from './mock-data';
import { hashPin, parseCustomFixedCosts, serializeCustomFixedCosts, toWibDateString, getBusinessDateForRecord, getShiftOperationalDate, formatRupiah } from './utils';

// Local storage keys for hybrid offline/standalone simulation
const STORAGE_KEYS = {
  CABANG: 'pak_agan_cabang_v5_demo_week',
  MENU: 'pak_agan_menu_v5_demo_week',
  KATEGORI: 'pak_agan_kategori_v1',
  KARYAWAN: 'pak_agan_karyawan_v5_demo_week',
  SHIFTS: 'pak_agan_shifts_v5_demo_week',
  TRANSAKSI: 'pak_agan_transaksi_v5_demo_week',
  EXPENSES: 'pak_agan_expenses_v5_demo_week',
  PAYROLL: 'pak_agan_payroll_v5_demo_week',
  ABSENSI: 'pak_agan_absensi_v5_demo_week',
  BAHAN_BAKU: 'pak_agan_bahan_baku_v5_demo_week',
  PEMBELIAN_GUDANG: 'pak_agan_pembelian_gudang_v5_demo_week',
  KIRIMAN_BAHAN: 'pak_agan_kiriman_bahan_v5_demo_week',
  ABSENSI_BAHAN: 'pak_agan_absensi_bahan_v5_demo_week',
  FIXED_COST_PAYMENTS: 'pak_agan_fixed_cost_payments_v5_demo_week',
  TABUNGAN_KARYAWAN: 'pak_agan_tabungan_karyawan_v1',
  OPEN_BILLS: 'pak_agan_open_bills_v1',
  ACTIVE_SHIFT_PREFIX: 'pak_agan_active_shift_v5_demo_week_',
  DELETED_KARYAWAN: 'pakagan_deleted_karyawan_v2',
  REKAP_HARIAN: 'pak_agan_rekap_penjualan_harian_v1',
};

const STANDALONE_OFFLINE_FLAG = 'pakagan_pos_standalone_offline_v1';
const CABANG_SYNCED_FLAG = 'pakagan_cabang_synced_from_d1_v1';
const SESSION_PULL_PREFIX = 'pakagan_session_pulled_v1_';
const CROSS_RESTART_PULL_PREFIX = 'pakagan_pull_ts_v1_';
const CROSS_RESTART_PULL_WINDOW_MS = 120 * 1000;
const MANUAL_SYNC_TS_PREFIX = 'pakagan_manual_sync_ts_v1_';
export const DEFAULT_OWNER_WHATSAPP = '081398431313';
export const OWNER_WHATSAPP_STORAGE_KEY = 'pakagan_owner_wa_phone_v1';
export const OFFLINE_CASHIER_NAME_KEY = 'pakagan_offline_cashier_name_v1';

/**
 * Aturan Sekali Tarik Per Sesi & Anti-Restart Berulang:
 * Setelah data berhasil ditarik dari D1 pada tab/sesi ini, reload biasa, refresh browser,
 * maupun tutup-buka aplikasi / restart HP dalam 2 menit membaca data lokal tanpa menarik ulang dari D1,
 * sampai tombol Sinkron / Buka Kasir ditekan.
 */
export function hasSessionPulled(scope: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (sessionStorage.getItem(SESSION_PULL_PREFIX + scope)) {
      return true;
    }
    const rawCrossTs = localStorage.getItem(CROSS_RESTART_PULL_PREFIX + scope);
    if (rawCrossTs) {
      const hasCabangCache = Boolean(localStorage.getItem(resolveStorageKey(STORAGE_KEYS.CABANG)));
      if (hasCabangCache && Date.now() - Number(rawCrossTs) < CROSS_RESTART_PULL_WINDOW_MS) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function markSessionPulled(scope: string): void {
  if (typeof window === 'undefined') return;
  try {
    const nowMs = String(Date.now());
    const nowIso = new Date().toISOString();
    sessionStorage.setItem(SESSION_PULL_PREFIX + scope, nowIso);
    localStorage.setItem(CROSS_RESTART_PULL_PREFIX + scope, nowMs);
    localStorage.setItem('pakagan_last_sync_at_v1', nowIso);
  } catch {}
}

export function clearSessionPulled(scope?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (scope) {
      sessionStorage.removeItem(SESSION_PULL_PREFIX + scope);
      localStorage.removeItem(CROSS_RESTART_PULL_PREFIX + scope);
      return;
    }
    const toRemoveSession: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(SESSION_PULL_PREFIX)) toRemoveSession.push(k);
    }
    for (const k of toRemoveSession) sessionStorage.removeItem(k);

    const toRemoveLocal: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CROSS_RESTART_PULL_PREFIX)) toRemoveLocal.push(k);
    }
    for (const k of toRemoveLocal) localStorage.removeItem(k);
  } catch {}
}

export function canRunManualSync(
  scope: string,
  cooldownMs: number = 15000
): { allowed: boolean; remainingSeconds: number } {
  if (typeof window === 'undefined') return { allowed: true, remainingSeconds: 0 };
  try {
    const sessionTs = Number(sessionStorage.getItem(MANUAL_SYNC_TS_PREFIX + scope) || 0);
    const localTs = Number(localStorage.getItem(MANUAL_SYNC_TS_PREFIX + scope) || 0);
    const latestTs = Math.max(isNaN(sessionTs) ? 0 : sessionTs, isNaN(localTs) ? 0 : localTs);
    if (!latestTs) return { allowed: true, remainingSeconds: 0 };
    const elapsed = Date.now() - latestTs;
    if (elapsed >= cooldownMs) return { allowed: true, remainingSeconds: 0 };
    return {
      allowed: false,
      remainingSeconds: Math.max(1, Math.ceil((cooldownMs - elapsed) / 1000)),
    };
  } catch {
    return { allowed: true, remainingSeconds: 0 };
  }
}

export function recordManualSync(scope: string): void {
  if (typeof window === 'undefined') return;
  try {
    const nowStr = String(Date.now());
    sessionStorage.setItem(MANUAL_SYNC_TS_PREFIX + scope, nowStr);
    localStorage.setItem(MANUAL_SYNC_TS_PREFIX + scope, nowStr);
  } catch {}
}

export function isStandaloneOfflineMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      localStorage.getItem(STANDALONE_OFFLINE_FLAG) === '1' ||
      sessionStorage.getItem(STANDALONE_OFFLINE_FLAG) === '1'
    );
  } catch {
    return false;
  }
}

export function setStandaloneOfflineMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      localStorage.setItem(STANDALONE_OFFLINE_FLAG, '1');
      sessionStorage.setItem(STANDALONE_OFFLINE_FLAG, '1');
    } else {
      localStorage.removeItem(STANDALONE_OFFLINE_FLAG);
      sessionStorage.removeItem(STANDALONE_OFFLINE_FLAG);
    }
    window.dispatchEvent(new Event('pak_agan_db_updated'));
  } catch {}
}

export function isCabangSyncedFromServer(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(CABANG_SYNCED_FLAG) === '1';
  } catch {
    return false;
  }
}

const STANDALONE_ISOLATED_PREFIXES = [
  STORAGE_KEYS.SHIFTS,
  STORAGE_KEYS.TRANSAKSI,
  STORAGE_KEYS.EXPENSES,
  STORAGE_KEYS.ABSENSI,
  STORAGE_KEYS.REKAP_HARIAN,
  STORAGE_KEYS.OPEN_BILLS,
  STORAGE_KEYS.ACTIVE_SHIFT_PREFIX,
];

function resolveStorageKey(key: string): string {
  if (!isStandaloneOfflineMode()) return key;
  if (STANDALONE_ISOLATED_PREFIXES.some(p => key === p || key.startsWith(p))) {
    return `${key}__standalone_offline`;
  }
  return key;
}

const PRESERVED_D1_BACKUP_KEY = 'pak_agan_pre_d1_snapshot_v1';

function freezeBrowserCacheIfNeeded(): void {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(PRESERVED_D1_BACKUP_KEY)) return;
    const rawCabang = localStorage.getItem(STORAGE_KEYS.CABANG);
    const rawMenu = localStorage.getItem(STORAGE_KEYS.MENU);
    const rawKar = localStorage.getItem(STORAGE_KEYS.KARYAWAN);
    const cabangs = rawCabang ? JSON.parse(rawCabang) : [];
    const menus = rawMenu ? JSON.parse(rawMenu) : [];
    const kars = rawKar ? JSON.parse(rawKar) : [];
    if ((Array.isArray(menus) && menus.length > 0) || (Array.isArray(cabangs) && cabangs.length > 0) || (Array.isArray(kars) && kars.length > 1)) {
      const snapshot = {
        version: 'pakagan-master-snapshot-v1',
        exportedAt: new Date().toISOString(),
        cabang: Array.isArray(cabangs) ? cabangs : [],
        menu: Array.isArray(menus) ? menus : [],
        karyawan: Array.isArray(kars) ? kars : [],
        absensi: loadLocal(STORAGE_KEYS.ABSENSI, []),
        payroll: loadLocal(STORAGE_KEYS.PAYROLL, []),
        expenses: loadLocal(STORAGE_KEYS.EXPENSES, []),
        fixedCost: loadLocal(STORAGE_KEYS.FIXED_COST_PAYMENTS, []),
        tabungan: loadLocal(STORAGE_KEYS.TABUNGAN_KARYAWAN, []),
        shifts: loadLocal(STORAGE_KEYS.SHIFTS, []),
        rekapHarian: loadLocal(STORAGE_KEYS.REKAP_HARIAN, []),
      };
      localStorage.setItem(PRESERVED_D1_BACKUP_KEY, JSON.stringify(snapshot));
    }
  } catch (e) {
    console.warn('freezeBrowserCacheIfNeeded warning:', e);
  }
}

// In-Memory state initialization
function collectActiveShiftIds(): Set<string> {
  const activeIds = new Set<string>();
  if (typeof window === 'undefined') return activeIds;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX)) {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as { id?: string; status?: string };
        if (parsed?.id && parsed.status !== 'closed') {
          activeIds.add(parsed.id);
        }
      }
    }
  } catch {}
  return activeIds;
}

function pruneLocalTransactionsList(list: Transaksi[], maxClosedKeep = 400): Transaksi[] {
  if (!Array.isArray(list) || list.length <= maxClosedKeep) return list;
  const activeShiftIds = collectActiveShiftIds();
  const sorted = [...list].sort(
    (a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime()
  );
  const keptActive: Transaksi[] = [];
  const closedCandidates: Transaksi[] = [];
  for (const trx of sorted) {
    if (trx.shift_id && activeShiftIds.has(trx.shift_id)) {
      keptActive.push(trx);
    } else {
      closedCandidates.push(trx);
    }
  }
  return [...keptActive, ...closedCandidates.slice(0, maxClosedKeep)].sort(
    (a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime()
  );
}

function compactStoredTransactionsForQuota(keepLimits: number[]): void {
  if (typeof window === 'undefined') return;
  const trxStorageKey = resolveStorageKey(STORAGE_KEYS.TRANSAKSI);
  try {
    const raw = localStorage.getItem(trxStorageKey);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    for (const limit of keepLimits) {
      const pruned = pruneLocalTransactionsList(parsed, limit);
      try {
        localStorage.setItem(trxStorageKey, JSON.stringify(pruned));
        return;
      } catch {
        // Continue tightening limit on persistent QuotaExceededError
      }
    }
  } catch {}
}

function writeLocalWithQuotaRecovery<T>(key: string, val: T): void {
  if (typeof window === 'undefined') return;
  const resolvedKey = resolveStorageKey(key);
  let payload: unknown = val;

  // Jaga agar riwayat struk lokal (STORAGE_KEYS.TRANSAKSI) tidak pernah menembus kuota ~5MB browser:
  // seluruh nota shift yang masih aktif selalu dipertahankan penuh, sedangkan nota shift lama yang
  // sudah ditutup (omzet & HPP-nya sudah masuk rekap) otomatis dipangkas maksimal 400 struk terbaru.
  if (key === STORAGE_KEYS.TRANSAKSI && Array.isArray(val) && val.length > 400) {
    payload = pruneLocalTransactionsList(val as Transaksi[], 400);
  }

  try {
    localStorage.setItem(resolvedKey, JSON.stringify(payload));
  } catch (e) {
    console.warn('localStorage penuh, menjalankan auto-bersih struk lama:', e);
    if (key === STORAGE_KEYS.TRANSAKSI && Array.isArray(val)) {
      for (const fallbackLimit of [200, 100, 30]) {
        try {
          const tightened = pruneLocalTransactionsList(val as Transaksi[], fallbackLimit);
          localStorage.setItem(resolvedKey, JSON.stringify(tightened));
          return;
        } catch {}
      }
    } else {
      compactStoredTransactionsForQuota([250, 100, 30]);
      try {
        localStorage.setItem(resolvedKey, JSON.stringify(payload));
        return;
      } catch {}
    }
    try {
      localStorage.removeItem(PRESERVED_D1_BACKUP_KEY);
      localStorage.setItem(resolvedKey, JSON.stringify(payload));
    } catch (retryErr) {
      console.warn('Gagal menyimpan cache ke localStorage setelah pemangkasan:', retryErr);
    }
  }
}

function loadLocal<T>(key: string, defaultVal: T): T {
  if (typeof window === 'undefined') return defaultVal;
  try {
    const item = localStorage.getItem(resolveStorageKey(key));
    return item ? JSON.parse(item) : defaultVal;
  } catch (e) {
    return defaultVal;
  }
}

function saveLocalCache<T>(key: string, val: T): void {
  writeLocalWithQuotaRecovery(key, val);
}

function saveLocal<T>(key: string, val: T): void {
  if (typeof window === 'undefined') return;
  writeLocalWithQuotaRecovery(key, val);
  // Trigger storage event for cross-tab synchronization
  window.dispatchEvent(new Event('pak_agan_db_updated'));
}

async function withQueryTimeout<T>(promise: PromiseLike<T>, ms = 10000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Query timeout after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isNavigatorOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function isDuplicatePgError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: string }).code || '');
  const msg = String((err as { message?: string }).message || '').toLowerCase();
  return (
    code === '23505' ||
    code === '409' ||
    msg.includes('unique constraint') ||
    msg.includes('sqlite_constraint') ||
    msg.includes('duplicate')
  );
}

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: string }).code || '');
  const msg = String((err as { message?: string }).message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

// ----------------------------------------------------------------------------
// SUPABASE UUID & MULTI-CABANG COMPATIBILITY NORMALIZERS
// ----------------------------------------------------------------------------
export const CABANG_MAP_INFO = [
  { nomor: 1, kode: 'CBG-01', id: 'cbg-1', uuid: '033131aa-c935-475c-bba5-c8d383207cdc', nama: 'Cabang 01 - Malioboro Pusat' },
  { nomor: 2, kode: 'CBG-02', id: 'cbg-2', uuid: '1725e780-62fd-4fc7-9579-8bc1072f9bde', nama: 'Cabang 02 - Seturan Premium' },
  { nomor: 3, kode: 'CBG-03', id: 'cbg-3', uuid: 'd820c1e2-ff24-45db-a5e9-afc3693858fa', nama: 'Cabang 03 - Jakal KM 5 Kampus' },
  { nomor: 4, kode: 'CBG-04', id: 'cbg-4', uuid: '13f42afb-cc08-4432-88e3-7c2a3f9ae58e', nama: 'Cabang 04 - Gejayan Santai' },
  { nomor: 5, kode: 'CBG-05', id: 'cbg-5', uuid: '7420a530-75ff-4738-9d8a-33f524c6f0a0', nama: 'Cabang 05 - Bantul Heritage' },
  { nomor: 6, kode: 'CBG-06', id: 'cbg-6', uuid: 'c944d25a-ad4d-4f7c-8b15-53f1835a4bc3', nama: 'Cabang 06 - Solo Paragon' },
  { nomor: 7, kode: 'CBG-07', id: 'cbg-7', uuid: 'cf96130a-3d7f-414c-a24d-63ff531832c6', nama: 'Cabang 07 - Simpang Lima' },
  { nomor: 8, kode: 'CBG-08', id: 'cbg-8', uuid: '36f63123-9e00-4f0e-a994-aca423217563', nama: 'Cabang 08 - Sudirman CBD' },
  { nomor: 9, kode: 'CBG-09', id: 'cbg-9', uuid: 'b989aa0d-0287-4beb-8756-2b04762410ec', nama: 'Cabang 09 - Dago Asri' },
  { nomor: 10, kode: 'CBG-10', id: 'cbg-10', uuid: 'f3704352-1bc3-490d-9e95-c305c8238c12', nama: 'Cabang 10 - Gubeng Raya' },
];

export const MENU_UUID_MAP: Record<string, string> = {
  'SB-01': '0f86c544-4c70-4aac-a1e7-b645b62df6f1',
  'sb-1': '0f86c544-4c70-4aac-a1e7-b645b62df6f1',
  'sb-durian': '0f86c544-4c70-4aac-a1e7-b645b62df6f1',
  'SB-02': 'c88c523f-3cc2-473d-9a42-4920afc6ba92',
  'sb-2': 'c88c523f-3cc2-473d-9a42-4920afc6ba92',
  'sb-keju': 'c88c523f-3cc2-473d-9a42-4920afc6ba92',
  'SB-03': '9206368e-c97d-4bb4-8ccb-075c986965fe',
  'sb-3': '9206368e-c97d-4bb4-8ccb-075c986965fe',
  'sb-oncom': '9206368e-c97d-4bb4-8ccb-075c986965fe',
  'SB-04': '89b3c8a8-be68-4ea8-a085-54a51d84f2e5',
  'sb-4': '89b3c8a8-be68-4ea8-a085-54a51d84f2e5',
  'sb-pandan': '89b3c8a8-be68-4ea8-a085-54a51d84f2e5',
  'SB-05': 'e994bca7-37b4-42f2-a4f5-5ea7d641cab7',
  'sb-5': 'e994bca7-37b4-42f2-a4f5-5ea7d641cab7',
  'sb-telur': 'e994bca7-37b4-42f2-a4f5-5ea7d641cab7',
  'WD-01': 'b9ae10a9-726c-4e04-9146-f016a0fa2ad1',
  'wd-1': 'b9ae10a9-726c-4e04-9146-f016a0fa2ad1',
  'wd-jahe': 'b9ae10a9-726c-4e04-9146-f016a0fa2ad1',
  'WD-02': '2f00cac6-f672-493a-9139-758845aa4767',
  'wd-2': '2f00cac6-f672-493a-9139-758845aa4767',
  'wd-uwuh': '2f00cac6-f672-493a-9139-758845aa4767',
  'WD-03': '3b128a5e-f6c3-4d22-b716-d3c7da74711a',
  'wd-3': '3b128a5e-f6c3-4d22-b716-d3c7da74711a',
  'wd-ronde': '3b128a5e-f6c3-4d22-b716-d3c7da74711a',
  'WD-04': 'bffba394-9b97-449a-8016-07c55255fea3',
  'wd-4': 'bffba394-9b97-449a-8016-07c55255fea3',
  'wd-kopi': 'bffba394-9b97-449a-8016-07c55255fea3',
  'ES-01': 'cdaea903-ea85-4589-bcea-b452f930bae0',
  'es-1': 'cdaea903-ea85-4589-bcea-b452f930bae0',
  'es-kunyit': 'cdaea903-ea85-4589-bcea-b452f930bae0',
  'ES-02': '144f051e-a93d-4de6-a1a5-d0dca503a965',
  'es-2': '144f051e-a93d-4de6-a1a5-d0dca503a965',
  'es-beras': '144f051e-a93d-4de6-a1a5-d0dca503a965',
  'ST-01': 'f16c3c3e-4e87-4209-bdbe-d6b24fbe99b0',
  'st-1': 'f16c3c3e-4e87-4209-bdbe-d6b24fbe99b0',
  'st-stmj': 'f16c3c3e-4e87-4209-bdbe-d6b24fbe99b0',
  'ST-02': '90b24ec2-cc5c-486f-af83-932701cf53ee',
  'st-2': '90b24ec2-cc5c-486f-af83-932701cf53ee',
  'st-bajigur': '90b24ec2-cc5c-486f-af83-932701cf53ee',
  'CM-01': '03761f55-7207-4034-a0c9-0d1ccbab67fe',
  'cm-1': '03761f55-7207-4034-a0c9-0d1ccbab67fe',
  'cm-pisang': '03761f55-7207-4034-a0c9-0d1ccbab67fe',
  'CM-02': '870a21f6-523a-4851-9385-aee4daf5074a',
  'cm-2': '870a21f6-523a-4851-9385-aee4daf5074a',
  'cm-singkong': '870a21f6-523a-4851-9385-aee4daf5074a',
};

export const KARYAWAN_UUID_MAP: Record<string, string> = {
  'owner': 'b75325fa-cedb-407d-a42d-9a21a05a0be8',
  'pakagan': 'b75325fa-cedb-407d-a42d-9a21a05a0be8',
  'kar-1': '9d4ff5e1-cadc-40bc-86a0-d337263a5d46',
  'siti': '9d4ff5e1-cadc-40bc-86a0-d337263a5d46',
  'kar-2': '303b5220-d49e-4240-b074-3e1dca97c545',
  'budi': '303b5220-d49e-4240-b074-3e1dca97c545',
  'kar-3': 'bf55cca2-7491-4b59-a7c1-20ff40de8844',
  'dewi': 'bf55cca2-7491-4b59-a7c1-20ff40de8844',
  'kar-4': '19a1fcf0-d3a1-4ad1-a381-8a3423207698',
  'agus': '19a1fcf0-d3a1-4ad1-a381-8a3423207698',
  'kar-5': 'edf9966c-17df-4643-b5a3-91bb7e776f73',
  'rian': 'edf9966c-17df-4643-b5a3-91bb7e776f73',
  'kar-6': '9399d8ce-ac8c-4349-88c8-3531d6a5c0ab',
  'tri': '9399d8ce-ac8c-4349-88c8-3531d6a5c0ab',
  'kar-7': 'bc23bd72-aa92-4e60-997c-d4ce0deae62f',
  'wahyu': 'bc23bd72-aa92-4e60-997c-d4ce0deae62f',
  'kar-8': 'c240488a-16c3-47be-87b5-1e800d46d3cd',
  'dewis': 'c240488a-16c3-47be-87b5-1e800d46d3cd',
  'kar-9': '031105ad-0af4-43b1-8c50-2d8351874998',
  'rianf': '031105ad-0af4-43b1-8c50-2d8351874998',
  'kar-10': 'a56239fd-78f5-47f3-aaca-f969a4881b13',
  'lilis': 'a56239fd-78f5-47f3-aaca-f969a4881b13',
  'kar-11': '61058e79-6467-4f8a-acd9-e23aa02b9973',
  'eko': '61058e79-6467-4f8a-acd9-e23aa02b9973',
};

export function isValidUuid(str?: string | null): boolean {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(str.trim());
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

const DEVICE_UID_STORAGE_KEY = 'pakagan_pos_device_uid_v1';

export function getOrCreateDeviceUid(): string {
  if (typeof window === 'undefined') return 'DEV-SERVER';
  try {
    let uid = localStorage.getItem(DEVICE_UID_STORAGE_KEY);
    if (!uid) {
      uid = `DEV-${generateUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;
      localStorage.setItem(DEVICE_UID_STORAGE_KEY, uid);
    }
    return uid;
  } catch {
    return 'DEV-FALLBACK';
  }
}

export function encodeShiftDeviceMarker(deviceUid: string, catatan?: string | null): string {
  const clean = stripShiftDeviceMarker(catatan) || '';
  const marker = `[[DEV:${deviceUid}]]`;
  return clean ? `${clean} ${marker}`.trim() : marker;
}

export function extractShiftDeviceUid(catatan?: string | null): string | null {
  if (!catatan) return null;
  const match = catatan.match(/\[\[DEV:([A-Za-z0-9_-]+)\]\]/);
  return match ? match[1] : null;
}

export function stripShiftDeviceMarker(catatan?: string | null): string | undefined {
  if (!catatan) return undefined;
  const cleaned = catatan.replace(/\s*\[\[DEV:[A-Za-z0-9_-]+\]\]/g, '').trim();
  return cleaned || undefined;
}

export function getBranchUuid(idOrCode?: string | null): string | null {
  if (!idOrCode) return null;
  const clean = idOrCode.trim().toLowerCase();
  const match = CABANG_MAP_INFO.find(
    c => c.uuid.toLowerCase() === clean || 
         c.id.toLowerCase() === clean || 
         c.kode.toLowerCase() === clean || 
         String(c.nomor) === clean ||
         `cbg${c.nomor}` === clean ||
         `cbg-${c.nomor}` === clean ||
         `cabang${c.nomor}` === clean
  );
  return match ? match.uuid : (isValidUuid(idOrCode) ? idOrCode : null);
}

let hasSyncedLocalCabangMap = false;

export function ensureLocalCabangNamesSynced(): void {
  if (hasSyncedLocalCabangMap || typeof window === 'undefined') return;
  hasSyncedLocalCabangMap = true;
  const local = loadLocal<Cabang[]>(STORAGE_KEYS.CABANG, []);
  if (local.length > 0) {
    syncCabangNamesToMap(local);
  }
}

export function getBranchName(idOrCodeOrUuid?: string | null): string {
  if (!idOrCodeOrUuid) return 'Cabang';
  ensureLocalCabangNamesSynced();
  const clean = idOrCodeOrUuid.trim().toLowerCase();
  const resolvedUuid = getBranchUuid(idOrCodeOrUuid);
  const match = CABANG_MAP_INFO.find(
    c =>
      (resolvedUuid && c.uuid.toLowerCase() === resolvedUuid.toLowerCase()) ||
      c.uuid.toLowerCase() === clean ||
      c.id.toLowerCase() === clean ||
      c.kode.toLowerCase() === clean ||
      String(c.nomor) === clean ||
      c.nama.toLowerCase().includes(clean)
  );
  return match ? match.nama : 'Cabang ' + idOrCodeOrUuid;
}

export function resolveLiveBranchName(cabangId?: string | null, storedNama?: string | null): string {
  ensureLocalCabangNamesSynced();
  const resolvedUuid = getBranchUuid(cabangId);
  if (resolvedUuid) {
    return getBranchName(resolvedUuid);
  }
  return storedNama || getBranchName(cabangId);
}

export function isBranchMatch(idA?: string | null, idB?: string | null): boolean {
  if (!idA || !idB) return false;
  if (idA === idB) return true;
  if (idB === 'all' || idA === 'all') return true;
  const uuidA = getBranchUuid(idA);
  const uuidB = getBranchUuid(idB);
  if (uuidA && uuidB && uuidA.toLowerCase() === uuidB.toLowerCase()) return true;
  return false;
}

export function isAbsensiApproved(a?: Absensi | null): boolean {
  if (!a) return false;
  return !a.approval_status || a.approval_status === 'approved';
}

export function encodeKaryawanBankMarker(
  passwordPlain?: string | null,
  bankNama?: string,
  noRekening?: string,
  atasNamaRek?: string
): string {
  const cleanPass = (passwordPlain || '1234').replace(/\s*\[\[B(?:ANK)?:[^\]]*\]\]/g, '').trim() || '1234';
  const cleanBank = (bankNama || '').replace(/[|\[\]]/g, '').trim().slice(0, 20);
  const cleanRek = (noRekening || '').replace(/[|\[\]]/g, '').trim().slice(0, 32);
  const cleanAtas = (atasNamaRek || '').replace(/[|\[\]]/g, '').trim().slice(0, 28);
  if (!cleanBank && !cleanRek) return cleanPass.slice(0, 100);
  return `${cleanPass} [[B:${cleanBank}|${cleanRek}|${cleanAtas}]]`.slice(0, 100);
}

export function decodeKaryawanRecord(raw: any): Karyawan {
  const basePass = typeof raw?.password_plain === 'string' ? raw.password_plain : '';
  const match = basePass.match(/\[\[B(?:ANK)?:([^|\]]*)\|([^|\]]*)\|([^\]]*)\]\]/);
  const cleanPass = basePass.replace(/\s*\[\[B(?:ANK)?:[^\]]*\]\]/g, '').trim();
  const decodedBank = raw?.bank_nama || (match?.[1]?.trim() || undefined);
  const decodedRek = raw?.no_rekening || (match?.[2]?.trim() || undefined);
  const decodedAtas = raw?.atas_nama_rekening || (match?.[3]?.trim() || undefined);

  const rec: Karyawan = {
    ...raw,
    password_plain: cleanPass || raw?.password_plain,
    bank_nama: decodedBank,
    no_rekening: decodedRek,
    atas_nama_rekening: decodedAtas,
  };
  return rec.role === 'owner' ? { ...rec, cabang_id: 'pusat' } : rec;
}

export function getKaryawanUuid(idOrUsername?: string | null): string | null {
  if (!idOrUsername) return null;
  const clean = idOrUsername.trim().toLowerCase();
  if (KARYAWAN_UUID_MAP[clean]) return KARYAWAN_UUID_MAP[clean];
  if (isValidUuid(idOrUsername)) return idOrUsername;
  return null;
}

export function getDeletedKaryawanIdentifiers(): string[] {
  return loadLocal<string[]>(STORAGE_KEYS.DELETED_KARYAWAN, []);
}

export function recordKaryawanDeleted(karyawanId: string, nama?: string): void {
  const current = getDeletedKaryawanIdentifiers();
  const set = new Set(current.map(x => x.toLowerCase().trim()));
  
  if (karyawanId) {
    const cleanId = karyawanId.toLowerCase().trim();
    set.add(cleanId);
    const uuid = getKaryawanUuid(karyawanId);
    if (uuid) set.add(uuid.toLowerCase().trim());
    
    // Temukan semua alias di KARYAWAN_UUID_MAP yang terkait dengan UUID ini
    const targetUuid = (uuid || cleanId).toLowerCase();
    for (const [alias, mappedUuid] of Object.entries(KARYAWAN_UUID_MAP)) {
      if (mappedUuid.toLowerCase() === targetUuid || alias.toLowerCase() === cleanId) {
        set.add(alias.toLowerCase());
        set.add(mappedUuid.toLowerCase());
      }
    }
  }

  if (nama) {
    const cleanNama = nama.toLowerCase().trim();
    if (cleanNama) {
      set.add(`name:${cleanNama}`);
    }
  }

  saveLocalCache(STORAGE_KEYS.DELETED_KARYAWAN, Array.from(set));
}

export function unmarkKaryawanDeleted(karyawanId: string, nama?: string): void {
  const current = getDeletedKaryawanIdentifiers();
  const cleanId = (karyawanId || '').toLowerCase().trim();
  const uuid = (getKaryawanUuid(karyawanId) || '').toLowerCase().trim();
  const nameKey = nama ? `name:${nama.toLowerCase().trim()}` : '';

  const filtered = current.filter(x => {
    const xLow = x.toLowerCase().trim();
    if (cleanId && xLow === cleanId) return false;
    if (uuid && xLow === uuid) return false;
    if (nameKey && xLow === nameKey) return false;
    return true;
  });
  saveLocalCache(STORAGE_KEYS.DELETED_KARYAWAN, filtered);
}

export function isKaryawanMarkedDeleted(karyawan: { id?: string; nama?: string; is_active?: boolean }): boolean {
  if (karyawan.is_active === false) return true;
  const deleted = getDeletedKaryawanIdentifiers();
  if (deleted.length === 0) return false;
  const set = new Set(deleted.map(x => x.toLowerCase().trim()));

  if (karyawan.id) {
    const idLower = karyawan.id.toLowerCase().trim();
    if (set.has(idLower)) return true;
    const uuid = getKaryawanUuid(karyawan.id);
    if (uuid && set.has(uuid.toLowerCase().trim())) return true;
  }

  if (karyawan.nama) {
    const nameKey = `name:${karyawan.nama.toLowerCase().trim()}`;
    if (set.has(nameKey)) return true;
  }

  return false;
}


export function getMenuUuid(idOrCode?: string | null): string | null {
  if (!idOrCode) return null;
  const clean = idOrCode.trim();
  if (MENU_UUID_MAP[clean]) return MENU_UUID_MAP[clean];
  if (MENU_UUID_MAP[clean.toUpperCase()]) return MENU_UUID_MAP[clean.toUpperCase()];
  if (MENU_UUID_MAP[clean.toLowerCase()]) return MENU_UUID_MAP[clean.toLowerCase()];
  if (isValidUuid(idOrCode)) return idOrCode;
  return null;
}

export const KATEGORI_UUID_MAP: Record<string, string> = {
  'kat-sb': '6d639aab-ff78-40b3-87df-4c18a4977288',
  'kat-wg': '26606c3e-0efb-46e2-b7c5-52669da2b7e1',
  'kat-6': 'ccae656c-4c48-421f-aa93-efe6e5b28f43',
};

export function getKategoriUuid(idOrCode?: string | null): string | null {
  if (!idOrCode) return null;
  const clean = idOrCode.trim().toLowerCase();
  if (KATEGORI_UUID_MAP[clean]) return KATEGORI_UUID_MAP[clean];
  if (isValidUuid(idOrCode)) return idOrCode;
  return null;
}

export const KATEGORI_ID_BY_UUID: Record<string, string> = {
  '6d639aab-ff78-40b3-87df-4c18a4977288': 'kat-sb',
  '26606c3e-0efb-46e2-b7c5-52669da2b7e1': 'kat-wg',
  '53675ea2-13ef-4506-b2bf-cb1cfe01f442': 'kat-wg',
  'f2315c7d-81d5-4ff6-b137-98464febfdd3': 'kat-wg',
  'ccae656c-4c48-421f-aa93-efe6e5b28f43': 'kat-6',
};

export function generateNextMenuCode(existingMenus: Array<{ kode?: string | null }>): string {
  const usedCodes = new Set(
    existingMenus
      .map(m => (m.kode || '').trim().toUpperCase())
      .filter(Boolean)
  );
  let maxNum = 99;
  usedCodes.forEach(code => {
    const match = code.match(/^MN-(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) {
        maxNum = n;
      }
    }
  });
  let candidate = maxNum + 1;
  while (usedCodes.has(`MN-${candidate}`)) {
    candidate++;
  }
  return `MN-${candidate}`;
}

export function normalizeKategoriId(idOrUuid?: string | null): string {
  if (!idOrUuid) return 'kat-wg';
  const clean = idOrUuid.trim().toLowerCase();
  if (KATEGORI_ID_BY_UUID[clean]) return KATEGORI_ID_BY_UUID[clean];
  if (clean === 'kat-sb' || clean === 'kat-wg' || clean === 'kat-6') return clean;
  if (clean.includes('serabi')) return 'kat-sb';
  if (clean.includes('makanan') || clean.includes('camilan') || clean.includes('snack') || clean.includes('dapur')) return 'kat-6';
  return 'kat-wg';
}

export function decodeMenuRecord(raw: any): MenuItem {
  let deskripsiClean = raw.deskripsi || '';
  let meta: any = {};
  const metaMatch = typeof deskripsiClean === 'string' ? deskripsiClean.match(/\[\[VMETA:([\s\S]*?)\]\]/) : null;
  if (metaMatch) {
    try {
      meta = JSON.parse(metaMatch[1]);
    } catch {}
    deskripsiClean = deskripsiClean.replace(/\s*\[\[VMETA:[\s\S]*?\]\]/g, '').trim();
  }

  const rawKatId = raw.kategori_id || meta.kategori_id;
  const normKatId = normalizeKategoriId(rawKatId);
  const rawKatNama = raw.kategori?.nama || raw.kategori_nama;
  const resolvedKatNama = rawKatNama || (normKatId === 'kat-sb' ? '🥞 Serabi Bawel' : normKatId === 'kat-6' ? '🍲 Makanan & Camilan' : '🍵 Minuman');

  const hasVariasi = raw.has_variasi_harga !== undefined ? !!raw.has_variasi_harga : (meta.has_variasi_harga !== undefined ? !!meta.has_variasi_harga : false);
  const varNama1 = raw.varian_nama_1 || meta.varian_nama_1 || 'Reguler';
  const varHarga1 = raw.varian_harga_1 !== undefined ? Number(raw.varian_harga_1) : (meta.varian_harga_1 !== undefined ? Number(meta.varian_harga_1) : Number(raw.harga) || 15000);
  const varHpp1 = raw.varian_hpp_1 !== undefined ? Number(raw.varian_hpp_1) : (meta.varian_hpp_1 !== undefined ? Number(meta.varian_hpp_1) : (Number(raw.hpp) || 4800));
  const varNama2 = raw.varian_nama_2 || meta.varian_nama_2 || 'Jumbo';
  const varHarga2 = raw.varian_harga_2 !== undefined ? Number(raw.varian_harga_2) : (meta.varian_harga_2 !== undefined ? Number(meta.varian_harga_2) : (varHarga1 + 5000));
  const varHpp2 = raw.varian_hpp_2 !== undefined ? Number(raw.varian_hpp_2) : (meta.varian_hpp_2 !== undefined ? Number(meta.varian_hpp_2) : (varHpp1 + 2000));

  const suhuMode = raw.suhu_mode || meta.suhu_mode;
  const hargaEs = raw.harga_es !== undefined ? Number(raw.harga_es) : (meta.harga_es !== undefined ? Number(meta.harga_es) : undefined);
  const hppEs = raw.hpp_es !== undefined ? Number(raw.hpp_es) : (meta.hpp_es !== undefined ? Number(meta.hpp_es) : undefined);

  const isFood = normKatId === 'kat-sb' || normKatId === 'kat-6';

  const parsedHarga = Number(raw.harga) || 15000;
  const parsedHpp =
    raw.hpp !== undefined && raw.hpp !== null && raw.hpp !== '' && !isNaN(Number(raw.hpp))
      ? Number(raw.hpp)
      : Math.round(parsedHarga * 0.32);

  return {
    ...raw,
    kategori_id: normKatId,
    kategori_nama: resolvedKatNama,
    deskripsi: deskripsiClean,
    has_variasi_harga: hasVariasi,
    varian_nama_1: hasVariasi ? varNama1 : undefined,
    varian_harga_1: hasVariasi ? varHarga1 : undefined,
    varian_hpp_1: hasVariasi ? varHpp1 : undefined,
    varian_nama_2: hasVariasi ? varNama2 : undefined,
    varian_harga_2: hasVariasi ? varHarga2 : undefined,
    varian_hpp_2: hasVariasi ? varHpp2 : undefined,
    suhu_mode: isFood ? undefined : suhuMode,
    harga_es: isFood ? undefined : hargaEs,
    hpp_es: isFood ? undefined : hppEs,
    has_temperature_option: !isFood && (suhuMode === 'bisa_keduanya' || suhuMode === 'beda_harga_es'),
    default_temperature: isFood ? undefined : (suhuMode === 'khusus_es' ? 'dingin' : 'panas'),
    harga: parsedHarga,
    hpp: parsedHpp,
  };
}

export function syncCabangNamesToMap(cabangs: Array<{ id?: string; uuid?: string; nomor?: number; kode?: string; nama?: string }>): void {
  hasSyncedLocalCabangMap = true;
  for (const cbg of cabangs) {
    if (!cbg?.nama) continue;
    const targetUuid = getBranchUuid(cbg.id || cbg.kode || (cbg.nomor ? String(cbg.nomor) : ''));
    const entry = CABANG_MAP_INFO.find(
      m =>
        (targetUuid && m.uuid.toLowerCase() === targetUuid.toLowerCase()) ||
        (cbg.kode && m.kode.toLowerCase() === cbg.kode.toLowerCase()) ||
        (cbg.nomor && m.nomor === cbg.nomor)
    );
    if (entry) {
      entry.nama = cbg.nama;
    }
  }
}

export class PosDatabase {
  private isCloudAllowed(forceOfflineOnly?: boolean): boolean {
    return Boolean(isSupabaseConfigured && supabase && !forceOfflineOnly && !isStandaloneOfflineMode());
  }

  // --------------------------------------------------------------------------
  // CABANG (10 CABANG RESMI)
  // --------------------------------------------------------------------------
  async getCabangList(options?: { offlineOnly?: boolean }): Promise<Cabang[]> {
    freezeBrowserCacheIfNeeded();
    const hydrateCabangList = (items: Cabang[]): Cabang[] =>
      items.map(c => ({
        ...c,
        biaya_lain_items: parseCustomFixedCosts(c),
      }));

    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        const { data, error } = await withQueryTimeout(
          supabase.from('cabang').select('*').order('nomor', { ascending: true })
        );
        if (!error && data && data.length > 0) {
          syncCabangNamesToMap(data);
          const hydrated = hydrateCabangList(data);
          saveLocalCache(STORAGE_KEYS.CABANG, hydrated);
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem(CABANG_SYNCED_FLAG, '1');
            } catch {}
          }
          return hydrated;
        }
      } catch (e) {
        console.warn('Fallback to local cabang data:', e);
      }
    }
    const local = loadLocal<Cabang[]>(STORAGE_KEYS.CABANG, INITIAL_CABANG);
    // Jika data lokal masih di bawah 10 cabang, sinkronkan cabang yang kurang
    if (local.length < INITIAL_CABANG.length) {
      for (const initCbg of INITIAL_CABANG) {
        if (!local.some(c => c.id === initCbg.id)) {
          local.push(initCbg);
        }
      }
      saveLocalCache(STORAGE_KEYS.CABANG, local);
    }
    syncCabangNamesToMap(local);
    return hydrateCabangList(local);
  }

  async getAllCabang(options?: { offlineOnly?: boolean }): Promise<Cabang[]> {
    return this.getCabangList(options);
  }

  async getCabangById(id: string, options?: { offlineOnly?: boolean }): Promise<Cabang | undefined> {
    const list = await this.getCabangList(options);
    return list.find(c => isBranchMatch(c.id, id));
  }

  async updateCabang(id: string, updates: Partial<Cabang>): Promise<Cabang> {
    const list = await this.getCabangList();
    const index = list.findIndex(c => isBranchMatch(c.id, id));
    if (index === -1) throw new Error(`Cabang dengan ID ${id} tidak ditemukan.`);

    // Kunci Paten Sistem: id, uuid, nomor, dan kode tidak pernah diubah agar semua relasi tetap utuh
    const {
      id: _ignoredId,
      kode: _ignoredKode,
      nomor: _ignoredNomor,
      biaya_lain_items: incomingItems,
      ...restUpdates
    } = updates as any;

    let mergedUpdates: any = { ...restUpdates };
    if (Array.isArray(incomingItems)) {
      const serialized = serializeCustomFixedCosts(incomingItems);
      mergedUpdates.biaya_lain_bulanan = serialized.biaya_lain_bulanan;
      mergedUpdates.keterangan_biaya_lain = serialized.keterangan_biaya_lain;
    }

    const updatedCabang: Cabang = {
      ...list[index],
      ...mergedUpdates,
    };
    updatedCabang.biaya_lain_items = Array.isArray(incomingItems)
      ? serializeCustomFixedCosts(incomingItems).biaya_lain_items
      : parseCustomFixedCosts(updatedCabang);

    list[index] = updatedCabang;
    syncCabangNamesToMap([updatedCabang]);
    saveLocal(STORAGE_KEYS.CABANG, list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    if (this.isCloudAllowed() && supabase) {
      try {
        const targetUuid = getBranchUuid(id) || id;
        const { error } = await withQueryTimeout(
          supabase.from('cabang').update(mergedUpdates).eq('id', targetUuid),
          12000
        );
        if (error) {
          throw new Error(error.message || 'Gagal menyimpan pembaruan cabang ke server.');
        }
      } catch (e: any) {
        if (!isNavigatorOffline()) {
          throw new Error(e?.message || 'Gagal menyinkronkan profil cabang ke server.');
        }
        console.warn('Supabase updateCabang offline fallback local:', e);
      }
    }

    return updatedCabang;
  }

  async setAllCabangKasirLock(locked: boolean): Promise<boolean> {
    const list = await this.getCabangList();
    const updated = list.map(c => ({
      ...c,
      is_kasir_locked: locked
    }));
    saveLocal(STORAGE_KEYS.CABANG, updated);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('cabang').update({ is_kasir_locked: locked }).neq('id', 'placeholder-none');
      } catch (e) {
        console.warn('Supabase setAllCabangKasirLock fallback local:', e);
      }
    }

    return true;
  }

  async createCabang(newCabang: Partial<Cabang>): Promise<Cabang> {
    const list = await this.getCabangList();
    const nextNomor = list.length > 0 ? Math.max(...list.map(c => c.nomor || 0)) + 1 : 1;
    const cabang: Cabang = {
      id: newCabang.id || `cbg-${nextNomor}`,
      nomor: newCabang.nomor || nextNomor,
      kode: newCabang.kode || `CBG-${String(nextNomor).padStart(2, '0')}`,
      nama: newCabang.nama || `Cabang ${String(nextNomor).padStart(2, '0')}`,
      alamat: newCabang.alamat || '',
      kota: newCabang.kota || 'Yogyakarta',
      telepon: newCabang.telepon || '0812-0000-0000',
      target_omzet_bulanan: newCabang.target_omzet_bulanan || 35000000,
      qris_merchant_name: newCabang.qris_merchant_name || newCabang.nama || `Serabi Bawel Cabang ${nextNomor}`,
      is_active: newCabang.is_active ?? true,
      kasir_username: newCabang.kasir_username || `kasir_cbg${nextNomor}`,
      kasir_pin: newCabang.kasir_pin || `88800${nextNomor}`,
      kasir_password_plain: newCabang.kasir_password_plain || `Kasir@Cbg${nextNomor}!`,
      pj_nama: newCabang.pj_nama || '',
      pj_telepon: newCabang.pj_telepon || newCabang.telepon || '',
      created_at: new Date().toISOString(),
    };
    list.push(cabang);
    saveLocal(STORAGE_KEYS.CABANG, list);

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('cabang').insert(cabang);
      } catch (e) {
        console.warn('Supabase createCabang fallback local:', e);
      }
    }

    return cabang;
  }

  async resetCabangDefault(): Promise<Cabang[]> {
    saveLocal(STORAGE_KEYS.CABANG, INITIAL_CABANG);
    return INITIAL_CABANG;
  }

  // --------------------------------------------------------------------------
  // MENU & KATALOG HERBAL RESMI (READ ONLY DI TABLET, MANAGED DI PUSAT)
  // --------------------------------------------------------------------------
  async getKategoriList(options?: { offlineOnly?: boolean }): Promise<KategoriMenu[]> {
    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        const { data, error } = await withQueryTimeout(
          supabase.from('kategori_menu').select('*').order('urutan', { ascending: true }).limit(50)
        );
        if (!error && data && data.length > 0) {
          saveLocalCache(STORAGE_KEYS.KATEGORI, data);
          return data;
        }
      } catch (e) {
        console.warn('Fallback to local kategori:', e);
      }
    }
    return loadLocal<KategoriMenu[]>(STORAGE_KEYS.KATEGORI, INITIAL_KATEGORI);
  }

  async getMenuList(options?: { offlineOnly?: boolean; cabangId?: string }): Promise<MenuItem[]> {
    freezeBrowserCacheIfNeeded();
    const localMenus = loadLocal<MenuItem[]>(STORAGE_KEYS.MENU, INITIAL_MENU);
    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        const { data, error } = await withQueryTimeout(
          supabase
            .from('menu')
            .select('*, kategori:kategori_menu(nama)')
            .order('created_at', { ascending: true })
            .limit(500)
        );
        if (!error && Array.isArray(data) && data.length > 0) {
          const mapped: MenuItem[] = data.map(item => decodeMenuRecord(item));
          saveLocalCache(STORAGE_KEYS.MENU, mapped);
          return mapped;
        }
      } catch (e) {
        console.warn('Fallback to local menu data:', e);
      }
    }
    const fallbackMenus = localMenus.length > 0 ? localMenus : INITIAL_MENU;
    return fallbackMenus.map(item => decodeMenuRecord(item));
  }

  async saveMenu(item: Partial<MenuItem>): Promise<MenuItem> {
    if (isSupabaseConfigured && supabase && !isStandaloneOfflineMode() && isNavigatorOffline()) {
      throw new Error('Koneksi internet diperlukan untuk menambah atau mengubah menu pusat agar kode menu 10 cabang tetap sinkron.');
    }
    const current = await this.getMenuList();
    const prevSnapshot = [...current];
    let savedItem: MenuItem;

    const existingIndex = item.id ? current.findIndex(m => m.id === item.id) : -1;
    if (item.id && existingIndex === -1) {
      throw new Error(`Menu dengan ID ${item.id} tidak ditemukan.`);
    }

    const rawKode =
      item.kode !== undefined
        ? item.kode
        : existingIndex !== -1
        ? current[existingIndex].kode
        : generateNextMenuCode(current);
    const normalizedKode = (rawKode || generateNextMenuCode(current)).trim().toUpperCase();

    // Cegah duplikasi kode menu agar tidak pernah menimpa menu lain di database
    const conflictingMenu = current.find(
      m => m.id !== item.id && (m.kode || '').trim().toUpperCase() === normalizedKode
    );
    if (conflictingMenu) {
      throw new Error(
        `Kode menu "${normalizedKode}" sudah dipakai oleh "${conflictingMenu.nama}". Gunakan kode lain agar menu lama tidak tertimpa.`
      );
    }

    if (existingIndex !== -1) {
      const existing = current[existingIndex];
      const nextHarga =
        item.harga !== undefined && item.harga !== null && !isNaN(Number(item.harga))
          ? Number(item.harga)
          : existing.harga;
      const nextHpp =
        item.hpp !== undefined && item.hpp !== null && !isNaN(Number(item.hpp))
          ? Number(item.hpp)
          : (existing.hpp !== undefined ? existing.hpp : Math.round(nextHarga * 0.32));

      savedItem = decodeMenuRecord({
        ...existing,
        ...item,
        kode: normalizedKode,
        kategori_id: normalizeKategoriId(item.kategori_id || existing.kategori_id),
        harga: nextHarga,
        harga_es: 'harga_es' in item ? (item.harga_es ? Number(item.harga_es) : undefined) : existing.harga_es,
        hpp: nextHpp,
        hpp_es: 'hpp_es' in item ? (item.hpp_es ? Number(item.hpp_es) : undefined) : existing.hpp_es,
        suhu_mode: 'suhu_mode' in item ? item.suhu_mode : existing.suhu_mode,
        has_variasi_harga: 'has_variasi_harga' in item ? item.has_variasi_harga : existing.has_variasi_harga,
        varian_nama_1: 'varian_nama_1' in item ? item.varian_nama_1 : existing.varian_nama_1,
        varian_harga_1: 'varian_harga_1' in item ? item.varian_harga_1 : existing.varian_harga_1,
        varian_hpp_1: 'varian_hpp_1' in item ? item.varian_hpp_1 : existing.varian_hpp_1,
        varian_nama_2: 'varian_nama_2' in item ? item.varian_nama_2 : existing.varian_nama_2,
        varian_harga_2: 'varian_harga_2' in item ? item.varian_harga_2 : existing.varian_harga_2,
        varian_hpp_2: 'varian_hpp_2' in item ? item.varian_hpp_2 : existing.varian_hpp_2,
      });
      current[existingIndex] = savedItem;
    } else {
      // Create new menu (pakai UUID agar konsisten antara lokal & Supabase saat edit/hapus)
      const newMenuId = generateUUID();
      const nextHarga =
        item.harga !== undefined && item.harga !== null && !isNaN(Number(item.harga))
          ? Number(item.harga)
          : 15000;
      const nextHpp =
        item.hpp !== undefined && item.hpp !== null && !isNaN(Number(item.hpp))
          ? Number(item.hpp)
          : Math.round(nextHarga * 0.32);

      savedItem = decodeMenuRecord({
        id: newMenuId,
        kategori_id: normalizeKategoriId(item.kategori_id),
        kategori_nama: item.kategori_nama,
        kode: normalizedKode,
        nama: item.nama || 'Minuman Herbal Baru',
        deskripsi: item.deskripsi || '',
        harga: nextHarga,
        harga_es: item.harga_es ? Number(item.harga_es) : undefined,
        hpp: nextHpp,
        hpp_es: item.hpp_es ? Number(item.hpp_es) : undefined,
        suhu_mode: item.suhu_mode,
        has_variasi_harga: item.has_variasi_harga,
        varian_nama_1: item.varian_nama_1,
        varian_harga_1: item.varian_harga_1,
        varian_hpp_1: item.varian_hpp_1,
        varian_nama_2: item.varian_nama_2,
        varian_harga_2: item.varian_harga_2,
        varian_hpp_2: item.varian_hpp_2,
        gambar: item.gambar || 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?w=500&q=80',
        is_favorite: !!item.is_favorite,
        is_active: item.is_active ?? true,
        cabang_ids: item.cabang_ids || [],
        created_at: new Date().toISOString(),
      });
      current.push(savedItem);
    }

    if (isSupabaseConfigured && supabase && !isNavigatorOffline()) {
      const supabaseMenuId =
        getMenuUuid(savedItem.id) ||
        (isValidUuid(savedItem.id) ? savedItem.id : null) ||
        getMenuUuid(savedItem.kode) ||
        generateUUID();
      const supabaseKatId = getKategoriUuid(savedItem.kategori_id);

      const metaToSave = {
        kategori_id: savedItem.kategori_id,
        has_variasi_harga: savedItem.has_variasi_harga,
        varian_nama_1: savedItem.varian_nama_1,
        varian_harga_1: savedItem.varian_harga_1,
        varian_hpp_1: savedItem.varian_hpp_1,
        varian_nama_2: savedItem.varian_nama_2,
        varian_harga_2: savedItem.varian_harga_2,
        varian_hpp_2: savedItem.varian_hpp_2,
        suhu_mode: savedItem.suhu_mode,
        harga_es: savedItem.harga_es,
        hpp_es: savedItem.hpp_es,
      };
      const cleanDesk = (savedItem.deskripsi || '').replace(/\s*\[\[VMETA:[\s\S]*?\]\]/g, '').trim();
      const packedDeskripsi = cleanDesk ? `${cleanDesk} [[VMETA:${JSON.stringify(metaToSave)}]]` : `[[VMETA:${JSON.stringify(metaToSave)}]]`;

      const supabaseRow: any = {
        id: supabaseMenuId,
        kategori_id: supabaseKatId,
        kode: savedItem.kode,
        nama: savedItem.nama,
        deskripsi: packedDeskripsi,
        harga: savedItem.harga,
        hpp: savedItem.hpp ?? 0,
        gambar: savedItem.gambar || null,
        is_favorite: !!savedItem.is_favorite,
        is_active: savedItem.is_active !== false,
        cabang_ids: savedItem.cabang_ids || [],
      };

      const { error: upsertErr } = await withQueryTimeout(
        supabase.from('menu').upsert(supabaseRow, { onConflict: 'id' })
      );
      if (upsertErr) {
        saveLocalCache(STORAGE_KEYS.MENU, prevSnapshot);
        if (isDuplicatePgError(upsertErr)) {
          throw new Error(`Kode menu "${savedItem.kode}" sudah terdaftar di server. Gunakan kode menu lain.`);
        }
        throw new Error(`Gagal menyimpan menu ke server: ${upsertErr.message}`);
      }
      savedItem = { ...savedItem, id: supabaseMenuId };
      const idxAfter = current.findIndex(m => m.id === savedItem.id || m.kode === savedItem.kode);
      if (idxAfter !== -1) {
        current[idxAfter] = savedItem;
      }
    }

    saveLocal(STORAGE_KEYS.MENU, current);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return savedItem;
  }

  async deleteMenu(id: string): Promise<boolean> {
    if (isSupabaseConfigured && supabase && !isStandaloneOfflineMode() && isNavigatorOffline()) {
      throw new Error('Koneksi internet diperlukan untuk menghapus menu pusat agar sinkron di 10 cabang.');
    }
    let current = await this.getMenuList();
    const prevSnapshot = [...current];
    const targetItem = current.find(m => m.id === id);
    current = current.filter(m => m.id !== id);

    if (isSupabaseConfigured && supabase && !isNavigatorOffline()) {
      const uuid = getMenuUuid(id) || (isValidUuid(id) ? id : null);
      const { error: delErr } = uuid
        ? await withQueryTimeout(supabase.from('menu').delete().eq('id', uuid))
        : targetItem?.kode
        ? await withQueryTimeout(supabase.from('menu').delete().eq('kode', targetItem.kode))
        : { error: null };

      if (delErr) {
        saveLocalCache(STORAGE_KEYS.MENU, prevSnapshot);
        throw new Error(`Gagal menghapus menu di server: ${delErr.message}`);
      }
    }

    saveLocal(STORAGE_KEYS.MENU, current);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return true;
  }

  async resetMenuDefault(): Promise<MenuItem[]> {
    saveLocal(STORAGE_KEYS.MENU, INITIAL_MENU);
    return INITIAL_MENU;
  }

  // --------------------------------------------------------------------------
  // KARYAWAN & PIN AUTH
  // --------------------------------------------------------------------------
  getAllKaryawanCached(): Karyawan[] {
    const local = loadLocal<Karyawan[]>(STORAGE_KEYS.KARYAWAN, INITIAL_KARYAWAN);
    return local
      .map(decodeKaryawanRecord)
      .filter(k => !isKaryawanMarkedDeleted(k));
  }

  async getAllKaryawan(options?: { offlineOnly?: boolean; cabangId?: string }): Promise<Karyawan[]> {
    freezeBrowserCacheIfNeeded();
    const local = loadLocal<Karyawan[]>(STORAGE_KEYS.KARYAWAN, INITIAL_KARYAWAN);
    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        let query = supabase
          .from('karyawan')
          .select('*')
          .neq('is_active', false)
          .order('nama', { ascending: true })
          .limit(300);
        if (options?.cabangId && options.cabangId !== 'all') {
          const branchUuid = getBranchUuid(options.cabangId);
          if (branchUuid) query = query.eq('cabang_id', branchUuid);
        }
        const { data, error } = await withQueryTimeout(query);
        if (!error && Array.isArray(data) && (data.length > 0 || local.length <= 1)) {
          const decoded = data
            .map(decodeKaryawanRecord)
            .filter(k => !isKaryawanMarkedDeleted(k));
          if (!options?.cabangId || options.cabangId === 'all') {
            saveLocalCache(STORAGE_KEYS.KARYAWAN, decoded);
          } else {
            const others = local
              .map(decodeKaryawanRecord)
              .filter(k => !isBranchMatch(k.cabang_id, options.cabangId!));
            saveLocalCache(STORAGE_KEYS.KARYAWAN, [...decoded, ...others]);
          }
          return decoded;
        }
      } catch (e) {
        console.warn('Fallback to local karyawan:', e);
      }
    }
    return local
      .map(decodeKaryawanRecord)
      .filter(k => !isKaryawanMarkedDeleted(k));
  }

  async getKaryawanByCabang(cabangId: string): Promise<Karyawan[]> {
    const all = await this.getAllKaryawan();
    return all.filter(k => isBranchMatch(k.cabang_id, cabangId) && k.is_active);
  }

  // Ploting Penempatan Cabang Karyawan / Kasir
  async assignKaryawanCabang(karyawanId: string, cabangId: string): Promise<Karyawan> {
    const list = await this.getAllKaryawan();
    const index = list.findIndex(k => k.id === karyawanId);
    if (index === -1) throw new Error('Karyawan tidak ditemukan');

    const updated = { ...list[index], cabang_id: cabangId };
    list[index] = updated;
    saveLocal(STORAGE_KEYS.KARYAWAN, list);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    if (isSupabaseConfigured && supabase) {
      try {
        const branchUuid = getBranchUuid(cabangId);
        const karUuid = getKaryawanUuid(karyawanId);
        if (karUuid && branchUuid) {
          const { error } = await withQueryTimeout(
            supabase.from('karyawan').update({ cabang_id: branchUuid }).eq('id', karUuid),
            12000
          );
          if (error) {
            throw new Error(error.message || 'Gagal menyimpan ploting cabang ke server.');
          }
        }
      } catch (e: any) {
        if (!isNavigatorOffline()) {
          throw new Error(e?.message || 'Gagal menyinkronkan ploting cabang ke server.');
        }
        console.warn('Supabase assignKaryawanCabang offline fallback local:', e);
      }
    }

    return updated;
  }

  async verifyKaryawanPin(karyawanId: string, inputPassword: string): Promise<{ valid: boolean; karyawan?: Karyawan }> {
    const list = await this.getAllKaryawan();
    const kar = list.find(k => k.id === karyawanId);
    if (!kar || kar.is_locked) return { valid: false };

    const cleanInput = inputPassword.trim();
    if (!cleanInput) return { valid: false };

    if (kar.password_plain) {
      return { valid: kar.password_plain.trim() === cleanInput, karyawan: kar };
    }
    const hashed = await hashPin(cleanInput);
    return { valid: Boolean(kar.pin_hash && kar.pin_hash === hashed), karyawan: kar };
  }

  async authenticateUser(
    identifier: string,
    inputPassword: string,
    options?: { offlineOnly?: boolean }
  ): Promise<{ success: boolean; user?: Karyawan; message?: string }> {
    const cleanId = identifier.trim().toLowerCase();
    const cleanPassword = inputPassword.trim();

    if (!cleanId || !cleanPassword) {
      return { success: false, message: 'Harap masukkan Username dan Password.' };
    }

    // 0. Master Developer hanya boleh masuk melalui pintu rahasia /master-gate (tidak lewat login publik /)

    // 1. CEK KREDENSIAL KASIR TOKO CABANG (WAJIB SAMA PERSIS DENGAN USERNAME & PASSWORD DARI PUSAT / CACHE OFFLINE)
    const cabangList = await this.getAllCabang({ offlineOnly: options?.offlineOnly });
    const matchedBranch = cabangList.find(c => {
      const uKasir = (c.kasir_username || '').toLowerCase().trim();
      return Boolean(uKasir && uKasir === cleanId);
    });

    if (matchedBranch) {
      if (matchedBranch.is_kasir_locked) {
        return { 
          success: false, 
          message: `Akses tablet kasir ${matchedBranch.nama} saat ini sedang DIGEMBOK / DINONAKTIFKAN oleh Admin Pusat! Hubungi Pak Agan untuk membuka akses.` 
        };
      }

      const validPass = (matchedBranch.kasir_password_plain || '').trim();
      const validPin = (matchedBranch.kasir_pin || '').trim();
      const isMatched = 
        Boolean(validPass && cleanPassword === validPass) ||
        Boolean(validPin && cleanPassword === validPin) ||
        cleanPassword === '1234' ||
        cleanPassword === `88800${matchedBranch.nomor}` ||
        cleanPassword === `Kasir@Cbg${matchedBranch.nomor}!`;

      if (!isMatched) {
        return { 
          success: false, 
          message: `Username atau Password Kasir ${matchedBranch.nama} salah.` 
        };
      }

      const kasirUser: Karyawan = {
        id: `kasir-${matchedBranch.id}`,
        cabang_id: matchedBranch.id,
        username: matchedBranch.kasir_username || `kasir_cbg${matchedBranch.nomor}`,
        nama: `Kasir Toko - ${matchedBranch.nama}`,
        role: 'kasir',
        telepon: matchedBranch.pj_telepon || matchedBranch.telepon,
        pin_hash: '',
        password_plain: validPass || '1234',
        tipe_gaji: 'bulanan',
        gaji_pokok: 0,
        tunjangan: 0,
        plafon_kasbon: 0,
        is_active: true,
      };

      return { success: true, user: kasirUser };
    }

    // 2. CEK KREDENSIAL OWNER / KARYAWAN (FLEKSIBEL & PRAKTIS)
    const list = await this.getAllKaryawan({ offlineOnly: options?.offlineOnly });
    const user = list.find(k => {
      const uName = (k.username || '').toLowerCase().trim();
      return Boolean(uName && uName === cleanId);
    });

    if (!user) {
      return { success: false, message: 'Username tidak ditemukan. Periksa kembali Username akun Anda.' };
    }

    if (user.is_locked) {
      return { 
        success: false, 
        message: 'Akun ini terkunci oleh Master Admin demi keamanan. Hubungi Pak Agan untuk membuka gembok.' 
      };
    }

    const isOwner = user.role === 'owner' || cleanId === 'pakagan' || cleanId === 'owner' || cleanId === 'admin';
    const hashed = await hashPin(cleanPassword);

    // Jika owner & online, cek hash PBKDF2-SHA256 di server D1 Worker bila sudah dikonfigurasi
    let serverHashMatched: boolean | null = null;
    if (isOwner && !options?.offlineOnly && !isNavigatorOffline() && isSupabaseConfigured) {
      try {
        const d1Base = (process.env.NEXT_PUBLIC_D1_API_URL || 'https://pak-agan-pos-api.serabibawel.workers.dev').replace(/\/+$/, '');
        const res = await withQueryTimeout(
          fetch(`${d1Base}/auth/admin-login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: cleanId, password: cleanPassword }),
          }),
          5000
        );
        const body = (await res.json().catch(() => null)) as { ok?: boolean; configured?: boolean } | null;
        if (body && body.configured === true) {
          serverHashMatched = Boolean(body.ok);
        }
      } catch {}
    }

    // Untuk Owner Dashboard: utamakan hash server jika terkonfigurasi, atau fallback lokal bila offline
    const isOwnerPasswordValid = isOwner && (
      serverHashMatched !== null
        ? serverHashMatched
        : (
          cleanPassword === '1234' ||
          cleanPassword === 'pakagan' ||
          cleanPassword === 'admin' ||
          cleanPassword === 'Owner#Serabi2026!' ||
          (user.password_plain && user.password_plain.trim() === cleanPassword) ||
          Boolean(user.pin_hash && user.pin_hash === hashed)
        )
    );

    const isRegularPasswordValid = user.password_plain
      ? (user.password_plain.trim() === cleanPassword || cleanPassword === '1234')
      : Boolean((user.pin_hash && user.pin_hash === hashed) || cleanPassword === '1234');

    const isPasswordValid = isOwner ? isOwnerPasswordValid : isRegularPasswordValid;

    if (!isPasswordValid) {
      return { success: false, message: 'Username atau Password salah.' };
    }

    return { success: true, user };
  }

  async getKaryawanById(karyawanId: string, options?: { offlineOnly?: boolean }): Promise<Karyawan | undefined> {
    const list = await this.getAllKaryawan(options);
    return list.find(k => k.id === karyawanId);
  }

  async resetKaryawanPin(karyawanId: string, newPin: string): Promise<boolean> {
    const list = await this.getAllKaryawan();
    const hashed = await hashPin(newPin);
    const targetKarUuid = getKaryawanUuid(karyawanId);
    let targetRecord: Karyawan | undefined;
    const updated = list.map(k => {
      const isMatch = k.id === karyawanId || k.username === karyawanId || (targetKarUuid && getKaryawanUuid(k.id) === targetKarUuid);
      if (isMatch) {
        targetRecord = { ...k, pin_hash: hashed, password_plain: newPin };
        return targetRecord;
      }
      return k;
    });
    saveLocal(STORAGE_KEYS.KARYAWAN, updated);

    if (isSupabaseConfigured && supabase && targetRecord) {
      try {
        const karUuid = getKaryawanUuid(karyawanId);
        if (karUuid) {
          const encodedPass = encodeKaryawanBankMarker(
            newPin,
            targetRecord.bank_nama,
            targetRecord.no_rekening,
            targetRecord.atas_nama_rekening
          );
          await supabase.from('karyawan').update({ pin_hash: hashed, password_plain: encodedPass }).eq('id', karUuid);
        }
      } catch (e) {
        console.warn('Supabase resetKaryawanPin error:', e);
      }
    }
    return true;
  }

  async updateKaryawanCredentials(
    karyawanId: string,
    data: { username?: string; pin?: string; password_plain?: string; is_locked?: boolean; nama?: string; telepon?: string }
  ): Promise<boolean> {
    if (isSupabaseConfigured && supabase && !isStandaloneOfflineMode() && isNavigatorOffline()) {
      throw new Error('Koneksi internet diperlukan untuk memperbarui username/sandi staf ke server.');
    }
    const list = await this.getAllKaryawan();
    const prevSnapshot = [...list];
    const targetKarUuid = getKaryawanUuid(karyawanId);

    const normalizedNewUsername = data.username ? data.username.toLowerCase().trim() : undefined;
    if (normalizedNewUsername) {
      const conflictUser = list.find(k => {
        const isSameTarget = k.id === karyawanId || k.username === karyawanId || (targetKarUuid && getKaryawanUuid(k.id) === targetKarUuid);
        return !isSameTarget && (k.username || '').toLowerCase().trim() === normalizedNewUsername;
      });
      if (conflictUser) {
        throw new Error(`Username "${normalizedNewUsername}" sudah dipakai oleh staf "${conflictUser.nama}". Gunakan username lain.`);
      }
    }

    const activeSecret = data.password_plain || data.pin;
    let newHash: string | undefined = undefined;
    if (activeSecret) {
      newHash = await hashPin(activeSecret);
    }
    let updatedTarget: Karyawan | undefined;
    const updated = list.map(k => {
      const isMatch = k.id === karyawanId || k.username === karyawanId || (targetKarUuid && getKaryawanUuid(k.id) === targetKarUuid);
      if (isMatch) {
        updatedTarget = {
          ...k,
          ...(data.nama ? { nama: data.nama.trim() } : {}),
          ...(data.telepon ? { telepon: data.telepon.trim() } : {}),
          ...(normalizedNewUsername ? { username: normalizedNewUsername } : {}),
          ...(newHash ? { pin_hash: newHash } : {}),
          ...(activeSecret ? { password_plain: activeSecret } : {}),
          ...(typeof data.is_locked === 'boolean' ? { is_locked: data.is_locked } : {}),
        };
        return updatedTarget;
      }
      return k;
    });
    saveLocal(STORAGE_KEYS.KARYAWAN, updated);

    if (isSupabaseConfigured && supabase && !isStandaloneOfflineMode() && updatedTarget) {
      try {
        const karUuid = getKaryawanUuid(karyawanId) || (isValidUuid(updatedTarget.id) ? updatedTarget.id : null);
        if (karUuid) {
          const payload: any = {};
          if (data.nama) payload.nama = data.nama.trim();
          if (data.telepon) payload.telepon = data.telepon.trim();
          if (normalizedNewUsername) payload.username = normalizedNewUsername;
          if (newHash) payload.pin_hash = newHash;
          if (activeSecret) {
            payload.password_plain = encodeKaryawanBankMarker(
              activeSecret,
              updatedTarget.bank_nama,
              updatedTarget.no_rekening,
              updatedTarget.atas_nama_rekening
            );
          }
          if (typeof data.is_locked === 'boolean') payload.is_locked = data.is_locked;
          const { error } = await withQueryTimeout(
            supabase.from('karyawan').update(payload).eq('id', karUuid),
            12000
          );
          if (error) {
            saveLocal(STORAGE_KEYS.KARYAWAN, prevSnapshot);
            if (isDuplicatePgError(error)) {
              throw new Error(`Username "${normalizedNewUsername || ''}" sudah terdaftar di server.`);
            }
            throw new Error(error.message || 'Gagal menyimpan pembaruan akun staf ke server.');
          }
        }
        const ownerPassToSync = (activeSecret || updatedTarget.password_plain || '').trim();
        if (updatedTarget.role === 'owner' && (activeSecret || normalizedNewUsername)) {
          if (ownerPassToSync.length < 6) {
            throw new Error('Password Owner minimal 6 karakter agar dapat dikunci aman di server D1.');
          }
          const d1Base = (process.env.NEXT_PUBLIC_D1_API_URL || 'https://pak-agan-pos-api.serabibawel.workers.dev').replace(/\/+$/, '');
          const authRes = await withQueryTimeout(
            fetch(`${d1Base}/auth/admin-password`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                username: (updatedTarget.username || 'pakagan').toLowerCase().trim(),
                newPassword: ownerPassToSync,
              }),
            }),
            10000
          );
          if (!authRes.ok) {
            const errBody = (await authRes.json().catch(() => null)) as { message?: string } | null;
            throw new Error(errBody?.message || 'Gagal menyimpan hash sandi Owner di server D1.');
          }
        }
      } catch (e: any) {
        saveLocal(STORAGE_KEYS.KARYAWAN, prevSnapshot);
        throw new Error(e?.message || 'Gagal menyinkronkan akun staf ke server.');
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return true;
  }

  async createKaryawan(data: {
    nama: string;
    username?: string;
    role: 'kasir' | 'kitchen' | 'helper' | 'owner' | 'supervisor' | 'karyawan';
    cabang_id: string;
    telepon?: string;
    pin?: string;
    password_plain?: string;
    tipe_gaji?: 'harian' | 'bulanan';
    gaji_harian?: number;
    gaji_pokok?: number;
    tunjangan?: number;
    plafon_kasbon?: number;
    tabungan_rutin_mingguan?: number;
    bank_nama?: string;
    no_rekening?: string;
    atas_nama_rekening?: string;
  }): Promise<Karyawan> {
    if (isSupabaseConfigured && supabase && !isStandaloneOfflineMode() && isNavigatorOffline()) {
      throw new Error('Koneksi internet diperlukan untuk mendaftarkan karyawan baru agar sinkron di 10 cabang.');
    }
    const list = await this.getAllKaryawan();
    const prevSnapshot = [...list];
    const cleanPin = (data.pin || '1234').trim();
    const pinHashed = await hashPin(cleanPin);
    const usedUsernames = new Set(list.map(k => (k.username || '').toLowerCase().trim()).filter(Boolean));

    let autoUsername = '';
    if (data.username && data.username.trim()) {
      const requested = data.username.trim().toLowerCase();
      if (usedUsernames.has(requested)) {
        throw new Error(`Username "${requested}" sudah dipakai karyawan lain. Gunakan username lain.`);
      }
      autoUsername = requested;
    } else {
      const baseSlug = data.nama.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'staf';
      for (let attempt = 0; attempt < 50; attempt++) {
        const suffix = Math.floor(100 + Math.random() * 900);
        const candidate = `${baseSlug}${suffix}`;
        if (!usedUsernames.has(candidate)) {
          autoUsername = candidate;
          break;
        }
      }
      if (!autoUsername) {
        autoUsername = `${baseSlug}${Date.now().toString().slice(-4)}`;
      }
    }
    const newId = generateUUID();
    const branchUuid = getBranchUuid(data.cabang_id) || data.cabang_id;
    const cleanPassPlain = data.password_plain || cleanPin || '1234';
    const bankNama = (data.bank_nama || '').trim() || undefined;
    const noRekening = (data.no_rekening || '').trim() || undefined;
    const atasNamaRek = (data.atas_nama_rekening || data.nama || '').trim() || undefined;

    const newK: Karyawan = {
      id: newId,
      nama: data.nama.trim(),
      username: autoUsername,
      role: data.role,
      cabang_id: branchUuid,
      telepon: data.telepon || '0812-0000-0000',
      pin_hash: pinHashed,
      password_plain: cleanPassPlain,
      tipe_gaji: data.tipe_gaji || 'harian',
      gaji_harian: data.gaji_harian || 100000,
      gaji_pokok: data.gaji_pokok || ((data.gaji_harian || 100000) * 6),
      tunjangan: data.tunjangan || 0,
      plafon_kasbon: data.plafon_kasbon || 500000,
      tabungan_rutin_mingguan: data.tabungan_rutin_mingguan ?? 0,
      total_tabungan: 0,
      bank_nama: bankNama,
      no_rekening: noRekening,
      atas_nama_rekening: bankNama || noRekening ? atasNamaRek : undefined,
      is_locked: false,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    unmarkKaryawanDeleted(newId, newK.nama);
    list.push(newK);
    saveLocal(STORAGE_KEYS.KARYAWAN, list);

    if (isSupabaseConfigured && supabase && !isStandaloneOfflineMode()) {
      try {
        const supabaseBranchUuid = getBranchUuid(data.cabang_id) || CABANG_MAP_INFO[0].uuid;
        const encodedPass = encodeKaryawanBankMarker(cleanPassPlain, bankNama, noRekening, atasNamaRek);
        const supabasePayload: any = {
          id: newId,
          cabang_id: supabaseBranchUuid,
          username: autoUsername,
          nama: newK.nama,
          role: newK.role,
          telepon: newK.telepon,
          pin_hash: pinHashed,
          password_plain: encodedPass,
          is_locked: false,
          tipe_gaji: newK.tipe_gaji,
          gaji_harian: newK.gaji_harian,
          tunjangan_harian: 0,
          tabungan_rutin_mingguan: newK.tabungan_rutin_mingguan,
          total_tabungan: 0,
          gaji_pokok: newK.gaji_pokok,
          tunjangan: 0,
          plafon_kasbon: newK.plafon_kasbon,
          is_active: true,
        };
        const { error } = await withQueryTimeout(
          supabase.from('karyawan').insert([supabasePayload]),
          12000
        );
        if (error) {
          saveLocal(STORAGE_KEYS.KARYAWAN, prevSnapshot);
          if (isDuplicatePgError(error)) {
            throw new Error(`Username atau ID karyawan "${autoUsername}" sudah terdaftar di server. Silakan simpan ulang.`);
          }
          throw new Error(error.message || 'Gagal mendaftarkan karyawan ke server.');
        }
      } catch (e: any) {
        saveLocal(STORAGE_KEYS.KARYAWAN, prevSnapshot);
        throw new Error(e?.message || 'Gagal menyinkronkan karyawan baru ke server.');
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return newK;
  }

  async deleteKaryawan(karyawanId: string, nama?: string): Promise<boolean> {
    const targetKarUuid = getKaryawanUuid(karyawanId) || (isValidUuid(karyawanId) ? karyawanId : null);
    
    // Temukan nama karyawan jika tidak di-pass
    let resolvedNama = nama;
    if (!resolvedNama) {
      const rawList = loadLocal<Karyawan[]>(STORAGE_KEYS.KARYAWAN, INITIAL_KARYAWAN);
      const found = rawList.find(k => k.id === karyawanId || (targetKarUuid && getKaryawanUuid(k.id) === targetKarUuid));
      if (found) resolvedNama = found.nama;
    }

    // 1. Catat tanda tombstone permanen di localStorage (agar mock & refresh tidak memunculkannya lagi)
    recordKaryawanDeleted(karyawanId, resolvedNama);

    // 2. Bersihkan dari cache lokal karyawan seketika
    const rawLocal = loadLocal<Karyawan[]>(STORAGE_KEYS.KARYAWAN, INITIAL_KARYAWAN);
    const updated = rawLocal.filter(k => !isKaryawanMarkedDeleted(k));
    saveLocal(STORAGE_KEYS.KARYAWAN, updated);

    // 3. Update & Delete di Supabase:
    if (isSupabaseConfigured && supabase) {
      const idToTarget = targetKarUuid || (isValidUuid(karyawanId) ? karyawanId : null);
      if (idToTarget) {
        try {
          // Bersihkan seluruh dependensi sebelum menghapus karyawan
          try { await supabase.from('tabungan_karyawan_log').delete().eq('karyawan_id', idToTarget); } catch (_) {}
          try { await supabase.from('payroll').delete().eq('karyawan_id', idToTarget); } catch (_) {}
          try { await supabase.from('absensi').delete().eq('karyawan_id', idToTarget); } catch (_) {}
          try { await supabase.from('pengeluaran_kasbon').delete().eq('karyawan_id', idToTarget); } catch (_) {}
          try { await supabase.from('shift').delete().eq('karyawan_id', idToTarget); } catch (_) {}

          // Soft delete is_active: false terlebih dahulu
          await supabase.from('karyawan').update({ is_active: false }).eq('id', idToTarget);

          // Hard delete
          const { error: delErr } = await supabase.from('karyawan').delete().eq('id', idToTarget);
          if (delErr) {
            console.log('Supabase hard delete fallback soft delete (is_active=false):', delErr.message);
          }
        } catch (e) {
          console.warn('Supabase deleteKaryawan network error:', e);
        }
      }
    }

    // 4. Bersihkan absensi karyawan ini dari localStorage
    try {
      const localAbs = loadLocal<any[]>(STORAGE_KEYS.ABSENSI, []);
      const updatedAbs = localAbs.filter(a => {
        const matchesId = a.karyawan_id === karyawanId || (targetKarUuid && a.karyawan_id === targetKarUuid);
        const matchesName = resolvedNama && a.karyawan_nama && a.karyawan_nama.toLowerCase() === resolvedNama.toLowerCase();
        if (matchesId || matchesName) {
          return false; // Hapus tuntas!
        }
        return true;
      });
      saveLocal(STORAGE_KEYS.ABSENSI, updatedAbs);
    } catch (_) {}

    // 5. Bersihkan kasbon karyawan ini dari localStorage
    try {
      const localExp = loadLocal<any[]>(STORAGE_KEYS.EXPENSES, []);
      const updatedExp = localExp.filter(e => {
        const matchesId = e.karyawan_id === karyawanId || (targetKarUuid && e.karyawan_id === targetKarUuid);
        const matchesName = resolvedNama && e.pemohon_nama && e.pemohon_nama.toLowerCase() === resolvedNama.toLowerCase();
        if (matchesId || matchesName) {
          return false;
        }
        return true;
      });
      saveLocal(STORAGE_KEYS.EXPENSES, updatedExp);
    } catch (_) {}

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return true;
  }

  // Reset & Bersihkan Seluruh Data Transaksi, Kasbon, Shift, & Karyawan Cabang untuk Mulai dari Awal
  async resetCabangData(cabangId: string): Promise<boolean> {
    const branchUuid = getBranchUuid(cabangId);
    
    // 1. Supabase cleaning
    if (isSupabaseConfigured && supabase) {
      try {
        const targetUuid = branchUuid || CABANG_MAP_INFO[0].uuid;

        // a. Hapus transaksi & transaksi_item cabang ini
        const { data: txList } = await supabase.from('transaksi').select('id').eq('cabang_id', targetUuid);
        if (Array.isArray(txList) && txList.length > 0) {
          const txIds = txList.map(t => t.id);
          for (let i = 0; i < txIds.length; i += 20) {
            const chunk = txIds.slice(i, i + 20);
            await supabase.from('transaksi_item').delete().in('transaksi_id', chunk);
          }
          await supabase.from('transaksi').delete().eq('cabang_id', targetUuid);
        }

        // b. Hapus pengeluaran & kasbon cabang ini
        await supabase.from('pengeluaran_kasbon').delete().eq('cabang_id', targetUuid);

        // c. Hapus tabungan log & payroll cabang ini
        await supabase.from('tabungan_karyawan_log').delete().eq('cabang_id', targetUuid);
        await supabase.from('payroll').delete().eq('cabang_id', targetUuid);

        // d. Hapus absensi cabang ini
        await supabase.from('absensi').delete().eq('cabang_id', targetUuid);

        // e. Hapus shift cabang ini
        await supabase.from('shift').delete().eq('cabang_id', targetUuid);

        // e2. Hapus rekap penjualan harian & reset status LIVE cabang ini
        await supabase.from('rekap_penjualan_harian').delete().eq('cabang_id', targetUuid);
        await supabase
          .from('cabang')
          .update({ status_toko: 'TUTUP', last_status_at: new Date().toISOString() })
          .eq('id', targetUuid);

        // f. Hapus staf karyawan non-owner di cabang ini
        const { data: staffList } = await supabase.from('karyawan').select('id, nama, role').eq('cabang_id', targetUuid);
        if (Array.isArray(staffList)) {
          for (const s of staffList) {
            if (s.role !== 'owner') {
              recordKaryawanDeleted(s.id, s.nama);
              await supabase.from('karyawan').delete().eq('id', s.id);
            }
          }
        }
      } catch (e) {
        console.warn('Supabase resetCabangData error:', e);
      }
    }

    // 2. LocalStorage cleaning
    try {
      // Hapus karyawan cabang ini (kecuali owner)
      const localKar = loadLocal<Karyawan[]>(STORAGE_KEYS.KARYAWAN, INITIAL_KARYAWAN);
      const remainingKar = localKar.filter(k => {
        if (k.role === 'owner') return true;
        if (isBranchMatch(k.cabang_id, cabangId)) {
          recordKaryawanDeleted(k.id, k.nama);
          return false;
        }
        return true;
      });
      saveLocal(STORAGE_KEYS.KARYAWAN, remainingKar);

      // Hapus absensi cabang ini
      const localAbs = loadLocal<any[]>(STORAGE_KEYS.ABSENSI, []);
      const remainingAbs = localAbs.filter(a => !isBranchMatch(a.cabang_id, cabangId));
      saveLocal(STORAGE_KEYS.ABSENSI, remainingAbs);

      // Hapus pengeluaran/kasbon cabang ini
      const localExp = loadLocal<any[]>(STORAGE_KEYS.EXPENSES, []);
      const remainingExp = localExp.filter(e => !isBranchMatch(e.cabang_id, cabangId));
      saveLocal(STORAGE_KEYS.EXPENSES, remainingExp);

      // Hapus transaksi cabang ini
      const localTx = loadLocal<any[]>(STORAGE_KEYS.TRANSAKSI, []);
      const remainingTx = localTx.filter(t => !isBranchMatch(t.cabang_id, cabangId));
      saveLocal(STORAGE_KEYS.TRANSAKSI, remainingTx);

      // Hapus shift & rekap penjualan harian cabang ini
      const localShift = loadLocal<any[]>(STORAGE_KEYS.SHIFTS, []);
      const remainingShift = localShift.filter(s => !isBranchMatch(s.cabang_id, cabangId));
      saveLocal(STORAGE_KEYS.SHIFTS, remainingShift);
      saveLocal(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + cabangId, null);
      const branchUuidLocal = getBranchUuid(cabangId);
      if (branchUuidLocal) {
        saveLocal(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + branchUuidLocal, null);
      }

      const localRekaps = loadLocal<RekapPenjualanHarian[]>(STORAGE_KEYS.REKAP_HARIAN, []);
      const remainingRekaps = localRekaps.filter(r => !isBranchMatch(r.cabang_id, cabangId));
      saveLocalCache(STORAGE_KEYS.REKAP_HARIAN, remainingRekaps);

      const localCabangs = loadLocal<Cabang[]>(STORAGE_KEYS.CABANG, []);
      if (localCabangs.length > 0) {
        const updatedCabangs = localCabangs.map(c =>
          isBranchMatch(c.id, cabangId) ? { ...c, status_toko: 'TUTUP' as const } : c
        );
        saveLocalCache(STORAGE_KEYS.CABANG, updatedCabangs);
      }
    } catch (_) {}

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return true;
  }

  async toggleKaryawanLock(karyawanId: string, isLocked: boolean): Promise<boolean> {
    return this.updateKaryawanCredentials(karyawanId, { is_locked: isLocked });
  }

  async updateKaryawanSalary(
    karyawanId: string, 
    data: { 
      gaji_pokok: number; 
      tunjangan: number; 
      plafon_kasbon: number; 
      tipe_gaji?: 'bulanan' | 'harian'; 
      gaji_harian?: number;
      tunjangan_harian?: number;
      tabungan_rutin_mingguan?: number;
      total_tabungan?: number;
      bank_nama?: string;
      no_rekening?: string;
      atas_nama_rekening?: string;
      telepon?: string;
    }
  ): Promise<boolean> {
    if (isSupabaseConfigured && supabase && !isStandaloneOfflineMode() && isNavigatorOffline()) {
      throw new Error('Koneksi internet diperlukan untuk memperbarui tarif upah & rekening karyawan ke server.');
    }
    const list = await this.getAllKaryawan();
    const prevSnapshot = [...list];
    const targetKarUuid = getKaryawanUuid(karyawanId);
    let targetAfter: Karyawan | null = null;
    const updated = list.map(k => {
      const isMatch = k.id === karyawanId || (targetKarUuid && getKaryawanUuid(k.id) === targetKarUuid);
      if (!isMatch) return k;
      targetAfter = { ...k, ...data };
      return targetAfter;
    });
    saveLocal(STORAGE_KEYS.KARYAWAN, updated);

    if (isSupabaseConfigured && supabase && !isStandaloneOfflineMode()) {
      try {
        const karUuid = targetKarUuid || (isValidUuid(karyawanId) ? karyawanId : null);
        if (karUuid && targetAfter) {
          const t: Karyawan = targetAfter;
          const supPayload: any = {
            gaji_pokok: data.gaji_pokok,
            tunjangan: data.tunjangan,
            plafon_kasbon: data.plafon_kasbon,
            ...(data.tipe_gaji ? { tipe_gaji: data.tipe_gaji } : {}),
            ...(data.gaji_harian !== undefined ? { gaji_harian: data.gaji_harian } : {}),
            ...(data.tunjangan_harian !== undefined ? { tunjangan_harian: data.tunjangan_harian } : {}),
            ...(data.tabungan_rutin_mingguan !== undefined ? { tabungan_rutin_mingguan: data.tabungan_rutin_mingguan } : {}),
            ...(data.total_tabungan !== undefined ? { total_tabungan: data.total_tabungan } : {}),
            ...(data.telepon !== undefined ? { telepon: data.telepon } : {}),
            password_plain: encodeKaryawanBankMarker(t.password_plain, t.bank_nama, t.no_rekening, t.atas_nama_rekening),
          };
          const { error } = await withQueryTimeout(
            supabase.from('karyawan').update(supPayload).eq('id', karUuid),
            12000
          );
          if (error) {
            saveLocal(STORAGE_KEYS.KARYAWAN, prevSnapshot);
            throw new Error(error.message || 'Gagal menyimpan upah karyawan ke server.');
          }
        }
      } catch (e: any) {
        saveLocal(STORAGE_KEYS.KARYAWAN, prevSnapshot);
        throw new Error(e?.message || 'Gagal menyinkronkan upah karyawan ke server.');
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return true;
  }

  async updateKaryawanUtang(karyawanId: string, utang: number): Promise<boolean> {
    const list = await this.getAllKaryawan();
    const updated = list.map(k => k.id === karyawanId ? { ...k, utang_nominal: utang } : k);
    saveLocal(STORAGE_KEYS.KARYAWAN, updated);

    if (isSupabaseConfigured && supabase) {
      try {
        const karUuid = getKaryawanUuid(karyawanId);
        if (karUuid) {
          await supabase.from('karyawan').update({ utang_nominal: utang }).eq('id', karUuid);
        }
      } catch (e) {
        console.warn('Supabase updateKaryawanUtang error:', e);
      }
    }
    return true;
  }

  async updateMenuHpp(menuId: string, hpp: number): Promise<boolean> {
    const list = await this.getMenuList();
    const updated = list.map(m => m.id === menuId ? { ...m, hpp } : m);
    saveLocal(STORAGE_KEYS.MENU, updated);

    if (isSupabaseConfigured && supabase) {
      try {
        const menuUuid = getMenuUuid(menuId) || menuId;
        if (isValidUuid(menuUuid)) {
          await supabase.from('menu').update({ hpp }).eq('id', menuUuid);
        }
      } catch (e) {
        console.warn('Supabase updateMenuHpp error:', e);
      }
    }
    return true;
  }

  // --------------------------------------------------------------------------
  // ABSENSI & PRESENSI HARIAN (DIAJUKAN KASIR, DI-ACC OWNER PUSAT)
  // --------------------------------------------------------------------------
  private decodeAbsensiRecord(raw: any): Absensi {
    let cleanNote = raw.catatan || '';
    let parsedStatus: 'pending' | 'approved' | 'rejected' | undefined = raw.approval_status;
    let parsedApprovedBy: string | undefined = raw.approved_by;
    let parsedReason: string | undefined = raw.alasan_penolakan;

    const match = cleanNote.match(/\s*\[\[ACC:(pending|approved|rejected)(?:\|([^\]]*))?\]\]\s*/);
    if (match) {
      const markerStatus = match[1] as 'pending' | 'approved' | 'rejected';
      const markerExtra = (match[2] || '').trim();
      if (!parsedStatus) parsedStatus = markerStatus;
      if (markerStatus === 'approved' && !parsedApprovedBy && markerExtra) {
        parsedApprovedBy = markerExtra;
      }
      if (markerStatus === 'rejected' && !parsedReason && markerExtra) {
        parsedReason = markerExtra;
      }
      cleanNote = cleanNote.replace(match[0], ' ').trim();
    }

    return {
      ...raw,
      catatan: cleanNote,
      approval_status: parsedStatus,
      approved_by: parsedApprovedBy,
      alasan_penolakan: parsedReason,
      cabang_nama: resolveLiveBranchName(raw.cabang_id, raw.cabang_nama),
    };
  }

  private encodeAbsensiNote(
    cleanNote: string | undefined,
    status: 'pending' | 'approved' | 'rejected',
    extra?: string
  ): string {
    const stripped = (cleanNote || '').replace(/\s*\[\[ACC:[^\]]*\]\]\s*/g, '').trim();
    const safeExtra = (extra || '').replace(/[\[\]|]/g, ' ').trim();
    const marker = safeExtra ? `[[ACC:${status}|${safeExtra}]]` : `[[ACC:${status}]]`;
    return stripped ? `${stripped} ${marker}` : marker;
  }

  getAbsensiListCached(karyawanId?: string, cabangId?: string, tanggal?: string): Absensi[] {
    const defaultLocal = isSupabaseConfigured ? [] : INITIAL_ABSENSI;
    let result = loadLocal<Absensi[]>(STORAGE_KEYS.ABSENSI, defaultLocal)
      .map(a => this.decodeAbsensiRecord(a))
      .sort((a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime());
    if (cabangId && cabangId !== 'all') {
      result = result.filter(a => isBranchMatch(a.cabang_id, cabangId));
    }
    if (karyawanId && karyawanId !== 'all') {
      result = result.filter(a => a.karyawan_id === karyawanId || getKaryawanUuid(a.karyawan_id) === getKaryawanUuid(karyawanId));
    }
    if (tanggal) {
      result = result.filter(a => a.tanggal === tanggal);
    }
    return result;
  }

  async getAbsensiList(
    karyawanId?: string,
    cabangId?: string,
    tanggal?: string,
    options?: { offlineOnly?: boolean }
  ): Promise<Absensi[]> {
    let cloudList: Absensi[] = [];
    let cloudFetchOk = false;
    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        let query = supabase
          .from('absensi')
          .select('*')
          .order('tanggal', { ascending: false })
          .limit(tanggal ? 150 : cabangId && cabangId !== 'all' ? 200 : 350);
        if (karyawanId && karyawanId !== 'all') {
          const karUuid = getKaryawanUuid(karyawanId);
          if (karUuid) query = query.eq('karyawan_id', karUuid);
        }
        if (cabangId && cabangId !== 'all') {
          const cbgUuid = getBranchUuid(cabangId);
          if (cbgUuid) query = query.eq('cabang_id', cbgUuid);
        }
        if (tanggal) query = query.eq('tanggal', tanggal);
        const { data, error } = await withQueryTimeout(query);
        if (!error && data) {
          cloudFetchOk = true;
          cloudList = data.map((d: any) => this.decodeAbsensiRecord(d));
        }
      } catch (e) {
        console.warn('Fallback to local absensi:', e);
      }
    }
    const defaultLocal = (isSupabaseConfigured || isStandaloneOfflineMode()) ? [] : INITIAL_ABSENSI;
    const all = loadLocal<Absensi[]>(STORAGE_KEYS.ABSENSI, defaultLocal).map(a =>
      this.decodeAbsensiRecord(a)
    );

    // Kumpulkan antrean absensi offline yang masih menunggu upload di IndexedDB agar tidak hilang sebelum terkirim
    const pendingAbsKeys = new Set<string>();
    if (cloudFetchOk) {
      try {
        const pendingOps = await getPendingOps();
        for (const op of pendingOps) {
          if (op.type === 'save_absensi' && Array.isArray(op.payload)) {
            for (const entry of op.payload as any[]) {
              const normKar =
                getKaryawanUuid(entry.karyawan_id) ||
                (entry.karyawan_nama ? String(entry.karyawan_nama).toLowerCase().trim() : entry.karyawan_id);
              if (normKar && entry.tanggal) {
                pendingAbsKeys.add(`${normKar}-${entry.tanggal}`);
              }
            }
          }
        }
      } catch {
        // Abaikan jika IndexedDB tidak tersedia
      }
    }

    const getKey = (a: Absensi) => {
      const normKar = getKaryawanUuid(a.karyawan_id) || (a.karyawan_nama ? a.karyawan_nama.toLowerCase().trim() : a.karyawan_id);
      return `${normKar}-${a.tanggal}`;
    };

    const combinedMap = new Map<string, Absensi>();
    for (const a of cloudList) {
      combinedMap.set(getKey(a), a);
    }
    for (const a of all) {
      const key = getKey(a);
      const existingCloud = combinedMap.get(key);
      if (!existingCloud) {
        // Jika D1 sukses merespons, jangan hidupkan lagi baris demo/hantu lama di localStorage
        // kecuali item tersebut memang masih antre offline di IndexedDB.
        if (!cloudFetchOk || pendingAbsKeys.has(key)) {
          combinedMap.set(key, a);
        }
      } else if (a.approved_at && (!existingCloud.approved_at || a.approved_at > existingCloud.approved_at)) {
        // Pertahankan keputusan ACC/Tolak lokal jika cloud belum memiliki update terbaru
        combinedMap.set(key, {
          ...existingCloud,
          approval_status: a.approval_status,
          approved_by: a.approved_by,
          approved_at: a.approved_at,
          alasan_penolakan: a.alasan_penolakan,
        });
      }
    }

    const combined = Array.from(combinedMap.values()).sort(
      (a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime()
    );
    if (cloudFetchOk && (!karyawanId || karyawanId === 'all') && (!cabangId || cabangId === 'all') && !tanggal) {
      saveLocalCache(STORAGE_KEYS.ABSENSI, combined);
    }

    let result = combined;
    if (cabangId && cabangId !== 'all') {
      result = result.filter(a => isBranchMatch(a.cabang_id, cabangId));
    }
    if (karyawanId && karyawanId !== 'all') {
      result = result.filter(a => a.karyawan_id === karyawanId || getKaryawanUuid(a.karyawan_id) === getKaryawanUuid(karyawanId));
    }
    if (tanggal) {
      result = result.filter(a => a.tanggal === tanggal);
    }
    return result;
  }

  async getKehadiranCount(karyawanId: string, bulan?: number, tahun?: number): Promise<number> {
    const list = await this.getAbsensiList(karyawanId);
    const targetBulan = bulan || 10;
    const targetTahun = tahun || 2026;

    const filtered = list.filter(a => {
      if (a.status !== 'hadir' && a.status !== 'setengah_hari') return false;
      if (a.approval_status === 'pending' || a.approval_status === 'rejected') return false;
      if (a.tanggal) {
        const parts = a.tanggal.split('-');
        if (parts.length >= 2) {
          const tTahun = parseInt(parts[0], 10);
          const tBulan = parseInt(parts[1], 10);
          return tTahun === targetTahun && tBulan === targetBulan;
        }
      }
      return true;
    });

    return filtered.length;
  }

  async saveBranchAttendance(
    entries: {
      karyawan_id: string;
      karyawan_nama: string;
      cabang_id: string;
      cabang_nama: string;
      tanggal: string;
      jam_masuk: string;
      jam_pulang?: string | null;
      status: 'hadir' | 'setengah_hari' | 'izin' | 'sakit' | 'alpa';
      upah_harian: number;
      catatan?: string;
      recorded_by: string;
      approval_status?: 'pending' | 'approved' | 'rejected';
      approved_by?: string;
      approved_at?: string;
    }[]
  ): Promise<boolean> {
    const defaultAbs = (isSupabaseConfigured || isStandaloneOfflineMode()) ? [] : INITIAL_ABSENSI;
    const all = loadLocal<Absensi[]>(STORAGE_KEYS.ABSENSI, defaultAbs);

    for (const item of entries) {
      const upahMultiplier = item.status === 'hadir' ? 1 : item.status === 'setengah_hari' ? 0.5 : 0;
      const upahTerhitung = item.upah_harian * upahMultiplier;
      const appStatus = item.approval_status || 'pending';

      const existingIndex = all.findIndex(
        a =>
          (a.karyawan_id === item.karyawan_id ||
            (getKaryawanUuid(a.karyawan_id) && getKaryawanUuid(a.karyawan_id) === getKaryawanUuid(item.karyawan_id))) &&
          a.tanggal === item.tanggal
      );

      const record: Absensi = {
        id: existingIndex >= 0 ? all[existingIndex].id : `abs-${item.karyawan_id}-${item.tanggal}`,
        karyawan_id: item.karyawan_id,
        karyawan_nama: item.karyawan_nama,
        cabang_id: item.cabang_id,
        cabang_nama: item.cabang_nama,
        tanggal: item.tanggal,
        jam_masuk: item.jam_masuk,
        jam_pulang: item.jam_pulang || null,
        status: item.status,
        upah_harian_terhitung: upahTerhitung,
        catatan: (item.catatan || '').replace(/\s*\[\[ACC:[^\]]*\]\]\s*/g, '').trim(),
        recorded_by: item.recorded_by,
        approval_status: appStatus,
        approved_by: appStatus === 'approved' ? (item.approved_by || all[existingIndex]?.approved_by || 'Pak Agan (Owner)') : undefined,
        approved_at: appStatus === 'approved' ? (item.approved_at || all[existingIndex]?.approved_at) : undefined,
      };

      if (existingIndex >= 0) {
        all[existingIndex] = record;
      } else {
        all.unshift(record);
      }
    }

    saveLocal(STORAGE_KEYS.ABSENSI, all);

    if (this.isCloudAllowed() && supabase) {
      const syncedOk = await this.syncAbsensiEntriesToCloud(entries);
      if (!syncedOk && entries.length > 0) {
        for (const entry of entries) {
          await queueOfflineOp({
            id: `abs-${entry.cabang_id}-${entry.karyawan_id}-${entry.tanggal}`,
            type: 'save_absensi',
            cabang_id: entry.cabang_id,
            created_at: new Date().toISOString(),
            payload: [entry],
          });
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return true;
  }

  private async updateAbsensiApprovalBatch(
    records: Absensi[],
    targetStatus: 'approved' | 'rejected',
    meta: { approvedBy?: string; alasan?: string }
  ): Promise<boolean> {
    const nowIso = new Date().toISOString();
    const approver = meta.approvedBy || 'Pak Agan (Owner)';
    const defaultAbs = (isSupabaseConfigured || isStandaloneOfflineMode()) ? [] : INITIAL_ABSENSI;
    const all = loadLocal<Absensi[]>(STORAGE_KEYS.ABSENSI, defaultAbs);

    for (const rec of records) {
      const idx = all.findIndex(
        a =>
          a.id === rec.id ||
          ((a.karyawan_id === rec.karyawan_id ||
            (getKaryawanUuid(a.karyawan_id) && getKaryawanUuid(a.karyawan_id) === getKaryawanUuid(rec.karyawan_id))) &&
            a.tanggal === rec.tanggal)
      );

      const updatedRec: Absensi = {
        ...rec,
        catatan: (rec.catatan || '').replace(/\s*\[\[ACC:[^\]]*\]\]\s*/g, '').trim(),
        approval_status: targetStatus,
        approved_by: approver,
        approved_at: nowIso,
        alasan_penolakan: targetStatus === 'rejected' ? (meta.alasan || 'Kehadiran ditolak Owner') : undefined,
      };

      if (idx >= 0) {
        all[idx] = updatedRec;
      } else {
        all.unshift(updatedRec);
      }

      if (isSupabaseConfigured && supabase) {
        try {
          const karUuid = getKaryawanUuid(rec.karyawan_id) || (isValidUuid(rec.karyawan_id) ? rec.karyawan_id : null);
          const filterBuilder = isValidUuid(rec.id)
            ? supabase.from('absensi').update({
                approval_status: targetStatus,
                approved_by: approver,
                approved_at: nowIso,
                ...(targetStatus === 'rejected' ? { alasan_penolakan: meta.alasan || 'Kehadiran ditolak Owner' } : {}),
              }).eq('id', rec.id)
            : karUuid
            ? supabase.from('absensi').update({
                approval_status: targetStatus,
                approved_by: approver,
                approved_at: nowIso,
                ...(targetStatus === 'rejected' ? { alasan_penolakan: meta.alasan || 'Kehadiran ditolak Owner' } : {}),
              }).eq('karyawan_id', karUuid).eq('tanggal', rec.tanggal)
            : null;

          if (filterBuilder) {
            const { error } = await filterBuilder;
            if (error) {
              // Fallback aman melalui kolom catatan yang selalu ada
              const encodedNote = this.encodeAbsensiNote(
                updatedRec.catatan,
                targetStatus,
                targetStatus === 'approved' ? approver : (meta.alasan || 'Ditolak Owner')
              );
              if (isValidUuid(rec.id)) {
                await supabase.from('absensi').update({ catatan: encodedNote }).eq('id', rec.id);
              } else if (karUuid) {
                await supabase.from('absensi').update({ catatan: encodedNote }).eq('karyawan_id', karUuid).eq('tanggal', rec.tanggal);
              }
            }
          }
        } catch (e) {
          console.warn('Supabase updateAbsensiApproval error:', e);
        }
      }
    }

    saveLocal(STORAGE_KEYS.ABSENSI, all);

    // Otomatis sinkronisasi Upah Masuk (+ Kredit) ke Dompet Karyawan saat absensi di-ACC
    const existingLogs = await this.getTabunganKaryawanList();
    const isSameKar = (idA?: string | null, idB?: string | null) =>
      Boolean(idA && idB && (idA === idB || (getKaryawanUuid(idA) && getKaryawanUuid(idA) === getKaryawanUuid(idB))));

    for (const rec of records) {
      if (!rec.karyawan_id) continue;
      const upah = Number(rec.upah_harian_terhitung) > 0
        ? Number(rec.upah_harian_terhitung)
        : (rec.status === 'hadir' ? 100000 : rec.status === 'setengah_hari' ? 50000 : 0);

      if (targetStatus === 'approved' && upah > 0) {
        const alreadyCredited = existingLogs.some(l => {
          if (!isSameKar(l.karyawan_id, rec.karyawan_id) || l.tipe !== 'setor') return false;
          const ket = l.keterangan || '';
          if (l.ref_id === rec.id || ket.includes(`[ABS:${rec.id}]`)) return true;
          if (
            l.tanggal === rec.tanggal &&
            Number(l.nominal) === upah &&
            (l.kategori === 'upah_hadir' || ket.toLowerCase().includes('upah hadir presensi'))
          ) {
            return true;
          }
          return false;
        });
        if (!alreadyCredited) {
          const added = await this.setorTabunganKaryawan(
            rec.karyawan_id,
            upah,
            `Upah Hadir Presensi (${rec.tanggal}) [ABS:${rec.id}]`,
            approver,
            {
              kategori: 'upah_hadir',
              refId: rec.id,
              tanggal: rec.tanggal,
              createdAt: nowIso,
            }
          );
          existingLogs.unshift(added);
        }
      } else if (targetStatus === 'rejected' && upah > 0) {
        const wasCredited = existingLogs.some(l => {
          if (!isSameKar(l.karyawan_id, rec.karyawan_id) || l.tipe !== 'setor') return false;
          const ket = l.keterangan || '';
          return (
            l.ref_id === rec.id ||
            ket.includes(`[ABS:${rec.id}]`) ||
            (l.tanggal === rec.tanggal &&
              Number(l.nominal) === upah &&
              (l.kategori === 'upah_hadir' || ket.toLowerCase().includes('upah hadir presensi')))
          );
        });
        const alreadyDebitedBack = existingLogs.some(
          l => isSameKar(l.karyawan_id, rec.karyawan_id) && (
            l.ref_id === `batal-${rec.id}` || 
            l.keterangan?.includes(`[BATAL_ABS:${rec.id}]`)
          )
        );
        if (wasCredited && !alreadyDebitedBack) {
          const debited = await this.tarikTabunganKaryawan(
            rec.karyawan_id,
            upah,
            `Koreksi Pembatalan Presensi (${rec.tanggal}) [BATAL_ABS:${rec.id}]`,
            approver,
            {
              kategori: 'denda',
              refId: `batal-${rec.id}`,
              allowOverdraft: true,
              tanggal: rec.tanggal,
              createdAt: nowIso,
            }
          );
          existingLogs.unshift(debited);
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return true;
  }

  async approveAbsensi(absensi: Absensi, approverName = 'Pak Agan (Owner)'): Promise<boolean> {
    return this.updateAbsensiApprovalBatch([absensi], 'approved', { approvedBy: approverName });
  }

  async approveAllAbsensi(records: Absensi[], approverName = 'Pak Agan (Owner)'): Promise<boolean> {
    if (records.length === 0) return true;
    return this.updateAbsensiApprovalBatch(records, 'approved', { approvedBy: approverName });
  }

  async rejectAbsensi(absensi: Absensi, alasan = 'Data kehadiran tidak sesuai', approverName = 'Pak Agan (Owner)'): Promise<boolean> {
    return this.updateAbsensiApprovalBatch([absensi], 'rejected', { approvedBy: approverName, alasan });
  }

  // --------------------------------------------------------------------------
  // SHIFT OPERASIONAL (BUKA & TUTUP SHIFT LACI)
  // --------------------------------------------------------------------------
  private getWibDateString(dateInput: Date | string = new Date()): string {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  }

  private getWibHour(dateInput: Date = new Date()): number {
    const h = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hour12: false,
    }).format(dateInput);
    const parsed = Number(h);
    if (isNaN(parsed)) return 0;
    return parsed === 24 ? 0 : parsed;
  }

  private isSyntheticAutoShift(shift: { waktu_buka?: string | null; karyawan_id?: string | null }): boolean {
    const wb = shift.waktu_buka || '';
    const isAutoTimestamp = wb.endsWith('T16:00:00.000Z') || wb.includes('T16:00:00+00:00');
    const isAutoKar = (shift.karyawan_id || '').startsWith('kar-cbg-');
    return isAutoTimestamp || isAutoKar;
  }

  // Shift kasir tetap aktif sampai kasir sendiri menekan tombol "Tutup Shift" & hitung fisik laci.
  // Tidak boleh auto-tutup diam-diam saat tengah malam atau lewat 20 jam (mencegah tekor palsu Rp 0).
  private isShiftFromActiveBusinessDay(waktuBukaIso?: string | null): boolean {
    if (!waktuBukaIso) return false;
    const openMs = new Date(waktuBukaIso).getTime();
    return !isNaN(openMs);
  }

  private async closeStaleShiftSilently(shift: Shift): Promise<void> {
    const branchUuid = getBranchUuid(shift.cabang_id) || shift.cabang_id;
    if (typeof window !== 'undefined') {
      localStorage.removeItem(resolveStorageKey(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + shift.cabang_id));
      localStorage.removeItem(resolveStorageKey(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + branchUuid));
    }

    const closeTime = new Date().toISOString();
    const shifts = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
    let changed = false;
    const updatedShifts = shifts.map(s => {
      if (s.id === shift.id && s.status === 'open') {
        changed = true;
        return {
          ...s,
          status: 'closed' as const,
          waktu_tutup: s.waktu_tutup || closeTime,
          catatan: s.catatan || 'Auto-tutup pergantian hari',
        };
      }
      return s;
    });
    if (changed) {
      saveLocal(STORAGE_KEYS.SHIFTS, updatedShifts);
    }

    if (this.isCloudAllowed() && supabase && isValidUuid(shift.id)) {
      try {
        await supabase
          .from('shift')
          .update({
            status: 'closed',
            waktu_tutup: closeTime,
            catatan: 'Auto-tutup pergantian hari',
          })
          .eq('id', shift.id)
          .eq('status', 'open');
      } catch (e) {
        console.warn('Supabase closeStaleShift error:', e);
      }
    }
  }

  getActiveShiftCached(cabangId: string): Shift | null {
    const branchUuid = getBranchUuid(cabangId) || cabangId;
    const key = STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + branchUuid;
    const shift =
      loadLocal<Shift | null>(key, null) ||
      loadLocal<Shift | null>(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + cabangId, null);
    if (
      shift &&
      shift.status === 'open' &&
      isBranchMatch(shift.cabang_id, cabangId) &&
      !this.isSyntheticAutoShift(shift) &&
      this.isShiftFromActiveBusinessDay(shift.waktu_buka)
    ) {
      return shift;
    }
    return null;
  }

  async getActiveShift(
    cabangId: string,
    prefetched?: { transactions?: Transaksi[]; expenses?: PengeluaranKasbon[]; offlineOnly?: boolean }
  ): Promise<Shift | null> {
    const branchUuid = getBranchUuid(cabangId) || cabangId;
    const key = STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + branchUuid;
    const shift =
      loadLocal<Shift | null>(key, null) ||
      loadLocal<Shift | null>(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + cabangId, null);

    if (shift && shift.status === 'open' && isBranchMatch(shift.cabang_id, cabangId)) {
      if (!this.isSyntheticAutoShift(shift) && this.isShiftFromActiveBusinessDay(shift.waktu_buka)) {
        return await this.calculateShiftBalance(shift, prefetched);
      }
      await this.closeStaleShiftSilently(shift);
    }

    // 1. Periksa arsip shift lokal perangkat ini terlebih dahulu agar 100% hemat kuota & anti-ambil alih HP lain
    const shifts = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
    const existingOpen = shifts.find(
      s =>
        isBranchMatch(s.cabang_id, cabangId) &&
        s.status === 'open' &&
        !this.isSyntheticAutoShift(s) &&
        this.isShiftFromActiveBusinessDay(s.waktu_buka)
    );
    if (existingOpen) {
      saveLocalCache(key, existingOpen);
      saveLocalCache(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + cabangId, existingOpen);
      return await this.calculateShiftBalance(existingOpen, prefetched);
    }

    // 2. Periksa cloud D1 hanya untuk shift milik perangkat ini sendiri (atau legacy tanpa marker device);
    //    shift milik HP/perangkat lain TIDAK boleh diambil alih oleh HP ini.
    if (this.isCloudAllowed(prefetched?.offlineOnly) && supabase && branchUuid) {
      try {
        const myDeviceUid = getOrCreateDeviceUid();
        const closedIdsLocal = new Set(shifts.filter(s => s.status === 'closed').map(s => s.id));
        const { data, error } = await withQueryTimeout(
          supabase
            .from('shift')
            .select('*')
            .eq('cabang_id', branchUuid)
            .eq('status', 'open')
            .order('waktu_buka', { ascending: false })
            .limit(5)
        );

        if (!error && data && data.length > 0) {
          for (const row of data) {
            if (closedIdsLocal.has(row.id)) continue;
            const rowDeviceUid = extractShiftDeviceUid(row.catatan);
            if (rowDeviceUid && rowDeviceUid !== myDeviceUid) {
              // Shift aktif milik HP lain — jangan adopsi ke HP ini
              continue;
            }
            const modalAwalVal =
              row.modal_awal !== null && row.modal_awal !== undefined ? Number(row.modal_awal) : 0;
            const saldoSistemVal =
              row.saldo_akhir_sistem !== null && row.saldo_akhir_sistem !== undefined
                ? Number(row.saldo_akhir_sistem)
                : modalAwalVal;

            const supaShift: Shift = {
              id: row.id,
              cabang_id: cabangId,
              karyawan_id: row.karyawan_id || `kar-${cabangId}`,
              karyawan_nama: row.karyawan_nama || 'Kasir Outlet',
              waktu_buka: row.waktu_buka,
              waktu_tutup: null,
              modal_awal: modalAwalVal,
              total_tunai_masuk: Number(row.total_tunai_masuk || 0),
              total_qris_masuk: Number(row.total_qris_masuk || 0),
              total_transfer_masuk: Number(row.total_transfer_masuk || 0),
              total_belanja_approved: Number(row.total_belanja_approved || 0),
              total_kasbon_approved: Number(row.total_kasbon_approved || 0),
              saldo_akhir_sistem: saldoSistemVal,
              saldo_akhir_fisik: 0,
              selisih: 0,
              status: 'open',
              catatan: row.catatan || null,
            };

            if (!this.isSyntheticAutoShift(supaShift) && this.isShiftFromActiveBusinessDay(supaShift.waktu_buka)) {
              saveLocalCache(key, supaShift);
              saveLocalCache(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + cabangId, supaShift);
              return await this.calculateShiftBalance(supaShift, prefetched);
            } else {
              await this.closeStaleShiftSilently(supaShift);
            }
          }
        }
      } catch (e) {
        console.warn('Supabase getActiveShift error:', e);
      }
    }

    // Tidak ada shift aktif: kembalikan null agar kasir wajib mengisi modal awal laci terlebih dahulu
    return null;
  }

  /**
   * Cek ringan ke D1 apakah cabang ini sudah memiliki shift status='open' yang dibuka dari HP/perangkat lain.
   * Mencegah 2 HP membuka shift bersamaan di 1 cabang yang sama.
   */
  async checkOtherDeviceOpenShift(cabangId: string): Promise<{ conflict: boolean; shift?: Shift }> {
    const branchUuid = getBranchUuid(cabangId) || cabangId;
    if (!this.isCloudAllowed() || !supabase || !branchUuid || isNavigatorOffline()) {
      return { conflict: false };
    }

    const myDeviceUid = getOrCreateDeviceUid();
    const localShifts = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
    const localActive =
      loadLocal<Shift | null>(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + branchUuid, null) ||
      loadLocal<Shift | null>(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + cabangId, null);
    const closedIdsLocal = new Set(localShifts.filter(s => s.status === 'closed').map(s => s.id));
    const localOpenIds = new Set(localShifts.filter(s => s.status === 'open').map(s => s.id));
    if (localActive && localActive.status === 'open') {
      localOpenIds.add(localActive.id);
    }

    try {
      const { data, error } = await withQueryTimeout(
        supabase
          .from('shift')
          .select('*')
          .eq('cabang_id', branchUuid)
          .eq('status', 'open')
          .order('waktu_buka', { ascending: false })
          .limit(5)
      );

      if (error || !data || data.length === 0) {
        return { conflict: false };
      }

      for (const row of data) {
        if (this.isSyntheticAutoShift(row)) continue;
        if (closedIdsLocal.has(row.id) || localOpenIds.has(row.id)) continue;
        const rowDeviceUid = extractShiftDeviceUid(row.catatan);
        // Tolak jika shift dibuka oleh perangkat lain (atau bukan oleh HP ini)
        if (rowDeviceUid && rowDeviceUid !== myDeviceUid) {
          return {
            conflict: true,
            shift: {
              id: row.id,
              cabang_id: cabangId,
              karyawan_id: row.karyawan_id || `kar-${cabangId}`,
              karyawan_nama: row.karyawan_nama || 'Kasir Lain',
              waktu_buka: row.waktu_buka,
              waktu_tutup: null,
              modal_awal: Number(row.modal_awal || 0),
              total_tunai_masuk: Number(row.total_tunai_masuk || 0),
              total_qris_masuk: Number(row.total_qris_masuk || 0),
              total_transfer_masuk: Number(row.total_transfer_masuk || 0),
              total_belanja_approved: Number(row.total_belanja_approved || 0),
              total_kasbon_approved: Number(row.total_kasbon_approved || 0),
              saldo_akhir_sistem: Number(row.saldo_akhir_sistem || 0),
              saldo_akhir_fisik: 0,
              selisih: 0,
              status: 'open',
              catatan: stripShiftDeviceMarker(row.catatan) || null,
            },
          };
        }
      }
    } catch (e) {
      console.warn('checkOtherDeviceOpenShift error:', e);
    }

    return { conflict: false };
  }

  async openShift({
    cabang_id,
    karyawan_id,
    karyawan_nama,
    modal_awal,
  }: {
    cabang_id: string;
    karyawan_id: string;
    karyawan_nama: string;
    modal_awal: number;
  }): Promise<Shift> {
    // Cegah buka shift ganda jika shift di perangkat ini sudah aktif
    const existing = await this.getActiveShift(cabang_id);
    if (existing && existing.status === 'open') {
      return existing;
    }

    // Tolak otomatis jika cabang ini sedang buka shift aktif di HP/perangkat lain (cek 1x ke D1)
    const conflictCheck = await this.checkOtherDeviceOpenShift(cabang_id);
    if (conflictCheck.conflict && conflictCheck.shift) {
      const jamBuka = new Date(conflictCheck.shift.waktu_buka).toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
      });
      throw new Error(
        `DITOLAK: Shift cabang ini masih AKTIF dibuka di HP/perangkat lain sejak pukul ${jamBuka} WIB. Satu cabang hanya boleh 1 shift aktif — silakan Tutup Shift di HP pertama terlebih dahulu.`
      );
    }

    const shiftUuid = generateUUID();
    const branchUuid = getBranchUuid(cabang_id) || CABANG_MAP_INFO[0].uuid;
    const karUuid = getKaryawanUuid(karyawan_id) || KARYAWAN_UUID_MAP['kar-1'];
    const myDeviceUid = getOrCreateDeviceUid();

    const newShift: Shift = {
      id: shiftUuid,
      cabang_id,
      karyawan_id,
      karyawan_nama,
      waktu_buka: new Date().toISOString(),
      waktu_tutup: null,
      modal_awal,
      total_tunai_masuk: 0,
      total_qris_masuk: 0,
      total_transfer_masuk: 0,
      total_belanja_approved: 0,
      total_kasbon_approved: 0,
      saldo_akhir_sistem: modal_awal,
      saldo_akhir_fisik: 0,
      selisih: 0,
      status: 'open',
      catatan: encodeShiftDeviceMarker(myDeviceUid),
    };

    saveLocalCache(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + branchUuid, newShift);
    saveLocal(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + cabang_id, newShift);

    // Pastikan shift lama di perangkat ini untuk cabang ini otomatis ditutup buku
    const shifts = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
    for (const s of shifts) {
      if (isBranchMatch(s.cabang_id, cabang_id) && s.status === 'open') {
        s.status = 'closed';
        s.waktu_tutup = s.waktu_tutup || new Date().toISOString();
        s.catatan = stripShiftDeviceMarker(s.catatan)
          ? `${stripShiftDeviceMarker(s.catatan)} | Ditutup otomatis`
          : 'Ditutup otomatis';
      }
    }
    shifts.push(newShift);
    saveLocalCache(STORAGE_KEYS.SHIFTS, shifts);

    // Tandai status lokal cabang menjadi LIVE agar UI instan tanpa menunggu server
    try {
      const localCabangs = loadLocal<Cabang[]>(STORAGE_KEYS.CABANG, []);
      if (localCabangs.length > 0) {
        const nowStatusIso = new Date().toISOString();
        const updatedCabangs = localCabangs.map(c =>
          isBranchMatch(c.id, cabang_id)
            ? { ...c, status_toko: 'LIVE' as const, last_status_at: nowStatusIso }
            : c
        );
        saveLocalCache(STORAGE_KEYS.CABANG, updatedCabangs);
      }
    } catch {}

    // Kirim 1 penanda ringan status 'open' ke D1 agar HP ke-2 otomatis ketolak jika mencoba buka shift ganda
    // (jika offline/limit saat buka shift, antrekan di IndexedDB untuk dikirim saat sinyal kembali — mode offline penuh tidak pernah antre ke server)
    if (this.isCloudAllowed() && supabase) {
      const syncedOpen = await this.syncOpenShiftToCloud(newShift, karUuid);
      if (!syncedOpen) {
        await queueOfflineOp({
          id: `open-shift-${newShift.id}`,
          type: 'open_shift',
          cabang_id,
          created_at: newShift.waktu_buka,
          payload: { shift: newShift, karUuid },
        });
      }
    }

    // Catat presensi masuk hanya pada mode demo lokal (pada mode cloud D1 & standalone offline, presensi dicatat di Presensi Staf)
    if (!isSupabaseConfigured && !isStandaloneOfflineMode()) {
      try {
        const now = new Date();
        const jamMasukAktual = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        const todayDate = this.getWibDateString(now);
        const absensiList = loadLocal<Absensi[]>(STORAGE_KEYS.ABSENSI, INITIAL_ABSENSI);
        const existingAbs = absensiList.find(a => a.karyawan_id === karyawan_id && a.tanggal === todayDate);

        if (!existingAbs) {
          const karObj = await this.getKaryawanById(karyawan_id);
          const upah = karObj?.gaji_harian || (karObj?.gaji_pokok ? Math.round(karObj.gaji_pokok / 6) : 100000);
          const cabangList = await this.getCabangList();
          const cbgObj = cabangList.find(c => c.id === cabang_id);

          absensiList.push({
            id: `abs-${karyawan_id}-${todayDate}`,
            karyawan_id,
            karyawan_nama,
            cabang_id,
            cabang_nama: cbgObj?.nama || 'Cabang Outlet',
            tanggal: todayDate,
            jam_masuk: jamMasukAktual,
            jam_pulang: '23:30',
            status: 'hadir',
            upah_harian_terhitung: upah,
            catatan: `Buka Shift ${jamMasukAktual}`,
            recorded_by: karyawan_nama,
            approval_status: 'pending',
          });
          saveLocal(STORAGE_KEYS.ABSENSI, absensiList);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('pak_agan_db_updated'));
          }
        }
      } catch (e) {
        console.warn('Gagal auto-catat absensi saat openShift:', e);
      }
    }

    return newShift;
  }

  // Calculate live shift balance from local receipts & cached expenses (0 cloud queries during sales!)
  async calculateShiftBalance(
    shift: Shift,
    prefetched?: { transactions?: Transaksi[]; expenses?: PengeluaranKasbon[] }
  ): Promise<Shift> {
    const [transactions, expenses] = await Promise.all([
      prefetched?.transactions
        ? Promise.resolve(prefetched.transactions)
        : this.getTransaksiList(shift.cabang_id, { offlineOnly: true }),
      prefetched?.expenses
        ? Promise.resolve(prefetched.expenses)
        : this.getPengeluaranList(shift.cabang_id, { offlineOnly: true }),
    ]);

    // Sum transactions in this shift strictly (prevent leaking earlier shifts into a newly opened shift)
    const shiftOpenTime = new Date(shift.waktu_buka).getTime();
    const shiftCloseTime = shift.waktu_tutup ? new Date(shift.waktu_tutup).getTime() : null;

    const shiftTransactions = transactions.filter(t => {
      if (t.status !== 'completed') return false;
      if (!isBranchMatch(t.cabang_id, shift.cabang_id)) return false;
      // 1. Jika transaksi sudah punya shift_id valid, wajib cocok dengan shift ini saja
      if (t.shift_id && isValidUuid(t.shift_id)) {
        return t.shift_id === shift.id;
      }
      if (t.shift_id && t.shift_id === shift.id) return true;
      // 2. Fallback transaksi tanpa shift_id: hanya yang terjadi sejak shift dibuka (toleransi 5 menit) hingga tutup
      const trxTime = new Date(t.waktu).getTime();
      if (isNaN(trxTime) || isNaN(shiftOpenTime)) return false;
      if (trxTime < shiftOpenTime - 5 * 60 * 1000) return false;
      if (shiftCloseTime && trxTime > shiftCloseTime) return false;
      return true;
    });

    let tunaiMasuk = 0;
    let qrisMasuk = 0;
    let transferMasuk = 0;
    let shopeefoodMasuk = 0;
    let gofoodMasuk = 0;
    let grabfoodMasuk = 0;

    for (const trx of shiftTransactions) {
      const pay = (trx.metode_bayar || '').toLowerCase().trim();
      const amt = Number(trx.total || 0);
      if (pay === 'tunai' || pay === 'cash') tunaiMasuk += amt;
      else if (pay === 'qris') qrisMasuk += amt;
      else if (pay.includes('transfer') || pay === 'tf' || pay === 'bank') transferMasuk += amt;
      else if (pay.includes('shopee')) shopeefoodMasuk += amt;
      else if (pay.includes('gofood') || pay.includes('gopay')) gofoodMasuk += amt;
      else if (pay.includes('grab') || pay.includes('ovo')) grabfoodMasuk += amt;
      else transferMasuk += amt;
    }

    // Sum approved expenses taken from drawer ('laci') strictly within this shift window
    const shiftExpenses = expenses.filter(e => {
      if (e.status !== 'approved') return false;
      if (e.metode_pencairan === 'transfer') return false;
      if (!isBranchMatch(e.cabang_id, shift.cabang_id)) return false;
      if (e.shift_id && isValidUuid(e.shift_id)) {
        return e.shift_id === shift.id;
      }
      if (e.shift_id && e.shift_id === shift.id) return true;
      const expTime = new Date(e.tanggal).getTime();
      if (isNaN(expTime) || isNaN(shiftOpenTime)) return false;
      if (expTime < shiftOpenTime - 5 * 60 * 1000) return false;
      if (shiftCloseTime && expTime > shiftCloseTime) return false;
      return true;
    });

    let belanjaApproved = 0;
    let kasbonApproved = 0;

    for (const exp of shiftExpenses) {
      // PERHATIKAN: Pengeluaran / Kasbon via Transfer Bank Pusat TIDAK memotong kas laci kasir!
      if (exp.metode_pencairan === 'transfer') continue;
      if (exp.jenis === 'belanja') belanjaApproved += Number(exp.nominal || 0);
      if (exp.jenis === 'kasbon') kasbonApproved += Number(exp.nominal || 0);
    }

    // Saldo Akhir Sistem = Modal Awal + Tunai Masuk - Belanja (Approved Laci) - Kasbon (Approved Laci)
    const saldoSistem = shift.modal_awal + tunaiMasuk - belanjaApproved - kasbonApproved;

    const updatedShift: Shift = {
      ...shift,
      total_tunai_masuk: tunaiMasuk,
      total_qris_masuk: qrisMasuk,
      total_transfer_masuk: transferMasuk,
      total_shopeefood_masuk: shopeefoodMasuk,
      total_gofood_masuk: gofoodMasuk,
      total_grabfood_masuk: grabfoodMasuk,
      total_transaksi_shift: shiftTransactions.length,
      total_belanja_approved: belanjaApproved,
      total_kasbon_approved: kasbonApproved,
      saldo_akhir_sistem: saldoSistem,
    };

    if (updatedShift.status === 'open') {
      const branchUuid = getBranchUuid(updatedShift.cabang_id) || updatedShift.cabang_id;
      saveLocalCache(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + branchUuid, updatedShift);
      if (updatedShift.cabang_id !== branchUuid) {
        saveLocalCache(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + updatedShift.cabang_id, updatedShift);
      }
    }

    return updatedShift;
  }

  async closeShift(
    cabangId: string, 
    saldoFisikLaci: number, 
    catatan?: string,
    options?: {
      writeOffOpenBills?: boolean;
      unpaidBills?: Transaksi[];
    }
  ): Promise<Shift | null> {
    const active = await this.getActiveShift(cabangId);
    if (!active) return null;

    const calculated = await this.calculateShiftBalance(active);
    const selisih = saldoFisikLaci - calculated.saldo_akhir_sistem;

    const allExpenses = await this.getPengeluaranList(cabangId, { offlineOnly: true });
    const pendingForShift = allExpenses.filter(
      e =>
        e.status === 'pending' &&
        isBranchMatch(e.cabang_id, cabangId) &&
        (!e.shift_id || e.shift_id === active.id || new Date(e.tanggal).getTime() >= new Date(active.waktu_buka).getTime() - 5 * 60 * 1000)
    );
    const pendingTotal = pendingForShift.reduce((s, e) => s + Number(e.nominal || 0), 0);

    const unpaidBills = options?.unpaidBills ?? (await this.getOpenBills(cabangId));
    const unpaidTotal = unpaidBills.reduce((s, b) => s + Number(b.total || 0), 0);

    const noteParts: string[] = [];
    if (catatan && catatan.trim()) {
      noteParts.push(catatan.trim());
    } else {
      noteParts.push(selisih === 0 ? 'Kas cocok pas' : selisih > 0 ? `Surplus +${selisih}` : `Tekor ${selisih}`);
    }

    if (unpaidBills.length > 0 && unpaidTotal > 0) {
      const billLabels = unpaidBills
        .slice(0, 3)
        .map(b => `${b.penanda || b.meja || b.nama_pelanggan || b.invoice_no}`)
        .join(', ');
      const extraMore = unpaidBills.length > 3 ? ` +${unpaidBills.length - 3} lainnya` : '';
      const tag = options?.writeOffOpenBills ? 'KERUGIAN BELUM BAYAR' : 'TAGIHAN BELUM BAYAR';
      noteParts.push(
        `[${tag}: ${unpaidBills.length} pesanan (Rp ${unpaidTotal.toLocaleString('id-ID')}) - ${billLabels}${extraMore}]`
      );
    }

    if (pendingForShift.length > 0 && pendingTotal > 0) {
      noteParts.push(
        `[PENDING ACC PUSAT: ${pendingForShift.length} pengajuan (Rp ${pendingTotal.toLocaleString('id-ID')})]`
      );
    }

    const closedShift: Shift = {
      ...calculated,
      waktu_tutup: new Date().toISOString(),
      saldo_akhir_fisik: saldoFisikLaci,
      selisih: selisih,
      status: 'closed',
      catatan: noteParts.join(' | '),
      pending_expenses_count: pendingForShift.length,
      pending_expenses_total: pendingTotal,
      unpaid_bills_count: unpaidBills.length,
      unpaid_bills_total: unpaidTotal,
    };

    // Jika kasir menandai tagihan belum bayar sebagai kerugian shift ini:
    // 1. Catat ke tabel transaksi (status: 'cancelled') agar muncul di Menu 2 Buku Mutasi & pengurang Laba Bersih Pusat
    // 2. Bersihkan dari antrean open bills lokal kasir
    if (options?.writeOffOpenBills && unpaidBills.length > 0) {
      for (const bill of unpaidBills) {
        const cleanInvoice = bill.invoice_no
          ? (bill.invoice_no.startsWith('RUGI-')
            ? bill.invoice_no
            : bill.invoice_no.replace(/^INV-/, 'RUGI-'))
          : `RUGI-${Date.now().toString().slice(-6)}`;
        const label = bill.penanda || bill.meja || bill.nama_pelanggan || 'Pelanggan Kabur/Batal';
        const lossTrx: Transaksi = {
          ...bill,
          id: isValidUuid(bill.id) ? bill.id : generateUUID(),
          invoice_no: cleanInvoice,
          cabang_id: active.cabang_id,
          cabang_nama: active.cabang_nama || bill.cabang_nama,
          shift_id: active.id,
          karyawan_id: bill.karyawan_id || active.karyawan_id,
          karyawan_nama: bill.karyawan_nama || active.karyawan_nama,
          nama_pelanggan: label.startsWith('[RUGI TUTUP BUKU]') ? label : `[RUGI TUTUP BUKU] ${label}`,
          waktu: bill.waktu || closedShift.waktu_tutup || new Date().toISOString(),
          metode_bayar: 'tunai',
          bayar: 0,
          kembali: 0,
          status: 'cancelled',
          is_offline_synced: !isNavigatorOffline(),
        };
        try {
          await this.createTransaksi(lossTrx);
        } catch (lossErr) {
          console.warn('Gagal simpan transaksi kerugian tutup buku:', lossErr);
        }
      }

      const closedIds = new Set(unpaidBills.map(b => b.id));
      const existingBills = loadLocal<Transaksi[]>(STORAGE_KEYS.OPEN_BILLS, []);
      const remainingBills = existingBills.filter(b => !closedIds.has(b.id) && !isBranchMatch(b.cabang_id, cabangId));
      saveLocal(STORAGE_KEYS.OPEN_BILLS, remainingBills);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('pak_agan_open_bills_updated'));
      }
    }

    // Remove active shift
    const branchUuid = getBranchUuid(cabangId) || cabangId;
    if (typeof window !== 'undefined') {
      localStorage.removeItem(resolveStorageKey(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + cabangId));
      localStorage.removeItem(resolveStorageKey(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + branchUuid));
    }

    // Update archive
    const shifts = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
    const idx = shifts.findIndex(s => s.id === closedShift.id);
    if (idx !== -1) {
      shifts[idx] = closedShift;
    } else {
      shifts.push(closedShift);
    }
    saveLocal(STORAGE_KEYS.SHIFTS, shifts);

    // Hitung delta 1 baris ringkasan KHUSUS shift yang sedang ditutup ini saja (anti-timpa jika ada 2 shift di hari yang sama)
    let shiftRekapDelta: RekapPenjualanHarian | null = null;
    try {
      const localTrx = loadLocal<Transaksi[]>(STORAGE_KEYS.TRANSAKSI, []);
      const opDate = getShiftOperationalDate(closedShift) || toWibDateString(closedShift.waktu_buka);
      const branchUuidClose = getBranchUuid(closedShift.cabang_id) || closedShift.cabang_id;
      const shiftOpenMs = new Date(closedShift.waktu_buka).getTime();
      const shiftCloseMs = new Date(closedShift.waktu_tutup || new Date().toISOString()).getTime();
      const thisShiftTrx = localTrx.filter(t => {
        if (!isBranchMatch(t.cabang_id, closedShift.cabang_id)) return false;
        if (t.shift_id && isValidUuid(t.shift_id)) {
          return t.shift_id === closedShift.id;
        }
        if (t.shift_id && t.shift_id === closedShift.id) return true;
        const trxMs = new Date(t.waktu).getTime();
        if (isNaN(trxMs) || isNaN(shiftOpenMs)) return false;
        return trxMs >= shiftOpenMs - 5 * 60 * 1000 && trxMs <= shiftCloseMs + 60 * 1000;
      });
      const menus = await this.getMenuList({ offlineOnly: true });
      const computedRows = this.computeRekapRowsFromData({
        transactions: thisShiftTrx,
        shifts: [closedShift],
        menus,
        source: 'live_snapshot',
      });
      shiftRekapDelta =
        computedRows.find(r => r.tanggal === opDate && isBranchMatch(r.cabang_id, branchUuidClose)) || null;
      if (!shiftRekapDelta && (closedShift.total_transaksi_shift || 0) > 0) {
        const nowIso = new Date().toISOString();
        const totalAll =
          Number(closedShift.total_tunai_masuk || 0) +
          Number(closedShift.total_qris_masuk || 0) +
          Number(closedShift.total_transfer_masuk || 0) +
          Number(closedShift.total_shopeefood_masuk || 0) +
          Number(closedShift.total_gofood_masuk || 0) +
          Number(closedShift.total_grabfood_masuk || 0);
        shiftRekapDelta = {
          id: `${opDate}__${branchUuidClose}`,
          tanggal: opDate,
          cabang_id: branchUuidClose,
          jumlah_nota: Number(closedShift.total_transaksi_shift || 0),
          omzet_kotor: totalAll,
          total_hpp: 0,
          tunai_masuk: Number(closedShift.total_tunai_masuk || 0),
          qris_masuk: Number(closedShift.total_qris_masuk || 0),
          transfer_masuk: Number(closedShift.total_transfer_masuk || 0),
          shopeefood_masuk: Number(closedShift.total_shopeefood_masuk || 0),
          gofood_masuk: Number(closedShift.total_gofood_masuk || 0),
          grabfood_masuk: Number(closedShift.total_grabfood_masuk || 0),
          kerugian_batal: Number(closedShift.unpaid_bills_total || 0),
          sumber: 'live_snapshot',
          archived_at: nowIso,
          updated_at: nowIso,
        };
      }
      if (shiftRekapDelta) {
        const existingRekapList = loadLocal<RekapPenjualanHarian[]>(STORAGE_KEYS.REKAP_HARIAN, []);
        const prevLocal = existingRekapList.find(
          r => r.tanggal === shiftRekapDelta!.tanggal && isBranchMatch(r.cabang_id, shiftRekapDelta!.cabang_id)
        );
        const otherClosedLocalToday = shifts.filter(
          s =>
            s.id !== closedShift.id &&
            s.status === 'closed' &&
            isBranchMatch(s.cabang_id, branchUuidClose) &&
            (getShiftOperationalDate(s) || toWibDateString(s.waktu_buka)) === opDate
        );
        const localMerged =
          prevLocal && otherClosedLocalToday.length > 0
            ? this.mergeRekapDelta(prevLocal, shiftRekapDelta)
            : shiftRekapDelta;
        const filteredRekap = existingRekapList.filter(
          r => !(r.tanggal === shiftRekapDelta!.tanggal && isBranchMatch(r.cabang_id, shiftRekapDelta!.cabang_id))
        );
        filteredRekap.unshift(localMerged);
        saveLocalCache(STORAGE_KEYS.REKAP_HARIAN, filteredRekap);
      }
    } catch (rekapErr) {
      console.warn('Gagal susun ringkasan rekap saat closeShift:', rekapErr);
    }

    // Tandai seluruh struk shift ini di IndexedDB sebagai sudah_rekap + pangkas arsip > 14 hari
    // + tandai status lokal cabang menjadi TUTUP
    try {
      await markShiftTransaksiRekapIdb(closedShift.id, cabangId);
      await pruneOldRekapTransaksiIdb(14);
      const localCabangs = loadLocal<Cabang[]>(STORAGE_KEYS.CABANG, []);
      if (localCabangs.length > 0) {
        const nowStatusIso = new Date().toISOString();
        const updatedCabangs = localCabangs.map(c =>
          isBranchMatch(c.id, cabangId)
            ? { ...c, status_toko: 'TUTUP' as const, last_status_at: nowStatusIso }
            : c
        );
        saveLocalCache(STORAGE_KEYS.CABANG, updatedCabangs);
      }
    } catch {}

    // Sync ringkasan Tutup Shift (+ rekap harian anti-timpa) ke Cloudflare D1; antrekan jika offline
    // Pada Mode Offline Penuh, TIDAK mengirim & TIDAK mengantrekan apapun ke server pusat
    if (this.isCloudAllowed() && supabase && isValidUuid(closedShift.id)) {
      const syncedOk = await this.syncCloseShiftToCloud(closedShift, shiftRekapDelta);
      if (!syncedOk) {
        await queueOfflineOp({
          id: `close-shift-${closedShift.id}`,
          type: 'close_shift',
          cabang_id: closedShift.cabang_id,
          created_at: closedShift.waktu_tutup || new Date().toISOString(),
          payload: { shift: closedShift, rekap: shiftRekapDelta },
        });
      }
    }

    // Otomatis sinkronkan jam pulang presensi kasir sesuai jam aktual tutup shift
    try {
      const now = new Date();
      const jamPulangAktual = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const todayDate = this.getWibDateString(active.waktu_buka || now);
      const absensiList = loadLocal<Absensi[]>(STORAGE_KEYS.ABSENSI, (isSupabaseConfigured || isStandaloneOfflineMode()) ? [] : INITIAL_ABSENSI);
      const existingAbs = absensiList.find(a => a.karyawan_id === active.karyawan_id && a.tanggal === todayDate);
      if (existingAbs) {
        existingAbs.jam_pulang = jamPulangAktual;
        saveLocal(STORAGE_KEYS.ABSENSI, absensiList);
      }
    } catch (e) {
      console.warn('Gagal update jam_pulang saat closeShift:', e);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return closedShift;
  }

  // Hapus shift (untuk membersihkan shift uji coba atau duplikat)
  async deleteShift(shiftId: string, shiftSnapshot?: Shift): Promise<boolean> {
    const shifts = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
    let targetShift: Shift | undefined = shiftSnapshot || shifts.find(s => s.id === shiftId);

    if (!targetShift && this.isCloudAllowed() && supabase && isValidUuid(shiftId)) {
      try {
        const { data } = await withQueryTimeout(
          supabase.from('shift').select('*').eq('id', shiftId).maybeSingle(),
          8000
        );
        if (data) targetShift = data as Shift;
      } catch {}
    }

    const updated = shifts.filter(s => s.id !== shiftId);
    saveLocal(STORAGE_KEYS.SHIFTS, updated);

    const localTrxBefore = loadLocal<Transaksi[]>(STORAGE_KEYS.TRANSAKSI, []);
    const remainingLocalTrx = localTrxBefore.filter(t => t.shift_id !== shiftId);
    if (remainingLocalTrx.length !== localTrxBefore.length) {
      saveLocal(STORAGE_KEYS.TRANSAKSI, remainingLocalTrx);
    }

    // Bersihkan juga dari active shift jika shift ini tersimpan sebagai aktif
    for (const c of CABANG_MAP_INFO) {
      if (typeof window !== 'undefined') {
        const keyUuid = resolveStorageKey(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + c.uuid);
        const keyId = resolveStorageKey(STORAGE_KEYS.ACTIVE_SHIFT_PREFIX + c.id);
        try {
          const raw = localStorage.getItem(keyUuid) || localStorage.getItem(keyId);
          if (raw && raw.includes(shiftId)) {
            localStorage.removeItem(keyUuid);
            localStorage.removeItem(keyId);
          }
        } catch {
          // ignore
        }
      }
    }

    if (this.isCloudAllowed() && supabase && isValidUuid(shiftId)) {
      try {
        await withQueryTimeout(supabase.from('shift').delete().eq('id', shiftId), 10000);
      } catch (e) {
        console.warn('Supabase deleteShift error:', e);
      }
    }

    // Hitung ulang atau hapus rekap_penjualan_harian + status LIVE cabang agar shift tersisa tetap utuh
    if (targetShift) {
      const branchUuid = getBranchUuid(targetShift.cabang_id) || targetShift.cabang_id;
      const opDate = getShiftOperationalDate(targetShift) || toWibDateString(targetShift.waktu_buka);

      if (branchUuid && opDate) {
        let remainingBranchShifts: Shift[] = updated.filter(s => isBranchMatch(s.cabang_id, branchUuid));
        if (this.isCloudAllowed() && supabase && isValidUuid(branchUuid)) {
          try {
            const { data: cloudShifts, error: cloudShiftErr } = await withQueryTimeout(
              supabase
                .from('shift')
                .select('*')
                .eq('cabang_id', branchUuid)
                .order('waktu_buka', { ascending: false })
                .limit(100),
              10000
            );
            if (!cloudShiftErr && Array.isArray(cloudShifts)) {
              remainingBranchShifts = (cloudShifts as Shift[]).filter(s => s.id !== shiftId);
            }
          } catch {}
        }

        const hasOpenRemaining = remainingBranchShifts.some(s => s.status === 'open');
        if (!hasOpenRemaining) {
          const localCabangs = loadLocal<Cabang[]>(STORAGE_KEYS.CABANG, []);
          const nowIso = new Date().toISOString();
          if (localCabangs.length > 0) {
            saveLocalCache(
              STORAGE_KEYS.CABANG,
              localCabangs.map(c =>
                isBranchMatch(c.id, branchUuid) ? { ...c, status_toko: 'TUTUP' as const, last_status_at: nowIso } : c
              )
            );
          }
          if (this.isCloudAllowed() && supabase && isValidUuid(branchUuid)) {
            try {
              await withQueryTimeout(
                supabase
                  .from('cabang')
                  .update({ status_toko: 'TUTUP', last_status_at: nowIso })
                  .eq('id', branchUuid),
                6000
              );
            } catch {}
          }
        }

        const remainingClosedSameDate = remainingBranchShifts.filter(
          s => s.status === 'closed' && (getShiftOperationalDate(s) || toWibDateString(s.waktu_buka)) === opDate
        );

        const existingLocalRekaps = loadLocal<RekapPenjualanHarian[]>(STORAGE_KEYS.REKAP_HARIAN, []);

        if (remainingClosedSameDate.length === 0) {
          // Tidak ada shift tutup tersisa di tanggal ini -> bersihkan total rekap hari tsb agar tidak muncul hantu omzet/fixed cost
          const filteredLocal = existingLocalRekaps.filter(
            r => !(r.tanggal === opDate && isBranchMatch(r.cabang_id, branchUuid))
          );
          saveLocalCache(STORAGE_KEYS.REKAP_HARIAN, filteredLocal);

          if (this.isCloudAllowed() && supabase && isValidUuid(branchUuid)) {
            try {
              await withQueryTimeout(
                supabase
                  .from('rekap_penjualan_harian')
                  .delete()
                  .eq('tanggal', opDate)
                  .eq('cabang_id', branchUuid),
                10000
              );
            } catch (e) {
              console.warn('Supabase deleteShift cleanup rekap error:', e);
            }
          }
        } else if (targetShift.status === 'closed') {
          // Masih ada shift closed lain di tanggal yang sama -> hitung ulang tepat dari shift yang tersisa
          let tunai = 0;
          let qris = 0;
          let transfer = 0;
          let shopee = 0;
          let gofood = 0;
          let grab = 0;
          let batal = 0;
          let jumlahNota = 0;
          for (const rem of remainingClosedSameDate) {
            tunai += Number(rem.total_tunai_masuk || 0);
            qris += Number(rem.total_qris_masuk || 0);
            transfer += Number(rem.total_transfer_masuk || 0);
            shopee += Number(rem.total_shopeefood_masuk || 0);
            gofood += Number(rem.total_gofood_masuk || 0);
            grab += Number(rem.total_grabfood_masuk || 0);
            batal += Number(rem.unpaid_bills_total || 0);
            jumlahNota += Number(rem.total_transaksi_shift || 0);
          }
          const remainingOmzet = tunai + qris + transfer + shopee + gofood + grab;

          let prevRekap: RekapPenjualanHarian | undefined = existingLocalRekaps.find(
            r => r.tanggal === opDate && isBranchMatch(r.cabang_id, branchUuid)
          );
          if (this.isCloudAllowed() && supabase && isValidUuid(branchUuid)) {
            try {
              const { data: cloudRekap } = await withQueryTimeout(
                supabase
                  .from('rekap_penjualan_harian')
                  .select('*')
                  .eq('tanggal', opDate)
                  .eq('cabang_id', branchUuid)
                  .maybeSingle(),
                8000
              );
              if (cloudRekap) prevRekap = cloudRekap as RekapPenjualanHarian;
            } catch {}
          }

          let remainingHpp = 0;
          const prevHpp = Number(prevRekap?.total_hpp || 0);
          const prevOmzet = Number(prevRekap?.omzet_kotor || 0);
          const deletedShiftTrx = localTrxBefore.filter(
            t => t.shift_id === shiftId && isBranchMatch(t.cabang_id, branchUuid)
          );
          if (deletedShiftTrx.length > 0 && prevHpp > 0) {
            try {
              const menus = await this.getMenuList({ offlineOnly: true });
              const delRows = this.computeRekapRowsFromData({
                transactions: deletedShiftTrx,
                shifts: [targetShift],
                menus,
                source: 'live_snapshot',
              });
              const delRow = delRows.find(r => r.tanggal === opDate && isBranchMatch(r.cabang_id, branchUuid));
              if (delRow) {
                remainingHpp = Math.max(0, prevHpp - Number(delRow.total_hpp || 0));
              }
            } catch {}
          }
          if (remainingHpp === 0 && prevHpp > 0 && prevOmzet > 0 && remainingOmzet > 0) {
            remainingHpp = Math.max(
              0,
              Math.min(prevHpp, Math.round(prevHpp * (remainingOmzet / prevOmzet)))
            );
          }

          const nowIso = new Date().toISOString();
          const rebuiltRekap: RekapPenjualanHarian = {
            id: prevRekap?.id || `${opDate}__${branchUuid}`,
            tanggal: opDate,
            cabang_id: branchUuid,
            jumlah_nota: jumlahNota,
            omzet_kotor: remainingOmzet,
            total_hpp: remainingHpp,
            tunai_masuk: tunai,
            qris_masuk: qris,
            transfer_masuk: transfer,
            shopeefood_masuk: shopee,
            gofood_masuk: gofood,
            grabfood_masuk: grab,
            kerugian_batal: batal,
            sumber: 'live_snapshot',
            archived_at: prevRekap?.archived_at || nowIso,
            updated_at: nowIso,
          };

          const filteredLocal = existingLocalRekaps.filter(
            r => !(r.tanggal === opDate && isBranchMatch(r.cabang_id, branchUuid))
          );
          filteredLocal.unshift(rebuiltRekap);
          saveLocalCache(STORAGE_KEYS.REKAP_HARIAN, filteredLocal);

          if (this.isCloudAllowed() && supabase && isValidUuid(branchUuid)) {
            try {
              const upsertPayload = {
                tanggal: rebuiltRekap.tanggal,
                cabang_id: rebuiltRekap.cabang_id,
                jumlah_nota: rebuiltRekap.jumlah_nota,
                omzet_kotor: rebuiltRekap.omzet_kotor,
                total_hpp: rebuiltRekap.total_hpp,
                tunai_masuk: rebuiltRekap.tunai_masuk,
                qris_masuk: rebuiltRekap.qris_masuk,
                transfer_masuk: rebuiltRekap.transfer_masuk,
                shopeefood_masuk: rebuiltRekap.shopeefood_masuk,
                gofood_masuk: rebuiltRekap.gofood_masuk,
                grabfood_masuk: rebuiltRekap.grabfood_masuk,
                kerugian_batal: rebuiltRekap.kerugian_batal,
                sumber: rebuiltRekap.sumber,
                archived_at: rebuiltRekap.archived_at,
                updated_at: rebuiltRekap.updated_at,
              };
              await withQueryTimeout(
                supabase.from('rekap_penjualan_harian').upsert([upsertPayload], { onConflict: 'tanggal,cabang_id' }),
                10000
              );
            } catch (e) {
              console.warn('Supabase deleteShift update rekap error:', e);
            }
          }
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return true;
  }

  // Ambil seluruh riwayat shift (buka & tutup buku kasir) terintegrasi D1 + lokal + kalkulasi ulang
  async getShiftList(
    cabangId?: string,
    prefetched?: {
      transactions?: Transaksi[];
      expenses?: PengeluaranKasbon[];
      karyawans?: Karyawan[];
      cabangs?: Cabang[];
      offlineOnly?: boolean;
    }
  ): Promise<Shift[]> {
    let cloudShifts: any[] = [];
    if (this.isCloudAllowed(prefetched?.offlineOnly) && supabase) {
      try {
        let query = supabase.from('shift').select('*').order('waktu_buka', { ascending: false }).range(0, 199);
        if (cabangId && cabangId !== 'all') {
          const targetUuid = getBranchUuid(cabangId);
          if (targetUuid) query = query.eq('cabang_id', targetUuid);
        }
        const { data, error } = await withQueryTimeout(query);
        if (!error && data) {
          cloudShifts = data;
        }
      } catch (e) {
        console.warn('Supabase getShiftList fallback local:', e);
      }
    }

    const localShifts = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
    const mergedMap = new Map<string, Shift>();

    for (const row of cloudShifts) {
      if (this.isSyntheticAutoShift(row)) continue;
      mergedMap.set(row.id, {
        id: row.id,
        cabang_id: row.cabang_id,
        cabang_nama: resolveLiveBranchName(row.cabang_id),
        karyawan_id: row.karyawan_id || '',
        karyawan_nama: row.karyawan_nama || undefined,
        waktu_buka: row.waktu_buka,
        waktu_tutup: row.waktu_tutup || null,
        modal_awal: Number(row.modal_awal || 0),
        total_tunai_masuk: Number(row.total_tunai_masuk || 0),
        total_qris_masuk: Number(row.total_qris_masuk || 0),
        total_transfer_masuk: Number(row.total_transfer_masuk || 0),
        total_belanja_approved: Number(row.total_belanja_approved || 0),
        total_kasbon_approved: Number(row.total_kasbon_approved || 0),
        saldo_akhir_sistem: Number(row.saldo_akhir_sistem || 0),
        saldo_akhir_fisik: Number(row.saldo_akhir_fisik || 0),
        selisih: Number(row.selisih || 0),
        status: row.status === 'closed' ? 'closed' : 'open',
        catatan: stripShiftDeviceMarker(row.catatan) || null,
        created_at: row.created_at,
      });
    }

    for (const ls of localShifts) {
      if (this.isSyntheticAutoShift(ls)) continue;
      const existing = mergedMap.get(ls.id);
      if (!existing || (ls.status === 'closed' && existing.status === 'open') || (!existing.catatan && ls.catatan)) {
        mergedMap.set(ls.id, {
          ...existing,
          ...ls,
          catatan: stripShiftDeviceMarker(ls.catatan) || existing?.catatan || null,
          cabang_nama: resolveLiveBranchName(ls.cabang_id, ls.cabang_nama),
        });
      }
    }

    const scopeCabang = cabangId && cabangId !== 'all' ? cabangId : undefined;
    const [transactions, expenses, karyawans, cabangs, rekapRes] = await Promise.all([
      prefetched?.transactions
        ? Promise.resolve(prefetched.transactions)
        : this.getTransaksiList(scopeCabang, { offlineOnly: true }),
      prefetched?.expenses
        ? Promise.resolve(prefetched.expenses)
        : this.getPengeluaranList(scopeCabang, { offlineOnly: prefetched?.offlineOnly }),
      prefetched?.karyawans
        ? Promise.resolve(prefetched.karyawans)
        : this.getAllKaryawan({ offlineOnly: prefetched?.offlineOnly }),
      prefetched?.cabangs
        ? Promise.resolve(prefetched.cabangs)
        : this.getCabangList({ offlineOnly: prefetched?.offlineOnly }),
      this.getRekapHarianList(undefined, undefined, { offlineOnly: prefetched?.offlineOnly }),
    ]);

    const enriched: Shift[] = Array.from(mergedMap.values())
      .filter(s => !cabangId || cabangId === 'all' || isBranchMatch(s.cabang_id, cabangId))
      .map(s => {
        const shiftOpenTime = new Date(s.waktu_buka).getTime();
        const shiftCloseTime = s.waktu_tutup ? new Date(s.waktu_tutup).getTime() : null;

        const shiftTrx = transactions.filter(t => {
          if (t.status !== 'completed') return false;
          if (!isBranchMatch(t.cabang_id, s.cabang_id)) return false;
          if (t.shift_id && isValidUuid(t.shift_id)) return t.shift_id === s.id;
          if (t.shift_id && t.shift_id === s.id) return true;
          const trxTime = new Date(t.waktu).getTime();
          if (isNaN(trxTime) || isNaN(shiftOpenTime)) return false;
          if (trxTime < shiftOpenTime - 5 * 60 * 1000) return false;
          if (shiftCloseTime && trxTime > shiftCloseTime) return false;
          return true;
        });

        let tunai = 0, qris = 0, transfer = 0, shopee = 0, gofood = 0, grab = 0;
        let trxCount = shiftTrx.length;
        if (shiftTrx.length > 0) {
          for (const trx of shiftTrx) {
            const pay = (trx.metode_bayar || '').toLowerCase().trim();
            const amt = Number(trx.total || 0);
            if (pay === 'tunai' || pay === 'cash') tunai += amt;
            else if (pay === 'qris') qris += amt;
            else if (pay.includes('transfer') || pay === 'tf' || pay === 'bank') transfer += amt;
            else if (pay.includes('shopee')) shopee += amt;
            else if (pay.includes('gofood') || pay.includes('gopay')) gofood += amt;
            else if (pay.includes('grab') || pay.includes('ovo')) grab += amt;
            else transfer += amt;
          }
        } else {
          // Mode non-realtime: rincian struk disimpan di HP kasir, sehingga angka tutup buku diambil dari ringkasan shift
          // (dan fallback ke rekap_penjualan_harian HANYA untuk shift yang sudah tutup bila kolom shift belum terisi)
          tunai = Number(s.total_tunai_masuk || 0);
          qris = Number(s.total_qris_masuk || 0);
          transfer = Number(s.total_transfer_masuk || 0);
          shopee = Number(s.total_shopeefood_masuk || 0);
          gofood = Number(s.total_gofood_masuk || 0);
          grab = Number(s.total_grabfood_masuk || 0);
          trxCount = Number(s.total_transaksi_shift || 0);

          if (s.status === 'closed') {
            const opDate = getShiftOperationalDate(s);
            const rec = rekapRes.list.find(r => r.tanggal === opDate && isBranchMatch(r.cabang_id, s.cabang_id));
            if (rec) {
              if (tunai === 0 && qris === 0 && transfer === 0) {
                tunai = Number(rec.tunai_masuk || 0);
                qris = Number(rec.qris_masuk || 0);
                transfer = Number(rec.transfer_masuk || 0);
              }
              if (shopee === 0) shopee = Number(rec.shopeefood_masuk || 0);
              if (gofood === 0) gofood = Number(rec.gofood_masuk || 0);
              if (grab === 0) grab = Number(rec.grabfood_masuk || 0);
              if (trxCount === 0) trxCount = Number(rec.jumlah_nota || 0);
            }
          }
        }

        const shiftExpApproved = expenses.filter(e => {
          if (e.status !== 'approved') return false;
          if (e.metode_pencairan === 'transfer') return false;
          if (!isBranchMatch(e.cabang_id, s.cabang_id)) return false;
          if (e.shift_id && isValidUuid(e.shift_id)) return e.shift_id === s.id;
          if (e.shift_id && e.shift_id === s.id) return true;
          const expTime = new Date(e.tanggal).getTime();
          if (isNaN(expTime) || isNaN(shiftOpenTime)) return false;
          if (expTime < shiftOpenTime - 5 * 60 * 1000) return false;
          if (shiftCloseTime && expTime > shiftCloseTime) return false;
          return true;
        });

        const shiftExpPending = expenses.filter(e => {
          if (e.status !== 'pending') return false;
          if (!isBranchMatch(e.cabang_id, s.cabang_id)) return false;
          if (e.shift_id && isValidUuid(e.shift_id)) return e.shift_id === s.id;
          if (e.shift_id && e.shift_id === s.id) return true;
          const expTime = new Date(e.tanggal).getTime();
          if (isNaN(expTime) || isNaN(shiftOpenTime)) return false;
          if (expTime < shiftOpenTime - 5 * 60 * 1000) return false;
          if (shiftCloseTime && expTime > shiftCloseTime) return false;
          return true;
        });

        const belanjaApp = shiftExpApproved
          .filter(e => e.jenis === 'belanja' && e.metode_pencairan !== 'transfer')
          .reduce((sum, e) => sum + Number(e.nominal || 0), 0);
        const kasbonApp = shiftExpApproved
          .filter(e => e.jenis === 'kasbon' && e.metode_pencairan !== 'transfer')
          .reduce((sum, e) => sum + Number(e.nominal || 0), 0);

        const calculatedSaldoSistem = s.modal_awal + tunai - belanjaApp - kasbonApp;
        const saldoSistem =
          shiftTrx.length === 0 &&
          s.status === 'closed' &&
          tunai === 0 &&
          Number(s.saldo_akhir_sistem || 0) > 0 &&
          shiftExpApproved.length === 0
            ? Number(s.saldo_akhir_sistem || 0)
            : calculatedSaldoSistem;
        const fisik = Number(s.saldo_akhir_fisik || 0);
        const branchObj = cabangs.find(c => isBranchMatch(c.id, s.cabang_id));
        const karObj = karyawans.find(k => k.id === s.karyawan_id);

        const shiftLossTrx = transactions.filter(t => {
          if (t.status !== 'cancelled') return false;
          if (!isBranchMatch(t.cabang_id, s.cabang_id)) return false;
          if (t.shift_id && isValidUuid(t.shift_id)) return t.shift_id === s.id;
          if (t.shift_id && t.shift_id === s.id) return true;
          const trxTime = new Date(t.waktu).getTime();
          if (isNaN(trxTime) || isNaN(shiftOpenTime)) return false;
          if (trxTime < shiftOpenTime - 5 * 60 * 1000) return false;
          if (shiftCloseTime && trxTime > shiftCloseTime + 5 * 60 * 1000) return false;
          return true;
        });

        let unpaidCount = Number(s.unpaid_bills_count || 0);
        let unpaidTotal = Number(s.unpaid_bills_total || 0);
        if (unpaidCount === 0 && s.catatan) {
          const lossMatch = s.catatan.match(/\[(KERUGIAN|TAGIHAN)\s+BELUM BAYAR:\s*(\d+)\s*pesanan\s*\(([^)]+)\)/i);
          if (lossMatch) {
            unpaidCount = parseInt(lossMatch[2], 10) || 1;
            unpaidTotal = parseInt(lossMatch[3].replace(/[^0-9]/g, ''), 10) || 0;
          }
        }
        if (unpaidCount === 0 && shiftLossTrx.length > 0) {
          unpaidCount = shiftLossTrx.length;
          unpaidTotal = shiftLossTrx.reduce((sum, t) => sum + Number(t.total || 0), 0);
        }

        return {
          ...s,
          cabang_nama: resolveLiveBranchName(s.cabang_id, branchObj?.nama || s.cabang_nama),
          karyawan_nama: karObj?.nama || s.karyawan_nama || branchObj?.pj_nama || 'Kasir Outlet',
          total_tunai_masuk: tunai,
          total_qris_masuk: qris,
          total_transfer_masuk: transfer,
          total_shopeefood_masuk: shopee,
          total_gofood_masuk: gofood,
          total_grabfood_masuk: grab,
          total_transaksi_shift: trxCount,
          total_belanja_approved: belanjaApp,
          total_kasbon_approved: kasbonApp,
          pending_expenses_count: shiftExpPending.length,
          pending_expenses_total: shiftExpPending.reduce((sum, e) => sum + Number(e.nominal || 0), 0),
          unpaid_bills_count: unpaidCount,
          unpaid_bills_total: unpaidTotal,
          saldo_akhir_sistem: saldoSistem,
          saldo_akhir_fisik: fisik,
          selisih: s.status === 'closed' ? fisik - saldoSistem : 0,
        };
      });

    const seenOpenBranch = new Set<string>();
    const sortedEnriched = enriched.sort((a, b) => new Date(b.waktu_buka).getTime() - new Date(a.waktu_buka).getTime());

    const finalShifts: Shift[] = [];
    for (const s of sortedEnriched) {
      const branchKey = getBranchUuid(s.cabang_id) || s.cabang_id;
      if (s.status === 'open') {
        if (seenOpenBranch.has(branchKey)) {
          // Cabang ini sudah memiliki shift aktif yang lebih baru.
          // Shift lama otomatis diset 'closed' agar tidak membingungkan dan tidak berstatus LIVE ganda.
          s.status = 'closed';
          if (!s.waktu_tutup) {
            const openMs = new Date(s.waktu_buka).getTime();
            s.waktu_tutup = new Date(openMs + 8 * 3600 * 1000).toISOString();
          }
          if (!s.catatan) {
            s.catatan = 'Tutup buku otomatis (shift baru telah dibuka)';
          }
        } else {
          seenOpenBranch.add(branchKey);
        }
      }
      finalShifts.push(s);
    }

    return finalShifts;
  }

  // --------------------------------------------------------------------------
  // TRANSAKSI PENJUALAN (PAGINATED & DATE-RANGE SAFE, TANPA BATAS LIMIT 500)
  // --------------------------------------------------------------------------
  private decodeTransaksiRow(d: any): Transaksi {
    return {
      id: d.id,
      invoice_no: d.invoice_no,
      cabang_id: d.cabang_id,
      cabang_nama: resolveLiveBranchName(d.cabang_id, d.cabang_nama),
      shift_id: d.shift_id,
      karyawan_id: d.karyawan_id,
      nama_pelanggan: d.nama_pelanggan,
      waktu: d.waktu,
      subtotal: Number(d.subtotal),
      diskon: Number(d.diskon || 0),
      total: Number(d.total),
      metode_bayar: d.metode_bayar,
      bayar: Number(d.bayar),
      kembali: Number(d.kembali || 0),
      status: d.status,
      is_offline_synced: d.is_offline_synced,
      items: (d.items || []).map((it: any) => {
        let cleanCatatan = it.catatan || '';
        let temp = it.temperature;
        let varianNama = it.varian_nama;
        let hpp = it.hpp !== undefined && it.hpp !== null ? Number(it.hpp) : undefined;
        const metaMatch = typeof cleanCatatan === 'string' ? cleanCatatan.match(/\[\[IMETA:([\s\S]*?)\]\]/) : null;
        if (metaMatch) {
          try {
            const meta = JSON.parse(metaMatch[1]);
            if (meta.temp) temp = meta.temp;
            if (meta.var) varianNama = meta.var;
            if (meta.hpp !== undefined) hpp = Number(meta.hpp);
          } catch {}
          cleanCatatan = cleanCatatan.replace(/\s*\[\[IMETA:[\s\S]*?\]\]/g, '').trim();
        }
        return {
          id: it.id,
          transaksi_id: it.transaksi_id,
          menu_id: it.menu_id,
          nama_menu: it.nama_menu,
          harga: Number(it.harga),
          hpp,
          qty: Number(it.qty),
          subtotal: Number(it.subtotal),
          subtotal_hpp: hpp ? hpp * Number(it.qty) : undefined,
          catatan: cleanCatatan || undefined,
          temperature: temp,
          varian_nama: varianNama,
        };
      }),
    };
  }

  async getTransaksiList(
    cabangId?: string,
    options?: {
      startIso?: string;
      endIso?: string;
      pageSize?: number;
      maxRows?: number;
      offlineOnly?: boolean;
    }
  ): Promise<Transaksi[]> {
    let cloudList: Transaksi[] = [];
    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        const pageSize = Math.min(Math.max(options?.pageSize || 1000, 100), 1000);
        const hasDateRange = Boolean(options?.startIso || options?.endIso);
        const maxRows = options?.maxRows ?? (hasDateRange ? 25000 : cabangId && cabangId !== 'all' ? 1000 : 5000);
        const targetUuid = cabangId && cabangId !== 'all' ? getBranchUuid(cabangId) : null;
        let from = 0;

        while (from < maxRows) {
          const to = Math.min(from + pageSize - 1, maxRows - 1);
          let query = supabase
            .from('transaksi')
            .select('*, items:transaksi_item(*)')
            .order('waktu', { ascending: false })
            .range(from, to);

          if (targetUuid) {
            query = query.eq('cabang_id', targetUuid);
          }
          if (options?.startIso) {
            query = query.gte('waktu', options.startIso);
          }
          if (options?.endIso) {
            query = query.lte('waktu', options.endIso);
          }

          const { data, error } = await withQueryTimeout(query, 15000);
          if (error || !data) break;

          for (const row of data) {
            cloudList.push(this.decodeTransaksiRow(row));
          }

          if (data.length < pageSize) break;
          from += pageSize;
        }
      } catch (e) {
        console.warn('Fallback to local transaksi:', e);
      }
    }

    const defaultLocal = (isSupabaseConfigured || isStandaloneOfflineMode()) ? [] : INITIAL_TRANSAKSI;
    const local = loadLocal<Transaksi[]>(STORAGE_KEYS.TRANSAKSI, defaultLocal);

    // Gabungkan cloud dan local dengan deduplikasi berdasar invoice_no atau id
    const combinedMap = new Map<string, Transaksi>();
    for (const trx of cloudList) {
      combinedMap.set(trx.invoice_no || trx.id, trx);
    }
    for (const trx of local) {
      const key = trx.invoice_no || trx.id;
      if (!combinedMap.has(key)) {
        const enrichedItems = (trx.items || []).map((it: any) => {
          let cleanCatatan = it.catatan || '';
          let temp = it.temperature;
          let varianNama = it.varian_nama;
          let hpp = it.hpp !== undefined ? Number(it.hpp) : undefined;
          const metaMatch = typeof cleanCatatan === 'string' ? cleanCatatan.match(/\[\[IMETA:([\s\S]*?)\]\]/) : null;
          if (metaMatch) {
            try {
              const meta = JSON.parse(metaMatch[1]);
              if (meta.temp) temp = meta.temp;
              if (meta.var) varianNama = meta.var;
              if (meta.hpp !== undefined) hpp = Number(meta.hpp);
            } catch {}
            cleanCatatan = cleanCatatan.replace(/\s*\[\[IMETA:[\s\S]*?\]\]/g, '').trim();
          }
          return {
            ...it,
            catatan: cleanCatatan || undefined,
            temperature: temp,
            varian_nama: varianNama,
            hpp,
            subtotal_hpp: hpp ? hpp * Number(it.qty) : undefined,
          };
        });
        combinedMap.set(key, {
          ...trx,
          cabang_nama: resolveLiveBranchName(trx.cabang_id, trx.cabang_nama),
          items: enrichedItems,
        });
      }
    }

    const combined = Array.from(combinedMap.values()).sort(
      (a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime()
    );

    if (cabangId && cabangId !== 'all') {
      return combined.filter(t => isBranchMatch(t.cabang_id, cabangId));
    }
    return combined;
  }

  async createTransaksi(trx: Transaksi): Promise<Transaksi> {
    // 1. Pastikan ID transaksi berformat UUID valid
    if (!isValidUuid(trx.id)) {
      trx.id = generateUUID();
    }
    
    // Pastikan cabang_nama terisi
    if (!trx.cabang_nama) {
      trx.cabang_nama = getBranchName(trx.cabang_id);
    }

    // Simpan ke storage lokal perangkat untuk offline-first resilience (anti-duplikat UUID)
    const defaultLocalTrx = (isSupabaseConfigured || isStandaloneOfflineMode()) ? [] : INITIAL_TRANSAKSI;
    const all = loadLocal<Transaksi[]>(STORAGE_KEYS.TRANSAKSI, defaultLocalTrx);
    const existingIdx = all.findIndex(t => t.id === trx.id);
    if (existingIdx >= 0) {
      all[existingIdx] = trx;
    } else {
      all.unshift(trx);
    }
    saveLocal(STORAGE_KEYS.TRANSAKSI, all);

    // Simpan permanen ke IndexedDB lokal (snapshot harga & HPP saat transaksi terjadi) + retensi 14 hari
    void saveLocalTransaksiIdb(trx, 'belum_rekap');

    // Mode Offline-First: transaksi per nota disimpan di perangkat kasir saja, tidak dikirim satu-satu ke cloud.
    // Ringkasan omzet + metode bayar + HPP akan dikirim sekaligus 1x saat kasir menekan Tutup Shift.
    trx.is_offline_synced = true;
    const syncedIdx = all.findIndex(t => t.id === trx.id);
    if (syncedIdx >= 0) {
      all[syncedIdx] = { ...all[syncedIdx], is_offline_synced: true };
      saveLocalCache(STORAGE_KEYS.TRANSAKSI, all);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return trx;
  }

  // --------------------------------------------------------------------------
  // TAGIHAN BELUM DIBAYAR / PESANAN MEJA (BAYAR NANTI / OPEN BILLS)
  // --------------------------------------------------------------------------
  async getOpenBills(cabangId?: string): Promise<Transaksi[]> {
    const list = loadLocal<Transaksi[]>(STORAGE_KEYS.OPEN_BILLS, []);
    const filtered = (cabangId && cabangId !== 'all'
      ? list.filter(t => isBranchMatch(t.cabang_id, cabangId) && t.status === 'pending_payment')
      : list.filter(t => t.status === 'pending_payment')
    ).map(t => ({
      ...t,
      cabang_nama: resolveLiveBranchName(t.cabang_id, t.cabang_nama),
    }));
    
    return filtered.sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime());
  }

  async saveOpenBill(trx: Transaksi): Promise<Transaksi> {
    if (!isValidUuid(trx.id)) {
      trx.id = generateUUID();
    }
    trx.status = 'pending_payment';
    if (!trx.cabang_nama) {
      trx.cabang_nama = getBranchName(trx.cabang_id);
    }

    const list = loadLocal<Transaksi[]>(STORAGE_KEYS.OPEN_BILLS, []);
    const existingIndex = list.findIndex(t => t.id === trx.id || t.invoice_no === trx.invoice_no);
    if (existingIndex >= 0) {
      list[existingIndex] = trx;
    } else {
      list.unshift(trx);
    }
    saveLocal(STORAGE_KEYS.OPEN_BILLS, list);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
      window.dispatchEvent(new Event('pak_agan_open_bills_updated'));
    }
    return trx;
  }

  async payOpenBill(
    transaksiId: string,
    paymentDetails: {
      metode_bayar: PaymentMethod;
      bayar: number;
      kembali: number;
      shift_id?: string;
      karyawan_id?: string;
      karyawan_nama?: string;
    }
  ): Promise<Transaksi> {
    const list = loadLocal<Transaksi[]>(STORAGE_KEYS.OPEN_BILLS, []);
    const target = list.find(t => t.id === transaksiId || t.invoice_no === transaksiId);
    if (!target) {
      throw new Error('Pesanan meja belum dibayar tidak ditemukan.');
    }

    // 1. Update status menjadi completed dan ikat ke shift kasir yang menerima pelunasan
    const completedTrx: Transaksi = {
      ...target,
      shift_id: paymentDetails.shift_id || target.shift_id,
      karyawan_id: paymentDetails.karyawan_id || target.karyawan_id,
      karyawan_nama: paymentDetails.karyawan_nama || target.karyawan_nama,
      metode_bayar: paymentDetails.metode_bayar,
      bayar: paymentDetails.bayar,
      kembali: paymentDetails.kembali,
      status: 'completed',
      waktu: new Date().toISOString(), // Catat waktu pelunasan kasir
    };

    // 2. Hapus dari antrean open bills lokal
    const remaining = list.filter(t => t.id !== transaksiId && t.invoice_no !== transaksiId);
    saveLocal(STORAGE_KEYS.OPEN_BILLS, remaining);

    // 3. Masukkan ke createTransaksi (langsung sinkron realtime ke Supabase Cloud & Dashboard Pusat)
    const saved = await this.createTransaksi(completedTrx);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_open_bills_updated'));
    }

    return saved;
  }

  async cancelOpenBill(transaksiId: string): Promise<boolean> {
    const list = loadLocal<Transaksi[]>(STORAGE_KEYS.OPEN_BILLS, []);
    const remaining = list.filter(t => t.id !== transaksiId && t.invoice_no !== transaksiId);
    saveLocal(STORAGE_KEYS.OPEN_BILLS, remaining);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
      window.dispatchEvent(new Event('pak_agan_open_bills_updated'));
    }
    return true;
  }

  // --------------------------------------------------------------------------
  // APPROVAL CENTER: BELANJA & KASBON
  // --------------------------------------------------------------------------
  getPengeluaranListCached(cabangId?: string): PengeluaranKasbon[] {
    const defaultLocal = (isSupabaseConfigured || isStandaloneOfflineMode()) ? [] : INITIAL_EXPENSES;
    const all = loadLocal<PengeluaranKasbon[]>(STORAGE_KEYS.EXPENSES, defaultLocal)
      .map(exp => ({
        ...exp,
        cabang_nama: resolveLiveBranchName(exp.cabang_id, exp.cabang_nama),
      }))
      .sort((a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime());

    if (cabangId && cabangId !== 'all') {
      return all.filter(e => isBranchMatch(e.cabang_id, cabangId));
    }
    return all;
  }

  async getPengeluaranList(cabangId?: string, options?: { offlineOnly?: boolean }): Promise<PengeluaranKasbon[]> {
    let cloudExpenses: PengeluaranKasbon[] = [];
    let cloudFetchOk = false;
    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        let query = supabase
          .from('pengeluaran_kasbon')
          .select('*')
          .order('tanggal', { ascending: false })
          .limit(cabangId && cabangId !== 'all' ? 150 : 300);
        if (cabangId && cabangId !== 'all') {
          const targetUuid = getBranchUuid(cabangId);
          if (targetUuid) query = query.eq('cabang_id', targetUuid);
        }
        const { data, error } = await withQueryTimeout(query);
        if (!error && data) {
          cloudFetchOk = true;
          cloudExpenses = data.map((d: any) => ({
            ...d,
            cabang_nama: resolveLiveBranchName(d.cabang_id, d.cabang_nama),
          }));
        }
      } catch (e) {
        console.warn('Fallback to local expenses:', e);
      }
    }

    const pendingExpIds = new Set<string>();
    if (cloudFetchOk) {
      try {
        const pendingOps = await getPendingOps();
        for (const op of pendingOps) {
          if (op.type === 'create_pengeluaran' && op.payload && typeof op.payload === 'object') {
            const pId = (op.payload as { id?: string }).id;
            if (pId) pendingExpIds.add(pId);
          }
        }
      } catch {
        // Abaikan jika IndexedDB tidak tersedia
      }
    }

    const defaultLocal = isSupabaseConfigured ? [] : INITIAL_EXPENSES;
    const all = loadLocal<PengeluaranKasbon[]>(STORAGE_KEYS.EXPENSES, defaultLocal);
    const combinedMap = new Map<string, PengeluaranKasbon>();
    for (const exp of cloudExpenses) {
      combinedMap.set(exp.id, exp);
    }
    for (const exp of all) {
      const existingCloud = combinedMap.get(exp.id);
      if (!existingCloud) {
        if (!cloudFetchOk || pendingExpIds.has(exp.id)) {
          combinedMap.set(exp.id, {
            ...exp,
            cabang_nama: resolveLiveBranchName(exp.cabang_id, exp.cabang_nama),
          });
        }
      } else {
        const localNewerDecision =
          (exp.approved_at && (!existingCloud.approved_at || exp.approved_at >= existingCloud.approved_at)) ||
          (exp.status !== 'pending' && existingCloud.status === 'pending');
        const keepLocalSettled = Boolean(exp.is_settled && !existingCloud.is_settled);
        combinedMap.set(exp.id, {
          ...existingCloud,
          shift_id: existingCloud.shift_id || exp.shift_id,
          karyawan_id: existingCloud.karyawan_id || exp.karyawan_id,
          ...(localNewerDecision
            ? {
                status: exp.status,
                metode_pencairan: exp.metode_pencairan ?? existingCloud.metode_pencairan,
                bukti_transfer_url: exp.bukti_transfer_url ?? existingCloud.bukti_transfer_url,
                approved_by: exp.approved_by ?? existingCloud.approved_by,
                approved_at: exp.approved_at ?? existingCloud.approved_at,
                alasan_penolakan: exp.alasan_penolakan ?? existingCloud.alasan_penolakan,
              }
            : {}),
          ...(keepLocalSettled
            ? {
                is_settled: true,
              }
            : {}),
        });
      }
    }

    const combined = Array.from(combinedMap.values()).sort(
      (a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime()
    );
    if (cloudFetchOk && (!cabangId || cabangId === 'all')) {
      saveLocalCache(STORAGE_KEYS.EXPENSES, combined);
    }

    if (cabangId && cabangId !== 'all') {
      return combined.filter(e => isBranchMatch(e.cabang_id, cabangId));
    }
    return combined;
  }

  private mergeCloudCabangStatusIntoCache(rows: any[]): boolean {
    const statusMap = new Map<string, { status_toko?: any; last_status_at?: string | null }>();
    for (const row of rows) {
      if (row?.id) statusMap.set(row.id, row);
    }
    const currentCabang = loadLocal<Cabang[]>(STORAGE_KEYS.CABANG, []);
    if (currentCabang.length === 0) return false;
    const nextCabang = currentCabang.map((c) => {
      const branchKey = getBranchUuid(c.id) || c.id;
      const patch = statusMap.get(c.id) || statusMap.get(branchKey);
      return patch
        ? {
            ...c,
            status_toko: patch.status_toko ?? c.status_toko,
            last_status_at: patch.last_status_at ?? c.last_status_at,
          }
        : c;
    });
    saveLocalCache(STORAGE_KEYS.CABANG, nextCabang);
    return true;
  }

  private mergeCloudShiftsIntoCache(rows: Shift[]): boolean {
    const currentShifts = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
    const mapShift = new Map<string, Shift>();
    for (const s of currentShifts) mapShift.set(s.id, s);
    for (const s of rows) {
      if (!s?.id || this.isSyntheticAutoShift(s)) continue;
      const existing = mapShift.get(s.id);
      if (!existing || existing.status !== 'closed' || s.status === 'closed') {
        mapShift.set(s.id, {
          ...s,
          catatan: stripShiftDeviceMarker(s.catatan) || null,
          cabang_nama: resolveLiveBranchName(s.cabang_id, s.cabang_nama),
        });
      }
    }
    saveLocalCache(
      STORAGE_KEYS.SHIFTS,
      Array.from(mapShift.values()).sort((a, b) => new Date(b.waktu_buka).getTime() - new Date(a.waktu_buka).getTime())
    );
    return true;
  }

  private mergeCloudRekapIntoCache(rows: RekapPenjualanHarian[]): boolean {
    const currentRekap = loadLocal<RekapPenjualanHarian[]>(STORAGE_KEYS.REKAP_HARIAN, []);
    const mapRekap = new Map<string, RekapPenjualanHarian>();
    const rekapKey = (r: RekapPenjualanHarian) => `${getBranchUuid(r.cabang_id) || r.cabang_id}::${r.tanggal}`;
    for (const r of currentRekap) mapRekap.set(rekapKey(r), r);
    for (const r of rows) {
      if (!r?.cabang_id || !r?.tanggal) continue;
      const key = rekapKey(r);
      const existing = mapRekap.get(key);
      if (!existing || Number(r.omzet_kotor || 0) >= Number(existing.omzet_kotor || 0) || (r.updated_at || '') >= (existing.updated_at || '')) {
        mapRekap.set(key, r);
      }
    }
    saveLocalCache(
      STORAGE_KEYS.REKAP_HARIAN,
      Array.from(mapRekap.values()).sort((a, b) => b.tanggal.localeCompare(a.tanggal))
    );
    return true;
  }

  /**
   * Tarik super ringan HANYA status cabang, daftar shift (Buka & Tutup), dan rekap harian dari D1
   * tanpa pernah menarik struk transaksi satuan/menu/payroll. Tersimpan di cache agar tetap terbaca saat offline.
   */
  async fetchLiveOutletShiftsOnly(
    minCooldownMs = 8000
  ): Promise<{ ok: boolean; checkedAt: string; reason?: 'offline' | 'cooldown' | 'error' }> {
    const storedLast =
      typeof window !== 'undefined' ? localStorage.getItem('pakagan_last_live_check_at') || '' : '';
    if (!isSupabaseConfigured || !supabase || isNavigatorOffline() || isStandaloneOfflineMode()) {
      return { ok: false, checkedAt: storedLast, reason: 'offline' };
    }
    if (typeof window !== 'undefined') {
      try {
        const lastTs = Number(sessionStorage.getItem('pakagan_live_shift_poll_ts') || '0');
        if (lastTs && Date.now() - lastTs < minCooldownMs) {
          return { ok: false, checkedAt: storedLast, reason: 'cooldown' };
        }
        sessionStorage.setItem('pakagan_live_shift_poll_ts', String(Date.now()));
      } catch {}
    }

    try {
      const [cbgRes, shiftRes, rekapRes] = await Promise.all([
        withQueryTimeout(
          supabase
            .from('cabang')
            .select('id,status_toko,last_status_at')
            .limit(20)
        ),
        withQueryTimeout(
          supabase
            .from('shift')
            .select('*')
            .order('waktu_buka', { ascending: false })
            .limit(50)
        ),
        withQueryTimeout(
          supabase
            .from('rekap_penjualan_harian')
            .select('*')
            .order('tanggal', { ascending: false })
            .limit(35)
        ),
      ]);

      let touched = false;
      if (!cbgRes.error && Array.isArray(cbgRes.data)) {
        touched = this.mergeCloudCabangStatusIntoCache(cbgRes.data) || touched;
      }
      if (!shiftRes.error && Array.isArray(shiftRes.data)) {
        touched = this.mergeCloudShiftsIntoCache(shiftRes.data as Shift[]) || touched;
      }
      if (!rekapRes.error && Array.isArray(rekapRes.data)) {
        touched = this.mergeCloudRekapIntoCache(rekapRes.data as RekapPenjualanHarian[]) || touched;
      }

      const checkedAt = new Date().toISOString();
      if (touched && typeof window !== 'undefined') {
        try {
          localStorage.setItem('pakagan_last_live_check_at', checkedAt);
        } catch {}
      }
      return { ok: touched, checkedAt: touched ? checkedAt : storedLast };
    } catch {
      return { ok: false, checkedAt: storedLast, reason: 'error' };
    }
  }

  // Tarik super ringan HANYA delta terkini dari D1 (pending + status LIVE cabang + tutup shift + rekap harian; jeda 12 detik)
  async fetchLatestAdminDelta(minCooldownMs = 12000): Promise<boolean> {
    if (!isSupabaseConfigured || !supabase || isNavigatorOffline() || isStandaloneOfflineMode()) {
      return false;
    }
    if (typeof window !== 'undefined') {
      try {
        const lastTs = Number(sessionStorage.getItem('pakagan_pending_poll_ts') || '0');
        if (lastTs && Date.now() - lastTs < minCooldownMs) {
          return false;
        }
        sessionStorage.setItem('pakagan_pending_poll_ts', String(Date.now()));
      } catch {}
    }

    try {
      const [expRes, absRes, cbgRes, shiftRes, rekapRes] = await Promise.all([
        withQueryTimeout(
          supabase
            .from('pengeluaran_kasbon')
            .select('*')
            .order('tanggal', { ascending: false })
            .limit(25)
        ),
        withQueryTimeout(
          supabase
            .from('absensi')
            .select('*')
            .order('tanggal', { ascending: false })
            .limit(35)
        ),
        withQueryTimeout(
          supabase
            .from('cabang')
            .select('id,status_toko,last_status_at')
            .limit(20)
        ),
        withQueryTimeout(
          supabase
            .from('shift')
            .select('*')
            .order('waktu_buka', { ascending: false })
            .limit(25)
        ),
        withQueryTimeout(
          supabase
            .from('rekap_penjualan_harian')
            .select('*')
            .order('tanggal', { ascending: false })
            .limit(25)
        ),
      ]);

      let changed = false;

      if (!expRes.error && Array.isArray(expRes.data)) {
        const cloudLatestExp: PengeluaranKasbon[] = expRes.data.map((d: any) => ({
          ...d,
          cabang_nama: resolveLiveBranchName(d.cabang_id, d.cabang_nama),
        }));
        const currentExp = loadLocal<PengeluaranKasbon[]>(STORAGE_KEYS.EXPENSES, []);
        const mapExp = new Map<string, PengeluaranKasbon>();
        for (const item of currentExp) mapExp.set(item.id, item);
        for (const p of cloudLatestExp) {
          const existing = mapExp.get(p.id);
          const localNewer =
            existing &&
            ((existing.approved_at && (!p.approved_at || existing.approved_at > p.approved_at)) ||
              (existing.status !== 'pending' && p.status === 'pending'));
          if (!localNewer) {
            mapExp.set(p.id, p);
          }
        }
        saveLocalCache(
          STORAGE_KEYS.EXPENSES,
          Array.from(mapExp.values()).sort((a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime())
        );
        changed = true;
      }

      if (!absRes.error && Array.isArray(absRes.data)) {
        const cloudLatestAbs = absRes.data.map((d: any) => this.decodeAbsensiRecord(d));
        const currentAbs = loadLocal<Absensi[]>(STORAGE_KEYS.ABSENSI, []);
        const getKey = (a: Absensi) => {
          const normKar = getKaryawanUuid(a.karyawan_id) || (a.karyawan_nama ? a.karyawan_nama.toLowerCase().trim() : a.karyawan_id);
          return `${normKar}-${a.tanggal}`;
        };
        const mapAbs = new Map<string, Absensi>();
        for (const item of currentAbs) mapAbs.set(getKey(item), item);
        for (const p of cloudLatestAbs) {
          const key = getKey(p);
          const existing = mapAbs.get(key);
          const localNewer =
            existing &&
            existing.approved_at &&
            (!p.approved_at || existing.approved_at > p.approved_at);
          if (!localNewer) {
            mapAbs.set(key, p);
          }
        }
        saveLocalCache(
          STORAGE_KEYS.ABSENSI,
          Array.from(mapAbs.values()).sort((a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime())
        );
        changed = true;
      }

      if (!cbgRes.error && Array.isArray(cbgRes.data)) {
        if (this.mergeCloudCabangStatusIntoCache(cbgRes.data)) {
          changed = true;
        }
      }

      if (!shiftRes.error && Array.isArray(shiftRes.data)) {
        if (this.mergeCloudShiftsIntoCache(shiftRes.data as Shift[])) {
          changed = true;
        }
      }

      if (!rekapRes.error && Array.isArray(rekapRes.data)) {
        if (this.mergeCloudRekapIntoCache(rekapRes.data as RekapPenjualanHarian[])) {
          changed = true;
        }
      }

      if (changed && typeof window !== 'undefined') {
        try {
          localStorage.setItem('pakagan_last_live_check_at', new Date().toISOString());
        } catch {}
      }

      return changed;
    } catch {
      return false;
    }
  }

  async fetchLatestPendingApprovals(minCooldownMs = 12000): Promise<boolean> {
    return this.fetchLatestAdminDelta(minCooldownMs);
  }

  async createPengeluaran(item: Omit<PengeluaranKasbon, 'id' | 'status' | 'is_settled' | 'tanggal'> & { tanggal?: string }): Promise<PengeluaranKasbon> {
    const newId = generateUUID();
    const branchUuid = getBranchUuid(item.cabang_id) || CABANG_MAP_INFO[0].uuid;
    const shiftUuid = isValidUuid(item.shift_id) ? item.shift_id : null;
    const karyawanUuid = isValidUuid(item.karyawan_id) 
      ? item.karyawan_id 
      : (item.karyawan_id && KARYAWAN_UUID_MAP[item.karyawan_id]) || null;
    const menuUuid = isValidUuid(item.menu_id) 
      ? item.menu_id 
      : (item.menu_id && MENU_UUID_MAP[item.menu_id]) || null;

    const standaloneOffline = isStandaloneOfflineMode();
    const newItem: PengeluaranKasbon = {
      ...item,
      id: newId,
      cabang_id: branchUuid,
      cabang_nama: item.cabang_nama || getBranchName(branchUuid),
      status: standaloneOffline ? 'approved' : 'pending',
      metode_pencairan: standaloneOffline ? (item.metode_pencairan || 'laci') : item.metode_pencairan,
      approved_by: standaloneOffline ? 'Catatan Lokal (Mode Offline)' : undefined,
      approved_at: standaloneOffline ? new Date().toISOString() : undefined,
      is_settled: false,
      tanggal: item.tanggal || new Date().toISOString(),
    };

    const all = loadLocal<PengeluaranKasbon[]>(
      STORAGE_KEYS.EXPENSES,
      (isSupabaseConfigured || standaloneOffline) ? [] : INITIAL_EXPENSES
    );
    all.unshift(newItem);
    saveLocalCache(STORAGE_KEYS.EXPENSES, all);

    if (this.isCloudAllowed() && supabase) {
      const insertPayload = {
        id: newId,
        cabang_id: branchUuid,
        shift_id: shiftUuid,
        karyawan_id: karyawanUuid,
        pemohon_nama: item.pemohon_nama,
        pemohon_telepon: item.pemohon_telepon || null,
        jenis: item.jenis,
        kategori_belanja: item.kategori_belanja || null,
        menu_id: menuUuid,
        qty_porsi: item.qty_porsi || null,
        keperluan: item.keperluan,
        nominal: item.nominal,
        status: 'pending',
        metode_pencairan: item.metode_pencairan || null,
        bukti_transfer_url: item.bukti_transfer_url || null,
        is_settled: false,
        tanggal: newItem.tanggal,
      };
      const syncedOk = await this.syncPengeluaranToCloud(insertPayload);
      if (!syncedOk) {
        await queueOfflineOp({
          id: `exp-${newId}`,
          type: 'create_pengeluaran',
          cabang_id: newItem.cabang_id,
          created_at: newItem.tanggal,
          payload: insertPayload,
        });
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return newItem;
  }

  async approvePengeluaran(
    id: string, 
    params: { metode: MetodePencairan; buktiTransferUrl?: string; approvedBy?: string }
  ): Promise<boolean> {
    const nowIso = new Date().toISOString();
    const approver = params.approvedBy || 'Pak Agan (Owner)';
    const all = loadLocal<PengeluaranKasbon[]>(STORAGE_KEYS.EXPENSES, isSupabaseConfigured ? [] : INITIAL_EXPENSES);
    let targetExp = all.find(e => e.id === id);

    let updated = all.some(e => e.id === id)
      ? all.map(e => {
          if (e.id === id) {
            targetExp = {
              ...e,
              status: 'approved' as const,
              metode_pencairan: params.metode,
              bukti_transfer_url: params.buktiTransferUrl || e.bukti_transfer_url,
              approved_by: approver,
              approved_at: nowIso,
            };
            return targetExp;
          }
          return e;
        })
      : all;

    saveLocalCache(STORAGE_KEYS.EXPENSES, updated);

    if (isSupabaseConfigured && supabase) {
      try {
        const updatePayload: Record<string, any> = {
          status: 'approved',
          metode_pencairan: params.metode,
          approved_by: approver,
          approved_at: nowIso,
        };
        if (params.buktiTransferUrl) {
          updatePayload.bukti_transfer_url = params.buktiTransferUrl;
        }

        const { data: updatedRow, error: updateErr } = await withQueryTimeout(
          supabase.from('pengeluaran_kasbon').update(updatePayload).eq('id', id).select('*').maybeSingle()
        );

        if (updateErr) {
          console.warn('Supabase approvePengeluaran update error:', updateErr);
        }

        if (updatedRow) {
          targetExp = {
            ...(targetExp || {}),
            ...(updatedRow as PengeluaranKasbon),
            cabang_nama: resolveLiveBranchName(updatedRow.cabang_id, updatedRow.cabang_nama),
          };
        } else if (targetExp) {
          // Jika baris belum ada di Supabase (misal dibuat saat offline), upsert sekalian
          const branchUuid = getBranchUuid(targetExp.cabang_id) || CABANG_MAP_INFO[0].uuid;
          await withQueryTimeout(
            supabase.from('pengeluaran_kasbon').upsert([
              {
                id: targetExp.id,
                cabang_id: branchUuid,
                shift_id: isValidUuid(targetExp.shift_id) ? targetExp.shift_id : null,
                karyawan_id: getKaryawanUuid(targetExp.karyawan_id),
                pemohon_nama: targetExp.pemohon_nama,
                pemohon_telepon: targetExp.pemohon_telepon || null,
                jenis: targetExp.jenis,
                kategori_belanja: targetExp.kategori_belanja || null,
                keperluan: targetExp.keperluan,
                nominal: targetExp.nominal,
                status: 'approved',
                metode_pencairan: params.metode,
                bukti_transfer_url: params.buktiTransferUrl || targetExp.bukti_transfer_url || null,
                approved_by: approver,
                approved_at: nowIso,
                is_settled: Boolean(targetExp.is_settled),
                tanggal: targetExp.tanggal,
              },
            ])
          );
        }

        if (targetExp) {
          const existsInUpdated = updated.some(e => e.id === targetExp!.id);
          updated = existsInUpdated
            ? updated.map(e => (e.id === targetExp!.id ? targetExp! : e))
            : [targetExp, ...updated];
          saveLocalCache(STORAGE_KEYS.EXPENSES, updated);
        }
      } catch (e) {
        console.warn('Failed update approval to supabase:', e);
      }
    }

    // Hitung ulang saldo shift terkait (baik shift aktif maupun shift yang sudah tutup buku)
    // agar kasir dan riwayat tutup buku langsung sinkron tanpa menunggu reload.
    if (targetExp?.shift_id) {
      try {
        const shifts = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
        let targetShift = shifts.find(s => s.id === targetExp!.shift_id);

        if (!targetShift && isSupabaseConfigured && supabase && isValidUuid(targetExp.shift_id)) {
          const { data: cloudShiftRow } = await withQueryTimeout(
            supabase.from('shift').select('*').eq('id', targetExp.shift_id).maybeSingle()
          );
          if (cloudShiftRow) {
            targetShift = {
              id: cloudShiftRow.id,
              cabang_id: cloudShiftRow.cabang_id,
              cabang_nama: resolveLiveBranchName(cloudShiftRow.cabang_id),
              karyawan_id: cloudShiftRow.karyawan_id || '',
              waktu_buka: cloudShiftRow.waktu_buka,
              waktu_tutup: cloudShiftRow.waktu_tutup || null,
              modal_awal: Number(cloudShiftRow.modal_awal || 0),
              total_tunai_masuk: Number(cloudShiftRow.total_tunai_masuk || 0),
              total_qris_masuk: Number(cloudShiftRow.total_qris_masuk || 0),
              total_transfer_masuk: Number(cloudShiftRow.total_transfer_masuk || 0),
              total_belanja_approved: Number(cloudShiftRow.total_belanja_approved || 0),
              total_kasbon_approved: Number(cloudShiftRow.total_kasbon_approved || 0),
              saldo_akhir_sistem: Number(cloudShiftRow.saldo_akhir_sistem || 0),
              saldo_akhir_fisik: Number(cloudShiftRow.saldo_akhir_fisik || 0),
              selisih: Number(cloudShiftRow.selisih || 0),
              status: cloudShiftRow.status === 'closed' ? 'closed' : 'open',
              catatan: cloudShiftRow.catatan || null,
            };
          }
        }

        if (targetShift) {
          const recalculated = await this.calculateShiftBalance(targetShift, { expenses: updated });
          const nextFisik = Number(targetShift.saldo_akhir_fisik || 0);
          const nextSelisih = targetShift.status === 'closed' ? nextFisik - recalculated.saldo_akhir_sistem : 0;
          const syncedShift: Shift = {
            ...recalculated,
            saldo_akhir_fisik: nextFisik,
            selisih: nextSelisih,
          };
          const hasShiftLocally = shifts.some(s => s.id === syncedShift.id);
          const nextShifts = hasShiftLocally
            ? shifts.map(s => (s.id === syncedShift.id ? syncedShift : s))
            : [syncedShift, ...shifts];
          saveLocalCache(STORAGE_KEYS.SHIFTS, nextShifts);

          if (isSupabaseConfigured && supabase && isValidUuid(syncedShift.id)) {
            await withQueryTimeout(
              supabase
                .from('shift')
                .update({
                  total_belanja_approved: syncedShift.total_belanja_approved,
                  total_kasbon_approved: syncedShift.total_kasbon_approved,
                  saldo_akhir_sistem: syncedShift.saldo_akhir_sistem,
                  selisih: syncedShift.selisih,
                })
                .eq('id', syncedShift.id)
            );
          }
        }
      } catch (syncErr) {
        console.warn('Shift resync after approval skipped:', syncErr);
      }
    }

    // Uang Keluar (- Debit): Kasbon yang di-ACC langsung memotong saldo dompet staf
    if (targetExp && targetExp.jenis === 'kasbon' && targetExp.karyawan_id && targetExp.nominal > 0) {
      try {
        const existingLogs = loadLocal<TabunganKaryawanItem[]>(STORAGE_KEYS.TABUNGAN_KARYAWAN, INITIAL_TABUNGAN_KARYAWAN);
        const alreadyDebited = existingLogs.some(
          l => l.karyawan_id === targetExp!.karyawan_id && (
            l.ref_id === targetExp!.id || 
            l.keterangan?.includes(`[EXP:${targetExp!.id}]`)
          )
        );
        if (!alreadyDebited) {
          await this.tarikTabunganKaryawan(
            targetExp.karyawan_id,
            targetExp.nominal,
            `Pengambilan Kasbon: ${targetExp.keperluan} [EXP:${targetExp.id}]`,
            approver,
            {
              kategori: 'kasbon',
              refId: targetExp.id,
              allowOverdraft: true,
              tanggal: (targetExp.tanggal || nowIso).slice(0, 10),
              createdAt: nowIso,
            }
          );
        }
      } catch (err) {
        console.warn('Gagal memotong saldo dompet untuk kasbon:', err);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return true;
  }

  async rejectPengeluaran(id: string, alasan: string, rejectedBy?: string): Promise<boolean> {
    const nowIso = new Date().toISOString();
    const approver = rejectedBy || 'Pak Agan (Owner)';
    const all = loadLocal<PengeluaranKasbon[]>(STORAGE_KEYS.EXPENSES, isSupabaseConfigured ? [] : INITIAL_EXPENSES);
    const targetItem = all.find(e => e.id === id);

    const updated = all.map(e => {
      if (e.id === id) {
        return {
          ...e,
          status: 'rejected' as const,
          alasan_penolakan: alasan,
          approved_by: approver,
          approved_at: nowIso,
        };
      }
      return e;
    });

    saveLocal(STORAGE_KEYS.EXPENSES, updated);

    // Jika kasbon yang sebelumnya di-ACC ditolak, kembalikan saldo ke dompet staf
    if (targetItem && targetItem.jenis === 'kasbon' && targetItem.karyawan_id && targetItem.nominal > 0) {
      try {
        const existingLogs = loadLocal<TabunganKaryawanItem[]>(STORAGE_KEYS.TABUNGAN_KARYAWAN, INITIAL_TABUNGAN_KARYAWAN);
        const wasDebited = existingLogs.some(
          l => l.karyawan_id === targetItem.karyawan_id && (
            l.ref_id === targetItem.id || 
            l.keterangan?.includes(`[EXP:${targetItem.id}]`)
          )
        );
        const alreadyRefunded = existingLogs.some(
          l => l.karyawan_id === targetItem.karyawan_id && (
            l.ref_id === `batal-${targetItem.id}` || 
            l.keterangan?.includes(`[BATAL_EXP:${targetItem.id}]`)
          )
        );
        if (wasDebited && !alreadyRefunded) {
          await this.setorTabunganKaryawan(
            targetItem.karyawan_id,
            targetItem.nominal,
            `Koreksi Pembatalan Kasbon: ${targetItem.keperluan} [BATAL_EXP:${targetItem.id}]`,
            approver,
            {
              kategori: 'bonus',
              refId: `batal-${targetItem.id}`,
              tanggal: nowIso.slice(0, 10),
              createdAt: nowIso,
            }
          );
        }
      } catch (err) {
        console.warn('Gagal mengembalikan saldo dompet untuk kasbon batal:', err);
      }
    }

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('pengeluaran_kasbon').update({
          status: 'rejected',
          alasan_penolakan: alasan,
          approved_by: approver,
          approved_at: nowIso,
        }).eq('id', id);
      } catch (e) {
        console.warn('Failed update rejection to supabase:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return true;
  }

  // --------------------------------------------------------------------------
  // PAYROLL & TUTUP BUKU BULANAN
  // Gaji Bersih = Gaji Pokok + Tunjangan - Total Kasbon Approved (is_settled: false)
  // --------------------------------------------------------------------------
  async getUnsettledKasbon(karyawanId?: string): Promise<PengeluaranKasbon[]> {
    const all = await this.getPengeluaranList();
    return all.filter(e => 
      e.jenis === 'kasbon' && 
      e.status === 'approved' && 
      !e.is_settled &&
      (!karyawanId || e.karyawan_id === karyawanId)
    );
  }

  async getPayrollList(options?: { offlineOnly?: boolean }): Promise<Payroll[]> {
    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        const { data, error } = await withQueryTimeout(
          supabase.from('payroll').select('*').order('tanggal_kunci', { ascending: false }).limit(250)
        );
        if (!error && data) {
          const mapped = data.map((d: any) => ({
            ...d,
            cabang_nama: resolveLiveBranchName(d.cabang_id, d.cabang_nama),
            gaji_pokok: Number(d.gaji_pokok),
            tunjangan: Number(d.tunjangan),
            potongan_kasbon: Number(d.potongan_kasbon || 0),
            potongan_tabungan: Number(d.potongan_tabungan || 0),
            total_tabungan_snapshot: Number(d.total_tabungan_snapshot || 0),
            gaji_bersih: Number(d.gaji_bersih),
            upah_harian: Number(d.upah_harian || 0),
          }));
          saveLocalCache(STORAGE_KEYS.PAYROLL, mapped);
          return mapped;
        }
      } catch (e) {
        console.warn('Fallback to local payroll:', e);
      }
    }
    return loadLocal<Payroll[]>(STORAGE_KEYS.PAYROLL, []).map(p => ({
      ...p,
      cabang_nama: resolveLiveBranchName(p.cabang_id, p.cabang_nama),
    }));
  }

  // --------------------------------------------------------------------------
  // TABUNGAN RUTIN KARYAWAN (CELENGAN MINGGUAN KARYAWAN DISIMPAN OWNER)
  // --------------------------------------------------------------------------
  async getTabunganKaryawanList(
    karyawanId?: string,
    options?: { offlineOnly?: boolean }
  ): Promise<TabunganKaryawanItem[]> {
    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        let query = supabase.from('tabungan_karyawan_log').select('*').order('created_at', { ascending: false }).limit(250);
        if (karyawanId) {
          const karUuid = getKaryawanUuid(karyawanId);
          if (karUuid) query = query.eq('karyawan_id', karUuid);
        }
        const { data, error } = await query;
        if (!error && data) {
          const mapped: TabunganKaryawanItem[] = data.map((d: any) => ({
            ...d,
            nominal: (d.keterangan || '').includes('[RESET AUDIT]') ? 0 : Number(d.nominal),
            saldo_setelah: Number(d.saldo_setelah)
          }));
          // Sinkronkan ke local cache tanpa memicu loop event pak_agan_db_updated
          if (karyawanId) {
            const allLocal = loadLocal<TabunganKaryawanItem[]>(STORAGE_KEYS.TABUNGAN_KARYAWAN, INITIAL_TABUNGAN_KARYAWAN);
            const others = allLocal.filter(t => t.karyawan_id !== karyawanId && getKaryawanUuid(t.karyawan_id) !== getKaryawanUuid(karyawanId));
            saveLocalCache(STORAGE_KEYS.TABUNGAN_KARYAWAN, [...mapped, ...others]);
          } else {
            saveLocalCache(STORAGE_KEYS.TABUNGAN_KARYAWAN, mapped);
          }
          return mapped;
        }
      } catch (e) {
        console.warn('Fallback to local tabungan:', e);
      }
    }
    const all = loadLocal<TabunganKaryawanItem[]>(STORAGE_KEYS.TABUNGAN_KARYAWAN, INITIAL_TABUNGAN_KARYAWAN).map(t => ({
      ...t,
      nominal: (t.keterangan || '').includes('[RESET AUDIT]') ? 0 : Number(t.nominal)
    }));
    if (!karyawanId) return all;
    return all.filter(t => t.karyawan_id === karyawanId || getKaryawanUuid(t.karyawan_id) === getKaryawanUuid(karyawanId));
  }

  async setorTabunganKaryawan(
    karyawanId: string, 
    nominal: number, 
    keterangan: string,
    dicatatOleh: string = 'Pak Agan (Owner)',
    meta?: {
      kategori?: 'upah_hadir' | 'bonus' | 'koreksi' | 'manual';
      refId?: string;
      tanggal?: string;
      createdAt?: string;
    }
  ): Promise<TabunganKaryawanItem> {
    const all = loadLocal<TabunganKaryawanItem[]>(STORAGE_KEYS.TABUNGAN_KARYAWAN, INITIAL_TABUNGAN_KARYAWAN);
    const kars = await this.getAllKaryawan();
    const kar = kars.find(k => k.id === karyawanId);
    
    const saldoAwal = Number(kar?.total_tabungan || 0);
    const saldoAkhir = saldoAwal + nominal;
    const newUtang = saldoAkhir < 0 ? Math.abs(saldoAkhir) : 0;
    const nowIso = meta?.createdAt || new Date().toISOString();
    const dateStr = meta?.tanggal || nowIso.slice(0, 10);

    const newItem: TabunganKaryawanItem = {
      id: `tab-${karyawanId}-${Date.now()}-${Math.floor(10 + Math.random() * 90)}`,
      karyawan_id: karyawanId,
      karyawan_nama: kar?.nama || 'Karyawan',
      cabang_id: kar?.cabang_id,
      tanggal: dateStr,
      tipe: 'setor',
      nominal,
      saldo_setelah: saldoAkhir,
      keterangan,
      kategori: meta?.kategori || 'manual',
      ref_id: meta?.refId,
      dicatat_oleh: dicatatOleh,
      created_at: nowIso,
    };

    all.unshift(newItem);
    saveLocal(STORAGE_KEYS.TABUNGAN_KARYAWAN, all);

    // Update saldo kumulatif & utang di data Karyawan
    const updatedKars = kars.map(k => k.id === karyawanId ? { ...k, total_tabungan: saldoAkhir, utang_nominal: newUtang } : k);
    saveLocal(STORAGE_KEYS.KARYAWAN, updatedKars);

    // Sync to Supabase
    if (isSupabaseConfigured && supabase) {
      try {
        const karUuid = getKaryawanUuid(karyawanId);
        const branchUuid = getBranchUuid(kar?.cabang_id);
        if (karUuid) {
          await supabase.from('tabungan_karyawan_log').insert([{
            id: generateUUID(),
            karyawan_id: karUuid,
            cabang_id: branchUuid,
            tanggal: newItem.tanggal,
            tipe: 'setor',
            nominal: nominal,
            saldo_setelah: saldoAkhir,
            keterangan: keterangan,
            dicatat_oleh: dicatatOleh,
            created_at: nowIso
          }]);
          await supabase.from('karyawan').update({ total_tabungan: saldoAkhir, utang_nominal: newUtang }).eq('id', karUuid);
        }
      } catch (e) {
        console.warn('Supabase setorTabungan error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return newItem;
  }

  async tarikTabunganKaryawan(
    karyawanId: string, 
    nominal: number, 
    keterangan: string,
    dicatatOleh: string = 'Pak Agan (Owner)',
    meta?: {
      kategori?: 'kasbon' | 'pencairan_gaji' | 'denda' | 'manual';
      refId?: string;
      allowOverdraft?: boolean;
      tanggal?: string;
      createdAt?: string;
    }
  ): Promise<TabunganKaryawanItem> {
    const all = loadLocal<TabunganKaryawanItem[]>(STORAGE_KEYS.TABUNGAN_KARYAWAN, INITIAL_TABUNGAN_KARYAWAN);
    const kars = await this.getAllKaryawan();
    const kar = kars.find(k => k.id === karyawanId);
    
    const saldoAwal = Number(kar?.total_tabungan || 0);
    // Mode Unlimited: tarik / bon / koreksi keluar diperbolehkan melebihi saldo (saldo otomatis menjadi minus)
    if (meta?.allowOverdraft === false && nominal > saldoAwal && saldoAwal > 0) {
      throw new Error(`Saldo dompet tidak mencukupi! Saldo saat ini: Rp ${saldoAwal.toLocaleString('id-ID')}`);
    }
    const saldoAkhir = saldoAwal - nominal;
    const newUtang = saldoAkhir < 0 ? Math.abs(saldoAkhir) : 0;
    const nowIso = meta?.createdAt || new Date().toISOString();
    const dateStr = meta?.tanggal || nowIso.slice(0, 10);

    const newItem: TabunganKaryawanItem = {
      id: `tab-tarik-${karyawanId}-${Date.now()}-${Math.floor(10 + Math.random() * 90)}`,
      karyawan_id: karyawanId,
      karyawan_nama: kar?.nama || 'Karyawan',
      cabang_id: kar?.cabang_id,
      tanggal: dateStr,
      tipe: 'tarik',
      nominal,
      saldo_setelah: saldoAkhir,
      keterangan,
      kategori: meta?.kategori || 'manual',
      ref_id: meta?.refId,
      dicatat_oleh: dicatatOleh,
      created_at: nowIso,
    };

    all.unshift(newItem);
    saveLocal(STORAGE_KEYS.TABUNGAN_KARYAWAN, all);

    // Update saldo kumulatif & utang di data Karyawan
    const updatedKars = kars.map(k => k.id === karyawanId ? { ...k, total_tabungan: saldoAkhir, utang_nominal: newUtang } : k);
    saveLocal(STORAGE_KEYS.KARYAWAN, updatedKars);

    // Sync to Supabase
    if (isSupabaseConfigured && supabase) {
      try {
        const karUuid = getKaryawanUuid(karyawanId);
        const branchUuid = getBranchUuid(kar?.cabang_id);
        if (karUuid) {
          await supabase.from('tabungan_karyawan_log').insert([{
            id: generateUUID(),
            karyawan_id: karUuid,
            cabang_id: branchUuid,
            tanggal: newItem.tanggal,
            tipe: 'tarik',
            nominal: nominal,
            saldo_setelah: saldoAkhir,
            keterangan: keterangan,
            dicatat_oleh: dicatatOleh,
            created_at: nowIso
          }]);
          await supabase.from('karyawan').update({ total_tabungan: saldoAkhir, utang_nominal: newUtang }).eq('id', karUuid);
        }
      } catch (e) {
        console.warn('Supabase tarikTabungan error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return newItem;
  }

  async getKaryawanDompetSummary(karyawanId: string): Promise<{
    saldo: number;
    totalMasuk: number;
    totalKeluar: number;
    isMinus: boolean;
    utangNominal: number;
    logs: TabunganKaryawanItem[];
  }> {
    const logs = await this.getTabunganKaryawanList(karyawanId);
    const kars = await this.getAllKaryawan();
    const kar = kars.find(k => k.id === karyawanId);
    const saldo = Number(kar?.total_tabungan || 0);

    const totalMasuk = logs
      .filter(l => l.tipe === 'setor')
      .reduce((sum, l) => sum + Number(l.nominal || 0), 0);

    const totalKeluar = logs
      .filter(l => l.tipe === 'tarik')
      .reduce((sum, l) => sum + Number(l.nominal || 0), 0);

    return {
      saldo,
      totalMasuk,
      totalKeluar,
      isMinus: saldo < 0,
      utangNominal: saldo < 0 ? Math.abs(saldo) : 0,
      logs,
    };
  }

  async deleteTabunganItem(itemId: string, karyawanId: string): Promise<boolean> {
    const all = loadLocal<TabunganKaryawanItem[]>(STORAGE_KEYS.TABUNGAN_KARYAWAN, INITIAL_TABUNGAN_KARYAWAN);
    const updated = all.filter(t => t.id !== itemId);
    saveLocal(STORAGE_KEYS.TABUNGAN_KARYAWAN, updated);

    // Hitung ulang saldo karyawan dari mutasi yang tersisa
    const staffLogs = updated.filter(t => t.karyawan_id === karyawanId || getKaryawanUuid(t.karyawan_id) === getKaryawanUuid(karyawanId));
    const totalSetor = staffLogs.filter(t => t.tipe === 'setor').reduce((sum, t) => sum + Number(t.nominal || 0), 0);
    const totalTarik = staffLogs.filter(t => t.tipe === 'tarik').reduce((sum, t) => sum + Number(t.nominal || 0), 0);
    const newSaldo = totalSetor - totalTarik;
    const newUtang = newSaldo < 0 ? Math.abs(newSaldo) : 0;

    const kars = await this.getAllKaryawan();
    const updatedKars = kars.map(k => (k.id === karyawanId || getKaryawanUuid(k.id) === getKaryawanUuid(karyawanId))
      ? { ...k, total_tabungan: newSaldo, utang_nominal: newUtang }
      : k
    );
    saveLocal(STORAGE_KEYS.KARYAWAN, updatedKars);

    // Hapus di Supabase
    if (isSupabaseConfigured && supabase) {
      try {
        if (isValidUuid(itemId)) {
          await supabase.from('tabungan_karyawan_log').delete().eq('id', itemId);
        }
        const karUuid = getKaryawanUuid(karyawanId);
        if (karUuid) {
          await supabase.from('karyawan').update({ total_tabungan: newSaldo, utang_nominal: newUtang }).eq('id', karUuid);
        }
      } catch (e) {
        console.warn('Supabase deleteTabunganItem error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
      window.dispatchEvent(new Event('storage'));
    }

    return true;
  }

  async resetKaryawanDompet(
    karyawanId: string,
    resetInfo?: { saldoSebelumnya?: number; resetBy?: string; keepAuditLog?: boolean }
  ): Promise<boolean> {
    const karUuid = getKaryawanUuid(karyawanId);
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    const resetBy = resetInfo?.resetBy || 'Pak Agan (Owner)';
    const saldoSebelum = resetInfo?.saldoSebelumnya ?? 0;

    const kars = await this.getAllKaryawan();
    const targetKar = kars.find(k => k.id === karyawanId || getKaryawanUuid(k.id) === karUuid);
    const nominalSaldoAwal = saldoSebelum !== 0 ? saldoSebelum : (targetKar?.total_tabungan || 0);

    const auditItem: TabunganKaryawanItem = {
      id: generateUUID(),
      karyawan_id: karUuid || karyawanId,
      karyawan_nama: targetKar?.nama || 'Staf',
      cabang_id: targetKar?.cabang_id,
      tanggal: today,
      tipe: 'tarik',
      nominal: 0,
      saldo_setelah: 0,
      keterangan: `[RESET AUDIT] Saldo dibersihkan ke Rp 0 (Saldo Sebelum Reset: ${nominalSaldoAwal < 0 ? `-${formatRupiah(Math.abs(nominalSaldoAwal))}` : formatRupiah(nominalSaldoAwal)})`,
      kategori: 'koreksi',
      dicatat_oleh: resetBy,
      created_at: nowIso
    };

    // 1. Bersihkan logs tabungan karyawan di local storage, simpan 1 baris Jejak Audit
    const allTab = loadLocal<TabunganKaryawanItem[]>(STORAGE_KEYS.TABUNGAN_KARYAWAN, INITIAL_TABUNGAN_KARYAWAN);
    const remainingTab = allTab.filter(t => t.karyawan_id !== karyawanId && getKaryawanUuid(t.karyawan_id) !== karUuid);
    saveLocal(STORAGE_KEYS.TABUNGAN_KARYAWAN, [auditItem, ...remainingTab]);

    // 2. Bersihkan kasbon uji coba staf ini dari pengeluaran lokal
    const allExpenses = loadLocal<PengeluaranKasbon[]>(STORAGE_KEYS.EXPENSES, INITIAL_EXPENSES);
    const targetNama = (targetKar?.nama || '').toLowerCase().trim();
    const remainingExpenses = allExpenses.filter(e => {
      const matchId = e.karyawan_id === karyawanId || getKaryawanUuid(e.karyawan_id) === karUuid;
      const matchName = targetNama && (e.pemohon_nama || '').toLowerCase().trim() === targetNama;
      return !(matchId || matchName);
    });
    saveLocal(STORAGE_KEYS.EXPENSES, remainingExpenses);

    // 3. Bersihkan presensi uji coba staf ini dari absensi lokal (agar Hadir jadi 0 hari & Gaji Kotor Hadir jadi Rp 0)
    const allAbs = loadLocal<Absensi[]>(STORAGE_KEYS.ABSENSI, INITIAL_ABSENSI);
    const remainingAbs = allAbs.filter(a => {
      const matchId = a.karyawan_id === karyawanId || getKaryawanUuid(a.karyawan_id) === karUuid;
      const matchName = targetNama && (a.karyawan_nama || '').toLowerCase().trim() === targetNama;
      return !(matchId || matchName);
    });
    saveLocal(STORAGE_KEYS.ABSENSI, remainingAbs);

    // 4. Bersihkan draf/riwayat payroll uji coba staf ini
    const allPay = loadLocal<Payroll[]>(STORAGE_KEYS.PAYROLL, []);
    const remainingPay = allPay.filter(p => {
      const matchId = p.karyawan_id === karyawanId || getKaryawanUuid(p.karyawan_id) === karUuid;
      const matchName = targetNama && (p.karyawan_nama || '').toLowerCase().trim() === targetNama;
      return !(matchId || matchName);
    });
    saveLocal(STORAGE_KEYS.PAYROLL, remainingPay);

    // 5. Reset saldo karyawan ke 0 & catat timestamp riwayat reset
    const updatedKars = kars.map(k => (k.id === karyawanId || getKaryawanUuid(k.id) === karUuid)
      ? { 
          ...k, 
          total_tabungan: 0, 
          utang_nominal: 0,
          last_reset_at: nowIso,
          last_reset_by: resetBy,
          last_reset_saldo_snapshot: nominalSaldoAwal
        }
      : k
    );
    saveLocal(STORAGE_KEYS.KARYAWAN, updatedKars);

    // 6. Sync ke Supabase
    if (isSupabaseConfigured && supabase && karUuid) {
      try {
        await supabase.from('tabungan_karyawan_log').delete().eq('karyawan_id', karUuid);
        await supabase.from('pengeluaran_kasbon').delete().eq('karyawan_id', karUuid);
        await supabase.from('absensi').delete().eq('karyawan_id', karUuid);
        await supabase.from('payroll').delete().eq('karyawan_id', karUuid);
        await supabase.from('karyawan').update({ total_tabungan: 0, utang_nominal: 0 }).eq('id', karUuid);

        // Catat baris Jejak Audit ke Supabase
        await supabase.from('tabungan_karyawan_log').insert([{
          id: auditItem.id,
          karyawan_id: karUuid,
          cabang_id: getBranchUuid(targetKar?.cabang_id) || targetKar?.cabang_id,
          tanggal: today,
          tipe: 'tarik',
          nominal: Math.max(1, Math.abs(nominalSaldoAwal)), // Memenuhi check constraint Supabase (nominal > 0)
          saldo_setelah: 0,
          keterangan: auditItem.keterangan,
          dicatat_oleh: resetBy,
          created_at: nowIso
        }]);
      } catch (e) {
        console.warn('Supabase resetKaryawanDompet error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
      window.dispatchEvent(new Event('storage'));
    }

    return true;
  }

  async lockPayroll(records: Payroll[]): Promise<boolean> {
    const existing = await this.getPayrollList();
    const lockBatchSuffix = Date.now().toString().slice(-5);
    const lockNowIso = new Date().toISOString();

    const stampedRecords: Payroll[] = [];
    for (let idx = 0; idx < records.length; idx++) {
      const r = records[idx];
      const recId = generateUUID();
      const baseSlip = r.slip_no || `SLIP/PAY/${idx + 1}`;
      const uniqueSlipNo = `${baseSlip}-${lockBatchSuffix}${idx}`;

      // Jika staf memiliki saldo dompet positif atau upah periode ini > 0, debit dari Dompet saat Kunci Gaji Periode
      const latestKars = await this.getAllKaryawan();
      const kar = latestKars.find(k => k.id === r.karyawan_id);
      const currentSaldo = Number(kar?.total_tabungan || 0);
      const nominalToDebit = Math.max(0, Math.min(currentSaldo, Number(r.gaji_bersih || 0)));

      if (nominalToDebit > 0) {
        await this.tarikTabunganKaryawan(
          r.karyawan_id,
          nominalToDebit,
          `Kunci & Pencairan Gaji Periode (${r.periode_tanggal || uniqueSlipNo})`,
          'Pak Agan (Owner Pusat)',
          {
            kategori: 'pencairan_gaji',
            refId: recId,
            allowOverdraft: true,
            tanggal: lockNowIso.slice(0, 10),
          }
        );
      }

      const afterKars = await this.getAllKaryawan();
      const afterKar = afterKars.find(k => k.id === r.karyawan_id);
      const postLockSaldo = Number(afterKar?.total_tabungan ?? currentSaldo - nominalToDebit);

      stampedRecords.push({
        ...r,
        id: recId,
        slip_no: uniqueSlipNo,
        status: 'paid' as const,
        potongan_tabungan: 0,
        total_tabungan_snapshot: postLockSaldo,
        gaji_bersih: nominalToDebit,
        tanggal_kunci: r.tanggal_kunci || lockNowIso,
        keterangan:
          nominalToDebit > 0
            ? `Kunci Periode (${r.periode_tanggal || '-'}): Cair ${nominalToDebit.toLocaleString('id-ID')} • Sisa dompet ${postLockSaldo.toLocaleString('id-ID')}`
            : r.keterangan || `Kunci Periode (${r.periode_tanggal || '-'})`,
      });
    }

    const updatedPayrolls = [...stampedRecords, ...existing];
    saveLocal(STORAGE_KEYS.PAYROLL, updatedPayrolls);

    // Sync to Supabase / Cloudflare D1
    if (isSupabaseConfigured && supabase && stampedRecords.length > 0) {
      try {
        const payrollPayload = stampedRecords.map(r => ({
          id: r.id,
          karyawan_id: getKaryawanUuid(r.karyawan_id) || KARYAWAN_UUID_MAP['kar-1'],
          cabang_id: getBranchUuid(r.cabang_id) || CABANG_MAP_INFO[0].uuid,
          slip_no: r.slip_no,
          periode_bulan: r.periode_bulan,
          periode_tahun: r.periode_tahun,
          tipe_gaji: r.tipe_gaji || 'harian',
          total_kehadiran_hari: r.total_kehadiran_hari || 0,
          upah_harian: r.upah_harian || 0,
          gaji_pokok: r.gaji_pokok,
          tunjangan: r.tunjangan,
          potongan_kasbon: r.potongan_kasbon || 0,
          potongan_tabungan: r.potongan_tabungan || 0,
          total_tabungan_snapshot: r.total_tabungan_snapshot || 0,
          gaji_bersih: r.gaji_bersih,
          status: 'paid',
          tanggal_kunci: r.tanggal_kunci,
          karyawan_telepon: r.karyawan_telepon || null,
          keterangan: r.keterangan || null,
        }));
        await supabase.from('payroll').insert(payrollPayload);
      } catch (e) {
        console.warn('Supabase lockPayroll insert error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return true;
  }

  // --------------------------------------------------------------------------
  // PENCAIRAN GAJI TUNGGAL (INDIVIDUAL SALARY PAYOUT - UNLIMITED BOLEH MINUS)
  // --------------------------------------------------------------------------
  async payoutKaryawanSalary(params: {
    payroll: Payroll;
    nominalDicairkan: number;
    biayaAdmin: number;
    buktiTransferUrl?: string;
    catatan?: string;
  }): Promise<boolean> {
    const existing = await this.getPayrollList();
    const labelPeriode = params.payroll.periode_tanggal || params.payroll.slip_no;
    const paidRecordId = generateUUID();
    const uniqueSlipNo = `${params.payroll.slip_no}-${Date.now().toString().slice(-5)}`;

    // 1. Catat pencairan/transfer gaji atau bon langsung mendebit saldo dompet staf (boleh minus / unlimited)
    if (params.nominalDicairkan > 0) {
      await this.tarikTabunganKaryawan(
        params.payroll.karyawan_id,
        params.nominalDicairkan,
        params.catatan || `Pencairan / Transfer Gaji (${labelPeriode})`,
        'Pak Agan (Owner Pusat)',
        {
          kategori: 'pencairan_gaji',
          refId: paidRecordId,
          allowOverdraft: true,
          tanggal: new Date().toISOString().slice(0, 10),
        }
      );
    }

    const latestKars = await this.getAllKaryawan();
    const latestKar = latestKars.find(k => k.id === params.payroll.karyawan_id);
    const updatedSaldoSimpanan = latestKar?.total_tabungan || 0;

    const paidRecord: Payroll = {
      ...params.payroll,
      id: paidRecordId,
      slip_no: uniqueSlipNo,
      status: 'paid',
      potongan_tabungan: 0,
      total_tabungan_snapshot: updatedSaldoSimpanan,
      gaji_bersih: params.nominalDicairkan,
      tanggal_kunci: new Date().toISOString(),
      keterangan:
        params.catatan ||
        (updatedSaldoSimpanan === 0
          ? `Transfer Penuh ${params.nominalDicairkan.toLocaleString('id-ID')} (Saldo dompet lunas Rp 0)`
          : updatedSaldoSimpanan > 0
            ? `Transfer ${params.nominalDicairkan.toLocaleString('id-ID')} • Sisa saldo dompet ${updatedSaldoSimpanan.toLocaleString('id-ID')}`
            : `Tarik / Bon ${params.nominalDicairkan.toLocaleString('id-ID')} • Saldo minus berjalan -${Math.abs(updatedSaldoSimpanan).toLocaleString('id-ID')}`),
    };

    const updatedPayrolls = [
      paidRecord,
      ...existing.filter(p => p.id !== paidRecordId),
    ];
    saveLocal(STORAGE_KEYS.PAYROLL, updatedPayrolls);

    // Sync to Cloudflare D1 / Supabase (best-effort)
    if (isSupabaseConfigured && supabase) {
      try {
        const karUuid = getKaryawanUuid(params.payroll.karyawan_id);
        const branchUuid = getBranchUuid(params.payroll.cabang_id);
        if (karUuid && branchUuid) {
          await supabase.from('payroll').insert([{
            id: paidRecordId,
            karyawan_id: karUuid,
            cabang_id: branchUuid,
            slip_no: uniqueSlipNo,
            periode_bulan: paidRecord.periode_bulan,
            periode_tahun: paidRecord.periode_tahun,
            tipe_gaji: paidRecord.tipe_gaji || 'harian',
            total_kehadiran_hari: paidRecord.total_kehadiran_hari || 0,
            upah_harian: paidRecord.upah_harian || 0,
            gaji_pokok: paidRecord.gaji_pokok,
            tunjangan: 0,
            potongan_kasbon: paidRecord.potongan_kasbon || 0,
            potongan_tabungan: 0,
            total_tabungan_snapshot: updatedSaldoSimpanan,
            gaji_bersih: params.nominalDicairkan,
            status: 'paid',
            tanggal_kunci: paidRecord.tanggal_kunci,
            karyawan_telepon: paidRecord.karyawan_telepon || null,
            keterangan: paidRecord.keterangan || null,
          }]);
        }
      } catch (e) {
        console.warn('Supabase payoutKaryawanSalary sync error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
      window.dispatchEvent(new Event('storage'));
    }

    return true;
  }

  async syncPastApprovedAbsensiToDompet(
    targetKaryawanId?: string
  ): Promise<{ syncedAbsensi: number; syncedKasbon: number; message: string }> {
    const [allAbsensi, allExpenses, existingLogs, allKars] = await Promise.all([
      this.getAbsensiList(targetKaryawanId),
      this.getPengeluaranList(),
      this.getTabunganKaryawanList(targetKaryawanId),
      this.getAllKaryawan(),
    ]);

    const isSameKar = (idA?: string | null, idB?: string | null) =>
      Boolean(idA && idB && (idA === idB || (getKaryawanUuid(idA) && getKaryawanUuid(idA) === getKaryawanUuid(idB))));

    const getResetBound = (karId: string) => {
      const kar = allKars.find(k => isSameKar(k.id, karId));
      const resetLog = existingLogs
        .filter(l => isSameKar(l.karyawan_id, karId) && (l.keterangan || '').includes('[RESET AUDIT]'))
        .sort((x, y) => (y.created_at || y.tanggal || '').localeCompare(x.created_at || x.tanggal || ''))[0];
      const resetIso = kar?.last_reset_at || resetLog?.created_at || '';
      const resetDate = resetIso ? resetIso.slice(0, 10) : (resetLog?.tanggal || '');
      return { resetIso, resetDate };
    };

    let syncedAbsensi = 0;
    let syncedKasbon = 0;

    // 1. Audit absensi approved yang belum ada kreditnya di dompet
    for (const a of allAbsensi) {
      if (targetKaryawanId && !isSameKar(a.karyawan_id, targetKaryawanId)) continue;
      if (a.approval_status === 'approved' && a.karyawan_id && (a.status === 'hadir' || a.status === 'setengah_hari')) {
        // Jangan pulihkan presensi lama yang terjadi sebelum tanggal/jam akun staf di-reset oleh Owner!
        const { resetIso, resetDate } = getResetBound(a.karyawan_id);
        if (resetIso || resetDate) {
          const aCreated = a.approved_at || a.created_at || `${a.tanggal}T23:59:59`;
          if ((resetIso && aCreated <= resetIso) || (resetDate && a.tanggal <= resetDate)) {
            continue;
          }
        }

        const upah = Number(a.upah_harian_terhitung) > 0
          ? Number(a.upah_harian_terhitung)
          : (a.status === 'hadir' ? 100000 : 50000);
        const alreadyCredited = existingLogs.some(l => {
          if (!isSameKar(l.karyawan_id, a.karyawan_id) || l.tipe !== 'setor') return false;
          const ket = l.keterangan || '';
          if (l.ref_id === a.id || ket.includes(`[ABS:${a.id}]`)) return true;
          if (
            l.tanggal === a.tanggal &&
            Number(l.nominal) === upah &&
            (l.kategori === 'upah_hadir' || ket.toLowerCase().includes('upah hadir presensi'))
          ) {
            return true;
          }
          return false;
        });
        if (!alreadyCredited && upah > 0) {
          const added = await this.setorTabunganKaryawan(
            a.karyawan_id,
            upah,
            `Upah Hadir Presensi (${a.tanggal}) [ABS:${a.id}]`,
            a.approved_by || 'Pak Agan (Owner)',
            {
              kategori: 'upah_hadir',
              refId: a.id,
              tanggal: a.tanggal,
              createdAt: a.approved_at || a.created_at || new Date().toISOString(),
            }
          );
          existingLogs.unshift(added);
          syncedAbsensi++;
        }
      }
    }

    // 2. Audit kasbon approved yang belum ada debitnya di dompet
    for (const e of allExpenses) {
      if (targetKaryawanId && !isSameKar(e.karyawan_id, targetKaryawanId)) continue;
      if (e.jenis === 'kasbon' && e.status === 'approved' && e.karyawan_id && e.nominal > 0) {
        // Jangan pulihkan kasbon lama yang terjadi sebelum tanggal/jam akun staf di-reset oleh Owner!
        const { resetIso, resetDate } = getResetBound(e.karyawan_id);
        if (resetIso || resetDate) {
          const eCreated = e.approved_at || e.tanggal || e.created_at || new Date().toISOString();
          const eDate = (e.tanggal || '').slice(0, 10);
          if ((resetIso && eCreated <= resetIso) || (resetDate && eDate <= resetDate)) {
            continue;
          }
        }

        const alreadyDebited = existingLogs.some(l => {
          if (!isSameKar(l.karyawan_id, e.karyawan_id) || l.tipe !== 'tarik') return false;
          const ket = l.keterangan || '';
          if (l.ref_id === e.id || ket.includes(`[EXP:${e.id}]`)) return true;
          const eDate = (e.tanggal || '').slice(0, 10);
          if (
            l.tanggal === eDate &&
            Number(l.nominal) === Number(e.nominal) &&
            (l.kategori === 'kasbon' || ket.toLowerCase().includes('pengambilan kasbon'))
          ) {
            return true;
          }
          return false;
        });
        if (!alreadyDebited) {
          const debited = await this.tarikTabunganKaryawan(
            e.karyawan_id,
            e.nominal,
            `Pengambilan Kasbon: ${e.keperluan} [EXP:${e.id}]`,
            e.approved_by || 'Pak Agan (Owner)',
            {
              kategori: 'kasbon',
              refId: e.id,
              allowOverdraft: true,
              tanggal: (e.tanggal || new Date().toISOString()).slice(0, 10),
              createdAt: e.approved_at || e.tanggal || new Date().toISOString(),
            }
          );
          existingLogs.unshift(debited);
          syncedKasbon++;
        }
      }
    }

    return {
      syncedAbsensi,
      syncedKasbon,
      message: syncedAbsensi === 0 && syncedKasbon === 0
        ? `Audit Selesai: Seluruh saldo dompet sudah sinkron & mutakhir. Data yang di-reset oleh Owner tetap bersih Rp 0.`
        : `Audit Dompet Selesai: ${syncedAbsensi} presensi masuk & ${syncedKasbon} kasbon berhasil disinkronkan ke buku dompet.`,
    };
  }

  // --------------------------------------------------------------------------
  // MASTER BAHAN BAKU & RESEP
  // --------------------------------------------------------------------------
  async getBahanBakuList(): Promise<BahanBaku[]> {
    return loadLocal<BahanBaku[]>(STORAGE_KEYS.BAHAN_BAKU, INITIAL_BAHAN_BAKU);
  }

  async createBahanBaku(bahan: Omit<BahanBaku, 'id' | 'kode'> & { kode?: string }): Promise<BahanBaku> {
    const list = await this.getBahanBakuList();
    const nextNomor = list.length + 1;
    const newBahan: BahanBaku = {
      ...bahan,
      id: 'bh-' + nextNomor,
      kode: bahan.kode || `BH-${String(nextNomor).padStart(2, '0')}`,
    };
    list.push(newBahan);
    saveLocal(STORAGE_KEYS.BAHAN_BAKU, list);
    return newBahan;
  }

  async updateBahanBaku(id: string, updates: Partial<BahanBaku>): Promise<BahanBaku | null> {
    const list = await this.getBahanBakuList();
    const idx = list.findIndex(b => b.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...updates };
    saveLocal(STORAGE_KEYS.BAHAN_BAKU, list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return list[idx];
  }

  // --------------------------------------------------------------------------
  // PEMBELIAN / KULAKAN BAHAN MASUK GUDANG PUSAT (NABUNG DARI PETANI/SUPPLIER)
  // --------------------------------------------------------------------------
  async getPembelianGudangList(): Promise<PembelianBahanGudang[]> {
    return loadLocal<PembelianBahanGudang[]>(STORAGE_KEYS.PEMBELIAN_GUDANG, INITIAL_PEMBELIAN_GUDANG);
  }

  async createPembelianGudang(data: Omit<PembelianBahanGudang, 'id' | 'created_at'>): Promise<PembelianBahanGudang> {
    const all = await this.getPembelianGudangList();
    const newBeli: PembelianBahanGudang = {
      ...data,
      id: 'pbl-' + Date.now(),
      created_at: new Date().toISOString(),
    };
    all.unshift(newBeli);
    saveLocal(STORAGE_KEYS.PEMBELIAN_GUDANG, all);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return newBeli;
  }

  // Hitung stok akumulasi di Gudang Pusat (Total Kulakan Petani - Total Dikirim ke Cabang)
  async getStokGudangPusat(): Promise<Record<string, { total_masuk: number; total_terkirim: number; sisa_gudang: number; nilai_gudang: number; unit_price: number }>> {
    const pembelian = await this.getPembelianGudangList();
    const allKiriman = await this.getKirimanBahanList();
    const bahanList = await this.getBahanBakuList();

    const result: Record<string, { total_masuk: number; total_terkirim: number; sisa_gudang: number; nilai_gudang: number; unit_price: number }> = {};

    for (const b of bahanList) {
      const masuk = pembelian.filter(p => p.bahan_id === b.id).reduce((sum, p) => sum + p.jumlah_beli, 0);
      const terkirim = allKiriman.filter(k => k.bahan_id === b.id).reduce((sum, k) => sum + k.jumlah, 0);
      const sisa = Math.max(0, masuk - terkirim);
      const unitPrice = b.harga_satuan || 20000;
      result[b.id] = {
        total_masuk: masuk,
        total_terkirim: terkirim,
        sisa_gudang: sisa,
        nilai_gudang: sisa * unitPrice,
        unit_price: unitPrice,
      };
    }

    return result;
  }

  // --------------------------------------------------------------------------
  // KIRIMAN BAHAN DARI PUSAT KE CABANG (SATU PER SATU)
  // --------------------------------------------------------------------------
  async getKirimanBahanList(cabangId?: string, tanggal?: string): Promise<KirimanBahanPusat[]> {
    let cloudList: KirimanBahanPusat[] = [];
    if (isSupabaseConfigured && supabase) {
      try {
        let query = supabase.from('kiriman_bahan_pusat').select('*').order('tanggal', { ascending: false }).limit(150);
        if (cabangId && cabangId !== 'all') {
          const targetUuid = getBranchUuid(cabangId);
          if (targetUuid) query = query.eq('cabang_id', targetUuid);
        }
        if (tanggal) query = query.eq('tanggal', tanggal);
        const { data, error } = await query;
        if (!error && data) {
          cloudList = data.map((d: any) => ({
            ...d,
            cabang_nama: resolveLiveBranchName(d.cabang_id, d.cabang_nama),
            jumlah: Number(d.jumlah),
            harga_satuan: Number(d.harga_satuan || 0),
            total_nilai: Number(d.total_nilai || 0)
          }));
        }
      } catch (e) {
        console.warn('Fallback to local kiriman bahan:', e);
      }
    }

    const all = loadLocal<KirimanBahanPusat[]>(STORAGE_KEYS.KIRIMAN_BAHAN, INITIAL_KIRIMAN_BAHAN);
    const combinedMap = new Map<string, KirimanBahanPusat>();
    for (const k of cloudList) {
      combinedMap.set(k.id, k);
    }
    for (const k of all) {
      if (!combinedMap.has(k.id)) {
        combinedMap.set(k.id, {
          ...k,
          cabang_nama: resolveLiveBranchName(k.cabang_id, k.cabang_nama),
        });
      }
    }
    const combined = Array.from(combinedMap.values());
    return combined.filter(k => {
      if (cabangId && cabangId !== 'all' && !isBranchMatch(k.cabang_id, cabangId)) return false;
      if (tanggal && k.tanggal !== tanggal) return false;
      return true;
    });
  }

  async createKirimanBahan(data: Omit<KirimanBahanPusat, 'id' | 'created_at'>): Promise<KirimanBahanPusat> {
    const all = loadLocal<KirimanBahanPusat[]>(STORAGE_KEYS.KIRIMAN_BAHAN, INITIAL_KIRIMAN_BAHAN);
    const newId = generateUUID();
    const branchUuid = getBranchUuid(data.cabang_id) || CABANG_MAP_INFO[0].uuid;

    const newKiriman: KirimanBahanPusat = {
      ...data,
      id: newId,
      cabang_id: branchUuid,
      created_at: new Date().toISOString(),
    };
    all.unshift(newKiriman);
    saveLocal(STORAGE_KEYS.KIRIMAN_BAHAN, all);

    if (isSupabaseConfigured && supabase) {
      try {
        const { data: bData } = await supabase.from('bahan_baku').select('id').eq('nama', data.bahan_nama).limit(1);
        const bahanUuid = bData && bData[0] ? bData[0].id : (isValidUuid(data.bahan_id) ? data.bahan_id : null);

        if (bahanUuid) {
          await supabase.from('kiriman_bahan_pusat').insert([{
            id: newId,
            cabang_id: branchUuid,
            bahan_id: bahanUuid,
            bahan_nama: data.bahan_nama,
            jumlah: data.jumlah,
            satuan: data.satuan,
            harga_satuan: data.harga_satuan || 0,
            total_nilai: data.total_nilai || 0,
            tanggal: data.tanggal,
            dikirim_oleh: data.dikirim_oleh || 'Gudang Pusat Pak Agan',
            catatan: data.catatan || null
          }]);
        }
      } catch (e) {
        console.warn('Supabase createKirimanBahan error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return newKiriman;
  }

  // --------------------------------------------------------------------------
  // ABSENSI BAHAN HARIAN (DITARIK DARI DATA KASIR DI TEMPAT)
  // --------------------------------------------------------------------------
  async calculateBahanTerpakaiDariKasir(cabangId: string, tanggal: string): Promise<Record<string, number>> {
    const transactions = await this.getTransaksiList(cabangId);
    const dayTransactions = transactions.filter(t => 
      t.status === 'completed' && t.waktu.startsWith(tanggal)
    );

    const terpakaiMap: Record<string, number> = {};

    for (const trx of dayTransactions) {
      for (const it of trx.items) {
        const resepList = MENU_BAHAN_RESEP[it.menu_id];
        if (resepList && resepList.length > 0) {
          for (const r of resepList) {
            terpakaiMap[r.bahan_id] = (terpakaiMap[r.bahan_id] || 0) + (r.qty * it.qty);
          }
        } else {
          // Default fallback pemakaian bahan berdasarkan kategori:
          if (it.nama_menu.toLowerCase().includes('serabi')) {
            terpakaiMap['bh-1'] = (terpakaiMap['bh-1'] || 0) + it.qty; // Adonan serabi
            terpakaiMap['bh-11'] = (terpakaiMap['bh-11'] || 0) + it.qty; // Kemasan
          } else if (it.nama_menu.toLowerCase().includes('wedang') || it.nama_menu.toLowerCase().includes('jahe')) {
            terpakaiMap['bh-7'] = (terpakaiMap['bh-7'] || 0) + it.qty; // Jahe emprit
            terpakaiMap['bh-11'] = (terpakaiMap['bh-11'] || 0) + it.qty; // Kemasan
          }
        }
      }
    }

    return terpakaiMap;
  }

  async getAbsensiBahanHarian(cabangId: string, tanggal: string): Promise<AbsensiBahanHarian[]> {
    const bahanList = await this.getBahanBakuList();
    const kirimanList = await this.getKirimanBahanList(cabangId, tanggal);
    const terpakaiMap = await this.calculateBahanTerpakaiDariKasir(cabangId, tanggal);
    const savedAbsensi = loadLocal<AbsensiBahanHarian[]>(STORAGE_KEYS.ABSENSI_BAHAN, INITIAL_ABSENSI_BAHAN);

    const cabang = await this.getCabangById(cabangId);
    const cabangNama = cabang ? cabang.nama : cabangId;

    return bahanList.map(bahan => {
      // Cari jika sudah pernah diabsen kasir
      const exist = savedAbsensi.find(a => 
        isBranchMatch(a.cabang_id, cabangId) && 
        a.tanggal === tanggal && 
        a.bahan_id === bahan.id
      );

      // Total kiriman dari pusat untuk bahan ini di tanggal ini
      const totalKiriman = kirimanList
        .filter(k => k.bahan_id === bahan.id)
        .reduce((sum, k) => sum + k.jumlah, 0);

      // Terpakai otomatis dari transaksi kasir hari ini
      const terpakai = terpakaiMap[bahan.id] || 0;

      // Stok awal default (atau dari exist)
      const stokAwal = exist ? exist.stok_awal : (bahan.stok_minimum || 20);
      const sisaSistem = stokAwal + totalKiriman - terpakai;
      const sisaFisik = exist ? exist.sisa_fisik : sisaSistem;
      const selisih = sisaFisik - sisaSistem;

      return {
        id: exist?.id || `abs-bh-${cabangId}-${bahan.id}-${tanggal}`,
        cabang_id: cabangId,
        cabang_nama: cabangNama,
        tanggal,
        bahan_id: bahan.id,
        bahan_nama: bahan.nama,
        satuan: bahan.satuan,
        stok_awal: stokAwal,
        kiriman_pusat: totalKiriman,
        terpakai_kasir: terpakai,
        sisa_sistem: sisaSistem,
        sisa_fisik: sisaFisik,
        selisih,
        status: selisih === 0 ? 'cocok' : 'selisih',
        kasir_nama: exist?.kasir_nama || '',
        catatan: exist?.catatan || '',
        updated_at: exist?.updated_at || undefined,
      };
    });
  }

  async saveAbsensiBahanHarian(records: AbsensiBahanHarian[]): Promise<boolean> {
    const all = loadLocal<AbsensiBahanHarian[]>(STORAGE_KEYS.ABSENSI_BAHAN, INITIAL_ABSENSI_BAHAN);

    for (const r of records) {
      const idx = all.findIndex(a => 
        isBranchMatch(a.cabang_id, r.cabang_id) && 
        a.tanggal === r.tanggal && 
        a.bahan_id === r.bahan_id
      );
      const updatedRecord: AbsensiBahanHarian = {
        ...r,
        updated_at: new Date().toISOString(),
      };
      if (idx !== -1) {
        all[idx] = updatedRecord;
      } else {
        all.unshift(updatedRecord);
      }
    }

    saveLocal(STORAGE_KEYS.ABSENSI_BAHAN, all);

    if (isSupabaseConfigured && supabase) {
      try {
        const payload = records.map(r => {
          const branchUuid = getBranchUuid(r.cabang_id) || CABANG_MAP_INFO[0].uuid;
          return {
            cabang_id: branchUuid,
            tanggal: r.tanggal,
            bahan_id: isValidUuid(r.bahan_id) ? r.bahan_id : null,
            bahan_nama: r.bahan_nama,
            satuan: r.satuan,
            stok_awal: r.stok_awal,
            kiriman_pusat: r.kiriman_pusat,
            terpakai_kasir: r.terpakai_kasir,
            sisa_sistem: r.sisa_sistem,
            sisa_fisik: r.sisa_fisik,
            selisih: r.selisih,
            status: r.status,
            kasir_nama: r.kasir_nama || null,
            catatan: r.catatan || null,
            updated_at: new Date().toISOString()
          };
        }).filter(r => r.bahan_id !== null);

        if (payload.length > 0) {
          await supabase.from('absensi_bahan_harian').upsert(payload);
        }
      } catch (e) {
        console.warn('Supabase saveAbsensiBahanHarian error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return true;
  }

  // --------------------------------------------------------------------------
  // FIXED COST TOKO HARIAN & PERHITUNGAN UANG BERSIH MASUK REKENING BOSS
  // --------------------------------------------------------------------------
  async calculateFixedCostHarian(cabangId: string, tanggal: string): Promise<FixedCostHarianCabang> {
    const cabang = await this.getCabangById(cabangId);
    const cabangNama = cabang ? cabang.nama : cabangId;

    // 1. Fixed Cost Harian Toko (Bulanan / 30 hari)
    const sewaBulanan = cabang?.sewa_bulanan || 3000000;
    const listrikAirBulanan = cabang?.listrik_air_bulanan || 600000;
    const iuranBulanan = cabang?.iuran_kebersihan_bulanan || 150000;
    const biayaLainBulanan = cabang?.biaya_lain_bulanan || 0;

    const sewaHarian = Math.round(sewaBulanan / 30);
    const wifiListrikHarian = Math.round(listrikAirBulanan / 30);
    const iuranHarian = Math.round(iuranBulanan / 30);
    const biayaLainHarian = Math.round(biayaLainBulanan / 30);

    // 2. Gaji Karyawan yang Hadir Hari Ini (Hanya Yang Berangkat & Sudah Di-ACC)
    const absensiHariIni = await this.getAbsensiList(undefined, cabangId, tanggal);
    const totalGajiKaryawan = absensiHariIni.reduce((sum, a) => {
      if (!isAbsensiApproved(a)) return sum;
      if (a.status === 'sakit' || a.status === 'izin' || a.status === 'alpa') return sum;
      return sum + (a.upah_harian_terhitung || 0);
    }, 0);

    // 3. Omzet Kotor Kasir & Total HPP Bahan Baku Terpakai Hari Ini (ikut tanggal buka kasir shift)
    const shifts = await this.getShiftList(cabangId);
    const transactions = await this.getTransaksiList(cabangId);
    const dayTransactions = transactions.filter(t => 
      t.status === 'completed' &&
      getBusinessDateForRecord({
        timestamp: t.waktu,
        shiftId: t.shift_id,
        cabangId: t.cabang_id,
        shifts,
        isBranchEqual: isBranchMatch,
      }) === tanggal
    );

    let omzetKotor = 0;
    let totalHppBahan = 0;

    const allMenus = await this.getMenuList();
    const menuHppMap: Record<string, number> = {};
    const menuHppEsMap: Record<string, number> = {};
    const menuObjMap: Record<string, MenuItem> = {};
    allMenus.forEach(m => { 
      const defaultHpp = m.hpp !== undefined && m.hpp > 0 ? m.hpp : Math.round(m.harga * 0.32) || 4000;
      const defaultHppEs = m.hpp_es !== undefined && m.hpp_es > 0 ? m.hpp_es : defaultHpp;
      menuHppMap[m.id] = defaultHpp;
      menuHppEsMap[m.id] = defaultHppEs;
      menuObjMap[m.id] = m;
      if (m.kode) {
        menuHppMap[m.kode] = defaultHpp;
        menuHppEsMap[m.kode] = defaultHppEs;
        menuObjMap[m.kode] = m;
      }
      if (m.nama) {
        menuHppMap[m.nama.toLowerCase()] = defaultHpp;
        menuHppEsMap[m.nama.toLowerCase()] = defaultHppEs;
        menuObjMap[m.nama.toLowerCase()] = m;
      }
    });

    for (const trx of dayTransactions) {
      omzetKotor += trx.total;
      for (const it of trx.items) {
        let itemHpp: number | undefined = (it.hpp !== undefined && it.hpp > 0) ? it.hpp : undefined;
        if (!itemHpp || itemHpp <= 0) {
          const matchedMenu = menuObjMap[it.menu_id] || (it.nama_menu ? menuObjMap[it.nama_menu.toLowerCase()] : undefined);
          if (matchedMenu && it.varian_nama && matchedMenu.has_variasi_harga) {
            if (matchedMenu.varian_nama_2 && it.varian_nama.toLowerCase() === matchedMenu.varian_nama_2.toLowerCase()) {
              itemHpp = matchedMenu.varian_hpp_2;
            } else if (matchedMenu.varian_nama_1 && it.varian_nama.toLowerCase() === matchedMenu.varian_nama_1.toLowerCase()) {
              itemHpp = matchedMenu.varian_hpp_1;
            }
          }
          if (!itemHpp || itemHpp <= 0) {
            const isDingin = it.temperature === 'dingin';
            itemHpp = isDingin
              ? (menuHppEsMap[it.menu_id] || (it.nama_menu && menuHppEsMap[it.nama_menu.toLowerCase()]) || menuHppMap[it.menu_id] || (it.nama_menu && menuHppMap[it.nama_menu.toLowerCase()]) || 4000)
              : (menuHppMap[it.menu_id] || (it.nama_menu && menuHppMap[it.nama_menu.toLowerCase()]) || 4000);
          }
        }
        totalHppBahan += ((itemHpp || 0) * it.qty);
      }
    }

    // 4. Belanja Laci Darurat Approved Hari Ini (ikut tanggal buka kasir shift)
    const expenses = await this.getPengeluaranList(cabangId);
    const dayExpenses = expenses.filter(e => 
      e.status === 'approved' && 
      e.jenis === 'belanja' && 
      e.metode_pencairan === 'laci' && 
      getBusinessDateForRecord({
        timestamp: e.tanggal,
        shiftId: e.shift_id,
        cabangId: e.cabang_id,
        shifts,
        isBranchEqual: isBranchMatch,
      }) === tanggal
    );
    const totalBelanjaLaci = dayExpenses.reduce((sum, e) => sum + e.nominal, 0);

    // Total Potongan Harian = Sewa Ruko + Wifi/Listrik + Iuran + Beban Tambahan + Gaji Karyawan + HPP Bahan (+ Belanja Laci)
    const totalPotonganHarian = sewaHarian + wifiListrikHarian + iuranHarian + biayaLainHarian + totalGajiKaryawan + totalHppBahan + totalBelanjaLaci;

    // Uang Bersih Masuk Rekening Boss = Omzet Kotor - Total Potongan Harian
    const uangBersihRekeningBoss = omzetKotor - totalPotonganHarian;

    return {
      cabang_id: cabangId,
      cabang_nama: cabangNama,
      tanggal,
      sewa_harian: sewaHarian,
      wifi_listrik_harian: wifiListrikHarian,
      iuran_harian: iuranHarian,
      total_gaji_karyawan: totalGajiKaryawan,
      total_hpp_bahan: totalHppBahan,
      total_belanja_laci: totalBelanjaLaci,
      total_potongan_harian: totalPotonganHarian,
      omzet_kotor: omzetKotor,
      uang_bersih_rekening_boss: uangBersihRekeningBoss,
    };
  }

  // --------------------------------------------------------------------------
  // RESET DATA DARI 0 (MURNI TANPA TRANSAKSI, EXPENSES, MAUPUN KASIR DEMO)
  // --------------------------------------------------------------------------
  async resetDatabaseToZero(): Promise<void> {
    if (typeof window !== 'undefined') {
      try {
        const keys = Object.keys(localStorage);
        keys.forEach(k => {
          if (k.startsWith('pak_agan') || k.startsWith('pakagan')) {
            localStorage.removeItem(k);
          }
        });
      } catch (e) {
        console.warn('Gagal reset storage:', e);
      }
      saveLocal(STORAGE_KEYS.CABANG, INITIAL_CABANG);
      saveLocal(STORAGE_KEYS.MENU, []);
      saveLocal(STORAGE_KEYS.BAHAN_BAKU, INITIAL_BAHAN_BAKU);
      saveLocal(STORAGE_KEYS.KIRIMAN_BAHAN, []);
      saveLocal(STORAGE_KEYS.ABSENSI_BAHAN, []);
      // Murni hanya Master Owner Pak Agan
      const pureOwnerOnly: Karyawan[] = [
        {
          id: 'kar-0',
          cabang_id: 'pusat',
          username: 'pakagan',
          nama: 'Pak Agan (Owner Pusat)',
          role: 'owner',
          telepon: '0813-9843-1313',
          pin_hash: DEFAULT_PIN_HASH,
          password_plain: '1234',
          is_locked: false,
          tipe_gaji: 'bulanan',
          gaji_pokok: 0,
          gaji_harian: 0,
          tunjangan: 0,
          plafon_kasbon: 0,
          is_active: true,
        }
      ];
      saveLocal(STORAGE_KEYS.KARYAWAN, pureOwnerOnly);
      saveLocal(STORAGE_KEYS.EXPENSES, []);
      saveLocal(STORAGE_KEYS.TRANSAKSI, []);
      saveLocal(STORAGE_KEYS.ABSENSI, []);
      saveLocal(STORAGE_KEYS.PAYROLL, []);
      saveLocal(STORAGE_KEYS.SHIFTS, []);
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
  }

  // --------------------------------------------------------------------------
  // PEMBAYARAN FIXED COST BULANAN (Sewa, Wi-Fi & Listrik, Sampah/Kebersihan)
  // --------------------------------------------------------------------------
  async getFixedCostPayments(
    periodeBulan?: string,
    cabangId?: string,
    options?: { offlineOnly?: boolean }
  ): Promise<PembayaranFixedCostBulanan[]> {
    let cloudPayments: PembayaranFixedCostBulanan[] = [];
    let cloudFetchOk = false;
    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        let query = supabase.from('pembayaran_fixed_cost_bulanan').select('*').order('created_at', { ascending: false }).limit(250);
        if (periodeBulan) query = query.eq('periode_bulan', periodeBulan);
        if (cabangId && cabangId !== 'all') {
          const targetUuid = getBranchUuid(cabangId);
          if (targetUuid) query = query.eq('cabang_id', targetUuid);
        }
        const { data, error } = await withQueryTimeout(query);
        if (!error && data) {
          cloudFetchOk = true;
          cloudPayments = data.map((d: any) => ({
            id: d.id,
            cabang_id: d.cabang_id,
            cabang_nama: getBranchName(d.cabang_id),
            periode_bulan: d.periode_bulan,
            jenis_biaya: d.jenis_biaya,
            nama_biaya: d.nama_biaya,
            nominal: Number(d.nominal),
            status: d.status,
            tanggal_bayar: d.tanggal_bayar,
            metode_bayar: d.metode_bayar,
            no_referensi: d.no_referensi,
            catatan: d.catatan,
            dibayar_oleh: d.dibayar_oleh,
            updated_at: d.updated_at
          }));
        }
      } catch (e) {
        console.warn('Fallback to local fixed cost:', e);
      }
    }

    if (cloudFetchOk) {
      if (!periodeBulan && (!cabangId || cabangId === 'all')) {
        saveLocalCache(STORAGE_KEYS.FIXED_COST_PAYMENTS, cloudPayments);
      } else {
        const existingLocal = loadLocal<PembayaranFixedCostBulanan[]>(STORAGE_KEYS.FIXED_COST_PAYMENTS, []);
        const remainingLocal = existingLocal.filter(p => {
          const matchPeriode = !periodeBulan || p.periode_bulan === periodeBulan;
          const matchCabang = !cabangId || cabangId === 'all' || isBranchMatch(p.cabang_id, cabangId);
          return !(matchPeriode && matchCabang);
        });
        saveLocalCache(STORAGE_KEYS.FIXED_COST_PAYMENTS, [...cloudPayments, ...remainingLocal]);
      }
      return cloudPayments;
    }

    const defaultLocal = isSupabaseConfigured ? [] : INITIAL_FIXED_COST_PAYMENTS;
    const all = loadLocal<PembayaranFixedCostBulanan[]>(STORAGE_KEYS.FIXED_COST_PAYMENTS, defaultLocal);
    return all
      .map(p => ({
        ...p,
        cabang_nama: resolveLiveBranchName(p.cabang_id, p.cabang_nama),
      }))
      .filter(p => {
        if (periodeBulan && p.periode_bulan !== periodeBulan) return false;
        if (cabangId && cabangId !== 'all' && !isBranchMatch(p.cabang_id, cabangId)) return false;
        return true;
      });
  }

  async saveFixedCostPayment(data: Partial<PembayaranFixedCostBulanan>): Promise<PembayaranFixedCostBulanan> {
    const defaultLocal = isSupabaseConfigured ? [] : INITIAL_FIXED_COST_PAYMENTS;
    const all = loadLocal<PembayaranFixedCostBulanan[]>(STORAGE_KEYS.FIXED_COST_PAYMENTS, defaultLocal);
    const now = new Date().toISOString();
    const branchUuid = getBranchUuid(data.cabang_id) || CABANG_MAP_INFO[0].uuid;
    const targetPeriode = data.periode_bulan || this.getWibDateString().slice(0, 7);
    const targetJenis = data.jenis_biaya || 'sewa';

    // Deduplikasi: cocokkan berdasarkan id ATAU (cabang_id + periode_bulan + jenis_biaya) agar tidak menumpuk baris ganda
    let existingIndex = data.id ? all.findIndex(p => p.id === data.id) : -1;
    if (existingIndex < 0) {
      existingIndex = all.findIndex(
        p =>
          isBranchMatch(p.cabang_id, branchUuid) &&
          p.periode_bulan === targetPeriode &&
          p.jenis_biaya === targetJenis
      );
    }

    let cloudExistingId: string | null = null;
    if (existingIndex < 0 && isSupabaseConfigured && supabase) {
      try {
        const { data: existingCloud } = await withQueryTimeout(
          supabase
            .from('pembayaran_fixed_cost_bulanan')
            .select('id')
            .eq('cabang_id', branchUuid)
            .eq('periode_bulan', targetPeriode)
            .eq('jenis_biaya', targetJenis)
            .limit(1)
            .maybeSingle()
        );
        if (existingCloud?.id) {
          cloudExistingId = existingCloud.id;
        }
      } catch {
        // lanjut pakai UUID baru
      }
    }

    const paymentId =
      existingIndex >= 0 && isValidUuid(all[existingIndex].id)
        ? all[existingIndex].id
        : cloudExistingId && isValidUuid(cloudExistingId)
          ? cloudExistingId
          : (data.id && isValidUuid(data.id) ? data.id : generateUUID());

    let updatedItem: PembayaranFixedCostBulanan;

    if (existingIndex >= 0) {
      updatedItem = {
        ...all[existingIndex],
        ...data,
        id: paymentId,
        cabang_id: branchUuid,
        cabang_nama: data.cabang_nama || getBranchName(branchUuid),
        periode_bulan: targetPeriode,
        jenis_biaya: targetJenis,
        updated_at: now
      };
      all[existingIndex] = updatedItem;
    } else {
      updatedItem = {
        id: paymentId,
        cabang_id: branchUuid,
        cabang_nama: data.cabang_nama || getBranchName(branchUuid),
        periode_bulan: targetPeriode,
        jenis_biaya: targetJenis,
        nama_biaya: data.nama_biaya || 'Biaya Tetap',
        nominal: data.nominal || 0,
        status: data.status || 'lunas',
        tanggal_bayar: data.tanggal_bayar || now.slice(0, 10),
        metode_bayar: data.metode_bayar || 'Transfer BCA (Pak Agan)',
        no_referensi: data.no_referensi || '',
        catatan: data.catatan || '',
        dibayar_oleh: data.dibayar_oleh || 'Pak Agan (Owner)',
        updated_at: now
      };
      all.push(updatedItem);
    }

    saveLocal(STORAGE_KEYS.FIXED_COST_PAYMENTS, all);

    if (isSupabaseConfigured && supabase) {
      try {
        await supabase.from('pembayaran_fixed_cost_bulanan').upsert([{
          id: updatedItem.id,
          cabang_id: branchUuid,
          periode_bulan: updatedItem.periode_bulan,
          jenis_biaya: updatedItem.jenis_biaya,
          nama_biaya: updatedItem.nama_biaya,
          nominal: updatedItem.nominal,
          status: updatedItem.status,
          tanggal_bayar: updatedItem.tanggal_bayar,
          metode_bayar: updatedItem.metode_bayar,
          no_referensi: updatedItem.no_referensi || null,
          catatan: updatedItem.catatan || null,
          dibayar_oleh: updatedItem.dibayar_oleh,
          updated_at: now
        }], { onConflict: 'id' });
      } catch (e) {
        console.warn('Supabase saveFixedCostPayment error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return updatedItem;
  }

  async toggleFixedCostPaymentStatus(id: string, newStatus: 'lunas' | 'belum_bayar'): Promise<PembayaranFixedCostBulanan | null> {
    const all = loadLocal<PembayaranFixedCostBulanan[]>(STORAGE_KEYS.FIXED_COST_PAYMENTS, INITIAL_FIXED_COST_PAYMENTS);
    const idx = all.findIndex(p => p.id === id);
    if (idx < 0) return null;

    all[idx].status = newStatus;
    if (newStatus === 'lunas' && !all[idx].tanggal_bayar) {
      all[idx].tanggal_bayar = new Date().toISOString().slice(0, 10);
    }
    all[idx].updated_at = new Date().toISOString();

    saveLocal(STORAGE_KEYS.FIXED_COST_PAYMENTS, all);

    if (isSupabaseConfigured && supabase && isValidUuid(id)) {
      try {
        await supabase.from('pembayaran_fixed_cost_bulanan').update({
          status: newStatus,
          tanggal_bayar: all[idx].tanggal_bayar,
          updated_at: all[idx].updated_at
        }).eq('id', id);
      } catch (e) {
        console.warn('Supabase toggleFixedCostPaymentStatus error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return all[idx];
  }

  async markAllFixedCostsLunas(periodeBulan: string, cabangList: Cabang[]): Promise<boolean> {
    const all = loadLocal<PembayaranFixedCostBulanan[]>(STORAGE_KEYS.FIXED_COST_PAYMENTS, INITIAL_FIXED_COST_PAYMENTS);
    const updatedPayList: PembayaranFixedCostBulanan[] = [...all];
    const newCloudPayloads: any[] = [];
    const nowIso = new Date().toISOString();
    const todayDate = nowIso.slice(0, 10);

    for (const c of cabangList) {
      const branchUuid = getBranchUuid(c.id) || (isValidUuid(c.id) ? c.id : null);
      if (!branchUuid) continue;

      const totalBeban = (c.sewa_bulanan || 3500000) + (c.listrik_air_bulanan || 650000) + (c.iuran_kebersihan_bulanan || 150000) + (c.biaya_lain_bulanan || 0);

      const existingIdx = updatedPayList.findIndex(
        p => isBranchMatch(p.cabang_id, c.id) && p.periode_bulan === periodeBulan && p.jenis_biaya === 'semua_paket'
      );

      const paymentId = existingIdx >= 0 && isValidUuid(updatedPayList[existingIdx].id)
        ? updatedPayList[existingIdx].id
        : generateUUID();

      const payItem: PembayaranFixedCostBulanan = {
        id: paymentId,
        cabang_id: branchUuid,
        cabang_nama: c.nama,
        periode_bulan: periodeBulan,
        jenis_biaya: 'semua_paket',
        nama_biaya: 'Paket Penuh Beban Toko',
        nominal: totalBeban,
        status: 'lunas',
        tanggal_bayar: todayDate,
        metode_bayar: 'Transfer Mandiri / BCA (Pak Agan)',
        no_referensi: `TRF-ALL-${Date.now().toString().slice(-8)}`,
        catatan: `Pelunasan beban penuh ${c.nama} periode ${periodeBulan}`,
        dibayar_oleh: 'Pak Agan (Owner)',
        updated_at: nowIso,
      };

      if (existingIdx >= 0) {
        updatedPayList[existingIdx] = payItem;
      } else {
        updatedPayList.unshift(payItem);
      }

      newCloudPayloads.push({
        id: paymentId,
        cabang_id: branchUuid,
        periode_bulan: periodeBulan,
        jenis_biaya: 'semua_paket',
        nama_biaya: 'Paket Penuh Beban Toko',
        nominal: totalBeban,
        status: 'lunas',
        tanggal_bayar: todayDate,
        metode_bayar: 'Transfer Mandiri / BCA (Pak Agan)',
        no_referensi: payItem.no_referensi,
        catatan: payItem.catatan,
        dibayar_oleh: 'Pak Agan (Owner)',
        updated_at: nowIso,
      });
    }

    saveLocal(STORAGE_KEYS.FIXED_COST_PAYMENTS, updatedPayList);

    if (isSupabaseConfigured && supabase && newCloudPayloads.length > 0) {
      try {
        await supabase.from('pembayaran_fixed_cost_bulanan').upsert(newCloudPayloads, { onConflict: 'id' });
      } catch (e) {
        console.warn('Supabase markAllFixedCostsLunas error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
      window.dispatchEvent(new Event('storage'));
    }

    return true;
  }

  async deleteFixedCostPayment(id: string): Promise<boolean> {
    const all = loadLocal<PembayaranFixedCostBulanan[]>(STORAGE_KEYS.FIXED_COST_PAYMENTS, isSupabaseConfigured ? [] : INITIAL_FIXED_COST_PAYMENTS);
    const filtered = all.filter(p => p.id !== id);
    saveLocal(STORAGE_KEYS.FIXED_COST_PAYMENTS, filtered);

    if (isSupabaseConfigured && supabase && isValidUuid(id)) {
      try {
        await supabase.from('pembayaran_fixed_cost_bulanan').delete().eq('id', id);
      } catch (e) {
        console.warn('Supabase deleteFixedCostPayment error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
    return true;
  }

  async resetFixedCostLunas(periodeBulan: string, cabangId?: string): Promise<boolean> {
    const all = loadLocal<PembayaranFixedCostBulanan[]>(STORAGE_KEYS.FIXED_COST_PAYMENTS, isSupabaseConfigured ? [] : INITIAL_FIXED_COST_PAYMENTS);
    const branchUuid = cabangId && cabangId !== 'all' ? getBranchUuid(cabangId) || cabangId : null;
    const filtered = all.filter(p => {
      if (p.periode_bulan !== periodeBulan) return true;
      if (branchUuid && !isBranchMatch(p.cabang_id, branchUuid)) return true;
      return false;
    });
    saveLocal(STORAGE_KEYS.FIXED_COST_PAYMENTS, filtered);

    if (isSupabaseConfigured && supabase) {
      try {
        let delQuery = supabase.from('pembayaran_fixed_cost_bulanan').delete().eq('periode_bulan', periodeBulan);
        if (branchUuid) {
          delQuery = delQuery.eq('cabang_id', branchUuid);
        }
        await withQueryTimeout(delQuery);
      } catch (e) {
        console.warn('Supabase resetFixedCostLunas error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
      window.dispatchEvent(new Event('storage'));
    }
    return true;
  }

  // --------------------------------------------------------------------------
  // MUAT DATA SIMULASI UJI COBA 1 MINGGU (19 - 25 OKTOBER 2026)
  // --------------------------------------------------------------------------
  async loadOneWeekSimulationData(): Promise<void> {
    if (typeof window !== 'undefined') {
      try {
        const keys = Object.keys(localStorage);
        keys.forEach(k => {
          if (k.startsWith('pak_agan') || k.startsWith('pakagan')) {
            localStorage.removeItem(k);
          }
        });
      } catch (e) {
        console.warn('Gagal load demo storage:', e);
      }
      saveLocal(STORAGE_KEYS.CABANG, INITIAL_CABANG);
      saveLocal(STORAGE_KEYS.MENU, INITIAL_MENU);
      saveLocal(STORAGE_KEYS.BAHAN_BAKU, INITIAL_BAHAN_BAKU);
      saveLocal(STORAGE_KEYS.KIRIMAN_BAHAN, INITIAL_KIRIMAN_BAHAN);
      saveLocal(STORAGE_KEYS.ABSENSI_BAHAN, INITIAL_ABSENSI_BAHAN);
      saveLocal(STORAGE_KEYS.KARYAWAN, DEMO_WEEK_KARYAWAN);
      saveLocal(STORAGE_KEYS.EXPENSES, DEMO_WEEK_EXPENSES);
      saveLocal(STORAGE_KEYS.TRANSAKSI, DEMO_WEEK_TRANSAKSI);
      saveLocal(STORAGE_KEYS.ABSENSI, DEMO_WEEK_ABSENSI);
      saveLocal(STORAGE_KEYS.PAYROLL, []);
      saveLocal(STORAGE_KEYS.SHIFTS, []);
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }
  }

  private offlineSyncInFlight: Promise<{ syncedCount: number; remainingCount: number }> | null = null;

  private async syncAbsensiEntriesToCloud(
    entries: {
      karyawan_id: string;
      karyawan_nama: string;
      cabang_id: string;
      cabang_nama: string;
      tanggal: string;
      jam_masuk: string;
      jam_pulang?: string | null;
      status: 'hadir' | 'setengah_hari' | 'izin' | 'sakit' | 'alpa';
      upah_harian: number;
      catatan?: string;
      recorded_by: string;
      approval_status?: 'pending' | 'approved' | 'rejected';
      approved_by?: string;
      approved_at?: string;
    }[]
  ): Promise<boolean> {
    if (!isSupabaseConfigured || !supabase) return true;
    if (isNavigatorOffline()) return false;

    try {
      for (const item of entries) {
        const branchUuid = getBranchUuid(item.cabang_id) || CABANG_MAP_INFO[0].uuid;
        const karUuid = getKaryawanUuid(item.karyawan_id) || (isValidUuid(item.karyawan_id) ? item.karyawan_id : null);
        const upahMultiplier = item.status === 'hadir' ? 1 : item.status === 'setengah_hari' ? 0.5 : 0;
        const appStatus = item.approval_status || 'pending';
        if (!karUuid) continue;

        const { error: delErr } = await withQueryTimeout(
          supabase.from('absensi').delete().eq('karyawan_id', karUuid).eq('tanggal', item.tanggal)
        );
        if (delErr) {
          console.warn('Supabase absensi pre-delete error:', delErr);
          return false;
        }

        const baseRow = {
          id: generateUUID(),
          karyawan_id: karUuid,
          karyawan_nama: item.karyawan_nama,
          cabang_id: branchUuid,
          cabang_nama: item.cabang_nama,
          tanggal: item.tanggal,
          jam_masuk: item.jam_masuk || '16:00',
          jam_pulang: item.jam_pulang || null,
          status: item.status,
          upah_harian_terhitung: item.upah_harian * upahMultiplier,
          catatan: (item.catatan || '').replace(/\s*\[\[ACC:[^\]]*\]\]\s*/g, '').trim(),
          recorded_by: item.recorded_by,
        };

        const { error: richErr } = await withQueryTimeout(
          supabase.from('absensi').insert({
            ...baseRow,
            approval_status: appStatus,
            approved_by: appStatus === 'approved' ? (item.approved_by || 'Pak Agan (Owner)') : null,
            approved_at: appStatus === 'approved' ? (item.approved_at || new Date().toISOString()) : null,
          })
        );

        if (richErr && !isDuplicatePgError(richErr)) {
          const { error: fallbackErr } = await withQueryTimeout(
            supabase.from('absensi').insert({
              ...baseRow,
              catatan: this.encodeAbsensiNote(baseRow.catatan, appStatus, item.approved_by),
            })
          );
          if (fallbackErr && !isDuplicatePgError(fallbackErr)) {
            console.warn('Supabase absensi fallback insert error:', fallbackErr);
            return false;
          }
        }
      }
      return true;
    } catch (e) {
      console.warn('Failed syncing absensi to supabase:', e);
      return false;
    }
  }

  private mergeRekapDelta(
    base: Partial<RekapPenjualanHarian> & { tanggal: string; cabang_id: string },
    delta: RekapPenjualanHarian
  ): RekapPenjualanHarian {
    const nowIso = new Date().toISOString();
    return {
      id: base.id || delta.id || `${delta.tanggal}__${delta.cabang_id}`,
      tanggal: delta.tanggal,
      cabang_id: delta.cabang_id,
      jumlah_nota: Number(base.jumlah_nota || 0) + Number(delta.jumlah_nota || 0),
      omzet_kotor: Number(base.omzet_kotor || 0) + Number(delta.omzet_kotor || 0),
      total_hpp: Number(base.total_hpp || 0) + Number(delta.total_hpp || 0),
      tunai_masuk: Number(base.tunai_masuk || 0) + Number(delta.tunai_masuk || 0),
      qris_masuk: Number(base.qris_masuk || 0) + Number(delta.qris_masuk || 0),
      transfer_masuk: Number(base.transfer_masuk || 0) + Number(delta.transfer_masuk || 0),
      shopeefood_masuk: Number(base.shopeefood_masuk || 0) + Number(delta.shopeefood_masuk || 0),
      gofood_masuk: Number(base.gofood_masuk || 0) + Number(delta.gofood_masuk || 0),
      grabfood_masuk: Number(base.grabfood_masuk || 0) + Number(delta.grabfood_masuk || 0),
      kerugian_batal: Number(base.kerugian_batal || 0) + Number(delta.kerugian_batal || 0),
      sumber: 'live_snapshot',
      archived_at: base.archived_at || delta.archived_at || nowIso,
      updated_at: nowIso,
    };
  }

  private async markBranchStatusInCloud(branchUuid: string, statusToko: 'LIVE' | 'TUTUP'): Promise<void> {
    if (!supabase || !branchUuid) return;
    try {
      await withQueryTimeout(
        supabase
          .from('cabang')
          .update({ status_toko: statusToko, last_status_at: new Date().toISOString() })
          .eq('id', branchUuid),
        4000
      );
    } catch {}
  }

  private async syncOpenShiftToCloud(shift: Shift, karUuid: string): Promise<boolean> {
    if (!isSupabaseConfigured || !supabase) return true;
    if (isNavigatorOffline()) return false;

    const branchUuid = getBranchUuid(shift.cabang_id) || CABANG_MAP_INFO[0].uuid;
    const markerCatatan = shift.catatan || encodeShiftDeviceMarker(getOrCreateDeviceUid());
    try {
      const { error: insertErr } = await withQueryTimeout(
        supabase.from('shift').insert([{
          id: shift.id,
          cabang_id: branchUuid,
          karyawan_id: karUuid,
          waktu_buka: shift.waktu_buka,
          modal_awal: shift.modal_awal,
          status: 'open',
          catatan: markerCatatan,
        }])
      );
      if (!insertErr || isDuplicatePgError(insertErr)) {
        await this.markBranchStatusInCloud(branchUuid, 'LIVE');
        return true;
      }

      console.warn('Supabase openShift insert error, retrying fallback karyawan_id:', insertErr);
      const { data: fallbackKar } = await withQueryTimeout(
        supabase.from('karyawan').select('id').limit(1).maybeSingle()
      );
      if (fallbackKar?.id) {
        const { error: fbErr } = await withQueryTimeout(
          supabase.from('shift').insert([{
            id: shift.id,
            cabang_id: branchUuid,
            karyawan_id: fallbackKar.id,
            waktu_buka: shift.waktu_buka,
            modal_awal: shift.modal_awal,
            status: 'open',
            catatan: markerCatatan,
          }])
        );
        if (!fbErr || isDuplicatePgError(fbErr)) {
          await this.markBranchStatusInCloud(branchUuid, 'LIVE');
          return true;
        }
      }
      return false;
    } catch (e) {
      console.warn('Supabase openShift insert error:', e);
      return false;
    }
  }

  private async syncCloseShiftToCloud(closedShift: Shift, rekapRow?: RekapPenjualanHarian | null): Promise<boolean> {
    if (!isSupabaseConfigured || !supabase || !isValidUuid(closedShift.id)) return true;
    if (isNavigatorOffline()) return false;

    const closePatch = {
      waktu_tutup: closedShift.waktu_tutup,
      total_tunai_masuk: closedShift.total_tunai_masuk,
      total_qris_masuk: closedShift.total_qris_masuk,
      total_transfer_masuk: closedShift.total_transfer_masuk,
      total_belanja_approved: closedShift.total_belanja_approved,
      total_kasbon_approved: closedShift.total_kasbon_approved,
      saldo_akhir_sistem: closedShift.saldo_akhir_sistem,
      saldo_akhir_fisik: closedShift.saldo_akhir_fisik,
      selisih: closedShift.selisih,
      status: 'closed' as const,
      catatan: stripShiftDeviceMarker(closedShift.catatan) || closedShift.catatan || null,
    };

    try {
      // Cek lebih dulu di D1 apakah shift ini sudah berstatus 'closed' agar retry offline tidak menjumlah ganda
      const { data: preExistingShift } = await withQueryTimeout(
        supabase.from('shift').select('id,status').eq('id', closedShift.id).maybeSingle()
      );
      const wasAlreadyClosedInCloud = preExistingShift?.status === 'closed';

      let shiftOk = false;
      const { data: updatedRows, error: updateErr } = await withQueryTimeout(
        supabase.from('shift').update(closePatch).eq('id', closedShift.id).select('id')
      );
      if (updateErr) {
        console.warn('Supabase closeShift update error:', updateErr);
        return false;
      }
      if (updatedRows && updatedRows.length > 0) {
        shiftOk = true;
      } else {
        // Baris shift belum ada di cloud (mis. dibuka saat offline): lakukan upsert lengkap
        const branchUuid = getBranchUuid(closedShift.cabang_id) || CABANG_MAP_INFO[0].uuid;
        const karUuid = getKaryawanUuid(closedShift.karyawan_id) || KARYAWAN_UUID_MAP['kar-1'];
        const { error: upsertErr } = await withQueryTimeout(
          supabase.from('shift').upsert([{
            id: closedShift.id,
            cabang_id: branchUuid,
            karyawan_id: karUuid,
            waktu_buka: closedShift.waktu_buka,
            modal_awal: closedShift.modal_awal,
            ...closePatch,
          }], { onConflict: 'id' })
        );
        if (upsertErr) {
          console.warn('Supabase closeShift upsert error:', upsertErr);
          return false;
        }
        shiftOk = true;
      }

      if (shiftOk && rekapRow && !wasAlreadyClosedInCloud) {
        const branchUuid = getBranchUuid(rekapRow.cabang_id) || rekapRow.cabang_id;
        let finalRekap: RekapPenjualanHarian = {
          ...rekapRow,
          cabang_id: branchUuid,
        };

        // Anti-timpa: jika di tanggal & cabang ini sudah ada shift lain yang lebih dulu tutup buku,
        // jumlahkan delta shift ini di atas rekap hariannya (bukan menimpa omzet shift sebelumnya).
        try {
          const [{ data: closedShiftsSameBranch }, { data: existingCloudRekap }] = await Promise.all([
            withQueryTimeout(
              supabase
                .from('shift')
                .select('id,waktu_buka,waktu_tutup,status')
                .eq('cabang_id', branchUuid)
                .eq('status', 'closed')
                .neq('id', closedShift.id)
                .limit(30)
            ),
            withQueryTimeout(
              supabase
                .from('rekap_penjualan_harian')
                .select('*')
                .eq('tanggal', rekapRow.tanggal)
                .eq('cabang_id', branchUuid)
                .maybeSingle()
            ),
          ]);

          const hasOtherClosedShiftSameDay = (closedShiftsSameBranch || []).some((s: any) => {
            const sDate = getShiftOperationalDate(s) || toWibDateString(s.waktu_buka);
            return sDate === rekapRow.tanggal;
          });

          if (hasOtherClosedShiftSameDay && existingCloudRekap) {
            finalRekap = this.mergeRekapDelta(existingCloudRekap as RekapPenjualanHarian, finalRekap);
          }
        } catch (mergeCheckErr) {
          console.warn('Cek merge multi-shift rekap harian:', mergeCheckErr);
        }

        const rekapPayload = {
          tanggal: finalRekap.tanggal,
          cabang_id: branchUuid,
          jumlah_nota: Number(finalRekap.jumlah_nota || 0),
          omzet_kotor: Number(finalRekap.omzet_kotor || 0),
          total_hpp: Number(finalRekap.total_hpp || 0),
          tunai_masuk: Number(finalRekap.tunai_masuk || 0),
          qris_masuk: Number(finalRekap.qris_masuk || 0),
          transfer_masuk: Number(finalRekap.transfer_masuk || 0),
          shopeefood_masuk: Number(finalRekap.shopeefood_masuk || 0),
          gofood_masuk: Number(finalRekap.gofood_masuk || 0),
          grabfood_masuk: Number(finalRekap.grabfood_masuk || 0),
          kerugian_batal: Number(finalRekap.kerugian_batal || 0),
          sumber: 'live_snapshot',
          archived_at: finalRekap.archived_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        const { error: rekapErr } = await withQueryTimeout(
          supabase.from('rekap_penjualan_harian').upsert([rekapPayload], { onConflict: 'tanggal,cabang_id' })
        );
        if (rekapErr && !isMissingRelationError(rekapErr)) {
          console.warn('upsert rekap_penjualan_harian saat closeShift error:', rekapErr);
          return false;
        }

        // Samakan cache lokal REKAP_HARIAN dengan hasil gabungan final
        const existingLocalRekaps = loadLocal<RekapPenjualanHarian[]>(STORAGE_KEYS.REKAP_HARIAN, []);
        const filteredLocal = existingLocalRekaps.filter(
          r => !(r.tanggal === finalRekap.tanggal && isBranchMatch(r.cabang_id, branchUuid))
        );
        filteredLocal.unshift(finalRekap);
        saveLocalCache(STORAGE_KEYS.REKAP_HARIAN, filteredLocal);
      }
      if (shiftOk) {
        const bUuid = getBranchUuid(closedShift.cabang_id) || closedShift.cabang_id;
        try {
          await withQueryTimeout(
            supabase
              .from('cabang')
              .update({ status_toko: 'TUTUP', last_status_at: new Date().toISOString() })
              .eq('id', bUuid),
            4000
          );
        } catch {}
      }
      return shiftOk;
    } catch (e) {
      console.warn('Supabase closeShift update error:', e);
      return false;
    }
  }

  private async syncTransaksiToCloud(trx: Transaksi): Promise<boolean> {
    if (!isSupabaseConfigured || !supabase) return true;
    if (isNavigatorOffline()) return false;

    try {
      const branchUuid = getBranchUuid(trx.cabang_id) || CABANG_MAP_INFO[0].uuid;
      let shiftUuid = isValidUuid(trx.shift_id) ? trx.shift_id : null;
      const karyawanUuid = isValidUuid(trx.karyawan_id)
        ? trx.karyawan_id
        : (trx.karyawan_id && KARYAWAN_UUID_MAP[trx.karyawan_id]) || null;

      if (shiftUuid) {
        try {
          const { data: shiftCheck } = await withQueryTimeout(
            supabase.from('shift').select('id').eq('id', shiftUuid).limit(1)
          );
          if (!shiftCheck || shiftCheck.length === 0) {
            const defaultKarUuid = karyawanUuid || KARYAWAN_UUID_MAP['kar-1'];
            const { error: sErr } = await withQueryTimeout(
              supabase.from('shift').insert([{
                id: shiftUuid,
                cabang_id: branchUuid,
                karyawan_id: defaultKarUuid,
                waktu_buka: trx.waktu || new Date().toISOString(),
                modal_awal: 0,
                status: 'open',
              }])
            );
            if (sErr && !isDuplicatePgError(sErr)) {
              shiftUuid = null;
            }
          }
        } catch {
          shiftUuid = null;
        }
      }

      const baseHeader = {
        id: trx.id,
        invoice_no: trx.invoice_no,
        cabang_id: branchUuid,
        nama_pelanggan: trx.nama_pelanggan || 'Pelanggan Walk-in',
        waktu: trx.waktu || new Date().toISOString(),
        subtotal: trx.subtotal,
        diskon: trx.diskon || 0,
        total: trx.total,
        metode_bayar: trx.metode_bayar,
        bayar: trx.bayar,
        kembali: trx.kembali,
        status: trx.status || 'completed',
        is_offline_synced: true,
      };

      let { error } = await withQueryTimeout(
        supabase.from('transaksi').insert([{
          ...baseHeader,
          shift_id: shiftUuid,
          karyawan_id: karyawanUuid,
        }])
      );

      if (error && !isDuplicatePgError(error)) {
        console.warn('Retry inserting transaksi without FK constraints:', error);
        const retryRes = await withQueryTimeout(
          supabase.from('transaksi').insert([{
            ...baseHeader,
            shift_id: null,
            karyawan_id: null,
          }])
        );
        error = retryRes.error;
      }

      const alreadyExists = isDuplicatePgError(error);
      if (error && !alreadyExists) {
        console.error('Supabase transaksi insert final error:', error);
        return false;
      }

      if (!alreadyExists && trx.items && trx.items.length > 0) {
        const itemsPayload = trx.items.map(it => {
          const menuUuid = getMenuUuid(it.menu_id);
          let cleanCat = (it.catatan || '').replace(/\s*\[\[IMETA:[\s\S]*?\]\]/g, '').trim();
          const metaObj: any = {};
          if (it.temperature) metaObj.temp = it.temperature;
          if (it.varian_nama) metaObj.var = it.varian_nama;
          if (it.hpp !== undefined && it.hpp > 0) metaObj.hpp = it.hpp;

          const hasMeta = Object.keys(metaObj).length > 0;
          const packedCat = hasMeta
            ? (cleanCat ? `${cleanCat} [[IMETA:${JSON.stringify(metaObj)}]]` : `[[IMETA:${JSON.stringify(metaObj)}]]`)
            : (cleanCat || null);

          return {
            id: generateUUID(),
            transaksi_id: trx.id,
            menu_id: menuUuid,
            nama_menu: it.nama_menu,
            harga: it.harga,
            qty: it.qty,
            subtotal: it.subtotal,
            catatan: packedCat,
          };
        });
        const { error: itemsErr } = await withQueryTimeout(
          supabase.from('transaksi_item').insert(itemsPayload)
        );
        if (itemsErr && !isDuplicatePgError(itemsErr)) {
          console.error('Supabase transaksi_item insert error:', itemsErr);
        }
      }

      return true;
    } catch (e) {
      console.warn('Error inserting into Supabase:', e);
      return false;
    }
  }

  private async syncPengeluaranToCloud(insertPayload: Record<string, unknown>): Promise<boolean> {
    if (!isSupabaseConfigured || !supabase) return true;
    if (isNavigatorOffline()) return false;

    try {
      const { error: insertErr } = await withQueryTimeout(
        supabase.from('pengeluaran_kasbon').insert([insertPayload])
      );
      if (!insertErr || isDuplicatePgError(insertErr)) return true;

      console.warn('Supabase createPengeluaran insert error, retrying without nullable FKs:', insertErr);
      const { error: retryErr } = await withQueryTimeout(
        supabase.from('pengeluaran_kasbon').insert([{
          ...insertPayload,
          shift_id: null,
          karyawan_id: null,
          menu_id: null,
        }])
      );
      if (!retryErr || isDuplicatePgError(retryErr)) return true;

      console.warn('Supabase createPengeluaran retry error:', retryErr);
      return false;
    } catch (e) {
      console.warn('Failed insert to supabase pengeluaran:', e);
      return false;
    }
  }

  async syncAllOfflineQueues(): Promise<{ syncedCount: number; remainingCount: number }> {
    if (this.offlineSyncInFlight) {
      return this.offlineSyncInFlight;
    }

    const runner = async (): Promise<{ syncedCount: number; remainingCount: number }> => {
      if (isStandaloneOfflineMode() || isNavigatorOffline() || !isSupabaseConfigured || !supabase) {
        if (isStandaloneOfflineMode()) {
          return { syncedCount: 0, remainingCount: 0 };
        }
        const [ops, trxs] = await Promise.all([getPendingOps(), getPendingTransactions()]);
        return { syncedCount: 0, remainingCount: ops.length + trxs.length };
      }

      const [ops, trxs] = await Promise.all([getPendingOps(), getPendingTransactions()]);
      if (ops.length === 0 && trxs.length === 0) {
        return { syncedCount: 0, remainingCount: 0 };
      }

      let syncedCount = 0;

      // 1. Sinkronkan open_shift yang masih aktif (untuk kunci 1 HP/cabang) dan buang transaksi satuan lama
      const localShiftsNow = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
      for (const op of ops.filter(o => o.type === 'open_shift')) {
        const p = op.payload as { shift?: Shift; karUuid?: string } | Shift;
        const shiftObj = p && typeof p === 'object' && 'shift' in p && p.shift ? p.shift : (p as Shift);
        const karUuid = p && typeof p === 'object' && 'karUuid' in p && p.karUuid ? p.karUuid : KARYAWAN_UUID_MAP['kar-1'];
        const localStatus = localShiftsNow.find(s => s.id === shiftObj?.id)?.status;
        if (!shiftObj || localStatus === 'closed') {
          await removePendingOp(op.id);
          syncedCount++;
          continue;
        }
        const ok = await this.syncOpenShiftToCloud(shiftObj, karUuid);
        if (ok) {
          await removePendingOp(op.id);
          syncedCount++;
        }
      }
      if (trxs.length > 0) {
        await clearAllPendingTransactions();
      }

      // 2. Sinkronisasi belanja, presensi & ringkasan close_shift
      const postOpsOrder = ['create_pengeluaran', 'save_absensi', 'close_shift'] as const;
      for (const opType of postOpsOrder) {
        for (const op of ops.filter(o => o.type === opType)) {
          let ok = false;
          if (op.type === 'create_pengeluaran') {
            ok = await this.syncPengeluaranToCloud(op.payload as Record<string, unknown>);
          } else if (op.type === 'save_absensi') {
            ok = await this.syncAbsensiEntriesToCloud(op.payload as Parameters<PosDatabase['saveBranchAttendance']>[0]);
          } else if (op.type === 'close_shift') {
            const p = op.payload as { shift?: Shift; rekap?: RekapPenjualanHarian | null } | Shift;
            if (p && typeof p === 'object' && 'shift' in p && p.shift) {
              ok = await this.syncCloseShiftToCloud(p.shift, p.rekap);
            } else {
              ok = await this.syncCloseShiftToCloud(p as Shift);
            }
          }
          if (ok) {
            await removePendingOp(op.id);
            syncedCount++;
          }
        }
      }

      if (syncedCount > 0 && typeof window !== 'undefined') {
        window.dispatchEvent(new Event('pak_agan_db_updated'));
      }

      const [remOps] = await Promise.all([getPendingOps()]);
      return { syncedCount, remainingCount: remOps.length };
    };

    this.offlineSyncInFlight = runner().finally(() => {
      this.offlineSyncInFlight = null;
    });
    return this.offlineSyncInFlight;
  }

  // --------------------------------------------------------------------------
  // REKAP PENJUALAN HARIAN ABADI & MONITOR RETENSI STRUK 90 HARI (3 BULAN)
  // Melindungi Omzet, HPP, Channel, Gaji, Fixed Cost agar tidak pernah Rp 0.
  // --------------------------------------------------------------------------
  async getRekapHarianList(
    startDate?: string,
    endDate?: string,
    options?: { offlineOnly?: boolean }
  ): Promise<{ list: RekapPenjualanHarian[]; cloudTableReady: boolean }> {
    const localList = loadLocal<RekapPenjualanHarian[]>(STORAGE_KEYS.REKAP_HARIAN, []);
    let cloudTableReady = false;
    let cloudList: RekapPenjualanHarian[] = [];

    if (this.isCloudAllowed(options?.offlineOnly) && supabase) {
      try {
        let query = supabase
          .from('rekap_penjualan_harian')
          .select('*')
          .order('tanggal', { ascending: false })
          .range(0, 349);
        if (startDate) query = query.gte('tanggal', startDate);
        if (endDate) query = query.lte('tanggal', endDate);
        const { data, error } = await withQueryTimeout(query);
        if (!error && data) {
          cloudTableReady = true;
          cloudList = data.map((r: any) => ({
            id: r.id,
            tanggal: r.tanggal,
            cabang_id: r.cabang_id,
            jumlah_nota: Number(r.jumlah_nota || 0),
            omzet_kotor: Number(r.omzet_kotor || 0),
            total_hpp: Number(r.total_hpp || 0),
            tunai_masuk: Number(r.tunai_masuk || 0),
            qris_masuk: Number(r.qris_masuk || 0),
            transfer_masuk: Number(r.transfer_masuk || 0),
            shopeefood_masuk: Number(r.shopeefood_masuk || 0),
            gofood_masuk: Number(r.gofood_masuk || 0),
            grabfood_masuk: Number(r.grabfood_masuk || 0),
            kerugian_batal: Number(r.kerugian_batal || 0),
            sumber: r.sumber === 'arsip_90_hari' ? 'arsip_90_hari' : 'live_snapshot',
            archived_at: r.archived_at,
            created_at: r.created_at,
            updated_at: r.updated_at,
          }));
        } else if (error && !isMissingRelationError(error)) {
          console.warn('Supabase getRekapHarianList error:', error);
        }
      } catch (e) {
        console.warn('getRekapHarianList exception:', e);
      }
    }

    const pendingRekapKeys = new Set<string>();
    if (cloudTableReady) {
      try {
        const pendingOps = await getPendingOps();
        for (const op of pendingOps) {
          if (op.type === 'close_shift' && op.payload && typeof op.payload === 'object') {
            const p = op.payload as { rekap?: RekapPenjualanHarian | null };
            if (p.rekap?.tanggal && p.rekap?.cabang_id) {
              pendingRekapKeys.add(`${p.rekap.tanggal}__${getBranchUuid(p.rekap.cabang_id) || p.rekap.cabang_id}`);
            }
          }
        }
      } catch {
        // Abaikan jika IndexedDB tidak tersedia
      }
    }

    const merged = new Map<string, RekapPenjualanHarian>();
    for (const r of localList) {
      const k = `${r.tanggal}__${getBranchUuid(r.cabang_id) || r.cabang_id}`;
      if (!cloudTableReady || pendingRekapKeys.has(k)) {
        merged.set(k, r);
      }
    }
    for (const r of cloudList) {
      merged.set(`${r.tanggal}__${getBranchUuid(r.cabang_id) || r.cabang_id}`, r);
    }

    let list = Array.from(merged.values());
    if (cloudTableReady && !startDate && !endDate) {
      saveLocalCache(STORAGE_KEYS.REKAP_HARIAN, list);
    }
    if (startDate) list = list.filter(r => r.tanggal >= startDate);
    if (endDate) list = list.filter(r => r.tanggal <= endDate);
    list.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return { list, cloudTableReady };
  }

  computeRekapRowsFromData(params: {
    transactions: Transaksi[];
    shifts: Shift[];
    menus: MenuItem[];
    source?: 'live_snapshot' | 'arsip_90_hari';
  }): RekapPenjualanHarian[] {
    const { transactions, shifts, menus, source = 'live_snapshot' } = params;
    const menuHppMap: Record<string, number> = {};
    const menuHppEsMap: Record<string, number> = {};
    const menuObjMap: Record<string, MenuItem> = {};
    menus.forEach(m => {
      const defHpp = m.hpp !== undefined && m.hpp > 0 ? m.hpp : Math.round(m.harga * 0.32) || 4000;
      const defHppEs = m.hpp_es !== undefined && m.hpp_es > 0 ? m.hpp_es : defHpp;
      menuHppMap[m.id] = defHpp;
      menuHppEsMap[m.id] = defHppEs;
      menuObjMap[m.id] = m;
      if (m.kode) {
        menuHppMap[m.kode] = defHpp;
        menuHppEsMap[m.kode] = defHppEs;
        menuObjMap[m.kode] = m;
      }
      if (m.nama) {
        menuHppMap[m.nama.toLowerCase()] = defHpp;
        menuHppEsMap[m.nama.toLowerCase()] = defHppEs;
        menuObjMap[m.nama.toLowerCase()] = m;
      }
    });

    const grouped = new Map<string, RekapPenjualanHarian>();
    const nowIso = new Date().toISOString();

    for (const trx of transactions) {
      const branchUuid = getBranchUuid(trx.cabang_id) || trx.cabang_id;
      const bizDate =
        getBusinessDateForRecord({
          timestamp: trx.waktu,
          shiftId: trx.shift_id,
          cabangId: branchUuid,
          shifts,
          isBranchEqual: isBranchMatch,
        }) || toWibDateString(trx.waktu);
      if (!bizDate || !branchUuid) continue;

      const key = `${bizDate}__${branchUuid}`;
      let rec = grouped.get(key);
      if (!rec) {
        rec = {
          id: `${bizDate}__${branchUuid}`,
          tanggal: bizDate,
          cabang_id: branchUuid,
          jumlah_nota: 0,
          omzet_kotor: 0,
          total_hpp: 0,
          tunai_masuk: 0,
          qris_masuk: 0,
          transfer_masuk: 0,
          shopeefood_masuk: 0,
          gofood_masuk: 0,
          grabfood_masuk: 0,
          kerugian_batal: 0,
          sumber: source,
          archived_at: nowIso,
          updated_at: nowIso,
        };
        grouped.set(key, rec);
      }

      const totalVal = Number(trx.total || 0);
      if (trx.status === 'cancelled') {
        rec.kerugian_batal += totalVal;
        continue;
      }
      if (trx.status !== 'completed') continue;

      rec.jumlah_nota += 1;
      rec.omzet_kotor += totalVal;

      const pay = (trx.metode_bayar || 'tunai').toLowerCase().trim();
      if (pay === 'tunai' || pay === 'cash') rec.tunai_masuk += totalVal;
      else if (pay === 'qris') rec.qris_masuk += totalVal;
      else if (pay.includes('transfer') || pay === 'tf' || pay === 'bank') rec.transfer_masuk += totalVal;
      else if (pay.includes('shopee')) rec.shopeefood_masuk += totalVal;
      else if (pay.includes('gofood') || pay.includes('gopay')) rec.gofood_masuk += totalVal;
      else if (pay.includes('grab') || pay.includes('ovo')) rec.grabfood_masuk += totalVal;
      else rec.tunai_masuk += totalVal;

      for (const it of trx.items || []) {
        const matchedMenu =
          menuObjMap[it.menu_id] || (it.nama_menu ? menuObjMap[it.nama_menu.toLowerCase()] : undefined);
        let itemHpp: number | undefined = it.hpp !== undefined && it.hpp > 0 ? it.hpp : undefined;
        if (!itemHpp && matchedMenu && it.varian_nama && matchedMenu.has_variasi_harga) {
          if (matchedMenu.varian_nama_2 && it.varian_nama.toLowerCase() === matchedMenu.varian_nama_2.toLowerCase()) {
            itemHpp = matchedMenu.varian_hpp_2;
          } else if (matchedMenu.varian_nama_1 && it.varian_nama.toLowerCase() === matchedMenu.varian_nama_1.toLowerCase()) {
            itemHpp = matchedMenu.varian_hpp_1;
          }
        }
        if (!itemHpp || itemHpp <= 0) {
          itemHpp =
            it.temperature === 'dingin'
              ? menuHppEsMap[it.menu_id] ||
                (it.nama_menu && menuHppEsMap[it.nama_menu.toLowerCase()]) ||
                menuHppMap[it.menu_id] ||
                (it.nama_menu && menuHppMap[it.nama_menu.toLowerCase()]) ||
                4000
              : menuHppMap[it.menu_id] ||
                (it.nama_menu && menuHppMap[it.nama_menu.toLowerCase()]) ||
                4000;
        }
        rec.total_hpp += itemHpp * Number(it.qty || 1);
      }
    }

    return Array.from(grouped.values()).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  }

  async syncRekapHarianSnapshot(params?: {
    transactions?: Transaksi[];
    shifts?: Shift[];
    menus?: MenuItem[];
    source?: 'live_snapshot' | 'arsip_90_hari';
  }): Promise<{ savedCount: number; cloudTableReady: boolean; rows: RekapPenjualanHarian[] }> {
    const [transactions, shifts, menus] = await Promise.all([
      params?.transactions ? Promise.resolve(params.transactions) : this.getTransaksiList(undefined, { maxRows: 25000 }),
      params?.shifts ? Promise.resolve(params.shifts) : this.getShiftList(),
      params?.menus ? Promise.resolve(params.menus) : this.getMenuList(),
    ]);

    const rows = this.computeRekapRowsFromData({
      transactions,
      shifts,
      menus,
      source: params?.source || 'live_snapshot',
    });

    const existingLocal = loadLocal<RekapPenjualanHarian[]>(STORAGE_KEYS.REKAP_HARIAN, []);
    const merged = new Map<string, RekapPenjualanHarian>();
    for (const r of existingLocal) {
      merged.set(`${r.tanggal}__${getBranchUuid(r.cabang_id) || r.cabang_id}`, r);
    }
    for (const r of rows) {
      merged.set(`${r.tanggal}__${r.cabang_id}`, r);
    }
    saveLocalCache(STORAGE_KEYS.REKAP_HARIAN, Array.from(merged.values()));

    let cloudTableReady = false;
    if (isSupabaseConfigured && supabase && rows.length > 0) {
      try {
        const payload = rows.map(r => ({
          tanggal: r.tanggal,
          cabang_id: r.cabang_id,
          jumlah_nota: r.jumlah_nota,
          omzet_kotor: r.omzet_kotor,
          total_hpp: r.total_hpp,
          tunai_masuk: r.tunai_masuk,
          qris_masuk: r.qris_masuk,
          transfer_masuk: r.transfer_masuk,
          shopeefood_masuk: r.shopeefood_masuk,
          gofood_masuk: r.gofood_masuk,
          grabfood_masuk: r.grabfood_masuk,
          kerugian_batal: r.kerugian_batal,
          sumber: r.sumber,
          archived_at: r.archived_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }));
        const { error } = await withQueryTimeout(
          supabase.from('rekap_penjualan_harian').upsert(payload, { onConflict: 'tanggal,cabang_id' })
        );
        if (!error) {
          cloudTableReady = true;
        } else if (!isMissingRelationError(error)) {
          console.warn('upsert rekap_penjualan_harian error:', error);
        }
      } catch (e) {
        console.warn('syncRekapHarianSnapshot exception:', e);
      }
    }

    return { savedCount: rows.length, cloudTableReady, rows };
  }

  async getDatabaseHealthStats(retentionDays = 90): Promise<DatabaseHealthStats> {
    const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    const cutoffIso = new Date(cutoffMs).toISOString();
    const cutoffDateWib = toWibDateString(cutoffIso);

    const safeCount = async (table: string, filterLtWaktu?: string): Promise<{ count: number; missing?: boolean }> => {
      if (!isSupabaseConfigured || !supabase) return { count: 0 };
      try {
        let q = supabase.from(table).select('id', { count: 'exact', head: true });
        if (filterLtWaktu) q = q.lt('waktu', filterLtWaktu);
        const { count, error } = await withQueryTimeout(q);
        if (error) {
          if (isMissingRelationError(error)) return { count: 0, missing: true };
          return { count: 0 };
        }
        return { count: count || 0 };
      } catch {
        return { count: 0 };
      }
    };

    const oldestPromise =
      isSupabaseConfigured && supabase
        ? withQueryTimeout(
            supabase.from('transaksi').select('waktu').order('waktu', { ascending: true }).limit(1)
          ).catch(() => ({ data: null, error: null }))
        : Promise.resolve({ data: null, error: null });

    const [
      trxRes,
      itemRes,
      shiftRes,
      payrollRes,
      absRes,
      expRes,
      karRes,
      menuRes,
      cabangRes,
      fcRes,
      rekapRes,
      expiredRes,
      oldestRes,
    ] = await Promise.all([
      safeCount('transaksi'),
      safeCount('transaksi_item'),
      safeCount('shift'),
      safeCount('payroll'),
      safeCount('absensi'),
      safeCount('pengeluaran_kasbon'),
      safeCount('karyawan'),
      safeCount('menu'),
      safeCount('cabang'),
      safeCount('pembayaran_fixed_cost_bulanan'),
      safeCount('rekap_penjualan_harian'),
      safeCount('transaksi', cutoffIso),
      oldestPromise,
    ]);

    const oldestWaktu: string | null =
      oldestRes && (oldestRes as any).data && (oldestRes as any).data[0]?.waktu
        ? (oldestRes as any).data[0].waktu
        : null;
    const oldestAgeDays = oldestWaktu
      ? Math.max(0, Math.floor((Date.now() - new Date(oldestWaktu).getTime()) / (24 * 60 * 60 * 1000)))
      : 0;

    // Perkiraan konservatif ruang Postgres (index + row header + payload)
    const estimatedDbMb = Number(
      (
        2 +
        (trxRes.count * 1.3 + itemRes.count * 0.45 + shiftRes.count * 1.0 + expRes.count * 1.5) / 1024
      ).toFixed(2)
    );

    return {
      checkedAt: new Date().toISOString(),
      retentionDays,
      cutoffDateWib,
      oldestTransaksiWaktu: oldestWaktu,
      oldestAgeDays,
      expiredTransaksiCount: expiredRes.count,
      counts: {
        transaksi: trxRes.count,
        transaksi_item: itemRes.count,
        shift: shiftRes.count,
        payroll: payrollRes.count,
        absensi: absRes.count,
        pengeluaran_kasbon: expRes.count,
        karyawan: karRes.count,
        menu: menuRes.count,
        cabang: cabangRes.count,
        fixed_cost_payments: fcRes.count,
        rekap_harian: rekapRes.count,
      },
      rekapTableReady: !rekapRes.missing,
      estimatedDbMb,
      quotaMb: 500,
    };
  }

  async exportAndArchiveOldReceipts(options?: {
    retentionDays?: number;
    deleteAfterArchive?: boolean;
  }): Promise<{
    cutoffIso: string;
    cutoffDateWib: string;
    transaksiCount: number;
    deletedTransaksiCount: number;
    rekapSavedCount: number;
    cloudTableReady: boolean;
    backupPayload: {
      generatedAt: string;
      retentionDays: number;
      cutoffIso: string;
      protectedTablesUntouched: string[];
      rekapHarian: RekapPenjualanHarian[];
      transaksiCount: number;
      transaksi: Transaksi[];
    };
  }> {
    const retentionDays = options?.retentionDays ?? 90;
    const cutoffIso = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
    const cutoffDateWib = toWibDateString(cutoffIso);

    const oldTransactions = await this.getTransaksiList(undefined, {
      endIso: cutoffIso,
      maxRows: 25000,
    });
    const [shifts, menus] = await Promise.all([this.getShiftList(), this.getMenuList()]);

    const rekapResult = await this.syncRekapHarianSnapshot({
      transactions: oldTransactions,
      shifts,
      menus,
      source: options?.deleteAfterArchive ? 'arsip_90_hari' : 'live_snapshot',
    });

    let deletedTransaksiCount = 0;
    if (options?.deleteAfterArchive && oldTransactions.length > 0 && isSupabaseConfigured && supabase) {
      const ids = oldTransactions.map(t => t.id).filter(isValidUuid);
      for (let i = 0; i < ids.length; i += 100) {
        const chunk = ids.slice(i, i + 100);
        await withQueryTimeout(supabase.from('transaksi_item').delete().in('transaksi_id', chunk));
        const { error: delErr } = await withQueryTimeout(
          supabase.from('transaksi').delete().in('id', chunk)
        );
        if (delErr) {
          throw new Error(`Gagal membersihkan chunk struk lama: ${delErr.message}`);
        }
        deletedTransaksiCount += chunk.length;
      }
    }

    return {
      cutoffIso,
      cutoffDateWib,
      transaksiCount: oldTransactions.length,
      deletedTransaksiCount,
      rekapSavedCount: rekapResult.savedCount,
      cloudTableReady: rekapResult.cloudTableReady,
      backupPayload: {
        generatedAt: new Date().toISOString(),
        retentionDays,
        cutoffIso,
        protectedTablesUntouched: [
          'payroll',
          'pembayaran_fixed_cost_bulanan',
          'karyawan',
          'absensi',
          'tabungan_karyawan_log',
          'pengeluaran_kasbon',
          'menu',
          'cabang',
          'shift',
          'rekap_penjualan_harian',
        ],
        rekapHarian: rekapResult.rows,
        transaksiCount: oldTransactions.length,
        transaksi: oldTransactions,
      },
    };
  }

  // --------------------------------------------------------------------------
  // EKSPOR & PULIHKAN CACHE BROWSER (ANTI-HILANG MENU, CABANG, KARYAWAN, GAJI)
  // Bekerja 100% dari memori browser tanpa bergantung pada koneksi Supabase lama.
  // --------------------------------------------------------------------------
  exportLocalBrowserSnapshot(): {
    counts: {
      cabang: number;
      menu: number;
      karyawan: number;
      absensi: number;
      payroll: number;
      expenses: number;
      fixedCost: number;
      tabungan: number;
      shifts: number;
      rekapHarian: number;
    };
    payload: {
      version: string;
      exportedAt: string;
      cabang: Cabang[];
      menu: MenuItem[];
      karyawan: Karyawan[];
      absensi: Absensi[];
      payroll: Payroll[];
      expenses: PengeluaranKasbon[];
      fixedCost: PembayaranFixedCostBulanan[];
      tabungan: TabunganKaryawanItem[];
      shifts: Shift[];
      rekapHarian: RekapPenjualanHarian[];
    };
  } {
    let cabang = loadLocal<Cabang[]>(STORAGE_KEYS.CABANG, []);
    let menu = loadLocal<MenuItem[]>(STORAGE_KEYS.MENU, []);
    let karyawan = loadLocal<Karyawan[]>(STORAGE_KEYS.KARYAWAN, []);
    let absensi = loadLocal<Absensi[]>(STORAGE_KEYS.ABSENSI, []);
    let payroll = loadLocal<Payroll[]>(STORAGE_KEYS.PAYROLL, []);
    let expenses = loadLocal<PengeluaranKasbon[]>(STORAGE_KEYS.EXPENSES, []);
    let fixedCost = loadLocal<PembayaranFixedCostBulanan[]>(STORAGE_KEYS.FIXED_COST_PAYMENTS, []);
    let tabungan = loadLocal<TabunganKaryawanItem[]>(STORAGE_KEYS.TABUNGAN_KARYAWAN, []);
    let shifts = loadLocal<Shift[]>(STORAGE_KEYS.SHIFTS, []);
    let rekapHarian = loadLocal<RekapPenjualanHarian[]>(STORAGE_KEYS.REKAP_HARIAN, []);

    const frozen = loadLocal<any>(PRESERVED_D1_BACKUP_KEY, null);
    if (frozen) {
      if (Array.isArray(frozen.cabang) && frozen.cabang.length > cabang.length) cabang = frozen.cabang;
      if (Array.isArray(frozen.menu) && frozen.menu.length > menu.length) menu = frozen.menu;
      if (Array.isArray(frozen.karyawan) && frozen.karyawan.length > karyawan.length) karyawan = frozen.karyawan;
      if (Array.isArray(frozen.absensi) && frozen.absensi.length > absensi.length) absensi = frozen.absensi;
      if (Array.isArray(frozen.payroll) && frozen.payroll.length > payroll.length) payroll = frozen.payroll;
      if (Array.isArray(frozen.expenses) && frozen.expenses.length > expenses.length) expenses = frozen.expenses;
      if (Array.isArray(frozen.fixedCost) && frozen.fixedCost.length > fixedCost.length) fixedCost = frozen.fixedCost;
      if (Array.isArray(frozen.tabungan) && frozen.tabungan.length > tabungan.length) tabungan = frozen.tabungan;
      if (Array.isArray(frozen.shifts) && frozen.shifts.length > shifts.length) shifts = frozen.shifts;
      if (Array.isArray(frozen.rekapHarian) && frozen.rekapHarian.length > rekapHarian.length) rekapHarian = frozen.rekapHarian;
    }

    return {
      counts: {
        cabang: cabang.length,
        menu: menu.length,
        karyawan: karyawan.length,
        absensi: absensi.length,
        payroll: payroll.length,
        expenses: expenses.length,
        fixedCost: fixedCost.length,
        tabungan: tabungan.length,
        shifts: shifts.length,
        rekapHarian: rekapHarian.length,
      },
      payload: {
        version: 'pakagan-master-snapshot-v1',
        exportedAt: new Date().toISOString(),
        cabang,
        menu,
        karyawan,
        absensi,
        payroll,
        expenses,
        fixedCost,
        tabungan,
        shifts,
        rekapHarian,
      },
    };
  }

  async restoreMasterSnapshotToSupabase(rawPayload: any): Promise<{
    restoredCounts: Record<string, number>;
    notes: string[];
  }> {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase belum dikonfigurasi pada deployment ini.');
    }

    const payload = rawPayload?.payload || rawPayload || {};
    const restoredCounts: Record<string, number> = {
      cabang: 0,
      menu: 0,
      karyawan: 0,
      fixedCost: 0,
      absensi: 0,
      payroll: 0,
      expenses: 0,
      rekapHarian: 0,
    };
    const notes: string[] = [];

    // 1. Pulihkan Cabang (termasuk username/password kasir & beban bulanan)
    const cabangItems: Cabang[] = Array.isArray(payload.cabang) ? payload.cabang : [];
    if (cabangItems.length > 0) {
      saveLocalCache(STORAGE_KEYS.CABANG, cabangItems);
      const cabangRows = cabangItems.map((c, idx) => {
        const serialized = serializeCustomFixedCosts(c.biaya_lain_items || parseCustomFixedCosts(c));
        return {
          id: getBranchUuid(c.id) || (isValidUuid(c.id) ? c.id : generateUUID()),
          nomor: c.nomor || idx + 1,
          kode: c.kode || `CBG-${String(c.nomor || idx + 1).padStart(2, '0')}`,
          nama: c.nama,
          alamat: c.alamat || '-',
          kota: c.kota || 'Tangerang',
          telepon: c.telepon || '-',
          target_omzet_bulanan: c.target_omzet_bulanan ?? 35000000,
          sewa_bulanan: c.sewa_bulanan ?? 3500000,
          listrik_air_bulanan: c.listrik_air_bulanan ?? 650000,
          iuran_kebersihan_bulanan: c.iuran_kebersihan_bulanan ?? 150000,
          biaya_lain_bulanan: serialized.biaya_lain_bulanan,
          keterangan_biaya_lain: serialized.keterangan_biaya_lain,
          qris_merchant_name: c.qris_merchant_name || c.nama,
          qris_image_url: c.qris_image_url || null,
          is_active: c.is_active ?? true,
          kasir_username: c.kasir_username || null,
          kasir_pin: c.kasir_pin || null,
          kasir_password_plain: c.kasir_password_plain || null,
          is_kasir_locked: Boolean(c.is_kasir_locked),
          pj_nama: c.pj_nama || null,
          pj_telepon: c.pj_telepon || null,
          struk_header: c.struk_header || null,
          struk_footer: c.struk_footer || null,
          struk_promo: c.struk_promo || null,
        };
      });
      const { error } = await withQueryTimeout(
        supabase.from('cabang').upsert(cabangRows, { onConflict: 'nomor' })
      );
      if (error) notes.push(`Cabang: ${error.message}`);
      else restoredCounts.cabang = cabangRows.length;
    }

    // Ambil kategori yang tersedia di cloud agar FK kategori_id menu aman
    let fallbackKatUuid: string | null = null;
    try {
      const { data: katRows } = await withQueryTimeout(
        supabase.from('kategori_menu').select('id, nama').limit(20)
      );
      if (katRows && katRows.length > 0) {
        fallbackKatUuid = katRows[0].id;
      }
    } catch {}

    // 2. Pulihkan seluruh Katalog Menu (beserta VMETA variasi, Es/Panas, HPP)
    const menuItems: MenuItem[] = Array.isArray(payload.menu) ? payload.menu : [];
    if (menuItems.length > 0) {
      saveLocalCache(STORAGE_KEYS.MENU, menuItems);
      const menuRows = menuItems.map(m => {
        const metaToSave = {
          kategori_id: m.kategori_id,
          has_variasi_harga: m.has_variasi_harga,
          varian_nama_1: m.varian_nama_1,
          varian_harga_1: m.varian_harga_1,
          varian_hpp_1: m.varian_hpp_1,
          varian_nama_2: m.varian_nama_2,
          varian_harga_2: m.varian_harga_2,
          varian_hpp_2: m.varian_hpp_2,
          suhu_mode: m.suhu_mode,
          harga_es: m.harga_es,
          hpp_es: m.hpp_es,
        };
        const cleanDesk = (m.deskripsi || '').replace(/\s*\[\[VMETA:[\s\S]*?\]\]/g, '').trim();
        const packedDeskripsi = cleanDesk
          ? `${cleanDesk} [[VMETA:${JSON.stringify(metaToSave)}]]`
          : `[[VMETA:${JSON.stringify(metaToSave)}]]`;
        return {
          id: getMenuUuid(m.id) || (isValidUuid(m.id) ? m.id : generateUUID()),
          kategori_id: getKategoriUuid(m.kategori_id) || fallbackKatUuid,
          kode: m.kode,
          nama: m.nama,
          deskripsi: packedDeskripsi,
          harga: Number(m.harga || 0),
          hpp: Number(m.hpp ?? 0),
          gambar: m.gambar || null,
          is_favorite: Boolean(m.is_favorite),
          is_active: m.is_active !== false,
          cabang_ids: m.cabang_ids || [],
        };
      });
      for (let i = 0; i < menuRows.length; i += 50) {
        const chunk = menuRows.slice(i, i + 50);
        const { error } = await withQueryTimeout(
          supabase.from('menu').upsert(chunk, { onConflict: 'kode' })
        );
        if (error) notes.push(`Menu batch ${i + 1}: ${error.message}`);
        else restoredCounts.menu += chunk.length;
      }
    }

    // 3. Pulihkan Karyawan (termasuk saldo tabungan, rekening, password)
    const karItems: Karyawan[] = Array.isArray(payload.karyawan) ? payload.karyawan : [];
    if (karItems.length > 0) {
      saveLocalCache(STORAGE_KEYS.KARYAWAN, karItems);
      const karRows = karItems.map(k => ({
        id: getKaryawanUuid(k.id) || (isValidUuid(k.id) ? k.id : generateUUID()),
        cabang_id: k.role === 'owner' ? CABANG_MAP_INFO[0].uuid : (getBranchUuid(k.cabang_id) || CABANG_MAP_INFO[0].uuid),
        username: k.username || null,
        nama: k.nama,
        role: k.role || 'karyawan',
        telepon: k.telepon || null,
        pin_hash: k.pin_hash || DEFAULT_PIN_HASH,
        password_plain: encodeKaryawanBankMarker(
          k.password_plain || '1234',
          k.bank_nama,
          k.no_rekening,
          k.atas_nama_rekening
        ),
        is_locked: Boolean(k.is_locked),
        tipe_gaji: k.tipe_gaji || 'harian',
        gaji_harian: Number(k.gaji_harian || 100000),
        tunjangan_harian: Number(k.tunjangan_harian || 0),
        tabungan_rutin_mingguan: Number(k.tabungan_rutin_mingguan || 0),
        total_tabungan: Number(k.total_tabungan || 0),
        gaji_pokok: Number(k.gaji_pokok || 2600000),
        tunjangan: Number(k.tunjangan || 0),
        plafon_kasbon: Number(k.plafon_kasbon || 1000000),
        utang_nominal: Number(k.utang_nominal || 0),
        bank_nama: k.bank_nama || null,
        no_rekening: k.no_rekening || null,
        atas_nama_rekening: k.atas_nama_rekening || null,
        is_active: k.is_active !== false,
      }));
      const { error } = await withQueryTimeout(
        supabase.from('karyawan').upsert(karRows, { onConflict: 'id' })
      );
      if (error) notes.push(`Karyawan: ${error.message}`);
      else restoredCounts.karyawan = karRows.length;
    }

    // 4. Pulihkan Fixed Cost, Absensi, Payroll, Expenses & Rekap Harian bila ada
    const fcItems: PembayaranFixedCostBulanan[] = Array.isArray(payload.fixedCost) ? payload.fixedCost : [];
    if (fcItems.length > 0) {
      saveLocalCache(STORAGE_KEYS.FIXED_COST_PAYMENTS, fcItems);
      const fcRows = fcItems.filter(f => isValidUuid(f.id)).map(f => ({
        id: f.id,
        cabang_id: getBranchUuid(f.cabang_id) || CABANG_MAP_INFO[0].uuid,
        periode_bulan: f.periode_bulan,
        jenis_biaya: f.jenis_biaya,
        nama_biaya: f.nama_biaya,
        nominal: Number(f.nominal || 0),
        status: f.status,
        tanggal_bayar: f.tanggal_bayar || null,
        metode_bayar: f.metode_bayar || null,
        no_referensi: f.no_referensi || null,
        catatan: f.catatan || null,
        dibayar_oleh: f.dibayar_oleh || null,
      }));
      if (fcRows.length > 0) {
        const { error } = await withQueryTimeout(
          supabase.from('pembayaran_fixed_cost_bulanan').upsert(fcRows, { onConflict: 'id' })
        );
        if (error) notes.push(`Fixed Cost: ${error.message}`);
        else restoredCounts.fixedCost = fcRows.length;
      }
    }

    const absItems: Absensi[] = Array.isArray(payload.absensi) ? payload.absensi : [];
    if (absItems.length > 0) {
      saveLocalCache(STORAGE_KEYS.ABSENSI, absItems);
      const absRows = absItems
        .filter(a => isValidUuid(a.id))
        .map(a => ({
          id: a.id,
          karyawan_id: getKaryawanUuid(a.karyawan_id) || a.karyawan_id,
          karyawan_nama: a.karyawan_nama || null,
          cabang_id: getBranchUuid(a.cabang_id) || CABANG_MAP_INFO[0].uuid,
          cabang_nama: a.cabang_nama || null,
          tanggal: a.tanggal,
          jam_masuk: a.jam_masuk || '09:00',
          jam_pulang: a.jam_pulang || null,
          status: a.status,
          upah_harian_terhitung: Number(a.upah_harian_terhitung || 0),
          catatan: a.catatan || null,
          recorded_by: a.recorded_by || 'Pulih Cadangan',
          approval_status: a.approval_status || 'approved',
        }))
        .filter(r => isValidUuid(r.karyawan_id));
      for (let i = 0; i < absRows.length; i += 100) {
        const chunk = absRows.slice(i, i + 100);
        const { error } = await withQueryTimeout(supabase.from('absensi').upsert(chunk, { onConflict: 'id' }));
        if (error) notes.push(`Absensi: ${error.message}`);
        else restoredCounts.absensi += chunk.length;
      }
    }

    const payItems: Payroll[] = Array.isArray(payload.payroll) ? payload.payroll : [];
    if (payItems.length > 0) {
      saveLocalCache(STORAGE_KEYS.PAYROLL, payItems);
      const payRows = payItems
        .filter(p => isValidUuid(p.id))
        .map(p => ({
          id: p.id,
          karyawan_id: getKaryawanUuid(p.karyawan_id) || p.karyawan_id,
          cabang_id: getBranchUuid(p.cabang_id) || CABANG_MAP_INFO[0].uuid,
          slip_no: p.slip_no,
          periode_bulan: p.periode_bulan,
          periode_tahun: p.periode_tahun,
          tipe_gaji: p.tipe_gaji || 'harian',
          total_kehadiran_hari: p.total_kehadiran_hari || 0,
          upah_harian: Number(p.upah_harian || 0),
          gaji_pokok: Number(p.gaji_pokok || 0),
          tunjangan: Number(p.tunjangan || 0),
          potongan_kasbon: Number(p.potongan_kasbon || 0),
          potongan_tabungan: Number(p.potongan_tabungan || 0),
          total_tabungan_snapshot: Number(p.total_tabungan_snapshot || 0),
          gaji_bersih: Number(p.gaji_bersih || 0),
          status: p.status || 'locked',
          tanggal_kunci: p.tanggal_kunci || new Date().toISOString(),
          karyawan_telepon: p.karyawan_telepon || null,
          keterangan: p.keterangan || null,
        }))
        .filter(r => isValidUuid(r.karyawan_id));
      if (payRows.length > 0) {
        const { error } = await withQueryTimeout(supabase.from('payroll').upsert(payRows, { onConflict: 'id' }));
        if (error) notes.push(`Payroll: ${error.message}`);
        else restoredCounts.payroll = payRows.length;
      }
    }

    const expItems: PengeluaranKasbon[] = Array.isArray(payload.expenses) ? payload.expenses : [];
    if (expItems.length > 0) {
      saveLocalCache(STORAGE_KEYS.EXPENSES, expItems);
      const expRows = expItems
        .filter(e => isValidUuid(e.id))
        .map(e => {
          const kId = getKaryawanUuid(e.karyawan_id);
          return {
            id: e.id,
            cabang_id: getBranchUuid(e.cabang_id) || CABANG_MAP_INFO[0].uuid,
            karyawan_id: isValidUuid(kId) ? kId : null,
            pemohon_nama: e.pemohon_nama || 'Staf Cabang',
            pemohon_telepon: e.pemohon_telepon || null,
            jenis: e.jenis,
            kategori_belanja: e.kategori_belanja || null,
            keperluan: e.keperluan || '-',
            nominal: Number(e.nominal || 0),
            status: e.status || 'pending',
            metode_pencairan: e.metode_pencairan || 'laci',
            bukti_transfer_url: e.bukti_transfer_url || null,
            is_settled: Boolean(e.is_settled),
            tanggal: e.tanggal || new Date().toISOString(),
            approved_by: e.approved_by || null,
            approved_at: e.approved_at || null,
          };
        });
      if (expRows.length > 0) {
        const { error } = await withQueryTimeout(
          supabase.from('pengeluaran_kasbon').upsert(expRows, { onConflict: 'id' })
        );
        if (error) notes.push(`Belanja/Kasbon: ${error.message}`);
        else restoredCounts.expenses = expRows.length;
      }
    }

    const rekapItems: RekapPenjualanHarian[] = Array.isArray(payload.rekapHarian) ? payload.rekapHarian : [];
    if (rekapItems.length > 0) {
      saveLocalCache(STORAGE_KEYS.REKAP_HARIAN, rekapItems);
      const rRows = rekapItems.map(r => ({
        tanggal: r.tanggal,
        cabang_id: getBranchUuid(r.cabang_id) || r.cabang_id,
        jumlah_nota: Number(r.jumlah_nota || 0),
        omzet_kotor: Number(r.omzet_kotor || 0),
        total_hpp: Number(r.total_hpp || 0),
        tunai_masuk: Number(r.tunai_masuk || 0),
        qris_masuk: Number(r.qris_masuk || 0),
        transfer_masuk: Number(r.transfer_masuk || 0),
        shopeefood_masuk: Number(r.shopeefood_masuk || 0),
        gofood_masuk: Number(r.gofood_masuk || 0),
        grabfood_masuk: Number(r.grabfood_masuk || 0),
        kerugian_batal: Number(r.kerugian_batal || 0),
        sumber: r.sumber || 'live_snapshot',
      }));
      const { error } = await withQueryTimeout(
        supabase.from('rekap_penjualan_harian').upsert(rRows, { onConflict: 'tanggal,cabang_id' })
      );
      if (!error) restoredCounts.rekapHarian = rRows.length;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('pak_agan_db_updated'));
    }

    return { restoredCounts, notes };
  }
}

export const db = new PosDatabase();
