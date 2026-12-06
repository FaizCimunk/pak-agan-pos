'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  CalendarCheck, 
  Clock, 
  Calendar, 
  Save,
  Users,
  ShieldCheck,
  MessageCircle,
  WifiOff,
  CheckCircle2
} from 'lucide-react';
import { Cabang, Karyawan, Absensi, Shift } from '@/lib/types';
import {
  db,
  isBranchMatch,
  isKaryawanMarkedDeleted,
  isStandaloneOfflineMode,
  DEFAULT_OWNER_WHATSAPP,
  OWNER_WHATSAPP_STORAGE_KEY,
} from '@/lib/db';
import { formatRupiah, getTodayDateString, toWibDateString, toWibBusinessDateString, openExternalWhatsAppUrl } from '@/lib/utils';

interface BranchAttendanceModalProps {
  cabang: Cabang;
  activeShift: Shift | null;
  onClose: () => void;
  onSuccess: () => void;
}

interface WorkerAttendanceState {
  karyawan_id: string;
  karyawan_nama: string;
  role: string;
  tipe_gaji: 'harian' | 'bulanan';
  gaji_harian: number;
  status: 'hadir' | 'setengah_hari' | 'izin' | 'sakit' | 'alpa';
  jam_masuk: string;
  jam_pulang: string;
  catatan: string;
  approval_status?: 'pending' | 'approved' | 'rejected';
  alasan_penolakan?: string;
  initialSnapshot?: string;
}

export default function BranchAttendanceModal({
  cabang,
  activeShift,
  onClose,
  onSuccess,
}: BranchAttendanceModalProps) {
  const todayStr = activeShift?.waktu_buka
    ? toWibDateString(activeShift.waktu_buka)
    : toWibBusinessDateString(new Date()) || getTodayDateString();
  const standaloneOffline = isStandaloneOfflineMode();
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [workersList, setWorkersList] = useState<WorkerAttendanceState[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [ownerWaPhone, setOwnerWaPhone] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(OWNER_WHATSAPP_STORAGE_KEY) || DEFAULT_OWNER_WHATSAPP;
    }
    return DEFAULT_OWNER_WHATSAPP;
  });
  const isSubmittingRef = useRef<boolean>(false);

  const defaultStoreOpenTime = activeShift?.waktu_buka
    ? new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(activeShift.waktu_buka))
    : '08:00';

  const buildWorkersList = (allStaff: any[], existingRecords: any[]): WorkerAttendanceState[] => {
    // Hanya ambil staf aktif yang di-ploting ke cabang ini oleh Pusat (bukan owner & belum dihapus)
    const branchStaff = allStaff.filter(k => 
      isBranchMatch(k.cabang_id, cabang.id) && 
      k.role !== 'owner' && 
      k.is_active !== false && 
      !isKaryawanMarkedDeleted(k)
    );
    const list: WorkerAttendanceState[] = [];

    // 1. Masukkan catatan absensi hari ini HANYA untuk staf aktif cabang ini
    existingRecords.forEach(rec => {
      const staffObj = branchStaff.find(s => 
        s.id === rec.karyawan_id || 
        (s.nama && rec.karyawan_nama && s.nama.toLowerCase().trim() === rec.karyawan_nama.toLowerCase().trim())
      );
      if (!staffObj) return; // Abaikan staf yang sudah dihapus/dipindah oleh Pusat

      const jamMasuk = rec.jam_masuk || defaultStoreOpenTime;
      const jamPulang = rec.jam_pulang || '22:00';
      const status = rec.status || 'hadir';
      list.push({
        karyawan_id: staffObj.id,
        karyawan_nama: staffObj.nama,
        role: staffObj.role || 'helper',
        tipe_gaji: staffObj.tipe_gaji || 'harian',
        gaji_harian: rec.upah_harian_terhitung || staffObj.gaji_harian || (staffObj.gaji_pokok ? Math.round(staffObj.gaji_pokok / 6) : 100000),
        status,
        jam_masuk: jamMasuk,
        jam_pulang: jamPulang,
        catatan: rec.catatan && !rec.catatan.includes('Shift Sore-Malam') ? rec.catatan : '',
        approval_status: rec.approval_status || (rec.approved_at ? 'approved' : 'pending'),
        alasan_penolakan: rec.alasan_penolakan,
        initialSnapshot: `${status}|${jamMasuk}|${jamPulang}`,
      });
    });

    // 2. Tambahkan staf cabang reguler yang belum tercatat absensi hari ini
    branchStaff.forEach(st => {
      if (!list.some(item => item.karyawan_id === st.id)) {
        list.push({
          karyawan_id: st.id,
          karyawan_nama: st.nama,
          role: st.role,
          tipe_gaji: st.tipe_gaji || 'harian',
          gaji_harian: st.gaji_harian || (st.gaji_pokok ? Math.round(st.gaji_pokok / 6) : 100000),
          status: 'hadir',
          jam_masuk: defaultStoreOpenTime,
          jam_pulang: '22:00',
          catatan: '',
        });
      }
    });

    return list;
  };

  // Load workers for this branch & records on selected date (instan dari cache, lalu segarkan dari cloud)
  const loadBranchData = async () => {
    const cachedStaff = db.getAllKaryawanCached();
    const cachedRecords = db.getAbsensiListCached(undefined, cabang.id, selectedDate);
    if (cachedStaff.length > 0 || cachedRecords.length > 0) {
      setWorkersList(buildWorkersList(cachedStaff, cachedRecords));
      setLoading(false);
    } else {
      setLoading(true);
    }

    try {
      const [allStaff, existingRecords] = await Promise.all([
        db.getAllKaryawan(),
        db.getAbsensiList(undefined, cabang.id, selectedDate),
      ]);
      setWorkersList(buildWorkersList(allStaff, existingRecords));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBranchData();
  }, [cabang.id, selectedDate]);

  const updateWorkerStatus = (karyawanId: string, status: 'hadir' | 'setengah_hari' | 'izin' | 'sakit' | 'alpa') => {
    setWorkersList(prev => prev.map(w => {
      if (w.karyawan_id !== karyawanId) return w;
      return {
        ...w,
        status,
        jam_masuk: status === 'hadir' || status === 'setengah_hari' ? (w.jam_masuk || defaultStoreOpenTime) : '',
        jam_pulang: status === 'hadir' ? (w.jam_pulang || '22:00') : status === 'setengah_hari' ? '15:00' : '',
      };
    }));
  };

  const updateWorkerNote = (karyawanId: string, catatan: string) => {
    setSavedSuccess(false);
    setWorkersList(prev => prev.map(w => (w.karyawan_id === karyawanId ? { ...w, catatan } : w)));
  };

  const handleSaveOwnerWa = (val: string) => {
    setOwnerWaPhone(val);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(OWNER_WHATSAPP_STORAGE_KEY, val);
      } catch {}
    }
  };

  const buildAttendanceWhatsAppUrl = () => {
    const cleanPhone = (ownerWaPhone || DEFAULT_OWNER_WHATSAPP).replace(/[^0-9]/g, '').replace(/^0/, '62');
    const statusLabel = (s: WorkerAttendanceState['status']) =>
      s === 'hadir' ? 'Hadir' : s === 'setengah_hari' ? '1/2 Hari' : s === 'izin' ? 'Izin' : s === 'sakit' ? 'Sakit' : 'Alpa';

    const hadirList = workersList.filter(w => w.status === 'hadir' || w.status === 'setengah_hari');
    const absenList = workersList.filter(w => w.status !== 'hadir' && w.status !== 'setengah_hari');
    const pjLabel = activeShift?.karyawan_nama || cabang.pj_nama?.trim() || cabang.kasir_username || 'Kasir Outlet';

    const formatLine = (w: WorkerAttendanceState) => {
      const ket = w.catatan?.trim() ? ` — Ket: ${w.catatan.trim()}` : '';
      return `   • ${w.karyawan_nama} (${statusLabel(w.status)})${ket}`;
    };

    const msg = [
      `*LAPORAN PRESENSI STAF CABANG - SERABI BAWEL & WEDANG GEPREK*`,
      `-----------------------------------------`,
      `🏢 *Cabang:* ${cabang.nama}`,
      `📅 *Tanggal:* ${selectedDate}`,
      `👤 *Dicatat Oleh:* ${pjLabel}`,
      `📡 *Mode:* ${
        standaloneOffline
          ? 'MODE OFFLINE PENUH (Tersimpan Lokal HP - Belum Masuk Dashboard Pusat)'
          : 'MODE ONLINE (Terkirim ke Dashboard Pusat -> ACC Presensi)'
      }`,
      `-----------------------------------------`,
      `✅ *BERANGKAT (${hadirList.length} Staf):*`,
      ...(hadirList.length > 0 ? hadirList.map(formatLine) : ['   • Nihil']),
      ``,
      `❌ *TIDAK BERANGKAT (${absenList.length} Staf):*`,
      ...(absenList.length > 0 ? absenList.map(formatLine) : ['   • Nihil (Semua berangkat)']),
      `-----------------------------------------`,
      `_Arsip bukti kehadiran & keterangan untuk rekap gaji Boss._`,
    ].join('\n');

    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
  };

  const handleSaveAttendance = async () => {
    if (isSubmittingRef.current || saving) return;
    isSubmittingRef.current = true;
    setSaving(true);
    try {
      const entries = workersList.map(w => {
        const jMasuk = w.jam_masuk || defaultStoreOpenTime;
        const jPulang = w.jam_pulang || '22:00';
        const currentSnapshot = `${w.status}|${jMasuk}|${jPulang}|${(w.catatan || '').trim()}`;
        const preserveApproved = w.approval_status === 'approved' && w.initialSnapshot === `${w.status}|${jMasuk}|${jPulang}` && !(w.catatan || '').trim();
        return {
          karyawan_id: w.karyawan_id,
          karyawan_nama: w.karyawan_nama,
          cabang_id: cabang.id,
          cabang_nama: cabang.nama,
          tanggal: selectedDate,
          jam_masuk: jMasuk,
          jam_pulang: jPulang,
          status: w.status,
          upah_harian: Number(w.gaji_harian) || 100000,
          catatan: w.catatan,
          recorded_by: activeShift?.karyawan_nama || cabang.pj_nama?.trim() || 'Kasir Outlet',
          approval_status: preserveApproved ? ('approved' as const) : ('pending' as const),
        };
      });

      await db.saveBranchAttendance(entries);
      setSavedSuccess(true);
    } catch (err: any) {
      alert('Gagal menyimpan presensi: ' + err.message);
    } finally {
      setSaving(false);
      isSubmittingRef.current = false;
    }
  };

  // Kalkulasi total upah yang hadir hari ini
  const totalHadirCount = workersList.filter(w => w.status === 'hadir' || w.status === 'setengah_hari').length;
  const totalUpahHariIni = workersList.reduce((sum, w) => {
    const mult = w.status === 'hadir' ? 1 : w.status === 'setengah_hari' ? 0.5 : 0;
    return sum + (Number(w.gaji_harian) * mult);
  }, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-1 sm:p-3 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-2xl w-full h-full sm:h-auto max-h-[98vh] shadow-2xl border border-slate-100 overflow-hidden flex flex-col min-h-0">
        
        {/* Header */}
        <div className="px-4 py-2 sm:px-5 sm:py-3 border-b border-slate-100 flex items-center justify-between bg-emerald-50/70 shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-brand-primary text-white flex items-center justify-center font-bold shadow-sm shadow-brand-dark/20 shrink-0">
              <CalendarCheck className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight">
                  Presensi &amp; Absensi Toko
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                  {cabang.kode}
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 font-medium">
                Outlet: <strong>{cabang.nama}</strong> • Catat kehadiran staf hari ini
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Date Selector & Status Ploting Pusat */}
        <div className="px-4 py-1.5 sm:px-5 sm:py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center space-x-1.5">
            <Calendar className="w-3.5 h-3.5 text-brand-primary shrink-0" />
            <span className="font-bold text-slate-700 hidden sm:inline">Tanggal:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg font-mono font-bold text-xs text-slate-800 outline-none focus:border-brand-primary"
            />
          </div>

          {/* Badge Terpusat (Ploting staf hanya dari Dashboard Pusat) */}
          <div className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-xl bg-emerald-100/80 border border-emerald-300 text-emerald-900 font-bold text-[10px] sm:text-[11px] shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>Ploting Staf Terpusat (Owner/Pusat)</span>
          </div>
        </div>

        {/* Daftar Karyawan Hadir Hari Ini */}
        <div className="p-3 sm:p-4 overflow-y-auto space-y-2 flex-1 min-h-0">
          {loading ? (
            <div className="text-center py-6 text-slate-400 text-xs">
              Memuat data absensi staf...
            </div>
          ) : workersList.length === 0 ? (
            <div className="text-center py-8 text-slate-500 text-xs bg-slate-50 rounded-2xl p-6 space-y-2.5 border border-dashed border-slate-200">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="font-extrabold text-slate-800 text-sm">
                Belum ada staf yang di-ploting ke outlet ini oleh Pusat.
              </p>
              <p className="text-[11px] text-slate-500 max-w-md mx-auto leading-relaxed">
                Penambahan staf baru dan penempatan cabang hanya dapat diatur oleh Owner/Admin melalui <strong>Dashboard Pusat (/admin)</strong> demi standarisasi &amp; keamanan data gaji.
              </p>
            </div>
          ) : (
            workersList.map((worker) => {
              return (
                <div 
                  key={worker.karyawan_id}
                  className="p-2 sm:p-2.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-500/40 transition-all shadow-soft-sm"
                >
                  {/* Row Staf & Status */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <div className="flex items-center space-x-2 min-w-0">
                      <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center font-extrabold text-xs shrink-0">
                        {worker.karyawan_nama.charAt(0).toUpperCase()}
                      </div>
                      <div className="flex flex-wrap items-center gap-1 min-w-0">
                        <span className="font-extrabold text-slate-900 text-xs sm:text-sm truncate">
                          {worker.karyawan_nama}
                        </span>
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600 capitalize">
                          {worker.role}
                        </span>
                        {worker.approval_status === 'approved' && (
                          <span className="text-[8.5px] font-extrabold px-1.5 py-0.2 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            ✓ ACC
                          </span>
                        )}
                        {worker.approval_status === 'pending' && (
                          <span className="text-[8.5px] font-extrabold px-1.5 py-0.2 rounded-full bg-amber-50 text-amber-800 border border-amber-300">
                            ⏳ Menunggu ACC
                          </span>
                        )}
                        {worker.approval_status === 'rejected' && (
                          <span className="text-[8.5px] font-extrabold px-1.5 py-0.2 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                            ✕ Ditolak
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Status Presensi (Buka - Tutup Toko) */}
                    <div className="flex items-center flex-wrap gap-1">
                      {(['hadir', 'setengah_hari', 'izin', 'sakit', 'alpa'] as const).map(st => {
                        const isSelected = worker.status === st;
                        let activeStyle = '';
                        let label = '';
                        if (st === 'hadir') {
                          activeStyle = 'bg-emerald-600 text-white shadow-xs';
                          label = 'Hadir';
                        } else if (st === 'setengah_hari') {
                          activeStyle = 'bg-sky-600 text-white shadow-xs';
                          label = '½ Hari';
                        } else if (st === 'izin') {
                          activeStyle = 'bg-amber-500 text-white shadow-xs';
                          label = 'Izin';
                        } else if (st === 'sakit') {
                          activeStyle = 'bg-indigo-600 text-white shadow-xs';
                          label = 'Sakit';
                        } else {
                          activeStyle = 'bg-rose-600 text-white shadow-xs';
                          label = 'Alpa';
                        }

                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => updateWorkerStatus(worker.karyawan_id, st)}
                            className={`px-2 py-1 rounded-lg text-[10px] sm:text-xs font-bold transition-all btn-tactile whitespace-nowrap ${
                              isSelected 
                                ? activeStyle 
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}

                    </div>
                  </div>

                  {/* Input Keterangan / Alasan per Staf (Terkirim ke Dashboard & WA Owner) */}
                  <div className="mt-1.5">
                    <input
                      type="text"
                      value={worker.catatan || ''}
                      onChange={(e) => updateWorkerNote(worker.karyawan_id, e.target.value)}
                      placeholder={
                        worker.status === 'hadir' || worker.status === 'setengah_hari'
                          ? 'Keterangan hadir / shift (opsional)...'
                          : 'Tulis alasan izin / sakit / tidak berangkat...'
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              );
            })
          )}

          {/* Banner Sukses Setelah Simpan + Tombol Langsung Kirim ke WA Owner */}
          {savedSuccess && (
            <div className={`p-3.5 rounded-2xl border space-y-2.5 ${
              standaloneOffline ? 'bg-amber-50 border-amber-300 text-amber-950' : 'bg-emerald-50 border-emerald-300 text-emerald-950'
            }`}>
              <div className="flex items-start gap-2">
                {standaloneOffline ? (
                  <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                )}
                <div className="text-xs leading-snug">
                  <div className="font-black">
                    {standaloneOffline
                      ? `Presensi ${workersList.length} staf tersimpan LOKAL di HP (Mode Offline Penuh)!`
                      : `Presensi ${workersList.length} staf berhasil dikirim ke Dashboard Pusat!`}
                  </div>
                  <p className="text-[11px] opacity-85 mt-0.5">
                    {standaloneOffline
                      ? 'Tidak mengirim ke server pusat. Kirim rekap absen & keterangannya ke WA Owner agar tetap terekap untuk penggajian.'
                      : 'Masuk ke Dashboard Pusat → Pusat Persetujuan (ACC Presensi), sekaligus kirim bukti WA ke Owner.'}
                  </p>
                </div>
              </div>
              <a
                href={buildAttendanceWhatsAppUrl()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => openExternalWhatsAppUrl(buildAttendanceWhatsAppUrl(), e)}
                className="w-full py-2.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm transition-all btn-tactile"
              >
                <MessageCircle className="w-4 h-4 fill-white" />
                <span>Kirim Rekap Presensi + Keterangan ke WA Owner</span>
              </a>
            </div>
          )}
        </div>

        {/* Footer Summary & Save */}
        <div className="px-4 py-2 sm:px-5 sm:py-2.5 border-t border-slate-100 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs">
            <div className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-bold">
              Hadir: <span className="font-extrabold text-emerald-700">{totalHadirCount}</span>/{workersList.length}
            </div>
            <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-0.5">
              <span className="text-[10px] font-bold text-slate-500 whitespace-nowrap">WA Owner:</span>
              <input
                type="tel"
                value={ownerWaPhone}
                onChange={(e) => handleSaveOwnerWa(e.target.value)}
                placeholder="081398431313"
                className="w-28 font-mono font-bold text-[11px] text-slate-900 bg-transparent outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end space-x-2">
            <button
              type="button"
              onClick={() => {
                if (savedSuccess) {
                  onSuccess();
                } else {
                  onClose();
                }
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-100 transition-colors"
            >
              {savedSuccess ? 'Selesai' : 'Tutup'}
            </button>
            {workersList.length > 0 && (
              <a
                href={buildAttendanceWhatsAppUrl()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => openExternalWhatsAppUrl(buildAttendanceWhatsAppUrl(), e)}
                className="px-3 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white font-black text-xs shadow-sm transition-all btn-tactile flex items-center space-x-1"
                title="Kirim daftar absensi + keterangan langsung ke WhatsApp Owner"
              >
                <MessageCircle className="w-3.5 h-3.5 fill-white" />
                <span>WA Owner</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleSaveAttendance}
              disabled={saving}
              className="px-4 py-1.5 sm:px-5 rounded-xl bg-brand-primary hover:bg-emerald-800 text-white font-black text-xs shadow-md shadow-emerald-900/20 transition-all btn-tactile flex items-center space-x-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : standaloneOffline ? 'Simpan Lokal' : 'Ajukan Presensi'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
