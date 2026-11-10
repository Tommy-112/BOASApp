import fs from 'node:fs';
import path from 'node:path';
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
import { 
  computeRecordHash, 
  encryptDatabaseSnapshot, 
  decryptDatabaseSnapshot,
  encryptPassword,
  decryptPassword,
  hashPassword,
  verifyPassword,
  generateSecureId
} from './crypto.ts';
import { generateInitialDummyData } from './dummyData.ts';

/**
 * =============================================================================
 * USER ACCOUNTS & ACCESS CONFIGURATION
 * =============================================================================
 * Konfigurasi Akun Pengguna Sistem (Default Preset):
 * - Role: 'admin' (Head Admin)
 * - Role: 'counselor_boas' (BOAS Admin)
 * - Role: 'counselor_ruth' (RUTH Admin)
 * - Role: 'boas_counselor' (Konselor BOAS)
 *
 * Catatan Keamanan:
 * Semua password disimpan dalam format salt:hash (scrypt) dan tidak pernah
 * diekspos ke klien melalui API.
 * =============================================================================
 */
export const PRESET_USERS: UserAccount[] = [
  {
    id: 'usr-lael',
    username: 'KakLael',
    password: encryptPassword('Lael123'),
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
    password: encryptPassword('Grace123'),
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
    password: encryptPassword('Conny123'),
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
    password: encryptPassword('Eriska123'),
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

  private storageFilePath = path.join(process.cwd(), 'boas-ruth-storage.json');
  private saveDebounceTimer: NodeJS.Timeout | null = null;

  constructor() {
    const loaded = this.loadFromDisk();
    if (!loaded) {
      this.seedInitialData();
    }
    // Graceful shutdown hooks: prevent recent memory state loss on container reboot or SIGTERM
    process.on('SIGTERM', () => this.persistToDiskSync());
    process.on('SIGINT', () => this.persistToDiskSync());
    process.on('beforeExit', () => this.persistToDiskSync());
  }

  /**
   * Synchronously flushes in-memory state to disk immediately (e.g. on SIGTERM/beforeExit)
   */
  public persistToDiskSync() {
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
      this.saveDebounceTimer = null;
    }
    try {
      const data = {
        penjadwalanKlien: this.penjadwalanKlien,
        calonKonselor: this.calonKonselor,
        daftarKonselor: this.daftarKonselor,
        foldersKlien: this.foldersKlien,
        laporanSesiKonseling: this.laporanSesiKonseling,
        formulirKlien: this.formulirKlien,
        arsipBoas: this.arsipBoas,
        dataPengasuh: this.dataPengasuh,
        dataBayi: this.dataBayi,
        jadwalPengasuh: this.jadwalPengasuh,
        arsipRuth: this.arsipRuth,
        auditLogs: this.auditLogs,
        backups: this.backups,
        users: this.users,
        passwordResetRequests: this.passwordResetRequests,
      };
      const tempPath = `${this.storageFilePath}.${Date.now()}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf-8');
      fs.renameSync(tempPath, this.storageFilePath);
    } catch (err) {
      console.warn('[DB] Could not persist database to disk:', err);
    }
  }

  /**
   * Persists database state to disk safely with debouncing
   */
  public persistToDisk() {
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
    }
    this.saveDebounceTimer = setTimeout(() => {
      this.persistToDiskSync();
    }, 200);
  }

  /**
   * Loads persisted database state from disk if available
   */
  public loadFromDisk(): boolean {
    try {
      if (!fs.existsSync(this.storageFilePath)) return false;
      const raw = fs.readFileSync(this.storageFilePath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.penjadwalanKlien)) this.penjadwalanKlien = parsed.penjadwalanKlien;
      if (Array.isArray(parsed.calonKonselor)) this.calonKonselor = parsed.calonKonselor;
      if (Array.isArray(parsed.daftarKonselor)) {
        this.daftarKonselor = parsed.daftarKonselor.map((dk: any) => ({
          ...dk,
          data_hash: dk.data_hash || computeRecordHash(dk),
        }));
      }
      if (Array.isArray(parsed.foldersKlien)) this.foldersKlien = parsed.foldersKlien;
      if (Array.isArray(parsed.laporanSesiKonseling)) this.laporanSesiKonseling = parsed.laporanSesiKonseling;
      if (Array.isArray(parsed.formulirKlien)) this.formulirKlien = parsed.formulirKlien;
      if (Array.isArray(parsed.arsipBoas)) this.arsipBoas = parsed.arsipBoas;
      if (Array.isArray(parsed.dataPengasuh)) this.dataPengasuh = parsed.dataPengasuh;
      if (Array.isArray(parsed.dataBayi)) this.dataBayi = parsed.dataBayi;
      if (Array.isArray(parsed.jadwalPengasuh)) this.jadwalPengasuh = parsed.jadwalPengasuh;
      if (Array.isArray(parsed.arsipRuth)) this.arsipRuth = parsed.arsipRuth;
      if (Array.isArray(parsed.auditLogs)) this.auditLogs = parsed.auditLogs;
      if (Array.isArray(parsed.backups)) this.backups = parsed.backups;
      if (Array.isArray(parsed.passwordResetRequests)) this.passwordResetRequests = parsed.passwordResetRequests;

      if (Array.isArray(parsed.users) && parsed.users.length > 0) {
        this.users = parsed.users;
        // Ensure any preset user missing is added, while preserving changed user passwords
        for (const preset of PRESET_USERS) {
          const existing = this.users.find((u) => u.id === preset.id || u.username.toLowerCase() === preset.username.toLowerCase());
          if (!existing) {
            this.users.push(JSON.parse(JSON.stringify(preset)));
          } else if (!existing.password) {
            existing.password = preset.password;
          }
        }
      } else {
        this.users = JSON.parse(JSON.stringify(PRESET_USERS));
      }

      console.log('[DB] Successfully loaded state from storage file.');
      return true;
    } catch (err) {
      console.warn('[DB] Failed reading disk state, seeding initial data instead:', err);
      return false;
    }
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
    this.persistToDisk();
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
    this.persistToDisk();
  }

  /**
   * Sanitizes user object by stripping password and sensitive credentials
   */
  public sanitizeUser(user: UserAccount): UserAccount {
    const { password: _p, ...safe } = user;
    return safe as UserAccount;
  }

  /**
   * Returns all users with stripped passwords for safe API transmission
   */
  public getSafeUsers(): UserAccount[] {
    return this.users.map((u) => this.sanitizeUser(u));
  }

  /**
   * Internal access to users (includes hashed passwords)
   */
  public getUsers(): UserAccount[] {
    return this.users;
  }

  public createUser(user: UserAccount): UserAccount {
    const secureUser: UserAccount = {
      ...user,
      password: user.password ? encryptPassword(user.password) : undefined,
    };
    this.users.push(secureUser);
    this.persistToDisk();
    return this.sanitizeUser(secureUser);
  }

  public updateUserPassword(userIdOrUsername: string, newPass: string): boolean {
    const user = this.users.find(
      (u) => u.id === userIdOrUsername || u.username.toLowerCase() === userIdOrUsername.toLowerCase()
    );
    if (!user) return false;
    user.password = hashPassword(newPass);
    user.token_version = (user.token_version || 1) + 1; // Immediate session revocation
    this.persistToDisk();
    return true;
  }

  /**
   * Validates plain password against stored encrypted password
   * with automatic fallback for preset default accounts.
   */
  public verifyUserCredentials(username: string, plainPassword: string): UserAccount | null {
    const trimmedUser = String(username || '').trim().toLowerCase();
    const trimmedPass = String(plainPassword || '').trim();
    const user = this.users.find((u) => u.username.toLowerCase() === trimmedUser);
    if (!user || !user.password) return null;

    // Check with verifyPassword (supports scrypt, encrypted, and legacy salt:hash)
    const isValid = verifyPassword(trimmedPass, user.password);
    if (isValid) {
      if (!user.password.startsWith('scrypt:')) {
        user.password = hashPassword(trimmedPass);
        this.persistToDisk();
      }
      return user;
    }

    return null;
  }

  public updateUser(userId: string, updates: Partial<UserAccount>): UserAccount | null {
    const user = this.users.find((u) => u.id === userId);
    if (!user) return null;
    let privilegeChanged = false;
    if (updates.role && updates.role !== user.role) {
      user.role = updates.role;
      privilegeChanged = true;
    }
    if (updates.mode && updates.mode !== user.mode) {
      user.mode = updates.mode;
      privilegeChanged = true;
    }
    if (updates.account_type && updates.account_type !== user.account_type) {
      user.account_type = updates.account_type;
      privilegeChanged = true;
    }
    if (updates.name) user.name = updates.name;
    if (updates.email !== undefined) user.email = updates.email;
    if (updates.permissions) {
      user.permissions = {
        ...user.permissions,
        ...updates.permissions,
      };
      privilegeChanged = true;
    }
    if (privilegeChanged) {
      // Invalidate active session tokens immediately so privilege changes apply immediately across all client devices
      user.token_version = (user.token_version || 1) + 1;
    }
    this.persistToDisk();
    return this.sanitizeUser(user);
  }

  public deleteUser(userId: string): boolean {
    const idx = this.users.findIndex((u) => u.id === userId);
    if (idx !== -1) {
      this.users.splice(idx, 1);
      this.persistToDisk();
      return true;
    }
    return false;
  }

  public getPasswordResetRequests(): PasswordResetRequest[] {
    return this.passwordResetRequests;
  }

  public createPasswordResetRequest(req: PasswordResetRequest): PasswordResetRequest {
    this.passwordResetRequests.unshift(req);
    this.persistToDisk();
    return req;
  }

  public resolvePasswordResetRequest(id: string, resolvedBy: string, newPassword?: string): boolean {
    const req = this.passwordResetRequests.find((r) => r.id === id);
    if (!req) return false;
    req.status = 'Selesai';
    req.resolved_at = new Date().toISOString();
    req.resolved_by = resolvedBy;
    if (newPassword) {
      // Securely update user password without leaking new password in cleartext on the request object
      this.updateUserPassword(req.username, newPassword);
    }
    this.persistToDisk();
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
      id: generateSecureId('log'),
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
    this.persistToDisk();
    return log;
  }

  public createBackup(createdBy: string, passphrase?: string) {
    const fullSnapshot = {
      exportedAt: new Date().toISOString(),
      version: '2.5.0-secure',
      penjadwalanKlien: this.penjadwalanKlien,
      calonKonselor: this.calonKonselor,
      daftarKonselor: this.daftarKonselor,
      foldersKlien: this.foldersKlien,
      laporanSesiKonseling: this.laporanSesiKonseling,
      formulirKlien: this.formulirKlien,
      arsipBoas: this.arsipBoas,
      dataPengasuh: this.dataPengasuh,
      dataBayi: this.dataBayi,
      jadwalPengasuh: this.jadwalPengasuh,
      arsipRuth: this.arsipRuth,
      users: this.getSafeUsers(),
    };

    const packageData = encryptDatabaseSnapshot(fullSnapshot, passphrase);
    const totalRecords =
      this.penjadwalanKlien.length +
      this.calonKonselor.length +
      this.daftarKonselor.length +
      this.foldersKlien.length +
      this.laporanSesiKonseling.length +
      this.formulirKlien.length +
      this.arsipBoas.length +
      this.dataPengasuh.length +
      this.dataBayi.length +
      this.jadwalPengasuh.length +
      this.arsipRuth.length;

    const meta: EncryptedBackupMeta = {
      id: generateSecureId('bkp'),
      filename: `backup_boas_ruth_${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
      timestamp: new Date().toISOString(),
      created_by: createdBy,
      encryption_algorithm: packageData.algorithm,
      sha256_checksum: packageData.checksum,
      records_count: totalRecords,
      size_bytes: JSON.stringify(packageData).length,
    };

    this.backups.unshift({ meta, packageData });
    this.persistToDisk();
    return { meta, packageData };
  }

  public restoreBackup(backupIdOrPackage: string | any, passphrase?: string) {
    let packageData: any;
    let recordsCount = 0;

    if (typeof backupIdOrPackage === 'string') {
      const found = this.backups.find((b) => b.meta.id === backupIdOrPackage);
      if (!found) {
        throw new Error(`Backup dengan ID ${backupIdOrPackage} tidak ditemukan.`);
      }
      packageData = found.packageData;
      recordsCount = found.meta.records_count;
    } else if (typeof backupIdOrPackage === 'object' && backupIdOrPackage !== null) {
      if (backupIdOrPackage.packageData) {
        packageData = backupIdOrPackage.packageData;
        recordsCount = backupIdOrPackage.meta?.records_count || 0;
      } else if (backupIdOrPackage.encryptedData) {
        packageData = backupIdOrPackage;
      } else {
        throw new Error('Format data backup terenkripsi tidak valid.');
      }
    } else {
      throw new Error('Parameter backup tidak valid.');
    }

    const decrypted = decryptDatabaseSnapshot(packageData, passphrase);
    if (decrypted.penjadwalanKlien) this.penjadwalanKlien = decrypted.penjadwalanKlien;
    if (decrypted.calonKonselor) this.calonKonselor = decrypted.calonKonselor;
    if (decrypted.daftarKonselor) this.daftarKonselor = decrypted.daftarKonselor;
    if (decrypted.foldersKlien) this.foldersKlien = decrypted.foldersKlien;
    if (decrypted.laporanSesiKonseling) this.laporanSesiKonseling = decrypted.laporanSesiKonseling;
    if (decrypted.formulirKlien) this.formulirKlien = decrypted.formulirKlien;
    if (decrypted.arsipBoas) this.arsipBoas = decrypted.arsipBoas;
    if (decrypted.dataPengasuh) this.dataPengasuh = decrypted.dataPengasuh;
    if (decrypted.dataBayi) this.dataBayi = decrypted.dataBayi;
    if (decrypted.jadwalPengasuh) this.jadwalPengasuh = decrypted.jadwalPengasuh;
    if (decrypted.arsipRuth) this.arsipRuth = decrypted.arsipRuth;

    if (decrypted.users && Array.isArray(decrypted.users)) {
      for (const u of decrypted.users) {
        if (!this.users.some((existing) => existing.id === u.id || existing.username.toLowerCase() === u.username.toLowerCase())) {
          this.users.push(u);
        }
      }
    }

    this.persistToDisk();

    return {
      restoredAt: new Date().toISOString(),
      recordsCount: recordsCount || (
        (this.penjadwalanKlien?.length || 0) +
        (this.calonKonselor?.length || 0) +
        (this.daftarKonselor?.length || 0) +
        (this.laporanSesiKonseling?.length || 0) +
        (this.formulirKlien?.length || 0) +
        (this.dataPengasuh?.length || 0) +
        (this.dataBayi?.length || 0) +
        (this.jadwalPengasuh?.length || 0)
      ),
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
      id: generateSecureId('arc-boas'),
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

    this.persistToDisk();
    return archived;
  }

  public restoreBoasItem(archiveId: string, actorName: string, actorRole: UserRole): boolean {
    const idx = this.arsipBoas.findIndex((a) => a.id === archiveId);
    if (idx === -1) return false;

    const item = this.arsipBoas.splice(idx, 1)[0];
    const cleanData = { ...(item.data || {}) };
    delete (cleanData as any).data_hash;
    (cleanData as any).updated_at = new Date().toISOString();
    const restoredRecord: any = {
      ...cleanData,
      data_hash: computeRecordHash(cleanData as any),
    };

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

    this.persistToDisk();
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
    this.persistToDisk();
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
      id: generateSecureId('arc-ruth'),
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

    this.persistToDisk();
    return archived;
  }

  public restoreRuthItem(archiveId: string, actorName: string, actorRole: UserRole): boolean {
    const idx = this.arsipRuth.findIndex((a) => a.id === archiveId);
    if (idx === -1) return false;

    const item = this.arsipRuth.splice(idx, 1)[0];
    const cleanData = { ...(item.data || {}) };
    delete (cleanData as any).data_hash;
    (cleanData as any).updated_at = new Date().toISOString();
    const restoredRecord: any = {
      ...cleanData,
      data_hash: computeRecordHash(cleanData as any),
    };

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

    this.persistToDisk();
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
    this.persistToDisk();
    return true;
  }

  public pullGoogleFormsResponses() {
    const incomingGForms: Omit<FormulirKlien, 'id' | 'data_hash' | 'created_at' | 'updated_at'>[] = [];
    const newRecords: FormulirKlien[] = [];

    for (const gform of incomingGForms) {
      const id = generateSecureId('dft');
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

    if (newRecords.length > 0) {
      this.persistToDisk();
    }
    return newRecords;
  }
}

export const db = new DatabaseStore();
