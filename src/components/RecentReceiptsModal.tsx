'use client';

import React, { useMemo, useState } from 'react';
import { X, Printer, UtensilsCrossed, Search, Receipt } from 'lucide-react';
import { Transaksi } from '@/lib/types';
import { isBranchMatch } from '@/lib/db';
import { formatRupiah, formatWaktu } from '@/lib/utils';

interface RecentReceiptsModalProps {
  transaksiList: Transaksi[];
  cabangId: string;
  cabangNama: string;
  onClose: () => void;
  onReprintReceipt: (trx: Transaksi) => void;
  onReprintKitchenTicket: (trx: Transaksi) => void;
}

/**
 * Daftar struk transaksi selesai agar kasir dapat mencetak ulang struk pembeli
 * maupun tiket dapur kapan saja (mis. kertas printer sobek atau habis gulungan).
 * Ketat dikunci per cabang (cabangId) agar tidak pernah tercampur cabang lain.
 */
export default function RecentReceiptsModal({
  transaksiList,
  cabangId,
  cabangNama,
  onClose,
  onReprintReceipt,
  onReprintKitchenTicket,
}: RecentReceiptsModalProps) {
  const [query, setQuery] = useState('');

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    const completed = transaksiList
      .filter(t => t.status === 'completed' && isBranchMatch(t.cabang_id, cabangId))
      .sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime());

    if (!q) return completed.slice(0, 50);

    return completed
      .filter(t => {
        const penanda = ((t as any).penanda || (t as any).meja || '').toLowerCase();
        const itemsText = (t.items || []).map(it => it.nama_menu).join(' ').toLowerCase();
        return (
          (t.invoice_no || '').toLowerCase().includes(q) ||
          (t.nama_pelanggan || '').toLowerCase().includes(q) ||
          penanda.includes(q) ||
          itemsText.includes(q)
        );
      })
      .slice(0, 50);
  }, [transaksiList, cabangId, query]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-3 bg-slate-900/75 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl sm:rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[95dvh] min-h-0">
        {/* Header */}
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-emerald-800 via-emerald-900 to-slate-900 text-white shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-xs sm:text-base leading-tight truncate">
                Riwayat Struk &amp; Cetak Ulang
              </h3>
              <p className="text-[10px] sm:text-[11px] text-emerald-200 font-medium truncate">
                {cabangNama} • Cetak ulang struk sobek / tiket dapur kapan saja
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        <div className="p-3 sm:px-5 sm:py-3 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari No. Struk, Penanda/Meja, Pelanggan, atau Nama Menu..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
            />
          </div>
        </div>

        {/* List */}
        <div className="p-3 sm:p-4 overflow-y-auto space-y-2.5 flex-1 bg-slate-50/50">
          {filteredList.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-sm font-extrabold text-slate-700">
                Belum ada transaksi selesai yang cocok
              </p>
              <p className="text-xs text-slate-500">
                Transaksi yang baru lunas akan otomatis muncul di sini untuk dicetak ulang.
              </p>
            </div>
          ) : (
            filteredList.map(trx => {
              const penandaStr = (trx as any).penanda || (trx as any).meja;
              const totalPorsi = (trx.items || []).reduce((s, it) => s + it.qty, 0);
              const itemSummary = (trx.items || [])
                .map(it => `${it.qty}x ${it.nama_menu}${it.varian_nama ? ` (${it.varian_nama})` : ''}${it.temperature === 'dingin' ? ' (ES)' : ''}`)
                .join(', ');

              return (
                <div
                  key={trx.id}
                  className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center flex-wrap gap-1.5">
                      <span className="font-mono font-black text-xs text-emerald-800">
                        {trx.invoice_no}
                      </span>
                      {penandaStr && (
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                          {penandaStr}
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                        {trx.metode_bayar}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {formatWaktu(trx.waktu)}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-600 line-clamp-1">
                      {totalPorsi} Porsi: {itemSummary}
                    </p>

                    <div className="text-xs font-mono font-black text-slate-900">
                      {formatRupiah(trx.total)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    <button
                      type="button"
                      onClick={() => onReprintKitchenTicket(trx)}
                      className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-[11px] flex items-center justify-center space-x-1 transition-colors btn-tactile cursor-pointer"
                    >
                      <UtensilsCrossed className="w-3.5 h-3.5" />
                      <span>Tiket Dapur</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onReprintReceipt(trx)}
                      className="flex-1 sm:flex-initial px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-[11px] flex items-center justify-center space-x-1 transition-colors btn-tactile cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-amber-400" />
                      <span>Struk 58mm</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
