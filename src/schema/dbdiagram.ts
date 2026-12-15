/**
 * =============================================================================
 * [DBDIAGRAM DATABASE SCHEMA & ARCHITECTURE]
 * SISTEM INFORMASI TERPADU BOAS & RUTH
 * REFER TO https://dbdiagram.io/d/6aaca2f3b73118d200b572d3
 * =============================================================================
 * File ini mengintegrasikan seluruh skema database terpadu sesuai dengan diagram
 * relational dbdiagram (account, client_external, client_ruth, calon_counselor,
 * counselor, client_external_status, client_external_counseling_history,
 * ruth_baby, ruth_babysitter, ruth_jadwal) lengkap dengan jejak audit (edited_by, edited_at).
 * =============================================================================
 */

export interface DbTableColumn {
  name: string;
  type: string;
  primaryKey?: boolean;
  foreignKey?: { table: string; column: string };
  unique?: boolean;
  nullable?: boolean;
  note?: string;
}

export interface DbTableDefinition {
  name: string;
  category: 'ACCOUNT & SYSTEM' | 'CLIENT (GFORM)' | 'COUNSELOR MANAGEMENT' | 'EXTERNAL COUNSELING' | 'RUTH';
  description: string;
  columns: DbTableColumn[];
}

export const DBDATAGRAM_TABLES: DbTableDefinition[] = [
  {
    name: 'account',
    category: 'ACCOUNT & SYSTEM',
    description: 'Tabel akun pengguna sistem (Admin, Konselor BOAS, Pengasuh RUTH)',
    columns: [
      { name: 'id', type: 'integer', primaryKey: true, note: 'Primary Key, auto-increment' },
      { name: 'name', type: 'varchar', nullable: false },
      { name: 'email', type: 'varchar', unique: true, nullable: false },
      { name: 'password', type: 'varchar', nullable: false, note: 'Argon2 / bcrypt encrypted hash' },
      { name: 'account_type', type: 'varchar', nullable: false, note: 'e.g., admin, counselor, babysitter' },
      { name: 'created_at', type: 'timestamp', nullable: false },
    ],
  },
  {
    name: 'client_external',
    category: 'CLIENT (GFORM)',
    description: 'Tabel data klien eksternal hasil sinkronisasi Google Form dan input manual',
    columns: [
      { name: 'id', type: 'integer', primaryKey: true },
      { name: 'input_timestamp', type: 'timestamp' },
      { name: 'informed_consent', type: 'boolean' },
      { name: 'nama_lengkap', type: 'varchar', nullable: false },
      { name: 'nama_panggilan', type: 'varchar' },
      { name: 'no_wa', type: 'varchar' },
      { name: 'email', type: 'varchar' },
      { name: 'kelamin', type: 'varchar' },
      { name: 'tempat_tanggal_lahir', type: 'varchar' },
      { name: 'usia', type: 'integer' },
      { name: 'status_perkawinan', type: 'varchar' },
      { name: 'status_mengandung', type: 'varchar' },
      { name: 'alamat', type: 'text' },
      { name: 'anak_keberapa', type: 'varchar' },
      { name: 'status_orang_tua', type: 'varchar' },
      { name: 'tinggal_dengan_siapa', type: 'varchar' },
      { name: 'agama', type: 'varchar' },
      { name: 'suku_bangsa', type: 'varchar' },
      { name: 'pendidikan_terakhir', type: 'varchar' },
      { name: 'pekerjaan', type: 'varchar' },
      { name: 'nama_instansi', type: 'varchar' },
      { name: 'semester_kelas', type: 'varchar' },
      { name: 'permintaan_atas_siapa', type: 'varchar' },
      { name: 'masalah_utama', type: 'text' },
      { name: 'terakhir_ke_psikolog_psikiater', type: 'varchar' },
      { name: 'history_psikolog_psikiater_lama', type: 'text' },
      { name: 'riwayat_obat', type: 'text', note: 'Riwayat obat/pengobatan dari konselor/psikiater sebelumnya' },
      { name: 'tanda_masalah', type: 'text' },
      { name: 'file_bukti_pembayaran', type: 'varchar' },
      { name: 'edited_by', type: 'integer', foreignKey: { table: 'account', column: 'id' }, note: 'Audit editor' },
      { name: 'edited_at', type: 'timestamp', note: 'Audit timestamp' },
    ],
  },
  {
    name: 'client_ruth',
    category: 'CLIENT (GFORM)',
    description: 'Tabel data klien binaan RUTH hasil registrasi dan intake khusus',
    columns: [
      { name: 'id', type: 'integer', primaryKey: true },
      { name: 'input_timestamp', type: 'timestamp' },
      { name: 'informed_consent', type: 'boolean' },
      { name: 'nama_lengkap', type: 'varchar', nullable: false },
      { name: 'nama_panggilan', type: 'varchar' },
      { name: 'no_wa', type: 'varchar' },
      { name: 'email', type: 'varchar' },
      { name: 'kelamin', type: 'varchar' },
      { name: 'tempat_tanggal_lahir', type: 'varchar' },
      { name: 'usia', type: 'integer' },
      { name: 'status_perkawinan', type: 'varchar' },
      { name: 'status_mengandung', type: 'varchar' },
      { name: 'alamat', type: 'text' },
      { name: 'anak_keberapa', type: 'varchar' },
      { name: 'status_orang_tua', type: 'varchar' },
      { name: 'tinggal_dengan_siapa', type: 'varchar' },
      { name: 'agama', type: 'varchar' },
      { name: 'suku_bangsa', type: 'varchar' },
      { name: 'pendidikan_terakhir', type: 'varchar' },
      { name: 'pekerjaan', type: 'varchar' },
      { name: 'nama_instansi', type: 'varchar' },
      { name: 'semester_kelas', type: 'varchar' },
      { name: 'permintaan_atas_siapa', type: 'varchar' },
      { name: 'masalah_utama', type: 'text' },
      { name: 'terakhir_ke_psikolog_psikiater', type: 'varchar' },
      { name: 'history_psikolog_psikiater_lama', type: 'text' },
      { name: 'tanda_masalah', type: 'text' },
      { name: 'file_bukti_pembayaran', type: 'varchar' },
      { name: 'edited_by', type: 'integer', foreignKey: { table: 'account', column: 'id' }, note: 'Audit editor' },
      { name: 'edited_at', type: 'timestamp', note: 'Audit timestamp' },
    ],
  },
  {
    name: 'calon_counselor',
    category: 'COUNSELOR MANAGEMENT',
    description: 'Tabel pendaftar / pelamar calon konselor kesehatan mental BOAS',
    columns: [
      { name: 'id', type: 'integer', primaryKey: true },
      { name: 'nama', type: 'varchar', nullable: false },
      { name: 'kelamin', type: 'varchar' },
      { name: 'tempat_tgl_lahir', type: 'varchar' },
      { name: 'no_wa', type: 'varchar' },
      { name: 'email', type: 'varchar' },
      { name: 'alamat', type: 'text' },
      { name: 'posisi', type: 'varchar' },
      { name: 'pengalaman', type: 'text' },
      { name: 'file_cv', type: 'varchar' },
      { name: 'komitmen_bulan', type: 'integer' },
      { name: 'edited_by', type: 'integer', foreignKey: { table: 'account', column: 'id' } },
      { name: 'edited_at', type: 'timestamp' },
    ],
  },
  {
    name: 'counselor',
    category: 'COUNSELOR MANAGEMENT',
    description: 'Tabel konselor aktif yang telah disetujui / diterima praktik di BOAS',
    columns: [
      { name: 'id', type: 'integer', primaryKey: true },
      { name: 'account_id', type: 'integer', foreignKey: { table: 'account', column: 'id' }, note: 'Link to account table for login' },
      { name: 'tgl_diterima', type: 'date' },
      { name: 'nama_lengkap', type: 'varchar', nullable: false },
      { name: 'kelamin', type: 'varchar' },
      { name: 'tempat_tgl_lahir', type: 'varchar' },
      { name: 'usia', type: 'integer' },
      { name: 'no_wa', type: 'varchar' },
      { name: 'email', type: 'varchar' },
      { name: 'alamat', type: 'text' },
      { name: 'posisi', type: 'varchar' },
      { name: 'pengalaman', type: 'text' },
      { name: 'file_cv', type: 'varchar' },
      { name: 'komitmen_bulan', type: 'integer' },
      { name: 'status_aktif', type: 'boolean' },
      { name: 'edited_by', type: 'integer', foreignKey: { table: 'account', column: 'id' } },
      { name: 'edited_at', type: 'timestamp' },
    ],
  },
  {
    name: 'client_external_status',
    category: 'EXTERNAL COUNSELING',
    description: 'Tabel status triase klinis dan status sesi berjalan klien eksternal',
    columns: [
      { name: 'id', type: 'integer', primaryKey: true },
      { name: 'client_external_id', type: 'integer', foreignKey: { table: 'client_external', column: 'id' }, note: 'FK to client_external to avoid redundant data' },
      { name: 'tgl_masuk', type: 'date' },
      { name: 'status_triase', type: 'varchar' },
      { name: 'status_sesi', type: 'varchar' },
      { name: 'edited_by', type: 'integer', foreignKey: { table: 'account', column: 'id' } },
      { name: 'edited_at', type: 'timestamp' },
    ],
  },
  {
    name: 'client_external_counseling_history',
    category: 'EXTERNAL COUNSELING',
    description: 'Tabel logbook riwayat catatan konseling, diagnosa, dan intervensi klinis',
    columns: [
      { name: 'id', type: 'integer', primaryKey: true },
      { name: 'client_external_id', type: 'integer', foreignKey: { table: 'client_external', column: 'id' } },
      { name: 'counselor_id', type: 'integer', foreignKey: { table: 'counselor', column: 'id' } },
      { name: 'tanggal', type: 'date' },
      { name: 'jam_mulai', type: 'time' },
      { name: 'jam_selesai', type: 'time' },
      { name: 'inisial_klien', type: 'varchar' },
      { name: 'keluhan_awal', type: 'text' },
      { name: 'hasil_konseling', type: 'text' },
      { name: 'intervensi', type: 'text' },
      { name: 'sesi_lanjutan', type: 'boolean' },
      { name: 'alasan_keterangan', type: 'text' },
      { name: 'catatan', type: 'text' },
      { name: 'edited_by', type: 'integer', foreignKey: { table: 'account', column: 'id' } },
      { name: 'edited_at', type: 'timestamp' },
    ],
  },
  {
    name: 'ruth_baby',
    category: 'RUTH',
    description: 'Tabel data bayi yang dirawat di Yayasan RUTH',
    columns: [
      { name: 'id', type: 'integer', primaryKey: true },
      { name: 'nama', type: 'varchar', nullable: false },
      { name: 'status', type: 'varchar' },
      { name: 'tanggal_masuk', type: 'date' },
      { name: 'tanggal_keluar', type: 'date' },
      { name: 'edited_by', type: 'integer', foreignKey: { table: 'account', column: 'id' } },
      { name: 'edited_at', type: 'timestamp' },
    ],
  },
  {
    name: 'ruth_babysitter',
    category: 'RUTH',
    description: 'Tabel pengasuh bayi RUTH (Tetap, Shift, Volunteer)',
    columns: [
      { name: 'id', type: 'integer', primaryKey: true },
      { name: 'account_id', type: 'integer', foreignKey: { table: 'account', column: 'id' }, note: 'Link to account table for login' },
      { name: 'nama', type: 'varchar', nullable: false },
      { name: 'tipe', type: 'varchar' },
      { name: 'status', type: 'varchar' },
      { name: 'email', type: 'varchar' },
      { name: 'no_wa', type: 'varchar' },
      { name: 'edited_by', type: 'integer', foreignKey: { table: 'account', column: 'id' } },
      { name: 'edited_at', type: 'timestamp' },
    ],
  },
  {
    name: 'ruth_jadwal',
    category: 'RUTH',
    description: 'Tabel jadwal shift pengasuhan bayi RUTH beserta penugasan bayi binaan',
    columns: [
      { name: 'id', type: 'integer', primaryKey: true },
      { name: 'tanggal', type: 'date' },
      { name: 'jam_shift', type: 'varchar' },
      { name: 'pengasuh_id', type: 'integer', foreignKey: { table: 'ruth_babysitter', column: 'id' } },
      { name: 'bayi_1_id', type: 'integer', foreignKey: { table: 'ruth_baby', column: 'id' } },
      { name: 'bayi_2_id', type: 'integer', foreignKey: { table: 'ruth_baby', column: 'id' } },
      { name: 'bayi_3_id', type: 'integer', foreignKey: { table: 'ruth_baby', column: 'id' } },
      { name: 'tipe_pengasuh', type: 'varchar' },
      { name: 'keahlian', type: 'varchar' },
      { name: 'catatan', type: 'text' },
      { name: 'edited_by', type: 'integer', foreignKey: { table: 'account', column: 'id' } },
      { name: 'edited_at', type: 'timestamp' },
    ],
  },
];

/**
 * SQL DDL Schema generator matching PostgreSQL syntax
 */
export function generateSqlDdlSchema(): string {
  return `-- =============================================================================
-- POSTGRESQL PRODUCTION DDL & OPTIMIZATION SCRIPT
-- SISTEM INFORMASI TERPADU BOAS (Kesehatan Mental) & RUTH (Pengasuhan Bayi)
-- Compatible with: PostgreSQL 14+, Layerbase, Supabase, Neon, Cloud SQL, Railway
-- =============================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================================
-- 2. CORE AUTHENTICATION & ACCESS CONTROL
-- =============================================================================

CREATE TABLE IF NOT EXISTS account (
  id VARCHAR(100) PRIMARY KEY,
  username VARCHAR(100) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) DEFAULT '',
  password VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'counselor',
  account_type VARCHAR(50) NOT NULL DEFAULT 'counselor',
  mode VARCHAR(20) NOT NULL DEFAULT 'BOAS',
  avatar TEXT DEFAULT '',
  permissions JSONB DEFAULT '{}'::jsonb,
  token_version INTEGER DEFAULT 1,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_account_username ON account (username);
CREATE INDEX IF NOT EXISTS idx_account_role ON account (role);
CREATE INDEX IF NOT EXISTS idx_account_mode ON account (mode);

-- =============================================================================
-- 3. BOAS CLIENT MANAGEMENT (GFORM INTAKE & SCHEDULING)
-- =============================================================================

CREATE TABLE IF NOT EXISTS client_external (
  id VARCHAR(100) PRIMARY KEY,
  input_timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  informed_consent BOOLEAN DEFAULT TRUE,
  nama_lengkap VARCHAR(255) NOT NULL,
  nama_panggilan VARCHAR(100) DEFAULT '',
  no_wa VARCHAR(50) DEFAULT '',
  email VARCHAR(255) DEFAULT '',
  kelamin VARCHAR(10) DEFAULT '',
  tempat_tanggal_lahir VARCHAR(255) DEFAULT '',
  usia INTEGER DEFAULT 0,
  status_perkawinan VARCHAR(50) DEFAULT '',
  status_mengandung VARCHAR(50) DEFAULT '',
  alamat TEXT DEFAULT '',
  anak_keberapa VARCHAR(50) DEFAULT '',
  status_orang_tua VARCHAR(50) DEFAULT '',
  tinggal_dengan_siapa VARCHAR(100) DEFAULT '',
  agama VARCHAR(50) DEFAULT '',
  suku_bangsa VARCHAR(100) DEFAULT '',
  pendidikan_terakhir VARCHAR(50) DEFAULT '',
  pekerjaan VARCHAR(150) DEFAULT '',
  nama_instansi VARCHAR(255) DEFAULT '',
  semester_kelas VARCHAR(50) DEFAULT '',
  permintaan_atas_siapa VARCHAR(100) DEFAULT '',
  masalah_utama TEXT DEFAULT '',
  terakhir_ke_psikolog_psikiater VARCHAR(150) DEFAULT '',
  history_psikolog_psikiater_lama TEXT DEFAULT '',
  riwayat_obat TEXT DEFAULT '',
  tanda_masalah TEXT DEFAULT '',
  file_bukti_pembayaran VARCHAR(255) DEFAULT '',
  source VARCHAR(50) DEFAULT 'Manual_Input',
  client_category VARCHAR(50) DEFAULT 'client_external',
  data_hash VARCHAR(128) DEFAULT '',
  
  -- Scheduling & Triage linkage
  status_triase VARCHAR(50) DEFAULT 'Belum Ditentukan',
  status_sesi VARCHAR(50) DEFAULT 'Menunggu Sesi',
  pj_konselor VARCHAR(255) DEFAULT '',
  konselor_id VARCHAR(100) DEFAULT '',
  tanggal_jadwal DATE,
  jam_mulai TIME,
  jam_selesai TIME,
  jam_sesi VARCHAR(50) DEFAULT '',
  tempat_konseling VARCHAR(255) DEFAULT '',
  online_offline VARCHAR(50) DEFAULT 'Offline',
  folder_id VARCHAR(100) DEFAULT '',
  catatan_jadwal TEXT DEFAULT '',
  jumlah_sesi INTEGER DEFAULT 0,
  
  record_kind VARCHAR(30) DEFAULT 'penjadwalan',
  tgl_masuk VARCHAR(50) DEFAULT '',
  tipe_klien VARCHAR(50) DEFAULT '',
  formulir_klien_id VARCHAR(100) DEFAULT '',
  client_external_id VARCHAR(100) DEFAULT '',
  raw_data JSONB DEFAULT '{}'::jsonb,
  
  -- Auditing
  edited_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_client_external_triase ON client_external (status_triase);
CREATE INDEX IF NOT EXISTS idx_client_external_sesi ON client_external (status_sesi);
CREATE INDEX IF NOT EXISTS idx_client_external_pj_konselor ON client_external (pj_konselor);
CREATE INDEX IF NOT EXISTS idx_client_external_tanggal_jadwal ON client_external (tanggal_jadwal);
CREATE INDEX IF NOT EXISTS idx_client_external_nama ON client_external (nama_lengkap);

CREATE TABLE IF NOT EXISTS folders_klien (
  id VARCHAR(100) PRIMARY KEY,
  klien_id VARCHAR(100) NOT NULL,
  nama_klien VARCHAR(255) NOT NULL,
  nama_folder VARCHAR(255) NOT NULL,
  catatan TEXT DEFAULT '',
  status_triase VARCHAR(50) DEFAULT '',
  pj_konselor VARCHAR(255) DEFAULT '',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  raw_data JSONB DEFAULT '{}'::jsonb,
  edited_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_folders_klien_klien_id ON folders_klien (klien_id);

CREATE TABLE IF NOT EXISTS client_ruth (
  id VARCHAR(100) PRIMARY KEY,
  input_timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  informed_consent BOOLEAN DEFAULT TRUE,
  nama_lengkap VARCHAR(255) NOT NULL,
  nama_panggilan VARCHAR(100) DEFAULT '',
  no_wa VARCHAR(50) DEFAULT '',
  email VARCHAR(255) DEFAULT '',
  kelamin VARCHAR(10) DEFAULT '',
  tempat_tanggal_lahir VARCHAR(255) DEFAULT '',
  usia INTEGER DEFAULT 0,
  status_perkawinan VARCHAR(50) DEFAULT '',
  status_mengandung VARCHAR(50) DEFAULT '',
  alamat TEXT DEFAULT '',
  anak_keberapa VARCHAR(50) DEFAULT '',
  status_orang_tua VARCHAR(50) DEFAULT '',
  tinggal_dengan_siapa VARCHAR(100) DEFAULT '',
  agama VARCHAR(50) DEFAULT '',
  suku_bangsa VARCHAR(100) DEFAULT '',
  pendidikan_terakhir VARCHAR(50) DEFAULT '',
  pekerjaan VARCHAR(150) DEFAULT '',
  nama_instansi VARCHAR(255) DEFAULT '',
  semester_kelas VARCHAR(50) DEFAULT '',
  permintaan_atas_siapa VARCHAR(100) DEFAULT '',
  masalah_utama TEXT DEFAULT '',
  terakhir_ke_psikolog_psikiater VARCHAR(150) DEFAULT '',
  history_psikolog_psikiater_lama TEXT DEFAULT '',
  tanda_masalah TEXT DEFAULT '',
  file_bukti_pembayaran VARCHAR(255) DEFAULT '',
  data_hash VARCHAR(128) DEFAULT '',
  edited_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_client_ruth_nama ON client_ruth (nama_lengkap);

-- =============================================================================
-- 4. COUNSELOR RECRUITMENT & ACTIVE ROSTER
-- =============================================================================

CREATE TABLE IF NOT EXISTS calon_counselor (
  id VARCHAR(100) PRIMARY KEY,
  nama VARCHAR(255) NOT NULL,
  kelamin VARCHAR(10) DEFAULT '',
  tempat_tgl_lahir VARCHAR(255) DEFAULT '',
  no_wa VARCHAR(50) DEFAULT '',
  email VARCHAR(255) DEFAULT '',
  alamat TEXT DEFAULT '',
  posisi VARCHAR(100) DEFAULT '',
  pengalaman TEXT DEFAULT '',
  file_cv VARCHAR(255) DEFAULT '',
  komitmen_bulan INTEGER DEFAULT 0,
  file_cv_komitmen_bulan VARCHAR(255) DEFAULT '',
  status_seleksi VARCHAR(50) DEFAULT 'Pending',
  data_hash VARCHAR(128) DEFAULT '',
  raw_data JSONB DEFAULT '{}'::jsonb,
  edited_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_calon_counselor_status ON calon_counselor (status_seleksi);

CREATE TABLE IF NOT EXISTS counselor (
  id VARCHAR(100) PRIMARY KEY,
  account_id VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  tgl_diterima DATE,
  nama VARCHAR(255) NOT NULL,
  nama_lengkap VARCHAR(255) DEFAULT '',
  kelamin VARCHAR(10) DEFAULT '',
  tempat_tgl_lahir VARCHAR(255) DEFAULT '',
  usia INTEGER DEFAULT 0,
  no_wa VARCHAR(50) DEFAULT '',
  email VARCHAR(255) DEFAULT '',
  alamat TEXT DEFAULT '',
  posisi VARCHAR(100) DEFAULT '',
  keahlian_spesialisasi VARCHAR(255) DEFAULT '',
  pengalaman TEXT DEFAULT '',
  file_cv VARCHAR(255) DEFAULT '',
  komitmen_bulan INTEGER DEFAULT 0,
  status_aktif VARCHAR(20) DEFAULT 'Aktif',
  status_aktif_bool BOOLEAN DEFAULT TRUE,
  asal_calon_id VARCHAR(100) REFERENCES calon_counselor(id) ON DELETE SET NULL,
  data_hash VARCHAR(128) DEFAULT '',
  raw_data JSONB DEFAULT '{}'::jsonb,
  edited_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_counselor_status_aktif ON counselor (status_aktif);
CREATE INDEX IF NOT EXISTS idx_counselor_account_id ON counselor (account_id);

-- =============================================================================
-- 5. COUNSELING LOGBOOK & CLINICAL RECORDS
-- =============================================================================

CREATE TABLE IF NOT EXISTS client_external_status (
  id VARCHAR(100) PRIMARY KEY,
  client_external_id VARCHAR(100) REFERENCES client_external(id) ON DELETE CASCADE,
  tgl_masuk DATE,
  status_triase VARCHAR(50) DEFAULT 'Belum Ditentukan',
  status_sesi VARCHAR(50) DEFAULT 'Menunggu Sesi',
  edited_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_client_ext_status_client ON client_external_status (client_external_id);

CREATE TABLE IF NOT EXISTS client_external_counseling_history (
  id VARCHAR(100) PRIMARY KEY,
  jadwal_id VARCHAR(100),
  folder_id VARCHAR(100) REFERENCES folders_klien(id) ON DELETE SET NULL,
  klien_id VARCHAR(100),
  client_external_id VARCHAR(100) REFERENCES client_external(id) ON DELETE CASCADE,
  counselor_id VARCHAR(100) REFERENCES counselor(id) ON DELETE SET NULL,
  nama_konselor VARCHAR(255) DEFAULT '',
  tanggal DATE NOT NULL,
  jam_mulai TIME NOT NULL,
  jam_selesai TIME NOT NULL,
  inisial_klien VARCHAR(50) DEFAULT '',
  keluhan_awal TEXT DEFAULT '',
  hasil_konseling TEXT DEFAULT '',
  intervensi TEXT DEFAULT '',
  riwayat_obat TEXT DEFAULT '',
  sesi_lanjutan VARCHAR(10) DEFAULT 'Tidak',
  alasan_keterangan TEXT DEFAULT '',
  catatan TEXT DEFAULT '',
  sesi_ke INTEGER DEFAULT 1,
  data_hash VARCHAR(128) DEFAULT '',
  raw_data JSONB DEFAULT '{}'::jsonb,
  edited_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_counseling_history_client ON client_external_counseling_history (client_external_id);
CREATE INDEX IF NOT EXISTS idx_counseling_history_counselor ON client_external_counseling_history (counselor_id);
CREATE INDEX IF NOT EXISTS idx_counseling_history_tanggal ON client_external_counseling_history (tanggal);

-- =============================================================================
-- 6. YAYASAN RUTH INFANT CARE & SHIFT SCHEDULING
-- =============================================================================

CREATE TABLE IF NOT EXISTS ruth_baby (
  id VARCHAR(100) PRIMARY KEY,
  nama VARCHAR(255) NOT NULL,
  tempat_tanggal_lahir VARCHAR(255) DEFAULT '',
  tanggal_masuk DATE NOT NULL,
  tanggal_keluar DATE,
  berat_badan_kg NUMERIC(5,2) DEFAULT 0,
  tinggi_badan_cm NUMERIC(5,2) DEFAULT 0,
  panjang_badan_cm NUMERIC(5,2) DEFAULT 0,
  status VARCHAR(100) DEFAULT 'Tinggal Di Yayasan',
  catatan_medis TEXT DEFAULT '',
  data_hash VARCHAR(128) DEFAULT '',
  raw_data JSONB DEFAULT '{}'::jsonb,
  edited_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ruth_baby_status ON ruth_baby (status);
CREATE INDEX IF NOT EXISTS idx_ruth_baby_tgl_masuk ON ruth_baby (tanggal_masuk);

CREATE TABLE IF NOT EXISTS ruth_babysitter (
  id VARCHAR(100) PRIMARY KEY,
  account_id VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  nama VARCHAR(255) NOT NULL,
  tipe VARCHAR(50) DEFAULT 'Tetap',
  status VARCHAR(50) DEFAULT 'Aktif',
  is_trained BOOLEAN DEFAULT TRUE,
  training_status VARCHAR(50) DEFAULT 'Sudah Ditraining',
  jam_manual NUMERIC(6,2) DEFAULT 0,
  total_jam_asuh NUMERIC(6,2) DEFAULT 0,
  tempat_tanggal_lahir VARCHAR(255) DEFAULT '',
  alamat TEXT DEFAULT '',
  email VARCHAR(255) DEFAULT '',
  no_wa VARCHAR(50) DEFAULT '',
  data_hash VARCHAR(128) DEFAULT '',
  raw_data JSONB DEFAULT '{}'::jsonb,
  edited_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ruth_babysitter_status ON ruth_babysitter (status);
CREATE INDEX IF NOT EXISTS idx_ruth_babysitter_account ON ruth_babysitter (account_id);

CREATE TABLE IF NOT EXISTS ruth_jadwal (
  id VARCHAR(100) PRIMARY KEY,
  tanggal DATE NOT NULL,
  pengasuh VARCHAR(255) DEFAULT '',
  nama_pengasuh VARCHAR(255) DEFAULT '',
  pengasuh_id VARCHAR(100) REFERENCES ruth_babysitter(id) ON DELETE SET NULL,
  bayi_1_id VARCHAR(100) REFERENCES ruth_baby(id) ON DELETE SET NULL,
  bayi_2_id VARCHAR(100) REFERENCES ruth_baby(id) ON DELETE SET NULL,
  bayi_3_id VARCHAR(100) REFERENCES ruth_baby(id) ON DELETE SET NULL,
  bayi_1 VARCHAR(255) DEFAULT '',
  bayi_2 VARCHAR(255) DEFAULT '',
  bayi_3 VARCHAR(255) DEFAULT '',
  shift VARCHAR(50) DEFAULT '',
  jam_shift VARCHAR(50) DEFAULT '',
  shift_jam_manual VARCHAR(50) DEFAULT '',
  durasi_jam NUMERIC(4,2) DEFAULT 8,
  status VARCHAR(50) DEFAULT 'Hadir',
  tipe_pengasuh VARCHAR(50) DEFAULT 'Tetap',
  keahlian VARCHAR(100) DEFAULT '',
  catatan TEXT DEFAULT '',
  data_hash VARCHAR(128) DEFAULT '',
  raw_data JSONB DEFAULT '{}'::jsonb,
  edited_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ruth_jadwal_tanggal ON ruth_jadwal (tanggal);
CREATE INDEX IF NOT EXISTS idx_ruth_jadwal_pengasuh ON ruth_jadwal (pengasuh_id);
CREATE INDEX IF NOT EXISTS idx_ruth_jadwal_shift ON ruth_jadwal (shift);

-- =============================================================================
-- 7. AUDIT LOGS, ARCHIVE & SECURITY BACKUPS
-- =============================================================================

CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(100) PRIMARY KEY,
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  actor_name VARCHAR(255) NOT NULL,
  actor_role VARCHAR(50) NOT NULL,
  action VARCHAR(50) DEFAULT '',
  action_type VARCHAR(50) NOT NULL,
  entity VARCHAR(100) DEFAULT '',
  entity_type VARCHAR(100) NOT NULL,
  record_id VARCHAR(100) DEFAULT '',
  entity_id VARCHAR(100) DEFAULT '',
  details TEXT NOT NULL,
  integrity_hash VARCHAR(128) DEFAULT '',
  ip_address VARCHAR(50) DEFAULT '127.0.0.1'
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs (actor_name);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action_type);
-- FR-4.1: audit_logs UPDATE and DELETE mutations are blocked at database level via trg_audit_logs_immutable trigger.

CREATE TABLE IF NOT EXISTS password_reset_requests (
  id VARCHAR(100) PRIMARY KEY,
  username VARCHAR(100) NOT NULL,
  nama VARCHAR(255) DEFAULT '',
  email VARCHAR(255) DEFAULT '',
  mode VARCHAR(20) DEFAULT 'ALL',
  status VARCHAR(50) DEFAULT 'Menunggu Reset',
  catatan TEXT DEFAULT '',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMP WITH TIME ZONE,
  resolved_by VARCHAR(100) REFERENCES account(id) ON DELETE SET NULL,
  new_password VARCHAR(255)
);

CREATE INDEX IF NOT EXISTS idx_pwd_reset_status ON password_reset_requests (status);

CREATE TABLE IF NOT EXISTS database_backups (
  id VARCHAR(100) PRIMARY KEY,
  filename VARCHAR(255) NOT NULL,
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  created_by VARCHAR(255) NOT NULL,
  scope VARCHAR(20) DEFAULT 'ALL',
  encryption_algorithm VARCHAR(50) DEFAULT 'AES-256-GCM',
  sha256_checksum VARCHAR(128) NOT NULL,
  records_count INTEGER DEFAULT 0,
  size_bytes BIGINT DEFAULT 0,
  package_data JSONB
);

CREATE TABLE IF NOT EXISTS arsip_records (
  id VARCHAR(100) PRIMARY KEY,
  original_id VARCHAR(100) NOT NULL,
  module VARCHAR(20) NOT NULL,
  category VARCHAR(100) NOT NULL,
  title VARCHAR(255) NOT NULL,
  subtitle VARCHAR(255) DEFAULT '',
  data JSONB NOT NULL,
  archived_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  archived_by VARCHAR(255) NOT NULL,
  reason TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_arsip_module_cat ON arsip_records (module, category);
`;
}
