import { 
  PenjadwalanKlien, 
  CalonKonselor, 
  DaftarKonselor,
  FolderKlien,
  LaporanSesiKonseling, 
  FormulirKlien, 
  DataPengasuh, 
  DataBayi, 
  JadwalPengasuh, 
  AuditLog, 
  EncryptedBackupMeta,
  UserAccount,
  UserRole,
  ArchivedItem,
  PasswordResetRequest
} from '../src/types.ts';
import { computeRecordHash, encryptDatabaseSnapshot, decryptDatabaseSnapshot } from './crypto.ts';
import { generateInitialDummyData } from './dummyData.ts';

/**
 * =============================================================================
 * USER ACCOUNTS & ACCESS CONFIGURATION
 * =============================================================================
 * Konfigurasi Akun Pengguna Sistem:
 * - KakLael  (Password: Lael123)  -> Role: 'admin' (Akses penuh BOAS & RUTH, sama seperti Test Account)
 * - KakGrace (Password: Grace123) -> Role: 'counselor_boas' (BOAS Admin, Mode: 'BOAS')
 * - KakConny (Password: Conny123) -> Role: 'counselor_ruth' (RUTH Admin, Mode: 'RUTH')
 * - KakEriska (Password: Eriska123) -> Role: 'boas_counselor' (Konselor BOAS Klinis, Mode: 'BOAS')
 * =============================================================================
 */
export const PRESET_USERS: UserAccount[] = [
  {
    id: 'usr-lael',
    username: 'KakLael',
    password: 'Lael123',
    name: 'KakLael',
    role: 'admin',
    account_type: 'admin',
    mode: 'BOAS',
    avatar: '',
    email: '',
    created_at: '2026-01-01T00:00:00.000Z',
    permissions: {
      can_view_audit_trail: true,
      can_create_account: true,
      can_reset_password: true,
      can_manage_backup: true,
      can_delete_account: true,
    },
  },
  {
    id: 'usr-grace',
    username: 'KakGrace',
    password: 'Grace123',
    name: 'KakGrace',
    role: 'counselor_boas',
    account_type: 'admin',
    mode: 'BOAS',
    avatar: '',
    email: '',
    created_at: '2026-01-01T00:00:00.000Z',
    permissions: {
      can_view_audit_trail: false,
      can_create_account: false,
      can_reset_password: false,
      can_manage_backup: false,
      can_delete_account: false,
    },
  },
  {
    id: 'usr-conny',
    username: 'KakConny',
    password: 'Conny123',
    name: 'KakConny',
    role: 'counselor_ruth',
    account_type: 'admin',
    mode: 'RUTH',
    avatar: '',
    email: '',
    created_at: '2026-01-01T00:00:00.000Z',
    permissions: {
      can_view_audit_trail: false,
      can_create_account: false,
      can_reset_password: false,
      can_manage_backup: false,
      can_delete_account: false,
    },
  },
  {
    id: 'usr-eriska',
    username: 'KakEriska',
    password: 'Eriska123',
    name: 'Kak Eriska',
    role: 'boas_counselor',
    account_type: 'counselor',
    mode: 'BOAS',
    avatar: '',
    email: 'eriska@boas.org',
    created_at: '2026-02-01T00:00:00.000Z',
    permissions: {
      can_view_audit_trail: false,
      can_create_account: false,
      can_reset_password: false,
      can_manage_backup: false,
      can_delete_account: false,
    },
  },
];

class DatabaseStore {
  public penjadwalanKlien: PenjadwalanKlien[] = [];
  public calonKonselor: CalonKonselor[] = [];
  public daftarKonselor: DaftarKonselor[] = [];
  public foldersKlien: FolderKlien[] = [];
  public laporanSesiKonseling: LaporanSesiKonseling[] = [];
  public formulirKlien: FormulirKlien[] = [];
  public arsipBoas: ArchivedItem[] = [];
  public dataPengasuh: DataPengasuh[] = [];
  public dataBayi: DataBayi[] = [];
  public jadwalPengasuh: JadwalPengasuh[] = [];
  public arsipRuth: ArchivedItem[] = [];
  public auditLogs: AuditLog[] = [];
  public backups: { meta: EncryptedBackupMeta; packageData: any }[] = [];
  public users: UserAccount[] = [];
  public passwordResetRequests: PasswordResetRequest[] = [];

  constructor() {
    this.seedInitialData();
  }

  public seedInitialData() {
    const dummy = generateInitialDummyData();
    this.daftarKonselor = dummy.daftarKonselor;
    this.formulirKlien = dummy.formulirKlien;
    this.penjadwalanKlien = dummy.penjadwalanKlien;
    this.foldersKlien = dummy.foldersKlien;
    this.laporanSesiKonseling = dummy.laporanSesiKonseling;
    this.calonKonselor = dummy.calonKonselor;
    this.dataPengasuh = dummy.dataPengasuh;
    this.dataBayi = dummy.dataBayi;
    this.jadwalPengasuh = dummy.jadwalPengasuh;
    this.arsipBoas = [];
    this.arsipRuth = [];
    this.auditLogs = [];
    this.backups = [];
    this.users = JSON.parse(JSON.stringify(PRESET_USERS));
    this.passwordResetRequests = [];
  }

  public resetAndSeedDummyData() {
    this.seedInitialData();
  }

  public clearAllDummyData() {
    this.daftarKonselor = [];
    this.formulirKlien = [];
    this.penjadwalanKlien = [];
    this.foldersKlien = [];
    this.laporanSesiKonseling = [];
    this.calonKonselor = [];
    this.dataPengasuh = [];
    this.dataBayi = [];
    this.jadwalPengasuh = [];
    this.arsipBoas = [];
    this.arsipRuth = [];
    this.passwordResetRequests = [];
    if (!this.users || this.users.length === 0) {
      this.users = JSON.parse(JSON.stringify(PRESET_USERS));
    }
  }

  public getUsers(): UserAccount[] {
    return this.users;
  }

  public createUser(user: UserAccount): UserAccount {
    this.users.push(user);
    return user;
  }

  public updateUserPassword(userIdOrUsername: string, newPass: string): boolean {
    const user = this.users.find(
      (u) => u.id === userIdOrUsername || u.username.toLowerCase() === userIdOrUsername.toLowerCase()
    );
    if (!user) return false;
    user.password = newPass;
    return true;
  }

  public updateUser(userId: string, updates: Partial<UserAccount>): UserAccount | null {
    const user = this.users.find((u) => u.id === userId);
    if (!user) return null;
    if (updates.role) user.role = updates.role;
    if (updates.mode) user.mode = updates.mode;
    if (updates.name) user.name = updates.name;
    if (updates.email !== undefined) user.email = updates.email;
    if (updates.account_type) user.account_type = updates.account_type;
    if (updates.permissions) {
      user.permissions = {
        ...user.permissions,
        ...updates.permissions,
      };
    }
    return user;
  }

  public deleteUser(userId: string): boolean {
    const idx = this.users.findIndex((u) => u.id === userId);
    if (idx !== -1) {
      this.users.splice(idx, 1);
      return true;
    }
    return false;
  }

  public getPasswordResetRequests(): PasswordResetRequest[] {
    return this.passwordResetRequests;
  }

  public createPasswordResetRequest(req: PasswordResetRequest): PasswordResetRequest {
    this.passwordResetRequests.unshift(req);
    return req;
  }

  public resolvePasswordResetRequest(id: string, resolvedBy: string, newPassword?: string): boolean {
    const req = this.passwordResetRequests.find((r) => r.id === id);
    if (!req) return false;
    req.status = 'Selesai';
    req.resolved_at = new Date().toISOString();
    req.resolved_by = resolvedBy;
    if (newPassword) {
      req.new_password = newPassword;
      this.updateUserPassword(req.username, newPassword);
    }
    return true;
  }

  public recordAuditLog(
    actorName: string,
    actorRole: UserRole,
    actionType: AuditLog['action_type'],
    entityType: AuditLog['entity_type'],
    details: string,
    recordId?: string,
    ip = '127.0.0.1'
  ) {
    const log: AuditLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      actor_name: actorName,
      actor_role: actorRole,
      action_type: actionType,
      entity_type: entityType,
      record_id: recordId,
      details,
      integrity_hash: computeRecordHash({ actorName, actionType, entityType, details, ts: new Date().toISOString() }),
      ip_address: ip,
    };
    this.auditLogs.unshift(log);
    if (this.auditLogs.length > 500) {
      this.auditLogs.pop();
    }
    return log;
  }

  public createBackup(createdBy: string) {
    const fullSnapshot = {
      exportedAt: new Date().toISOString(),
      version: '2.4.0-secure',
      penjadwalanKlien: this.penjadwalanKlien,
      calonKonselor: this.calonKonselor,
      laporanSesiKonseling: this.laporanSesiKonseling,
      formulirKlien: this.formulirKlien,
      arsipBoas: this.arsipBoas,
      dataPengasuh: this.dataPengasuh,
      dataBayi: this.dataBayi,
      jadwalPengasuh: this.jadwalPengasuh,
      arsipRuth: this.arsipRuth,
    };

    const packageData = encryptDatabaseSnapshot(fullSnapshot);
    const totalRecords =
      this.penjadwalanKlien.length +
      this.calonKonselor.length +
      this.laporanSesiKonseling.length +
      this.formulirKlien.length +
      this.arsipBoas.length +
      this.dataPengasuh.length +
      this.dataBayi.length +
      this.jadwalPengasuh.length +
      this.arsipRuth.length;

    const meta: EncryptedBackupMeta = {
      id: `bkp-${Date.now()}`,
      filename: `backup_boas_ruth_${new Date().toISOString().replace(/[:.]/g, '-')}.enc`,
      timestamp: new Date().toISOString(),
      created_by: createdBy,
      encryption_algorithm: packageData.algorithm,
      sha256_checksum: packageData.checksum,
      records_count: totalRecords,
      size_bytes: JSON.stringify(packageData).length,
    };

    this.backups.unshift({ meta, packageData });
    return meta;
  }

  public restoreBackup(backupId: string, passphrase?: string) {
    const found = this.backups.find((b) => b.meta.id === backupId);
    if (!found) {
      throw new Error(`Backup dengan ID ${backupId} tidak ditemukan.`);
    }

    const decrypted = decryptDatabaseSnapshot(found.packageData, passphrase || 'boas-ruth-backup-key');
    if (decrypted.penjadwalanKlien) this.penjadwalanKlien = decrypted.penjadwalanKlien;
    if (decrypted.calonKonselor) this.calonKonselor = decrypted.calonKonselor;
    if (decrypted.laporanSesiKonseling) this.laporanSesiKonseling = decrypted.laporanSesiKonseling;
    if (decrypted.formulirKlien) this.formulirKlien = decrypted.formulirKlien;
    if (decrypted.arsipBoas) this.arsipBoas = decrypted.arsipBoas;
    if (decrypted.dataPengasuh) this.dataPengasuh = decrypted.dataPengasuh;
    if (decrypted.dataBayi) this.dataBayi = decrypted.dataBayi;
    if (decrypted.jadwalPengasuh) this.jadwalPengasuh = decrypted.jadwalPengasuh;
    if (decrypted.arsipRuth) this.arsipRuth = decrypted.arsipRuth;

    return {
      restoredAt: new Date().toISOString(),
      recordsCount: found.meta.records_count,
    };
  }

  // ===================== ARSIP METHODS (BOAS & RUTH) =====================

  public archiveBoasItem(
    category: string,
    id: string,
    actorName: string,
    actorRole: UserRole,
    reason?: string
  ): ArchivedItem | null {
    let itemData: any = null;
    let title = '';
    let subtitle = '';

    // Check Penjadwalan Klien
    const idxKlien = this.penjadwalanKlien.findIndex((k) => k.id === id);
    if (idxKlien !== -1) {
      const item = this.penjadwalanKlien.splice(idxKlien, 1)[0];
      itemData = item;
      title = item.nama;
      subtitle = `Triase: ${item.status_triase} • Sesi: ${item.status_sesi}`;
      category = 'Penjadwalan Klien';
    }

    // Check Calon Konselor
    if (!itemData) {
      const idxCalon = this.calonKonselor.findIndex((c) => c.id === id);
      if (idxCalon !== -1) {
        const item = this.calonKonselor.splice(idxCalon, 1)[0];
        itemData = item;
        title = item.nama;
        subtitle = `${item.posisi} • Status: ${item.status_seleksi}`;
        category = 'Calon Konselor';
      }
    }

    // Check Laporan Sesi Konseling
    if (!itemData) {
      const idxRiw = this.laporanSesiKonseling.findIndex((r) => r.id === id);
      if (idxRiw !== -1) {
        const item = this.laporanSesiKonseling.splice(idxRiw, 1)[0];
        itemData = item;
        title = `Inisial ${item.inisial_klien} (${item.nama_konselor})`;
        subtitle = `${item.tanggal} • ${item.jam_mulai} - ${item.jam_selesai}`;
        category = 'Laporan Sesi Konseling';
      }
    }

    // Check Daftar Konselor
    if (!itemData) {
      const idxKons = this.daftarKonselor.findIndex((dk) => dk.id === id);
      if (idxKons !== -1) {
        const item = this.daftarKonselor.splice(idxKons, 1)[0];
        itemData = item;
        title = item.nama;
        subtitle = `${item.posisi || 'Konselor'} • Status: ${item.status_aktif}`;
        category = 'Daftar Konselor';
      }
    }

    // Check Formulir Klien
    if (!itemData) {
      const idxDaftar = this.formulirKlien.findIndex((d) => d.id === id);
      if (idxDaftar !== -1) {
        const item = this.formulirKlien.splice(idxDaftar, 1)[0];
        itemData = item;
        title = item.nama_lengkap;
        subtitle = `Formulir Intake • Masalah: ${(item.masalah_utama || '').substring(0, 45)}...`;
        category = 'Formulir Klien';
      }
    }

    if (!itemData) return null;

    const archived: ArchivedItem = {
      id: `arc-boas-${Date.now()}`,
      original_id: id,
      module: 'BOAS',
      category,
      title,
      subtitle,
      data: itemData,
      archived_at: new Date().toISOString(),
      archived_by: actorName,
      reason: reason || 'Diarsipkan oleh pengguna (dipindahkan ke Arsip BOAS)',
    };

    this.arsipBoas.unshift(archived);
    this.recordAuditLog(
      actorName,
      actorRole,
      'ARCHIVE',
      category as any,
      `Mengarsipkan data ${category}: ${title} (${id})`,
      id
    );

    return archived;
  }

  public restoreBoasItem(archiveId: string, actorName: string, actorRole: UserRole): boolean {
    const idx = this.arsipBoas.findIndex((a) => a.id === archiveId);
    if (idx === -1) return false;

    const item = this.arsipBoas.splice(idx, 1)[0];
    const restoredRecord = { ...item.data, updated_at: new Date().toISOString() };

    switch (item.category) {
      case 'Penjadwalan Klien':
        this.penjadwalanKlien.unshift(restoredRecord);
        break;
      case 'Calon Konselor':
        this.calonKonselor.unshift(restoredRecord);
        break;
      case 'Laporan Sesi Konseling':
        this.laporanSesiKonseling.unshift(restoredRecord);
        break;
      case 'Daftar Konselor':
        this.daftarKonselor.unshift(restoredRecord);
        break;
      case 'Formulir Klien':
        this.formulirKlien.unshift(restoredRecord);
        break;
      default:
        this.penjadwalanKlien.unshift(restoredRecord);
        break;
    }

    this.recordAuditLog(
      actorName,
      actorRole,
      'RESTORE',
      item.category as any,
      `Memulihkan data arsip ${item.category}: ${item.title} kembali ke tabel aktif`,
      item.original_id
    );

    return true;
  }

  public deleteBoasArchivedItem(archiveId: string, actorName: string, actorRole: UserRole): boolean {
    const idx = this.arsipBoas.findIndex((a) => a.id === archiveId);
    if (idx === -1) return false;

    const item = this.arsipBoas.splice(idx, 1)[0];
    this.recordAuditLog(
      actorName,
      actorRole,
      'DELETE',
      'Audit Trail',
      `Menghapus permanen rekam arsip BOAS: ${item.title} (${item.id})`,
      item.id
    );
    return true;
  }

  public archiveRuthItem(
    category: string,
    id: string,
    actorName: string,
    actorRole: UserRole,
    reason?: string
  ): ArchivedItem | null {
    let itemData: any = null;
    let title = '';
    let subtitle = '';

    // Check Data Pengasuh
    const idxPengasuh = this.dataPengasuh.findIndex((p) => p.id === id);
    if (idxPengasuh !== -1) {
      const item = this.dataPengasuh.splice(idxPengasuh, 1)[0];
      itemData = item;
      title = item.nama;
      subtitle = `Tipe: ${item.tipe} • Status: ${item.status}`;
      category = 'Data Pengasuh';
    }

    // Check Data Bayi
    if (!itemData) {
      const idxBayi = this.dataBayi.findIndex((b) => b.id === id);
      if (idxBayi !== -1) {
        const item = this.dataBayi.splice(idxBayi, 1)[0];
        itemData = item;
        title = item.nama;
        subtitle = `Status: ${item.status} • Masuk: ${item.tanggal_masuk}`;
        category = 'Data Bayi';
      }
    }

    // Check Jadwal Pengasuh
    if (!itemData) {
      const idxJadwal = this.jadwalPengasuh.findIndex((j) => j.id === id);
      if (idxJadwal !== -1) {
        const item = this.jadwalPengasuh.splice(idxJadwal, 1)[0];
        itemData = item;
        title = `${item.nama_pengasuh || item.pengasuh} (${item.tanggal})`;
        subtitle = `Shift: ${item.jam_shift || item.shift || 'Pagi'} • ${item.catatan || 'Shift Terjadwal'}`;
        category = 'Jadwal Pengasuh';
      }
    }

    if (!itemData) return null;

    const archived: ArchivedItem = {
      id: `arc-ruth-${Date.now()}`,
      original_id: id,
      module: 'RUTH',
      category,
      title,
      subtitle,
      data: itemData,
      archived_at: new Date().toISOString(),
      archived_by: actorName,
      reason: reason || 'Diarsipkan oleh pengguna (dipindahkan ke Arsip RUTH)',
    };

    this.arsipRuth.unshift(archived);
    this.recordAuditLog(
      actorName,
      actorRole,
      'ARCHIVE',
      category as any,
      `Mengarsipkan data ${category}: ${title} (${id})`,
      id
    );

    return archived;
  }

  public restoreRuthItem(archiveId: string, actorName: string, actorRole: UserRole): boolean {
    const idx = this.arsipRuth.findIndex((a) => a.id === archiveId);
    if (idx === -1) return false;

    const item = this.arsipRuth.splice(idx, 1)[0];
    const restoredRecord = { ...item.data, updated_at: new Date().toISOString() };

    switch (item.category) {
      case 'Data Pengasuh':
        this.dataPengasuh.unshift(restoredRecord);
        break;
      case 'Data Bayi':
        this.dataBayi.unshift(restoredRecord);
        break;
      case 'Jadwal Pengasuh':
        this.jadwalPengasuh.unshift(restoredRecord);
        break;
      default:
        this.dataPengasuh.unshift(restoredRecord);
        break;
    }

    this.recordAuditLog(
      actorName,
      actorRole,
      'RESTORE',
      item.category as any,
      `Memulihkan data arsip ${item.category}: ${item.title} kembali ke aktif`,
      item.original_id
    );

    return true;
  }

  public deleteRuthArchivedItem(archiveId: string, actorName: string, actorRole: UserRole): boolean {
    const idx = this.arsipRuth.findIndex((a) => a.id === archiveId);
    if (idx === -1) return false;

    const item = this.arsipRuth.splice(idx, 1)[0];
    this.recordAuditLog(
      actorName,
      actorRole,
      'DELETE',
      'Audit Trail',
      `Menghapus permanen rekam arsip RUTH: ${item.title} (${item.id})`,
      item.id
    );
    return true;
  }

  public pullGoogleFormsResponses() {
    const incomingGForms: Omit<FormulirKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = [];
    const newRecords: FormulirKlien[] = [];

    for (const gform of incomingGForms) {
      const id = `dft-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const now = new Date().toISOString();
      const recordWithoutHash = {
        ...gform,
        id,
        created_at: now,
        updated_at: now,
      };
      const record: FormulirKlien = {
        ...recordWithoutHash,
        data_hash: computeRecordHash(recordWithoutHash as any),
      };
      this.formulirKlien.unshift(record);
      newRecords.push(record);
    }

    return newRecords;
  }
}

export const db = new DatabaseStore();
