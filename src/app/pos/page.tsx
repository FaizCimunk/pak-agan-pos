'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import PosHeader from '@/components/PosHeader';
import PosTouchGrid from '@/components/PosTouchGrid';
import PosCartDrawer, { getCartItemUnitPrice } from '@/components/PosCartDrawer';
import PaymentModal from '@/components/PaymentModal';
import ShiftOpenModal from '@/components/ShiftOpenModal';
import ShiftCloseModal from '@/components/ShiftCloseModal';
import ReceiptModal from '@/components/ReceiptModal';
import ExpenseRequestModal from '@/components/ExpenseRequestModal';
import DeviceSetupModal from '@/components/DeviceSetupModal';
import BranchAttendanceModal from '@/components/BranchAttendanceModal';
import DailyBranchReportModal from '@/components/DailyBranchReportModal';
import DailyMaterialStockModal from '@/components/DailyMaterialStockModal';
import KitchenTicketModal from '@/components/KitchenTicketModal';
import OpenBillsModal from '@/components/OpenBillsModal';
import RecentReceiptsModal from '@/components/RecentReceiptsModal';

import { 
  Cabang, 
  MenuItem, 
  KategoriMenu, 
  Karyawan, 
  Shift, 
  CartItem, 
  Transaksi, 
  PengeluaranKasbon,
  PaymentMethod 
} from '@/lib/types';
import {
  db,
  generateUUID,
  getBranchUuid,
  isBranchMatch,
  isStandaloneOfflineMode,
  hasSessionPulled,
  markSessionPulled,
  canRunManualSync,
  recordManualSync,
} from '@/lib/db';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { printerService, getItemKitchenStation } from '@/lib/printer';
import { generateInvoiceNumber, formatRupiah, getTodayDateString, toWibDateString, toWibBusinessDateString, getWibDayWindowQueryRange } from '@/lib/utils';
import { Lock, ShoppingBag, ArrowRight, X } from 'lucide-react';

const DEVICE_LOCK_KEY = 'pakagan_device_cabang_id';

export default function PosPage() {
  const [cabangList, setCabangList] = useState<Cabang[]>([]);
  const [currentCabang, setCurrentCabang] = useState<Cabang | null>(null);
  const [menuList, setMenuList] = useState<MenuItem[]>([]);
  const [kategoriList, setKategoriList] = useState<KategoriMenu[]>([]);
  const [karyawanList, setKaryawanList] = useState<Karyawan[]>([]);
  const [activeShift, setActiveShift] = useState<Shift | null>(null);

  // Cart & Order State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState<string>('Pelanggan Walk-in');
  const [penanda, setPenanda] = useState<string>('No. 01');
  const [isMobileCartOpen, setIsMobileCartOpen] = useState<boolean>(false);

  // Open Bills (Bayar Nanti) State
  const [openBills, setOpenBills] = useState<Transaksi[]>([]);
  const [selectedBillForPayment, setSelectedBillForPayment] = useState<Transaksi | null>(null);
  const [editingBill, setEditingBill] = useState<Transaksi | null>(null);

  // Modals
  const [isShiftOpenOpen, setIsShiftOpenOpen] = useState<boolean>(false);
  const [isShiftCloseOpen, setIsShiftCloseOpen] = useState<boolean>(false);
  const [closingShiftSnapshot, setClosingShiftSnapshot] = useState<Shift | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState<boolean>(false);
  const [isReceiptOpen, setIsReceiptOpen] = useState<boolean>(false);
  const [isKitchenModalOpen, setIsKitchenModalOpen] = useState<boolean>(false);
  const [isOpenBillsModalOpen, setIsOpenBillsModalOpen] = useState<boolean>(false);
  const [isRecentReceiptsOpen, setIsRecentReceiptsOpen] = useState<boolean>(false);
  const [isExpenseOpen, setIsExpenseOpen] = useState<boolean>(false);
  const [isAttendanceOpen, setIsAttendanceOpen] = useState<boolean>(false);
  const [isDeviceSetupOpen, setIsDeviceSetupOpen] = useState<boolean>(false);
  const [isDailyReportOpen, setIsDailyReportOpen] = useState<boolean>(false);
  const [isMaterialStockOpen, setIsMaterialStockOpen] = useState<boolean>(false);
  const [transaksiList, setTransaksiList] = useState<Transaksi[]>([]);
  const [expenseList, setExpenseList] = useState<PengeluaranKasbon[]>([]);
  const [lastTransaksi, setLastTransaksi] = useState<Transaksi | null>(null);
  const [lastAutoPrinted, setLastAutoPrinted] = useState<boolean>(false);
  const [kitchenTicketTrx, setKitchenTicketTrx] = useState<Transaksi | null>(null);
  const [orientationMode, setOrientationMode] = useState<'portrait' | 'landscape'>('portrait');
  const [orientationFeedback, setOrientationFeedback] = useState<string | null>(null);
  const [useDesktopSplitPane, setUseDesktopSplitPane] = useState<boolean>(false);
  const [isCompactLandscape, setIsCompactLandscape] = useState<boolean>(false);

  useEffect(() => {
    const checkScreenOrientation = () => {
      if (typeof window === 'undefined') return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Split pane samping kiri-kanan hanya dipakai di layar besar/desktop (>= 1024px dan tinggi >= 580px).
      // Di HP maupun tablet ringkas (baik potret maupun miring/landscape), tetap tampil penuh tanpa sidebar pinggir.
      setUseDesktopSplitPane(w >= 1024 && h >= 580);
      setIsCompactLandscape(w > h && h < 580);
    };

    checkScreenOrientation();
    window.addEventListener('resize', checkScreenOrientation);
    window.addEventListener('orientationchange', checkScreenOrientation);
    return () => {
      window.removeEventListener('resize', checkScreenOrientation);
      window.removeEventListener('orientationchange', checkScreenOrientation);
    };
  }, []);

  const isLandscapeLayout = isCompactLandscape || orientationMode === 'landscape';

  const router = useRouter();
  const currentCabangRef = useRef<Cabang | null>(null);
  currentCabangRef.current = currentCabang;
  const activeShiftRef = useRef<Shift | null>(null);
  activeShiftRef.current = activeShift;
  const hasPromptedInitialShiftRef = useRef<boolean>(false);
  const orientationModeRef = useRef<'portrait' | 'landscape'>('portrait');
  orientationModeRef.current = orientationMode;
  const orientationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isSyncingPosRef = useRef<boolean>(false);
  const queuedPosSyncRef = useRef<boolean>(false);
  const isSyncingSalesRef = useRef<boolean>(false);
  const posSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const posMenuTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showOrientationNotice = useCallback((msg: string) => {
    setOrientationFeedback(msg);
    if (orientationTimerRef.current) {
      clearTimeout(orientationTimerRef.current);
    }
    orientationTimerRef.current = setTimeout(() => {
      setOrientationFeedback(null);
    }, 3200);
  }, []);

  const applyOrientationLock = useCallback(async (target: 'portrait' | 'landscape', fromUserAction = false) => {
    if (typeof window === 'undefined') return;

    // Kirim perintah orientasi jika berjalan di dalam APK WebView wrapper
    try {
      const rnWebView = (window as unknown as { ReactNativeWebView?: { postMessage?: (msg: string) => void } }).ReactNativeWebView;
      rnWebView?.postMessage?.(JSON.stringify({ type: 'SET_ORIENTATION', orientation: target }));
    } catch {
      // Abaikan jika bukan ReactNativeWebView
    }

    // Best-effort fullscreen saat user menekan Putar ke Miring di browser Android agar Screen Orientation API diizinkan
    if (fromUserAction && target === 'landscape' && !document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen?.();
      } catch {
        // Browser biasa kadang menolak fullscreen; tetap lanjutkan attempt lock()
      }
    }

    try {
      const orient = window.screen?.orientation as (ScreenOrientation & { lock?: (orientation: string) => Promise<void> }) | undefined;
      if (orient && typeof orient.lock === 'function') {
        await orient.lock(target === 'landscape' ? 'landscape-primary' : 'portrait-primary');
        if (fromUserAction) {
          showOrientationNotice(
            target === 'landscape'
              ? 'Layar dikunci ke mode Miring (Landscape).'
              : 'Layar dikunci ke mode Tegak (Potret).'
          );
        }
        return;
      }
    } catch {
      if (fromUserAction) {
        showOrientationNotice(
          target === 'landscape'
            ? 'Mode tampilan diatur ke Miring (Jika browser menahan rotasi, miringkan tablet / aktifkan layar penuh).'
            : 'Mode tampilan diatur ke Potret (Jika browser menahan rotasi, tegakkan tablet / nonaktifkan rotasi otomatis OS).'
        );
      }
      return;
    }

    if (fromUserAction) {
      showOrientationNotice(
        target === 'landscape'
          ? 'Tampilan disesuaikan ke mode Miring (Landscape).'
          : 'Tampilan disesuaikan ke mode Tegak (Potret).'
      );
    }
  }, [showOrientationNotice]);

  useEffect(() => {
    // Kunci awal ke Potret saat kasir dibuka; retry saat interaksi pertama jika browser butuh gesture
    void applyOrientationLock('portrait', false);
    const retryInitialPortrait = () => {
      if (orientationModeRef.current === 'portrait') {
        void applyOrientationLock('portrait', false);
      }
    };
    window.addEventListener('pointerdown', retryInitialPortrait, { once: true });
    return () => {
      window.removeEventListener('pointerdown', retryInitialPortrait);
      if (orientationTimerRef.current) clearTimeout(orientationTimerRef.current);
    };
  }, [applyOrientationLock]);

  const handleToggleOrientation = useCallback(() => {
    const nextMode: 'portrait' | 'landscape' = orientationModeRef.current === 'portrait' ? 'landscape' : 'portrait';
    setOrientationMode(nextMode);
    void applyOrientationLock(nextMode, true);
  }, [applyOrientationLock]);

  const getBranchTransactionStartIso = useCallback((): string => {
    const dayRange = getWibDayWindowQueryRange(getTodayDateString(), 2, 1);
    const activeOpen = activeShiftRef.current?.waktu_buka;
    if (activeOpen) {
      const openMs = new Date(activeOpen).getTime();
      const rangeStartMs = new Date(dayRange.startIso).getTime();
      if (!isNaN(openMs) && openMs - 3600_000 < rangeStartMs) {
        return new Date(openMs - 3600_000).toISOString();
      }
    }
    return dayRange.startIso;
  }, []);

  const syncPosState = useCallback(async (promptShiftIfMissing = false, forceCloud = false) => {
    if (isSyncingPosRef.current) {
      queuedPosSyncRef.current = true;
      return;
    }
    isSyncingPosRef.current = true;
    try {
      let loggedUser: any = null;
      if (typeof window !== 'undefined') {
        try {
          const rawUser = localStorage.getItem('pakagan_user') || sessionStorage.getItem('pakagan_user');
          if (rawUser) loggedUser = JSON.parse(rawUser);
        } catch {}
      }

      const sessionBranchId =
        loggedUser?.role === 'kasir' && loggedUser?.cabang_id ? String(loggedUser.cabang_id) : null;
      const lockedCabangId = typeof window !== 'undefined' ? localStorage.getItem(DEVICE_LOCK_KEY) : null;
      const preferredCabangId =
        sessionBranchId ||
        currentCabangRef.current?.id ||
        lockedCabangId ||
        undefined;
      const sessionScope = `pos_${preferredCabangId || 'default'}`;
      const offlineOnly = !forceCloud && hasSessionPulled(sessionScope);
      const startIso = getBranchTransactionStartIso();

      const [cabangs, menus, kategories, allKars, trxs, exps] = await Promise.all([
        db.getCabangList({ offlineOnly }),
        db.getMenuList({ offlineOnly, cabangId: preferredCabangId }),
        db.getKategoriList({ offlineOnly }),
        db.getAllKaryawan({ offlineOnly, cabangId: preferredCabangId }),
        // Struk per nota selalu dibaca dari memori lokal HP (0 tarikan transaksi dari D1!)
        db.getTransaksiList(preferredCabangId, { startIso, offlineOnly: true }),
        db.getPengeluaranList(preferredCabangId, { offlineOnly }),
      ]);

      setCabangList(cabangs);
      setMenuList(menus);
      setKategoriList(kategories);
      setExpenseList(exps);

      // Jangan biarkan user tanpa sesi & tanpa device-lock nyasar otomatis ke Cabang 1
      if (typeof window !== 'undefined') {
        const isSession = sessionStorage.getItem('pakagan_kasir_session') || localStorage.getItem('pakagan_kasir_session');
        const isOwner = sessionStorage.getItem('pakagan_owner_authenticated');
        if (!loggedUser && !isSession && !isOwner && !lockedCabangId) {
          window.location.replace('/');
          return;
        }
      }

      const targetCabang =
        (sessionBranchId ? cabangs.find(c => isBranchMatch(c.id, sessionBranchId)) : null) ||
        cabangs.find(c => isBranchMatch(c.id, currentCabangRef.current?.id || lockedCabangId)) ||
        cabangs[0] ||
        null;

      const scopedTrxs = targetCabang
        ? trxs.filter(t => isBranchMatch(t.cabang_id, targetCabang.id))
        : trxs;
      setTransaksiList(scopedTrxs);

      if (targetCabang && typeof window !== 'undefined') {
        if (!lockedCabangId || (sessionBranchId && !isBranchMatch(lockedCabangId, targetCabang.id))) {
          localStorage.setItem(DEVICE_LOCK_KEY, targetCabang.id);
        }
      }

      if (typeof window !== 'undefined') {
        const isSession = sessionStorage.getItem('pakagan_kasir_session');
        const isOwner = sessionStorage.getItem('pakagan_owner_authenticated');
        const isUser = sessionStorage.getItem('pakagan_user');
        if (!isSession && !isOwner && !isUser && targetCabang) {
          sessionStorage.setItem('pakagan_kasir_session', targetCabang.kasir_username || targetCabang.nama || 'Kasir Cabang');
        }
      }

      // CEK GEMBOK KEAMANAN CABANG
      if (targetCabang && targetCabang.is_kasir_locked) {
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem('pakagan_kasir_session');
          sessionStorage.removeItem('pakagan_user');
        }
        alert(`AKSES DITOLAK:\nAkses tablet kasir "${targetCabang.nama}" sedang DIGEMBOK / DINONAKTIFKAN oleh Admin Pusat (Pak Agan)! Hubungi Owner untuk membuka gembok.`);
        window.location.replace('/');
        return;
      }

      setCurrentCabang(targetCabang);

      if (targetCabang) {
        const kars = allKars.filter(k => isBranchMatch(k.cabang_id, targetCabang!.id) && k.is_active);
        setKaryawanList(kars);

        const [shift, bills] = await Promise.all([
          db.getActiveShift(targetCabang.id, { transactions: scopedTrxs, expenses: exps, offlineOnly }),
          db.getOpenBills(targetCabang.id),
        ]);
        setActiveShift(shift);
        setOpenBills(bills);

        if (!offlineOnly && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          markSessionPulled(`pos_${targetCabang.id}`);
          markSessionPulled(sessionScope);
        }

        if (promptShiftIfMissing && !shift && !hasPromptedInitialShiftRef.current) {
          hasPromptedInitialShiftRef.current = true;
          setIsShiftOpenOpen(true);
        }
      }
    } catch (err) {
      console.error('Error syncing POS data:', err);
    } finally {
      isSyncingPosRef.current = false;
      if (queuedPosSyncRef.current) {
        queuedPosSyncRef.current = false;
        syncPosState(false, false);
      }
    }
  }, [getBranchTransactionStartIso]);

  // Baca ulang state penjualan lokal HP kasir (0 query D1!) saat transaksi/open bill/pengeluaran berubah di perangkat
  const syncPosSalesOnly = useCallback(async () => {
    const branchId =
      currentCabangRef.current?.id ||
      (typeof window !== 'undefined' ? localStorage.getItem(DEVICE_LOCK_KEY) : null);
    if (!branchId) {
      await syncPosState(false, false);
      return;
    }
    if (isSyncingSalesRef.current || isSyncingPosRef.current) return;
    isSyncingSalesRef.current = true;
    try {
      const startIso = getBranchTransactionStartIso();
      const [trxs, exps, bills] = await Promise.all([
        db.getTransaksiList(branchId, { startIso, offlineOnly: true }),
        db.getPengeluaranList(branchId, { offlineOnly: true }),
        db.getOpenBills(branchId),
      ]);
      setTransaksiList(trxs);
      setExpenseList(exps);
      setOpenBills(bills);

      const shift = await db.getActiveShift(branchId, { transactions: trxs, expenses: exps, offlineOnly: true });
      setActiveShift(shift);
    } catch (err) {
      console.warn('syncPosSalesOnly error:', err);
    } finally {
      isSyncingSalesRef.current = false;
    }
  }, [getBranchTransactionStartIso, syncPosState]);

  const syncMenuOnly = useCallback(async (forceCloud = false) => {
    try {
      const branchId = currentCabangRef.current?.id;
      const offlineOnly = !forceCloud && (typeof navigator !== 'undefined' && navigator.onLine === false);
      const [menus, kategories] = await Promise.all([
        db.getMenuList({ offlineOnly, cabangId: branchId }),
        db.getKategoriList({ offlineOnly }),
      ]);
      setMenuList(menus);
      setKategoriList(kategories);
    } catch (err) {
      console.warn('syncMenuOnly error:', err);
    }
  }, []);

  const handleManualSyncPos = useCallback(async () => {
    if (isStandaloneOfflineMode()) {
      await syncPosSalesOnly();
      return;
    }
    const branchKey = currentCabangRef.current?.id || 'default';
    const scope = `pos_sync_${branchKey}`;
    const gate = canRunManualSync(scope, 15000);
    if (!gate.allowed) {
      alert(`Data baru saja disinkronkan. Tunggu ${gate.remainingSeconds} detik lagi sebelum sinkron ulang (hemat kuota D1).`);
      return;
    }
    recordManualSync(scope);
    await db.syncAllOfflineQueues();
    await syncPosState(false, true);
  }, [syncPosSalesOnly, syncPosState]);

  // Initial Load & Device Binding
  const loadData = useCallback(async () => {
    await syncPosState(true);
  }, [syncPosState]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Sinkronisasi hemat kuota (non-realtime): pakai event lokal perangkat + flush otomatis saat online/Tutup Shift
  useEffect(() => {
    const scheduleSalesSync = () => {
      if (posSyncTimerRef.current) clearTimeout(posSyncTimerRef.current);
      posSyncTimerRef.current = setTimeout(() => {
        syncPosSalesOnly();
      }, 800);
    };

    const handleStorageUpdate = () => scheduleSalesSync();
    window.addEventListener('pak_agan_db_updated', handleStorageUpdate);
    window.addEventListener('pak_agan_open_bills_updated', handleStorageUpdate);
    window.addEventListener('storage', handleStorageUpdate);

    const handleOnline = async () => {
      if (isStandaloneOfflineMode()) return;
      try {
        const res = await db.syncAllOfflineQueues();
        if (res.syncedCount > 0) {
          console.log(`[POS] Tersinkronisasi ${res.syncedCount} antrean buka/tutup shift & belanja ke Cloud.`);
          scheduleSalesSync();
        }
      } catch (err) {
        console.warn('Gagal sinkronisasi antrean offline:', err);
      }
    };

    const handleVisibilityResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && navigator.onLine) {
        void handleOnline();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityResume);
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      handleOnline();
    }

    return () => {
      if (posSyncTimerRef.current) clearTimeout(posSyncTimerRef.current);
      if (posMenuTimerRef.current) clearTimeout(posMenuTimerRef.current);
      window.removeEventListener('pak_agan_db_updated', handleStorageUpdate);
      window.removeEventListener('pak_agan_open_bills_updated', handleStorageUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityResume);
    };
  }, [currentCabang?.id, syncPosSalesOnly]);

  // Lock Device to a specific Cabang (akun kasir cabang tidak boleh lompat ke cabang lain)
  const handleLockDevice = async (cabangId: string) => {
    if (typeof window !== 'undefined') {
      try {
        const rawUser = localStorage.getItem('pakagan_user') || sessionStorage.getItem('pakagan_user');
        const u = rawUser ? JSON.parse(rawUser) : null;
        if (u?.role === 'kasir' && u?.cabang_id && !isBranchMatch(cabangId, u.cabang_id)) {
          alert('Akun kasir terkunci pada cabangnya sendiri dan tidak dapat berpindah ke cabang lain. Gunakan akun Owner untuk memindah cabang perangkat.');
          return;
        }
      } catch {}
    }
    const target = cabangList.find(c => isBranchMatch(c.id, cabangId)) || null;
    if (target?.is_kasir_locked) {
      alert(`Cabang "${target.nama}" saat ini sedang DIGEMBOK oleh Admin Pusat dan tidak dapat diaktifkan.`);
      return;
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem(DEVICE_LOCK_KEY, cabangId);
    }
    setCurrentCabang(target);
    if (target) {
      const shift = await db.getActiveShift(target.id);
      setActiveShift(shift);
      const kars = await db.getKaryawanByCabang(target.id);
      setKaryawanList(kars);
    }
    setCart([]);
    setIsDeviceSetupOpen(false);
  };

  // Cart Management
  const handleAddToCart = (
    item: MenuItem, 
    temp?: 'panas' | 'dingin', 
    customHarga?: number, 
    varianNama?: string,
    customHpp?: number
  ) => {
    const isDrink = getItemKitchenStation(item) === 'wedang';
    const finalTemp = isDrink ? (temp || (item.suhu_mode === 'khusus_es' ? 'dingin' : 'panas')) : undefined;
    const finalUnitPrice = customHarga || (finalTemp === 'dingin' && item.harga_es ? item.harga_es : item.harga);

    // Hitung HPP akurat untuk variasi porsi, es/panas, maupun porsi standar
    let finalUnitHpp = customHpp;
    if (finalUnitHpp === undefined || finalUnitHpp <= 0) {
      if (finalTemp === 'dingin' && item.hpp_es) {
        finalUnitHpp = item.hpp_es;
      } else if (item.has_variasi_harga && varianNama) {
        if (item.varian_nama_2 && varianNama.toLowerCase() === item.varian_nama_2.toLowerCase()) {
          finalUnitHpp = item.varian_hpp_2 || item.hpp;
        } else if (item.varian_nama_1 && varianNama.toLowerCase() === item.varian_nama_1.toLowerCase()) {
          finalUnitHpp = item.varian_hpp_1 || item.hpp;
        }
      } else {
        finalUnitHpp = item.hpp;
      }
    }

    setCart(prev => {
      const existingIndex = prev.findIndex(ci => 
        ci.menu.id === item.id && 
        ci.temperature === finalTemp && 
        ci.varian_nama === varianNama &&
        getCartItemUnitPrice(ci) === finalUnitPrice &&
        !ci.catatan
      );

      if (existingIndex !== -1) {
        const next = [...prev];
        next[existingIndex] = { ...next[existingIndex], qty: next[existingIndex].qty + 1 };
        return next;
      }

      return [...prev, { 
        menu: item, 
        qty: 1, 
        catatan: '',
        temperature: finalTemp,
        custom_harga: finalUnitPrice,
        custom_hpp: finalUnitHpp,
        varian_nama: varianNama,
      }];
    });
  };

  const handleUpdateQty = (itemIndex: number, delta: number) => {
    setCart(prev => {
      if (itemIndex < 0 || itemIndex >= prev.length) return prev;
      const target = prev[itemIndex];
      const nextQty = target.qty + delta;
      if (nextQty <= 0) {
        return prev.filter((_, i) => i !== itemIndex);
      }
      const next = [...prev];
      next[itemIndex] = { ...target, qty: nextQty };
      return next;
    });
  };

  const handleUpdateNotes = (itemIndex: number, notes: string) => {
    setCart(prev => {
      if (itemIndex < 0 || itemIndex >= prev.length) return prev;
      const next = [...prev];
      next[itemIndex] = { ...next[itemIndex], catatan: notes };
      return next;
    });
  };

  const handleToggleTemperature = (itemIndex: number) => {
    setCart(prev => {
      if (itemIndex < 0 || itemIndex >= prev.length) return prev;
      const target = prev[itemIndex];
      const isDrink = getItemKitchenStation(target.menu) === 'wedang';
      if (!isDrink) return prev;

      const nextTemp: 'panas' | 'dingin' = target.temperature === 'dingin' ? 'panas' : 'dingin';
      const nextPrice = nextTemp === 'dingin' && target.menu.harga_es ? target.menu.harga_es : target.menu.harga;
      const nextHpp = nextTemp === 'dingin' && target.menu.hpp_es ? target.menu.hpp_es : target.menu.hpp;

      const next = [...prev];
      next[itemIndex] = { 
        ...target, 
        temperature: nextTemp,
        custom_harga: nextPrice,
        custom_hpp: nextHpp,
      };
      return next;
    });
  };

  const handleRemoveItem = (itemIndex: number) => {
    setCart(prev => prev.filter((_, i) => i !== itemIndex));
  };

  const handleClearCart = () => {
    setCart([]);
    setEditingBill(null);
  };

  // Checkout & Payment
  const handleCheckoutClick = () => {
    if (!activeShift) {
      setIsShiftOpenOpen(true);
      return;
    }
    if (editingBill) {
      const subtotal = cart.reduce((acc, it) => acc + getCartItemUnitPrice(it) * it.qty, 0);
      const updatedEditingBill: Transaksi = {
        ...editingBill,
        penanda: penanda.trim() || editingBill.penanda || 'No. 01',
        meja: penanda.trim() || editingBill.meja || 'No. 01',
        subtotal,
        total: subtotal,
        items: cart.map(it => {
          const unitPrice = getCartItemUnitPrice(it);
          let unitHpp = it.custom_hpp;
          if (unitHpp === undefined || unitHpp <= 0) {
            if (it.temperature === 'dingin' && it.menu.hpp_es) {
              unitHpp = it.menu.hpp_es;
            } else if (it.menu.has_variasi_harga && it.varian_nama) {
              if (it.menu.varian_nama_2 && it.varian_nama.toLowerCase() === it.menu.varian_nama_2.toLowerCase()) {
                unitHpp = it.menu.varian_hpp_2 || it.menu.hpp;
              } else if (it.menu.varian_nama_1 && it.varian_nama.toLowerCase() === it.menu.varian_nama_1.toLowerCase()) {
                unitHpp = it.menu.varian_hpp_1 || it.menu.hpp;
              }
            } else {
              unitHpp = it.menu.hpp;
            }
          }
          const finalHpp = unitHpp !== undefined && unitHpp > 0 ? unitHpp : undefined;
          return {
            menu_id: it.menu.id,
            nama_menu: it.menu.nama,
            harga: unitPrice,
            hpp: finalHpp,
            qty: it.qty,
            subtotal: unitPrice * it.qty,
            subtotal_hpp: finalHpp ? finalHpp * it.qty : undefined,
            catatan: it.catatan,
            temperature: it.temperature,
            varian_nama: it.varian_nama,
          };
        }),
      };
      setSelectedBillForPayment(updatedEditingBill);
      setIsPaymentOpen(true);
      return;
    }
    setSelectedBillForPayment(null);
    setIsPaymentOpen(true);
  };

  // Simpan Pesanan Penanda (Bayar Nanti) & Buka Tiket Dapur 3 Ruangan
  const handleSaveOpenBill = async () => {
    if (!currentCabang) return;
    if (cart.length === 0) {
      alert('Pilih menu terlebih dahulu ke dalam keranjang.');
      return;
    }
    if (!activeShift) {
      alert('Silakan buka shift kasir terlebih dahulu untuk mencatat pesanan.');
      setIsShiftOpenOpen(true);
      return;
    }

    const subtotal = cart.reduce((acc, it) => acc + getCartItemUnitPrice(it) * it.qty, 0);
    const total = subtotal;
    const finalPenanda = penanda.trim() || 'No. 01';
    const finalCustomer = customerName.trim() || finalPenanda;

    const openTrx: Transaksi = {
      id: editingBill?.id || generateUUID(),
      invoice_no: editingBill?.invoice_no || generateInvoiceNumber(currentCabang.kode),
      cabang_id: currentCabang.id,
      cabang_nama: currentCabang.nama,
      shift_id: activeShift?.id,
      karyawan_id: activeShift?.karyawan_id,
      karyawan_nama: activeShift?.karyawan_nama,
      penanda: finalPenanda,
      meja: finalPenanda,
      nama_pelanggan: finalCustomer,
      waktu: editingBill?.waktu || new Date().toISOString(),
      subtotal,
      diskon: 0,
      total,
      metode_bayar: 'tunai',
      bayar: 0,
      kembali: 0,
      status: 'pending_payment',
      is_offline_synced: false,
      items: cart.map(it => {
        const unitPrice = getCartItemUnitPrice(it);
        let unitHpp = it.custom_hpp;
        if (unitHpp === undefined || unitHpp <= 0) {
          if (it.temperature === 'dingin' && it.menu.hpp_es) {
            unitHpp = it.menu.hpp_es;
          } else if (it.menu.has_variasi_harga && it.varian_nama) {
            if (it.menu.varian_nama_2 && it.varian_nama.toLowerCase() === it.menu.varian_nama_2.toLowerCase()) {
              unitHpp = it.menu.varian_hpp_2 || it.menu.hpp;
            } else if (it.menu.varian_nama_1 && it.varian_nama.toLowerCase() === it.menu.varian_nama_1.toLowerCase()) {
              unitHpp = it.menu.varian_hpp_1 || it.menu.hpp;
            }
          } else {
            unitHpp = it.menu.hpp;
          }
        }
        const finalHpp = unitHpp !== undefined && unitHpp > 0 ? unitHpp : undefined;
        return {
          menu_id: it.menu.id,
          nama_menu: it.menu.nama,
          harga: unitPrice,
          hpp: finalHpp,
          qty: it.qty,
          subtotal: unitPrice * it.qty,
          subtotal_hpp: finalHpp ? finalHpp * it.qty : undefined,
          catatan: it.catatan,
          temperature: it.temperature,
          varian_nama: it.varian_nama,
        };
      }),
    };

    await db.saveOpenBill(openTrx);
    const updatedBills = await db.getOpenBills(currentCabang.id);
    setOpenBills(updatedBills);

    // Reset keranjang untuk transaksi berikutnya
    setEditingBill(null);
    setCart([]);
    setCustomerName('Pelanggan Walk-in');
    setPenanda('No. 01');

    // Buka otomatis tiket dapur terpadu (1 struk lengkap: Serabi, Wedang, Makanan)
    setKitchenTicketTrx(openTrx);
    setIsKitchenModalOpen(true);
  };

  const handleEditOpenBill = (bill: Transaksi, openCartSheet: boolean = false) => {
    setEditingBill(bill);
    setPenanda(bill.penanda || bill.meja || 'No. 01');
    setCustomerName(bill.nama_pelanggan || 'Pelanggan Walk-in');

    const reconstructedCart: CartItem[] = bill.items.map(it => {
      const matched = menuList.find(m => m.id === it.menu_id);
      const menuItem: MenuItem = matched || {
        id: it.menu_id,
        nama: it.nama_menu,
        kode: '',
        kategori_id: 'kat-wg',
        kategori_nama: 'Minuman / Menu',
        harga: it.harga,
        hpp: it.hpp || 0,
        deskripsi: '',
        gambar: '',
        is_favorite: false,
        is_active: true,
      };
      return {
        menu: menuItem,
        qty: it.qty,
        catatan: it.catatan || '',
        temperature: it.temperature,
        custom_harga: it.harga,
        custom_hpp: it.hpp,
        varian_nama: it.varian_nama,
      };
    });

    setCart(reconstructedCart);
    setIsOpenBillsModalOpen(false);
    setIsMobileCartOpen(openCartSheet);
  };

  const handleStartPayOpenBill = (bill: Transaksi) => {
    setSelectedBillForPayment(bill);
    setIsOpenBillsModalOpen(false);
    setIsPaymentOpen(true);
  };

  const handlePrintOpenBillKitchenTicket = (bill: Transaksi) => {
    setKitchenTicketTrx(bill);
    setIsKitchenModalOpen(true);
  };

  const handleCancelOpenBill = async (billId: string) => {
    await db.cancelOpenBill(billId);
    if (currentCabang) {
      const updated = await db.getOpenBills(currentCabang.id);
      setOpenBills(updated);
    }
  };

  const handlePaymentSuccess = async (
    method: PaymentMethod,
    bayar: number,
    kembali: number,
    autoPrint: boolean
  ) => {
    if (!currentCabang) return;

    let savedTrx: Transaksi;

    if (selectedBillForPayment) {
      // Pelunasan Pesanan Meja / Penanda (Bayar Nanti)
      if (editingBill && editingBill.id === selectedBillForPayment.id) {
        await db.saveOpenBill(selectedBillForPayment);
      }
      savedTrx = await db.payOpenBill(selectedBillForPayment.id, {
        metode_bayar: method,
        bayar,
        kembali,
        shift_id: activeShift?.id,
        karyawan_id: activeShift?.karyawan_id,
        karyawan_nama: activeShift?.karyawan_nama,
      });
      setSelectedBillForPayment(null);
      setEditingBill(null);
      setCart([]);
      const updatedBills = await db.getOpenBills(currentCabang.id);
      setOpenBills(updatedBills);
    } else {
      // Pembayaran Langsung dari Keranjang Kasir
      const subtotal = cart.reduce((acc, it) => acc + getCartItemUnitPrice(it) * it.qty, 0);
      const total = subtotal;
      const finalPenanda = penanda.trim() || 'No. 01';

      const newTrx: Transaksi = {
        id: generateUUID(),
        invoice_no: generateInvoiceNumber(currentCabang.kode),
        cabang_id: currentCabang.id,
        cabang_nama: currentCabang.nama,
        shift_id: activeShift?.id,
        karyawan_id: activeShift?.karyawan_id,
        karyawan_nama: activeShift?.karyawan_nama,
        penanda: finalPenanda,
        meja: finalPenanda,
        nama_pelanggan: customerName.trim() || 'Pelanggan Walk-in',
        waktu: new Date().toISOString(),
        subtotal,
        diskon: 0,
        total,
        metode_bayar: method,
        bayar,
        kembali,
        status: 'completed',
        is_offline_synced: navigator.onLine,
        items: cart.map(it => {
          const unitPrice = getCartItemUnitPrice(it);
          let unitHpp = it.custom_hpp;
          if (unitHpp === undefined || unitHpp <= 0) {
            if (it.temperature === 'dingin' && it.menu.hpp_es) {
              unitHpp = it.menu.hpp_es;
            } else if (it.menu.has_variasi_harga && it.varian_nama) {
              if (it.menu.varian_nama_2 && it.varian_nama.toLowerCase() === it.menu.varian_nama_2.toLowerCase()) {
                unitHpp = it.menu.varian_hpp_2 || it.menu.hpp;
              } else if (it.menu.varian_nama_1 && it.varian_nama.toLowerCase() === it.menu.varian_nama_1.toLowerCase()) {
                unitHpp = it.menu.varian_hpp_1 || it.menu.hpp;
              }
            } else {
              unitHpp = it.menu.hpp;
            }
          }
          const finalHpp = unitHpp !== undefined && unitHpp > 0 ? unitHpp : undefined;
          return {
            menu_id: it.menu.id,
            nama_menu: it.menu.nama,
            harga: unitPrice,
            hpp: finalHpp,
            qty: it.qty,
            subtotal: unitPrice * it.qty,
            subtotal_hpp: finalHpp ? finalHpp * it.qty : undefined,
            catatan: it.catatan,
            temperature: it.temperature,
            varian_nama: it.varian_nama,
          };
        }),
      };

      savedTrx = await db.createTransaksi(newTrx);
      setCart([]);
      setCustomerName('Pelanggan Walk-in');
      setPenanda('No. 01');
      setEditingBill(null);
    }

    setTransaksiList(prev => [
      savedTrx,
      ...prev.filter(t => t.id !== savedTrx.id && isBranchMatch(t.cabang_id, currentCabang.id)),
    ]);

    if (activeShift) {
      const refreshed = await db.calculateShiftBalance(activeShift);
      setActiveShift(refreshed);
    }

    let didAutoPrint = false;
    if (autoPrint) {
      const bytes = printerService.buildReceiptCommands(savedTrx, currentCabang);
      didAutoPrint = await printerService.printRaw(bytes);
    }

    setLastAutoPrinted(didAutoPrint);
    setLastTransaksi(savedTrx);
    setIsPaymentOpen(false);
    setIsReceiptOpen(true);
  };

  // Filter menu yang aktif dan dijual di cabang kasir saat ini (Wajib di atas early return agar urutan hooks konsisten)
  const branchMenuList = useMemo(() => {
    if (!currentCabang) return menuList.filter(m => m.is_active !== false);
    return menuList.filter(item => {
      if (item.is_active === false) return false;
      // Jika cabang_ids tidak diset atau kosong, menu dijual di seluruh cabang
      if (!item.cabang_ids || item.cabang_ids.length === 0 || item.cabang_ids.includes('all')) {
        return true;
      }
      return item.cabang_ids.some(id => isBranchMatch(id, currentCabang.id));
    });
  }, [menuList, currentCabang]);

  if (!currentCabang) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center space-y-2">
          <div className="text-3xl animate-spin">🌿</div>
          <div className="text-xs font-bold text-slate-500">Memuat Sesi Tablet Kasir...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[100dvh] overflow-hidden bg-fintech-bg select-none">
      {/* Dedicated Tablet POS Header (Clean, No Admin links) */}
      <PosHeader
        currentCabang={currentCabang}
        activeShift={activeShift}
        onOpenShiftClick={() => setIsShiftOpenOpen(true)}
        onCloseShiftClick={() => {
          setClosingShiftSnapshot(activeShift);
          setIsShiftCloseOpen(true);
        }}
        onExpenseClick={() => {
          if (!activeShift) {
            alert('Silakan buka shift kasir terlebih dahulu untuk mencatat belanja toko / kasbon.');
            setIsShiftOpenOpen(true);
            return;
          }
          setIsExpenseOpen(true);
        }}
        onAttendanceClick={() => setIsAttendanceOpen(true)}
        onMaterialStockClick={() => setIsMaterialStockOpen(true)}
        onDailyReportClick={() => setIsDailyReportOpen(true)}
        onDeviceSettingsClick={() => setIsDeviceSetupOpen(true)}
        onOpenBillsClick={() => setIsOpenBillsModalOpen(true)}
        openBillsCount={openBills.length}
        onRecentReceiptsClick={() => setIsRecentReceiptsOpen(true)}
        onSyncClick={handleManualSyncPos}
        orientationMode={orientationMode}
        onToggleOrientation={handleToggleOrientation}
        orientationFeedback={orientationFeedback}
      />

      {/* Main Dual-Pane POS Interface */}
      <main className={`pos-main-pane flex-1 flex overflow-hidden ${isLandscapeLayout ? 'p-1.5 sm:p-2 md:p-3 gap-2' : 'p-2.5 sm:p-3.5 md:p-4 gap-2.5 sm:gap-3.5 md:gap-4'} max-w-[1440px] mx-auto w-full`}>
        
        {/* Left Side: POS Touch Grid */}
        <section className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {editingBill && !useDesktopSplitPane && (
            <div className="mb-2 px-3 py-1.5 rounded-xl bg-amber-500 text-white shadow-md flex items-center justify-between gap-2 text-xs shrink-0 animate-fadeIn">
              <div className="min-w-0">
                <div className="font-black truncate flex items-center space-x-1.5">
                  <span>✏️</span>
                  <span className="truncate">Tambah Pesanan: {penanda || 'Belum Bayar'}</span>
                </div>
                <div className="text-[10px] text-amber-100 truncate">
                  Ketuk menu di bawah untuk menambah, lalu buka keranjang di bawah.
                </div>
              </div>
              <div className="flex items-center space-x-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(true)}
                  className="px-2.5 py-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-[11px] shadow-xs"
                >
                  Lihat ({cart.reduce((sum, it) => sum + it.qty, 0)})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingBill(null);
                    setCart([]);
                  }}
                  className="px-2 py-1 rounded-xl bg-white/20 hover:bg-white/30 text-white font-bold text-[10px]"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          <PosTouchGrid
            menuList={branchMenuList}
            kategoriList={kategoriList}
            onAddToCart={handleAddToCart}
            cart={cart}
            isLandscape={isLandscapeLayout}
            hasFloatingCartBar={!useDesktopSplitPane && cart.length > 0}
          />
        </section>

        {/* Right Side: Order Cart Drawer (Hanya muncul di Desktop / Tablet Lebar >= 1024px) */}
        {useDesktopSplitPane && (
          <aside className="flex w-80 xl:w-96 flex-col shrink-0 h-full min-h-0">
            <PosCartDrawer
              items={cart}
              customerName={customerName}
              onCustomerNameChange={setCustomerName}
              penanda={penanda}
              onPenandaChange={setPenanda}
              onUpdateQty={handleUpdateQty}
              onUpdateNotes={handleUpdateNotes}
              onToggleTemperature={handleToggleTemperature}
              onRemoveItem={handleRemoveItem}
              onClearCart={handleClearCart}
              onCheckout={handleCheckoutClick}
              onSaveOpenBill={handleSaveOpenBill}
              isShiftOpen={!!activeShift}
              isEditingOpenBill={!!editingBill}
              editingBillInvoice={editingBill?.invoice_no}
              onCancelEditOpenBill={() => {
                setEditingBill(null);
                setCart([]);
              }}
            />
          </aside>
        )}

      </main>

      {/* Floating Checkout Bar untuk HP & Layar Ringkas (Potret maupun Landscape) */}
      {!useDesktopSplitPane && cart.length > 0 && (
        <div className="fixed bottom-2.5 left-2.5 right-2.5 sm:left-4 sm:right-4 z-30 animate-fadeIn">
          <button
            onClick={() => setIsMobileCartOpen(true)}
            className="w-full max-w-2xl mx-auto p-2.5 sm:p-3 bg-gradient-to-r from-brand-dark via-emerald-800 to-emerald-950 text-white rounded-2xl shadow-2xl border border-emerald-500/40 flex items-center justify-between btn-tactile"
          >
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 rounded-xl bg-accent-gold text-white flex items-center justify-center font-extrabold text-sm shadow-sm">
                {cart.reduce((sum, it) => sum + it.qty, 0)}
              </div>
              <div className="text-left">
                <span className="text-[10px] text-emerald-200 uppercase font-bold tracking-wider block leading-none">
                  {editingBill ? `Edit ${penanda || 'Tagihan'}` : 'Total Pesanan'}
                </span>
                <span className="text-base font-mono font-extrabold tabular-nums tracking-tight">
                  {formatRupiah(cart.reduce((sum, it) => sum + (getCartItemUnitPrice(it) * it.qty), 0))}
                </span>
              </div>
            </div>

            <div className="flex items-center space-x-1.5 font-extrabold text-xs bg-white/15 px-3 py-1.5 rounded-xl border border-white/20 shadow-xs">
              <span>{editingBill ? 'Simpan / Bayar' : 'Buka Keranjang'}</span>
              <ArrowRight className="w-4 h-4" />
            </div>
          </button>
        </div>
      )}

      {/* Overlay Cart Sheet (Tengah rapi saat Portrait maupun Landscape) */}
      {!useDesktopSplitPane && isMobileCartOpen && (
        <div 
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm animate-fadeIn p-0 sm:p-3"
          onClick={() => setIsMobileCartOpen(false)}
        >
          <div 
            className="w-full max-w-md sm:max-w-xl h-[92dvh] sm:h-[92dvh] max-h-[760px] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col min-h-0"
            onClick={(e) => e.stopPropagation()}
          >
            <PosCartDrawer
              items={cart}
              customerName={customerName}
              onCustomerNameChange={setCustomerName}
              penanda={penanda}
              onPenandaChange={setPenanda}
              onUpdateQty={handleUpdateQty}
              onUpdateNotes={handleUpdateNotes}
              onToggleTemperature={handleToggleTemperature}
              onRemoveItem={handleRemoveItem}
              onClearCart={handleClearCart}
              onCheckout={() => {
                setIsMobileCartOpen(false);
                handleCheckoutClick();
              }}
              onSaveOpenBill={() => {
                setIsMobileCartOpen(false);
                handleSaveOpenBill();
              }}
              isShiftOpen={!!activeShift}
              isEditingOpenBill={!!editingBill}
              editingBillInvoice={editingBill?.invoice_no}
              onCancelEditOpenBill={() => {
                setEditingBill(null);
                setCart([]);
                setIsMobileCartOpen(false);
              }}
              onCloseMobile={() => setIsMobileCartOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Shift Guard Banner if shift is closed */}
      {!activeShift && !isShiftCloseOpen && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-96 z-30 p-4 bg-brand-dark/95 backdrop-blur-md text-white rounded-2xl shadow-2xl border border-brand-primary flex items-center justify-between animate-bounce">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-accent-gold text-white flex items-center justify-center font-bold">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-sm">Shift Belum Dibuka</div>
              <div className="text-[11px] text-emerald-200">Buka laci kasir untuk mulai transaksi</div>
            </div>
          </div>
          <button
            onClick={() => setIsShiftOpenOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-accent-gold hover:bg-amber-600 text-white font-extrabold text-xs shadow-md shadow-accent-gold/30 btn-tactile transition-all"
          >
            Buka Sekarang
          </button>
        </div>
      )}

      {/* MODALS */}
      {isShiftOpenOpen && (
        <ShiftOpenModal
          cabang={currentCabang}
          karyawanList={karyawanList}
          onClose={() => setIsShiftOpenOpen(false)}
          onSuccess={(shift) => {
            setActiveShift(shift);
            setIsShiftOpenOpen(false);
            if (!isStandaloneOfflineMode() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
              void syncMenuOnly(true);
            }
          }}
        />
      )}

      {isShiftCloseOpen && (closingShiftSnapshot || activeShift) && (
        <ShiftCloseModal
          shift={(closingShiftSnapshot || activeShift)!}
          cabang={currentCabang}
          onClose={() => {
            setIsShiftCloseOpen(false);
            setClosingShiftSnapshot(null);
          }}
          onShiftBalanceUpdated={(refreshed) => {
            setClosingShiftSnapshot(refreshed);
            setActiveShift(refreshed);
          }}
          onSuccess={async () => {
            setActiveShift(null);
            setClosingShiftSnapshot(null);
            setIsShiftCloseOpen(false);
            await syncPosState(false, false);
          }}
        />
      )}

      {isPaymentOpen && (
        <PaymentModal
          total={selectedBillForPayment ? selectedBillForPayment.total : cart.reduce((sum, it) => sum + (getCartItemUnitPrice(it) * it.qty), 0)}
          cabang={currentCabang}
          onClose={() => {
            setIsPaymentOpen(false);
            setSelectedBillForPayment(null);
          }}
          onSuccess={handlePaymentSuccess}
        />
      )}

      {isKitchenModalOpen && kitchenTicketTrx && currentCabang && (
        <KitchenTicketModal
          transaksi={kitchenTicketTrx}
          cabang={currentCabang}
          onClose={() => {
            setIsKitchenModalOpen(false);
            setKitchenTicketTrx(null);
          }}
        />
      )}

      {isOpenBillsModalOpen && currentCabang && (
        <OpenBillsModal
          openBills={openBills}
          cabang={currentCabang}
          onClose={() => setIsOpenBillsModalOpen(false)}
          onPayBill={handleStartPayOpenBill}
          onPrintKitchenTicket={handlePrintOpenBillKitchenTicket}
          onCancelBill={handleCancelOpenBill}
          onEditBill={handleEditOpenBill}
        />
      )}

      {isRecentReceiptsOpen && currentCabang && (
        <RecentReceiptsModal
          transaksiList={transaksiList}
          cabangId={currentCabang.id}
          cabangNama={currentCabang.nama}
          onClose={() => setIsRecentReceiptsOpen(false)}
          onReprintReceipt={(trx) => {
            setIsRecentReceiptsOpen(false);
            setLastAutoPrinted(false);
            setLastTransaksi(trx);
            setIsReceiptOpen(true);
          }}
          onReprintKitchenTicket={(trx) => {
            setIsRecentReceiptsOpen(false);
            setKitchenTicketTrx(trx);
            setIsKitchenModalOpen(true);
          }}
        />
      )}

      {isReceiptOpen && lastTransaksi && (
        <ReceiptModal
          transaksi={lastTransaksi}
          cabang={currentCabang}
          autoPrinted={lastAutoPrinted}
          onClose={() => {
            setIsReceiptOpen(false);
            setLastAutoPrinted(false);
          }}
        />
      )}

      {isExpenseOpen && activeShift && (
        <ExpenseRequestModal
          cabang={currentCabang}
          shift={activeShift}
          onClose={() => setIsExpenseOpen(false)}
          onRefreshBalance={(refreshed) => setActiveShift(refreshed)}
          onSuccess={async () => {
            await syncPosState(false);
          }}
        />
      )}

      {isAttendanceOpen && (
        <BranchAttendanceModal
          cabang={currentCabang}
          activeShift={activeShift}
          onClose={() => setIsAttendanceOpen(false)}
          onSuccess={() => setIsAttendanceOpen(false)}
        />
      )}

      {isDeviceSetupOpen && (
        <DeviceSetupModal
          cabangList={cabangList}
          currentCabangId={currentCabang.id}
          onClose={() => setIsDeviceSetupOpen(false)}
          onLockDevice={handleLockDevice}
        />
      )}

      {isDailyReportOpen && currentCabang && (
        <DailyBranchReportModal
          cabangList={cabangList}
          karyawanList={karyawanList}
          transaksiList={transaksiList}
          expenseList={expenseList}
          shifts={activeShift ? [activeShift] : []}
          defaultCabangId={currentCabang.id}
          defaultDate={activeShift?.waktu_buka ? toWibDateString(activeShift.waktu_buka) : (toWibBusinessDateString(new Date()) || getTodayDateString())}
          onClose={() => setIsDailyReportOpen(false)}
        />
      )}

      {isMaterialStockOpen && currentCabang && (
        <DailyMaterialStockModal
          cabang={currentCabang}
          activeShift={activeShift}
          onClose={() => setIsMaterialStockOpen(false)}
        />
      )}

    </div>
  );
}
