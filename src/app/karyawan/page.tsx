'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Rute lama /karyawan dinonaktifkan agar tidak ada pengambilan data D1 di luar 3 pintu resmi:
 * Kasir (/pos), Admin Pusat (/admin), dan Master (/master-gate).
 */
export default function DisabledKaryawanRoute() {
  const router = useRouter();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.location.replace('/');
      return;
    }
    router.replace('/');
  }, [router]);

  return (
    <main className="min-h-screen bg-white flex items-center justify-center p-6 text-center">
      <p className="text-sm font-semibold text-slate-500">
        Mengalihkan ke halaman masuk utama...
      </p>
    </main>
  );
}
