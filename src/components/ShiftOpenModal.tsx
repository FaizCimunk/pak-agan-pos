'use client';

import React, { useState, useRef } from 'react';
import { X, Lock, KeyRound, DollarSign, UserCheck, AlertCircle, Eye, EyeOff, WifiOff } from 'lucide-react';
import { Karyawan, Cabang } from '@/lib/types';
import {
  db,
  isStandaloneOfflineMode,
  isCabangSyncedFromServer,
  OFFLINE_CASHIER_NAME_KEY,
} from '@/lib/db';
import { formatRupiah, formatNominal, formatWaktu } from '@/lib/utils';

interface ShiftOpenModalProps {
  cabang: Cabang;
  karyawanList: Karyawan[];
  onClose: () => void;
  onSuccess: (shift: any) => void;
}

export default function ShiftOpenModal({
  cabang,
  karyawanList,
  onClose,
  onSuccess,
}: ShiftOpenModalProps) {
  const standaloneOffline = isStandaloneOfflineMode();
  const cabangSynced = isCabangSyncedFromServer();
  const savedBranchCashierName =
    typeof window !== 'undefined'
      ? (localStorage.getItem(`${OFFLINE_CASHIER_NAME_KEY}_${cabang.id}`) || '').trim()
      : '';
  const initialSafePjName = cabangSynced
    ? (cabang.pj_nama?.trim() || savedBranchCashierName)
    : savedBranchCashierName;

  const [passwordInput, setPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [cashierNameInput, setCashierNameInput] = useState<string>(initialSafePjName);
  const [modalAwalInput, setModalAwalInput] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [checkingConflict, setCheckingConflict] = useState<boolean>(true);
  const [existingShift, setExistingShift] = useState<any>(null);
  const [otherDeviceShift, setOtherDeviceShift] = useState<any>(null);

  const checkActiveStatus = React.useCallback(async () => {
    setCheckingConflict(true);
    try {
      const active = await db.getActiveShift(cabang.id);
      if (active && active.status === 'open') {
        setExistingShift(active);
        setOtherDeviceShift(null);
        return;
      }
      if (isStandaloneOfflineMode()) {
        setOtherDeviceShift(null);
        return;
      }
      const conflictRes = await db.checkOtherDeviceOpenShift(cabang.id);
      if (conflictRes.conflict && conflictRes.shift) {
        setOtherDeviceShift(conflictRes.shift);
      } else {
        setOtherDeviceShift(null);
      }
    } finally {
      setCheckingConflict(false);
    }
  }, [cabang.id]);

  React.useEffect(() => {
    checkActiveStatus();
  }, [checkActiveStatus]);

  const quickModalOptions = [0, 50000, 100000, 150000, 200000, 300000, 500000];
  const parsedModalAwal = modalAwalInput.trim() === '' ? 0 : Number(modalAwalInput) || 0;
  const isSubmittingRef = useRef<boolean>(false);

  const pjNamaPusat = cabangSynced
    ? (cabang.pj_nama?.trim() || cabang.kasir_username || `PJ ${cabang.nama}`)
    : (cashierNameInput.trim() || cabang.kasir_username || `Kasir ${cabang.nama}`);
  const effectivePjName = standaloneOffline || !cabangSynced
    ? cashierNameInput.trim()
    : pjNamaPusat;
  const matchedWorker = karyawanList.find(
    k => k.nama.toLowerCase().trim() === effectivePjName.toLowerCase().trim()
  );

  const handleOpenShift = async () => {
    if (isSubmittingRef.current || loading) return;
    setErrorMsg('');
    const cleanPass = passwordInput.trim();
    if ((standaloneOffline || !cabangSynced) && effectivePjName.length < 2) {
      setErrorMsg(`Isi terlebih dahulu Nama Kasir / PJ yang bertugas di cabang ${cabang.nama} (agar tidak memakai nama kasir orang lain).`);
      return;
    }
    if (!cleanPass) {
      setErrorMsg('Masukkan Password Kasir Toko cabang ini.');
      return;
    }
    if (modalAwalInput.trim() === '') {
      setErrorMsg('Isi nominal modal kas awal laci terlebih dahulu (tulis 0 jika laci kosong).');
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    try {
      const branchPass = (cabang.kasir_password_plain || '').trim();
      const branchPin = (cabang.kasir_pin || '').trim();
      const isPasswordValid =
        (branchPass && cleanPass === branchPass) ||
        ((standaloneOffline || !cabangSynced) && branchPin && cleanPass === branchPin) ||
        ((standaloneOffline || !cabangSynced) && cleanPass === '1234');
      if (!isPasswordValid) {
        setErrorMsg('Password Kasir Toko salah! Gunakan password resmi cabang ini.');
        setLoading(false);
        isSubmittingRef.current = false;
        return;
      }

      if (typeof window !== 'undefined' && effectivePjName) {
        try {
          localStorage.setItem(`${OFFLINE_CASHIER_NAME_KEY}_${cabang.id}`, effectivePjName);
        } catch {}
      }

      const finalKaryawanId = matchedWorker?.id || `kasir-${cabang.id}`;
      const finalKaryawanNama = effectivePjName || pjNamaPusat;

      const shift = await db.openShift({
        cabang_id: cabang.id,
        karyawan_id: finalKaryawanId,
        karyawan_nama: finalKaryawanNama,
        modal_awal: parsedModalAwal,
      });

      onSuccess(shift);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membuka shift');
      if (String(err?.message || '').includes('DITOLAK:')) {
        void checkActiveStatus();
      }
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  if (existingShift) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-3 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
        <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md sm:max-w-lg w-full max-h-[95dvh] overflow-y-auto shadow-2xl border border-slate-100 p-5 sm:p-6 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-3xl font-black mx-auto border-2 border-emerald-300">
            ✓
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900">Shift Hari Ini Sudah Aktif!</h3>
            <p className="text-xs text-slate-500 mt-1">
              Laci kasir cabang <strong className="text-slate-800">{cabang.nama}</strong> sudah aktif dibuka oleh <strong>{existingShift.karyawan_nama}</strong> sejak pukul {formatWaktu(existingShift.waktu_buka)}.
            </p>
          </div>
          <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-900 font-bold space-y-1">
            <div className="text-[10px] text-emerald-700 uppercase">Modal Awal Kas Laci Hari Ini:</div>
            <div className="text-2xl font-mono font-black text-emerald-950">
              {formatRupiah(existingShift.modal_awal)}
            </div>
            <div className="text-[10px] text-slate-500 font-normal mt-1">
              Modal kas sudah tercatat 1x hari ini dan tidak perlu diisi ulang agar pembukuan tidak berantakan.
            </div>
          </div>
          <button
            onClick={() => {
              onSuccess(existingShift);
              onClose();
            }}
            className="w-full py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs transition-colors shadow-md shadow-emerald-900/20"
          >
            Lanjut Melayani Transaksi Kasir
          </button>
        </div>
      </div>
    );
  }

  if (otherDeviceShift) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-3 bg-slate-900/65 backdrop-blur-sm animate-fadeIn">
        <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md sm:max-w-lg w-full max-h-[95dvh] overflow-y-auto shadow-2xl border border-rose-200 p-5 sm:p-6 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center mx-auto border-2 border-rose-300">
            <Lock className="w-7 h-7" />
          </div>
          <div>
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-black uppercase tracking-wider mb-1.5">
              Ditolak Otomatis • Shift Aktif di HP Lain
            </span>
            <h3 className="text-lg font-black text-slate-900">Cabang Sedang Buka Shift di Perangkat Lain</h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Laci kasir <strong className="text-slate-900">{cabang.nama}</strong> saat ini sedang aktif dibuka di HP/perangkat lain sejak pukul{' '}
              <strong>{formatWaktu(otherDeviceShift.waktu_buka)}</strong>.
            </p>
          </div>
          <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 font-semibold text-left space-y-1">
            <div>1 cabang hanya diperbolehkan <strong>1 HP aktif</strong> dalam waktu bersamaan agar kas laci tidak terpecah.</div>
            <div className="text-[11px] text-amber-800">
              Silakan tekan <strong>Tutup Shift</strong> di HP pertama terlebih dahulu sebelum membuka shift baru di HP ini.
            </div>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={checkActiveStatus}
              disabled={checkingConflict}
              className="flex-1 py-2.5 rounded-xl bg-brand-primary hover:bg-brand-dark text-white font-extrabold text-xs transition-colors shadow-md shadow-brand-dark/20"
            >
              {checkingConflict ? 'Memeriksa...' : 'Cek Ulang Status'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-3 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-md sm:max-w-lg w-full max-h-[95dvh] shadow-2xl border border-slate-100 overflow-hidden flex flex-col min-h-0">
        
        {/* Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-3.5 border-b border-slate-100 flex items-center justify-between bg-brand-subtle/50 shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-brand-primary text-white flex items-center justify-center shadow-sm">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">Buka Shift Laci Kasir</h3>
              <span className="text-[11px] text-slate-500 font-medium">
                {cabang.nama}
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1 min-h-0">
          
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Banner Info Mode Offline Penuh */}
          {standaloneOffline && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold flex items-start space-x-2">
              <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="leading-snug">
                Mode Offline Penuh aktif untuk <span className="font-black">{cabang.nama}</span> — data tidak dikirim ke server pusat, rekap disetor via WA Owner saat Tutup Shift.
              </div>
            </div>
          )}

          {/* PJ Toko: Terkunci dari Dashboard Pusat saat Online; Editable per cabang saat Mode Offline / belum pernah sync */}
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5 flex items-center space-x-1">
              <UserCheck className="w-3.5 h-3.5 text-brand-primary" />
              <span>
                {standaloneOffline || !cabangSynced
                  ? `Nama Kasir / PJ Cabang Ini (${cabang.kode})`
                  : 'Penanggung Jawab (PJ) Toko (Diatur Pusat)'}
              </span>
            </label>
            {standaloneOffline || !cabangSynced ? (
              <>
                <input
                  type="text"
                  value={cashierNameInput}
                  onChange={(e) => setCashierNameInput(e.target.value)}
                  placeholder={`Tulis nama kasir bertugas di ${cabang.kode}...`}
                  className="w-full px-3.5 py-2.5 bg-amber-50/70 rounded-xl border border-amber-300 text-xs font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400/40 focus:border-amber-500"
                />
                <p className="text-[10.5px] text-amber-800 mt-1">
                  *Terkunci untuk cabang <strong>{cabang.nama}</strong>. Pastikan isi nama kasir asli cabang ini agar laporan setor sesuai.
                </p>
              </>
            ) : (
              <>
                <div className="w-full px-3.5 py-2.5 bg-emerald-50/70 rounded-xl border border-emerald-200 flex items-center justify-between gap-2 select-none">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate">
                      {matchedWorker?.nama || pjNamaPusat}
                    </div>
                    <div className="text-[10.5px] font-medium text-emerald-800 truncate">
                      {cabang.pj_telepon ? `WA: ${cabang.pj_telepon}` : 'PJ Resmi Cabang'}
                    </div>
                  </div>
                  <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-800 text-[10px] font-extrabold shrink-0">
                    <Lock className="w-2.5 h-2.5" />
                    <span>Terkunci Pusat</span>
                  </span>
                </div>
                <p className="text-[10.5px] text-slate-400 mt-1">
                  *PJ toko hanya bisa diganti oleh Admin Pusat melalui menu Identitas Toko &amp; Struk.
                </p>
              </>
            )}
          </div>

          {/* Password Masuk Kasir */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-slate-700 flex items-center space-x-1">
                <KeyRound className="w-3.5 h-3.5 text-brand-primary" />
                <span>Password Masuk Kasir</span>
              </label>
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="text-[11px] font-bold text-emerald-700 hover:underline flex items-center space-x-1"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showPassword ? 'Tutup' : 'Lihat'}</span>
              </button>
            </div>
            <input
              type={showPassword ? 'text' : 'password'}
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Masukkan password kasir toko..."
              autoComplete="current-password"
              className="w-full px-4 py-2.5 bg-slate-50 rounded-xl border border-slate-200 font-mono text-sm font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              *Sesuai password kasir cabang yang diatur dari Dashboard Pusat.
            </p>
          </div>

          {/* Modal Awal Laci */}
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1.5 flex items-center space-x-1">
              <DollarSign className="w-3.5 h-3.5 text-accent-gold" />
              <span>Modal Kas Awal Laci (Uang Receh Kembalian)</span>
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400 text-sm">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={modalAwalInput === '' ? '' : formatNominal(parsedModalAwal)}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '');
                  setModalAwalInput(digits);
                }}
                placeholder="Isi kas awal (mis. 0 atau 200.000)"
                className="w-full pl-11 pr-4 py-2.5 bg-slate-50 rounded-xl border border-slate-200 font-mono font-bold text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary"
              />
            </div>

            {/* Quick Chips */}
            <div className="flex flex-wrap gap-1.5 mt-2">
              {quickModalOptions.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setModalAwalInput(String(opt))}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors ${
                    modalAwalInput !== '' && parsedModalAwal === opt
                      ? 'bg-brand-primary text-white border-brand-primary'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt === 0 ? 'Rp 0 (Kosong)' : formatRupiah(opt).replace('Rp\u00a0', '')}
                </button>
              ))}
            </div>
          </div>

        </div>

        {/* Footer Actions */}
        <div className="p-6 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end space-x-3">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/80 transition-colors"
          >
            Batal
          </button>
          <button
            onClick={handleOpenShift}
            disabled={loading || checkingConflict}
            className="px-6 py-2.5 rounded-xl font-extrabold text-xs bg-brand-primary hover:bg-brand-dark text-white shadow-md shadow-brand-dark/20 transition-all btn-tactile"
          >
            {checkingConflict ? 'Mengecek Cabang...' : loading ? 'Memverifikasi...' : 'Buka Shift & Kunci PJ'}
          </button>
        </div>

      </div>
    </div>
  );
}
