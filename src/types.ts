/**
 * =============================================================================
 * DEVELOPER ARCHITECTURE GUIDE
 * SISTEM INFORMASI TERPADU BOAS & RUTH
 * =============================================================================
 * File ini mendefinisikan struktur data terpadu (TypeScript Interfaces & Types)
 * untuk modul BOAS (Konseling Kesehatan Mental) dan RUTH (Pengasuhan Bayi).
 * 
 * 1. HAK AKSES PERAN (UserRole):
 *    - 'admin': Head Admin.
 *    - 'counselor': Konselor Terpadu (BOAS & RUTH sama, tidak dipisahkan).
 *    - 'counselor_boas': Admin BOAS.
 *    - 'counselor_ruth': Admin RUTH.
 *    - 'ruth_coordinator': Koordinator Pengasuh / Relawan RUTH.
 * 
 * 2. KLASIFIKASI TRIASE KLIEN (StatusTriase):
 *    - 'Kode Hijau' : Kasus ringan / stabil, konseling rutin preventif.
 *    - 'Kode Kuning': Kasus sedang, memerlukan perhatian dan penjadwalan prioritas.
 *    - 'Kode Merah' : Kasus darurat / akut / krisis, membutuhkan intervensi segera.
 *    - 'Kode Hitam' : Krisis berat / dekompensasi berat / penanganan khusus.
 * 
 * 3. STATUS SESI KONSELING (StatusSesi):
 *    - 'Menunggu Sesi' | 'Aktif Konseling' | 'Selesai'
 * =============================================================================
 */

export type AppMode = 'BOAS' | 'RUTH';

export type UserRole = 
  | 'admin' 
  | 'counselor'
  | 'counselor_boas' 
  | 'counselor_ruth'
  | 'boas_counselor' 
  | 'ruth_coordinator'
  | 'boas_intake'
  | 'security_auditor';

export type ActiveTab = 
  | 'dashboard'
  | 'penjadwalan-klien'
  | 'daftar-konselor'
  | 'calon-konselor'
  | 'laporan-sesi-konseling'
  | 'formulir-klien'
  | 'arsip-boas'
  | 'data-pengasuh'
  | 'data-bayi'
  | 'jadwal-pengasuh'
  | 'arsip-ruth'
  | 'security-backup'
  | 'audit-logs';

export interface ArchivedItem {
  id: string;
  original_id: string;
  module: AppMode;
  category: string;
  title: string;
  subtitle: string;
  data: any;
  archived_at: string;
  archived_by: string;
  reason?: string;
}

export interface UserPermissions {
  can_view_audit_trail?: boolean;
  can_create_account?: boolean;
  can_reset_password?: boolean;
  can_manage_backup?: boolean;
  can_delete_account?: boolean;
}

export interface UserAccount {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  mode: AppMode;
  avatar: string;
  email: string;
  password?: string;
  account_type?: 'admin' | 'counselor' | 'babysitter' | string;
  created_at?: string;
  permissions?: UserPermissions;
  token_version?: number;
}

export interface PasswordResetRequest {
  id: string;
  username: string;
  nama?: string;
  email?: string;
  mode: 'BOAS' | 'RUTH' | 'HEAD_ADMIN' | 'ALL';
  status: 'Menunggu Reset' | 'Selesai';
  catatan?: string;
  created_at: string;
  resolved_at?: string;
  resolved_by?: string;
  new_password?: string;
}

// ================= BOAS SCHEMATIC ENTITIES =================

export type StatusTriase = 'Kode Hijau' | 'Kode Kuning' | 'Kode Merah' | 'Kode Hitam' | 'Belum Ditentukan';
export type StatusSesi = 'Menunggu Sesi' | 'Aktif Konseling' | 'Selesai';
export type TipeKlien = 'Klien External' | 'Klien Ruth';

export interface PenjadwalanKlien {
  id: string;
  nama: string;
  tgl_masuk: string;
  alamat: string;
  email: string;
  kelamin: 'L' | 'P';
  tipe_klien?: TipeKlien;
  status_triase: StatusTriase;
  status_sesi: StatusSesi;
  jumlah_sesi?: number;
  formulir_klien_id?: string;
  client_external_id?: number | string;
  pj_konselor?: string; // P. Jawab Konselor (Lead counselor)
  konselor_id?: string;
  tanggal_jadwal?: string;
  jam_mulai?: string;
  jam_selesai?: string;
  jam_sesi?: string;
  tempat_konseling?: string;
  online_offline?: 'Online' | 'Offline' | string;
  folder_id?: string;
  catatan_jadwal?: string;
  data_hash?: string;
  created_at?: string;
  updated_at?: string;
  // Auditing fields from dbdiagram
  edited_by?: number | string;
  edited_at?: string;

  // Relational fields from dbdiagram (client_external & client_ruth)
  nama_lengkap?: string;
  nama_panggilan?: string;
  no_wa?: string;
  tempat_tanggal_lahir?: string;
  usia?: number | string;
  status_perkawinan?: string;
  status_mengandung?: string;
  anak_keberapa?: string;
  status_orang_tua?: string;
  tinggal_dengan_siapa?: string;
  agama?: string;
  suku_bangsa?: string;
  pendidikan_terakhir?: string;
  pekerjaan?: string;
  nama_instansi?: string;
  semester_kelas?: string;
  permintaan_atas_siapa?: string;
  masalah_utama?: string;
  terakhir_ke_psikolog_psikiater?: string;
  history_psikolog_psikiater_lama?: string;
  riwayat_obat?: string;
  tanda_masalah?: string;
  file_bukti_pembayaran?: string;
  informed_consent?: boolean;
}

export type DataKlien = PenjadwalanKlien;

export interface DaftarKonselor {
  id: string;
  nama: string;
  nama_lengkap?: string;
  kelamin: 'L' | 'P';
  tempat_tgl_lahir?: string;
  usia?: number;
  no_wa: string;
  email: string;
  alamat?: string;
  posisi?: string;
  keahlian_spesialisasi?: string;
  pengalaman?: string;
  file_cv?: string;
  komitmen_bulan?: number;
  status_aktif: 'Aktif' | 'Cuti' | 'Nonaktif';
  status_aktif_bool?: boolean;
  asal_calon_id?: string;
  account_id?: number | string;
  tgl_diterima?: string;
  created_at?: string;
  updated_at?: string;
  // Auditing fields from dbdiagram
  edited_by?: number | string;
  edited_at?: string;
  data_hash?: string;
}

export interface FolderKlien {
  id: string;
  klien_id: string;
  nama_klien: string;
  nama_folder: string;
  catatan?: string;
  status_triase?: StatusTriase;
  pj_konselor?: string;
  allowed_counselors?: string[];
  created_at?: string;
  updated_at?: string;
  edited_by?: number | string;
  edited_at?: string;
}

export interface CalonKonselor {
  id: string;
  nama: string;
  kelamin: 'L' | 'P';
  tempat_tgl_lahir: string;
  no_wa: string;
  email: string;
  alamat: string;
  posisi: string;
  pengalaman: string;
  file_cv?: string;
  komitmen_bulan?: number;
  file_cv_komitmen_bulan: string;
  status_seleksi: 'Screening Dokumen' | 'Interview' | 'Lolos Seleksi' | 'Pending' | 'Ditolak';
  data_hash?: string;
  created_at?: string;
  updated_at?: string;
  // Auditing fields from dbdiagram
  edited_by?: number | string;
  edited_at?: string;
}

export interface LaporanSesiKonseling {
  id: string;
  jadwal_id?: string;
  folder_id?: string;
  klien_id?: string;
  client_external_id?: number | string;
  counselor_id?: number | string;
  jam_mulai: string;
  jam_selesai: string;
  inisial_klien: string;
  tanggal: string;
  nama_konselor: string;
  keluhan_awal: string;
  hasil_konseling: string;
  intervensi?: string;
  riwayat_obat?: string;
  sesi_lanjutan: 'Ya' | 'Tidak';
  alasan_keterangan?: string;
  catatan?: string;
  sesi_ke?: number;
  data_hash?: string;
  created_at?: string;
  updated_at?: string;
  // Auditing fields from dbdiagram
  edited_by?: number | string;
  edited_at?: string;
}

export type RiwayatKonselor = LaporanSesiKonseling;

export interface FormulirKlien {
  id: string;
  timestamp: string;
  input_timestamp?: string;
  informed_consent: boolean;
  nama_lengkap: string;
  nama_panggilan: string;
  no_wa: string;
  email: string;
  kelamin: 'L' | 'P';
  tempat_tanggal_lahir: string;
  usia: number;
  status_perkawinan: 'Belum Menikah' | 'Menikah' | 'Cerai Hidup' | 'Cerai Mati';
  status_mengandung: 'Tidak' | 'Trimester 1' | 'Trimester 2' | 'Trimester 3' | 'Pasca Melahirkan';
  alamat: string;
  anak_keberapa: string;
  status_orang_tua: 'Lengkap Bersama' | 'Orang Tua Cerai' | 'Ayah Almarhum' | 'Ibu Almarhum' | 'Yatim Piatu';
  tinggal_dengan_siapa: 'Sendiri' | 'Orang Tua' | 'Pasangan' | 'Kerabat/Wali';
  agama: string;
  suku_bangsa: string;
  pendidikan_terakhir: 'SD' | 'SMP' | 'SMA/SMK' | 'Diploma' | 'S1' | 'S2' | 'S3' | 'Lainnya';
  pekerjaan: string;
  nama_instansi: string;
  semester_kelas: string;
  permintaan_atas_siapa: 'Sendiri' | 'Keluarga' | 'Rujukan Dokter' | 'Perusahaan';
  masalah_utama: string;
  terakhir_ke_psikolog_psikiater: string;
  history_psikolog_psikiater_lama: string;
  riwayat_obat?: string;
  tanda_masalah: string;
  file_bukti_pembayaran: string;
  source: 'GForm_Sync' | 'Manual_Input';
  client_category?: 'client_external' | 'client_ruth' | string;
  data_hash?: string;
  created_at?: string;
  updated_at?: string;
  // Auditing fields from dbdiagram
  edited_by?: number | string;
  edited_at?: string;
}

export type DataDaftarKlien = FormulirKlien;

// ================= RUTH SCHEMATIC ENTITIES =================

export interface DataPengasuh {
  id: string;
  account_id?: number | string;
  nama: string;
  tipe: 'Tetap' | 'Volunteer' | 'Shift' | string;
  status: 'Aktif' | 'Cuti' | 'Nonaktif' | string;
  is_trained?: boolean;
  training_status?: 'Sudah Ditraining' | 'Belum Ditraining' | string;
  jam_manual?: number;
  total_jam_asuh?: number;
  tempat_tanggal_lahir?: string;
  alamat?: string;
  email: string;
  no_wa: string;
  data_hash?: string;
  created_at?: string;
  updated_at?: string;
  // Auditing fields from dbdiagram
  edited_by?: number | string;
  edited_at?: string;
}

export interface DataBayi {
  id: string;
  nama: string;
  tempat_tanggal_lahir?: string;
  tanggal_masuk: string;
  tanggal_keluar?: string;
  berat_badan_kg?: number;
  tinggi_badan_cm?: number;
  panjang_badan_cm?: number;
  status: 'Tinggal Di Yayasan' | 'Keluar/Diadopsi';
  catatan_medis?: string;
  data_hash?: string;
  created_at?: string;
  updated_at?: string;
  // Auditing fields from dbdiagram
  edited_by?: number | string;
  edited_at?: string;
}

export interface JadwalPengasuh {
  id: string;
  tanggal: string;
  nama_pengasuh?: string;
  pengasuh?: string;
  pengasuh_id?: number | string;
  bayi_1_id?: number | string;
  bayi_2_id?: number | string;
  bayi_3_id?: number | string;
  shift?: string;
  jam_shift?: string;
  shift_jam_manual?: string;
  durasi_jam?: number;
  status?: 'Hadir' | 'Tukar Shift' | 'Izin' | 'Cuti' | string;
  bayi_1?: string;
  bayi_2?: string;
  bayi_3?: string;
  tipe_pengasuh?: string;
  keahlian?: string;
  catatan?: string;
  data_hash?: string;
  created_at?: string;
  updated_at?: string;
  // Auditing fields from dbdiagram
  edited_by?: number | string;
  edited_at?: string;
}

// ================= AUDIT & SECURITY ENTITIES =================

export interface AuditLog {
  id: string;
  timestamp: string;
  actor_name: string;
  actor_role: UserRole;
  action?: 'CREATE' | 'UPDATE' | 'DELETE' | 'VIEW' | 'BACKUP' | 'RESTORE' | string;
  action_type?: 'READ' | 'LOGIN' | 'LOGOUT' | 'SECURITY_CHECK' | 'CREATE' | 'UPDATE' | 'DELETE' | 'ARCHIVE' | 'RESTORE' | 'EXPORT' | 'GFORM_SYNC' | 'BACKUP_CREATE' | 'BACKUP_RESTORE';
  entity?: string;
  entity_type?: 'Penjadwalan Klien' | 'Formulir Klien' | 'Daftar Konselor' | 'Calon Konselor' | 'Laporan Sesi Konseling' | 'Data Pengasuh' | 'Data Bayi' | 'Jadwal Pengasuh' | 'Database Backup' | string;
  record_id?: string;
  entity_id?: string;
  details: string;
  integrity_hash?: string;
  ip_address?: string;
}

export interface EncryptedBackupMeta {
  id: string;
  filename: string;
  timestamp: string;
  created_by: string;
  scope?: 'ALL' | 'BOAS' | 'RUTH';
  encryption_algorithm: string; // 'AES-256-GCM'
  sha256_checksum: string;
  records_count: number;
  size_bytes: number;
}

// =============================================================================
// DBDATAGRAM DATABASE SCHEMA INTERFACES
// =============================================================================
// The following interfaces directly reflect the dbdiagram relational database
// tables, foreign keys, and auditing attributes (edited_by, edited_at):
// =============================================================================

/** Table: account */
export interface Account {
  id: number | string;
  name: string;
  email: string;
  password?: string;
  account_type: 'admin' | 'counselor' | 'babysitter' | string;
  created_at?: string;
}

/** Table: client_external */
export interface ClientExternal {
  id: number | string;
  input_timestamp?: string;
  informed_consent: boolean;
  nama_lengkap: string;
  nama_panggilan: string;
  no_wa: string;
  email: string;
  kelamin: string;
  tempat_tanggal_lahir: string;
  usia: number;
  status_perkawinan: string;
  status_mengandung: string;
  alamat: string;
  anak_keberapa: string;
  status_orang_tua: string;
  tinggal_dengan_siapa: string;
  agama: string;
  suku_bangsa: string;
  pendidikan_terakhir: string;
  pekerjaan: string;
  nama_instansi: string;
  semester_kelas: string;
  permintaan_atas_siapa: string;
  masalah_utama: string;
  terakhir_ke_psikolog_psikiater: string;
  history_psikolog_psikiater_lama: string;
  riwayat_obat?: string;
  tanda_masalah: string;
  file_bukti_pembayaran: string;
  // Auditing
  edited_by?: number | string;
  edited_at?: string;
}

/** Table: client_ruth */
export interface ClientRuth extends ClientExternal {}

/** Table: calon_counselor */
export interface CalonCounselor {
  id: number | string;
  nama: string;
  kelamin: string;
  tempat_tgl_lahir: string;
  no_wa: string;
  email: string;
  alamat: string;
  posisi: string;
  pengalaman: string;
  file_cv: string;
  komitmen_bulan: number;
  // Auditing
  edited_by?: number | string;
  edited_at?: string;
}

/** Table: counselor */
export interface Counselor {
  id: number | string;
  account_id?: number | string; // Link to account table for login
  tgl_diterima?: string;
  nama_lengkap: string;
  kelamin: string;
  tempat_tgl_lahir: string;
  usia: number;
  no_wa: string;
  email: string;
  alamat: string;
  posisi: string;
  pengalaman: string;
  file_cv: string;
  komitmen_bulan: number;
  status_aktif: boolean;
  // Auditing
  edited_by?: number | string;
  edited_at?: string;
}

/** Table: client_external_status */
export interface ClientExternalStatus {
  id: number | string;
  client_external_id: number | string; // FK to client_external
  tgl_masuk: string;
  status_triase: string;
  status_sesi: string;
  // Auditing
  edited_by?: number | string;
  edited_at?: string;
}

/** Table: client_external_counseling_history */
export interface ClientExternalCounselingHistory {
  id: number | string;
  client_external_id: number | string; // FK to client_external
  counselor_id?: number | string;      // FK to counselor
  tanggal: string;
  jam_mulai: string;
  jam_selesai: string;
  inisial_klien: string;
  keluhan_awal: string;
  hasil_konseling: string;
  intervensi?: string;
  sesi_lanjutan: boolean;
  alasan_keterangan?: string;
  catatan?: string;
  // Auditing
  edited_by?: number | string;
  edited_at?: string;
}

/** Table: ruth_baby */
export interface RuthBaby {
  id: number | string;
  nama: string;
  status: string;
  tanggal_masuk: string;
  tanggal_keluar?: string;
  // Auditing
  edited_by?: number | string;
  edited_at?: string;
}

/** Table: ruth_babysitter */
export interface RuthBabysitter {
  id: number | string;
  account_id?: number | string; // Link to account table for login
  nama: string;
  tipe: string;
  status: string;
  email: string;
  no_wa: string;
  // Auditing
  edited_by?: number | string;
  edited_at?: string;
}

/** Table: ruth_jadwal */
export interface RuthJadwal {
  id: number | string;
  tanggal: string;
  jam_shift: string;
  pengasuh_id: number | string; // FK to ruth_babysitter
  bayi_1_id?: number | string;  // FK to ruth_baby
  bayi_2_id?: number | string;  // FK to ruth_baby
  bayi_3_id?: number | string;  // FK to ruth_baby
  tipe_pengasuh?: string;
  keahlian?: string;
  catatan?: string;
  // Auditing
  edited_by?: number | string;
  edited_at?: string;
}

/** Schema relational mapping references */
export interface DbDiagramRelation {
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  type: 'many_to_one' | 'one_to_many' | 'optional_link';
  note?: string;
}

export const DBDATAGRAM_RELATIONS: DbDiagramRelation[] = [
  { fromTable: 'counselor', fromColumn: 'account_id', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Link Accounts to Staff' },
  { fromTable: 'ruth_babysitter', fromColumn: 'account_id', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Link Accounts to Babysitters' },
  { fromTable: 'client_external_status', fromColumn: 'client_external_id', toTable: 'client_external', toColumn: 'id', type: 'many_to_one', note: 'Status mapping' },
  { fromTable: 'client_external_counseling_history', fromColumn: 'client_external_id', toTable: 'client_external', toColumn: 'id', type: 'many_to_one', note: 'Client history mapping' },
  { fromTable: 'client_external_counseling_history', fromColumn: 'counselor_id', toTable: 'counselor', toColumn: 'id', type: 'many_to_one', note: 'Counselor history mapping' },
  { fromTable: 'ruth_jadwal', fromColumn: 'pengasuh_id', toTable: 'ruth_babysitter', toColumn: 'id', type: 'many_to_one', note: 'Schedule babysitter mapping' },
  { fromTable: 'ruth_jadwal', fromColumn: 'bayi_1_id', toTable: 'ruth_baby', toColumn: 'id', type: 'optional_link', note: 'Schedule baby 1 mapping' },
  { fromTable: 'ruth_jadwal', fromColumn: 'bayi_2_id', toTable: 'ruth_baby', toColumn: 'id', type: 'optional_link', note: 'Schedule baby 2 mapping' },
  { fromTable: 'ruth_jadwal', fromColumn: 'bayi_3_id', toTable: 'ruth_baby', toColumn: 'id', type: 'optional_link', note: 'Schedule baby 3 mapping' },
  // Auditing links
  { fromTable: 'client_external', fromColumn: 'edited_by', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Audit editor' },
  { fromTable: 'client_ruth', fromColumn: 'edited_by', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Audit editor' },
  { fromTable: 'calon_counselor', fromColumn: 'edited_by', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Audit editor' },
  { fromTable: 'counselor', fromColumn: 'edited_by', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Audit editor' },
  { fromTable: 'client_external_status', fromColumn: 'edited_by', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Audit editor' },
  { fromTable: 'client_external_counseling_history', fromColumn: 'edited_by', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Audit editor' },
  { fromTable: 'ruth_baby', fromColumn: 'edited_by', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Audit editor' },
  { fromTable: 'ruth_babysitter', fromColumn: 'edited_by', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Audit editor' },
  { fromTable: 'ruth_jadwal', fromColumn: 'edited_by', toTable: 'account', toColumn: 'id', type: 'optional_link', note: 'Audit editor' },
];

