'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { 
  User, 
  Eye, 
  EyeOff, 
  ShieldCheck, 
  ArrowRight, 
  KeyRound,
  AlertCircle,
  WifiOff
} from 'lucide-react';
import { db, setStandaloneOfflineMode } from '@/lib/db';
import AiBadgeFooter from '@/components/AiBadgeFooter';

export default function LoginPage() {
  const router = useRouter();

  // Unified Single-Door Login State
  const [identifier, setIdentifier] = useState<string>('');
  const [pin, setPin] = useState<string>('');
  const [showPin, setShowPin] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [offlineLoading, setOfflineLoading] = useState<boolean>(false);

  // Bersihkan kredensial lama di perangkat & Auto-Restore Sesi jika tab masih aktif
  useEffect(() => {
    if (typeof window !== 'undefined') {
      // Pastikan tidak ada data sandi tersimpan di localstorage aplikasi
      localStorage.removeItem('pakagan_saved_username');
      localStorage.removeItem('pakagan_saved_password');
      localStorage.removeItem('pakagan_saved_name');
      localStorage.removeItem('pakagan_saved_role');
      localStorage.removeItem('pakagan_remember_login');

      // 2. Auto-Restore Sesi jika pengguna membuka kembali tab / aplikasi yang aktif
      const userStr = localStorage.getItem('pakagan_user') || sessionStorage.getItem('pakagan_user');
      const kasirSession = localStorage.getItem('pakagan_kasir_session') || sessionStorage.getItem('pakagan_kasir_session');
      const lockedCabangId = localStorage.getItem('pakagan_device_cabang_id');

      if (userStr) {
        try {
          const user = JSON.parse(userStr);
          if (user.role === 'kasir' || kasirSession || lockedCabangId) {
            window.location.replace('/pos');
            return;
          }
          router.replace('/admin');
          return;
        } catch {}
      } else if (kasirSession && lockedCabangId) {
        window.location.replace('/pos');
        return;
      }
    }
  }, [router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const targetIdentifier = identifier.trim();
    const targetPassword = pin.trim();

    if (!targetIdentifier) {
      setErrorMsg('Harap masukkan Username.');
      return;
    }
    if (!targetPassword) {
      setErrorMsg('Harap masukkan Password.');
      return;
    }

    setLoading(true);
    try {
      setStandaloneOfflineMode(false);
      const res = await db.authenticateUser(targetIdentifier, targetPassword);

      if (!res.success || !res.user) {
        setErrorMsg(res.message || 'Username atau Password tidak valid.');
        setLoading(false);
        return;
      }

      const user = res.user;

      // 1. Tablet Kasir Toko Cabang (KEAMANAN KETAT: Kredensial kasir TIDAK disimpan agar laci aman dari salah klik)
      if (user.id.startsWith('kasir-') || user.role === 'kasir') {
        const targetCabangId = user.cabang_id;
        if (typeof window !== 'undefined') {
          localStorage.setItem('pakagan_device_cabang_id', targetCabangId);
          localStorage.setItem('pakagan_kasir_session', user.nama || 'Kasir Cabang');
          localStorage.setItem('pakagan_user', JSON.stringify(user));
          sessionStorage.setItem('pakagan_kasir_session', user.nama || 'Kasir Cabang');
          sessionStorage.setItem('pakagan_user', JSON.stringify(user));
          window.location.assign('/pos');
          return;
        }
        router.push('/pos');
        return;
      }

      // 2. Admin Pusat (Owner Pak Agan) & Role Lainnya
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('pakagan_user', JSON.stringify(user));
        sessionStorage.setItem('pakagan_owner_authenticated', 'true');
      }
      router.push('/admin');
    } catch (err: any) {
      setErrorMsg('Terjadi kendala saat verifikasi: ' + (err.message || 'Error'));
      setLoading(false);
    }
  };

  const handleOfflineStandaloneLogin = async () => {
    setErrorMsg(null);
    const targetIdentifier = identifier.trim();
    const targetPassword = pin.trim();

    if (!targetIdentifier) {
      setErrorMsg('Masukkan Username kasir cabang terlebih dahulu untuk masuk Mode Offline Penuh.');
      return;
    }
    if (!targetPassword) {
      setErrorMsg('Masukkan Password kasir cabang terlebih dahulu.');
      return;
    }

    setOfflineLoading(true);
    try {
      const res = await db.authenticateUser(targetIdentifier, targetPassword, { offlineOnly: true });
      if (!res.success || !res.user) {
        setErrorMsg(
          res.message ||
            'Username atau Password tidak cocok dengan data cabang di perangkat ini. Pastikan memakai kredensial cabang yang tersimpan di HP (atau bawaan kasir_cbg1..10).'
        );
        setOfflineLoading(false);
        return;
      }

      const user = res.user;
      if (!user.id.startsWith('kasir-') && user.role !== 'kasir') {
        setErrorMsg('Mode Kasir Offline Penuh khusus akun Kasir Cabang (contoh: kasir_cbg1).');
        setOfflineLoading(false);
        return;
      }

      setStandaloneOfflineMode(true);
      if (typeof window !== 'undefined') {
        localStorage.setItem('pakagan_device_cabang_id', user.cabang_id);
        localStorage.setItem('pakagan_kasir_session', user.nama || 'Kasir Mode Offline');
        localStorage.setItem('pakagan_user', JSON.stringify(user));
        sessionStorage.setItem('pakagan_kasir_session', user.nama || 'Kasir Mode Offline');
        sessionStorage.setItem('pakagan_user', JSON.stringify(user));
        window.location.assign('/pos');
        return;
      }
      router.push('/pos');
    } catch (err: any) {
      setStandaloneOfflineMode(false);
      setErrorMsg('Gagal membuka Mode Offline Penuh: ' + (err.message || 'Error'));
      setOfflineLoading(false);
    }
  };

  return (
    <main className="min-h-screen relative flex flex-col items-center justify-center p-4 bg-slate-900/5 select-none overflow-x-hidden">
      {/* Decorative Ambient Lighting */}
      <div className="absolute top-0 w-full h-80 bg-gradient-to-b from-emerald-100/60 to-transparent pointer-events-none" />
      <div className="absolute -left-20 top-20 w-80 h-80 bg-emerald-500 rounded-full mix-blend-multiply filter blur-[120px] opacity-25 pointer-events-none animate-pulse" />
      <div className="absolute -right-20 bottom-20 w-80 h-80 bg-amber-400 rounded-full mix-blend-multiply filter blur-[120px] opacity-20 pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        
        {/* 3D Card with Emerald Top Border */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-[0_25px_60px_rgba(5,150,105,0.18)] border-t-[5px] border-emerald-600 relative overflow-hidden">
          
          {/* Subtle Inner Gradient Header */}
          <div className="absolute top-0 left-0 w-full h-28 bg-gradient-to-b from-emerald-50/70 to-transparent pointer-events-none" />

          {/* BRAND EMBLEM & HEADER */}
          <div className="relative z-10 flex flex-col items-center mb-6 text-center">
            
            {/* HD 3D Custom Logo Badge */}
            <div className="w-20 h-20 mb-3 relative flex items-center justify-center">
              <div className="absolute inset-0 bg-gradient-to-tr from-amber-400/40 to-emerald-500/30 rounded-2xl blur-lg" />
              
              <div className="w-18 h-18 rounded-2xl bg-gradient-to-br from-emerald-800 via-emerald-900 to-emerald-950 p-1 shadow-[0_10px_25px_rgba(6,78,59,0.4)] border-2 border-emerald-400/50 relative flex items-center justify-center overflow-hidden">
                <div className="flex flex-col items-center justify-center text-center">
                  <div className="flex items-center justify-center gap-0.5 text-2xl drop-shadow-md">
                    <span>🥞</span>
                    <span>🍵</span>
                  </div>
                  <span className="text-[9px] font-black tracking-widest text-amber-300 uppercase mt-0.5 drop-shadow">
                    HD ASLI
                  </span>
                </div>
              </div>
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight leading-tight">
              SERABI BAWEL &amp; WEDANG GEPREK
            </h1>
            
            {/* Pill Badge Branding Grup */}
            <span className="inline-flex items-center gap-1.5 mt-2.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-black uppercase tracking-wider shadow-xs">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>SERABI BAWEL &amp; WEDANG GEPREK GRUP</span>
            </span>
          </div>

          {/* ERROR ALERT NOTIFICATION */}
          {errorMsg && (
            <div className="relative z-10 mb-5 p-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-bold shadow-xs flex items-start gap-2 animate-shake">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="leading-snug">{errorMsg}</div>
            </div>
          )}

          {/* MAIN SECURE UNIFIED LOGIN FORM */}
          <form onSubmit={handleLogin} className="space-y-4 relative z-10">
            
            {/* INPUT USERNAME */}
            <div>
              <label className="block text-xs font-extrabold text-slate-800 mb-1.5">
                Username:
              </label>
              <div className="relative">
                <input
                  type="text"
                  name="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Masukkan Username"
                  required
                  autoCapitalize="none"
                  autoComplete="username"
                  className="w-full pl-10 pr-3.5 py-3 rounded-2xl border border-slate-200 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 text-slate-900 bg-slate-50 text-xs font-bold transition-all shadow-inner"
                />
                <div className="w-5 h-5 absolute left-3 top-3.5 flex items-center justify-center text-slate-400">
                  <User className="w-4 h-4 text-emerald-700" />
                </div>
              </div>
            </div>

            {/* INPUT PASSWORD */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-extrabold text-slate-800">
                  Password:
                </label>
                <button
                  type="button"
                  onClick={() => setShowPin(!showPin)}
                  className="text-[11px] text-emerald-800 font-black hover:underline cursor-pointer flex items-center gap-1"
                >
                  {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showPin ? 'Tutup' : 'Lihat'}</span>
                </button>
              </div>

              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  name="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Masukkan Password"
                  required
                  autoComplete="current-password"
                  className="w-full pl-10 pr-10 py-3 rounded-2xl border border-slate-200 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 text-slate-900 bg-slate-50 text-xs font-bold transition-all shadow-inner"
                />
                <div className="w-5 h-5 absolute left-3 top-3.5 flex items-center justify-center text-slate-400">
                  <KeyRound className="w-4 h-4 text-emerald-700" />
                </div>
              </div>
            </div>

            {/* SUBMIT BUTTON (TEBAL & TAKTIL HIJAU EMERALD) */}
            <button
              type="submit"
              disabled={loading || offlineLoading}
              className="w-full py-3.5 px-4 rounded-2xl font-black text-sm tracking-wide transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer btn-tactile bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 hover:from-emerald-700 hover:to-emerald-900 text-white shadow-emerald-700/30 border border-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed mt-2"
            >
              <span>{loading ? 'MEMVERIFIKASI KREDENSIAL...' : 'MASUK KE SISTEM'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            {/* TOMBOL MODE KASIR OFFLINE PENUH (0 KIRIM KE SERVER, REKAP VIA WA OWNER) */}
            <div className="pt-1">
              <button
                type="button"
                onClick={handleOfflineStandaloneLogin}
                disabled={loading || offlineLoading}
                className="w-full py-2.5 px-4 rounded-2xl font-extrabold text-xs tracking-wide transition-all flex items-center justify-center gap-2 cursor-pointer bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
                title="Buka kasir murni lokal di perangkat ini tanpa koneksi/pengiriman data ke server pusat"
              >
                <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>{offlineLoading ? 'MEMBUKA MODE OFFLINE...' : 'MASUK MODE KASIR OFFLINE (TANPA SERVER)'}</span>
              </button>
              <p className="text-[10.5px] text-slate-500 text-center mt-1.5 leading-snug">
                Mode Offline menyimpan semua data terpisah di HP &amp; tidak mengirim ke Dashboard Pusat (rekap akhir shift dikirim ke WA Owner).
              </p>
            </div>

          </form>

          {/* FOOTER HELPER INFO */}
          <div className="mt-6 pt-4 border-t border-slate-100 text-center relative z-10">
            <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Sistem Terenkripsi &bull; Akses Resmi Terlindungi</span>
            </div>
          </div>

        </div>

        {/* Powered by ivokgrup Pill Badge */}
        <AiBadgeFooter className="mt-4" />

      </div>
    </main>
  );
}
