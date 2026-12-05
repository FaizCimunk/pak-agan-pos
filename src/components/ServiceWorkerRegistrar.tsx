'use client';

import { useEffect } from 'react';
import { isStandaloneOfflineMode } from '@/lib/db';

export default function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (isStandaloneOfflineMode() || !navigator.onLine) return;
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });

    const register = async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        // Hanya cek update SW ketika perangkat online & bukan dalam Mode Kasir Offline Penuh
        if (navigator.onLine && !isStandaloneOfflineMode()) {
          reg.update().catch(() => {});
        }

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (
                newWorker.state === 'installed' &&
                navigator.serviceWorker.controller &&
                navigator.onLine &&
                !isStandaloneOfflineMode()
              ) {
                console.log('[SW] Update terdeteksi, menyegarkan ke versi terbaru...');
                if (!refreshing) {
                  refreshing = true;
                  window.location.reload();
                }
              }
            });
          }
        });
      } catch (err) {
        console.warn('Service Worker gagal didaftarkan:', err);
      }
    };

    register();
  }, []);

  return null;
}
