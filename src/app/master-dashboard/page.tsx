'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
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
  Store,
  UserCheck,
  Trash2,
  Printer,
  RotateCcw,
} from 'lucide-react';
import {
  db,
  hasSessionPulled,
  markSessionPulled,
  clearSessionPulled,
  canRunManualSync,
  recordManualSync,
} from '@/lib/db';
import { Cabang, Karyawan } from '@/lib/types';

export default function MasterDashboardPage() {
  const router = useRouter();

  const [isAuth, setIsAuth] = useState<boolean | null>(null);

  // Owner Central Dashboard Settings
  const [ownerKaryawan, setOwnerKaryawan] = useState<Karyawan | null>(null);
  const [ownerNama, setOwnerNama] = useState<string>('Pak Agan (Owner)');
  const [ownerUsername, setOwnerUsername] = useState<string>('pakagan');
  const [ownerPassword, setOwnerPassword] = useState<string>('');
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

  // Utilitas Ringan & Pembersihan
  const [syncingData, setSyncingData] = useState<boolean>(false);
  const [cleaningD1, setCleaningD1] = useState<boolean>(false);
  const [cleanupRetentionDays, setCleanupRetentionDays] = useState<90 | 180 | 365>(180);
  const [utilNotice, setUtilNotice] = useState<string | null>(null);

  const loadInitialData = async (forceCloud = false) => {
    try {
      const sessionScope = 'master_dashboard';
      const offlineOnly = !forceCloud && hasSessionPulled(sessionScope);

      const [karyawans, cabangs] = await Promise.all([
        db.getAllKaryawan({ offlineOnly }),
        db.getAllCabang({ offlineOnly }),
      ]);

      setCabangList(cabangs);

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
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const auth = sessionStorage.getItem('pakagan_master_root_authenticated') === 'true';
      if (!auth) {
        router.replace('/master-gate');
        return;
      }
      setIsAuth(true);
    }
    void loadInitialData(false);
  }, [router]);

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
      const targetId = ownerKaryawan?.id || 'b75325fa-cedb-407d-a42d-9a21a05a0be8';
      await db.updateKaryawanCredentials(targetId, {
        nama: cleanNama,
        username: cleanUsername,
        password_plain: cleanPassword,
        telepon: cleanPhone,
        is_locked: false,
      });

      if (typeof window !== 'undefined') {
        localStorage.setItem('pakagan_last_owner_username', cleanUsername);
      }

      setOwnerSuccess(
        `Identitas & Sandi Owner berhasil diperbarui! Nama: "${cleanNama}", Username: "${cleanUsername}" (sandi lama otomatis nonaktif).`
      );
      await loadInitialData(false);
    } catch (err: any) {
      setOwnerError(err.message || 'Gagal menyimpan perubahan.');
    } finally {
      setSavingOwner(false);
    }
  };

  const handleToggleGembokCabang = async (cabang: Cabang) => {
    const newStatus = !cabang.is_kasir_locked;
    try {
      await db.updateCabang(cabang.id, {
        is_kasir_locked: newStatus,
      });
      await loadInitialData(false);
      alert(`Status gembok kasir ${cabang.nama} berhasil diubah menjadi: ${newStatus ? 'TERKUNCI' : 'AKTIF'}`);
    } catch (err: any) {
      alert(err?.message || 'Gagal memperbarui status gembok cabang.');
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
      await loadInitialData(false);
      alert('Username & sandi kasir cabang berhasil diperbarui!');
    } catch (err: any) {
      alert(err?.message || 'Gagal menyimpan kredensial kasir.');
    } finally {
      setSavingCabang(false);
    }
  };

  const handleManualSyncMaster = async () => {
    const gate = canRunManualSync('master_dashboard_sync', 20000);
    if (!gate.allowed) {
      alert(`Data baru saja disinkronkan. Tunggu ${gate.remainingSeconds} detik lagi (hemat kuota D1).`);
      return;
    }
    recordManualSync('master_dashboard_sync');
    setSyncingData(true);
    setUtilNotice(null);
    try {
      await loadInitialData(true);
      setUtilNotice('Data Owner & 10 cabang berhasil disinkronkan dari server D1.');
    } finally {
      setSyncingData(false);
    }
  };

  const handleDownloadPdfSummary = () => {
    if (typeof window === 'undefined') return;
    window.print();
  };

  const handleCleanupOldDataD1 = async () => {
    const labelRange =
      cleanupRetentionDays === 365
        ? '1 Tahun (365 Hari)'
        : cleanupRetentionDays === 180
        ? '6 Bulan (180 Hari)'
        : '3 Bulan (90 Hari)';
    const ok = window.confirm(
      `BERSIHKAN DATA OPERASIONAL LAMA (> ${labelRange}) DI D1?\n\n` +
        `• Yang dibersihkan: data mentah absensi, belanja selesai & shift lama > ${cleanupRetentionDays} hari.\n` +
        `• Rekap omzet harian, gaji (payroll), dompet staf, fixed cost, menu, cabang & staf TETAP UTUH AMAN.\n\nLanjutkan?`
    );
    if (!ok) return;

    setCleaningD1(true);
    setUtilNotice(null);
    try {
      const d1Base = (process.env.NEXT_PUBLIC_D1_API_URL || 'https://pak-agan-pos-api.serabibawel.workers.dev').replace(/\/+$/, '');
      const res = await fetch(`${d1Base}/admin/cleanup-old-data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, retentionDays: cleanupRetentionDays }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        deletedAbsensi?: number;
        deletedExpenses?: number;
        deletedShifts?: number;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json?.message || 'Gagal membersihkan data lama di D1.');
      }
      setUtilNotice(
        `Pembersihan D1 (> ${cleanupRetentionDays} hari) selesai: ${json.deletedAbsensi || 0} absensi, ${json.deletedExpenses || 0} belanja, & ${json.deletedShifts || 0} shift lama dibersihkan.`
      );
    } catch (err: any) {
      setUtilNotice(`Gagal pembersihan D1: ${err?.message || 'Cek koneksi internet'}`);
    } finally {
      setCleaningD1(false);
    }
  };

  const handleRestartAppCache = async () => {
    if (typeof window === 'undefined') return;
    const ok = window.confirm(
      'Muat ulang & segarkan tampilan aplikasi dari server terbaru?\n(Catatan: hanya membersihkan cache halaman browser, tidak menghapus data di server D1).'
    );
    if (!ok) return;
    try {
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map(n => caches.delete(n)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.update().catch(() => {})));
      }
    } catch {}
    window.location.reload();
  };

  const handleMasterLogout = () => {
    if (typeof window !== 'undefined') {
      clearSessionPulled('master_dashboard');
      sessionStorage.removeItem('pakagan_master_root_authenticated');
    }
    router.replace('/master-gate');
  };

  if (isAuth === null) {
    return (
      <div className="min-h-screen bg-slate-950 text-emerald-400 flex items-center justify-center font-mono">
        <div className="flex items-center gap-3">
          <span className="w-3 h-3 rounded-full bg-emerald-400 animate-ping" />
          <span>MEMVERIFIKASI AKSES MASTER...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-emerald-500 selection:text-black relative overflow-x-hidden print:bg-white print:text-black">
      <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-950/25 via-slate-950 to-black pointer-events-none print:hidden" />

      {/* Navbar */}
      <header className="sticky top-0 z-50 bg-slate-900/85 border-b border-slate-800 backdrop-blur-md px-4 sm:px-8 py-3.5 print:hidden">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-mono font-bold text-lg shrink-0">
              ⚡
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-mono font-black text-white text-sm sm:text-base tracking-wider truncate">
                  MASTER CONTROL • PAK AGAN
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  HEMAT KUOTA D1
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono truncate">
                Ganti Sandi Owner, Gembok Kasir 10 Cabang, Cetak PDF &amp; Restart Cache
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-mono font-bold text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/40 transition"
            >
              <span>🏢 Dasbor Pusat</span>
              <ArrowRight className="w-3.5 h-3.5 hidden sm:inline" />
            </Link>

            <Link
              href="/"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-mono font-bold text-slate-300 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 transition"
            >
              <span>🌐 Login</span>
            </Link>

            <button
              type="button"
              onClick={handleMasterLogout}
              className="px-3 py-2 rounded-xl text-xs font-mono font-bold text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 transition flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-8 py-6 space-y-6">
        {/* Kop Khusus Print PDF */}
        <div className="hidden print:block border-b-2 border-slate-900 pb-3 mb-4">
          <h1 className="text-lg font-black uppercase">SERABI BAWEL &amp; WEDANG GEPREK — LAPORAN AKSES MASTER</h1>
          <p className="text-xs text-slate-600">
            Owner: {ownerNama} ({ownerUsername}) • Telp/WA: {ownerPhone} • Dicetak:{' '}
            {new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB
          </p>
        </div>

        {/* 1. BANNER RINGKAS */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-5 sm:p-6 backdrop-blur-xl shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span className="text-[10px] font-mono font-black uppercase text-emerald-400 tracking-wider">
                Panel Ringan &amp; Hemat Kuota (0 Auto-Polling)
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white">
              Kendali Sandi Owner, Gembok 10 Cabang &amp; Cetak PDF
            </h2>
            <p className="text-xs text-slate-400">
              Bebas panel berat dan bebas hitung database otomatis. Reload atau tutup-buka halaman tidak menyedot kuota D1.
            </p>
          </div>

          <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-3.5 shrink-0 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-slate-500">Sesi Master</div>
              <div className="text-xs font-mono font-bold text-emerald-400">Faiz Cimunk (Master)</div>
            </div>
          </div>
        </div>

        {/* 2. KELOLA IDENTITAS & SANDI DASBOR PUSAT (OWNER) */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-6 backdrop-blur-xl shadow-2xl space-y-5 print:hidden">
          <div className="border-b border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center justify-center">
                <KeyRound className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-base font-bold text-white font-mono">
                  Ganti Username &amp; Password Owner Pusat
                </h3>
                <p className="text-xs text-slate-400">
                  Langsung mengunci hash PBKDF2-SHA256 di D1 sehingga sandi lama tidak berlaku lagi.
                </p>
              </div>
            </div>
          </div>

          {ownerSuccess && (
            <div className="p-3.5 rounded-2xl bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 text-xs font-mono flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>{ownerSuccess}</div>
            </div>
          )}

          {ownerError && (
            <div className="p-3.5 rounded-2xl bg-rose-950/70 border border-rose-500/50 text-rose-300 text-xs font-mono flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>{ownerError}</div>
            </div>
          )}

          <form onSubmit={handleSaveOwnerProfile} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-mono text-slate-300 font-bold">
                  NAMA DASBOR PUSAT / PEMILIK:
                </label>
                <input
                  type="text"
                  value={ownerNama}
                  onChange={(e) => setOwnerNama(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono text-sm focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-mono text-slate-300 font-bold">
                  USERNAME LOGIN PUSAT:
                </label>
                <input
                  type="text"
                  value={ownerUsername}
                  onChange={(e) => setOwnerUsername(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono text-sm focus:outline-none focus:border-emerald-500 lowercase"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-mono text-slate-300 font-bold">
                    PASSWORD BARU OWNER (MIN. 6 KARAKTER):
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOwnerPassword(String(Math.floor(100000 + Math.random() * 900000)));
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
                    placeholder="Minimal 6 karakter"
                    className="w-full pl-4 pr-11 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono text-sm focus:outline-none focus:border-emerald-500"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowOwnerPassword(!showOwnerPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showOwnerPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-mono text-slate-300 font-bold">
                  NOMOR WHATSAPP PEMILIK:
                </label>
                <input
                  type="text"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono text-sm focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-800/80">
              <span className="text-[11px] font-mono text-slate-400">
                🔒 Tersinkron aman ke Cloudflare D1 (/auth/admin-password).
              </span>
              <button
                type="submit"
                disabled={savingOwner}
                className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 text-slate-950 font-mono font-black text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{savingOwner ? 'Menyimpan...' : 'Simpan Sandi & Identitas Owner'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* 3. UTILITAS PDF, SINKRON MANUAL & RESTART CACHE */}
        <div className="bg-slate-900/85 border border-slate-800 rounded-3xl p-5 sm:p-6 backdrop-blur-xl shadow-xl space-y-4 print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-bold text-white font-mono">
                Download PDF, Sinkron &amp; Restart Cache Aman
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Download laporan akses ke PDF tanpa menyedot server, sinkron data cabang, segarkan cache browser, atau bersihkan log lama (&gt; 3–12 bulan) bila perlu.
              </p>
            </div>
          </div>

          {utilNotice && (
            <div className="p-3 rounded-xl bg-cyan-950/60 border border-cyan-500/40 text-cyan-200 text-xs font-mono">
              {utilNotice}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPdfSummary}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-mono font-black text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Download / Cetak File PDF</span>
            </button>

            <button
              type="button"
              onClick={handleManualSyncMaster}
              disabled={syncingData}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-cyan-300 border border-slate-700 font-mono font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${syncingData ? 'animate-spin' : ''}`} />
              <span>{syncingData ? 'Menyinkronkan...' : 'Sinkron Cabang (Jeda 20d)'}</span>
            </button>

            <div className="inline-flex items-center gap-1.5 bg-slate-950/90 border border-rose-500/30 rounded-xl p-1">
              <select
                value={cleanupRetentionDays}
                onChange={(e) => setCleanupRetentionDays(Number(e.target.value) as 90 | 180 | 365)}
                className="bg-slate-900 text-rose-200 font-mono font-bold text-[11px] px-2.5 py-1.5 rounded-lg border border-slate-800 outline-none cursor-pointer"
                title="Pilih batas umur log operasional yang akan dibersihkan"
              >
                <option value={90}>&gt; 3 Bulan (90 Hr)</option>
                <option value={180}>&gt; 6 Bulan (180 Hr)</option>
                <option value={365}>&gt; 1 Tahun (365 Hr)</option>
              </select>
              <button
                type="button"
                onClick={handleCleanupOldDataD1}
                disabled={cleaningD1}
                className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 text-rose-200 font-mono font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{cleaningD1 ? 'Membersihkan...' : 'Bersihkan D1'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleRestartAppCache}
              className="px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 font-mono font-bold text-xs inline-flex items-center gap-2 cursor-pointer sm:ml-auto"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restart Cache Browser</span>
            </button>
          </div>
        </div>

        {/* 4. TABEL KREDENSIAL & GEMBOK KASIR 10 CABANG */}
        <div className="bg-slate-900/85 border border-slate-800 rounded-3xl p-5 sm:p-6 backdrop-blur-xl shadow-xl space-y-4 print:bg-white print:border-slate-300 print:shadow-none">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3 print:border-slate-300">
            <div className="flex items-center gap-2">
              <Store className="w-5 h-5 text-cyan-400 print:text-slate-800" />
              <div>
                <h3 className="text-base font-bold text-white font-mono print:text-black">
                  Daftar Akses &amp; Gembok Kasir 10 Cabang
                </h3>
                <p className="text-xs text-slate-400 print:text-slate-600">
                  Ubah username/sandi kasir atau kunci akses kasir per cabang.
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-slate-400 print:text-black">
              Total {cabangList.length} Cabang
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className="bg-slate-950/80 text-slate-400 border-b border-slate-800 uppercase tracking-wider text-[11px] print:bg-slate-100 print:text-black print:border-slate-300">
                  <th className="p-3">Cabang</th>
                  <th className="p-3">PJ &amp; WA</th>
                  <th className="p-3">Username Kasir</th>
                  <th className="p-3">Password Kasir</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right print:hidden">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 print:divide-slate-300">
                {cabangList.map(cabang => (
                  <tr key={cabang.id} className="hover:bg-slate-800/30 transition print:hover:bg-transparent">
                    <td className="p-3 font-bold text-white print:text-black">
                      <div>#{cabang.nomor} {cabang.nama}</div>
                      <div className="text-[10px] text-slate-500 font-normal">{cabang.kode} • {cabang.kota}</div>
                    </td>

                    <td className="p-3 text-slate-300 print:text-black">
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
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-400 font-mono print:bg-transparent print:text-black">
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
                        <span className="font-mono text-slate-300 print:text-black">
                          {cabang.kasir_password_plain || 'Kasir#Bawel2026!'}
                        </span>
                      )}
                    </td>

                    <td className="p-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          cabang.is_kasir_locked
                            ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30 print:text-rose-700'
                            : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 print:text-emerald-700'
                        }`}
                      >
                        {cabang.is_kasir_locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                        <span>{cabang.is_kasir_locked ? 'TERKUNCI' : 'AKTIF'}</span>
                      </span>
                    </td>

                    <td className="p-3 text-right print:hidden">
                      {editingCabangId === cabang.id ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSaveCabangKasir(cabang.id)}
                            disabled={savingCabang}
                            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 text-[10px] font-bold cursor-pointer"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCabangId(null)}
                            className="px-2 py-1 rounded bg-slate-800 text-slate-400 text-[10px] cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCabangId(cabang.id);
                              setEditKasirUsername(cabang.kasir_username || 'kasir');
                              setEditKasirPassword(cabang.kasir_password_plain || 'Kasir#Bawel2026!');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleGembokCabang(cabang)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] cursor-pointer ${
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
      </main>
    </div>
  );
}
