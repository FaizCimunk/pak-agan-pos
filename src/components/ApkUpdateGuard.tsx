'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Download, RefreshCw, ShieldAlert, Copy, Check, Wifi, ExternalLink } from 'lucide-react';

const TARGET_APK_VERSION = '1.0.5';
const MIN_APK_PARTS: [number, number, number] = [1, 0, 5];

const PRIMARY_APK_DOWNLOAD_URL =
  'https://github.com/FaizCimunk/serabi-bawel-kasir-apk/releases/download/v1.0.5/SerabiBawelKasir_v1.0.5.apk';
const BACKUP_APK_DOWNLOAD_URL =
  'https://expo.dev/artifacts/eas/d_4ZIznC9TwILYOyAVCvaAK8QZPDgOflnCneSRaQUbk.apk';

function parseVersionParts(versionStr: string): [number, number, number] | null {
  const m = versionStr.trim().match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function isVersionAtLeast(current: [number, number, number], minimum: [number, number, number]): boolean {
  for (let i = 0; i < 3; i++) {
    if (current[i] > minimum[i]) return true;
    if (current[i] < minimum[i]) return false;
  }
  return true;
}

function getApkVersionString(): string | null {
  if (typeof window === 'undefined') return null;

  const injected = (window as any).__SERABI_APK_VERSION__;
  if (typeof injected === 'string' && parseVersionParts(injected)) {
    return injected.trim();
  }

  const uaMatch = (navigator.userAgent || '').match(/SerabiBawelAPK\/(\d+\.\d+\.\d+)/i);
  if (uaMatch?.[1]) {
    return uaMatch[1];
  }

  return null;
}

export default function ApkUpdateGuard() {
  const pathname = usePathname();
  const [mustUpdate, setMustUpdate] = useState(false);
  const [detectedVersion, setDetectedVersion] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const evaluateGuard = () => {
      // HANYA berlaku di dalam WebView Native Android APK.
      // Browser web biasa (Chrome/Edge/Safari/PWA) milik Pak Agan & Admin TIDAK PERNAH terkena.
      const isNativeApk = Boolean((window as any).ReactNativeWebView);
      if (!isNativeApk) {
        setMustUpdate(false);
        return;
      }

      // Jalur khusus Master Developer dikecualikan agar tetap bisa kontrol darurat
      if (pathname?.startsWith('/master-gate') || pathname?.startsWith('/master-dashboard')) {
        setMustUpdate(false);
        return;
      }

      // Saat benar-benar offline, jangan blokir kasir yang sedang melayani pembeli;
      // begitu data/WiFi menyala, langsung kunci dan minta update APK.
      if (navigator.onLine === false) {
        setMustUpdate(false);
        return;
      }

      const verStr = getApkVersionString();
      setDetectedVersion(verStr);
      const parsed = verStr ? parseVersionParts(verStr) : null;
      const isUpToDate = parsed ? isVersionAtLeast(parsed, MIN_APK_PARTS) : false;
      setMustUpdate(!isUpToDate);
    };

    evaluateGuard();
    // Cek ulang singkat sesudah bridge WebView siap
    const timer = window.setTimeout(evaluateGuard, 400);

    window.addEventListener('online', evaluateGuard);
    window.addEventListener('offline', evaluateGuard);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', evaluateGuard);
      window.removeEventListener('offline', evaluateGuard);
    };
  }, [pathname]);

  if (!mustUpdate) return null;

  const triggerNativeBridgeDownload = (url: string) => {
    try {
      const bridge = (window as any).ReactNativeWebView;
      if (bridge && typeof bridge.postMessage === 'function') {
        bridge.postMessage(JSON.stringify({ type: 'OPEN_EXTERNAL_URL', url }));
      }
    } catch {}
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(PRIMARY_APK_DOWNLOAD_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white rounded-3xl border-t-[5px] border-emerald-600 shadow-2xl p-6 sm:p-7 text-center space-y-5">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shadow-sm">
          <ShieldAlert className="w-8 h-8 text-amber-600" />
        </div>

        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-black uppercase tracking-wider">
            <Wifi className="w-3.5 h-3.5" />
            <span>APK Versi Lama Terdeteksi</span>
          </span>
          <h2 className="text-xl font-black text-slate-900 tracking-tight pt-1">
            Wajib Update Aplikasi Kasir (v{TARGET_APK_VERSION})
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Versi APK di tablet ini masih{' '}
            <strong className="text-slate-900">
              {detectedVersion ? `v${detectedVersion}` : 'versi lama (v1.0.0 – v1.0.4)'}
            </strong>
            . Silakan unduh &amp; pasang pembaruan resmi{' '}
            <strong className="text-emerald-700">v{TARGET_APK_VERSION}</strong> agar sinkron dengan sistem hemat kuota dan printer Bluetooth stabil.
          </p>
        </div>

        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-left text-[11.5px] text-emerald-950 space-y-1">
          <div className="font-extrabold">Catatan Aman Saat Update:</div>
          <div>&bull; Data penjualan, menu, shift &amp; kasir <strong>AMAN tidak terhapus</strong>.</div>
          <div>&bull; Langsung klik <strong>Install / Update</strong> saat download selesai (tidak perlu hapus aplikasi lama).</div>
        </div>

        <div className="space-y-2.5">
          <a
            href={PRIMARY_APK_DOWNLOAD_URL}
            download={`SerabiBawelKasir_v${TARGET_APK_VERSION}.apk`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => triggerNativeBridgeDownload(PRIMARY_APK_DOWNLOAD_URL)}
            className="w-full py-3.5 px-4 rounded-2xl font-black text-sm tracking-wide transition-all shadow-lg flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-600 via-emerald-700 to-emerald-800 hover:from-emerald-700 hover:to-emerald-900 text-white shadow-emerald-700/30 border border-emerald-500 active:scale-[0.98]"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>DOWNLOAD &amp; UPDATE SEKARANG</span>
          </a>

          <div className="grid grid-cols-2 gap-2">
            <a
              href={BACKUP_APK_DOWNLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => triggerNativeBridgeDownload(BACKUP_APK_DOWNLOAD_URL)}
              className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-emerald-700" />
              <span>Link Cadangan</span>
            </a>

            <button
              type="button"
              onClick={handleCopyLink}
              className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Link Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-600" />
                  <span>Salin Link</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full py-2.5 px-3 rounded-xl text-[11px] font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sudah Update? Muat Ulang Layar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
