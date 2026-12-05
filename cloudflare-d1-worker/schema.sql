-- Cloudflare D1 (SQLite) Schema for Serabi Bawel & Wedang Geprek (Pak Agan POS)

CREATE TABLE IF NOT EXISTS cabang (
    id TEXT PRIMARY KEY,
    nomor INTEGER UNIQUE NOT NULL,
    kode TEXT UNIQUE NOT NULL,
    nama TEXT NOT NULL,
    alamat TEXT NOT NULL DEFAULT '-',
    kota TEXT NOT NULL DEFAULT 'Tangerang',
    telepon TEXT NOT NULL DEFAULT '-',
    target_omzet_bulanan REAL DEFAULT 35000000,
    sewa_bulanan REAL DEFAULT 3500000,
    listrik_air_bulanan REAL DEFAULT 650000,
    iuran_kebersihan_bulanan REAL DEFAULT 150000,
    biaya_lain_bulanan REAL DEFAULT 0,
    keterangan_biaya_lain TEXT,
    qris_merchant_name TEXT DEFAULT 'Serabi Bawel & Wedang Geprek',
    qris_image_url TEXT,
    is_active INTEGER DEFAULT 1,
    kasir_username TEXT,
    kasir_pin TEXT,
    kasir_password_plain TEXT,
    is_kasir_locked INTEGER DEFAULT 0,
    pj_nama TEXT,
    pj_telepon TEXT,
    struk_header TEXT,
    struk_footer TEXT,
    struk_promo TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS karyawan (
    id TEXT PRIMARY KEY,
    cabang_id TEXT,
    username TEXT,
    nama TEXT NOT NULL,
    role TEXT NOT NULL,
    telepon TEXT,
    pin_hash TEXT NOT NULL,
    password_plain TEXT,
    is_locked INTEGER DEFAULT 0,
    tipe_gaji TEXT DEFAULT 'harian',
    gaji_harian REAL DEFAULT 100000,
    tunjangan_harian REAL DEFAULT 20000,
    tabungan_rutin_mingguan REAL DEFAULT 200000,
    total_tabungan REAL DEFAULT 0,
    gaji_pokok REAL DEFAULT 2600000,
    tunjangan REAL DEFAULT 500000,
    plafon_kasbon REAL DEFAULT 1000000,
    utang_nominal REAL DEFAULT 0,
    bank_nama TEXT,
    no_rekening TEXT,
    atas_nama_rekening TEXT,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tabungan_karyawan_log (
    id TEXT PRIMARY KEY,
    karyawan_id TEXT NOT NULL,
    cabang_id TEXT,
    tanggal TEXT NOT NULL,
    tipe TEXT NOT NULL,
    nominal REAL NOT NULL,
    saldo_setelah REAL NOT NULL DEFAULT 0,
    keterangan TEXT NOT NULL,
    dicatat_oleh TEXT DEFAULT 'Sistem Otomatis Boss',
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS absensi (
    id TEXT PRIMARY KEY,
    karyawan_id TEXT NOT NULL,
    karyawan_nama TEXT,
    cabang_id TEXT NOT NULL,
    cabang_nama TEXT,
    tanggal TEXT NOT NULL,
    jam_masuk TEXT NOT NULL DEFAULT '09:00',
    jam_pulang TEXT,
    status TEXT NOT NULL,
    upah_harian_terhitung REAL NOT NULL DEFAULT 0,
    catatan TEXT,
    recorded_by TEXT DEFAULT 'Kepala Cabang / Boss',
    approval_status TEXT DEFAULT 'approved',
    approved_by TEXT,
    approved_at TEXT,
    alasan_penolakan TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS kategori_menu (
    id TEXT PRIMARY KEY,
    nama TEXT UNIQUE NOT NULL,
    icon TEXT DEFAULT 'Utensils',
    urutan INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS menu (
    id TEXT PRIMARY KEY,
    kategori_id TEXT,
    kode TEXT UNIQUE NOT NULL,
    nama TEXT NOT NULL,
    deskripsi TEXT,
    harga REAL NOT NULL DEFAULT 0,
    hpp REAL DEFAULT 0,
    gambar TEXT,
    is_favorite INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    cabang_ids TEXT,
    has_variasi_harga INTEGER DEFAULT 0,
    varian_nama_1 TEXT,
    varian_harga_1 REAL,
    varian_hpp_1 REAL,
    varian_nama_2 TEXT,
    varian_harga_2 REAL,
    varian_hpp_2 REAL,
    harga_es REAL,
    hpp_es REAL,
    suhu_mode TEXT,
    has_temperature_option INTEGER DEFAULT 0,
    default_temperature TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shift (
    id TEXT PRIMARY KEY,
    cabang_id TEXT NOT NULL,
    karyawan_id TEXT NOT NULL,
    waktu_buka TEXT NOT NULL,
    waktu_tutup TEXT,
    modal_awal REAL NOT NULL DEFAULT 0,
    total_tunai_masuk REAL NOT NULL DEFAULT 0,
    total_qris_masuk REAL NOT NULL DEFAULT 0,
    total_transfer_masuk REAL NOT NULL DEFAULT 0,
    total_belanja_approved REAL NOT NULL DEFAULT 0,
    total_kasbon_approved REAL NOT NULL DEFAULT 0,
    saldo_akhir_sistem REAL NOT NULL DEFAULT 0,
    saldo_akhir_fisik REAL NOT NULL DEFAULT 0,
    selisih REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'open',
    catatan TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transaksi (
    id TEXT PRIMARY KEY,
    invoice_no TEXT UNIQUE NOT NULL,
    cabang_id TEXT NOT NULL,
    shift_id TEXT,
    karyawan_id TEXT,
    nama_pelanggan TEXT DEFAULT 'Pelanggan Walk-in',
    waktu TEXT NOT NULL,
    subtotal REAL NOT NULL,
    diskon REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL,
    metode_bayar TEXT NOT NULL,
    bayar REAL NOT NULL,
    kembali REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'completed',
    is_offline_synced INTEGER NOT NULL DEFAULT 1,
    offline_created_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS transaksi_item (
    id TEXT PRIMARY KEY,
    transaksi_id TEXT NOT NULL,
    menu_id TEXT,
    nama_menu TEXT NOT NULL,
    harga REAL NOT NULL,
    qty INTEGER NOT NULL,
    subtotal REAL NOT NULL,
    catatan TEXT,
    hpp REAL,
    subtotal_hpp REAL,
    temperature TEXT,
    varian_nama TEXT
);

CREATE TABLE IF NOT EXISTS pengeluaran_kasbon (
    id TEXT PRIMARY KEY,
    cabang_id TEXT NOT NULL,
    shift_id TEXT,
    karyawan_id TEXT,
    pemohon_nama TEXT NOT NULL,
    pemohon_telepon TEXT,
    jenis TEXT NOT NULL,
    kategori_belanja TEXT,
    menu_id TEXT,
    qty_porsi INTEGER,
    keperluan TEXT NOT NULL,
    nominal REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    metode_pencairan TEXT,
    bukti_transfer_url TEXT,
    is_settled INTEGER NOT NULL DEFAULT 0,
    tanggal TEXT NOT NULL,
    approved_by TEXT,
    approved_at TEXT,
    alasan_penolakan TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payroll (
    id TEXT PRIMARY KEY,
    karyawan_id TEXT NOT NULL,
    cabang_id TEXT NOT NULL,
    slip_no TEXT UNIQUE NOT NULL,
    periode_bulan INTEGER NOT NULL,
    periode_tahun INTEGER NOT NULL,
    tipe_gaji TEXT DEFAULT 'harian',
    total_kehadiran_hari INTEGER DEFAULT 0,
    upah_harian REAL DEFAULT 0,
    gaji_pokok REAL NOT NULL,
    tunjangan REAL NOT NULL,
    potongan_kasbon REAL NOT NULL DEFAULT 0,
    potongan_tabungan REAL NOT NULL DEFAULT 0,
    total_tabungan_snapshot REAL NOT NULL DEFAULT 0,
    gaji_bersih REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'locked',
    tanggal_kunci TEXT NOT NULL,
    karyawan_telepon TEXT,
    keterangan TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bahan_baku (
    id TEXT PRIMARY KEY,
    kode TEXT UNIQUE NOT NULL,
    nama TEXT NOT NULL,
    satuan TEXT NOT NULL,
    kategori TEXT NOT NULL,
    stok_minimum REAL DEFAULT 5,
    stok_minimum_gudang REAL DEFAULT 20,
    harga_satuan REAL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS kiriman_bahan_pusat (
    id TEXT PRIMARY KEY,
    cabang_id TEXT NOT NULL,
    bahan_id TEXT NOT NULL,
    bahan_nama TEXT NOT NULL,
    jumlah REAL NOT NULL,
    satuan TEXT NOT NULL,
    harga_satuan REAL DEFAULT 0,
    total_nilai REAL DEFAULT 0,
    tanggal TEXT NOT NULL,
    dikirim_oleh TEXT DEFAULT 'Gudang Pusat Pak Agan',
    catatan TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS absensi_bahan_harian (
    id TEXT PRIMARY KEY,
    cabang_id TEXT NOT NULL,
    tanggal TEXT NOT NULL,
    bahan_id TEXT NOT NULL,
    bahan_nama TEXT NOT NULL,
    satuan TEXT NOT NULL,
    stok_awal REAL DEFAULT 0,
    kiriman_pusat REAL DEFAULT 0,
    terpakai_kasir REAL DEFAULT 0,
    sisa_sistem REAL DEFAULT 0,
    sisa_fisik REAL DEFAULT 0,
    selisih REAL DEFAULT 0,
    status TEXT DEFAULT 'cocok',
    kasir_nama TEXT,
    catatan TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS pembayaran_fixed_cost_bulanan (
    id TEXT PRIMARY KEY,
    cabang_id TEXT NOT NULL,
    periode_bulan TEXT NOT NULL,
    jenis_biaya TEXT NOT NULL,
    nama_biaya TEXT NOT NULL,
    nominal REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'belum_bayar',
    tanggal_bayar TEXT,
    metode_bayar TEXT,
    no_referensi TEXT,
    catatan TEXT,
    dibayar_oleh TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rekap_penjualan_harian (
    id TEXT PRIMARY KEY,
    tanggal TEXT NOT NULL,
    cabang_id TEXT NOT NULL,
    jumlah_nota INTEGER NOT NULL DEFAULT 0,
    omzet_kotor REAL NOT NULL DEFAULT 0,
    total_hpp REAL NOT NULL DEFAULT 0,
    tunai_masuk REAL NOT NULL DEFAULT 0,
    qris_masuk REAL NOT NULL DEFAULT 0,
    transfer_masuk REAL NOT NULL DEFAULT 0,
    shopeefood_masuk REAL NOT NULL DEFAULT 0,
    gofood_masuk REAL NOT NULL DEFAULT 0,
    grabfood_masuk REAL NOT NULL DEFAULT 0,
    kerugian_batal REAL NOT NULL DEFAULT 0,
    sumber TEXT NOT NULL DEFAULT 'live_snapshot',
    archived_at TEXT DEFAULT (datetime('now')),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE (tanggal, cabang_id)
);

-- Indexes agar D1 query cepat & irit baris baca (<< 5.000.000 rows read/hari)
CREATE INDEX IF NOT EXISTS idx_transaksi_waktu ON transaksi(waktu DESC);
CREATE INDEX IF NOT EXISTS idx_transaksi_cabang_waktu ON transaksi(cabang_id, waktu DESC);
CREATE INDEX IF NOT EXISTS idx_transaksi_shift ON transaksi(shift_id);
CREATE INDEX IF NOT EXISTS idx_transaksi_item_trx ON transaksi_item(transaksi_id);
CREATE INDEX IF NOT EXISTS idx_shift_cabang_status ON shift(cabang_id, status, waktu_buka DESC);
CREATE INDEX IF NOT EXISTS idx_absensi_cabang_tgl ON absensi(cabang_id, tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_pengeluaran_cabang_tgl ON pengeluaran_kasbon(cabang_id, tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_tabungan_kar ON tabungan_karyawan_log(karyawan_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rekap_tgl ON rekap_penjualan_harian(tanggal DESC, cabang_id);

-- Seed Kategori Menu Default (aman idempotent)
INSERT OR IGNORE INTO kategori_menu (id, nama, icon, urutan) VALUES
('6d639aab-ff78-40b3-87df-4c18a4977288', 'Serabi Bawel', 'Flame', 1),
('26606c3e-0efb-46e2-b7c5-52669da2b7e1', 'Wedang Geprek & Herbal', 'Coffee', 2),
('ccae656c-4c48-421f-aa93-efe6e5b28f43', 'Makanan & Camilan', 'Cookie', 3);

-- Seed Owner Default agar login pusat langsung aktif
INSERT OR IGNORE INTO karyawan (id, cabang_id, username, nama, role, telepon, pin_hash, password_plain, tipe_gaji, gaji_pokok, tunjangan, plafon_kasbon, is_active)
VALUES ('b75325fa-cedb-407d-a42d-9a21a05a0be8', '033131aa-c935-475c-bba5-c8d383207cdc', 'pakagan', 'Pak Agan (Owner Pusat)', 'owner', '0813-9843-1313', '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4', '1234', 'bulanan', 15000000, 5000000, 0, 1);
