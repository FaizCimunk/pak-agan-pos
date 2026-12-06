interface Env {
  DB: D1Database;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info, prefer, range',
  'Access-Control-Expose-Headers': 'Content-Range',
};

const TABLE_COLUMNS: Record<string, string[]> = {
  cabang: [
    'id', 'nomor', 'kode', 'nama', 'alamat', 'kota', 'telepon',
    'target_omzet_bulanan', 'sewa_bulanan', 'listrik_air_bulanan', 'iuran_kebersihan_bulanan',
    'biaya_lain_bulanan', 'keterangan_biaya_lain', 'qris_merchant_name', 'qris_image_url',
    'is_active', 'kasir_username', 'kasir_pin', 'kasir_password_plain', 'is_kasir_locked',
    'pj_nama', 'pj_telepon', 'struk_header', 'struk_footer', 'struk_promo',
    'status_toko', 'last_status_at', 'created_at', 'updated_at',
  ],
  karyawan: [
    'id', 'cabang_id', 'username', 'nama', 'role', 'telepon', 'pin_hash', 'password_plain',
    'is_locked', 'tipe_gaji', 'gaji_harian', 'tunjangan_harian', 'tabungan_rutin_mingguan',
    'total_tabungan', 'gaji_pokok', 'tunjangan', 'plafon_kasbon', 'utang_nominal',
    'bank_nama', 'no_rekening', 'atas_nama_rekening', 'is_active', 'created_at', 'updated_at',
  ],
  tabungan_karyawan_log: [
    'id', 'karyawan_id', 'cabang_id', 'tanggal', 'tipe', 'nominal', 'saldo_setelah',
    'keterangan', 'dicatat_oleh', 'created_at',
  ],
  absensi: [
    'id', 'karyawan_id', 'karyawan_nama', 'cabang_id', 'cabang_nama', 'tanggal',
    'jam_masuk', 'jam_pulang', 'status', 'upah_harian_terhitung', 'catatan',
    'recorded_by', 'approval_status', 'approved_by', 'approved_at', 'alasan_penolakan', 'created_at',
  ],
  kategori_menu: ['id', 'nama', 'icon', 'urutan'],
  menu: [
    'id', 'kategori_id', 'kode', 'nama', 'deskripsi', 'harga', 'hpp', 'gambar',
    'is_favorite', 'is_active', 'cabang_ids', 'has_variasi_harga',
    'varian_nama_1', 'varian_harga_1', 'varian_hpp_1',
    'varian_nama_2', 'varian_harga_2', 'varian_hpp_2',
    'harga_es', 'hpp_es', 'suhu_mode', 'has_temperature_option', 'default_temperature', 'created_at',
  ],
  shift: [
    'id', 'cabang_id', 'karyawan_id', 'waktu_buka', 'waktu_tutup', 'modal_awal',
    'total_tunai_masuk', 'total_qris_masuk', 'total_transfer_masuk',
    'total_belanja_approved', 'total_kasbon_approved', 'saldo_akhir_sistem',
    'saldo_akhir_fisik', 'selisih', 'status', 'catatan', 'created_at',
  ],
  transaksi: [
    'id', 'invoice_no', 'cabang_id', 'shift_id', 'karyawan_id', 'nama_pelanggan',
    'waktu', 'subtotal', 'diskon', 'total', 'metode_bayar', 'bayar', 'kembali',
    'status', 'is_offline_synced', 'offline_created_at', 'created_at',
  ],
  transaksi_item: [
    'id', 'transaksi_id', 'menu_id', 'nama_menu', 'harga', 'qty', 'subtotal',
    'catatan', 'hpp', 'subtotal_hpp', 'temperature', 'varian_nama',
  ],
  pengeluaran_kasbon: [
    'id', 'cabang_id', 'shift_id', 'karyawan_id', 'pemohon_nama', 'pemohon_telepon',
    'jenis', 'kategori_belanja', 'menu_id', 'qty_porsi', 'keperluan', 'nominal',
    'status', 'metode_pencairan', 'bukti_transfer_url', 'is_settled', 'tanggal',
    'approved_by', 'approved_at', 'alasan_penolakan', 'created_at',
  ],
  payroll: [
    'id', 'karyawan_id', 'cabang_id', 'slip_no', 'periode_bulan', 'periode_tahun',
    'tipe_gaji', 'total_kehadiran_hari', 'upah_harian', 'gaji_pokok', 'tunjangan',
    'potongan_kasbon', 'potongan_tabungan', 'total_tabungan_snapshot', 'gaji_bersih',
    'status', 'tanggal_kunci', 'karyawan_telepon', 'keterangan', 'created_at',
  ],
  bahan_baku: ['id', 'kode', 'nama', 'satuan', 'kategori', 'stok_minimum', 'stok_minimum_gudang', 'harga_satuan', 'created_at'],
  kiriman_bahan_pusat: [
    'id', 'cabang_id', 'bahan_id', 'bahan_nama', 'jumlah', 'satuan', 'harga_satuan',
    'total_nilai', 'tanggal', 'dikirim_oleh', 'catatan', 'created_at',
  ],
  absensi_bahan_harian: [
    'id', 'cabang_id', 'tanggal', 'bahan_id', 'bahan_nama', 'satuan',
    'stok_awal', 'kiriman_pusat', 'terpakai_kasir', 'sisa_sistem', 'sisa_fisik',
    'selisih', 'status', 'kasir_nama', 'catatan', 'updated_at',
  ],
  pembayaran_fixed_cost_bulanan: [
    'id', 'cabang_id', 'periode_bulan', 'jenis_biaya', 'nama_biaya', 'nominal',
    'status', 'tanggal_bayar', 'metode_bayar', 'no_referensi', 'catatan',
    'dibayar_oleh', 'created_at', 'updated_at',
  ],
  rekap_penjualan_harian: [
    'id', 'tanggal', 'cabang_id', 'jumlah_nota', 'omzet_kotor', 'total_hpp',
    'tunai_masuk', 'qris_masuk', 'transfer_masuk', 'shopeefood_masuk',
    'gofood_masuk', 'grabfood_masuk', 'kerugian_batal', 'sumber',
    'archived_at', 'created_at', 'updated_at',
  ],
};

const BOOL_COLS = new Set([
  'is_active',
  'is_favorite',
  'is_locked',
  'is_kasir_locked',
  'is_offline_synced',
  'is_settled',
  'has_variasi_harga',
  'has_temperature_option',
]);

const JSON_COLS = new Set(['cabang_ids']);

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function encodeVal(col: string, val: unknown): unknown {
  if (val === undefined || val === null) return null;
  if (BOOL_COLS.has(col)) return val ? 1 : 0;
  if (JSON_COLS.has(col)) return typeof val === 'string' ? val : JSON.stringify(val);
  return val;
}

function decodeRow(row: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    if (BOOL_COLS.has(k) && v !== null && v !== undefined) {
      out[k] = Boolean(Number(v));
    } else if (JSON_COLS.has(k) && typeof v === 'string') {
      try {
        out[k] = JSON.parse(v);
      } catch {
        out[k] = [];
      }
    } else {
      out[k] = v;
    }
  }
  return out;
}

function parseFilterValue(col: string, rawVal: string): unknown {
  if (rawVal === 'true') return BOOL_COLS.has(col) ? 1 : true;
  if (rawVal === 'false') return BOOL_COLS.has(col) ? 0 : false;
  return rawVal;
}

function buildWhere(
  table: string,
  params: URLSearchParams
): { whereSql: string; bindings: unknown[] } {
  const allowed = new Set(TABLE_COLUMNS[table] || []);
  const clauses: string[] = [];
  const bindings: unknown[] = [];

  const reserved = new Set(['select', 'order', 'limit', 'offset', 'on_conflict']);
  for (const [col, expr] of params.entries()) {
    if (reserved.has(col) || !allowed.has(col)) continue;

    if (expr.startsWith('eq.')) {
      clauses.push(`"${col}" = ?`);
      bindings.push(parseFilterValue(col, expr.slice(3)));
    } else if (expr.startsWith('neq.')) {
      const val = parseFilterValue(col, expr.slice(4));
      clauses.push(`("${col}" IS NULL OR "${col}" != ?)`);
      bindings.push(val);
    } else if (expr.startsWith('gte.')) {
      clauses.push(`"${col}" >= ?`);
      bindings.push(expr.slice(4));
    } else if (expr.startsWith('lte.')) {
      clauses.push(`"${col}" <= ?`);
      bindings.push(expr.slice(4));
    } else if (expr.startsWith('gt.')) {
      clauses.push(`"${col}" > ?`);
      bindings.push(expr.slice(3));
    } else if (expr.startsWith('lt.')) {
      clauses.push(`"${col}" < ?`);
      bindings.push(expr.slice(3));
    } else if (expr.startsWith('is.')) {
      const target = expr.slice(3).toLowerCase();
      if (target === 'null') clauses.push(`"${col}" IS NULL`);
      else if (target === 'not.null') clauses.push(`"${col}" IS NOT NULL`);
    } else if (expr.startsWith('in.(') && expr.endsWith(')')) {
      const inner = expr.slice(4, -1).trim();
      if (!inner) {
        clauses.push('1 = 0');
      } else {
        const items = inner.split(',').map(s => s.replace(/^["']|["']$/g, '').trim()).filter(Boolean);
        if (items.length === 0) {
          clauses.push('1 = 0');
        } else {
          clauses.push(`"${col}" IN (${items.map(() => '?').join(',')})`);
          bindings.push(...items);
        }
      }
    }
  }

  return {
    whereSql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    bindings,
  };
}

function buildOrder(table: string, orderParam: string | null): string {
  if (!orderParam) return '';
  const allowed = new Set(TABLE_COLUMNS[table] || []);
  const parts: string[] = [];
  for (const item of orderParam.split(',')) {
    const [col, dir] = item.trim().split('.');
    if (!col || !allowed.has(col)) continue;
    const sqlDir = dir?.toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    parts.push(`"${col}" ${sqlDir}`);
  }
  return parts.length > 0 ? `ORDER BY ${parts.join(', ')}` : '';
}

function buildSelectCols(table: string, selectParam: string | null): { colsSql: string; embedItems: boolean; embedKategori: boolean } {
  const allowed = new Set(TABLE_COLUMNS[table] || []);
  let embedItems = false;
  let embedKategori = false;
  if (!selectParam || selectParam.trim() === '*') {
    return { colsSql: '*', embedItems, embedKategori };
  }
  if (table === 'transaksi' && selectParam.includes('items:transaksi_item')) {
    embedItems = true;
  }
  if (table === 'menu' && selectParam.includes('kategori:kategori_menu')) {
    embedKategori = true;
  }
  const cleanTokens = selectParam
    .replace(/items:transaksi_item\([^)]*\)/g, '')
    .replace(/kategori:kategori_menu\([^)]*\)/g, '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  if (cleanTokens.includes('*') || cleanTokens.length === 0) {
    return { colsSql: '*', embedItems, embedKategori };
  }
  const safeCols = cleanTokens.filter(c => allowed.has(c)).map(c => `"${c}"`);
  return { colsSql: safeCols.length > 0 ? safeCols.join(', ') : '*', embedItems, embedKategori };
}

async function archiveAndCleanupReceipts90d(db: D1Database, retentionDays = 90): Promise<{ archived: number; deleted: number }> {
  const cutoffIso = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  const { results: oldTrxs } = await db
    .prepare('SELECT id, cabang_id, shift_id, total, metode_bayar, status, waktu FROM transaksi WHERE waktu < ?')
    .bind(cutoffIso)
    .all<any>();

  if (!oldTrxs || oldTrxs.length === 0) {
    return { archived: 0, deleted: 0 };
  }

  const shiftMap = new Map<string, string>();
  const { results: shifts } = await db.prepare('SELECT id, waktu_buka FROM shift').all<any>();
  for (const s of shifts || []) shiftMap.set(s.id, s.waktu_buka);

  const menuHppMap = new Map<string, number>();
  const { results: menus } = await db.prepare('SELECT id, hpp, harga FROM menu').all<any>();
  for (const m of menus || []) {
    const h = Number(m.hpp || 0) > 0 ? Number(m.hpp) : Math.round(Number(m.harga || 0) * 0.32) || 4000;
    menuHppMap.set(m.id, h);
  }

  const trxIds = oldTrxs.map((t: any) => t.id);
  const hppByTrx = new Map<string, number>();
  for (let i = 0; i < trxIds.length; i += 80) {
    const chunk = trxIds.slice(i, i + 80);
    const placeholders = chunk.map(() => '?').join(',');
    const { results: items } = await db
      .prepare(`SELECT transaksi_id, menu_id, harga, qty, hpp, subtotal_hpp FROM transaksi_item WHERE transaksi_id IN (${placeholders})`)
      .bind(...chunk)
      .all<any>();
    for (const it of items || []) {
      const unitHpp = Number(it.hpp || 0) > 0 ? Number(it.hpp) : (menuHppMap.get(it.menu_id) || Math.round(Number(it.harga || 0) * 0.32) || 4000);
      const itemHpp = Number(it.subtotal_hpp || 0) > 0 ? Number(it.subtotal_hpp) : unitHpp * Number(it.qty || 1);
      hppByTrx.set(it.transaksi_id, (hppByTrx.get(it.transaksi_id) || 0) + itemHpp);
    }
  }

  const grouped = new Map<string, any>();
  for (const trx of oldTrxs) {
    const openRef = (trx.shift_id && shiftMap.get(trx.shift_id)) || trx.waktu;
    const d = new Date(openRef);
    const opDate = isNaN(d.getTime())
      ? String(trx.waktu).slice(0, 10)
      : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    const key = `${opDate}__${trx.cabang_id}`;
    let rec = grouped.get(key);
    if (!rec) {
      rec = {
        id: `${opDate}__${trx.cabang_id}`,
        tanggal: opDate,
        cabang_id: trx.cabang_id,
        jumlah_nota: 0, omzet_kotor: 0, total_hpp: 0,
        tunai_masuk: 0, qris_masuk: 0, transfer_masuk: 0,
        shopeefood_masuk: 0, gofood_masuk: 0, grabfood_masuk: 0, kerugian_batal: 0,
      };
      grouped.set(key, rec);
    }
    const amt = Number(trx.total || 0);
    if (trx.status === 'cancelled') {
      rec.kerugian_batal += amt;
      continue;
    }
    if (trx.status !== 'completed') continue;
    rec.jumlah_nota += 1;
    rec.omzet_kotor += amt;
    rec.total_hpp += hppByTrx.get(trx.id) || 0;
    const pay = String(trx.metode_bayar || 'tunai').toLowerCase();
    if (pay === 'tunai' || pay === 'cash') rec.tunai_masuk += amt;
    else if (pay === 'qris') rec.qris_masuk += amt;
    else if (pay.includes('transfer') || pay === 'tf' || pay === 'bank') rec.transfer_masuk += amt;
    else if (pay.includes('shopee')) rec.shopeefood_masuk += amt;
    else if (pay.includes('gofood') || pay.includes('gopay')) rec.gofood_masuk += amt;
    else if (pay.includes('grab') || pay.includes('ovo')) rec.grabfood_masuk += amt;
    else rec.tunai_masuk += amt;
  }

  const nowIso = new Date().toISOString();
  const rekapStmts = Array.from(grouped.values()).map(r =>
    db
      .prepare(
        `INSERT INTO rekap_penjualan_harian (id, tanggal, cabang_id, jumlah_nota, omzet_kotor, total_hpp, tunai_masuk, qris_masuk, transfer_masuk, shopeefood_masuk, gofood_masuk, grabfood_masuk, kerugian_batal, sumber, archived_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'arsip_90_hari', ?, ?)
         ON CONFLICT(tanggal, cabang_id) DO UPDATE SET
           jumlah_nota = MAX(jumlah_nota, excluded.jumlah_nota),
           omzet_kotor = MAX(omzet_kotor, excluded.omzet_kotor),
           total_hpp = MAX(total_hpp, excluded.total_hpp),
           tunai_masuk = MAX(tunai_masuk, excluded.tunai_masuk),
           qris_masuk = MAX(qris_masuk, excluded.qris_masuk),
           transfer_masuk = MAX(transfer_masuk, excluded.transfer_masuk),
           shopeefood_masuk = MAX(shopeefood_masuk, excluded.shopeefood_masuk),
           gofood_masuk = MAX(gofood_masuk, excluded.gofood_masuk),
           grabfood_masuk = MAX(grabfood_masuk, excluded.grabfood_masuk),
           kerugian_batal = MAX(kerugian_batal, excluded.kerugian_batal),
           sumber = 'arsip_90_hari', archived_at = excluded.archived_at, updated_at = excluded.updated_at`
      )
      .bind(
        r.id, r.tanggal, r.cabang_id, r.jumlah_nota, r.omzet_kotor, r.total_hpp,
        r.tunai_masuk, r.qris_masuk, r.transfer_masuk, r.shopeefood_masuk,
        r.gofood_masuk, r.grabfood_masuk, r.kerugian_batal, nowIso, nowIso
      )
  );
  if (rekapStmts.length > 0) await db.batch(rekapStmts);

  for (let i = 0; i < trxIds.length; i += 80) {
    const chunk = trxIds.slice(i, i + 80);
    const placeholders = chunk.map(() => '?').join(',');
    await db.prepare(`DELETE FROM transaksi_item WHERE transaksi_id IN (${placeholders})`).bind(...chunk).run();
    await db.prepare(`DELETE FROM transaksi WHERE id IN (${placeholders})`).bind(...chunk).run();
  }

  return { archived: rekapStmts.length, deleted: trxIds.length };
}

async function hashPasswordWithSalt(password: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const saltBytes = new Uint8Array((saltHex.match(/.{1,2}/g) || []).map(b => parseInt(b, 16)));
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return Array.from(new Uint8Array(bits)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function cleanupOldOperationalData(db: D1Database, retentionDays = 30): Promise<{
  archivedReceipts: number;
  deletedReceipts: number;
  deletedAbsensi: number;
  deletedExpenses: number;
  deletedShifts: number;
}> {
  const receiptRes = await archiveAndCleanupReceipts90d(db, retentionDays);
  const cutoffIso = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  const cutoffDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000));

  const absRes = await db.prepare('DELETE FROM absensi WHERE tanggal < ?').bind(cutoffDate).run();
  const expRes = await db
    .prepare("DELETE FROM pengeluaran_kasbon WHERE tanggal < ? AND status IN ('approved', 'rejected')")
    .bind(cutoffIso)
    .run();
  const shiftRes = await db
    .prepare("DELETE FROM shift WHERE waktu_buka < ? AND status = 'closed'")
    .bind(cutoffIso)
    .run();

  return {
    archivedReceipts: receiptRes.archived,
    deletedReceipts: receiptRes.deleted,
    deletedAbsensi: Number(absRes?.meta?.changes || 0),
    deletedExpenses: Number(expRes?.meta?.changes || 0),
    deletedShifts: Number(shiftRes?.meta?.changes || 0),
  };
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env): Promise<void> {
    await archiveAndCleanupReceipts90d(env.DB, 90);
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health' || url.pathname === '/') {
      const { results } = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM cabang').all<any>();
      return jsonResponse({ status: 'ok', engine: 'cloudflare-d1', cabang_count: results?.[0]?.cnt ?? 0 });
    }

    // Pembersihan manual data operasional lama (> 30 hari) dari Dashboard Pusat (dengan konfirmasi)
    // Menjaga rekap_penjualan_harian, payroll, tabungan, fixed_cost & data master tetap utuh.
    if (url.pathname === '/admin/cleanup-old-data' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as { confirm?: boolean; retentionDays?: number };
        if (!body?.confirm) {
          return jsonResponse({ message: 'Konfirmasi pembersihan wajib dikirim.' }, 400);
        }
        const days = Math.max(30, Math.min(Number(body.retentionDays || 30), 365));
        const result = await cleanupOldOperationalData(env.DB, days);
        return jsonResponse({ ok: true, retentionDays: days, ...result }, 200);
      } catch (e: any) {
        return jsonResponse({ message: e?.message || 'Gagal membersihkan data lama.' }, 500);
      }
    }

    // Set / ganti sandi admin ter-hash aman (PBKDF2-SHA256 + salt)
    if (url.pathname === '/auth/admin-password' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as { username?: string; newPassword?: string };
        const username = (body.username || 'pakagan').trim().toLowerCase();
        const newPwd = String(body.newPassword || '');
        if (newPwd.length < 6) {
          return jsonResponse({ message: 'Password admin minimal 6 karakter.' }, 400);
        }
        const saltBytes = crypto.getRandomValues(new Uint8Array(16));
        const saltHex = Array.from(saltBytes).map(b => b.toString(16).padStart(2, '0')).join('');
        const pwdHash = await hashPasswordWithSalt(newPwd, saltHex);
        await env.DB
          .prepare(
            `INSERT INTO app_admin_auth (id, username, password_hash, salt, updated_at)
             VALUES ('owner_primary', ?, ?, ?, datetime('now'))
             ON CONFLICT(id) DO UPDATE SET username = excluded.username, password_hash = excluded.password_hash, salt = excluded.salt, updated_at = excluded.updated_at`
          )
          .bind(username, pwdHash, saltHex)
          .run();
        return jsonResponse({ ok: true, username }, 200);
      } catch (e: any) {
        return jsonResponse({ message: e?.message || 'Gagal menyimpan hash sandi admin.' }, 500);
      }
    }

    // Verifikasi sandi admin ter-hash di server
    if (url.pathname === '/auth/admin-login' && request.method === 'POST') {
      try {
        const body = (await request.json().catch(() => ({}))) as { username?: string; password?: string };
        const username = (body.username || '').trim().toLowerCase();
        const password = String(body.password || '');
        const row = await env.DB
          .prepare("SELECT username, password_hash, salt FROM app_admin_auth WHERE id = 'owner_primary'")
          .first<{ username: string; password_hash: string; salt: string }>();
        if (!row) {
          return jsonResponse({ ok: false, configured: false }, 200);
        }
        const candidateHash = await hashPasswordWithSalt(password, row.salt);
        const match = row.username === username && candidateHash === row.password_hash;
        return jsonResponse({ ok: match, configured: true }, match ? 200 : 401);
      } catch (e: any) {
        return jsonResponse({ ok: false, message: e?.message || 'Auth error' }, 500);
      }
    }

    const match = url.pathname.match(/^\/rest\/v1\/([a-z0-9_]+)$/);
    if (!match) {
      return jsonResponse({ message: 'Not found' }, 404);
    }

    const table = match[1];
    const allowedCols = TABLE_COLUMNS[table];
    if (!allowedCols) {
      return jsonResponse({ code: '42P01', message: `Table ${table} does not exist` }, 404);
    }

    const prefer = (request.headers.get('prefer') || '').toLowerCase();
    const wantCount = prefer.includes('count=exact');
    const wantRepresentation = prefer.includes('return=representation');

    try {
      if (request.method === 'GET' || request.method === 'HEAD') {
        const { whereSql, bindings } = buildWhere(table, url.searchParams);
        const orderSql = buildOrder(table, url.searchParams.get('order'));
        const limitNum = url.searchParams.get('limit') ? Math.min(Math.max(Number(url.searchParams.get('limit')), 0), 5000) : 1000;
        const offsetNum = url.searchParams.get('offset') ? Math.max(Number(url.searchParams.get('offset')), 0) : 0;

        let totalCount = 0;
        if (wantCount || request.method === 'HEAD') {
          const countRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM "${table}" ${whereSql}`).bind(...bindings).first<any>();
          totalCount = Number(countRow?.cnt || 0);
        }

        if (request.method === 'HEAD') {
          return new Response(null, {
            status: 200,
            headers: {
              ...CORS_HEADERS,
              'Content-Range': totalCount > 0 ? `0-0/${totalCount}` : '*/0',
            },
          });
        }

        const { colsSql, embedItems, embedKategori } = buildSelectCols(table, url.searchParams.get('select'));
        const sql = `SELECT ${colsSql} FROM "${table}" ${whereSql} ${orderSql} LIMIT ? OFFSET ?`;
        const { results } = await env.DB.prepare(sql).bind(...bindings, limitNum, offsetNum).all<any>();
        const rows = (results || []).map(decodeRow);

        if (embedItems && rows.length > 0) {
          const ids = rows.map(r => r.id).filter(Boolean);
          const itemMap = new Map<string, any[]>();
          for (let i = 0; i < ids.length; i += 80) {
            const chunk = ids.slice(i, i + 80);
            const ph = chunk.map(() => '?').join(',');
            const { results: items } = await env.DB
              .prepare(`SELECT * FROM "transaksi_item" WHERE "transaksi_id" IN (${ph})`)
              .bind(...chunk)
              .all<any>();
            for (const it of items || []) {
              const decoded = decodeRow(it);
              const list = itemMap.get(decoded.transaksi_id) || [];
              list.push(decoded);
              itemMap.set(decoded.transaksi_id, list);
            }
          }
          for (const r of rows) {
            r.items = itemMap.get(r.id) || [];
          }
        }

        if (embedKategori && rows.length > 0) {
          const { results: kats } = await env.DB.prepare('SELECT id, nama FROM "kategori_menu"').all<any>();
          const katMap = new Map<string, string>();
          for (const k of kats || []) katMap.set(k.id, k.nama);
          for (const r of rows) {
            const katName = r.kategori_id ? katMap.get(r.kategori_id) : undefined;
            r.kategori = katName ? { nama: katName } : null;
          }
        }

        const extra: Record<string, string> = {};
        if (wantCount) {
          extra['Content-Range'] = rows.length > 0 ? `${offsetNum}-${offsetNum + rows.length - 1}/${totalCount}` : `*/${totalCount}`;
        }
        return jsonResponse(rows, 200, extra);
      }

      if (request.method === 'POST') {
        const rawBody = await request.json();
        const items: Record<string, any>[] = Array.isArray(rawBody) ? rawBody : [rawBody];
        if (items.length === 0) return jsonResponse([], 201);

        const onConflictRaw = url.searchParams.get('on_conflict');
        const mergeDuplicates = Boolean(onConflictRaw) || prefer.includes('resolution=merge-duplicates');
        const conflictCols = (onConflictRaw || 'id')
          .split(',')
          .map(s => s.trim())
          .filter(c => allowedCols.includes(c));
        const allowedSet = new Set(allowedCols);

        const stmts: D1PreparedStatement[] = [];
        const insertedIds: string[] = [];

        for (const item of items) {
          const rowCopy: Record<string, any> = { ...item };
          if (!rowCopy.id && allowedSet.has('id')) {
            rowCopy.id = crypto.randomUUID();
          }
          const cols = Object.keys(rowCopy).filter(k => allowedSet.has(k) && rowCopy[k] !== undefined);
          if (cols.length === 0) continue;
          if (rowCopy.id) insertedIds.push(String(rowCopy.id));

          const ph = cols.map(() => '?').join(', ');
          const colList = cols.map(c => `"${c}"`).join(', ');
          const vals = cols.map(c => encodeVal(c, rowCopy[c]));

          if (mergeDuplicates && conflictCols.length > 0) {
            const updateCols = cols.filter(c => !conflictCols.includes(c));
            const conflictTarget = conflictCols.map(c => `"${c}"`).join(', ');
            const upsertClause =
              updateCols.length > 0
                ? `ON CONFLICT(${conflictTarget}) DO UPDATE SET ${updateCols.map(c => `"${c}" = excluded."${c}"`).join(', ')}`
                : `ON CONFLICT(${conflictTarget}) DO NOTHING`;
            stmts.push(
              env.DB.prepare(`INSERT INTO "${table}" (${colList}) VALUES (${ph}) ${upsertClause}`).bind(...vals)
            );
          } else {
            stmts.push(
              env.DB.prepare(`INSERT INTO "${table}" (${colList}) VALUES (${ph})`).bind(...vals)
            );
          }
        }

        if (stmts.length > 0) {
          await env.DB.batch(stmts);
        }

        if (wantRepresentation && insertedIds.length > 0 && allowedSet.has('id')) {
          const ph = insertedIds.slice(0, 80).map(() => '?').join(',');
          const { results } = await env.DB.prepare(`SELECT * FROM "${table}" WHERE "id" IN (${ph})`).bind(...insertedIds.slice(0, 80)).all<any>();
          return jsonResponse((results || []).map(decodeRow), 201);
        }
        return jsonResponse(wantRepresentation ? items : null, 201);
      }

      if (request.method === 'PATCH') {
        const patch = (await request.json()) as Record<string, any>;
        const allowedSet = new Set(allowedCols);
        const setCols = Object.keys(patch).filter(k => allowedSet.has(k) && patch[k] !== undefined);
        if (setCols.length === 0) return jsonResponse([], 200);

        const { whereSql, bindings } = buildWhere(table, url.searchParams);
        const setSql = setCols.map(c => `"${c}" = ?`).join(', ');
        const setVals = setCols.map(c => encodeVal(c, patch[c]));

        let rowsToReturn: any[] = [];
        if (wantRepresentation) {
          const { results } = await env.DB.prepare(`SELECT * FROM "${table}" ${whereSql}`).bind(...bindings).all<any>();
          rowsToReturn = results || [];
        }

        await env.DB.prepare(`UPDATE "${table}" SET ${setSql} ${whereSql}`).bind(...setVals, ...bindings).run();

        if (wantRepresentation) {
          if (rowsToReturn.length > 0 && allowedSet.has('id')) {
            const ids = rowsToReturn.map(r => r.id).slice(0, 80);
            const ph = ids.map(() => '?').join(',');
            const { results: fresh } = await env.DB.prepare(`SELECT * FROM "${table}" WHERE "id" IN (${ph})`).bind(...ids).all<any>();
            return jsonResponse((fresh || []).map(decodeRow), 200);
          }
          return jsonResponse([], 200);
        }
        return jsonResponse(null, 204);
      }

      if (request.method === 'DELETE') {
        const { whereSql, bindings } = buildWhere(table, url.searchParams);
        if (!whereSql) {
          return jsonResponse({ message: 'Refusing unbounded DELETE' }, 400);
        }
        let deletedRows: any[] = [];
        if (wantRepresentation) {
          const { results } = await env.DB.prepare(`SELECT * FROM "${table}" ${whereSql}`).bind(...bindings).all<any>();
          deletedRows = (results || []).map(decodeRow);
        }
        await env.DB.prepare(`DELETE FROM "${table}" ${whereSql}`).bind(...bindings).run();
        return wantRepresentation ? jsonResponse(deletedRows, 200) : jsonResponse(null, 204);
      }

      return jsonResponse({ message: 'Method not allowed' }, 405);
    } catch (err: any) {
      const msg = String(err?.message || err || 'Database error');
      if (msg.includes('UNIQUE constraint failed')) {
        return jsonResponse({ code: '23505', message: msg }, 409);
      }
      return jsonResponse({ code: 'D1ERR', message: msg }, 400);
    }
  },
};
