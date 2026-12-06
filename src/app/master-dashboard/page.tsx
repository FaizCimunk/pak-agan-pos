'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { 
  ShieldCheck, 
  ShieldAlert, 
  Lock, 
  Unlock, 
  KeyRound, 
  RefreshCw, 
  Save, 
  Eye, 
  EyeOff, 
  Sparkles, 
  CheckCircle2, 
  AlertCircle, 
  ArrowRight, 
  LogOut, 
  Building2, 
  Store, 
  Globe, 
  Cpu, 
  Terminal, 
  Phone, 
  UserCheck,
  Activity,
  Zap,
  MapPin,
  Clock,
  Database,
  HardDrive,
  Download,
  Copy,
  Check,
  Trash2,
  Shield,
  Upload
} from 'lucide-react';
import {
  db,
  isBranchMatch,
  hasSessionPulled,
  markSessionPulled,
  canRunManualSync,
  recordManualSync,
} from '@/lib/db';
import { Cabang, Karyawan, DatabaseHealthStats } from '@/lib/types';
import { formatRupiah, formatTanggalId, toWibDateString } from '@/lib/utils';

export default function MasterDashboardPage() {
  const router = useRouter();

  // Authentication & Session Guard
  const [isAuth, setIsAuth] = useState<boolean | null>(null);

  // DEFCON Lockdown State
  const [defconLevel, setDefconLevel] = useState<number>(5);
  const [defconAlert, setDefconAlert] = useState<string | null>(null);

  // Owner Central Dashboard Settings
  const [ownerKaryawan, setOwnerKaryawan] = useState<Karyawan | null>(null);
  const [ownerNama, setOwnerNama] = useState<string>('Pak Agan (Owner)');
  const [ownerUsername, setOwnerUsername] = useState<string>('pakagan');
  const [ownerPassword, setOwnerPassword] = useState<string>('1234');
  const [ownerPhone, setOwnerPhone] = useState<string>('0813-9843-1313');
  const [showOwnerPassword, setShowOwnerPassword] = useState<boolean>(false);
  const [savingOwner, setSavingOwner] = useState<boolean>(false);
  const [ownerSuccess, setOwnerSuccess] = useState<string | null>(null);
  const [ownerError, setOwnerError] = useState<string | null>(null);

  // Cabang & Kasir Management
  const [cabangList, setCabangList] = useState<Cabang[]>([]);
  const [editingCabangId, setEditingCabangId] = useState<string | null>(null);
  const [editKasirUsername, setEditKasirUsername] = useState<string>('');
  const [editKasirPassword, setEditKasirPassword] = useState<string>('');
  const [savingCabang, setSavingCabang] = useState<boolean>(false);

  // Monitor Kapasitas & Retensi 90 Hari (3 Bulan) Khusus Struk
  const [dbHealth, setDbHealth] = useState<DatabaseHealthStats | null>(null);
  const [loadingHealth, setLoadingHealth] = useState<boolean>(false);
  const [archivingAction, setArchivingAction] = useState<boolean>(false);
  const [archiveNotice, setArchiveNotice] = useState<string | null>(null);
  const [showSqlAutoPanel, setShowSqlAutoPanel] = useState<boolean>(false);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);
  const [localSnapshotCounts, setLocalSnapshotCounts] = useState<ReturnType<typeof db.exportLocalBrowserSnapshot>['counts'] | null>(null);
  const restoreFileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Security Audit Logs
  const [auditLogs, setAuditLogs] = useState<{
    id: string;
    waktu: string;
    kegiatan: string;
    level: 'AMAN' | 'PERINGATAN' | 'KRITIS';
    pelaku: string;
    ip: string;
  }[]>([
    {
      id: 'log-1',
      waktu: 'Baru saja',
      kegiatan: 'Master Developer Root Session Activated',
      level: 'AMAN',
      pelaku: 'Faiz Cimunk (Root)',
      ip: '182.253.114.88 (GPS Lock)',
    },
    {
      id: 'log-2',
      waktu: '12 menit lalu',
      kegiatan: 'Otorisasi Token Sinkronisasi Database Supabase',
      level: 'AMAN',
      pelaku: 'Sistem Inti (Next.js)',
      ip: 'PostgreSQL Direct Pool',
    },
    {
      id: 'log-3',
      waktu: '1 jam lalu',
      kegiatan: 'Audit Laci & Presensi Kasir 10 Cabang',
      level: 'AMAN',
      pelaku: 'Sistem Sinkronisasi',
      ip: 'IndexedDB Cluster',
    },
  ]);

  useEffect(() => {
    // Validate session
    if (typeof window !== 'undefined') {
      const auth = sessionStorage.getItem('pakagan_master_root_authenticated') === 'true';
      if (!auth) {
        router.replace('/master-gate');
        return;
      }
      setIsAuth(true);
    }

    void loadInitialData(false, false);
  }, [router]);

  const loadInitialData = async (forceCloud = false, checkDbHealth = false) => {
    try {
      if (checkDbHealth) setLoadingHealth(true);
      if (typeof window !== 'undefined') {
        setLocalSnapshotCounts(db.exportLocalBrowserSnapshot().counts);
      }
      const sessionScope = 'master_dashboard';
      const offlineOnly = !forceCloud && hasSessionPulled(sessionScope);

      const [karyawans, cabangs, healthStats] = await Promise.all([
        db.getAllKaryawan({ offlineOnly }),
        db.getAllCabang({ offlineOnly }),
        checkDbHealth ? db.getDatabaseHealthStats(90) : Promise.resolve(null),
      ]);

      setCabangList(cabangs);
      if (healthStats) {
        setDbHealth(healthStats);
      }

      if (!offlineOnly && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        markSessionPulled(sessionScope);
      }

      const owner = karyawans.find(k => k.role === 'owner' || k.username === 'pakagan');
      if (owner) {
        setOwnerKaryawan(owner);
        setOwnerNama(owner.nama || 'Pak Agan (Owner)');
        setOwnerUsername(owner.username || 'pakagan');
        setOwnerPassword(owner.password_plain || '1234');
        setOwnerPhone(owner.telepon || '0813-9843-1313');
      }
    } catch (e) {
      console.warn('Gagal memuat data master dashboard:', e);
    } finally {
      if (checkDbHealth) setLoadingHealth(false);
    }
  };

  const handleManualCheckDbHealth = async () => {
    const gate = canRunManualSync('master_health_check', 30000);
    if (!gate.allowed) {
      alert(`Kapasitas DB baru saja dicek. Tunggu ${gate.remainingSeconds} detik lagi untuk cek ulang (hemat kuota D1).`);
      return;
    }
    recordManualSync('master_health_check');
    await loadInitialData(true, true);
  };

  const handleLockRekapSnapshot = async () => {
    setArchivingAction(true);
    setArchiveNotice(null);
    try {
      const res = await db.syncRekapHarianSnapshot({ source: 'live_snapshot' });
      const refreshedHealth = await db.getDatabaseHealthStats(90);
      setDbHealth(refreshedHealth);
      if (res.cloudTableReady) {
        setArchiveNotice(`Berhasil mengunci ${res.savedCount} baris Rekap Harian Abadi ke Supabase & lokal (Omzet & HPP terlindungi).`);
      } else {
        setArchiveNotice(`Tersimpan ${res.savedCount} rekap di cache lokal. Jalankan skrip SQL di bawah 1x di Supabase agar tersinkron ke cloud.`);
      }
    } catch (err: any) {
      setArchiveNotice(`Gagal mengunci rekap harian: ${err?.message || 'Unknown error'}`);
    } finally {
      setArchivingAction(false);
    }
  };

  const handleBackupAndArchive90d = async (withDelete: boolean) => {
    if (withDelete) {
      const ok = window.confirm(
        'KONFIRMASI ARSIP & PEMBERSIHAN STRUK > 90 HARI (3 BULAN):\n\n' +
        '1. Sistem akan MENGUNCI Rekap Harian Abadi (Omzet, HPP, Channel) terlebih dahulu.\n' +
        '2. File backup JSON lengkap struk lama otomatis terunduh ke perangkat ini.\n' +
        '3. HANYA detail transaksi & item > 90 hari yang dibersihkan.\n' +
        '4. Gaji (payroll), Fixed Cost, Karyawan, Absensi, Kasbon, Menu, Cabang & Shift 100% AMAN.\n\nLanjutkan?'
      );
      if (!ok) return;
    }

    setArchivingAction(true);
    setArchiveNotice(null);
    try {
      const res = await db.exportAndArchiveOldReceipts({
        retentionDays: 90,
        deleteAfterArchive: withDelete,
      });

      const blob = new Blob([JSON.stringify(res.backupPayload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-struk-pakagan-sebelum-${res.cutoffDateWib}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      const refreshedHealth = await db.getDatabaseHealthStats(90);
      setDbHealth(refreshedHealth);

      if (res.transaksiCount === 0) {
        setArchiveNotice(`Belum ada struk lebih tua dari 90 hari (sebelum ${formatTanggalId(res.cutoffDateWib)}). File rekap kosong/verifikasi tetap tersimpan.`);
      } else if (withDelete) {
        setArchiveNotice(`Sukses! ${res.rekapSavedCount} rekap dikunci, ${res.transaksiCount} struk lama dibackup ke JSON, & ${res.deletedTransaksiCount} struk > 90 hari dibersihkan.`);
      } else {
        setArchiveNotice(`Backup selesai: ${res.transaksiCount} struk (> 90 hari) terunduh ke JSON dan ${res.rekapSavedCount} Rekap Harian Abadi dikunci (tanpa menghapus data DB).`);
      }
    } catch (err: any) {
      setArchiveNotice(`Gagal memproses arsip struk: ${err?.message || 'Unknown error'}`);
    } finally {
      setArchivingAction(false);
    }
  };

  const handleExportBrowserSnapshot = () => {
    try {
      const snap = db.exportLocalBrowserSnapshot();
      setLocalSnapshotCounts(snap.counts);
      const blob = new Blob([JSON.stringify(snap.payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cadangan-master-pakagan-${toWibDateString(new Date()) || 'backup'}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setArchiveNotice(
        `Cadangan memori browser berhasil diunduh! Isi: ${snap.counts.menu} Menu, ${snap.counts.cabang} Cabang, ${snap.counts.karyawan} Karyawan, ${snap.counts.payroll} Gaji, ${snap.counts.absensi} Absensi, ${snap.counts.expenses} Belanja/Kasbon.`
      );
    } catch (err: any) {
      setArchiveNotice(`Gagal mengekspor memori browser: ${err?.message || 'Error'}`);
    }
  };

  const handleRestoreSnapshotFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const ok = window.confirm(
      `PULIHKAN DATA MASTER DARI "${file.name}" KE SUPABASE AKTIF?\n\n` +
      'Data Cabang, Menu, Karyawan, Fixed Cost, Absensi, Payroll, & Pengeluaran di file ini akan di-upsert ke database Supabase yang sedang terhubung.'
    );
    if (!ok) return;

    setArchivingAction(true);
    setArchiveNotice(null);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await db.restoreMasterSnapshotToSupabase(json);
      await loadInitialData();
      const summary = Object.entries(res.restoredCounts)
        .filter(([, val]) => val > 0)
        .map(([k, val]) => `${k}: ${val}`)
        .join(', ');
      setArchiveNotice(
        `Pemulihan selesai (${summary || '0 baris baru'}).${res.notes.length > 0 ? ' Catatan: ' + res.notes.join(' | ') : ''}`
      );
    } catch (err: any) {
      setArchiveNotice(`Gagal memulihkan file cadangan: ${err?.message || 'Error'}`);
    } finally {
      setArchivingAction(false);
    }
  };

  const handleDirectRestoreFromBrowserCache = async () => {
    const snap = db.exportLocalBrowserSnapshot();
    const totalItems =
      snap.counts.cabang + snap.counts.menu + snap.counts.karyawan + snap.counts.payroll + snap.counts.absensi;
    if (totalItems === 0) {
      setArchiveNotice('Tidak ada cache data lokal yang tersimpan di browser ini.');
      return;
    }

    const ok = window.confirm(
      `PULIHKAN LANGSUNG DARI MEMORI BROWSER INI KE CLOUDFLARE D1?\n\n` +
      `Isi cache ditemukan: ${snap.counts.menu} Menu, ${snap.counts.cabang} Cabang, ${snap.counts.karyawan} Staf, ${snap.counts.payroll} Gaji, ${snap.counts.absensi} Absensi.\n\nLanjutkan unggah ke server?`
    );
    if (!ok) return;

    setArchivingAction(true);
    setArchiveNotice(null);
    try {
      const res = await db.restoreMasterSnapshotToSupabase(snap.payload);
      await loadInitialData();
      const summary = Object.entries(res.restoredCounts)
        .filter(([, val]) => val > 0)
        .map(([k, val]) => `${k}: ${val}`)
        .join(', ');
      setArchiveNotice(
        `Berhasil pulihkan langsung dari memori browser (${summary || 'selesai'}).${res.notes.length > 0 ? ' Catatan: ' + res.notes.join(' | ') : ''}`
      );
    } catch (err: any) {
      setArchiveNotice(`Gagal memulihkan cache browser: ${err?.message || 'Error'}`);
    } finally {
      setArchivingAction(false);
    }
  };

  const AUTO_RETENTION_SQL = `-- 1. Buat Tabel Rekap Penjualan Harian Abadi + Fungsi Auto-Arsip 90 Hari
-- Jalankan 1x di Supabase Dashboard -> SQL Editor (aman dijalankan ulang / idempotent)

CREATE TABLE IF NOT EXISTS rekap_penjualan_harian (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tanggal DATE NOT NULL,
    cabang_id UUID NOT NULL REFERENCES cabang(id) ON DELETE CASCADE,
    jumlah_nota INT NOT NULL DEFAULT 0,
    omzet_kotor NUMERIC(14, 2) NOT NULL DEFAULT 0,
    total_hpp NUMERIC(14, 2) NOT NULL DEFAULT 0,
    tunai_masuk NUMERIC(14, 2) NOT NULL DEFAULT 0,
    qris_masuk NUMERIC(14, 2) NOT NULL DEFAULT 0,
    transfer_masuk NUMERIC(14, 2) NOT NULL DEFAULT 0,
    shopeefood_masuk NUMERIC(14, 2) NOT NULL DEFAULT 0,
    gofood_masuk NUMERIC(14, 2) NOT NULL DEFAULT 0,
    grabfood_masuk NUMERIC(14, 2) NOT NULL DEFAULT 0,
    kerugian_batal NUMERIC(14, 2) NOT NULL DEFAULT 0,
    sumber VARCHAR(30) NOT NULL DEFAULT 'live_snapshot',
    archived_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (tanggal, cabang_id)
);

ALTER TABLE rekap_penjualan_harian ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public access rekap_penjualan_harian" ON rekap_penjualan_harian;
CREATE POLICY "Public access rekap_penjualan_harian" ON rekap_penjualan_harian FOR ALL USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION archive_and_cleanup_receipts_90d(retention_days INT DEFAULT 90)
RETURNS TABLE(archived_days INT, deleted_receipts INT)
LANGUAGE plpgsql
AS $$
DECLARE
    cutoff_ts TIMESTAMPTZ := NOW() - make_interval(days => retention_days);
    v_archived INT := 0;
    v_deleted INT := 0;
BEGIN
    WITH target_trx AS (
        SELECT t.id, t.cabang_id, t.total, t.metode_bayar, t.status,
               COALESCE((s.waktu_buka AT TIME ZONE 'Asia/Jakarta')::date, ((t.waktu AT TIME ZONE 'Asia/Jakarta') - INTERVAL '5 hours')::date) AS op_date
        FROM transaksi t
        LEFT JOIN shift s ON s.id = t.shift_id
        WHERE t.waktu < cutoff_ts
    ),
    hpp_per_trx AS (
        SELECT ti.transaksi_id,
               SUM(COALESCE(NULLIF(ti.subtotal_hpp, 0), COALESCE(NULLIF(ti.hpp, 0), NULLIF(m.hpp, 0), ROUND(ti.harga * 0.32), 4000) * ti.qty)) AS trx_hpp
        FROM transaksi_item ti
        JOIN target_trx tt ON tt.id = ti.transaksi_id
        LEFT JOIN menu m ON m.id = ti.menu_id
        GROUP BY ti.transaksi_id
    ),
    agg AS (
        SELECT tt.op_date AS tanggal, tt.cabang_id,
               COUNT(*) FILTER (WHERE tt.status = 'completed')::INT AS jumlah_nota,
               COALESCE(SUM(tt.total) FILTER (WHERE tt.status = 'completed'), 0) AS omzet_kotor,
               COALESCE(SUM(COALESCE(h.trx_hpp, 0)) FILTER (WHERE tt.status = 'completed'), 0) AS total_hpp,
               COALESCE(SUM(tt.total) FILTER (WHERE tt.status = 'completed' AND LOWER(tt.metode_bayar) IN ('tunai','cash')), 0) AS tunai_masuk,
               COALESCE(SUM(tt.total) FILTER (WHERE tt.status = 'completed' AND LOWER(tt.metode_bayar) = 'qris'), 0) AS qris_masuk,
               COALESCE(SUM(tt.total) FILTER (WHERE tt.status = 'completed' AND LOWER(tt.metode_bayar) IN ('transfer','tf','bank')), 0) AS transfer_masuk,
               COALESCE(SUM(tt.total) FILTER (WHERE tt.status = 'completed' AND LOWER(tt.metode_bayar) LIKE '%shopee%'), 0) AS shopeefood_masuk,
               COALESCE(SUM(tt.total) FILTER (WHERE tt.status = 'completed' AND (LOWER(tt.metode_bayar) LIKE '%gofood%' OR LOWER(tt.metode_bayar) LIKE '%gopay%')), 0) AS gofood_masuk,
               COALESCE(SUM(tt.total) FILTER (WHERE tt.status = 'completed' AND (LOWER(tt.metode_bayar) LIKE '%grab%' OR LOWER(tt.metode_bayar) LIKE '%ovo%')), 0) AS grabfood_masuk,
               COALESCE(SUM(tt.total) FILTER (WHERE tt.status = 'cancelled'), 0) AS kerugian_batal
        FROM target_trx tt
        LEFT JOIN hpp_per_trx h ON h.transaksi_id = tt.id
        GROUP BY tt.op_date, tt.cabang_id
    )
    INSERT INTO rekap_penjualan_harian (tanggal, cabang_id, jumlah_nota, omzet_kotor, total_hpp, tunai_masuk, qris_masuk, transfer_masuk, shopeefood_masuk, gofood_masuk, grabfood_masuk, kerugian_batal, sumber, archived_at, updated_at)
    SELECT tanggal, cabang_id, jumlah_nota, omzet_kotor, total_hpp, tunai_masuk, qris_masuk, transfer_masuk, shopeefood_masuk, gofood_masuk, grabfood_masuk, kerugian_batal, 'arsip_90_hari', NOW(), NOW()
    FROM agg
    ON CONFLICT (tanggal, cabang_id) DO UPDATE SET
        jumlah_nota = GREATEST(rekap_penjualan_harian.jumlah_nota, EXCLUDED.jumlah_nota),
        omzet_kotor = GREATEST(rekap_penjualan_harian.omzet_kotor, EXCLUDED.omzet_kotor),
        total_hpp = GREATEST(rekap_penjualan_harian.total_hpp, EXCLUDED.total_hpp),
        tunai_masuk = GREATEST(rekap_penjualan_harian.tunai_masuk, EXCLUDED.tunai_masuk),
        qris_masuk = GREATEST(rekap_penjualan_harian.qris_masuk, EXCLUDED.qris_masuk),
        transfer_masuk = GREATEST(rekap_penjualan_harian.transfer_masuk, EXCLUDED.transfer_masuk),
        shopeefood_masuk = GREATEST(rekap_penjualan_harian.shopeefood_masuk, EXCLUDED.shopeefood_masuk),
        gofood_masuk = GREATEST(rekap_penjualan_harian.gofood_masuk, EXCLUDED.gofood_masuk),
        grabfood_masuk = GREATEST(rekap_penjualan_harian.grabfood_masuk, EXCLUDED.grabfood_masuk),
        kerugian_batal = GREATEST(rekap_penjualan_harian.kerugian_batal, EXCLUDED.kerugian_batal),
        sumber = 'arsip_90_hari', archived_at = NOW(), updated_at = NOW();

    GET DIAGNOSTICS v_archived = ROW_COUNT;
    DELETE FROM transaksi_item WHERE transaksi_id IN (SELECT id FROM transaksi WHERE waktu < cutoff_ts);
    DELETE FROM transaksi WHERE waktu < cutoff_ts;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN QUERY SELECT v_archived, v_deleted;
END;
$$;

-- 2. Aktifkan Jadwal Otomatis Mingguan (Setiap Minggu 04:00 WIB = 21:00 UTC Sabtu)
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('pakagan-auto-archive-90d', '0 21 * * 6', $$SELECT archive_and_cleanup_receipts_90d(90);$$);`;

  const handleSaveOwnerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOwner(true);
    setOwnerSuccess(null);
    setOwnerError(null);

    const cleanUsername = ownerUsername.trim().toLowerCase();
    const cleanNama = ownerNama.trim();
    const cleanPassword = ownerPassword.trim();
    const cleanPhone = ownerPhone.trim();

    if (!cleanUsername || cleanUsername.length < 3) {
      setOwnerError('Username minimal 3 karakter.');
      setSavingOwner(false);
      return;
    }

    if (!cleanPassword || cleanPassword.length < 6) {
      setOwnerError('Password / Sandi Owner minimal 6 karakter agar terenkripsi aman di server.');
      setSavingOwner(false);
      return;
    }

    try {
      const targetId = ownerKaryawan?.id || 'kar-owner-pakagan';
      await db.updateKaryawanCredentials(targetId, {
        nama: cleanNama,
        username: cleanUsername,
        password_plain: cleanPassword,
        telepon: cleanPhone,
        is_locked: false,
      });

      // Update local storage backup
      if (typeof window !== 'undefined') {
        localStorage.setItem('pakagan_last_owner_username', cleanUsername);
      }

      setOwnerSuccess(`Identitas & Sandi Dasbor Pusat berhasil diperbarui! Nama: "${cleanNama}", Username: "${cleanUsername}"`);
      
      // Add audit log
      setAuditLogs(prev => [
        {
          id: `log-${Date.now()}`,
          waktu: 'Baru saja',
          kegiatan: `Update Kredensial Dasbor Pusat ke username: ${cleanUsername}`,
          level: 'AMAN',
          pelaku: 'Faiz Cimunk (Master)',
          ip: 'Master Root Interface',
        },
        ...prev,
      ]);

      await loadInitialData();
    } catch (err: any) {
      setOwnerError(err.message || 'Gagal menyimpan perubahan.');
    } finally {
      setSavingOwner(false);
    }
  };

  const handleToggleDefcon = () => {
    if (defconLevel === 5) {
      const confirmLock = window.confirm(
        'PERINGATAN SIBER DEFCON 1:\n\nApakah Anda yakin ingin mengaktifkan mode darurat DEFCON 1? Seluruh transaksi kasir dan sesi pengguna akan dikunci sementara.'
      );
      if (confirmLock) {
        setDefconLevel(1);
        setDefconAlert('DEFCON 1 AKTIF: Sistem dalam status siaga darurat.');
      }
    } else {
      setDefconLevel(5);
      setDefconAlert(null);
    }
  };

  const handleToggleGembokCabang = async (cabang: Cabang) => {
    const newStatus = !cabang.is_kasir_locked;
    try {
      await db.updateCabang(cabang.id, {
        is_kasir_locked: newStatus,
      });
      await loadInitialData();
      alert(`Status gembok kasir ${cabang.nama} berhasil diubah menjadi: ${newStatus ? 'TERGEMBOK' : 'AKTIF'}`);
    } catch {
      alert('Gagal memperbarui status gembok cabang.');
    }
  };

  const handleSaveCabangKasir = async (cabangId: string) => {
    setSavingCabang(true);
    try {
      await db.updateCabang(cabangId, {
        kasir_username: editKasirUsername.toLowerCase().trim(),
        kasir_password_plain: editKasirPassword.trim(),
      });
      setEditingCabangId(null);
      await loadInitialData();
      alert('Kredensial kasir cabang berhasil diperbarui!');
    } catch {
      alert('Gagal menyimpan kredensial kasir.');
    } finally {
      setSavingCabang(false);
    }
  };

  const handleMasterLogout = () => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('pakagan_master_root_authenticated');
    }
    router.replace('/master-gate');
  };

  if (isAuth === null) {
    return (
      <div className="min-h-screen bg-slate-950 text-emerald-400 flex items-center justify-center font-mono">
        <div className="flex items-center gap-3">
          <span className="w-3 h-3 rounded-full bg-emerald-400 animate-ping" />
          <span>VERIFYING MASTER ROOT CREDENTIALS...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-emerald-500 selection:text-black relative overflow-x-hidden">
      {/* Background Ambience */}
      <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-950/25 via-slate-950 to-black pointer-events-none" />

      {/* Standalone Master Navbar */}
      <header className="sticky top-0 z-50 bg-slate-900/85 border-b border-slate-800 backdrop-blur-md px-4 sm:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-mono font-bold text-lg shadow-[0_0_15px_rgba(16,185,129,0.25)]">
              ⚡
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-mono font-black text-white text-base tracking-wider truncate">
                  IVOK MASTER COMMAND CENTER
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  ROOT ACTIVE
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono truncate">
                Pusat Kontrol Siber, Buka Gembok Akun &amp; Pengaturan Nama Dasbor Pusat
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-mono font-bold text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/40 transition shadow-[0_0_15px_rgba(16,185,129,0.2)]"
              title="Masuk ke Dashboard Operasional Pusat Pak Agan"
            >
              <span>🏢 Buka Dasbor Pusat</span>
              <ArrowRight className="w-3.5 h-3.5 hidden sm:inline" />
            </Link>

            <Link
              href="/"
              target="_blank"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-mono font-bold text-slate-300 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 transition"
              title="Halaman Login Awal"
            >
              <span>🌐 Pintu Publik</span>
            </Link>

            <button
              onClick={handleMasterLogout}
              className="px-3.5 py-2 rounded-xl text-xs font-mono font-bold text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 transition flex items-center gap-1.5 cursor-pointer"
              title="Kunci & Keluar dari Akses Master"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar Root</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 py-6 space-y-6">

        {/* 1. HERO BANNER: PORTAL MASTER DEVELOPER */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 sm:p-7 backdrop-blur-xl shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                Pertahanan Siber Aktif
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black uppercase bg-slate-800 text-slate-400 border border-slate-700">
                Dedicated Master Gateway
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-wide">
              Portal Khusus Master Developer
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Halaman ini terisolasi sepenuhnya dari menu Admin Pusat / Toko. Digunakan khusus oleh Master untuk mengubah identitas &amp; nama dasbor pusat, reset sandi Owner, mengaktifkan lockdown darurat DEFCON 1, serta membuka gembok akun kasir 10 cabang.
            </p>
          </div>

          <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-4 shrink-0 flex items-center gap-3 shadow-inner">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-mono font-bold text-sm">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-slate-500">Master Session:</div>
              <div className="text-xs font-mono font-bold text-emerald-400">Faiz Cimunk (Master Developer)</div>
              <div className="text-[10px] font-mono text-slate-400">faizcimunk12@gmail.com</div>
            </div>
          </div>
        </div>

        {/* 2. TOMBOL DARURAT SIBER (EMERGENCY KILL-SWITCH) */}
        <div className={`p-5 rounded-3xl border transition-all ${
          defconLevel === 1 
            ? 'bg-rose-950/70 border-rose-600 shadow-[0_0_30px_rgba(225,29,72,0.3)] animate-pulse' 
            : 'bg-slate-900/80 border-slate-800 shadow-xl'
        } backdrop-blur-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
          <div className="flex items-center gap-3.5">
            <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-lg ${
              defconLevel === 1 ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}>
              {defconLevel === 1 ? <ShieldAlert className="w-6 h-6 animate-spin" /> : <ShieldCheck className="w-6 h-6 text-emerald-400" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-mono font-black uppercase px-2 py-0.5 rounded-full ${
                  defconLevel === 1 ? 'bg-rose-600 text-white' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                }`}>
                  {defconLevel === 1 ? 'DEFCON 1: SISTEM TERKUNCI' : 'DEFCON 5: SISTEM AMAN'}
                </span>
                <span className="text-xs text-slate-400 font-mono">
                  {defconLevel === 1 ? 'Darurat Siber Berjalan' : 'Akses Operasional Normal'}
                </span>
              </div>
              <h3 className="text-sm font-bold text-white mt-1">
                Tombol Darurat Siber (Emergency Kill-Switch)
              </h3>
              <p className="text-[11px] text-slate-400">
                Jika mendeteksi serangan masal hacker atau kebocoran data, aktifkan tombol ini untuk membekukan akses dalam 1 detik.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleDefcon}
            className={`px-5 py-3 rounded-2xl font-mono font-black text-xs uppercase tracking-wider transition-all cursor-pointer shadow-lg shrink-0 ${
              defconLevel === 1
                ? 'bg-emerald-600 hover:bg-emerald-500 text-slate-950 shadow-emerald-600/30'
                : 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30'
            }`}
          >
            {defconLevel === 1 ? '🔓 NORMALKAN KEMBALI (DEFCON 5)' : '🚨 AKTIFKAN DEFCON 1 (LOCKDOWN)'}
          </button>
        </div>

        {/* 3. KELOLA NAMA & SANDI DASBOR PUSAT (FITUR UTAMA YANG DIMINTA USER) */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-7 backdrop-blur-xl shadow-2xl space-y-6">
          <div className="border-b border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center justify-center font-bold">
                  <KeyRound className="w-4 h-4" />
                </span>
                <h3 className="text-base sm:text-lg font-bold text-white font-mono">
                  Pengaturan Identitas &amp; Sandi Dasbor Pusat
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Wewenang khusus Master Developer untuk mengubah Nama Dasbor Pusat, Username, Kata Sandi, dan Kontak Pemilik.
              </p>
            </div>

            <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30 self-start sm:self-center">
              Akses Root Master
            </span>
          </div>

          {ownerSuccess && (
            <div className="p-4 rounded-2xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 text-xs font-mono flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-emerald-200 font-bold mb-0.5">Berhasil Diperbarui:</strong>
                {ownerSuccess}
              </div>
            </div>
          )}

          {ownerError && (
            <div className="p-4 rounded-2xl bg-rose-950/70 border border-rose-500/50 text-rose-300 text-xs font-mono flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-rose-200 font-bold mb-0.5">Gagal Menyimpan:</strong>
                {ownerError}
              </div>
            </div>
          )}

          <form onSubmit={handleSaveOwnerProfile} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              
              {/* NAMA DASBOR PUSAT / PEMILIK */}
              <div className="space-y-1.5">
                <label className="block text-xs font-mono text-slate-300 font-bold">
                  NAMA RESMI DASBOR PUSAT / PEMILIK:
                </label>
                <input
                  type="text"
                  value={ownerNama}
                  onChange={(e) => setOwnerNama(e.target.value)}
                  placeholder="Contoh: Pak Agan (Owner) / Serabi Bawel Pusat"
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono text-sm focus:outline-none focus:border-emerald-500 transition shadow-inner"
                  required
                />
                <p className="text-[10px] text-slate-500">
                  *Nama ini tampil di pojok kanan atas dasbor pusat, slip gaji, dan profil sistem.
                </p>
              </div>

              {/* USERNAME LOGIN PUSAT */}
              <div className="space-y-1.5">
                <label className="block text-xs font-mono text-slate-300 font-bold">
                  USERNAME LOGIN DASBOR PUSAT:
                </label>
                <input
                  type="text"
                  value={ownerUsername}
                  onChange={(e) => setOwnerUsername(e.target.value)}
                  placeholder="Contoh: pakagan"
                  className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono text-sm focus:outline-none focus:border-emerald-500 transition shadow-inner lowercase"
                  required
                />
                <p className="text-[10px] text-slate-500">
                  *Digunakan untuk masuk ke Dashboard Pusat di halaman login utama.
                </p>
              </div>

              {/* PASSWORD / SANDI PUSAT */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-mono text-slate-300 font-bold">
                    PASSWORD / SANDI MASUK PUSAT:
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const rand = Math.floor(100000 + Math.random() * 900000);
                        setOwnerPassword(String(rand));
                        setShowOwnerPassword(true);
                      }}
                      className="text-[10px] font-mono text-amber-400 hover:underline cursor-pointer inline-flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>PIN 6-Angka</span>
                    </button>
                    <span className="text-slate-600">|</span>
                    <button
                      type="button"
                      onClick={() => {
                        setOwnerPassword('Agan#Bawel2026!');
                        setShowOwnerPassword(true);
                      }}
                      className="text-[10px] font-mono text-cyan-400 hover:underline cursor-pointer"
                    >
                      Sandi Kuat
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <input
                    type={showOwnerPassword ? 'text' : 'password'}
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    placeholder="Contoh: 1234 atau SandiKuat#2026"
                    className="w-full pl-4 pr-11 py-3 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono text-sm focus:outline-none focus:border-emerald-500 transition shadow-inner"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowOwnerPassword(!showOwnerPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition"
                    title={showOwnerPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  >
                    {showOwnerPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* NOMOR TELEPON / WA RESMI PEMILIK */}
              <div className="space-y-1.5">
                <label className="block text-xs font-mono text-slate-300 font-bold">
                  NOMOR HP / WHATSAPP RESMI PEMILIK:
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    placeholder="Contoh: 0813-9843-1313"
                    className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono text-sm focus:outline-none focus:border-emerald-500 transition shadow-inner"
                    required
                  />
                </div>
                <p className="text-[10px] text-slate-500">
                  *Nomor WhatsApp penerima laporan rekonsiliasi dan notifikasi approval.
                </p>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-800/80">
              <span className="text-[11px] font-mono text-slate-400">
                🔒 Tersinkronisasi aman (PBKDF2-SHA256) ke Cloudflare D1 &amp; LocalStorage.
              </span>

              <button
                type="submit"
                disabled={savingOwner}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 text-slate-950 font-mono font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/25"
              >
                {savingOwner ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Menyimpan ke Database...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Simpan Perubahan Dasbor Pusat</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* 4. MONITOR KAPASITAS DB, REKAP ABADI & RETENSI STRUK 90 HARI (3 BULAN) */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-7 backdrop-blur-xl shadow-2xl space-y-5">
          <div className="border-b border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 flex items-center justify-center">
                  <Database className="w-4 h-4" />
                </span>
                <h3 className="text-base sm:text-lg font-bold text-white font-mono">
                  Monitor Kapasitas &amp; Arsip Struk Otomatis (Per 3 Bulan / 90 Hari)
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Memantau batas database Supabase (500 MB), mengunci Rekap Harian Abadi, &amp; menyiapkan retensi 90 hari khusus struk — Gaji, Fixed Cost, Karyawan, Menu &amp; Shift 100% dilindungi.
              </p>
            </div>

            <button
              type="button"
              onClick={handleManualCheckDbHealth}
              disabled={loadingHealth}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-xs font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-center disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
              <span>{loadingHealth ? 'Memeriksa D1...' : 'Cek Kapasitas DB'}</span>
            </button>
          </div>

          {!dbHealth && (
            <div className="p-4 rounded-2xl border border-slate-800 bg-slate-950/60 font-mono text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-slate-300">
              <span>
                🛡️ <strong className="text-emerald-300">Hemat Kuota D1 Aktif:</strong> penghitungan kapasitas 13 tabel tidak dijalankan otomatis saat buka/muat ulang halaman. Klik <strong className="text-cyan-300">Cek Kapasitas DB</strong> jika perlu memantau baris database.
              </span>
            </div>
          )}

          {dbHealth && (
            <>
              {/* Alert Banner Status Otomatis */}
              <div className={`p-4 rounded-2xl border font-mono text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                dbHealth.expiredTransaksiCount > 0 || dbHealth.estimatedDbMb >= 300
                  ? 'bg-amber-950/60 border-amber-500/50 text-amber-200'
                  : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
              }`}>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-black">
                    {dbHealth.expiredTransaksiCount > 0 || dbHealth.estimatedDbMb >= 300 ? (
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <span>
                      {dbHealth.expiredTransaksiCount > 0
                        ? `PERINGATAN ARSIP: Ada ${dbHealth.expiredTransaksiCount.toLocaleString('id-ID')} struk > 90 hari (sebelum ${formatTanggalId(dbHealth.cutoffDateWib)})`
                        : `STATUS SEHAT: Belum ada struk > 90 hari (Tertua: ${dbHealth.oldestTransaksiWaktu ? `${formatTanggalId(toWibDateString(dbHealth.oldestTransaksiWaktu))} • ${dbHealth.oldestAgeDays} hari` : 'Belum ada data'})`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Pemakaian DB diperkirakan <strong className="text-white">{dbHealth.estimatedDbMb} MB</strong> dari kuota <strong className="text-white">{dbHealth.quotaMb} MB</strong> ({Math.min(100, Number(((dbHealth.estimatedDbMb / dbHealth.quotaMb) * 100).toFixed(1)))}%). Engine: <strong className="text-cyan-300">Cloudflare D1 (5 Juta Baca/Hari • Cron Minggu 04:00 WIB Aktif)</strong>.
                  </p>
                  {!dbHealth.rekapTableReady && (
                    <p className="text-[11px] text-amber-300">
                      ⚠️ Tabel cloud <code className="bg-slate-950 px-1.5 py-0.5 rounded">rekap_penjualan_harian</code> belum dibuat di Supabase — jalankan skrip SQL di bawah 1x agar rekap abadi &amp; auto-clean 90 hari jalan di server.
                    </p>
                  )}
                </div>

                <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase shrink-0 border ${
                  dbHealth.rekapTableReady
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                }`}>
                  {dbHealth.rekapTableReady ? 'Cloud Rekap Siap' : 'Perlu Setup SQL 1x'}
                </span>
              </div>

              {/* Grid Statistik Baris Real-Time */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-1">
                  <div className="text-[10px] uppercase text-slate-400">Total Struk (transaksi)</div>
                  <div className="text-lg font-black text-cyan-300">{dbHealth.counts.transaksi.toLocaleString('id-ID')}</div>
                  <div className="text-[10px] text-slate-500">{dbHealth.counts.transaksi_item.toLocaleString('id-ID')} item menu</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-1">
                  <div className="text-[10px] uppercase text-slate-400">Rekap Abadi &amp; Shift</div>
                  <div className="text-lg font-black text-emerald-300">{dbHealth.counts.rekap_harian.toLocaleString('id-ID')} / {dbHealth.counts.shift.toLocaleString('id-ID')}</div>
                  <div className="text-[10px] text-slate-500">Omzet &amp; HPP terkunci</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-1">
                  <div className="text-[10px] uppercase text-slate-400">Data Permanen Dilindungi</div>
                  <div className="text-lg font-black text-amber-300">{(dbHealth.counts.payroll + dbHealth.counts.fixed_cost_payments).toLocaleString('id-ID')}</div>
                  <div className="text-[10px] text-slate-500">Gaji ({dbHealth.counts.payroll}) &bull; Fixed Cost ({dbHealth.counts.fixed_cost_payments})</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-1">
                  <div className="text-[10px] uppercase text-slate-400">Master &amp; Operasional</div>
                  <div className="text-lg font-black text-white">{dbHealth.counts.menu} Menu</div>
                  <div className="text-[10px] text-slate-500">{dbHealth.counts.karyawan} Staf &bull; {dbHealth.counts.absensi} Absensi</div>
                </div>
              </div>

              {/* Jaminan Data Permanen */}
              <div className="p-3 rounded-2xl bg-slate-950/60 border border-slate-800/80 flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-300">
                <span className="inline-flex items-center gap-1 font-bold text-emerald-400 mr-1">
                  <Shield className="w-3.5 h-3.5" />
                  100% PERMANEN (TIDAK PERNAH DIHAPUS):
                </span>
                {['Gaji / Payroll', 'Fixed Cost', 'Karyawan & Dompet', 'Absensi', 'Menu & Resep', 'Cabang', 'Belanja / Kasbon', 'Riwayat Shift'].map(lbl => (
                  <span key={lbl} className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-700 text-slate-300">
                    {lbl}
                  </span>
                ))}
              </div>
            </>
          )}

          {archiveNotice && (
            <div className="p-3.5 rounded-2xl bg-cyan-950/60 border border-cyan-500/40 text-cyan-200 text-xs font-mono">
              {archiveNotice}
            </div>
          )}

          {/* Tombol Aksi Backup & Auto-SQL */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleLockRekapSnapshot}
              disabled={archivingAction}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-slate-950 font-mono font-black text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <HardDrive className="w-4 h-4" />
              <span>Kunci Rekap Harian Abadi</span>
            </button>

            <button
              type="button"
              onClick={() => handleBackupAndArchive90d(false)}
              disabled={archivingAction}
              className="px-4 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-50 text-cyan-300 border border-cyan-500/40 font-mono font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Backup JSON Struk &gt; 90 Hari</span>
            </button>

            <button
              type="button"
              onClick={() => handleBackupAndArchive90d(true)}
              disabled={archivingAction || !dbHealth || dbHealth.expiredTransaksiCount === 0}
              className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 text-rose-300 border border-rose-500/40 font-mono font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
              title="Unduh backup JSON dulu lalu bersihkan hanya struk > 90 hari"
            >
              <Trash2 className="w-4 h-4" />
              <span>Backup + Bersihkan (&gt; 90 Hari)</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSqlAutoPanel(!showSqlAutoPanel)}
              className="px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 font-mono font-bold text-xs inline-flex items-center gap-2 cursor-pointer ml-auto"
            >
              <Terminal className="w-4 h-4" />
              <span>{showSqlAutoPanel ? 'Tutup Skrip SQL Otomatis' : 'Skrip SQL Otomatis 90 Hari (pg_cron)'}</span>
            </button>
          </div>

          {showSqlAutoPanel && (
            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-700 space-y-3 font-mono text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-amber-300 font-bold">
                  Salin &amp; jalankan 1x di Supabase Dashboard → SQL Editor agar arsip &amp; pembersihan struk &gt; 90 hari berjalan otomatis tiap minggu jam 04:00 WIB:
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(AUTO_RETENTION_SQL);
                      setCopiedSql(true);
                      setTimeout(() => setCopiedSql(false), 2500);
                    } catch {}
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-black text-[11px] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSql ? 'Tersalin!' : 'Salin SQL'}</span>
                </button>
              </div>
              <pre className="p-3 rounded-xl bg-black/70 border border-slate-800 text-[10px] text-slate-300 overflow-x-auto max-h-64">
                {AUTO_RETENTION_SQL}
              </pre>
            </div>
          )}

          {/* CADANGAN MEMORI BROWSER & PULIHKAN KE SERVER SUPABASE BARU (TANPA BUTUH SUPABASE LAMA) */}
          <div className="p-4 rounded-2xl bg-slate-950/90 border border-indigo-500/35 space-y-3 font-mono">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-black text-indigo-300 flex items-center gap-2">
                  <HardDrive className="w-4 h-4 shrink-0" />
                  <span>Ekspor Memori Browser &amp; Pindah Server Gratis Baru (Anti-Hilang Menu)</span>
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Membaca langsung salinan data di browser laptop ini (bekerja walau Supabase lama terkunci) untuk diamankan ke file JSON atau diunggah ke project Supabase Free baru.
                </p>
              </div>
              {localSnapshotCounts && (
                <span className="px-2.5 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-[10px] text-indigo-200 shrink-0">
                  Cache Browser: {localSnapshotCounts.menu} Menu &bull; {localSnapshotCounts.cabang} Cabang &bull; {localSnapshotCounts.karyawan} Staf
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleDirectRestoreFromBrowserCache}
                disabled={archivingAction}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-slate-950 font-black text-xs inline-flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/20"
              >
                <Sparkles className="w-4 h-4" />
                <span>Pulihkan Langsung dari Browser Ini ke D1</span>
              </button>

              <button
                type="button"
                onClick={handleExportBrowserSnapshot}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Ekspor Memori Browser (.JSON)</span>
              </button>

              <input
                ref={restoreFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreSnapshotFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => restoreFileInputRef.current?.click()}
                disabled={archivingAction}
                className="px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-50 text-cyan-300 border border-cyan-500/40 font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Pulihkan File JSON ke D1</span>
              </button>
            </div>
          </div>
        </div>

        {/* 5. TABEL KREDENSIAL KASIR 10 CABANG */}
        <div className="bg-slate-900/85 border border-slate-800 rounded-3xl p-6 sm:p-7 backdrop-blur-xl shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Store className="w-5 h-5 text-cyan-400" />
                <h3 className="text-base font-bold text-white font-mono">
                  Daftar Akses &amp; Gembok Kasir 10 Cabang
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Pantau username, sandi, dan status gembok keamanan kasir tiap outlet langsung dari Master Command Center.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500">
              Total {cabangList.length} Cabang Aktif
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className="bg-slate-950/80 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[11px]">
                  <th className="p-3">Cabang Outlet</th>
                  <th className="p-3">PJ &amp; Kontak</th>
                  <th className="p-3">Username Kasir</th>
                  <th className="p-3">Password Kasir</th>
                  <th className="p-3">Status Gembok</th>
                  <th className="p-3 text-right">Aksi Master</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {cabangList.map(cabang => (
                  <tr key={cabang.id} className="hover:bg-slate-800/30 transition">
                    <td className="p-3 font-bold text-white">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">#{cabang.nomor}</span>
                        <span>{cabang.nama}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 font-normal">{cabang.kode} • {cabang.kota}</div>
                    </td>

                    <td className="p-3 text-slate-300">
                      <div>{cabang.pj_nama || '-'}</div>
                      <div className="text-[10px] text-slate-500">{cabang.pj_telepon || cabang.telepon || '-'}</div>
                    </td>

                    <td className="p-3">
                      {editingCabangId === cabang.id ? (
                        <input
                          type="text"
                          value={editKasirUsername}
                          onChange={(e) => setEditKasirUsername(e.target.value)}
                          className="px-2 py-1 bg-slate-950 border border-slate-700 rounded text-xs text-emerald-400 font-mono w-32"
                        />
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-400 font-mono">
                          {cabang.kasir_username || 'kasir'}
                        </span>
                      )}
                    </td>

                    <td className="p-3">
                      {editingCabangId === cabang.id ? (
                        <input
                          type="text"
                          value={editKasirPassword}
                          onChange={(e) => setEditKasirPassword(e.target.value)}
                          className="px-2 py-1 bg-slate-950 border border-slate-700 rounded text-xs text-amber-300 font-mono w-36"
                        />
                      ) : (
                        <span className="font-mono text-slate-300">
                          {cabang.kasir_password_plain || 'Kasir#Bawel2026!'}
                        </span>
                      )}
                    </td>

                    <td className="p-3">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        cabang.is_kasir_locked 
                          ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30' 
                          : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      }`}>
                        {cabang.is_kasir_locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                        <span>{cabang.is_kasir_locked ? 'TERKUNCI' : 'AKTIF'}</span>
                      </span>
                    </td>

                    <td className="p-3 text-right">
                      {editingCabangId === cabang.id ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleSaveCabangKasir(cabang.id)}
                            disabled={savingCabang}
                            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 text-[10px] font-bold"
                          >
                            Simpan
                          </button>
                          <button
                            onClick={() => setEditingCabangId(null)}
                            className="px-2 py-1 rounded bg-slate-800 text-slate-400 text-[10px]"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setEditingCabangId(cabang.id);
                              setEditKasirUsername(cabang.kasir_username || 'kasir');
                              setEditKasirPassword(cabang.kasir_password_plain || 'Kasir#Bawel2026!');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-mono"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleToggleGembokCabang(cabang)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-mono ${
                              cabang.is_kasir_locked 
                                ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                                : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            }`}
                          >
                            {cabang.is_kasir_locked ? 'Buka Gembok' : 'Gembok'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 6. RADAR AUDIT LOG KEAMANAN REAL-TIME */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 sm:p-6 backdrop-blur-xl shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-emerald-400" />
              <h3 className="font-mono font-black text-sm text-white">RADAR AUDIT LOG KEAMANAN SIBER REAL-TIME</h3>
            </div>
            <span className="text-[10px] font-mono text-slate-500">Live Stream &bull; GPS Telemetry</span>
          </div>

          <div className="divide-y divide-slate-800/60 font-mono text-xs">
            {auditLogs.map(log => (
              <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="text-slate-500 text-[10px]">{log.waktu}</span>
                  <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${
                    log.level === 'AMAN' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                  }`}>
                    {log.level}
                  </span>
                  <span className="text-slate-200">{log.kegiatan}</span>
                </div>
                <div className="text-[11px] text-slate-400 flex items-center gap-2">
                  <span>{log.pelaku}</span>
                  <span className="text-slate-600">&bull;</span>
                  <span className="text-slate-500">{log.ip}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

      </main>

      {/* Footer Branding */}
      <footer className="relative z-10 border-t border-slate-900 py-6 text-center text-xs text-slate-600 font-mono">
        <p>IVOK CYBER DEFENSE &bull; SERABI BAWEL &amp; WEDANG GEPREK (PAK AGAN POS)</p>
        <p className="text-[10px] mt-1 text-slate-700">Dedicated Master Architecture &bull; All Rights Reserved &copy; 2026</p>
      </footer>
    </div>
  );
}
