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
  return `-- ==========================================
-- PostgreSQL DDL Script generated from dbdiagram layout
-- BOAS (Counseling) & RUTH Information System
-- ==========================================

CREATE TABLE IF NOT EXISTS account (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  account_type VARCHAR(50) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS client_external (
  id SERIAL PRIMARY KEY,
  input_timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  informed_consent BOOLEAN DEFAULT TRUE,
  nama_lengkap VARCHAR(255) NOT NULL,
  nama_panggilan VARCHAR(100),
  no_wa VARCHAR(50),
  email VARCHAR(255),
  kelamin VARCHAR(10),
  tempat_tanggal_lahir VARCHAR(255),
  usia INTEGER,
  status_perkawinan VARCHAR(50),
  status_mengandung VARCHAR(50),
  alamat TEXT,
  anak_keberapa VARCHAR(50),
  status_orang_tua VARCHAR(50),
  tinggal_dengan_siapa VARCHAR(100),
  agama VARCHAR(50),
  suku_bangsa VARCHAR(100),
  pendidikan_terakhir VARCHAR(50),
  pekerjaan VARCHAR(150),
  nama_instansi VARCHAR(255),
  semester_kelas VARCHAR(50),
  permintaan_atas_siapa VARCHAR(100),
  masalah_utama TEXT,
  terakhir_ke_psikolog_psikiater VARCHAR(150),
  history_psikolog_psikiater_lama TEXT,
  tanda_masalah TEXT,
  file_bukti_pembayaran VARCHAR(255),
  edited_by INTEGER REFERENCES account(id),
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS client_ruth (
  id SERIAL PRIMARY KEY,
  input_timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  informed_consent BOOLEAN DEFAULT TRUE,
  nama_lengkap VARCHAR(255) NOT NULL,
  nama_panggilan VARCHAR(100),
  no_wa VARCHAR(50),
  email VARCHAR(255),
  kelamin VARCHAR(10),
  tempat_tanggal_lahir VARCHAR(255),
  usia INTEGER,
  status_perkawinan VARCHAR(50),
  status_mengandung VARCHAR(50),
  alamat TEXT,
  anak_keberapa VARCHAR(50),
  status_orang_tua VARCHAR(50),
  tinggal_dengan_siapa VARCHAR(100),
  agama VARCHAR(50),
  suku_bangsa VARCHAR(100),
  pendidikan_terakhir VARCHAR(50),
  pekerjaan VARCHAR(150),
  nama_instansi VARCHAR(255),
  semester_kelas VARCHAR(50),
  permintaan_atas_siapa VARCHAR(100),
  masalah_utama TEXT,
  terakhir_ke_psikolog_psikiater VARCHAR(150),
  history_psikolog_psikiater_lama TEXT,
  tanda_masalah TEXT,
  file_bukti_pembayaran VARCHAR(255),
  edited_by INTEGER REFERENCES account(id),
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS calon_counselor (
  id SERIAL PRIMARY KEY,
  nama VARCHAR(255) NOT NULL,
  kelamin VARCHAR(10),
  tempat_tgl_lahir VARCHAR(255),
  no_wa VARCHAR(50),
  email VARCHAR(255),
  alamat TEXT,
  posisi VARCHAR(100),
  pengalaman TEXT,
  file_cv VARCHAR(255),
  komitmen_bulan INTEGER,
  edited_by INTEGER REFERENCES account(id),
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS counselor (
  id SERIAL PRIMARY KEY,
  account_id INTEGER REFERENCES account(id),
  tgl_diterima DATE,
  nama_lengkap VARCHAR(255) NOT NULL,
  kelamin VARCHAR(10),
  tempat_tgl_lahir VARCHAR(255),
  usia INTEGER,
  no_wa VARCHAR(50),
  email VARCHAR(255),
  alamat TEXT,
  posisi VARCHAR(100),
  pengalaman TEXT,
  file_cv VARCHAR(255),
  komitmen_bulan INTEGER,
  status_aktif BOOLEAN DEFAULT TRUE,
  edited_by INTEGER REFERENCES account(id),
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS client_external_status (
  id SERIAL PRIMARY KEY,
  client_external_id INTEGER REFERENCES client_external(id) ON DELETE CASCADE,
  tgl_masuk DATE,
  status_triase VARCHAR(50),
  status_sesi VARCHAR(50),
  edited_by INTEGER REFERENCES account(id),
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS client_external_counseling_history (
  id SERIAL PRIMARY KEY,
  client_external_id INTEGER REFERENCES client_external(id) ON DELETE CASCADE,
  counselor_id INTEGER REFERENCES counselor(id),
  tanggal DATE NOT NULL,
  jam_mulai TIME NOT NULL,
  jam_selesai TIME NOT NULL,
  inisial_klien VARCHAR(50),
  keluhan_awal TEXT,
  hasil_konseling TEXT,
  intervensi TEXT,
  sesi_lanjutan BOOLEAN DEFAULT FALSE,
  alasan_keterangan TEXT,
  catatan TEXT,
  edited_by INTEGER REFERENCES account(id),
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ruth_baby (
  id SERIAL PRIMARY KEY,
  nama VARCHAR(255) NOT NULL,
  status VARCHAR(100),
  tanggal_masuk DATE,
  tanggal_keluar DATE,
  edited_by INTEGER REFERENCES account(id),
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ruth_babysitter (
  id SERIAL PRIMARY KEY,
  account_id INTEGER REFERENCES account(id),
  nama VARCHAR(255) NOT NULL,
  tipe VARCHAR(50),
  status VARCHAR(50),
  email VARCHAR(255),
  no_wa VARCHAR(50),
  edited_by INTEGER REFERENCES account(id),
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ruth_jadwal (
  id SERIAL PRIMARY KEY,
  tanggal DATE NOT NULL,
  jam_shift VARCHAR(50),
  pengasuh_id INTEGER REFERENCES ruth_babysitter(id),
  bayi_1_id INTEGER REFERENCES ruth_baby(id),
  bayi_2_id INTEGER REFERENCES ruth_baby(id),
  bayi_3_id INTEGER REFERENCES ruth_baby(id),
  tipe_pengasuh VARCHAR(50),
  keahlian VARCHAR(100),
  catatan TEXT,
  edited_by INTEGER REFERENCES account(id),
  edited_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
`;
}
