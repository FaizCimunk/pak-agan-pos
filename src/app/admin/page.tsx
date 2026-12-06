'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import AdminSidebar, { AdminTabId } from '@/components/AdminSidebar';
import ApprovalActionModal from '@/components/ApprovalActionModal';
import PayrollSlipModal from '@/components/PayrollSlipModal';
import EditSalaryModal from '@/components/EditSalaryModal';
import PayrollRecapReportModal from '@/components/PayrollRecapReportModal';
import ApprovalRecapReportModal from '@/components/ApprovalRecapReportModal';
import EditCabangModal from '@/components/EditCabangModal';
import EditFixedCostModal from '@/components/EditFixedCostModal';
import EditMenuModal from '@/components/EditMenuModal';
import CreateExpenseModal from '@/components/CreateExpenseModal';
import CreateKaryawanModal from '@/components/CreateKaryawanModal';
import DailyBranchReportModal from '@/components/DailyBranchReportModal';
import PayoutSalaryModal from '@/components/PayoutSalaryModal';
import ProfilTokoManager from '@/components/ProfilTokoManager';
import FixedCostPaymentManager from '@/components/FixedCostPaymentManager';
import BukuTabunganModal from '@/components/BukuTabunganModal';
import ShiftMutasiModal, { getShiftAuditSummary } from '@/components/ShiftMutasiModal';

import { 
  Cabang, 
  MenuItem, 
  Karyawan, 
  Transaksi, 
  PengeluaranKasbon, 
  Payroll,
  Absensi,
  Shift,
  FixedCostHarianCabang,
  PembayaranFixedCostBulanan,
  RekapPenjualanHarian,
  TabunganKaryawanItem
} from '@/lib/types';
import {
  db,
  isBranchMatch,
  isAbsensiApproved,
  isKaryawanMarkedDeleted,
  getKaryawanUuid,
  hasSessionPulled,
  markSessionPulled,
  clearSessionPulled,
  canRunManualSync,
  recordManualSync,
} from '@/lib/db';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { formatRupiah, formatNominal, parseNominal, formatWaktu, formatTanggalId, generateWhatsAppPayrollSlipLink, formatKaryawanRole, getTodayDateString, toWibDateString, getShiftOperationalDate, getBusinessDateForRecord, getWibMonthQueryRange, getWibDayWindowQueryRange } from '@/lib/utils';

import { 
  TrendingUp, 
  Receipt, 
  Clock, 
  Plus, 
  Lock, 
  Store, 
  Calendar,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  ArrowRight,
  DollarSign,
  CalendarCheck,
  UserCheck,
  CheckCircle2,
  Check,
  Printer,
  Search,
  FileDown,
  FileText,
  Pencil,
  Trash2,
  Building2,
  ArrowRightLeft,
  PiggyBank,
  MapPin,
  X,
  ShoppingBag,
  Wallet,
  ExternalLink,
  MessageCircle,
  XCircle,
  Filter,
  Sparkles,
  Menu,
  CreditCard,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Eye,
  Wifi,
  WifiOff
} from 'lucide-react';

const OWNER_AUTH_KEY = 'pakagan_owner_authenticated';

export default function AdminDashboardPage() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [ownerPinInput, setOwnerPinInput] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<AdminTabId>('ringkasan');
  const [approvalSubTab, setApprovalSubTab] = useState<'presensi' | 'belanja'>('belanja');
  const [showFormulaGuide, setShowFormulaGuide] = useState<boolean>(false);

  const [cabangList, setCabangList] = useState<Cabang[]>([]);
  const [selectedCabangId, setSelectedCabangId] = useState<string>('all');
  const [selectedAbsensiDate, setSelectedAbsensiDate] = useState<string>(getTodayDateString());
  const [absensiDateFilterMode, setAbsensiDateFilterMode] = useState<'selected' | 'all'>('all');
  const [absensiApprovalFilter, setAbsensiApprovalFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [menuList, setMenuList] = useState<MenuItem[]>([]);
  const [karyawanList, setKaryawanList] = useState<Karyawan[]>([]);
  const [transaksiList, setTransaksiList] = useState<Transaksi[]>([]);
  const [expenseList, setExpenseList] = useState<PengeluaranKasbon[]>([]);
  const [payrollList, setPayrollList] = useState<Payroll[]>([]);
  const [absensiList, setAbsensiList] = useState<Absensi[]>([]);
  const [tabunganLogs, setTabunganLogs] = useState<TabunganKaryawanItem[]>([]);
  const [shiftList, setShiftList] = useState<Shift[]>([]);
  const [rekapHarianList, setRekapHarianList] = useState<RekapPenjualanHarian[]>([]);
  const [shiftHistoryDateMode, setShiftHistoryDateMode] = useState<'selected' | 'all'>('selected');
  const [shiftStatusFilter, setShiftStatusFilter] = useState<'all' | 'closed' | 'open'>('all');
  const [liveChecking, setLiveChecking] = useState<boolean>(false);
  const liveCheckingRef = useRef<boolean>(false);
  const [lastLiveCheckAt, setLastLiveCheckAt] = useState<string>('');
  const [isAdminOnline, setIsAdminOnline] = useState<boolean>(true);

  // State Rekap Uang Masuk Bersih Rekening Boss
  const [selectedBossSummaryDate, setSelectedBossSummaryDate] = useState<string>(getTodayDateString());
  const selectedDateRef = useRef<string>(selectedBossSummaryDate);
  selectedDateRef.current = selectedBossSummaryDate;
  const [showAdvancedTables, setShowAdvancedTables] = useState<boolean>(false);

  const stepBossSummaryDate = (offsetDays: number) => {
    const base = selectedBossSummaryDate ? new Date(`${selectedBossSummaryDate}T00:00:00`) : new Date();
    base.setDate(base.getDate() + offsetDays);
    setSelectedBossSummaryDate(getTodayDateString(base));
  };

  // Modals
  const [selectedCabangForEdit, setSelectedCabangForEdit] = useState<Cabang | null>(null);
  const [selectedCabangForFixedCost, setSelectedCabangForFixedCost] = useState<Cabang | null>(null);
  const [isAddingNewCabang, setIsAddingNewCabang] = useState<boolean>(false);
  const [selectedExpenseForApproval, setSelectedExpenseForApproval] = useState<PengeluaranKasbon | null>(null);
  const [selectedKaryawanForSalaryEdit, setSelectedKaryawanForSalaryEdit] = useState<Karyawan | null>(null);
  const [selectedKaryawanForTabungan, setSelectedKaryawanForTabungan] = useState<Karyawan | null>(null);
  const [selectedKaryawanForPlot, setSelectedKaryawanForPlot] = useState<Karyawan | null>(null);
  const [targetBranchIdForPlot, setTargetBranchIdForPlot] = useState<string>('');
  const [selectedPayrollSlip, setSelectedPayrollSlip] = useState<Payroll | null>(null);
  const [selectedPayrollForPayout, setSelectedPayrollForPayout] = useState<Payroll | null>(null);
  const [showPayrollReportModal, setShowPayrollReportModal] = useState<boolean>(false);
  const [showDailyReportModal, setShowDailyReportModal] = useState<boolean>(false);
  const [selectedShiftForMutasi, setSelectedShiftForMutasi] = useState<Shift | null>(null);
  const [selectedMenuForEdit, setSelectedMenuForEdit] = useState<MenuItem | null>(null);
  const [isAddingNewMenu, setIsAddingNewMenu] = useState<boolean>(false);
  const [selectedMenuCabangFilter, setSelectedMenuCabangFilter] = useState<string>('all');
  const [menuBranchViewMode, setMenuBranchViewMode] = useState<'branch_only' | 'manage_all'>('branch_only');

  // Approval Center Filters & State
  const [approvalDateFilter, setApprovalDateFilter] = useState<string>(getTodayDateString());
  const [approvalDateMode, setApprovalDateMode] = useState<'selected' | 'all'>('all');
  const [approvalStatusFilter, setApprovalStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [approvalJenisFilter, setApprovalJenisFilter] = useState<'all' | 'belanja'>('all');
  const [approvalCabangFilter, setApprovalCabangFilter] = useState<string>('all');
  const [approvalSearch, setApprovalSearch] = useState<string>('');
  const [showApprovalReportModal, setShowApprovalReportModal] = useState<boolean>(false);

  const [showCreateExpenseModal, setShowCreateExpenseModal] = useState<boolean>(false);

  const [showCreateKaryawanModal, setShowCreateKaryawanModal] = useState<boolean>(false);

  const handleDeleteKaryawan = async (karyawanId: string, nama: string) => {
    const confirmDelete = confirm(`Apakah Anda yakin ingin menghapus akun karyawan "${nama}"?\n\nKaryawan akan dihapus secara permanen dari sistem rekap gaji dan daftar staf.`);
    if (!confirmDelete) return;

    // Optimistic UI state update: langsung hilangkan dari daftar agar tampilan instan & bersih
    setKaryawanList(prev => prev.filter(k => k.id !== karyawanId && k.nama !== nama));

    try {
      await db.deleteKaryawan(karyawanId, nama);
      await refreshAllData();
      alert(`Karyawan "${nama}" berhasil dihapus permanen dari sistem.`);
    } catch (err) {
      console.error('Gagal menghapus karyawan:', err);
      await refreshAllData();
      alert(`Terjadi kendala saat menghapus karyawan "${nama}". Silakan coba lagi.`);
    }
  };

  // Payroll Period (Rentang Tanggal Langsung: Dari -> Sampai) & Branch Filters
  const [payrollBranchFilter, setPayrollBranchFilter] = useState<string>('all');
  const [payrollStartDate, setPayrollStartDate] = useState<string>('');
  const [payrollEndDate, setPayrollEndDate] = useState<string>(getTodayDateString());
  const [payrollMonth] = useState<number>(new Date().getMonth() + 1);
  const [payrollYear] = useState<number>(new Date().getFullYear());

  // Fixed Cost Monthly Payments & Deduction Mode (Kas Riil vs Cadangan Amortisasi /30 Hr)
  const [fixedCostPayments, setFixedCostPayments] = useState<PembayaranFixedCostBulanan[]>([]);
  const [fixedCostDeductionMode, setFixedCostDeductionMode] = useState<'kas_riil' | 'cadangan_amortisasi'>('kas_riil');
  // Scope Fixed Cost 10 Cabang: default hanya menghitung cabang yg sudah lapor/tutup shift hari itu agar tidak langsung minus besar di pagi/siang hari
  const [fixedCostScope, setFixedCostScope] = useState<'active_only' | 'all_branches'>('active_only');
  // Upah Staf Deduction Mode (Default: Presensi Riil Hadir & Di-ACC, opsional: Standar /6 Hr)
  const [upahDeductionMode, setUpahDeductionMode] = useState<'presensi_riil' | 'standar_harian'>('presensi_riil');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedMode = localStorage.getItem('pakagan_upah_mode');
      if (savedMode === 'standar_harian' || savedMode === 'presensi_riil') {
        setUpahDeductionMode(savedMode);
      }
      const savedFcMode = localStorage.getItem('pakagan_fixed_cost_mode');
      if (savedFcMode === 'kas_riil' || savedFcMode === 'cadangan_amortisasi') {
        setFixedCostDeductionMode(savedFcMode);
      }
      const savedFcScope = localStorage.getItem('pakagan_fixed_cost_scope');
      if (savedFcScope === 'active_only' || savedFcScope === 'all_branches') {
        setFixedCostScope(savedFcScope);
      }
    }
  }, []);

  const handleChangeFixedCostMode = (mode: 'kas_riil' | 'cadangan_amortisasi') => {
    setFixedCostDeductionMode(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('pakagan_fixed_cost_mode', mode);
    }
  };

  const handleChangeFixedCostScope = (scope: 'active_only' | 'all_branches') => {
    setFixedCostScope(scope);
    if (typeof window !== 'undefined') {
      localStorage.setItem('pakagan_fixed_cost_scope', scope);
    }
  };

  const handleChangeUpahMode = (mode: 'presensi_riil' | 'standar_harian') => {
    setUpahDeductionMode(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('pakagan_upah_mode', mode);
    }
  };

  // Check auth session (auto-authenticate for direct seamless access)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isAuth = sessionStorage.getItem(OWNER_AUTH_KEY) === 'true';
      if (!isAuth) {
        sessionStorage.setItem(OWNER_AUTH_KEY, 'true');
      }
      setIsAuthenticated(true);

      // Pembersihan otomatis sisa data uji coba Temon di client local storage
      const isCleanedTest = localStorage.getItem('pakagan_temon_test_cleaned_v2');
      if (!isCleanedTest) {
        localStorage.setItem('pakagan_temon_test_cleaned_v2', 'true');
        try {
          const tabKey = 'pak_agan_tabungan_karyawan';
          const localTab = JSON.parse(localStorage.getItem(tabKey) || '[]');
          const filteredTab = localTab.filter((t: any) => 
            !t.keterangan?.includes('b36bc6ce-668a-453b-810c-a5ab3165aa4f') &&
            !t.keterangan?.includes('5b7111a6-e2c8-4b15-96ce-1d2a0d78d05a') &&
            !(t.karyawan_nama && t.karyawan_nama.toLowerCase() === 'temon')
          );
          localStorage.setItem(tabKey, JSON.stringify(filteredTab));

          const expKey = 'pak_agan_expenses';
          const localExp = JSON.parse(localStorage.getItem(expKey) || '[]');
          const filteredExp = localExp.filter((e: any) => 
            e.id !== 'b36bc6ce-668a-453b-810c-a5ab3165aa4f' &&
            !(e.pemohon_nama && e.pemohon_nama.toLowerCase() === 'temon')
          );
          localStorage.setItem(expKey, JSON.stringify(filteredExp));

          const absKey = 'pak_agan_absensi';
          const localAbs = JSON.parse(localStorage.getItem(absKey) || '[]');
          const filteredAbs = localAbs.filter((a: any) => 
            a.id !== '5b7111a6-e2c8-4b15-96ce-1d2a0d78d05a' &&
            a.id !== 'a2fdf705-d01d-4de6-a750-4b87acf00197' &&
            !(a.karyawan_nama && a.karyawan_nama.toLowerCase() === 'temon')
          );
          localStorage.setItem(absKey, JSON.stringify(filteredAbs));

          const karKey = 'pak_agan_karyawan';
          const localKar = JSON.parse(localStorage.getItem(karKey) || '[]');
          const updatedKar = localKar.map((k: any) => 
            (k.nama && k.nama.toLowerCase() === 'temon')
              ? { ...k, total_tabungan: 0, utang_nominal: 0 }
              : k
          );
          localStorage.setItem(karKey, JSON.stringify(updatedKar));
        } catch (e) {
          console.warn('Auto cleanup error:', e);
        }
      }
    }
  }, []);

  const handleLogoutOwner = () => {
    if (typeof window !== 'undefined') {
      clearSessionPulled('admin_master');
      sessionStorage.removeItem('pakagan_master_root_authenticated');
      sessionStorage.removeItem(OWNER_AUTH_KEY);
      sessionStorage.removeItem('pakagan_user');
      localStorage.removeItem('pakagan_user');
      window.location.href = '/';
    }
  };

  const isRefreshingRef = useRef(false);
  const queuedRefreshRef = useRef(false);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const salesTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLoadedMonthRef = useRef<string>('');
  const transaksiListRef = useRef<Transaksi[]>([]);
  transaksiListRef.current = transaksiList;

  const mergeTransaksiWindow = useCallback(
    (existing: Transaksi[], fresh: Transaksi[], startIso: string, endIso: string): Transaksi[] => {
      const startMs = new Date(startIso).getTime();
      const endMs = new Date(endIso).getTime();
      const map = new Map<string, Transaksi>();
      for (const trx of existing) {
        const tMs = new Date(trx.waktu).getTime();
        if (!isNaN(tMs) && tMs >= startMs && tMs <= endMs) {
          continue; // Akan digantikan oleh data terbaru dalam jendela live delta
        }
        map.set(trx.invoice_no || trx.id, trx);
      }
      for (const trx of fresh) {
        map.set(trx.invoice_no || trx.id, trx);
      }
      return Array.from(map.values()).sort(
        (a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime()
      );
    },
    []
  );

  // Load Data Admin (Aturan Sekali Tarik Per Sesi + Hemat Kuota D1: tanpa menarik ribuan struk transaksi harian)
  const refreshAllData = useCallback(async (forceCloud: boolean = false) => {
    if (isRefreshingRef.current) {
      queuedRefreshRef.current = true;
      return;
    }
    isRefreshingRef.current = true;
    try {
      const monthRange = getWibMonthQueryRange(selectedDateRef.current);
      lastLoadedMonthRef.current = monthRange.monthKey;

      const sessionScope = 'admin_master';
      const offlineOnly = !forceCloud && hasSessionPulled(sessionScope);
      if (offlineOnly) {
        await db.fetchLatestAdminDelta();
      }

      const [cabangs, menus, kars, trxs, expenses, payrolls, abs, fcPayments, rekapRes, tabLogs] = await Promise.all([
        db.getCabangList({ offlineOnly }),
        db.getMenuList({ offlineOnly }),
        db.getAllKaryawan({ offlineOnly }),
        // Dashboard pusat fokus rekap harian & shift (tidak pernah tarik rincian struk satuan dari D1)
        db.getTransaksiList(undefined, { startIso: monthRange.startIso, endIso: monthRange.endIso, offlineOnly: true }),
        db.getPengeluaranList(undefined, { offlineOnly }),
        db.getPayrollList({ offlineOnly }),
        db.getAbsensiList(undefined, undefined, undefined, { offlineOnly }),
        db.getFixedCostPayments(undefined, undefined, { offlineOnly }),
        db.getRekapHarianList(undefined, undefined, { offlineOnly }),
        db.getTabunganKaryawanList(undefined, { offlineOnly }),
      ]);

      setCabangList(cabangs);
      setMenuList(menus);
      setKaryawanList(kars);
      setTransaksiList(trxs);
      setExpenseList(expenses);
      setPayrollList(payrolls);
      setAbsensiList(abs);
      setFixedCostPayments(fcPayments);
      setRekapHarianList(rekapRes.list);
      setTabunganLogs(tabLogs);

      const shifts = await db.getShiftList(undefined, {
        transactions: trxs,
        expenses,
        karyawans: kars,
        cabangs,
        offlineOnly,
      });
      setShiftList(shifts);

      if (!offlineOnly && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        markSessionPulled(sessionScope);
      }
    } catch (err) {
      console.warn('refreshAllData error:', err);
    } finally {
      isRefreshingRef.current = false;
      if (queuedRefreshRef.current) {
        queuedRefreshRef.current = false;
        void refreshAllData(false);
      }
    }
  }, []);

  // Refresh Ringan Penjualan & Shift (dipanggil hanya saat berpindah bulan baru di kalender)
  const refreshSalesAndShiftData = useCallback(
    async (mode: 'live_delta' | 'full_month' = 'live_delta') => {
      if (isRefreshingRef.current) return;
      try {
        const monthRange = getWibMonthQueryRange(selectedDateRef.current);
        const needFullMonth = mode === 'full_month' || lastLoadedMonthRef.current !== monthRange.monthKey;
        const queryRange = needFullMonth
          ? monthRange
          : getWibDayWindowQueryRange(selectedDateRef.current, 2, 1);

        lastLoadedMonthRef.current = monthRange.monthKey;

        const [fetchedTrxs, expenses, rekapRes] = await Promise.all([
          db.getTransaksiList(undefined, { startIso: queryRange.startIso, endIso: queryRange.endIso, offlineOnly: true }),
          db.getPengeluaranList(undefined, { offlineOnly: true }),
          db.getRekapHarianList(monthRange.startIso.slice(0, 10), monthRange.endIso.slice(0, 10)),
        ]);

        const nextTrxs = needFullMonth
          ? fetchedTrxs
          : mergeTransaksiWindow(transaksiListRef.current, fetchedTrxs, queryRange.startIso, queryRange.endIso);

        setTransaksiList(nextTrxs);
        setExpenseList(expenses);
        setRekapHarianList(rekapRes.list);

        const shifts = await db.getShiftList(undefined, {
          transactions: nextTrxs,
          expenses,
          offlineOnly: true,
        });
        setShiftList(shifts);
      } catch (err) {
        console.warn('refreshSalesAndShiftData error:', err);
      }
    },
    [mergeTransaksiWindow]
  );

  // Saat Boss berpindah bulan pada pemilih tanggal, tarik rekap bulan tersebut
  const selectedMonthKey = selectedBossSummaryDate.slice(0, 7);
  useEffect(() => {
    if (lastLoadedMonthRef.current && lastLoadedMonthRef.current !== selectedMonthKey) {
      refreshSalesAndShiftData('full_month');
    }
  }, [selectedMonthKey, refreshSalesAndShiftData]);

  // Sync manual dengan cooldown 15 detik agar kuota D1 tidak boros
  const [manualSyncing, setManualSyncing] = useState<boolean>(false);

  const handleManualSyncAdmin = async () => {
    const gate = canRunManualSync('admin_master', 20000);
    if (!gate.allowed) {
      alert(`Data baru saja disinkronkan. Tunggu ${gate.remainingSeconds} detik lagi sebelum sinkron ulang (hemat kuota D1).`);
      return;
    }
    recordManualSync('admin_master');
    setManualSyncing(true);
    try {
      await db.syncAllOfflineQueues();
      await refreshAllData(true);
      if (typeof window !== 'undefined') {
        setLastLiveCheckAt(localStorage.getItem('pakagan_last_live_check_at') || new Date().toISOString());
      }
    } finally {
      setManualSyncing(false);
    }
  };

  // Cek super ringan HANYA status Live Buka/Tutup Shift & Rekap cabang (0 tarik struk / nota satuan!)
  const handleCheckLiveShiftsOnly = useCallback(async (silent = false) => {
    if (liveCheckingRef.current) return;
    const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    setIsAdminOnline(onlineNow);
    if (!onlineNow) {
      if (!silent) {
        alert('Internet / WiFi sedang mati — menampilkan data Buka & Tutup Shift terakhir yang tersimpan di perangkat ini.');
      }
      return;
    }

    liveCheckingRef.current = true;
    setLiveChecking(true);
    try {
      const res = await db.fetchLiveOutletShiftsOnly(silent ? 12000 : 8000);
      if (res.reason === 'cooldown') {
        if (!silent) {
          alert('Cek live baru saja dijalankan — tunggu beberapa detik agar kuota Cloudflare D1 tetap hemat.');
        }
        return;
      }
      if (res.checkedAt) {
        setLastLiveCheckAt(res.checkedAt);
      }
      const [cabangs, rekapRes] = await Promise.all([
        db.getCabangList({ offlineOnly: true }),
        db.getRekapHarianList(undefined, undefined, { offlineOnly: true }),
      ]);
      setCabangList(cabangs);
      setRekapHarianList(rekapRes.list);
      const shifts = await db.getShiftList(undefined, {
        transactions: transaksiListRef.current,
        cabangs,
        offlineOnly: true,
      });
      setShiftList(shifts);
    } catch (err) {
      console.warn('handleCheckLiveShiftsOnly error:', err);
    } finally {
      liveCheckingRef.current = false;
      setLiveChecking(false);
    }
  }, []);

  useEffect(() => {
    // Sekali tarik per sesi saat tab Admin pertama dibuka; reload biasa baca cache lokal
    if (typeof window !== 'undefined') {
      setIsAdminOnline(navigator.onLine !== false);
      setLastLiveCheckAt(localStorage.getItem('pakagan_last_live_check_at') || '');
    }
    void refreshAllData(false).then(() => {
      if (typeof window !== 'undefined') {
        const storedTs = localStorage.getItem('pakagan_last_live_check_at');
        if (storedTs) setLastLiveCheckAt(storedTs);
      }
    });

    const scheduleLocalRefresh = () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = setTimeout(() => {
        // Hanya segarkan state dari cache lokal HP/browser (0 query ke D1!)
        void refreshAllData(false);
      }, 600);
    };

    const handleUpdate = () => scheduleLocalRefresh();
    const handleOnline = () => {
      setIsAdminOnline(true);
      void handleCheckLiveShiftsOnly(true);
    };
    const handleOffline = () => {
      setIsAdminOnline(false);
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && navigator.onLine !== false) {
        setIsAdminOnline(true);
        void handleCheckLiveShiftsOnly(true);
      }
    };

    window.addEventListener('pak_agan_db_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pak_agan_db_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      if (salesTimerRef.current) clearTimeout(salesTimerRef.current);
    };
  }, [refreshAllData, handleCheckLiveShiftsOnly]);

  // Filtered Transaksi
  const filteredTransaksi = useMemo(() => {
    if (selectedCabangId === 'all') return transaksiList;
    return transaksiList.filter(t => isBranchMatch(t.cabang_id, selectedCabangId));
  }, [transaksiList, selectedCabangId]);

  // Filtered Expenses
  const filteredExpenses = useMemo(() => {
    if (selectedCabangId === 'all') return expenseList;
    return expenseList.filter(e => isBranchMatch(e.cabang_id, selectedCabangId));
  }, [expenseList, selectedCabangId]);

  // Aggregate Metrics (hanya shift yang sudah Tutup Buku / Rekap Harian Abadi di Cloudflare D1)
  const openShiftIdsAll = useMemo(() => {
    return new Set(shiftList.filter(s => s.status === 'open').map(s => s.id));
  }, [shiftList]);

  const totalOmzetGlobal = useMemo(() => {
    const trxSum = filteredTransaksi.reduce((sum, t) => {
      if (t.status !== 'completed') return sum;
      if (t.shift_id && openShiftIdsAll.has(t.shift_id)) return sum;
      return sum + t.total;
    }, 0);
    const rekapSum = rekapHarianList
      .filter(r => selectedCabangId === 'all' || isBranchMatch(r.cabang_id, selectedCabangId))
      .reduce((sum, r) => sum + Number(r.omzet_kotor || 0), 0);
    return Math.max(trxSum, rekapSum);
  }, [filteredTransaksi, rekapHarianList, selectedCabangId, openShiftIdsAll]);

  const totalTransaksiCount = useMemo(() => {
    const trxCount = filteredTransaksi.filter(
      t => t.status === 'completed' && !(t.shift_id && openShiftIdsAll.has(t.shift_id))
    ).length;
    const rekapCount = rekapHarianList
      .filter(r => selectedCabangId === 'all' || isBranchMatch(r.cabang_id, selectedCabangId))
      .reduce((sum, r) => sum + Number(r.jumlah_nota || 0), 0);
    return Math.max(trxCount, rekapCount);
  }, [filteredTransaksi, rekapHarianList, selectedCabangId, openShiftIdsAll]);

  const pendingExpenses = useMemo(() => {
    return expenseList.filter(e => e.status === 'pending');
  }, [expenseList]);

  const pendingAbsensi = useMemo(() => {
    return absensiList.filter(a => a.approval_status === 'pending');
  }, [absensiList]);

  const totalPendingApprovals = pendingExpenses.length + pendingAbsensi.length;

  const navigateToApproval = (sub: 'presensi' | 'belanja' = 'belanja') => {
    setActiveTab('approval');
    setApprovalSubTab(sub);
    void (async () => {
      const updatedPending = await db.fetchLatestPendingApprovals();
      if (updatedPending) {
        const [expenses, abs] = await Promise.all([
          db.getPengeluaranList(undefined, { offlineOnly: true }),
          db.getAbsensiList(undefined, undefined, undefined, { offlineOnly: true }),
        ]);
        setExpenseList(expenses);
        setAbsensiList(abs);
      }
    })();
  };

  // Total Pengeluaran / Belanja Toko disetujui pada tanggal terpilih (pengganti Kasbon Berjalan)
  const totalBelanjaSelectedDate = useMemo(() => {
    return expenseList
      .filter(e => {
        if (e.status !== 'approved') return false;
        if (selectedCabangId !== 'all' && !isBranchMatch(e.cabang_id, selectedCabangId)) return false;
        const bizDate = getBusinessDateForRecord({
          timestamp: e.tanggal,
          shiftId: e.shift_id,
          cabangId: e.cabang_id,
          shifts: shiftList,
          isBranchEqual: isBranchMatch,
        });
        return bizDate === selectedBossSummaryDate;
      })
      .reduce((sum, e) => sum + Number(e.nominal || 0), 0);
  }, [expenseList, selectedCabangId, shiftList, selectedBossSummaryDate]);

  // Tampilkan Buka Shift (LIVE) & Tutup Buku di Riwayat Harian; angka KPI/Tekor tetap khusus shift yang sudah closed
  const filteredShiftHistory = useMemo(() => {
    return shiftList
      .filter(s => {
        if (shiftStatusFilter !== 'all' && s.status !== shiftStatusFilter) return false;
        const matchBranch = selectedCabangId === 'all' || isBranchMatch(s.cabang_id, selectedCabangId);
        if (!matchBranch) return false;
        if (shiftHistoryDateMode === 'selected') {
          const shiftDate = getShiftOperationalDate(s);
          return shiftDate === selectedBossSummaryDate;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        return new Date(b.waktu_buka).getTime() - new Date(a.waktu_buka).getTime();
      });
  }, [shiftList, shiftStatusFilter, selectedCabangId, shiftHistoryDateMode, selectedBossSummaryDate]);

  // Filtered Absensi List berdasarkan Cabang, Tanggal Terpilih, & Status ACC Boss
  const filteredAbsensiList = useMemo(() => {
    return absensiList
      .filter(a => {
        const matchBranch = selectedCabangId === 'all' || isBranchMatch(a.cabang_id, selectedCabangId);
        const matchDate = absensiDateFilterMode === 'all' || a.tanggal === selectedAbsensiDate;
        const appStatus = a.approval_status || 'approved';
        const matchApproval = absensiApprovalFilter === 'all' || appStatus === absensiApprovalFilter;
        return matchBranch && matchDate && matchApproval;
      })
      .sort((a, b) => {
        const rank = (x: Absensi) => {
          const st = x.approval_status || 'approved';
          return st === 'pending' ? 0 : st === 'approved' ? 1 : 2;
        };
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        const tDiff = new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime();
        if (!isNaN(tDiff) && tDiff !== 0) return tDiff;
        return (b.created_at || '').localeCompare(a.created_at || '');
      });
  }, [absensiList, selectedCabangId, absensiDateFilterMode, selectedAbsensiDate, absensiApprovalFilter]);

  // Filtered Approval Expenses dengan Jejak Audit Tanggal Pengajuan Asli & Filter Status
  const filteredApprovalExpenses = useMemo(() => {
    return expenseList.filter(exp => {
      if (approvalCabangFilter !== 'all' && !isBranchMatch(exp.cabang_id, approvalCabangFilter)) return false;
      if (approvalJenisFilter === 'belanja' && exp.jenis !== 'belanja' && exp.jenis !== 'kasbon') return false;
      if (approvalStatusFilter !== 'all' && exp.status !== approvalStatusFilter) return false;
      if (approvalDateMode === 'selected') {
        const itemDate = getBusinessDateForRecord({
          timestamp: exp.tanggal,
          shiftId: exp.shift_id,
          cabangId: exp.cabang_id,
          shifts: shiftList,
          isBranchEqual: isBranchMatch,
        });
        if (itemDate !== approvalDateFilter) return false;
      }
      if (approvalSearch.trim()) {
        const q = approvalSearch.toLowerCase();
        const branchName = cabangList.find(c => isBranchMatch(c.id, exp.cabang_id))?.nama.toLowerCase() || '';
        return (
          exp.keperluan.toLowerCase().includes(q) ||
          exp.pemohon_nama.toLowerCase().includes(q) ||
          branchName.includes(q) ||
          exp.id.toLowerCase().includes(q)
        );
      }
      return true;
    }).sort((a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime());
  }, [expenseList, approvalCabangFilter, approvalJenisFilter, approvalStatusFilter, approvalDateMode, approvalDateFilter, approvalSearch, cabangList, shiftList]);

  // Handle Delete Menu Item (Khusus Admin Pusat)
  const handleDeleteMenu = async (item: MenuItem) => {
    const confirmed = confirm(
      `HAPUS MENU RESMI PUSAT:\n\nApakah Anda yakin ingin menghapus menu "${item.nama}" (${item.kode}) dari master resep pusat?\n\nSetelah dihapus, tablet kasir di seluruh cabang tidak dapat lagi menjual menu ini.`
    );
    if (!confirmed) return;

    try {
      await db.deleteMenu(item.id);
      await refreshAllData();
    } catch (err: any) {
      alert(err.message || 'Gagal menghapus menu');
    }
  };

  // Toggle Penjualan Menu di Cabang Tertentu (1-Click Quick Toggle)
  const handleToggleMenuBranch = async (item: MenuItem, targetCabangId: string) => {
    let currentBranchIds: string[];
    const isAll = !item.cabang_ids || item.cabang_ids.length === 0 || item.cabang_ids.includes('all');

    if (isAll) {
      // Sebelumnya aktif di semua cabang, sekarang matikan untuk targetCabangId
      currentBranchIds = cabangList.map(c => c.id).filter(id => !isBranchMatch(id, targetCabangId));
    } else if (item.cabang_ids && item.cabang_ids.some(id => isBranchMatch(id, targetCabangId))) {
      // Sebelumnya aktif di cabang ini, matikan
      currentBranchIds = item.cabang_ids.filter(id => !isBranchMatch(id, targetCabangId));
    } else {
      // Sebelumnya tidak aktif di cabang ini, aktifkan
      currentBranchIds = [...(item.cabang_ids || []), targetCabangId];
      // Jika setelah ditambah ternyata mencakup seluruh cabang, kembalikan ke [] (semua cabang)
      if (cabangList.length > 0 && cabangList.every(c => currentBranchIds.some(id => isBranchMatch(id, c.id)))) {
        currentBranchIds = [];
      }
    }

    try {
      await db.saveMenu({ id: item.id, cabang_ids: currentBranchIds });
      await refreshAllData();
    } catch (err: any) {
      alert(err.message || 'Gagal mengubah ketersediaan cabang');
    }
  };

  // Label Periode Tanggal untuk PDF & Header (Rentang Dari -> Sampai)
  const payrollDateLabel = useMemo(() => {
    const d2 = new Date(payrollEndDate || getTodayDateString());
    const s2 = isNaN(d2.getTime()) ? (payrollEndDate || getTodayDateString()) : d2.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    if (!payrollStartDate) {
      return `Akumulasi Berjalan (s.d. ${s2})`;
    }
    const d1 = new Date(payrollStartDate);
    const s1 = isNaN(d1.getTime()) ? payrollStartDate : d1.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    return s1 === s2 ? s1 : `${s1} s.d. ${s2}`;
  }, [payrollStartDate, payrollEndDate]);

  // Handle Payroll Calculation & Locking (Sesuai Rentang Tanggal Terpilih, Tanpa Potongan Tabungan di Muka)
  const calculatedPayrollDrafts = useMemo(() => {
    const startBound = payrollStartDate && payrollEndDate && payrollStartDate > payrollEndDate ? payrollEndDate : payrollStartDate;
    const endBound = payrollStartDate && payrollEndDate && payrollStartDate > payrollEndDate ? payrollStartDate : payrollEndDate;

    return karyawanList
      .filter(k => k.role !== 'owner' && k.is_active !== false)
      .filter(k => payrollBranchFilter === 'all' || isBranchMatch(k.cabang_id, payrollBranchFilter))
      .map(kar => {
        const branch = cabangList.find(c => isBranchMatch(c.id, kar.cabang_id));
        const unsettled: PengeluaranKasbon[] = [];
        const totalKasbon = 0;

        // Cari riwayat Kunci Periode penuh terakhir staf ini (tidak memotong hitungan hadir jika baru Tarik/Bon sebagian)
        const lastPaid = payrollList
          .filter(
            p =>
              p.karyawan_id === kar.id &&
              p.status === 'paid' &&
              p.tanggal_kunci &&
              (p.keterangan || '').includes('Kunci Periode')
          )
          .sort((a, b) => (b.tanggal_kunci || '').localeCompare(a.tanggal_kunci || ''))[0];
        const lastPaidDate = lastPaid?.tanggal_kunci ? lastPaid.tanggal_kunci.slice(0, 10) : '';

        // Kehadiran Staf (Hanya Yang Sudah Di-ACC Owner)
        const match = absensiList.filter(a => {
          const isMatchId = a.karyawan_id === kar.id || 
                            (a.karyawan_nama && a.karyawan_nama.toLowerCase() === kar.nama.toLowerCase());
          if (!isMatchId) return false;
          if (!isAbsensiApproved(a)) return false;

          // Jika user memfilter tanggal 'Dari' manual, ikuti tanggal manual
          if (startBound) {
            if (a.tanggal < startBound) return false;
          } else if (lastPaidDate) {
            // Mode default akumulasi berjalan: hitung kehadiran setelah pencairan gaji terakhir
            if (a.tanggal <= lastPaidDate) return false;
          }

          return !endBound || a.tanggal <= endBound;
        });

        let totalDays = 0;
        const upahRate = kar.gaji_harian || (kar.gaji_pokok ? Math.round(kar.gaji_pokok / 6) : 100000);
        let gajiPokok = 0;
        for (const a of match) {
          if (a.status === 'hadir') {
            totalDays += 1;
            gajiPokok += a.upah_harian_terhitung !== undefined && a.upah_harian_terhitung > 0 ? a.upah_harian_terhitung : upahRate;
          } else if (a.status === 'setengah_hari') {
            totalDays += 0.5;
            gajiPokok += a.upah_harian_terhitung !== undefined && a.upah_harian_terhitung > 0 ? a.upah_harian_terhitung : Math.round(upahRate * 0.5);
          }
        }

        // Tambahan Upah Hadir / Perbaikan Gaji manual yang diinput via Buku Dompet ikut menambah Hadir (Hari) & Gaji Kotor Hadir
        const resetIsoKar = kar.last_reset_at || '';
        const resetDateKar = resetIsoKar ? resetIsoKar.slice(0, 10) : '';
        const karUuidTarget = getKaryawanUuid(kar.id);
        const manualUpahLogs = tabunganLogs.filter(l => {
          const isSame =
            l.karyawan_id === kar.id ||
            (karUuidTarget && getKaryawanUuid(l.karyawan_id) === karUuidTarget) ||
            (l.karyawan_nama && l.karyawan_nama.toLowerCase() === kar.nama.toLowerCase());
          if (!isSame || l.tipe !== 'setor') return false;
          const ket = l.keterangan || '';
          if (ket.includes('[RESET AUDIT]')) return false;
          const isManualUpah =
            l.kategori === 'upah_hadir' &&
            !l.ref_id &&
            !ket.includes('[ABS:') &&
            !ket.toLowerCase().includes('upah hadir presensi');
          if (!isManualUpah) return false;
          const lDate = l.tanggal || (l.created_at ? l.created_at.slice(0, 10) : '');
          if (resetIsoKar && l.created_at && l.created_at <= resetIsoKar) return false;
          if (resetDateKar && lDate && lDate < resetDateKar) return false;
          if (startBound) {
            if (lDate && lDate < startBound) return false;
          } else if (lastPaidDate) {
            if (lDate && lDate <= lastPaidDate) return false;
          }
          return !endBound || !lDate || lDate <= endBound;
        });

        for (const l of manualUpahLogs) {
          const nom = Number(l.nominal || 0);
          if (nom <= 0) continue;
          gajiPokok += nom;
          const ket = l.keterangan || '';
          const dayMatch = ket.match(/\[HARI:\+?([0-9]+(?:\.[0-9]+)?)\]/i);
          if (dayMatch) {
            totalDays += Number(dayMatch[1]) || 0;
          } else if (upahRate > 0) {
            const est = nom >= upahRate * 0.75
              ? Math.max(1, Math.round((nom / upahRate) * 2) / 2)
              : 0.5;
            totalDays += est;
          }
        }
        const staffPresence = totalDays;
        // Tidak ada pemotongan menabung di muka; sisa gaji yg belum ditransfer otomatis masuk Saldo Simpanan
        const gajiBersih = Math.max(0, gajiPokok - totalKasbon);
        const saldoSimpananBank = kar.total_tabungan || 0;
        const paidInRange = payrollList.find(
          p => p.karyawan_id === kar.id && p.status === 'paid' && p.periode_tanggal === payrollDateLabel
        );

        const draft: Payroll = {
          id: paidInRange?.id || `pay-${kar.id}-${startBound || 'all'}-${endBound || 'all'}`,
          karyawan_id: kar.id,
          karyawan_nama: kar.nama,
          karyawan_role: kar.role,
          karyawan_telepon: kar.telepon,
          karyawan_bank_nama: kar.bank_nama,
          karyawan_no_rekening: kar.no_rekening,
          karyawan_atas_nama_rekening: kar.atas_nama_rekening,
          cabang_id: kar.cabang_id,
          cabang_nama: branch?.nama || 'Cabang',
          slip_no: `SLIP/PAY-${(startBound || 'AKUM').replace(/-/g, '')}/${kar.nama.split(' ')[0]?.toUpperCase() || 'STF'}`,
          periode_tanggal: payrollDateLabel,
          periode_bulan: payrollMonth,
          periode_tahun: payrollYear,
          tipe_gaji: 'harian',
          total_kehadiran_hari: staffPresence,
          upah_harian: upahRate,
          gaji_pokok: gajiPokok,
          tunjangan: 0,
          potongan_kasbon: totalKasbon,
          potongan_tabungan: 0,
          total_tabungan_snapshot: saldoSimpananBank,
          gaji_bersih: gajiBersih,
          status: paidInRange ? 'paid' : 'draft',
          tanggal_kunci: paidInRange?.tanggal_kunci || new Date().toISOString(),
          kasbon_details: unsettled,
        };

        return draft;
      });
  }, [karyawanList, cabangList, expenseList, absensiList, payrollList, tabunganLogs, payrollStartDate, payrollEndDate, payrollMonth, payrollYear, payrollBranchFilter, payrollDateLabel]);

  const handleLockPayroll = async () => {
    const confirmLock = confirm(
      `Apakah Anda yakin ingin MENGUNCI & MENERBITKAN SLIP GAJI periode (${payrollDateLabel})?\n\n` +
      `• Upah periode ini yang masih positif di dompet akan otomatis tercatat dicairkan (Debit) & masuk arsip Slip Gaji resmi.\n` +
      `• Jika ingin mencairkan per orang atau bon bebas (unlimited), gunakan tombol "Tarik / Bon" di baris masing-masing staf.`
    );
    if (!confirmLock) return;

    await db.lockPayroll(calculatedPayrollDrafts);
    alert(`Gaji periode (${payrollDateLabel}) berhasil dikunci, dompet disinkronkan, & slip resmi diterbitkan!`);
    await refreshAllData();
  };

  // --------------------------------------------------------------------------
  // KALKULASI FIXED COST & UANG MASUK BERSIH REKENING BOSS (10 CABANG HARIAN)
  // --------------------------------------------------------------------------
  const bossDailyProfits = useMemo(() => {
    const targetDate = selectedBossSummaryDate;
    const menuHppMap: Record<string, number> = {};
    const menuHppEsMap: Record<string, number> = {};
    const menuObjMap: Record<string, MenuItem> = {};
    menuList.forEach(m => { 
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

    const currentMonthKey = (targetDate || getTodayDateString()).slice(0, 7);

    const branchBreakdowns = cabangList.map(cabang => {
      // 1. Sewa, Wifi/Listrik, Iuran Harian (Bulanan / 30) + Beban Tambahan
      const sewaHarian = Math.round((cabang.sewa_bulanan || 3000000) / 30);
      const wifiListrikHarian = Math.round((cabang.listrik_air_bulanan || 600000) / 30);
      const iuranHarian = Math.round((cabang.iuran_kebersihan_bulanan || 150000) / 30);
      const biayaLainHarian = Math.round((cabang.biaya_lain_bulanan || 0) / 30);

      const sewaPay = fixedCostPayments.find(p => isBranchMatch(p.cabang_id, cabang.id) && p.periode_bulan === currentMonthKey && (p.jenis_biaya === 'sewa' || p.jenis_biaya === 'semua_paket'));
      const wifiPay = fixedCostPayments.find(p => isBranchMatch(p.cabang_id, cabang.id) && p.periode_bulan === currentMonthKey && (p.jenis_biaya === 'listrik_wifi' || p.jenis_biaya === 'semua_paket'));
      const iuranPay = fixedCostPayments.find(p => isBranchMatch(p.cabang_id, cabang.id) && p.periode_bulan === currentMonthKey && (p.jenis_biaya === 'sampah_kebersihan' || p.jenis_biaya === 'semua_paket'));
      const lainPay = fixedCostPayments.find(p => isBranchMatch(p.cabang_id, cabang.id) && p.periode_bulan === currentMonthKey && (p.jenis_biaya === 'biaya_lain' || p.jenis_biaya === 'semua_paket'));
      const paketPay = fixedCostPayments.find(p => isBranchMatch(p.cabang_id, cabang.id) && p.periode_bulan === currentMonthKey && p.jenis_biaya === 'semua_paket');

      const isSewaPaid = sewaPay?.status === 'lunas' || paketPay?.status === 'lunas';
      const isWifiPaid = wifiPay?.status === 'lunas' || paketPay?.status === 'lunas';
      const isIuranPaid = iuranPay?.status === 'lunas' || paketPay?.status === 'lunas';
      const isLainPaid = lainPay?.status === 'lunas' || paketPay?.status === 'lunas' || biayaLainHarian <= 0;
      const isBranchFullyPaid = (isSewaPaid && isWifiPaid && isIuranPaid && isLainPaid) || paketPay?.status === 'lunas';

      const effectiveSewaHarian = fixedCostDeductionMode === 'kas_riil' && isSewaPaid ? 0 : sewaHarian;
      const effectiveWifiHarian = fixedCostDeductionMode === 'kas_riil' && isWifiPaid ? 0 : wifiListrikHarian;
      const effectiveIuranHarian = fixedCostDeductionMode === 'kas_riil' && isIuranPaid ? 0 : iuranHarian;
      const effectiveBiayaLainHarian = fixedCostDeductionMode === 'kas_riil' && (isLainPaid || isBranchFullyPaid) ? 0 : biayaLainHarian;
      const effectiveFixedCost = effectiveSewaHarian + effectiveWifiHarian + effectiveIuranHarian + effectiveBiayaLainHarian;

      // 2. Upah Karyawan:
      // a. Presensi Riil Hari Ini (Hanya Yang Berangkat & Sudah Di-ACC Owner)
      const branchAbsensi = absensiList.filter(a => 
        isBranchMatch(a.cabang_id, cabang.id) && 
        a.tanggal === targetDate && 
        isAbsensiApproved(a)
      );
      const actualPresensiGaji = branchAbsensi.reduce((sum, a) => {
        // Sakit, Izin, Alpa tidak memotong kas / upah = 0
        if (a.status === 'sakit' || a.status === 'izin' || a.status === 'alpa') return sum;
        if (a.upah_harian_terhitung !== undefined && a.upah_harian_terhitung > 0) {
          return sum + a.upah_harian_terhitung;
        }
        const staffObj = karyawanList.find(k => 
          k.id === a.karyawan_id || 
          (k.nama && a.karyawan_nama && k.nama.toLowerCase().trim() === a.karyawan_nama.toLowerCase().trim())
        );
        const baseRate = staffObj?.gaji_harian || (staffObj?.gaji_pokok ? Math.round(staffObj.gaji_pokok / 6) : 100000);
        const mult = a.status === 'setengah_hari' ? 0.5 : 1;
        return sum + (baseRate * mult);
      }, 0);

      const stafHadirCount = branchAbsensi.filter(a => a.status === 'hadir' || a.status === 'setengah_hari').length;
      const stafSakitIzinCount = branchAbsensi.filter(a => a.status === 'sakit' || a.status === 'izin' || a.status === 'alpa').length;

      // Pending absensi yang belum di-ACC
      const branchPendingAbsensi = absensiList.filter(a => 
        isBranchMatch(a.cabang_id, cabang.id) && 
        a.tanggal === targetDate && 
        !isAbsensiApproved(a) &&
        a.approval_status !== 'rejected'
      );
      const stafPendingCount = branchPendingAbsensi.length;

      // b. Beban Standar Harian Toko (Staf terdaftar & aktif di cabang ini, Gaji Mingguan dibagi 6)
      const branchWorkers = karyawanList.filter(k => 
        isBranchMatch(k.cabang_id, cabang.id) && 
        k.role !== 'owner' && 
        !k.is_locked && 
        k.is_active !== false &&
        !isKaryawanMarkedDeleted(k)
      );
      const standardDailyWage = branchWorkers.reduce((sum, k) => {
        if (k.gaji_harian && k.gaji_harian > 0) return sum + k.gaji_harian;
        if (k.gaji_pokok && k.gaji_pokok > 0) return sum + Math.round(k.gaji_pokok / 6);
        return sum + 100000;
      }, 0);

      const totalGajiKaryawan = upahDeductionMode === 'presensi_riil' ? actualPresensiGaji : standardDailyWage;

      // 3. Omzet & Total HPP Bahan Baku Terpakai (hanya shift yang sudah Tutup Buku / Rekap Harian Abadi, mengikuti tanggal BUKA shift)
      const openShiftIdsBranch = new Set(
        shiftList
          .filter(s => s.status === 'open' && isBranchMatch(s.cabang_id, cabang.id))
          .map(s => s.id)
      );
      const branchTrx = transaksiList.filter(t => {
        if (!isBranchMatch(t.cabang_id, cabang.id)) return false;
        if (t.status !== 'completed') return false;
        if (t.shift_id && openShiftIdsBranch.has(t.shift_id)) return false;
        return (
          getBusinessDateForRecord({
            timestamp: t.waktu,
            shiftId: t.shift_id,
            cabangId: t.cabang_id,
            shifts: shiftList,
            isBranchEqual: isBranchMatch,
          }) === targetDate
        );
      });
      let omzetKotor = 0;
      let totalHppBahan = 0;

      branchTrx.forEach(trx => {
        omzetKotor += trx.total;
        trx.items.forEach(it => {
          const matchedMenu = menuObjMap[it.menu_id] || (it.nama_menu ? menuObjMap[it.nama_menu.toLowerCase()] : undefined);
          let itemHpp: number | undefined = (it.hpp !== undefined && it.hpp > 0) ? it.hpp : undefined;
          if (!itemHpp && matchedMenu && it.varian_nama && matchedMenu.has_variasi_harga) {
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
          totalHppBahan += itemHpp * it.qty;
        });
      });

      // Ringkasan Harian Tutup Shift (terisi otomatis begitu cabang menekan Tutup Shift, tidak tertutupi 1 struk lawas)
      const archivedRec = rekapHarianList.find(
        r => r.tanggal === targetDate && isBranchMatch(r.cabang_id, cabang.id)
      );
      if (archivedRec && (branchTrx.length === 0 || Number(archivedRec.omzet_kotor || 0) >= omzetKotor)) {
        omzetKotor = Number(archivedRec.omzet_kotor || 0);
        totalHppBahan = Number(archivedRec.total_hpp || 0);
      } else if (branchTrx.length === 0 && !archivedRec) {
        const closedForBranchDate = shiftList.filter(
          s => s.status === 'closed' && isBranchMatch(s.cabang_id, cabang.id) && getShiftOperationalDate(s) === targetDate
        );
        if (closedForBranchDate.length > 0) {
          omzetKotor = closedForBranchDate.reduce(
            (sum, s) =>
              sum +
              Number(s.total_tunai_masuk || 0) +
              Number(s.total_qris_masuk || 0) +
              Number(s.total_transfer_masuk || 0) +
              Number(s.total_shopeefood_masuk || 0) +
              Number(s.total_gofood_masuk || 0) +
              Number(s.total_grabfood_masuk || 0),
            0
          );
        }
      }

      // 4. Belanja / Pengeluaran Operasional Toko Laci Approved (mengikuti tanggal BUKA kasir shift)
      const branchBelanja = expenseList.filter(e => 
        isBranchMatch(e.cabang_id, cabang.id) && 
        (e.jenis === 'belanja' || e.jenis === 'kasbon') && 
        e.status === 'approved' &&
        (e.metode_pencairan === 'laci' || !e.metode_pencairan) &&
        getBusinessDateForRecord({
          timestamp: e.tanggal,
          shiftId: e.shift_id,
          cabangId: e.cabang_id,
          shifts: shiftList,
          isBranchEqual: isBranchMatch,
        }) === targetDate
      );
      const totalBelanjaLaci = branchBelanja.reduce((sum, e) => sum + (e.nominal || 0), 0);

      // 5. Kerugian Tutup Buku (Tagihan Belum Bayar yang ditandai Kerugian saat Tutup Shift)
      const branchLossTrx = transaksiList.filter(t =>
        isBranchMatch(t.cabang_id, cabang.id) &&
        t.status === 'cancelled' &&
        getBusinessDateForRecord({
          timestamp: t.waktu,
          shiftId: t.shift_id,
          cabangId: t.cabang_id,
          shifts: shiftList,
          isBranchEqual: isBranchMatch,
        }) === targetDate
      );
      const lossFromCancelledTrx = branchLossTrx.reduce((sum, t) => sum + Number(t.total || 0), 0);
      const lossFromShiftNotes = shiftList
        .filter(s =>
          isBranchMatch(s.cabang_id, cabang.id) &&
          s.status === 'closed' &&
          getShiftOperationalDate(s) === targetDate
        )
        .reduce((sum, s) => {
          const match = (s.catatan || '').match(/\[KERUGIAN BELUM BAYAR:\s*\d+\s*pesanan\s*\(([^)]+)\)/i);
          if (!match) return sum;
          return sum + (parseInt(match[1].replace(/[^0-9]/g, ''), 10) || 0);
        }, 0);
      const lossFromArchived = branchLossTrx.length === 0 ? (archivedRec?.kerugian_batal || 0) : 0;
      const totalKerugianTutupBuku =
        branchLossTrx.length > 0 ? lossFromCancelledTrx : (lossFromShiftNotes || lossFromArchived);

      const hasClosedShift = shiftList.some(
        s => s.status === 'closed' && isBranchMatch(s.cabang_id, cabang.id) && getShiftOperationalDate(s) === targetDate
      );
      // Fixed Cost mode X/10 Toko hanya aktif setelah kasir cabang benar-benar Tutup Shift / ada omzet (tidak memotong duluan saat baru ACC absen/belanja siang hari)
      const hasDailyReportActivity = hasClosedShift || omzetKotor > 0;

      // Total Potongan Harian = Fixed Cost Efektif + Gaji Karyawan + HPP Bahan + Belanja Laci Toko + Kerugian Tutup Buku
      const totalPotongan = effectiveFixedCost + totalGajiKaryawan + totalHppBahan + totalBelanjaLaci + totalKerugianTutupBuku;
      const uangBersihBoss = omzetKotor - totalPotongan;

      return {
        cabang,
        sewaHarian,
        wifiListrikHarian,
        iuranHarian,
        biayaLainHarian,
        effectiveSewaHarian,
        effectiveWifiHarian,
        effectiveIuranHarian,
        effectiveBiayaLainHarian,
        effectiveFixedCost,
        totalGajiKaryawan,
        standardDailyWage,
        actualPresensiGaji,
        totalHppBahan,
        totalBelanjaLaci,
        totalKerugianTutupBuku,
        totalPotongan,
        omzetKotor,
        uangBersihBoss,
        stafHadirCount,
        stafSakitIzinCount,
        stafPendingCount,
        branchWorkersCount: branchWorkers.length,
        hasDailyReportActivity,
      };
    });

    const totalOmzet10Toko = branchBreakdowns.reduce((sum, b) => sum + b.omzetKotor, 0);
    const totalSewa10Toko = branchBreakdowns.reduce((sum, b) => sum + b.effectiveSewaHarian, 0);
    const totalWifiListrik10Toko = branchBreakdowns.reduce((sum, b) => sum + b.effectiveWifiHarian, 0);
    const totalIuran10Toko = branchBreakdowns.reduce((sum, b) => sum + b.effectiveIuranHarian, 0);
    const totalBiayaLain10Toko = branchBreakdowns.reduce((sum, b) => sum + (b.effectiveBiayaLainHarian || 0), 0);
    const totalGaji10Toko = branchBreakdowns.reduce((sum, b) => sum + b.totalGajiKaryawan, 0);
    const totalStandarGaji10Toko = branchBreakdowns.reduce((sum, b) => sum + b.standardDailyWage, 0);
    const totalPresensiGaji10Toko = branchBreakdowns.reduce((sum, b) => sum + b.actualPresensiGaji, 0);
    const totalHpp10Toko = branchBreakdowns.reduce((sum, b) => sum + b.totalHppBahan, 0);
    const totalBelanja10Toko = branchBreakdowns.reduce((sum, b) => sum + b.totalBelanjaLaci, 0);
    const totalKerugian10Toko = branchBreakdowns.reduce((sum, b) => sum + b.totalKerugianTutupBuku, 0);
    const totalPotongan10Toko = totalSewa10Toko + totalWifiListrik10Toko + totalIuran10Toko + totalBiayaLain10Toko + totalGaji10Toko + totalHpp10Toko + totalBelanja10Toko + totalKerugian10Toko;
    const totalBersihBoss10Toko = totalOmzet10Toko - totalPotongan10Toko;

    return {
      date: targetDate,
      branchBreakdowns,
      totalOmzet10Toko,
      totalSewa10Toko,
      totalWifiListrik10Toko,
      totalIuran10Toko,
      totalBiayaLain10Toko,
      totalGaji10Toko,
      totalStandarGaji10Toko,
      totalPresensiGaji10Toko,
      totalHpp10Toko,
      totalBelanja10Toko,
      totalKerugian10Toko,
      totalPotongan10Toko,
      totalBersihBoss10Toko,
    };
  }, [cabangList, menuList, absensiList, transaksiList, expenseList, selectedBossSummaryDate, karyawanList, upahDeductionMode, fixedCostPayments, fixedCostDeductionMode, shiftList, rekapHarianList]);

  // --------------------------------------------------------------------------
  // EXECUTIVE SUMMARY HARIAN (KONSOLIDASI 10 CABANG ATAU PER CABANG PILIHAN)
  // --------------------------------------------------------------------------
  const activeExecutiveSummary = useMemo(() => {
    const isAll = selectedCabangId === 'all';
    const targetBreakdowns = isAll
      ? bossDailyProfits.branchBreakdowns
      : bossDailyProfits.branchBreakdowns.filter(b => b.cabang.id === selectedCabangId);

    const currentMonthKey = (selectedBossSummaryDate || '2026-10').slice(0, 7);
    const reportedBranches = targetBreakdowns.filter(b => b.hasDailyReportActivity);
    const fixedCostSource = fixedCostScope === 'active_only' ? reportedBranches : targetBreakdowns;

    let totalSewaWajib = 0;
    let totalWifiWajib = 0;
    let totalIuranWajib = 0;
    let totalLainWajib = 0;

    let effectiveSewa = 0;
    let effectiveWifi = 0;
    let effectiveIuran = 0;
    let effectiveLain = 0;

    let fullySettledBranchCount = 0;

    fixedCostSource.forEach(b => {
      totalSewaWajib += b.sewaHarian;
      totalWifiWajib += b.wifiListrikHarian;
      totalIuranWajib += b.iuranHarian;
      totalLainWajib += (b.biayaLainHarian || 0);

      const sewaPay = fixedCostPayments.find(p => isBranchMatch(p.cabang_id, b.cabang.id) && p.periode_bulan === currentMonthKey && (p.jenis_biaya === 'sewa' || p.jenis_biaya === 'semua_paket'));
      const wifiPay = fixedCostPayments.find(p => isBranchMatch(p.cabang_id, b.cabang.id) && p.periode_bulan === currentMonthKey && (p.jenis_biaya === 'listrik_wifi' || p.jenis_biaya === 'semua_paket'));
      const iuranPay = fixedCostPayments.find(p => isBranchMatch(p.cabang_id, b.cabang.id) && p.periode_bulan === currentMonthKey && (p.jenis_biaya === 'sampah_kebersihan' || p.jenis_biaya === 'semua_paket'));
      const lainPay = fixedCostPayments.find(p => isBranchMatch(p.cabang_id, b.cabang.id) && p.periode_bulan === currentMonthKey && (p.jenis_biaya === 'biaya_lain' || p.jenis_biaya === 'semua_paket'));
      const paketPay = fixedCostPayments.find(p => isBranchMatch(p.cabang_id, b.cabang.id) && p.periode_bulan === currentMonthKey && p.jenis_biaya === 'semua_paket');

      const isSewaPaid = sewaPay?.status === 'lunas' || paketPay?.status === 'lunas';
      const isWifiPaid = wifiPay?.status === 'lunas' || paketPay?.status === 'lunas';
      const isIuranPaid = iuranPay?.status === 'lunas' || paketPay?.status === 'lunas';
      const isLainPaid = lainPay?.status === 'lunas' || paketPay?.status === 'lunas' || (b.biayaLainHarian || 0) <= 0;
      const isBranchFullyPaid = (isSewaPaid && isWifiPaid && isIuranPaid && isLainPaid) || paketPay?.status === 'lunas';

      if (isBranchFullyPaid) {
        fullySettledBranchCount++;
      }

      if (fixedCostDeductionMode === 'kas_riil') {
        effectiveSewa += isSewaPaid ? 0 : b.sewaHarian;
        effectiveWifi += isWifiPaid ? 0 : b.wifiListrikHarian;
        effectiveIuran += isIuranPaid ? 0 : b.iuranHarian;
        effectiveLain += (isLainPaid || isBranchFullyPaid) ? 0 : (b.biayaLainHarian || 0);
      } else {
        effectiveSewa += b.sewaHarian;
        effectiveWifi += b.wifiListrikHarian;
        effectiveIuran += b.iuranHarian;
        effectiveLain += (b.biayaLainHarian || 0);
      }
    });

    const isAllTargetFullySettled = fixedCostSource.length > 0 && fullySettledBranchCount === fixedCostSource.length;
    const amortizedFixedCost = totalSewaWajib + totalWifiWajib + totalIuranWajib + totalLainWajib;
    const effectiveFixedCost = effectiveSewa + effectiveWifi + effectiveIuran + effectiveLain;

    const omzet = targetBreakdowns.reduce((sum, b) => sum + b.omzetKotor, 0);
    const hpp = targetBreakdowns.reduce((sum, b) => sum + b.totalHppBahan, 0);
    const gaji = targetBreakdowns.reduce((sum, b) => sum + b.totalGajiKaryawan, 0);
    const belanja = targetBreakdowns.reduce((sum, b) => sum + (b.totalBelanjaLaci || 0), 0);
    const kerugian = targetBreakdowns.reduce((sum, b) => sum + (b.totalKerugianTutupBuku || 0), 0);
    const totalPotongan = effectiveFixedCost + hpp + gaji + belanja + kerugian;
    const uangBersih = omzet - totalPotongan;
    const stafHadir = targetBreakdowns.reduce((sum, b) => sum + b.stafHadirCount, 0);
    const stafSakitIzin = targetBreakdowns.reduce((sum, b) => sum + (b.stafSakitIzinCount || 0), 0);
    const stafPendingCount = targetBreakdowns.reduce((sum, b) => sum + (b.stafPendingCount || 0), 0);
    const totalWorkersCount = targetBreakdowns.reduce((sum, b) => sum + b.branchWorkersCount, 0);

    return {
      isAll,
      branchLabel: isAll ? '10 Toko Gabungan' : (cabangList.find(c => c.id === selectedCabangId)?.nama || 'Toko Terpilih'),
      omzet,
      sewa: effectiveSewa,
      wifi: effectiveWifi,
      iuran: effectiveIuran,
      lain: effectiveLain,
      fixedCost: effectiveFixedCost,
      amortizedFixedCost,
      isAllTargetFullySettled,
      fullySettledBranchCount,
      reportedBranchCount: reportedBranches.length,
      fixedCostSourceCount: fixedCostSource.length,
      targetCount: targetBreakdowns.length,
      hpp,
      gaji,
      belanja,
      kerugian,
      totalPotongan,
      uangBersih,
      stafHadir,
      stafSakitIzin,
      stafPendingCount,
      totalWorkersCount,
    };
  }, [bossDailyProfits, selectedCabangId, cabangList, fixedCostPayments, fixedCostDeductionMode, fixedCostScope, selectedBossSummaryDate, upahDeductionMode]);

  // --------------------------------------------------------------------------
  // POSISI UANG KASIR & CHANNEL TRANSAKSI (LACI, QRIS, SHOPEE, GOFOOD, GRAB)
  // --------------------------------------------------------------------------
  const channelBreakdown = useMemo(() => {
    const targetDate = selectedBossSummaryDate;
    const targetBranches =
      selectedCabangId === 'all'
        ? cabangList
        : cabangList.filter(c => isBranchMatch(c.id, selectedCabangId));

    let tunaiTotal = 0;
    let qrisTotal = 0;
    let transferTotal = 0;
    let shopeeTotal = 0;
    let gofoodTotal = 0;
    let grabfoodTotal = 0;
    let totalCount = 0;

    for (const cabang of targetBranches) {
      const openShiftIdsBranch = new Set(
        shiftList
          .filter(s => s.status === 'open' && isBranchMatch(s.cabang_id, cabang.id))
          .map(s => s.id)
      );
      const branchTrx = transaksiList.filter(t => {
        if (!isBranchMatch(t.cabang_id, cabang.id)) return false;
        if (t.status !== 'completed') return false;
        if (t.shift_id && openShiftIdsBranch.has(t.shift_id)) return false;
        return (
          getBusinessDateForRecord({
            timestamp: t.waktu,
            shiftId: t.shift_id,
            cabangId: t.cabang_id,
            shifts: shiftList,
            isBranchEqual: isBranchMatch,
          }) === targetDate
        );
      });

      let bTunai = 0;
      let bQris = 0;
      let bTransfer = 0;
      let bShopee = 0;
      let bGofood = 0;
      let bGrab = 0;

      branchTrx.forEach(t => {
        const mb = t.metode_bayar?.toLowerCase() || 'tunai';
        if (mb === 'tunai' || mb === 'cash') bTunai += t.total;
        else if (mb === 'qris') bQris += t.total;
        else if (mb.includes('transfer') || mb === 'tf' || mb === 'bank') bTransfer += t.total;
        else if (mb.includes('shopee')) bShopee += t.total;
        else if (mb.includes('gofood') || mb.includes('gopay')) bGofood += t.total;
        else if (mb.includes('grab') || mb.includes('ovo')) bGrab += t.total;
        else bTunai += t.total;
      });

      const bTrxTotal = bTunai + bQris + bTransfer + bShopee + bGofood + bGrab;
      const archivedRec = rekapHarianList.find(
        r => r.tanggal === targetDate && isBranchMatch(r.cabang_id, cabang.id)
      );

      if (archivedRec && (branchTrx.length === 0 || Number(archivedRec.omzet_kotor || 0) >= bTrxTotal)) {
        tunaiTotal += Number(archivedRec.tunai_masuk || 0);
        qrisTotal += Number(archivedRec.qris_masuk || 0);
        transferTotal += Number(archivedRec.transfer_masuk || 0);
        shopeeTotal += Number(archivedRec.shopeefood_masuk || 0);
        gofoodTotal += Number(archivedRec.gofood_masuk || 0);
        grabfoodTotal += Number(archivedRec.grabfood_masuk || 0);
        totalCount += Number(archivedRec.jumlah_nota || 0);
      } else if (branchTrx.length > 0) {
        tunaiTotal += bTunai;
        qrisTotal += bQris;
        transferTotal += bTransfer;
        shopeeTotal += bShopee;
        gofoodTotal += bGofood;
        grabfoodTotal += bGrab;
        totalCount += branchTrx.length;
      } else {
        const closedShiftsForBranch = shiftList.filter(
          s =>
            s.status === 'closed' &&
            isBranchMatch(s.cabang_id, cabang.id) &&
            getShiftOperationalDate(s) === targetDate
        );
        closedShiftsForBranch.forEach(s => {
          tunaiTotal += Number(s.total_tunai_masuk || 0);
          qrisTotal += Number(s.total_qris_masuk || 0);
          transferTotal += Number(s.total_transfer_masuk || 0);
          shopeeTotal += Number(s.total_shopeefood_masuk || 0);
          gofoodTotal += Number(s.total_gofood_masuk || 0);
          grabfoodTotal += Number(s.total_grabfood_masuk || 0);
          totalCount += Number(s.total_transaksi_shift || 0);
        });
      }
    }

    const totalChannel = tunaiTotal + qrisTotal + transferTotal + shopeeTotal + gofoodTotal + grabfoodTotal;

    return {
      targetDate,
      count: totalCount,
      tunaiTotal,
      qrisTotal,
      transferTotal,
      shopeeTotal,
      gofoodTotal,
      grabfoodTotal,
      totalChannel,
    };
  }, [cabangList, transaksiList, selectedBossSummaryDate, selectedCabangId, shiftList, rekapHarianList]);

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="text-4xl animate-bounce">🌿</div>
          <p className="text-xs font-bold text-slate-400">Memeriksa otorisasi Owner Pak Agan...</p>
        </div>
      </div>
    );
  }

  // AUTHENTICATED: DEDICATED FINTECH BACKOFFICE (BRANDING SERABI BAWEL & WEDANG GEPREK)
  return (
    <div className="min-h-screen bg-slate-100 flex flex-col md:flex-row text-slate-800">
      
      {/* 1. DEDICATED FINTECH LEFT SIDEBAR (PAK AGAN) */}
      <AdminSidebar
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          if (tab === 'approval') {
            if (pendingExpenses.length === 0 && pendingAbsensi.length > 0) {
              setApprovalSubTab('presensi');
            } else if (pendingExpenses.length > 0) {
              setApprovalSubTab('belanja');
            }
          }
        }}
        pendingCount={totalPendingApprovals}
        pendingAbsensiCount={pendingAbsensi.length}
        onLogout={handleLogoutOwner}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      {/* 2. MAIN CONTENT AREA */}
      <main className="flex-1 flex flex-col min-w-0 p-3 sm:p-5 lg:p-8 space-y-4 sm:space-y-6 overflow-y-auto">
        
        {/* Mobile Top Navigation Header */}
        <div className="md:hidden bg-white p-3.5 rounded-2xl border border-slate-200/90 shadow-soft-sm flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-800 to-emerald-950 flex items-center justify-center text-white shadow-sm shrink-0">
              <span className="text-sm font-bold">🥞</span>
            </div>
            <div className="min-w-0">
              <span className="font-extrabold text-slate-900 text-xs block leading-tight truncate">
                SERABI BAWEL PUSAT
              </span>
              <span className="text-[10px] text-emerald-700 font-bold truncate block">
                {activeTab === 'absensi' ? 'Monitoring Presensi Cabang' :
                 activeTab === 'gaji' ? 'Belanja dan Kas Kecil' :
                 activeTab === 'approval' ? 'Pusat Persetujuan' :
                 activeTab === 'payroll' ? 'Menu Setting • Rekap Gaji & Pekerja' :
                 activeTab === 'fixedcost' ? 'Menu Setting • Fix Cost' :
                 activeTab === 'profiltoko' ? 'Menu Setting • Identitas Toko' :
                 activeTab === 'menu' ? 'Menu Setting • Menu Kasir Cabang' :
                 'Ringkasan 10 Cabang'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs shadow-md shadow-emerald-900/20 btn-tactile shrink-0"
          >
            <Menu className="w-3.5 h-3.5" />
            <span>Menu Admin</span>
            {totalPendingApprovals > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black leading-none">
                {totalPendingApprovals}
              </span>
            )}
          </button>
        </div>

        {/* ===================================================================== */}
        {/* MENU 1: RINGKASAN & 10 CABANG (ATAS: LAPORAN KASIR -> BAWAH: BERSIH) */}
        {/* ===================================================================== */}
        {activeTab === 'ringkasan' && (
          <div className="space-y-5">
            
            {/* Header + Filter Outlet & Tanggal (Tersinkronisasi ke Seluruh Kartu) */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border-t-[4px] border-emerald-600 border-x border-b border-slate-200/80 shadow-soft-sm">
              <div className="flex items-center space-x-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-800 to-emerald-950 border border-emerald-600/30 flex items-center justify-center text-white text-2xl shadow-md shrink-0">
                  🥞
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-[11px] uppercase font-extrabold tracking-widest text-slate-400">
                      Pusat Kendali Eksekutif 10 Cabang • Pak Agan
                    </span>
                  </div>
                  <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight mt-0.5">
                    Serabi Bawel &amp; Wedang Geprek POS
                  </h1>
                </div>
              </div>

              {/* Controls: Filter Outlet, Tanggal Sinkron, & Cetak PDF */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center space-x-1.5 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                  <Store className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap">Outlet:</span>
                  <select
                    value={selectedCabangId}
                    onChange={(e) => setSelectedCabangId(e.target.value)}
                    className="bg-transparent text-xs font-extrabold text-slate-800 outline-none cursor-pointer max-w-[165px]"
                  >
                    <option value="all">Semua Cabang ({cabangList.length || 10} Resmi)</option>
                    {cabangList.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.kode} - {c.nama.split('-')[1]?.trim() || c.nama}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center space-x-1 bg-slate-50 px-2 py-1.5 rounded-xl border border-slate-200">
                  <Calendar className="w-3.5 h-3.5 text-emerald-700 shrink-0 ml-1" />
                  <span className="text-[11px] font-bold text-slate-500 whitespace-nowrap hidden sm:inline">Tanggal:</span>
                  <button
                    type="button"
                    onClick={() => stepBossSummaryDate(-1)}
                    title="Mundur 1 Hari"
                    className="p-1 rounded-lg hover:bg-white hover:shadow-sm text-slate-600 transition cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="date"
                    value={selectedBossSummaryDate}
                    onChange={(e) => setSelectedBossSummaryDate(e.target.value)}
                    className="bg-transparent font-mono text-xs font-extrabold text-slate-800 outline-none cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => stepBossSummaryDate(1)}
                    title="Maju 1 Hari"
                    className="p-1 rounded-lg hover:bg-white hover:shadow-sm text-slate-600 transition cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  {selectedBossSummaryDate !== getTodayDateString() && (
                    <button
                      type="button"
                      onClick={() => setSelectedBossSummaryDate(getTodayDateString())}
                      className="px-2 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition cursor-pointer"
                    >
                      Hari Ini
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleManualSyncAdmin}
                  disabled={manualSyncing}
                  className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 shadow-sm text-xs font-bold transition-all btn-tactile cursor-pointer disabled:opacity-60"
                  title="Tarik data Persetujuan, Absensi, Belanja, Fixed Cost & Rekap Tutup Shift terbaru dari server D1 (jeda 15 detik)"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${manualSyncing ? 'animate-spin' : ''}`} />
                  <span>{manualSyncing ? 'Menyinkronkan...' : 'Sinkron'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowDailyReportModal(true)}
                  className="flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white shadow-sm text-xs font-bold transition-all btn-tactile cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-amber-400" />
                  <span>Laporan PDF</span>
                </button>
              </div>
            </div>

            {/* BAR STATUS KASIR LIVE BUKA & TUTUP (HEMAT KUOTA D1, TANPA STRUK, SIMPAN CACHE OFFLINE) */}
            {(() => {
              const openShiftByBranch = new Map<string, Shift>();
              for (const s of shiftList) {
                if (s.status !== 'open') continue;
                const matchedCabang = cabangList.find(c => isBranchMatch(c.id, s.cabang_id));
                if (matchedCabang && !openShiftByBranch.has(matchedCabang.id)) {
                  openShiftByBranch.set(matchedCabang.id, s);
                }
              }
              const liveOutlets = cabangList.filter((c) => {
                const openShift = openShiftByBranch.get(c.id);
                if (c.status_toko === 'LIVE') return true;
                if (!openShift) return false;
                if (c.status_toko !== 'TUTUP') return true;
                // Jika shift open lebih baru dari waktu status TUTUP terakhir (mis. baru sync offline), tampilkan tetap LIVE
                if (!c.last_status_at) return true;
                return new Date(openShift.waktu_buka).getTime() >= new Date(c.last_status_at).getTime() - 5000;
              });
              const liveOutletIds = new Set(liveOutlets.map(c => c.id));
              const closedOutletCount = Math.max(0, (cabangList.length || 10) - liveOutlets.length);
              const lastCheckedText = lastLiveCheckAt
                ? new Intl.DateTimeFormat('en-GB', {
                    timeZone: 'Asia/Jakarta',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: false,
                  }).format(new Date(lastLiveCheckAt))
                : '';

              return (
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-soft-sm px-4 py-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        liveOutlets.length > 0 ? 'bg-emerald-500 animate-pulse ring-4 ring-emerald-100' : 'bg-slate-300'
                      }`} />
                      <span className="text-xs font-extrabold text-slate-900">
                        Status Kasir Outlet ({liveOutlets.length} Buka • {closedOutletCount} Tutup):
                      </span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        isAdminOnline
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}>
                        {isAdminOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                        <span>{isAdminOnline ? 'Online' : 'Offline (Cache HP)'}</span>
                      </span>
                      {lastCheckedText && (
                        <span className="text-[10px] font-mono text-slate-400">
                          Cek terakhir: {lastCheckedText} WIB
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCheckLiveShiftsOnly(false)}
                      disabled={liveChecking}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs transition cursor-pointer disabled:opacity-60"
                      title="Tarik HANYA data buka/tutup shift & status cabang terbaru (tanpa tarik struk penjualan)"
                    >
                      <RotateCcw className={`w-3 h-3 ${liveChecking ? 'animate-spin' : ''}`} />
                      <span>{liveChecking ? 'Mengecek...' : 'Cek Live Buka/Tutup'}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {liveOutlets.length === 0 ? (
                      <span className="text-[11px] font-semibold text-slate-400">
                        Belum ada kasir cabang yang sedang membuka shift (semua TUTUP)
                      </span>
                    ) : (
                      liveOutlets.map((c) => {
                        const openShift = openShiftByBranch.get(c.id);
                        const cashierObj = openShift?.karyawan_id
                          ? karyawanList.find(k => k.id === openShift.karyawan_id)
                          : null;
                        const cashierName = openShift?.karyawan_nama || cashierObj?.nama || c.pj_nama || 'Kasir';
                        const openHour = openShift?.waktu_buka
                          ? new Intl.DateTimeFormat('en-GB', {
                              timeZone: 'Asia/Jakarta',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: false,
                            }).format(new Date(openShift.waktu_buka))
                          : '';

                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedCabangId(selectedCabangId === c.id ? 'all' : c.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                              selectedCabangId === c.id
                                ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                                : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                            }`}
                            title="Klik untuk filter cabang ini (atau klik lagi untuk semua cabang)"
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${
                              selectedCabangId === c.id ? 'bg-amber-300' : 'bg-emerald-500 animate-pulse'
                            }`} />
                            <span>{c.kode}</span>
                            <span className="font-semibold opacity-90">
                              {c.nama.split('-')[1]?.trim() || c.nama}
                            </span>
                            <span className="text-[10px] opacity-75">
                              ({cashierName}{openHour ? ` • ${openHour}` : ''})
                            </span>
                          </button>
                        );
                      })
                    )}
                    {cabangList.filter(c => !liveOutletIds.has(c.id)).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCabangId(selectedCabangId === c.id ? 'all' : c.id)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[10px] font-semibold border transition cursor-pointer ${
                          selectedCabangId === c.id
                            ? 'bg-slate-800 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                        }`}
                        title="Status outlet sedang TUTUP — klik untuk filter riwayat tutup cabang ini"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                        <span>{c.kode}</span>
                        <span className="opacity-75">Tutup</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* BAGIAN 1 (SS 1): 4 KARTU KPI LAPORAN KASIR TERKINI (SINKRON DENGAN TANGGAL TERPILIH) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="p-4 sm:p-5 rounded-2xl bg-white border-t-[4px] border-emerald-600 border-x border-b border-slate-200/80 shadow-soft-sm">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                    {selectedBossSummaryDate === getTodayDateString() ? 'Omzet Hari Ini' : 'Omzet Tanggal Dipilih'}
                  </span>
                  <span className="text-[9px] font-mono font-bold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                    {formatTanggalId(selectedBossSummaryDate)}
                  </span>
                </div>
                <div className="text-xl sm:text-2xl font-mono font-extrabold text-emerald-800 tabular-nums tracking-tight mt-1.5">
                  {formatRupiah(activeExecutiveSummary.omzet)}
                </div>
                <span className="text-[10px] text-slate-400 font-medium mt-0.5 block">
                  {selectedCabangId === 'all' ? `${cabangList.length || 10} Cabang` : cabangList.find(c => c.id === selectedCabangId)?.kode || 'Cabang'} • Riwayat total: {formatRupiah(totalOmzetGlobal)}
                </span>
              </div>

              <div className="p-4 sm:p-5 rounded-2xl bg-white border-t-[4px] border-emerald-600 border-x border-b border-slate-200/80 shadow-soft-sm">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Volume Transaksi</span>
                <div className="text-xl sm:text-2xl font-mono font-extrabold text-slate-900 tabular-nums tracking-tight mt-1.5">
                  {channelBreakdown.count} Pesanan
                </div>
                <span className="text-[10px] text-slate-400 font-medium mt-0.5 block">
                  Tanggal {formatTanggalId(selectedBossSummaryDate)} (Total semua: {totalTransaksiCount})
                </span>
              </div>

              <div
                onClick={() => navigateToApproval(pendingAbsensi.length > 0 ? 'presensi' : 'belanja')}
                className="p-4 sm:p-5 rounded-2xl bg-white border-t-[4px] border-amber-500 border-x border-b border-slate-200/80 shadow-soft-sm cursor-pointer hover:bg-amber-50/30 transition"
                title="Klik untuk membuka Pusat Persetujuan"
              >
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Approval Menunggu</span>
                <div className="text-xl sm:text-2xl font-mono font-extrabold text-amber-600 tabular-nums tracking-tight mt-1.5">
                  {totalPendingApprovals} Pengajuan
                </div>
                <span className="text-[10px] text-slate-500 font-semibold mt-0.5 block">
                  {pendingAbsensi.length} Presensi • {pendingExpenses.length} Belanja/Pengeluaran →
                </span>
              </div>

              <div className="p-4 sm:p-5 rounded-2xl bg-white border-t-[4px] border-blue-600 border-x border-b border-slate-200/80 shadow-soft-sm">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Pengeluaran / Belanja</span>
                <div className="text-xl sm:text-2xl font-mono font-extrabold text-blue-800 tabular-nums tracking-tight mt-1.5">
                  {formatRupiah(totalBelanjaSelectedDate)}
                </div>
                <span className="text-[10px] text-slate-400 font-medium mt-0.5 block">Belanja disetujui tanggal {formatTanggalId(selectedBossSummaryDate)}</span>
              </div>
            </div>

            {/* BAGIAN 2 (SS 2 - TEPAT DI BAWAH 4 KARTU): LAPORAN POSISI UANG KASIR & OJOL (TERISI SAAT TUTUP SHIFT) */}
            <div className="bg-white rounded-3xl p-5 sm:p-6 border-t-[5px] border-emerald-600 border-x border-b border-slate-200/90 shadow-soft-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center space-x-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                    <Wallet className="w-5 h-5 text-emerald-700" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      {selectedBossSummaryDate === getTodayDateString()
                        ? 'Posisi Saldo Kasir (Rekap Tutup Shift): Uang Hari Ini Ada di Mana Saja?'
                        : `Posisi Saldo Tanggal ${formatTanggalId(selectedBossSummaryDate)}: Arus Uang per Channel`}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Laporan uang masuk kasir tanggal <strong>{formatTanggalId(selectedBossSummaryDate)}</strong> setelah cabang menekan Tutup Shift: uang fisik di laci vs QRIS/transfer pusat vs dompet ShopeeFood, GoFood &amp; GrabFood.
                    </p>
                  </div>
                </div>

                <span className="text-xs font-mono font-bold text-slate-600 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl self-start sm:self-auto">
                  Total Realisasi: <strong className="text-emerald-900">{formatRupiah(channelBreakdown.totalChannel)}</strong>
                </span>
              </div>

              {/* 6 Kartu Saldo Terpisah: Fisik Laci, QRIS, Transfer Bank, ShopeePay, GoBiz, GrabMerchant */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                
                {/* 1. Laci Kasir */}
                <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                  <div className="flex items-center justify-between">
                    <span className="text-lg">💵</span>
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-200 text-emerald-900 uppercase">Uang Fisik</span>
                  </div>
                  <span className="text-xs font-black text-slate-800 block mt-2">
                    {selectedCabangId === 'all' 
                      ? 'Kas Laci Kasir (10 Toko)' 
                      : `Kas Laci Kasir (${cabangList.find(c => c.id === selectedCabangId)?.kode || 'Toko'})`}
                  </span>
                  <div className="text-base sm:text-lg font-mono font-black text-emerald-800 mt-1 tabular-nums">
                    {formatRupiah(channelBreakdown.tunaiTotal)}
                  </div>
                  <span className="text-[10px] text-slate-500 block mt-1 leading-tight">
                    Uang kertas &amp; koin di laci kasir toko
                  </span>
                </div>

                {/* 2. QRIS */}
                <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200">
                  <div className="flex items-center justify-between">
                    <span className="text-lg">📱</span>
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-200 text-blue-900 uppercase">QRIS</span>
                  </div>
                  <span className="text-xs font-black text-slate-800 block mt-2">QRIS Rekening Pusat</span>
                  <div className="text-base sm:text-lg font-mono font-black text-blue-800 mt-1 tabular-nums">
                    {formatRupiah(channelBreakdown.qrisTotal)}
                  </div>
                  <span className="text-[10px] text-slate-500 block mt-1 leading-tight">
                    Scan QR langsung masuk rekening pusat
                  </span>
                </div>

                {/* 3. Transfer Bank Rekening Pusat */}
                <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200">
                  <div className="flex items-center justify-between">
                    <span className="text-lg">🏦</span>
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-200 text-indigo-900 uppercase">Transfer</span>
                  </div>
                  <span className="text-xs font-black text-slate-800 block mt-2">Transfer Rekening Pusat</span>
                  <div className="text-base sm:text-lg font-mono font-black text-indigo-800 mt-1 tabular-nums">
                    {formatRupiah(channelBreakdown.transferTotal)}
                  </div>
                  <span className="text-[10px] text-slate-500 block mt-1 leading-tight">
                    Transfer bank (BCA/Mandiri) masuk rekening pusat
                  </span>
                </div>

                {/* 4. ShopeeFood */}
                <div className="p-4 rounded-2xl bg-orange-50/70 border border-orange-200">
                  <div className="flex items-center justify-between">
                    <span className="text-lg">🟠</span>
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-orange-200 text-orange-900 uppercase">ShopeePay</span>
                  </div>
                  <span className="text-xs font-black text-slate-800 block mt-2">ShopeeFood Merchant</span>
                  <div className="text-base sm:text-lg font-mono font-black text-orange-700 mt-1 tabular-nums">
                    {formatRupiah(channelBreakdown.shopeeTotal)}
                  </div>
                  <span className="text-[10px] text-slate-500 block mt-1 leading-tight">
                    Saldo dompet merchant ShopeePay Partner
                  </span>
                </div>

                {/* 5. GoFood */}
                <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-300">
                  <div className="flex items-center justify-between">
                    <span className="text-lg">🛵</span>
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-200 text-emerald-900 uppercase">GoBiz</span>
                  </div>
                  <span className="text-xs font-black text-slate-800 block mt-2">GoFood Merchant</span>
                  <div className="text-base sm:text-lg font-mono font-black text-emerald-700 mt-1 tabular-nums">
                    {formatRupiah(channelBreakdown.gofoodTotal)}
                  </div>
                  <span className="text-[10px] text-slate-500 block mt-1 leading-tight">
                    Saldo dompet merchant GoBiz resto
                  </span>
                </div>

                {/* 6. GrabFood */}
                <div className="p-4 rounded-2xl bg-teal-50/70 border border-teal-200">
                  <div className="flex items-center justify-between">
                    <span className="text-lg">🟢</span>
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-teal-200 text-teal-900 uppercase">Grab / OVO</span>
                  </div>
                  <span className="text-xs font-black text-slate-800 block mt-2">GrabFood Merchant</span>
                  <div className="text-base sm:text-lg font-mono font-black text-teal-700 mt-1 tabular-nums">
                    {formatRupiah(channelBreakdown.grabfoodTotal)}
                  </div>
                  <span className="text-[10px] text-slate-500 block mt-1 leading-tight">
                    Saldo dompet GrabMerchant resto
                  </span>
                </div>

              </div>
            </div>

            {/* BAGIAN 3: KOTAK HIJAU EKSEKUTIF — LABA BERSIH HARIAN BOSS */}
            <div className="bg-gradient-to-br from-emerald-900 via-emerald-950 to-slate-900 text-white rounded-3xl p-5 sm:p-7 shadow-xl border border-emerald-700/40 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
              
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
                    <span className="text-[11px] uppercase font-black tracking-widest text-emerald-300">
                      Kalkulasi Keuangan Eksekutif Harian
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-amber-300 border border-white/10">
                      {activeExecutiveSummary.branchLabel}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-[10px] font-mono font-bold text-emerald-200 border border-emerald-400/20">
                      Tgl: {formatTanggalId(selectedBossSummaryDate)}
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black text-white mt-1">
                    Uang Bersih Rekening Boss (Pak Agan)
                  </h2>
                  <p className="text-xs text-emerald-200/80 mt-0.5">
                    Dari total uang masuk kasir di atas, otomatis dipotong beban tetap sewa, HPP bahan porsi terjual, upah staf yang hadir &amp; di-ACC, serta belanja laci disetujui.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowDailyReportModal(true)}
                  className="flex items-center space-x-1.5 px-4 py-2 rounded-2xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs shadow-md transition-all btn-tactile cursor-pointer self-start lg:self-auto shrink-0"
                  title="Cetak Laporan Harian PDF Resmi Kop Perusahaan"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-900" />
                  <span>Cetak Laporan PDF</span>
                </button>
              </div>

              {/* Rincian 6 Kartu Pipeline Alur Keuangan Realtime (Spacious 2x3 Grid - Nominal Penuh Tanpa Terpotong) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-5">
                
                {/* 1. Omzet Kotor */}
                <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex flex-col justify-between relative group hover:border-emerald-500/40 transition min-w-0">
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-300 block">
                      1. Total Omzet Kotor
                    </span>
                    <div className="text-base sm:text-lg xl:text-xl font-mono font-extrabold text-emerald-300 mt-1.5 tabular-nums tracking-tight break-words">
                      +{formatRupiah(activeExecutiveSummary.omzet)}
                    </div>
                  </div>
                  <span className="text-[10px] text-white/60 block mt-2">
                    {channelBreakdown.count} Pesanan Kasir Selesai
                  </span>
                </div>

                {/* 2. Fixed Cost */}
                <div className={`p-4 rounded-2xl flex flex-col justify-between relative group transition min-w-0 ${
                  activeExecutiveSummary.fixedCost === 0
                    ? 'bg-emerald-950/20 border border-emerald-500/30 hover:border-emerald-500/50'
                    : 'bg-white/5 border border-white/10 hover:border-rose-500/40'
                }`}>
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-[10px] uppercase font-bold tracking-wider block ${
                        activeExecutiveSummary.fixedCost === 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}>
                        2. Fixed Cost Harian
                      </span>
                      <div className="flex items-center space-x-1 shrink-0">
                        {fixedCostScope === 'active_only' && activeExecutiveSummary.reportedBranchCount === 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-200 border border-slate-400/30 text-[9px] font-bold inline-flex items-center space-x-1">
                            <span>Belum Lapor</span>
                          </span>
                        ) : activeExecutiveSummary.fixedCost === 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[9px] font-black inline-flex items-center space-x-1">
                            <span>✓ LUNAS</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('fixedcost');
                            }}
                            className="px-2 py-0.5 rounded-full bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-[9px] font-extrabold transition cursor-pointer"
                            title="Klik untuk kelola atau lunaskan beban toko"
                          >
                            Kelola Beban
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleChangeFixedCostMode(fixedCostDeductionMode === 'kas_riil' ? 'cadangan_amortisasi' : 'kas_riil')}
                          className={`text-[8.5px] font-bold px-1.5 py-0.5 rounded-full border transition-all cursor-pointer ${
                            fixedCostDeductionMode === 'kas_riil'
                              ? 'bg-emerald-500/10 text-emerald-300/80 border-emerald-500/30 hover:bg-emerald-500/20'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
                          }`}
                          title="Beralih antara Mode Kas Riil (Lunas = Rp 0) vs Cadangan Amortisasi /30 Hari"
                        >
                          {fixedCostDeductionMode === 'kas_riil' ? 'Kas Riil' : 'Amortisasi'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleChangeFixedCostScope(fixedCostScope === 'active_only' ? 'all_branches' : 'active_only')}
                          className={`text-[8.5px] font-bold px-1.5 py-0.5 rounded-full border transition-all cursor-pointer ${
                            fixedCostScope === 'active_only'
                              ? 'bg-blue-500/20 text-blue-200 border-blue-400/40 hover:bg-blue-500/30'
                              : 'bg-white/10 text-white/80 border-white/20 hover:bg-white/20'
                          }`}
                          title="Klik untuk beralih hitung Fixed Cost: hanya toko yg sudah Tutup Shift/lapor vs Semua"
                        >
                          {fixedCostScope === 'active_only'
                            ? `${activeExecutiveSummary.reportedBranchCount}/${activeExecutiveSummary.targetCount} Toko`
                            : `Semua ${activeExecutiveSummary.targetCount}`}
                        </button>
                      </div>
                    </div>
                    <div className={`text-base sm:text-lg xl:text-xl font-mono font-extrabold mt-1.5 tabular-nums tracking-tight break-words ${
                      activeExecutiveSummary.fixedCost === 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}>
                      {activeExecutiveSummary.fixedCost === 0 ? 'Rp 0' : `-${formatRupiah(activeExecutiveSummary.fixedCost)}`}
                    </div>
                  </div>
                  <span className="text-[10px] text-white/60 block mt-2">
                    {fixedCostScope === 'active_only' && activeExecutiveSummary.reportedBranchCount === 0
                      ? `Menunggu kasir Tutup Shift (0/${activeExecutiveSummary.targetCount} Toko)`
                      : activeExecutiveSummary.fixedCost === 0
                      ? '✓ Sewa & utilitas bulan ini lunas dibayar Boss (Omzet utuh)'
                      : fixedCostScope === 'active_only'
                      ? `Dihitung dari ${activeExecutiveSummary.reportedBranchCount}/${activeExecutiveSummary.targetCount} toko yg sudah Tutup Shift`
                      : fixedCostDeductionMode === 'kas_riil'
                      ? `Sisa beban toko belum lunas (${activeExecutiveSummary.fullySettledBranchCount}/${activeExecutiveSummary.fixedCostSourceCount} Toko Lunas)`
                      : 'Sewa, Wi-Fi, Sampah (/30 hr)'}
                  </span>
                </div>

                {/* 3. HPP Bahan */}
                <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex flex-col justify-between relative group hover:border-amber-500/40 transition min-w-0">
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-amber-300 block">
                      3. HPP Modal Porsi
                    </span>
                    <div className="text-base sm:text-lg xl:text-xl font-mono font-extrabold text-amber-300 mt-1.5 tabular-nums tracking-tight break-words">
                      -{formatRupiah(activeExecutiveSummary.hpp)}
                    </div>
                  </div>
                  <span className="text-[10px] text-white/60 block mt-2">
                    Resep Serabi &amp; Wedang Kasir
                  </span>
                </div>

                {/* 4. Upah Hadir / Standar Toko */}
                <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex flex-col justify-between relative group hover:border-blue-500/40 transition min-w-0">
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-blue-300 block">
                        4. Upah Staf Toko
                      </span>
                      <button
                        type="button"
                        onClick={() => handleChangeUpahMode(upahDeductionMode === 'presensi_riil' ? 'standar_harian' : 'presensi_riil')}
                        className={`text-[8.5px] font-bold px-2 py-0.5 rounded-full border transition-all cursor-pointer ${
                          upahDeductionMode === 'presensi_riil'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                            : 'bg-blue-500/20 text-blue-300 border-blue-500/30 hover:bg-blue-500/30'
                        }`}
                        title="Klik untuk beralih antara Mode Riil Di-ACC vs Mode Standar /6 Hari"
                      >
                        {upahDeductionMode === 'presensi_riil' ? '✓ Riil Di-ACC' : 'Standar'}
                      </button>
                    </div>
                    <div className="text-base sm:text-lg xl:text-xl font-mono font-extrabold text-blue-300 mt-1.5 tabular-nums tracking-tight break-words">
                      {activeExecutiveSummary.gaji === 0 ? 'Rp 0' : `-${formatRupiah(activeExecutiveSummary.gaji)}`}
                    </div>
                  </div>
                  <div className="mt-2 space-y-0.5">
                    <span className="text-[10px] text-white/70 block">
                      {upahDeductionMode === 'presensi_riil' ? (
                        activeExecutiveSummary.stafHadir > 0
                          ? `${activeExecutiveSummary.stafHadir} Staf Berangkat (Di-ACC)`
                          : activeExecutiveSummary.stafPendingCount > 0
                            ? `0 Di-ACC • ${activeExecutiveSummary.stafPendingCount} Menunggu ACC`
                            : `0 Staf Hadir (Rp 0 Beban Hari Ini)`
                      ) : (
                        `${activeExecutiveSummary.totalWorkersCount} Staf Ploting (/6 Hari Kerja)`
                      )}
                    </span>
                    {upahDeductionMode === 'presensi_riil' && activeExecutiveSummary.stafPendingCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('approval')}
                        className="text-[9.5px] text-amber-300 hover:text-amber-200 underline font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <span>⏳ Ada {activeExecutiveSummary.stafPendingCount} presensi perlu di-ACC →</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 5. Belanja Toko Laci (Kas Kecil Approved) */}
                <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex flex-col justify-between relative group hover:border-purple-500/40 transition min-w-0">
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-purple-300 block">
                      5. Belanja Toko Laci
                    </span>
                    <div className="text-base sm:text-lg xl:text-xl font-mono font-extrabold text-purple-300 mt-1.5 tabular-nums tracking-tight break-words">
                      {activeExecutiveSummary.belanja === 0 ? 'Rp 0' : `-${formatRupiah(activeExecutiveSummary.belanja)}`}
                    </div>
                  </div>
                  <span className="text-[10px] text-white/60 block mt-2">
                    Gas LPG, Es Batu &amp; Operasional
                  </span>
                </div>

                {/* 6. Uang Bersih Boss */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 font-black shadow-lg border border-amber-300 flex flex-col justify-between min-w-0">
                  <div>
                    <span className="text-[10px] uppercase font-black tracking-wider text-slate-900 block">
                      💰 Uang Bersih Boss
                    </span>
                    <div className="text-base sm:text-lg xl:text-xl font-mono font-black text-slate-950 mt-1.5 tabular-nums tracking-tight break-words">
                      {activeExecutiveSummary.uangBersih >= 0 ? '+' : ''}{formatRupiah(activeExecutiveSummary.uangBersih)}
                    </div>
                  </div>
                  <div className="mt-2 space-y-0.5">
                    <span className="text-[10px] text-slate-900/80 font-bold block">
                      Masuk Rekening Pak Agan
                    </span>
                    {activeExecutiveSummary.kerugian > 0 && (
                      <span className="text-[9.5px] text-rose-900 bg-rose-200/80 px-1.5 py-0.5 rounded font-black inline-block">
                        Potong Rugi Tutup Buku: -{formatRupiah(activeExecutiveSummary.kerugian)}
                      </span>
                    )}
                  </div>
                </div>

              </div>

              {/* Mathematical Flow Bar: Rantai Rumus Yang Jelas */}
              <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-bold">
                  <span className="text-emerald-200 text-[10px] font-sans uppercase font-bold tracking-wider mr-1">
                    Alur Perhitungan:
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
                    Omzet (+{formatRupiah(activeExecutiveSummary.omzet)})
                  </span>
                  <span className="text-white/60 font-black">−</span>
                  <span className="px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30 whitespace-nowrap">
                    Fixed Cost ({formatRupiah(activeExecutiveSummary.fixedCost)})
                  </span>
                  <span className="text-white/60 font-black">−</span>
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30 whitespace-nowrap">
                    HPP ({formatRupiah(activeExecutiveSummary.hpp)})
                  </span>
                  <span className="text-white/60 font-black">−</span>
                  <span className="px-2 py-0.5 rounded-lg bg-blue-500/20 text-blue-300 border border-blue-500/30 whitespace-nowrap">
                    Upah ({formatRupiah(activeExecutiveSummary.gaji)})
                  </span>
                  <span className="text-white/60 font-black">−</span>
                  <span className="px-2 py-0.5 rounded-lg bg-purple-500/20 text-purple-300 border border-purple-500/30 whitespace-nowrap">
                    Belanja Laci ({formatRupiah(activeExecutiveSummary.belanja)})
                  </span>
                  {activeExecutiveSummary.kerugian > 0 && (
                    <>
                      <span className="text-white/60 font-black">−</span>
                      <span className="px-2 py-0.5 rounded-lg bg-rose-600/30 text-rose-200 border border-rose-400/50 whitespace-nowrap">
                        Kerugian Nota ({formatRupiah(activeExecutiveSummary.kerugian)})
                      </span>
                    </>
                  )}
                  <span className="text-amber-300 font-black">=</span>
                  <span className="px-2.5 py-0.5 rounded-xl bg-amber-400 text-slate-950 font-black shadow-sm whitespace-nowrap">
                    Bersih: {formatRupiah(activeExecutiveSummary.uangBersih)}
                  </span>
                </div>

                <span className="text-[10px] text-emerald-300/80 font-medium">
                  *Omzet &amp; HPP terisi otomatis saat kasir Tutup Shift; presensi &amp; belanja dihitung riil setelah di-ACC Boss.
                </span>
              </div>

            </div>

            {/* BAGIAN 4: RIWAYAT HARIAN BUKA/TUTUP SHIFT & LACI KASIR (REAL-TIME + EYE MUTASI) */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-soft-sm overflow-hidden p-5 sm:p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-start space-x-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                      Riwayat Harian Buka/Tutup Shift &amp; Laci Kasir
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Pantau kasir yang sedang Buka maupun sudah Tutup Shift per tanggal &amp; cabang — klik ikon mata (Mutasi) untuk rincian uang laci, non-tunai, pending ACC &amp; selisih.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setShiftStatusFilter('all')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        shiftStatusFilter === 'all'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Semua (Buka &amp; Tutup)
                    </button>
                    <button
                      type="button"
                      onClick={() => setShiftStatusFilter('open')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        shiftStatusFilter === 'open'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ● Buka
                    </button>
                    <button
                      type="button"
                      onClick={() => setShiftStatusFilter('closed')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        shiftStatusFilter === 'closed'
                          ? 'bg-white text-emerald-800 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      ✓ Tutup Buku
                    </button>
                  </div>

                  <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setShiftHistoryDateMode('selected')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        shiftHistoryDateMode === 'selected'
                          ? 'bg-white text-emerald-800 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Tanggal {formatTanggalId(selectedBossSummaryDate)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShiftHistoryDateMode('all')}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        shiftHistoryDateMode === 'all'
                          ? 'bg-white text-emerald-800 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Semua Riwayat Tanggal
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCheckLiveShiftsOnly(false)}
                    disabled={liveChecking}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold transition cursor-pointer disabled:opacity-60"
                    title="Tarik status buka/tutup shift & rekap terbaru saja (tanpa struk)"
                  >
                    <RotateCcw className={`w-3 h-3 ${liveChecking ? 'animate-spin' : ''}`} />
                    <span>{liveChecking ? 'Cek...' : 'Cek Live'}</span>
                  </button>

                  {(() => {
                    const rowAudits = filteredShiftHistory.map((s) => ({
                      shift: s,
                      audit: getShiftAuditSummary(s, transaksiList, expenseList, isBranchMatch),
                    }));
                    const shortShifts = rowAudits.filter(
                      (r) => r.shift.status === 'closed' && r.audit.selisih < 0 && !r.audit.isAutoClosedUnverified
                    );
                    const totalShort = shortShifts.reduce(
                      (sum, r) => sum + Math.abs(r.audit.selisih),
                      0
                    );
                    const unpaidShifts = rowAudits.filter((r) => r.audit.unpaidCount > 0);
                    return (
                      <>
                        {shortShifts.length > 0 && (
                          <span className="px-3 py-1.5 rounded-xl bg-rose-100 text-rose-900 border border-rose-300 text-[11px] font-black">
                            {shortShifts.length} Shift Tekor (-{formatRupiah(totalShort)})
                          </span>
                        )}
                        {unpaidShifts.length > 0 && (
                          <span className="px-3 py-1.5 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-black">
                            {unpaidShifts.length} Shift Ada Nota Belum Bayar
                          </span>
                        )}
                      </>
                    );
                  })()}

                  <span className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-mono font-bold">
                    {filteredShiftHistory.length} Shift
                  </span>
                </div>
              </div>

              {filteredShiftHistory.length === 0 ? (
                <div className="py-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-2">
                  <p className="text-xs font-bold text-slate-500">
                    Belum ada catatan buka/tutup shift kasir pada{' '}
                    <strong>{shiftHistoryDateMode === 'selected' ? `tanggal ${formatTanggalId(selectedBossSummaryDate)}` : 'periode ini'}</strong>
                    {selectedCabangId !== 'all' ? ' untuk cabang terpilih' : ''}.
                  </p>
                  {shiftHistoryDateMode === 'selected' && shiftList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShiftHistoryDateMode('all')}
                      className="text-xs font-bold text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
                    >
                      Lihat semua {shiftList.length} riwayat tanggal tutup buku →
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900 text-white uppercase text-[10px] font-black tracking-wider">
                      <tr>
                        <th className="py-3.5 px-4 whitespace-nowrap">Tanggal &amp; Jam</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">Cabang &amp; Kasir</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap">Omzet Tutup Shift</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap">Laci &amp; Selisih</th>
                        <th className="py-3.5 px-4 min-w-[260px]">Keterangan &amp; Alert Risiko</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap">Mutasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredShiftHistory.map(shift => {
                        const branchObj = cabangList.find(c => isBranchMatch(c.id, shift.cabang_id));
                        const workerObj = karyawanList.find(k => k.id === shift.karyawan_id);
                        const shiftDate = getShiftOperationalDate(shift);
                        const closeDate = shift.waktu_tutup ? toWibDateString(shift.waktu_tutup) : '';
                        const closedPastMidnight = Boolean(closeDate && shiftDate && closeDate !== shiftDate);
                        const audit = getShiftAuditSummary(shift, transaksiList, expenseList, isBranchMatch);
                        const hasPending = audit.pendingExpenses.length > 0;
                        const pendingTotal = audit.pendingExpenses.reduce((sum, e) => sum + Number(e.nominal || 0), 0);
                        const hasUnpaidLoss =
                          audit.unpaidCount > 0 ||
                          audit.unpaidNoteMatches.length > 0 ||
                          (shift.catatan || '').toLowerCase().includes('kerugian');
                        const selisihVal = audit.selisih;
                        const isAutoClosedUnverified = audit.isAutoClosedUnverified;
                        const isShortCash = shift.status === 'closed' && selisihVal < 0 && !isAutoClosedUnverified;
                        const trxCount = audit.shiftTrx.length || shift.total_transaksi_shift || 0;

                        return (
                          <tr key={shift.id} className="hover:bg-slate-50/90 align-top">
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="font-mono font-extrabold text-slate-900">{formatTanggalId(shiftDate)}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                Buka: <span className="font-semibold text-slate-700">{formatWaktu(shift.waktu_buka)}</span>
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Tutup: <span className="font-semibold text-slate-700">{shift.waktu_tutup ? formatWaktu(shift.waktu_tutup) : '—'}</span>
                              </div>
                              {closedPastMidnight && (
                                <span className="mt-1 inline-block px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 text-[9px] font-bold">
                                  Tutup dinihari {formatTanggalId(closeDate)}
                                </span>
                              )}
                              <span className={`mt-1.5 block w-fit px-2 py-0.5 rounded-full text-[9px] font-black ${
                                shift.status === 'closed'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-100 text-amber-800 border border-amber-200 animate-pulse'
                              }`}>
                                {shift.status === 'closed' ? '✓ TUTUP BUKU' : '● LIVE / BUKA'}
                              </span>
                            </td>

                            <td className="py-3.5 px-4">
                              <div className="font-extrabold text-slate-900 text-xs whitespace-nowrap">
                                {branchObj?.kode || shift.cabang_nama || shift.cabang_id}
                              </div>
                              <div className="text-[11px] text-slate-500 whitespace-nowrap">
                                {branchObj?.nama || shift.cabang_nama}
                              </div>
                              <div className="mt-1.5 inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-bold whitespace-nowrap">
                                Kasir: {workerObj?.nama || shift.karyawan_nama || shift.karyawan_id}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 text-right font-mono whitespace-nowrap">
                              <div className="font-black text-slate-900 text-xs">
                                {formatRupiah(audit.omzetTotal)}
                              </div>
                              <div className="text-[11px] font-bold text-emerald-700 mt-0.5">
                                Tunai: {formatRupiah(audit.tunai)}
                              </div>
                              <div className="text-[11px] text-blue-700 font-semibold">
                                Non-Tunai: {formatRupiah(audit.nonTunaiTotal)}
                              </div>
                              {audit.ojolTotal > 0 && (
                                <div className="text-[11px] text-amber-700 font-semibold">
                                  Ojol: {formatRupiah(audit.ojolTotal)}
                                </div>
                              )}
                              <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                                {trxCount} Nota
                              </div>
                            </td>

                            <td className="py-3.5 px-4 text-right font-mono whitespace-nowrap">
                              <div className="text-[11px] text-slate-600">
                                Modal: <strong className="text-slate-900">{formatRupiah(shift.modal_awal || 0)}</strong>
                              </div>
                              {(audit.belanjaLaciApproved + audit.kasbonLaciApproved) > 0 && (
                                <div className="text-[10px] text-rose-700">
                                  Belanja ACC: -{formatRupiah(audit.belanjaLaciApproved + audit.kasbonLaciApproved)}
                                </div>
                              )}
                              <div className="mt-1 pt-1 border-t border-slate-100 text-[11px] text-slate-600">
                                Sistem: <strong className="text-slate-900">{formatRupiah(audit.saldoSistem)}</strong>
                              </div>
                              <div className="text-[11px] font-extrabold text-slate-950">
                                Fisik: {shift.status === 'closed' ? formatRupiah(audit.saldoFisik) : 'Belum hitung'}
                              </div>
                              <div className="mt-1.5">
                                {shift.status === 'closed' ? (
                                  <span className={`inline-block px-2 py-0.5 rounded-lg text-[10px] font-black border ${
                                    isAutoClosedUnverified
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : selisihVal === 0
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : selisihVal > 0
                                      ? 'bg-blue-50 text-blue-800 border-blue-200'
                                      : 'bg-rose-50 text-rose-800 border-rose-200'
                                  }`}>
                                    {isAutoClosedUnverified
                                      ? 'Belum Hitung'
                                      : selisihVal === 0
                                      ? 'PAS Rp 0'
                                      : `${selisihVal > 0 ? '+' : ''}${formatRupiah(selisihVal)}`}
                                  </span>
                                ) : (
                                  <span className="inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                    Laci Live
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 space-y-1.5">
                              {isAutoClosedUnverified && (
                                <div className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-black mr-1">
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span>AUTO-TUTUP SISTEM (BELUM HITUNG FISIK)</span>
                                </div>
                              )}
                              {isShortCash && (
                                <div className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg bg-rose-100 border border-rose-300 text-rose-900 text-[10px] font-black mr-1">
                                  <ShieldAlert className="w-3 h-3 shrink-0" />
                                  <span>KAS TEKOR / MINUS (-{formatRupiah(Math.abs(selisihVal))})</span>
                                </div>
                              )}
                              {hasPending && (
                                <div className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold mr-1">
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span>
                                    {audit.pendingExpenses.length} Pending ACC ({formatRupiah(pendingTotal)})
                                  </span>
                                </div>
                              )}
                              {hasUnpaidLoss && (
                                <div className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-bold">
                                  <ShieldAlert className="w-3 h-3 shrink-0" />
                                  <span>
                                    {audit.unpaidCount > 0
                                      ? `${audit.unpaidCount} Nota Blm Bayar (${formatRupiah(audit.unpaidTotal)})`
                                      : 'Catatan Kerugian / Nota'}
                                  </span>
                                </div>
                              )}
                              {shift.catatan ? (
                                <p className={`text-[11px] leading-relaxed whitespace-pre-line p-2 rounded-xl border ${
                                  isShortCash || hasUnpaidLoss
                                    ? 'bg-rose-50/70 text-rose-950 border-rose-200'
                                    : 'bg-slate-50 text-slate-700 border-slate-200/80'
                                }`}>
                                  <span className="font-bold block text-[10px] uppercase tracking-wide text-slate-500 mb-0.5">
                                    Alasan / Catatan Kasir:
                                  </span>
                                  {shift.catatan}
                                </p>
                              ) : isShortCash ? (
                                <span className="block text-[10px] text-rose-700 font-semibold italic">
                                  Belum ada keterangan / alasan dari kasir — perlu dicek ke PJ shift
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic">Tidak ada catatan tambahan</span>
                              )}
                            </td>

                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedShiftForMutasi(shift)}
                                  title="Lihat Mutasi Real-Time, Kerugian & Rincian Nota"
                                  className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 border border-slate-200 hover:border-emerald-300 text-[11px] font-bold transition cursor-pointer shadow-xs"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Mutasi</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (confirm(`Hapus data shift tanggal ${formatTanggalId(shiftDate)} (${shift.karyawan_nama || 'Kasir'})?`)) {
                                      try {
                                        await db.deleteShift(shift.id, shift);
                                        await refreshAllData();
                                      } catch (err: any) {
                                        alert(`Gagal menghapus shift: ${err?.message || 'Cek koneksi internet'}`);
                                      }
                                    }
                                  }}
                                  title="Hapus Data Shift Ini"
                                  className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 hover:border-rose-300 transition cursor-pointer shadow-xs"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* PANDUAN RUMUS (DILIPAT DI PALING BAWAH AGAR HALAMAN UTAMA BERSIH) */}
            <div className="bg-white rounded-3xl border border-slate-200/90 shadow-soft-sm overflow-hidden">
              <button
                type="button"
                onClick={() => setShowFormulaGuide(prev => !prev)}
                className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition cursor-pointer"
              >
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-sm shrink-0">
                    🗺️
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Panduan Alur Transparan: Dari Pesanan Kasir Hingga Rekening Boss
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Klik untuk {showFormulaGuide ? 'menyembunyikan' : 'melihat'} penjelasan rumus potongan Fixed Cost, HPP, Upah Mingguan, &amp; Belanja Laci.
                    </p>
                  </div>
                </div>
                <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${showFormulaGuide ? 'rotate-180' : ''}`} />
              </button>

              {showFormulaGuide && (
                <div className="px-5 pb-5 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <div className="flex items-center space-x-1.5 text-emerald-700 font-extrabold text-xs">
                      <span className="w-5 h-5 rounded-full bg-emerald-100 flex items-center justify-center text-[10px]">1</span>
                      <span>Pesanan Kasir POS</span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Staf kasir input order Serabi Bawel &amp; Wedang di tablet. Uang masuk dari <strong>Tunai, QRIS, GrabFood, GoFood, &amp; ShopeeFood</strong> menjadi <strong>Omzet Kotor</strong>.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <div className="flex items-center space-x-1.5 text-rose-700 font-extrabold text-xs">
                      <span className="w-5 h-5 rounded-full bg-rose-100 flex items-center justify-center text-[10px]">2</span>
                      <span>Otomatis Potong Fixed Cost</span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Biaya <strong>Sewa Ruko, Wi-Fi/Listrik &amp; Sampah</strong> per bulan otomatis dibagi 30 hari (atau Rp 0 bila status bulan sudah lunas).
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <div className="flex items-center space-x-1.5 text-amber-700 font-extrabold text-xs">
                      <span className="w-5 h-5 rounded-full bg-amber-100 flex items-center justify-center text-[10px]">3</span>
                      <span>Otomatis Potong HPP Bahan</span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Tiap porsi terjual langsung memotong <strong>modal bahan baku HPP</strong> sesuai takaran resep di Menu 4.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <div className="flex items-center space-x-1.5 text-blue-700 font-extrabold text-xs">
                      <span className="w-5 h-5 rounded-full bg-blue-100 flex items-center justify-center text-[10px]">4</span>
                      <span>Potong Upah Staf (Hadir &amp; Di-ACC)</span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Hanya memotong kas bila staf <strong>berangkat (hadir) dan sudah di-ACC Boss</strong> di Menu 3. Jika izin/sakit/alpa atau belum absen, beban = Rp 0.
                    </p>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                    <div className="flex items-center space-x-1.5 text-purple-700 font-extrabold text-xs">
                      <span className="w-5 h-5 rounded-full bg-purple-100 flex items-center justify-center text-[10px]">5</span>
                      <span>Potong Belanja Kas Laci</span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Pengajuan belanja kasir yang <strong>di-ACC Boss</strong> otomatis memotong saldo fisik laci dan laba harian toko.
                    </p>
                  </div>
                </div>
              )}
            </div>

          </div>
        )}

        {/* PUSAT PERSETUJUAN: PILIHAN TAB ACC NOTA BELANJA / PENGELUARAN ATAU ACC PRESENSI */}
        {activeTab === 'approval' && (
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-soft-sm p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setApprovalSubTab('belanja')}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-2 btn-tactile ${
                  approvalSubTab === 'belanja'
                    ? 'bg-emerald-800 text-white shadow-md shadow-emerald-900/20'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80'
                }`}
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Tab 1: ACC Nota Belanja &amp; Pengeluaran</span>
                {pendingExpenses.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white font-extrabold text-[10px]">
                    {pendingExpenses.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setApprovalSubTab('presensi')}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center space-x-2 btn-tactile ${
                  approvalSubTab === 'presensi'
                    ? 'bg-emerald-800 text-white shadow-md shadow-emerald-900/20'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80'
                }`}
              >
                <CalendarCheck className="w-4 h-4" />
                <span>Tab 2: ACC Presensi Kerja</span>
                {pendingAbsensi.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white font-extrabold text-[10px]">
                    {pendingAbsensi.length}
                  </span>
                )}
              </button>
            </div>

            <div className="text-[11px] text-slate-500 font-semibold px-2">
              {totalPendingApprovals > 0 ? (
                <span className="text-amber-800 font-extrabold">
                  ⏳ Total {totalPendingApprovals} pengajuan menunggu ACC Pusat
                </span>
              ) : (
                <span className="text-emerald-700 font-bold">
                  ✓ Semua presensi &amp; nota cabang sudah tervalidasi
                </span>
              )}
            </div>
          </div>
        )}

        {/* BELANJA DAN KAS KECIL / ACC NOTA BELANJA & KASBON */}
        {(activeTab === 'gaji' || (activeTab === 'approval' && approvalSubTab === 'belanja')) && (
          <div className="space-y-5">
            {/* Header & Action Bar */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-soft-sm p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center space-x-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold shrink-0">
                    {activeTab === 'gaji' ? <ShoppingBag className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      {activeTab === 'gaji'
                        ? 'Buku Belanja Kebutuhan & Kas Kecil 10 Cabang'
                        : 'ACC Nota Belanja Operasional & Pengeluaran Toko'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Persetujuan pencairan dana kasir via Kas Laci atau Transfer Bank. Begitu di-ACC, nominal otomatis memotong saldo kas laci &amp; laporan laba harian.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold flex items-center space-x-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{pendingExpenses.length} Menunggu ACC</span>
                </span>

                <button
                  type="button"
                  onClick={() => setShowCreateExpenseModal(true)}
                  className="px-3.5 py-2 rounded-xl bg-brand-primary hover:bg-brand-dark text-white font-extrabold text-xs shadow-md shadow-brand-dark/20 transition btn-tactile flex items-center space-x-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Catat Belanja Kas Kecil</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowApprovalReportModal(true)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs shadow-md shadow-emerald-700/25 transition btn-tactile flex items-center space-x-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Cetak Rekapitulasi (PDF)</span>
                </button>
              </div>
            </div>

            {/* Quick Metrics (sinkron dengan filter Tanggal, Cabang & Jenis Pengeluaran aktif) */}
            {(() => {
              const scopeExpenses = expenseList.filter(exp => {
                if (approvalCabangFilter !== 'all' && !isBranchMatch(exp.cabang_id, approvalCabangFilter)) return false;
                if (approvalJenisFilter === 'belanja' && exp.jenis !== 'belanja' && exp.jenis !== 'kasbon') return false;
                if (approvalDateMode === 'selected') {
                  const itemDate = getBusinessDateForRecord({
                    timestamp: exp.tanggal,
                    shiftId: exp.shift_id,
                    cabangId: exp.cabang_id,
                    shifts: shiftList,
                    isBranchEqual: isBranchMatch,
                  });
                  if (itemDate !== approvalDateFilter) return false;
                }
                return true;
              });
              const approvedScoped = scopeExpenses.filter(e => e.status === 'approved');
              const totalBelanjaApprovedScoped = approvedScoped.reduce((sum, e) => sum + Number(e.nominal || 0), 0);
              const totalTransferApprovedScoped = approvedScoped
                .filter(e => e.metode_pencairan === 'transfer')
                .reduce((sum, e) => sum + Number(e.nominal || 0), 0);
              const totalLaciApprovedScoped = approvedScoped
                .filter(e => e.metode_pencairan === 'laci' || !e.metode_pencairan)
                .reduce((sum, e) => sum + Number(e.nominal || 0), 0);
              const pendingScopedBranchCount = expenseList.filter(
                e => e.status === 'pending' && (approvalCabangFilter === 'all' || isBranchMatch(e.cabang_id, approvalCabangFilter))
              ).length;
              const dateRangeBadge =
                approvalDateMode === 'selected' ? `Tgl ${formatTanggalId(approvalDateFilter)}` : 'Semua Tanggal';

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-soft-sm">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Total Belanja Toko (Disetujui)
                      </span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        {dateRangeBadge}
                      </span>
                    </div>
                    <div className="text-xl font-mono font-extrabold text-emerald-800 mt-1 tabular-nums">
                      {formatRupiah(totalBelanjaApprovedScoped)}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Bahan baku, gas LPG, es batu &amp; operasional
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-soft-sm">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Belanja Transfer Bank Pusat
                      </span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                        {dateRangeBadge}
                      </span>
                    </div>
                    <div className="text-xl font-mono font-extrabold text-amber-700 mt-1 tabular-nums">
                      {formatRupiah(totalTransferApprovedScoped)}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Dibayar langsung via transfer pusat
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setApprovalStatusFilter('pending');
                      setApprovalDateMode('all');
                    }}
                    className="text-left p-4 rounded-2xl bg-amber-50/70 hover:bg-amber-50 border border-amber-200/80 shadow-soft-sm transition-colors"
                  >
                    <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider block">
                      ⏳ Menunggu Persetujuan Pusat
                    </span>
                    <div className="text-xl font-mono font-extrabold text-rose-600 mt-1 tabular-nums">
                      {pendingScopedBranchCount} Pengajuan
                    </div>
                    <span className="text-[10px] text-amber-700 mt-1 block font-semibold">
                      Klik untuk tampilkan antrean menunggu ACC
                    </span>
                  </button>

                  <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-soft-sm">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Potong Kas Laci Kasir Cabang
                      </span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                        {dateRangeBadge}
                      </span>
                    </div>
                    <div className="text-xl font-mono font-extrabold text-brand-dark mt-1 tabular-nums">
                      {formatRupiah(totalLaciApprovedScoped)}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Mengurangi saldo kas fisik kasir
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Filter Controls Bar */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-soft-sm p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                
                {/* Tanggal Filter & Mode Pill */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center bg-slate-100 p-1 rounded-xl font-bold border border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => setApprovalDateMode('selected')}
                      className={`px-3 py-1 rounded-lg transition-all flex items-center space-x-1.5 ${
                        approvalDateMode === 'selected'
                          ? 'bg-white text-emerald-800 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>📅</span>
                      <span>Tanggal Terpilih</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setApprovalDateMode('all')}
                      className={`px-3 py-1 rounded-lg transition-all flex items-center space-x-1.5 ${
                        approvalDateMode === 'all'
                          ? 'bg-white text-emerald-800 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>📋</span>
                      <span>Semua Tanggal</span>
                    </button>
                  </div>

                  <div className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border transition ${
                    approvalDateMode === 'selected'
                      ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 font-bold'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}>
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-bold text-slate-600">Pilih:</span>
                    <input
                      type="date"
                      value={approvalDateFilter}
                      onChange={(e) => {
                        setApprovalDateFilter(e.target.value);
                        setApprovalDateMode('selected');
                      }}
                      className="bg-transparent font-mono font-bold text-slate-800 outline-none cursor-pointer"
                    />
                  </div>
                </div>

                {/* Dropdown Filters: Status, Cabang, Jenis */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Status Filter */}
                  <select
                    value={approvalStatusFilter}
                    onChange={(e) => setApprovalStatusFilter(e.target.value as any)}
                    className="bg-slate-50 border border-slate-200 font-bold text-slate-800 px-3 py-1.5 rounded-xl outline-none cursor-pointer"
                  >
                    <option value="all">⚡ Semua Status</option>
                    <option value="pending">⏳ Menunggu (Pending)</option>
                    <option value="approved">✅ Disetujui (Approved)</option>
                    <option value="rejected">❌ Ditolak (Rejected)</option>
                  </select>

                  {/* Cabang Filter */}
                  <select
                    value={approvalCabangFilter}
                    onChange={(e) => setApprovalCabangFilter(e.target.value)}
                    className="bg-slate-50 border border-slate-200 font-bold text-slate-800 px-3 py-1.5 rounded-xl outline-none cursor-pointer max-w-[160px] truncate"
                  >
                    <option value="all">🏢 Semua Cabang ({cabangList.length || 10} Cabang Resmi)</option>
                    {cabangList.map(c => (
                      <option key={c.id} value={c.id}>
                        #{c.nomor} • {c.kode} - {c.nama.split('-')[1]?.trim() || c.nama}
                      </option>
                    ))}
                  </select>

                  {/* Jenis Filter */}
                  <select
                    value={approvalJenisFilter}
                    onChange={(e) => setApprovalJenisFilter(e.target.value as any)}
                    className="bg-slate-50 border border-slate-200 font-bold text-slate-800 px-3 py-1.5 rounded-xl outline-none cursor-pointer"
                  >
                    <option value="all">🏷️ Semua Pengeluaran</option>
                    <option value="belanja">🛒 Belanja Toko</option>
                  </select>

                  {/* Search Input */}
                  <input
                    type="text"
                    value={approvalSearch}
                    onChange={(e) => setApprovalSearch(e.target.value)}
                    placeholder="Cari keperluan / nama..."
                    className="bg-slate-50 border border-slate-200 font-medium text-slate-800 px-3 py-1.5 rounded-xl outline-none w-44 focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

              </div>
            </div>

            {/* Approval Table with Audit Trail */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-soft-sm overflow-hidden space-y-4 p-5">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-extrabold text-slate-900">
                    {approvalDateMode === 'selected'
                      ? `Log Pengajuan & Approval Tanggal ${approvalDateFilter}`
                      : 'Log Pengajuan & Approval Seluruh Riwayat'}
                  </span>
                  {approvalDateMode === 'selected' && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold border border-emerald-300">
                      Filter Tanggal Aktif
                    </span>
                  )}
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-[11px] font-mono font-bold text-slate-500">
                    {filteredApprovalExpenses.length} Transaksi Terfilter
                  </span>
                  {approvalDateMode === 'selected' && (
                    <button
                      type="button"
                      onClick={() => setApprovalDateMode('all')}
                      className="text-[10px] font-bold text-blue-600 hover:text-blue-800 underline"
                    >
                      Lihat Semua Tanggal
                    </button>
                  )}
                </div>
              </div>

              {pendingExpenses.length > 0 && !filteredApprovalExpenses.some(e => e.status === 'pending') && (
                <div className="mx-4 mt-3 p-3 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center space-x-2 text-amber-900 font-bold">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Ada {pendingExpenses.length} pengajuan menunggu ACC yang tersembunyi oleh filter tanggal/cabang/status saat ini.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setApprovalDateMode('all');
                      setApprovalStatusFilter('pending');
                      setApprovalJenisFilter('all');
                      setApprovalCabangFilter('all');
                      setApprovalSearch('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-[11px] shrink-0 transition"
                  >
                    Tampilkan Semua Pending ({pendingExpenses.length})
                  </button>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200 text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Waktu &amp; Cabang</th>
                      <th className="py-3 px-4">Pemohon</th>
                      <th className="py-3 px-4 text-center">Jenis</th>
                      <th className="py-3 px-4">Keperluan &amp; Rincian</th>
                      <th className="py-3 px-4 text-right">Nominal</th>
                      <th className="py-3 px-4">Status &amp; Metode</th>
                      <th className="py-3 px-4">Jejak Approval (Audit Trail)</th>
                      <th className="py-3 px-4 text-center">Tindakan Owner</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredApprovalExpenses.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-slate-400">
                          <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="font-bold text-slate-700 text-xs">
                            Tidak ada data pengajuan belanja / pengeluaran yang cocok dengan filter.
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1 max-w-sm mx-auto">
                            Ganti tanggal atau ubah pilihan status untuk melihat transaksi lainnya.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setApprovalDateMode('all');
                              setApprovalStatusFilter('all');
                              setApprovalJenisFilter('all');
                              setApprovalCabangFilter('all');
                              setApprovalSearch('');
                            }}
                            className="mt-3 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs inline-flex items-center gap-1.5 transition btn-tactile border border-slate-300"
                          >
                            <span>Reset Seluruh Filter</span>
                          </button>
                        </td>
                      </tr>
                    ) : (
                      filteredApprovalExpenses.map(exp => {
                        const branch = cabangList.find(c => isBranchMatch(c.id, exp.cabang_id));
                        const matchedKar = karyawanList.find(
                          k => k.id === exp.karyawan_id || k.nama.toLowerCase().trim() === (exp.pemohon_nama || '').toLowerCase().trim()
                        );
                        const livePemohon = exp.jenis === 'belanja' && branch?.pj_nama ? branch.pj_nama : exp.pemohon_nama;
                        const livePhone =
                          exp.jenis === 'belanja'
                            ? (branch?.pj_telepon || branch?.telepon || matchedKar?.telepon || exp.pemohon_telepon || '')
                            : (matchedKar?.telepon || branch?.pj_telepon || exp.pemohon_telepon || '');

                        return (
                        <tr key={exp.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-900 block">{branch?.nama || exp.cabang_nama}</span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              {formatWaktu(exp.tanggal)}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-800 block">{livePemohon}</span>
                            {livePhone && (
                              <span className="text-[10px] text-slate-400 font-mono">{livePhone}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border inline-block bg-emerald-50 text-emerald-800 border-emerald-200">
                              {exp.jenis === 'kasbon' ? 'pengeluaran' : exp.jenis}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-medium max-w-xs leading-snug">
                            <div>{exp.keperluan}</div>
                            {exp.alasan_penolakan && (
                              <div className="text-[10px] text-rose-600 mt-0.5 font-bold italic">
                                Alasan tolak: {exp.alasan_penolakan}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-extrabold text-brand-dark tabular-nums text-sm">
                            {formatRupiah(exp.nominal)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="space-y-0.5">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border inline-block ${
                                exp.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : exp.status === 'rejected'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}>
                                {exp.status === 'approved' ? '✓ APPROVED' : exp.status === 'rejected' ? '✗ REJECTED' : '⏳ PENDING'}
                              </span>
                              {exp.metode_pencairan && (
                                <span className="text-[9px] text-slate-400 block font-medium">
                                  Via: {exp.metode_pencairan === 'laci' ? 'Kas Laci Outlet' : 'Transfer Bank'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[11px]">
                            {(() => {
                              const expBizDate = getBusinessDateForRecord({
                                timestamp: exp.tanggal,
                                shiftId: exp.shift_id,
                                cabangId: exp.cabang_id,
                                shifts: shiftList,
                                isBranchEqual: isBranchMatch,
                              });
                              if (exp.status === 'approved') {
                                return (
                                  <div className="space-y-0.5">
                                    <span className="font-bold text-emerald-800 block">
                                      {exp.approved_by || 'Pak Agan (Owner)'}
                                    </span>
                                    <span className="text-[10px] text-slate-400 font-mono block">
                                      ACC: {exp.approved_at ? formatWaktu(exp.approved_at) : formatWaktu(exp.tanggal)}
                                    </span>
                                    {expBizDate && toWibDateString(exp.approved_at || exp.tanggal) !== expBizDate && (
                                      <span className="text-[9px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded inline-block">
                                        Masuk lap. buka kasir: {expBizDate}
                                      </span>
                                    )}
                                  </div>
                                );
                              }
                              if (exp.status === 'rejected') {
                                return (
                                  <div className="space-y-0.5">
                                    <span className="font-bold text-rose-700 block">
                                      {exp.approved_by || 'Pak Agan (Owner)'}
                                    </span>
                                    <span className="text-[10px] text-slate-400 font-mono block">
                                      Ditolak: {exp.approved_at ? formatWaktu(exp.approved_at) : formatWaktu(exp.tanggal)}
                                    </span>
                                  </div>
                                );
                              }
                              return (
                                <div className="space-y-0.5">
                                  <span className="text-amber-700 font-bold text-[10px] bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200 inline-block">
                                    Menunggu Validasi
                                  </span>
                                  <span className="text-[9px] text-slate-400 block font-mono">
                                    Shift buka: {expBizDate || toWibDateString(exp.tanggal)}
                                  </span>
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            {exp.status === 'pending' ? (
                              <div className="flex items-center justify-center space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedExpenseForApproval(exp)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs btn-tactile shadow-sm shadow-emerald-700/20 transition-all"
                                >
                                  Setujui
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const alasan = prompt('Alasan penolakan pengeluaran ini:', 'Di luar anggaran operasional');
                                    if (alasan) {
                                      await db.rejectPengeluaran(exp.id, alasan);
                                      await refreshAllData();
                                    }
                                  }}
                                  className="px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs transition-colors"
                                >
                                  Tolak
                                </button>
                              </div>
                            ) : exp.status === 'approved' ? (
                              <div className="flex items-center justify-center space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const phone = livePhone || '0813-1111-2222';
                                    const cleanPhone = phone.replace(/[^0-9]/g, '');
                                    const intlPhone = cleanPhone.startsWith('0') ? '62' + cleanPhone.slice(1) : cleanPhone;
                                    const msg = [
                                      `*BUKTI PERSETUJUAN PENGELUARAN KAS KECIL - SERABI BAWEL & WEDANG GEPREK*`,
                                      `-----------------------------------------`,
                                      `Halo Sdr/i *${livePemohon}*, pengeluaran kas kecil cabang Anda telah *DISETUJUI* oleh Admin Pusat / Pak Agan:`,
                                      ``,
                                      `🏢 *Cabang:* ${branch?.nama || exp.cabang_nama || 'Outlet'}`,
                                      `🔖 *Kategori:* ${exp.jenis === 'belanja' ? 'BELANJA OPERASIONAL TOKO' : 'KASBON STAF'}`,
                                      `📝 *Rincian:* ${exp.keperluan}`,
                                      `💰 *Nominal Disetujui:* ${formatRupiah(exp.nominal)}`,
                                      `💳 *Sumber Dana:* ${exp.metode_pencairan === 'laci' ? 'Potong Kas Laci Kasir (Cash Drawer)' : 'Transfer Bank Rekening'}`,
                                      `📅 *Status:* SUDAH DISETUJUI & SIAP DICATAT SAAT TUTUP SHIFT`,
                                      ``,
                                      `_Pesan otomatis resmi dari Backoffice Serabi Bawel & Wedang Geprek._`
                                    ].join('\n');
                                    window.open(`https://wa.me/${intlPhone}?text=${encodeURIComponent(msg)}`, '_blank');
                                  }}
                                  className="inline-flex items-center space-x-1 px-2.5 py-1.5 bg-[#25D366] hover:bg-[#1EBE5D] text-white rounded-lg text-[11px] font-bold transition-all shadow-sm btn-tactile"
                                  title="Kirim Konfirmasi Bukti Persetujuan Langsung ke WhatsApp PJ/Kasir"
                                >
                                  <MessageCircle className="w-3.5 h-3.5 fill-white" />
                                  <span>Kirim WA</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-rose-500 text-[10px] font-mono font-bold">
                                ✗ Ditolak
                              </span>
                            )}
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-start space-x-2">
              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold block">Sinkronisasi Otomatis dengan Laci Kasir, Laba Harian &amp; Payroll:</span>
                <p className="text-[11px] text-emerald-900 leading-relaxed">
                  Begitu Owner menyetujui pengajuan <strong>Belanja Operasional (Kas Laci)</strong>, nominal otomatis memotong perhitungan fisik laci saat kasir Tutup Shift serta memotong Laba Bersih harian di Menu 1. Sedangkan <strong>Kasbon Staf</strong> yang disetujui otomatis masuk potongan slip gaji mingguan hingga dilunasi saat Kunci Gaji.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* MONITORING PRESENSI CABANG / ACC PRESENSI KERJA */}
        {(activeTab === 'absensi' || (activeTab === 'approval' && approvalSubTab === 'presensi')) && (() => {
              const branchFiltered = absensiList.filter(a => selectedCabangId === 'all' || isBranchMatch(a.cabang_id, selectedCabangId));
              const dateFiltered = branchFiltered.filter(a => absensiDateFilterMode === 'all' || a.tanggal === selectedAbsensiDate);
              const pendingBranchCount = branchFiltered.filter(a => a.approval_status === 'pending').length;
              const getAbsRowWage = (a: Absensi): number => {
                if (a.status !== 'hadir' && a.status !== 'setengah_hari') return 0;
                if (a.upah_harian_terhitung !== undefined && a.upah_harian_terhitung > 0) {
                  return a.upah_harian_terhitung;
                }
                const emp = karyawanList.find(
                  k => k.id === a.karyawan_id || (k.nama && a.karyawan_nama && k.nama.toLowerCase().trim() === a.karyawan_nama.toLowerCase().trim())
                );
                const baseRate = emp?.gaji_harian || (emp?.gaji_pokok ? Math.round(emp.gaji_pokok / 6) : 100000);
                return a.status === 'setengah_hari' ? Math.round(baseRate * 0.5) : baseRate;
              };
              const approvedHadirCount = dateFiltered.filter(a => isAbsensiApproved(a) && (a.status === 'hadir' || a.status === 'setengah_hari')).length;
              const totalUpahApproved = dateFiltered
                .filter(a => isAbsensiApproved(a) && (a.status === 'hadir' || a.status === 'setengah_hari'))
                .reduce((sum, a) => sum + getAbsRowWage(a), 0);
              const pendingInFiltered = filteredAbsensiList.filter(a => a.approval_status === 'pending');

              return (
                <div className="space-y-5">
                  {/* Top Bar Title & Batch ACC */}
                  <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-soft-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center space-x-2">
                        <div className="w-8 h-8 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold shrink-0">
                          <CalendarCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-base font-extrabold text-slate-900">
                            ACC Presensi Kerja Karyawan (10 Cabang)
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Kasir mengajukan kehadiran di tablet kasir. Upah harian staf baru masuk ke <strong>Slip Gaji, Rekap Mingguan, &amp; Laporan Keuangan</strong> setelah di-ACC Owner di sini.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {pendingInFiltered.length > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (confirm(`ACC ${pendingInFiltered.length} data presensi menunggu sekarang?\n\nSetelah di-ACC, upah harian staf langsung masuk ke slip gaji karyawan & laporan keuangan pusat.`)) {
                              await db.approveAllAbsensi(pendingInFiltered, 'Pak Agan (Owner)');
                              await refreshAllData();
                            }
                          }}
                          className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs shadow-md shadow-emerald-700/25 transition btn-tactile flex items-center space-x-1.5"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>ACC Semua Menunggu ({pendingInFiltered.length})</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {pendingAbsensi.length > 0 && pendingInFiltered.length === 0 && (
                    <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center space-x-2 text-amber-900 font-bold">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Ada {pendingAbsensi.length} presensi menunggu ACC yang tersembunyi oleh filter cabang/tanggal/status saat ini.</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCabangId('all');
                          setAbsensiDateFilterMode('all');
                          setAbsensiApprovalFilter('pending');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-[11px] shrink-0 transition"
                      >
                        Tampilkan Presensi Pending ({pendingAbsensi.length})
                      </button>
                    </div>
                  )}

                  {/* Filter Controls Bar */}
                  <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-soft-sm flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Mode Selector Pill: Tanggal Terpilih vs Semua Tanggal */}
                      <div className="flex items-center bg-slate-100 p-1 rounded-xl font-bold border border-slate-200/80">
                        <button
                          type="button"
                          onClick={() => setAbsensiDateFilterMode('selected')}
                          className={`px-3 py-1 rounded-lg transition-all flex items-center space-x-1.5 ${
                            absensiDateFilterMode === 'selected'
                              ? 'bg-white text-emerald-800 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <span>📅</span>
                          <span>Tanggal Terpilih</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAbsensiDateFilterMode('all')}
                          className={`px-3 py-1 rounded-lg transition-all flex items-center space-x-1.5 ${
                            absensiDateFilterMode === 'all'
                              ? 'bg-white text-emerald-800 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <span>📋</span>
                          <span>Semua Tanggal</span>
                        </button>
                      </div>

                      {/* Date Picker Input */}
                      <div className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border transition ${
                        absensiDateFilterMode === 'selected'
                          ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 font-bold'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}>
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span className="font-bold text-slate-600">Pilih:</span>
                        <input
                          type="date"
                          value={selectedAbsensiDate}
                          onChange={(e) => {
                            setSelectedAbsensiDate(e.target.value);
                            setAbsensiDateFilterMode('selected');
                          }}
                          className="bg-transparent font-mono font-bold text-slate-800 outline-none cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Filter Status ACC */}
                      <select
                        value={absensiApprovalFilter}
                        onChange={(e) => setAbsensiApprovalFilter(e.target.value as any)}
                        className="bg-slate-50 border border-slate-200 font-bold text-slate-800 px-3 py-1.5 rounded-xl outline-none cursor-pointer"
                      >
                        <option value="all">⚡ Semua Status ACC</option>
                        <option value="pending">⏳ Menunggu ACC ({pendingBranchCount})</option>
                        <option value="approved">✅ Sudah Di-ACC</option>
                        <option value="rejected">❌ Ditolak Pusat</option>
                      </select>

                      {/* Filter Outlet */}
                      <select
                        value={selectedCabangId}
                        onChange={(e) => setSelectedCabangId(e.target.value)}
                        className="bg-slate-50 border border-slate-200 font-bold text-slate-800 px-3 py-1.5 rounded-xl outline-none cursor-pointer max-w-[180px] truncate"
                      >
                        <option value="all">🏢 Semua Cabang ({cabangList.length || 10} Outlet)</option>
                        {cabangList.map(c => (
                          <option key={c.id} value={c.id}>
                            #{c.nomor} • {c.kode} - {c.nama.split('-')[1]?.trim() || c.nama}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Attendance Overview Stats */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        setAbsensiApprovalFilter('pending');
                        setAbsensiDateFilterMode('all');
                      }}
                      className="text-left p-4 rounded-2xl bg-amber-50/70 hover:bg-amber-50 border border-amber-200/80 shadow-soft-sm transition-colors"
                    >
                      <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider block">
                        ⏳ Menunggu ACC Pusat
                      </span>
                      <div className="text-2xl font-mono font-extrabold text-amber-800 mt-1 tabular-nums">
                        {pendingBranchCount} Presensi
                      </div>
                      <span className="text-[10px] text-amber-700 mt-1 block font-semibold">
                        Klik untuk tampilkan seluruh antrean menunggu ACC
                      </span>
                    </button>

                    <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-soft-sm">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        ✓ Hadir Di-ACC ({absensiDateFilterMode === 'selected' ? selectedAbsensiDate : 'Semua Tgl'})
                      </span>
                      <div className="text-2xl font-mono font-extrabold text-emerald-800 mt-1 tabular-nums">
                        {approvedHadirCount} Shift
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        Hadir penuh &amp; 1/2 hari yang sudah tervalidasi Owner
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-soft-sm">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Total Upah Ter-ACC (Masuk Gaji)
                      </span>
                      <div className="text-2xl font-mono font-extrabold text-brand-dark mt-1 tabular-nums">
                        {formatRupiah(totalUpahApproved)}
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        Presensi pending/ditolak tidak dihitung ke upah
                      </span>
                    </div>
                  </div>

                  {/* Attendance Table */}
                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-soft-sm overflow-hidden">
                    <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/60">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-extrabold text-slate-900">
                          {absensiDateFilterMode === 'selected'
                            ? `Log Presensi Karyawan Tanggal ${selectedAbsensiDate}`
                            : 'Log Presensi Karyawan Seluruh Riwayat Tanggal'}
                        </span>
                        {absensiApprovalFilter !== 'all' && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold border border-amber-300 uppercase">
                            Filter: {absensiApprovalFilter}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center space-x-2.5">
                        <span className="text-[11px] font-mono font-bold text-slate-500">
                          {filteredAbsensiList.length} Baris Presensi
                        </span>
                        {(absensiDateFilterMode === 'selected' || absensiApprovalFilter !== 'all' || selectedCabangId !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setAbsensiDateFilterMode('all');
                              setAbsensiApprovalFilter('all');
                              setSelectedCabangId('all');
                            }}
                            className="text-[10px] font-bold text-blue-600 hover:text-blue-800 underline"
                          >
                            Reset Filter
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200 text-[10px]">
                          <tr>
                            <th className="py-3 px-4">Nama Staf</th>
                            <th className="py-3 px-4">Outlet &amp; Kasir Pencatat</th>
                            <th className="py-3 px-4">Tanggal &amp; Jam</th>
                            <th className="py-3 px-4">Kehadiran</th>
                            <th className="py-3 px-4 text-right">Masuk Upah</th>
                            <th className="py-3 px-4">Status ACC Boss</th>
                            <th className="py-3 px-4">Catatan</th>
                            <th className="py-3 px-4 text-center">Tindakan Owner</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredAbsensiList.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-12 text-center text-slate-400">
                                <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                                <p className="font-bold text-slate-700 text-xs">
                                  Tidak ada data presensi sesuai filter saat ini.
                                </p>
                                <p className="text-[11px] text-slate-400 mt-1 max-w-sm mx-auto">
                                  Ubah tanggal atau reset filter status ACC untuk menampilkan data presensi cabang lainnya.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAbsensiDateFilterMode('all');
                                    setAbsensiApprovalFilter('all');
                                    setSelectedCabangId('all');
                                  }}
                                  className="mt-3 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs inline-flex items-center gap-1.5 transition btn-tactile border border-slate-300"
                                >
                                  <span>📋 Tampilkan Semua Presensi</span>
                                </button>
                              </td>
                            </tr>
                          ) : (
                            filteredAbsensiList.map(abs => {
                              const branch = cabangList.find(c => isBranchMatch(c.id, abs.cabang_id));
                              const appStatus = abs.approval_status || 'approved';
                              const rowWage = getAbsRowWage(abs);

                              return (
                                <tr key={abs.id} className={`transition-colors ${appStatus === 'pending' ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50/70'}`}>
                                  <td className="py-3 px-4 font-bold text-slate-900">
                                    {abs.karyawan_nama}
                                  </td>
                                  <td className="py-3 px-4">
                                    <span className="text-slate-800 font-bold block">
                                      {branch?.nama.split('-')[1]?.trim() || branch?.nama || abs.cabang_nama}
                                    </span>
                                    <span className="text-[10px] text-slate-500 flex items-center space-x-1 mt-0.5">
                                      <UserCheck className="w-3 h-3 text-brand-primary shrink-0" />
                                      <span>
                                        {(!abs.recorded_by || abs.recorded_by === 'Kasir Cabang' || abs.recorded_by === 'Kasir Outlet')
                                          ? (branch?.pj_nama || abs.recorded_by || 'Kasir Cabang')
                                          : abs.recorded_by}
                                      </span>
                                    </span>
                                    {branch?.pj_telepon && (
                                      <span className="text-[10px] text-slate-400 font-mono block">
                                        WA: {branch.pj_telepon}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                                    <span className="font-bold block">{abs.tanggal}</span>
                                    <span className="text-[10px] text-slate-400 font-sans">
                                      Buka – Tutup Toko
                                    </span>
                                  </td>
                                  <td className="py-3 px-4">
                                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold capitalize ${
                                      abs.status === 'hadir'
                                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                        : abs.status === 'setengah_hari'
                                        ? 'bg-sky-50 text-sky-800 border border-sky-200'
                                        : abs.status === 'sakit'
                                        ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                                        : abs.status === 'izin'
                                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                                    }`}>
                                      {abs.status === 'setengah_hari' ? 'Setengah Hari' : abs.status}
                                    </span>
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                    {appStatus === 'approved' ? (
                                      <div>
                                        <span className="font-extrabold text-emerald-800">{formatRupiah(rowWage)}</span>
                                        <span className="block text-[9px] text-emerald-600 font-bold">✓ Masuk Gaji</span>
                                      </div>
                                    ) : appStatus === 'pending' ? (
                                      <div>
                                        <span className="font-bold text-amber-700 line-through decoration-amber-400">{formatRupiah(rowWage)}</span>
                                        <span className="block text-[9px] text-amber-700 font-bold">⏳ Menunggu ACC</span>
                                      </div>
                                    ) : (
                                      <div>
                                        <span className="font-bold text-rose-600">Rp 0</span>
                                        <span className="block text-[9px] text-rose-600 font-bold">✕ Ditolak</span>
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-3 px-4">
                                    {appStatus === 'approved' ? (
                                      <div className="space-y-0.5">
                                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold inline-block">
                                          ✓ Di-ACC Pusat
                                        </span>
                                        <span className="text-[10px] text-slate-400 block">
                                          {abs.approved_by || 'Pak Agan (Owner)'}
                                        </span>
                                      </div>
                                    ) : appStatus === 'rejected' ? (
                                      <div className="space-y-0.5">
                                        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-extrabold inline-block">
                                          ✕ Ditolak
                                        </span>
                                        {abs.alasan_penolakan && (
                                          <span className="text-[10px] text-rose-600 italic block max-w-[160px] truncate" title={abs.alasan_penolakan}>
                                            {abs.alasan_penolakan}
                                          </span>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-extrabold inline-block">
                                        ⏳ Menunggu ACC
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-3 px-4 text-slate-500 italic text-[11px] max-w-[140px]">
                                    {abs.catatan || '-'}
                                  </td>
                                  <td className="py-3 px-4 text-center whitespace-nowrap">
                                    <div className="flex items-center justify-center space-x-1.5">
                                      {appStatus !== 'approved' && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await db.approveAbsensi(abs, 'Pak Agan (Owner)');
                                            await refreshAllData();
                                          }}
                                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs btn-tactile shadow-sm shadow-emerald-700/20 transition-all inline-flex items-center space-x-1"
                                          title="ACC Presensi & Masukkan ke Gaji"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                          <span>ACC</span>
                                        </button>
                                      )}
                                      {appStatus !== 'rejected' && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            const alasan = prompt(`Alasan penolakan presensi ${abs.karyawan_nama} (${abs.tanggal}):`, 'Data kehadiran tidak sesuai shift');
                                            if (alasan !== null) {
                                              await db.rejectAbsensi(abs, alasan || 'Ditolak oleh Owner Pusat', 'Pak Agan (Owner)');
                                              await refreshAllData();
                                            }
                                          }}
                                          className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs transition-colors"
                                          title="Tolak Presensi (Tidak Dihitung Gaji)"
                                        >
                                          Tolak
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start space-x-2">
                    <ShieldCheck className="w-5 h-5 text-brand-primary shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <span className="font-bold block">Alur Validasi Berlapis Anti-Kecurangan (Kasir Ajukan → Boss ACC):</span>
                      <p className="text-[11px] text-emerald-800 leading-relaxed">
                        Kasir tidak melihat nominal gaji saat menginput presensi di outlet. Setiap pengajuan masuk berstatus <strong>Menunggu ACC</strong>, lalu setelah Owner menekan <strong>ACC</strong>, nominal upah otomatis masuk ke kartu gaji karyawan, Rekap Gaji Mingguan, dan pemotongan Laba Bersih harian.
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

        {/* MENU SETTING: MENU KASIR CABANG (LIHAT & ATUR MENU PER KASIR CABANG) */}
        {activeTab === 'menu' && (() => {
          const isMenuSoldAtBranch = (item: MenuItem, branchId: string) =>
            !item.cabang_ids ||
            item.cabang_ids.length === 0 ||
            item.cabang_ids.includes('all') ||
            item.cabang_ids.some(id => isBranchMatch(id, branchId));

          const selectedBranchObj =
            selectedMenuCabangFilter !== 'all'
              ? cabangList.find(c => isBranchMatch(c.id, selectedMenuCabangFilter)) || null
              : null;

          const activeMenusInSelectedBranch = selectedBranchObj
            ? menuList.filter(item => item.is_active !== false && isMenuSoldAtBranch(item, selectedBranchObj.id))
            : menuList;

          const branchAllStatusMenus = selectedBranchObj
            ? menuList.filter(item => isMenuSoldAtBranch(item, selectedBranchObj.id))
            : menuList;

          const displayedMenuRows = (
            selectedBranchObj && menuBranchViewMode === 'branch_only'
              ? branchAllStatusMenus
              : menuList
          ).slice().sort((a, b) =>
            (a.nama || '').trim().localeCompare((b.nama || '').trim(), 'id', { sensitivity: 'base' }) ||
            (a.kode || '').localeCompare(b.kode || '', 'id', { sensitivity: 'base' })
          );

          const selectedBranchShortCode = selectedBranchObj?.kode || 'Cabang';

          return (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-soft-sm p-5 space-y-4">
              {/* Top Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4 border-slate-100">
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-base font-extrabold text-slate-900">
                      {selectedBranchObj
                        ? `Menu Kasir Cabang: ${selectedBranchObj.kode} — ${selectedBranchObj.nama.replace(/^(Cabang \d+ - )/, '')}`
                        : 'Menu & HPP Kasir 10 Cabang'}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center space-x-1">
                      <Store className="w-3 h-3" />
                      <span>
                        {selectedBranchObj
                          ? `${activeMenusInSelectedBranch.length} Menu di Kasir Ini`
                          : `${menuList.length} Total Menu`}
                      </span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pilih cabang kasir di bawah untuk melihat menu yang tampil di tablet kasir cabang tersebut, ubah harga &amp; HPP, atau tambah menu baru.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsAddingNewMenu(true)}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold rounded-xl shadow-sm btn-tactile flex items-center space-x-1.5 transition-all"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{selectedBranchObj ? `Tambah Menu ke ${selectedBranchShortCode}` : 'Tambah Menu Baru'}</span>
                  </button>
                </div>
              </div>

              {/* Pil Cepat Pilih Kasir Cabang (1-Klik Lihat Menu Per Cabang) */}
              <div className="bg-slate-50/90 p-3.5 rounded-2xl border border-slate-200/70 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex items-center space-x-2">
                    <Store className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="text-xs font-extrabold text-slate-800">
                      Pilih Kasir Cabang untuk Lihat Menunya:
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedBranchObj && (
                      <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold shadow-2xs">
                        <button
                          type="button"
                          onClick={() => setMenuBranchViewMode('branch_only')}
                          className={`px-3 py-1 rounded-lg transition-all ${
                            menuBranchViewMode === 'branch_only'
                              ? 'bg-emerald-700 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Menu Kasir Ini ({branchAllStatusMenus.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setMenuBranchViewMode('manage_all')}
                          className={`px-3 py-1 rounded-lg transition-all ${
                            menuBranchViewMode === 'manage_all'
                              ? 'bg-emerald-700 text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Aktifkan Menu Lain ({menuList.length})
                        </button>
                      </div>
                    )}

                    <select
                      value={selectedMenuCabangFilter}
                      onChange={(e) => {
                        setSelectedMenuCabangFilter(e.target.value);
                        setMenuBranchViewMode('branch_only');
                      }}
                      className="bg-white border border-slate-200 font-bold text-xs text-slate-900 px-3 py-1.5 rounded-xl outline-none cursor-pointer shadow-2xs"
                    >
                      <option value="all">🌐 Semua Cabang ({cabangList.length || 10} Kasir)</option>
                      {cabangList.map(c => (
                        <option key={c.id} value={c.id}>
                          #{c.nomor} • {c.kode} - {c.nama.split('-')[1]?.trim() || c.nama}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Strip Pil 10 Cabang */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedMenuCabangFilter('all')}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition-all border ${
                      selectedMenuCabangFilter === 'all'
                        ? 'bg-emerald-800 text-white border-emerald-800 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-400 hover:text-emerald-800'
                    }`}
                  >
                    Semua Cabang ({menuList.length})
                  </button>

                  {cabangList.map(c => {
                    const countInBranch = menuList.filter(item => item.is_active !== false && isMenuSoldAtBranch(item, c.id)).length;
                    const isPicked = isBranchMatch(selectedMenuCabangFilter, c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedMenuCabangFilter(c.id);
                          setMenuBranchViewMode('branch_only');
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all border inline-flex items-center space-x-1.5 ${
                          isPicked
                            ? 'bg-emerald-800 text-white border-emerald-800 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40'
                        }`}
                      >
                        <span>{c.kode}</span>
                        <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-extrabold ${
                          isPicked
                            ? 'bg-white/20 text-white'
                            : countInBranch > 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-400'
                        }`}>
                          {countInBranch}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ringkasan Grid Menu per Kasir Cabang (saat mode Semua Cabang) */}
              {!selectedBranchObj && cabangList.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  {cabangList.map(c => {
                    const cMenus = menuList.filter(item => item.is_active !== false && isMenuSoldAtBranch(item, c.id));
                    const branchLabel = c.nama.split('-')[1]?.trim() || c.nama;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedMenuCabangFilter(c.id);
                          setMenuBranchViewMode('branch_only');
                        }}
                        className="text-left p-3 rounded-2xl border border-slate-200/90 hover:border-emerald-500 bg-slate-50/60 hover:bg-emerald-50/50 transition-all group shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono font-black text-slate-400 group-hover:text-emerald-700">
                            {c.kode}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            cMenus.length > 0
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border border-slate-200'
                          }`}>
                            {cMenus.length} Menu
                          </span>
                        </div>
                        <div className="text-xs font-extrabold text-slate-900 mt-1 truncate">
                          {branchLabel}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1 min-h-[20px]">
                          {cMenus.length === 0 ? (
                            <span className="text-[10px] text-slate-400 italic">Belum ada menu kasir</span>
                          ) : (
                            <>
                              {cMenus.slice(0, 2).map(m => (
                                <span key={m.id} className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[9px] font-bold text-slate-700 truncate max-w-[110px]">
                                  {m.nama}
                                </span>
                              ))}
                              {cMenus.length > 2 && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-[9px] font-bold text-emerald-800">
                                  +{cMenus.length - 2} lain
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Tabel Menu */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200 text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Kode &amp; Nama Menu</th>
                      <th className="py-3 px-4">Kategori Menu</th>
                      <th className="py-3 px-4 text-right">Harga Jual</th>
                      <th className="py-3 px-4 text-right">HPP Bahan (Resep)</th>
                      <th className="py-3 px-4 text-right">Laba Kotor</th>
                      <th className="py-3 px-4 text-center">Margin %</th>
                      <th className="py-3 px-4 text-center">Tampil di Kasir</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedMenuRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-slate-500 space-y-3">
                          <Store className="w-8 h-8 text-slate-300 mx-auto" />
                          <div>
                            <p className="font-extrabold text-slate-800 text-xs">
                              {selectedBranchObj
                                ? `Kasir ${selectedBranchObj.kode} (${selectedBranchObj.nama.replace(/^(Cabang \d+ - )/, '')}) belum memiliki menu aktif.`
                                : 'Belum ada menu yang terdaftar.'}
                            </p>
                            <p className="text-[11px] text-slate-400 mt-1">
                              Tambahkan menu khusus cabang ini atau aktifkan menu yang sudah ada dari daftar seluruh cabang.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setIsAddingNewMenu(true)}
                              className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs inline-flex items-center space-x-1.5 shadow-sm btn-tactile"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Tambah Menu ke {selectedBranchShortCode}</span>
                            </button>
                            {selectedBranchObj && menuList.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setMenuBranchViewMode('manage_all')}
                                className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs border border-slate-200"
                              >
                                Aktifkan dari Menu Yang Ada ({menuList.length})
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      displayedMenuRows.map(item => {
                        const itemHpp = item.hpp !== undefined ? item.hpp : Math.round(item.harga * 0.32);
                        const labaKotor = Math.max(0, item.harga - itemHpp);
                        const margin = item.harga > 0 ? Math.round((labaKotor / item.harga) * 100) : 0;

                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3 px-4">
                              <div>
                                <div className="flex items-center space-x-1.5">
                                  <span className="font-mono text-[10px] text-slate-400 font-bold">{item.kode}</span>
                                  {item.is_favorite && (
                                    <span className="px-1.5 py-0.2 rounded text-[9px] font-extrabold bg-amber-100 text-amber-800">
                                      FAVORIT
                                    </span>
                                  )}
                                </div>
                                <span className="font-extrabold text-slate-900 text-xs block mt-0.5">{item.nama}</span>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-600">
                              {item.kategori_nama || 'Serabi & Wedang'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-extrabold text-slate-900 tabular-nums text-sm">
                              {formatRupiah(item.harga)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold text-amber-700 tabular-nums">
                              {formatRupiah(itemHpp)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-black text-emerald-800 tabular-nums">
                              {formatRupiah(labaKotor)}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono font-extrabold text-[10px] border border-emerald-300">
                                {margin}%
                              </span>
                            </td>

                            {/* Tampil di Kasir Cabang */}
                            <td className="py-3 px-4 text-center">
                              {!selectedBranchObj ? (
                                <div>
                                  {(!item.cabang_ids || item.cabang_ids.length === 0 || item.cabang_ids.includes('all')) ? (
                                    <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-extrabold text-[10px]">
                                      <Check className="w-3 h-3 text-emerald-600 stroke-[3]" />
                                      <span>Semua 10 Kasir</span>
                                    </span>
                                  ) : (
                                    <div className="inline-flex flex-col items-center">
                                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-extrabold text-[10px]">
                                        <Store className="w-2.5 h-2.5 text-amber-600" />
                                        <span>{item.cabang_ids.length} dari {cabangList.length || 10} Kasir</span>
                                      </span>
                                      <div className="flex flex-wrap gap-1 justify-center mt-1 max-w-[170px]">
                                        {item.cabang_ids.slice(0, 4).map(cId => {
                                          const c = cabangList.find(cb => isBranchMatch(cb.id, cId));
                                          return (
                                            <span key={cId} className="px-1 py-0.2 rounded bg-slate-100 text-slate-600 font-mono text-[9px] font-bold">
                                              {c ? c.kode : cId}
                                            </span>
                                          );
                                        })}
                                        {item.cabang_ids.length > 4 && (
                                          <span className="px-1 py-0.2 rounded bg-slate-100 text-slate-400 font-mono text-[9px]">
                                            +{item.cabang_ids.length - 4}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                (() => {
                                  const isSold = isMenuSoldAtBranch(item, selectedBranchObj.id);
                                  const branchCode = selectedBranchObj.kode || 'Cabang Ini';

                                  return (
                                    <div className="inline-flex items-center justify-center">
                                      {isSold ? (
                                        <button
                                          type="button"
                                          onClick={() => handleToggleMenuBranch(item, selectedBranchObj.id)}
                                          className="group inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-rose-50 text-emerald-800 hover:text-rose-700 border border-emerald-300 hover:border-rose-300 font-extrabold text-[10px] transition-all shadow-2xs"
                                          title={`Klik untuk mematikan menu ini di kasir ${branchCode}`}
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 group-hover:hidden" />
                                          <XCircle className="w-3.5 h-3.5 text-rose-600 hidden group-hover:inline" />
                                          <span className="group-hover:hidden">Tampil di {branchCode}</span>
                                          <span className="hidden group-hover:inline">Matikan di {branchCode}</span>
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => handleToggleMenuBranch(item, selectedBranchObj.id)}
                                          className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-500 hover:text-emerald-800 border border-slate-200 hover:border-emerald-300 font-bold text-[10px] transition-all"
                                          title={`Klik untuk mengaktifkan menu ini di kasir ${branchCode}`}
                                        >
                                          <Plus className="w-3 h-3 text-slate-400" />
                                          <span>+ Aktifkan di {branchCode}</span>
                                        </button>
                                      )}
                                    </div>
                                  );
                                })()
                              )}
                            </td>

                            <td className="py-3 px-4 text-center">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                                item.is_active
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-500 border-slate-200'
                              }`}>
                                {item.is_active ? 'AKTIF' : 'NON-AKTIF'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <div className="inline-flex items-center space-x-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedMenuForEdit(item)}
                                  className="inline-flex items-center space-x-1 px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200/80 hover:bg-amber-100 rounded-lg font-bold text-[11px] transition-colors shadow-2xs"
                                  title="Ubah nama, harga, HPP, atau cabang kasir"
                                >
                                  <Pencil className="w-3 h-3 text-amber-600" />
                                  <span>Ubah</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteMenu(item)}
                                  className="p-1 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors"
                                  title="Hapus menu"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Footer note */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-semibold text-[11px]">
                    <strong>Sinkron ke Tablet Kasir:</strong> Tablet kasir cabang hanya menampilkan dan menjual menu yang aktif untuk cabangnya masing-masing. Harga &amp; HPP diatur langsung dari sini.
                  </span>
                </div>
                <div className="flex items-center space-x-2 shrink-0 text-[10px] font-mono font-bold">
                  {selectedBranchObj ? (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-200">
                      {activeMenusInSelectedBranch.length} Menu Aktif di Kasir {selectedBranchObj.kode}
                    </span>
                  ) : (
                    <span className="text-slate-500">Total: {menuList.length} Menu Terdaftar</span>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* MENU SETTING: FIX COST (KELOLA BIAYA TETAP 10 CABANG) */}
        {activeTab === 'fixedcost' && (
          <FixedCostPaymentManager
            cabangList={cabangList}
            onEditCabang={(c) => setSelectedCabangForFixedCost(c)}
            selectedCabangId={selectedCabangId}
          />
        )}

        {/* MENU SETTING: IDENTITAS TOKO DAN STRUK */}
        {activeTab === 'profiltoko' && (
          <ProfilTokoManager
            cabangList={cabangList}
            onRefreshData={refreshAllData}
          />
        )}

        {/* MENU SETTING: REKAP GAJI, KASBON & DATA PEKERJA */}
        {activeTab === 'payroll' && (
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-soft-sm p-5 space-y-5">
            <div className="flex flex-col gap-4 border-b pb-4 border-slate-100">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Data Karyawan, Gaji &amp; Simpanan Staf
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pilih rentang tanggal sesuka hati. Bila saat transfer masih ada sisa gaji, otomatis masuk ke Saldo Simpanan staf (ala bank).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowCreateKaryawanModal(true)}
                    className="px-3.5 py-2 rounded-xl bg-brand-primary hover:bg-brand-dark text-white font-extrabold text-xs shadow-sm shadow-brand-dark/20 btn-tactile flex items-center space-x-1.5 transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+ Tambah Karyawan</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowPayrollReportModal(true)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs shadow-md shadow-emerald-700/20 btn-tactile flex items-center space-x-1.5 transition-all"
                    title="Cetak Laporan Rekap Gaji ke PDF Sesuai Tanggal Terpilih"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Cetak Rekap PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLockPayroll}
                    className="px-4 py-2 rounded-xl bg-accent-gold hover:bg-amber-600 text-white font-extrabold text-xs shadow-md shadow-accent-gold/25 btn-tactile flex items-center space-x-1.5 transition-all cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Kunci Gaji Periode</span>
                  </button>
                </div>
              </div>

              {/* Filter Cabang & Rentang Tanggal Langsung (Dari -> Sampai) */}
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Branch Filter Per-Cabang */}
                <div className="flex items-center space-x-1.5 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold">
                  <Building2 className="w-3.5 h-3.5 text-brand-primary shrink-0" />
                  <select
                    value={payrollBranchFilter}
                    onChange={(e) => setPayrollBranchFilter(e.target.value)}
                    className="bg-transparent font-bold text-slate-800 outline-none cursor-pointer max-w-[200px] truncate"
                    title="Pilih filter cabang penggajian"
                  >
                    <option value="all">🏢 Semua Cabang ({cabangList.length || 10} Cabang)</option>
                    {cabangList.map(c => (
                      <option key={c.id} value={c.id}>
                        #{c.nomor} • {c.kode} - {c.nama.split('-')[1]?.trim() || c.nama}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Tombol Bersihkan Data Lama (> 1 Bulan) di D1 dengan konfirmasi */}
                <button
                  type="button"
                  onClick={async () => {
                    if (!confirm('BERSIHKAN DATA OPERASIONAL LAMA (> 30 HARI) DI D1?\n\nTindakan ini akan meringkas & menghapus data mentah absensi/belanja/shift/struk lama di atas 30 hari.\nRekap penjualan bulanan, slip gaji, tabungan, & master cabang/menu/staf TETAP AMAN UTUH.')) {
                      return;
                    }
                    try {
                      const d1Base = (process.env.NEXT_PUBLIC_D1_API_URL || 'https://pak-agan-pos-api.serabibawel.workers.dev').replace(/\/+$/, '');
                      const res = await fetch(`${d1Base}/admin/cleanup-old-data`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ confirm: true, retentionDays: 30 }),
                      });
                      const json = await res.json();
                      if (!res.ok) throw new Error(json?.message || 'Gagal membersihkan data lama');
                      alert(
                        `Pembersihan D1 selesai (> 30 hari):\n• Arsip rekap: ${json.archivedReceipts || 0}\n• Absensi lama dihapus: ${json.deletedAbsensi || 0}\n• Belanja lama dihapus: ${json.deletedExpenses || 0}\n• Shift tutup lama dihapus: ${json.deletedShifts || 0}\n• Rekap bulanan, payroll & data master tetap aman.`
                      );
                      await refreshAllData(true);
                    } catch (err: any) {
                      alert('Gagal membersihkan data lama: ' + (err?.message || 'Cek koneksi server D1'));
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold transition flex items-center space-x-1 cursor-pointer shadow-2xs"
                  title="Hapus log operasional mentah > 1 bulan di D1 agar database tetap ringan (rekap bulanan & payroll aman)"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Bersih Data &gt; 1 Bln</span>
                </button>

                {/* Tombol Reset Data Cabang untuk Setting Ulang dari Awal */}
                {payrollBranchFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const selectedBranch = cabangList.find(c => c.id === payrollBranchFilter);
                      const branchName = selectedBranch?.nama || 'Cabang Ini';
                      if (confirm(`PERINGATAN: Apakah Anda yakin ingin me-reset data ${branchName} untuk mulai dari awal?\n\nSemua riwayat transaksi, shift, dan presensi lama di cabang ini akan dibersihkan agar siap di-setting ulang dari awal (staf resmi tetap aman).`)) {
                        await db.resetCabangData(payrollBranchFilter);
                        await refreshAllData();
                        alert(`Data ${branchName} berhasil di-reset untuk setting ulang dari awal.`);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition flex items-center space-x-1 cursor-pointer shadow-2xs"
                    title="Bersihkan data transaksi & shift cabang ini untuk setting ulang dari awal"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Cabang</span>
                  </button>
                )}

                {/* Pilihan Langsung Dari Tanggal s.d. Sampai Tanggal */}
                <div className="flex flex-wrap items-center gap-2 bg-emerald-50/70 px-3 py-1.5 rounded-xl border border-emerald-200 text-xs font-bold">
                  <div className="flex items-center space-x-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span className="text-[11px] text-emerald-900 font-extrabold">Dari:</span>
                    <input
                      type="date"
                      value={payrollStartDate}
                      onChange={(e) => setPayrollStartDate(e.target.value)}
                      className="bg-white px-2 py-1 rounded-lg border border-emerald-200 font-mono text-xs font-bold text-slate-800 outline-none cursor-pointer focus:border-emerald-600"
                    />
                  </div>
                  <span className="text-emerald-700 font-black">s.d.</span>
                  <div className="flex items-center space-x-1.5">
                    <span className="text-[11px] text-emerald-900 font-extrabold">Sampai:</span>
                    <input
                      type="date"
                      value={payrollEndDate}
                      onChange={(e) => setPayrollEndDate(e.target.value)}
                      className="bg-white px-2 py-1 rounded-lg border border-emerald-200 font-mono text-xs font-bold text-slate-800 outline-none cursor-pointer focus:border-emerald-600"
                    />
                  </div>
                  {payrollStartDate && (
                    <button
                      type="button"
                      onClick={() => setPayrollStartDate('')}
                      className="px-2 py-0.5 rounded-lg bg-white text-emerald-800 hover:bg-emerald-100 border border-emerald-300 text-[10px] font-extrabold transition cursor-pointer"
                      title="Kembalikan ke mode Akumulasi Berjalan (Semua Kehadiran)"
                    >
                      ✕ Semua Kehadiran
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 4 Financial Stat Cards Modul Payroll */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 shadow-2xs">
                <span className="text-[10px] font-extrabold text-emerald-800 uppercase tracking-wider block">
                  Saldo Dompet Positif (Siap Transfer)
                </span>
                <div className="text-xl font-mono font-black text-emerald-950 mt-1 tabular-nums">
                  {formatRupiah(calculatedPayrollDrafts.reduce((sum, d) => sum + Math.max(0, d.total_tabungan_snapshot || 0), 0))}
                </div>
                <span className="text-[10px] text-emerald-700 font-bold mt-0.5 block">
                  Kredit - Debit semua staf (Akumulasi berjalan)
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 shadow-2xs">
                <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider block">
                  Total Kredit Upah Hadir (ACC)
                </span>
                <div className="text-xl font-mono font-black text-slate-900 mt-1 tabular-nums">
                  {formatRupiah(calculatedPayrollDrafts.reduce((sum, d) => sum + d.gaji_pokok, 0))}
                </div>
                <span className="text-[10px] text-slate-500 font-medium mt-0.5 block">
                  {calculatedPayrollDrafts.reduce((sum, d) => sum + (d.total_kehadiran_hari || 0), 0)} hari ({payrollDateLabel})
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200 shadow-2xs">
                <span className="text-[10px] font-extrabold text-rose-800 uppercase tracking-wider block">
                  Saldo Minus / Bon Staf (Debit)
                </span>
                <div className="text-xl font-mono font-black text-rose-900 mt-1 tabular-nums">
                  -{formatRupiah(calculatedPayrollDrafts.reduce((sum, d) => {
                    const s = d.total_tabungan_snapshot || 0;
                    return sum + (s < 0 ? Math.abs(s) : 0);
                  }, 0))}
                </div>
                <span className="text-[10px] text-rose-700 font-bold mt-0.5 block">
                  Otomatis lunas/berkurang saat absensi di-ACC
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 shadow-2xs">
                <span className="text-[10px] font-extrabold text-amber-800 uppercase tracking-wider block">
                  Buku Dompet Karyawan
                </span>
                <div className="text-xl font-mono font-black text-amber-950 mt-1 tabular-nums">
                  {calculatedPayrollDrafts.length} Staf Terdaftar
                </div>
                <span className="text-[10px] text-amber-900 font-bold mt-0.5 block">
                  Sistem Kredit (+) vs Debit (-) • Unlimited
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider font-bold border-b border-slate-200 text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Nama Staf &amp; Rekening</th>
                    <th className="py-3 px-4">Hadir</th>
                    <th className="py-3 px-4 text-right">Upah / Hari</th>
                    <th className="py-3 px-4 text-right">Kredit Hadir (+)</th>
                    <th className="py-3 px-4 text-right text-rose-600">Minus / Debit (-)</th>
                    <th className="py-3 px-4 text-right font-extrabold text-brand-dark">Saldo Dompet Real-Time</th>
                    <th className="py-3 px-4 text-center">Buku Rekening</th>
                    <th className="py-3 px-4 text-center">Aksi &amp; Transfer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {calculatedPayrollDrafts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400 text-xs">
                        <div className="flex flex-col items-center justify-center space-y-2">
                          <span className="text-2xl">💰</span>
                          <span className="font-extrabold text-slate-700">Belum Ada Karyawan Terdaftar</span>
                          <span className="text-slate-400 text-[11px]">Tambahkan staf &amp; nomor rekening/DANA langsung dari tombol di bawah untuk mulai mencatat gaji &amp; kasbon.</span>
                          <button
                            type="button"
                            onClick={() => setShowCreateKaryawanModal(true)}
                            className="mt-2 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs inline-flex items-center space-x-1.5 shadow-sm btn-tactile"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>+ Tambah Karyawan Baru</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    calculatedPayrollDrafts.map(draft => {
                      const kar = karyawanList.find(k => k.id === draft.karyawan_id);
                      const saldoDompet = draft.total_tabungan_snapshot || 0;
                      const isMinus = saldoDompet < 0;
                      return (
                    <tr key={draft.karyawan_id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <span className="font-extrabold text-slate-900 block">{draft.karyawan_nama}</span>
                        <span className="text-[10px] text-slate-500 block">
                          {draft.cabang_nama} ({formatKaryawanRole(draft.karyawan_role)})
                        </span>
                        {draft.karyawan_no_rekening ? (
                          <button
                            type="button"
                            onClick={() => kar && setSelectedKaryawanForSalaryEdit(kar)}
                            className="inline-flex items-center space-x-1 mt-1 px-2 py-0.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 text-[10px] font-mono font-bold transition-colors cursor-pointer"
                            title="Klik untuk ubah nomor rekening / DANA"
                          >
                            <CreditCard className="w-3 h-3 text-sky-700 shrink-0" />
                            <span>{draft.karyawan_bank_nama || 'Bank'}: {draft.karyawan_no_rekening}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => kar && setSelectedKaryawanForSalaryEdit(kar)}
                            className="inline-flex items-center space-x-1 mt-1 px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-bold transition-colors cursor-pointer"
                            title="Isi nomor rekening / DANA untuk transfer gaji"
                          >
                            <span>+ Isi No. Rekening / DANA</span>
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold whitespace-nowrap">
                          <span>{draft.total_kehadiran_hari} Hari</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        {formatRupiah(draft.upah_harian || 100000)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatRupiah(draft.gaji_pokok)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-rose-600 tabular-nums whitespace-nowrap">
                        <div>-{formatRupiah(isMinus ? Math.abs(saldoDompet) : 0)}</div>
                        {isMinus ? (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[9px] font-black border border-rose-200">
                            ⏳ Potong ACC
                          </span>
                        ) : (
                          <span className="text-[9px] text-slate-400 font-medium">Nihil</span>
                        )}
                      </td>

                      {/* Saldo Dompet Real-Time Staf (Positif / Minus Utang / Nol) */}
                      <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                        <div className={`font-mono font-black text-sm ${
                          isMinus ? 'text-rose-600' : saldoDompet > 0 ? 'text-emerald-700' : 'text-slate-500'
                        }`}>
                          {isMinus ? `-${formatRupiah(Math.abs(saldoDompet))}` : formatRupiah(saldoDompet)}
                        </div>
                        <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[9px] font-extrabold ${
                          isMinus
                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                            : saldoDompet > 0
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}>
                          {isMinus ? '⚠️ Minus / Bon' : saldoDompet > 0 ? '✓ Siap Transfer' : 'Lunas (Rp 0)'}
                        </span>
                        {!isMinus && saldoDompet === 0 && kar?.last_reset_at && (
                          <span className="text-[8.5px] text-slate-400 block mt-0.5" title={`Direset oleh ${kar.last_reset_by || 'Owner'}`}>
                            🕒 Reset {new Date(kar.last_reset_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} {new Date(kar.last_reset_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        )}
                      </td>

                      {/* Kolom Buku Rekening Dompet */}
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => kar && setSelectedKaryawanForTabungan(kar)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-extrabold transition cursor-pointer shadow-2xs"
                          title="Buka buku dompet: + Kredit Masuk, - Debit/Bon, atau Atur Saldo"
                        >
                          <Wallet className="w-3.5 h-3.5 text-amber-400" />
                          <span>Buku Dompet</span>
                        </button>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-[260px] mx-auto">
                          <button
                            type="button"
                            onClick={() => setSelectedPayrollForPayout(draft)}
                            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black transition shadow-xs btn-tactile cursor-pointer ${
                              saldoDompet > 0
                                ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200'
                            }`}
                            title="Transfer gaji penuh/sebagian atau catat bon unlimited (boleh minus)"
                          >
                            <span>💸</span>
                            <span>{saldoDompet > 0 ? 'Tarik Gaji' : 'Tarik / Bon'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedPayrollSlip(draft)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-full text-xs font-bold transition shadow-xs btn-tactile"
                            title="Buka Rincian Presensi &amp; Slip Gaji"
                          >
                            <span>🔍</span>
                            <span>Slip</span>
                          </button>
                          
                          <button
                            type="button"
                            onClick={() => {
                              const waUrl = generateWhatsAppPayrollSlipLink({
                                telepon: draft.karyawan_telepon,
                                nama: draft.karyawan_nama || 'Staf',
                                role: formatKaryawanRole(draft.karyawan_role),
                                cabangNama: draft.cabang_nama || 'Cabang',
                                slipNo: draft.slip_no,
                                periodeLabel: payrollDateLabel,
                                gajiPokok: draft.gaji_pokok,
                                tunjangan: 0,
                                potonganKasbon: draft.potongan_kasbon,
                                potonganTabungan: 0,
                                totalTabungan: draft.total_tabungan_snapshot,
                                gajiBersih: draft.gaji_bersih,
                                totalHari: draft.total_kehadiran_hari,
                                tipeGaji: draft.tipe_gaji,
                                upahHarian: draft.upah_harian,
                              });
                              window.open(waUrl, '_blank');
                            }}
                            className="px-2.5 py-1 rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-white font-bold text-xs transition-colors inline-flex items-center space-x-1 shadow-xs btn-tactile"
                            title="Kirim Slip Gaji Resmi Langsung ke WhatsApp Staf"
                          >
                            <MessageCircle className="w-3.5 h-3.5 fill-white" />
                            <span>WA</span>
                          </button>

                          {kar && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedKaryawanForPlot(kar);
                                setTargetBranchIdForPlot(kar.cabang_id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-full text-xs font-bold transition shadow-2xs btn-tactile"
                              title="Ploting / Pindah Penempatan Cabang Staf"
                            >
                              <ArrowRightLeft className="w-3 h-3 text-emerald-700" />
                              <span>Ploting</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              if (kar) setSelectedKaryawanForSalaryEdit(kar);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-full text-xs font-bold transition shadow-2xs btn-tactile"
                            title="Ubah Tarif Upah Harian & Nomor Rekening / DANA"
                          >
                            <span>Edit Upah / Rek</span>
                          </button>

                          {draft.karyawan_role !== 'owner' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteKaryawan(draft.karyawan_id, draft.karyawan_nama || 'Karyawan')}
                              className="p-1.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                              title="Hapus Data Karyawan"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start space-x-2">
              <ShieldCheck className="w-5 h-5 text-accent-gold shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold block">Alur Praktis Gaji &amp; Simpanan Ala Bank:</span>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Pilih rentang tanggal <strong>Dari → Sampai</strong> untuk melihat hadir &amp; upah kotor, lalu potong kasbon otomatis. Saat klik <strong>💸 Transfer</strong>, jika nominal yang ditransfer lebih kecil dari <strong>Gaji Siap Transfer</strong>, sisanya otomatis menambah <strong>Saldo Simpanan</strong> staf dan bisa dicairkan kapan saja.
                </p>
              </div>
            </div>
          </div>
        )}

      </main>

      {/* MODALS */}
      {selectedCabangForFixedCost && (
        <EditFixedCostModal
          cabang={selectedCabangForFixedCost}
          onClose={() => setSelectedCabangForFixedCost(null)}
          onSuccess={async (updated) => {
            setSelectedCabangForFixedCost(null);
            await refreshAllData();
          }}
        />
      )}

      {(selectedCabangForEdit || isAddingNewCabang) && (
        <EditCabangModal
          cabang={selectedCabangForEdit}
          isNew={isAddingNewCabang}
          onClose={() => {
            setSelectedCabangForEdit(null);
            setIsAddingNewCabang(false);
          }}
          onSuccess={async (updated) => {
            setSelectedCabangForEdit(null);
            setIsAddingNewCabang(false);
            await refreshAllData();
          }}
        />
      )}

      {selectedExpenseForApproval && (
        <ApprovalActionModal
          item={selectedExpenseForApproval}
          onClose={() => setSelectedExpenseForApproval(null)}
          onSuccess={async () => {
            setSelectedExpenseForApproval(null);
            await refreshAllData();
          }}
        />
      )}

      {selectedKaryawanForSalaryEdit && (
        <EditSalaryModal
          karyawan={selectedKaryawanForSalaryEdit}
          onClose={() => setSelectedKaryawanForSalaryEdit(null)}
          onSuccess={async () => {
            setSelectedKaryawanForSalaryEdit(null);
            await refreshAllData();
          }}
        />
      )}

      {selectedKaryawanForTabungan && (
        <BukuTabunganModal
          karyawan={selectedKaryawanForTabungan}
          cabangNama={cabangList.find(c => isBranchMatch(c.id, selectedKaryawanForTabungan.cabang_id))?.nama}
          onClose={() => setSelectedKaryawanForTabungan(null)}
          onSuccess={async () => {
            await refreshAllData();
          }}
        />
      )}

      {/* Modal Ploting Cabang Karyawan */}
      {selectedKaryawanForPlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden">
            <div className="px-6 py-4 bg-emerald-50/80 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-brand-primary text-white flex items-center justify-center font-bold">
                  <ArrowRightLeft className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900">Ploting Penempatan Cabang</h4>
                  <p className="text-[11px] text-slate-500">Pindahkan lokasi cabang tugas karyawan</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedKaryawanForPlot(null)}
                className="w-7 h-7 rounded-full bg-slate-200 hover:bg-slate-300 text-slate-600 flex items-center justify-center transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 flex items-center space-x-3">
                <div className="w-10 h-10 rounded-full bg-brand-subtle text-brand-dark flex items-center justify-center font-extrabold text-sm">
                  {selectedKaryawanForPlot.nama.charAt(0)}
                </div>
                <div>
                  <h5 className="font-extrabold text-slate-900 text-sm">{selectedKaryawanForPlot.nama}</h5>
                  <p className="text-[11px] text-slate-500 capitalize">
                    {selectedKaryawanForPlot.role} • Cabang Saat Ini: <strong>{cabangList.find(c => isBranchMatch(c.id, selectedKaryawanForPlot.cabang_id))?.nama || 'Pusat'}</strong>
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-slate-700 block">
                  Pilih Cabang Penempatan Baru:
                </label>
                <select
                  value={targetBranchIdForPlot}
                  onChange={(e) => setTargetBranchIdForPlot(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:border-brand-primary"
                >
                  {cabangList.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.nama} ({c.kode}) - {c.alamat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-[11px] space-y-1">
                <p className="font-bold">Informasi Ploting:</p>
                <p>Setelah dipindahkan, presensi harian, upah kehadiran, dan shift kasir staf ini akan otomatis terhubung ke cabang tujuan.</p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end space-x-2">
              <button
                type="button"
                onClick={() => setSelectedKaryawanForPlot(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!targetBranchIdForPlot) return;
                  try {
                    await db.assignKaryawanCabang(selectedKaryawanForPlot.id, targetBranchIdForPlot);
                    await refreshAllData();
                    const targetBranchName = cabangList.find(c => c.id === targetBranchIdForPlot)?.nama;
                    alert(`Berhasil memploting ${selectedKaryawanForPlot.nama} ke ${targetBranchName}!`);
                    setSelectedKaryawanForPlot(null);
                  } catch (err: any) {
                    alert(`Gagal memploting staf ke server: ${err?.message || 'Cek koneksi internet'}`);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-brand-primary hover:bg-brand-dark text-white font-extrabold text-xs shadow-md shadow-brand-dark/20 btn-tactile transition-all"
              >
                Simpan Penempatan
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedPayrollSlip && (
        <PayrollSlipModal
          payroll={selectedPayrollSlip}
          absensiList={absensiList}
          expenseList={expenseList}
          onClose={() => setSelectedPayrollSlip(null)}
          onSuccess={async () => {
            await refreshAllData();
          }}
        />
      )}

      {selectedPayrollForPayout && (
        <PayoutSalaryModal
          payroll={selectedPayrollForPayout}
          onClose={() => setSelectedPayrollForPayout(null)}
          onSuccess={async () => {
            setSelectedPayrollForPayout(null);
            await refreshAllData();
          }}
        />
      )}

      {showPayrollReportModal && (
        <PayrollRecapReportModal
          payrolls={calculatedPayrollDrafts}
          month={payrollMonth}
          year={payrollYear}
          periodeLabel={payrollDateLabel}
          cabangLabel={payrollBranchFilter === 'all' ? 'Seluruh 10 Cabang' : (cabangList.find(c => c.id === payrollBranchFilter)?.nama || 'Cabang')}
          onClose={() => setShowPayrollReportModal(false)}
        />
      )}

      {showApprovalReportModal && (
        <ApprovalRecapReportModal
          expenses={filteredApprovalExpenses}
          periodeLabel={approvalDateMode === 'selected' ? `Tanggal ${approvalDateFilter}` : 'Seluruh Riwayat Tanggal'}
          cabangLabel={approvalCabangFilter === 'all' ? 'Seluruh 10 Cabang' : (cabangList.find(c => c.id === approvalCabangFilter)?.nama || 'Cabang')}
          statusLabel={
            approvalStatusFilter === 'all' ? 'Semua Status' :
            approvalStatusFilter === 'approved' ? 'Disetujui (Approved)' :
            approvalStatusFilter === 'pending' ? 'Menunggu (Pending)' : 'Ditolak (Rejected)'
          }
          onClose={() => setShowApprovalReportModal(false)}
        />
      )}

      {(selectedMenuForEdit || isAddingNewMenu) && (
        <EditMenuModal
          menu={selectedMenuForEdit}
          isNew={isAddingNewMenu}
          cabangList={cabangList}
          existingMenus={menuList}
          defaultCabangId={selectedMenuCabangFilter !== 'all' ? selectedMenuCabangFilter : undefined}
          onClose={() => {
            setSelectedMenuForEdit(null);
            setIsAddingNewMenu(false);
          }}
          onSuccess={async () => {
            setSelectedMenuForEdit(null);
            setIsAddingNewMenu(false);
            await refreshAllData();
          }}
        />
      )}

      {showCreateExpenseModal && (
        <CreateExpenseModal
          cabangList={cabangList}
          karyawanList={karyawanList}
          defaultCabangId={approvalCabangFilter !== 'all' ? approvalCabangFilter : (selectedCabangId !== 'all' ? selectedCabangId : undefined)}
          onClose={() => setShowCreateExpenseModal(false)}
          onSuccess={async () => {
            setShowCreateExpenseModal(false);
            await refreshAllData();
          }}
        />
      )}

      {showCreateKaryawanModal && (
        <CreateKaryawanModal
          cabangList={cabangList}
          defaultCabangId={payrollBranchFilter !== 'all' ? payrollBranchFilter : (selectedCabangId !== 'all' ? selectedCabangId : undefined)}
          onClose={() => setShowCreateKaryawanModal(false)}
          onSuccess={async () => {
            setShowCreateKaryawanModal(false);
            await refreshAllData();
          }}
        />
      )}

      {showDailyReportModal && (
        <DailyBranchReportModal
          cabangList={cabangList}
          karyawanList={karyawanList}
          transaksiList={transaksiList}
          expenseList={expenseList}
          shifts={shiftList}
          rekapHarianList={rekapHarianList}
          defaultCabangId={selectedCabangId !== 'all' ? selectedCabangId : undefined}
          defaultDate={selectedBossSummaryDate}
          onClose={() => setShowDailyReportModal(false)}
        />
      )}

      {selectedShiftForMutasi && (
        <ShiftMutasiModal
          shift={selectedShiftForMutasi}
          cabang={cabangList.find(c => isBranchMatch(c.id, selectedShiftForMutasi.cabang_id))}
          transaksiList={transaksiList}
          expenseList={expenseList}
          onClose={() => setSelectedShiftForMutasi(null)}
        />
      )}

    </div>
  );
}
