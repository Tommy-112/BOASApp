import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool, PoolClient, types } from 'pg';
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
  PasswordResetRequest,
} from '../src/types.ts';
import { generateSqlDdlSchema } from '../src/schema/dbdiagram.ts';
import { getOneMonthCutoffDateStr } from '../src/utils/shiftCoverage.ts';
import {
  detectKonselingColumnMapping,
  buildRecordsFromMapping,
  mapParsedRecordToFormulirKlien,
  mapParsedRecordToCalonKonselor,
} from '../src/utils/konselingCsvParser.ts';
import {
  computeRecordHash,
  encryptDatabaseSnapshot,
  decryptDatabaseSnapshot,
  encryptPassword,
  hashPassword,
  verifyPassword,
  generateSecureId,
} from './crypto.ts';

// Keep DATE as 'YYYY-MM-DD' string, NUMERIC as float, BIGINT as number
types.setTypeParser(1082, (val) => val);
types.setTypeParser(1700, (val) => (val === null ? null : parseFloat(val)));
types.setTypeParser(20, (val) => (val === null ? null : parseInt(val, 10)));

function createPgPool(): Pool {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error('[DB] DATABASE_URL environment variable is missing.');
  }
  const parsed = new URL(rawUrl);
  const sslMode = parsed.searchParams.get('sslmode');
  const useSsl =
    sslMode === 'require' ||
    sslMode === 'verify-full' ||
    sslMode === 'verify-ca' ||
    parsed.hostname.includes('layerbase') ||
    parsed.hostname.includes('neon') ||
    parsed.hostname.includes('supabase');

  return new Pool({
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ''),
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });
}

export const pool = createPgPool();

pool.on('error', (err) => {
  console.error('[DB] Unexpected PostgreSQL pool error:', err);
});

const ADMIN_DEFAULT_PERMISSIONS = {
  can_view_audit_trail: true,
  can_create_account: true,
  can_reset_password: true,
  can_manage_backup: true,
  can_delete_account: true,
};

// ---- Value coercion helpers ----

const toInt = (v: unknown, fallback = 0): number => {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  const m = String(v ?? '').match(/-?\d+/);
  return m ? parseInt(m[0], 10) : fallback;
};

const toNum = (v: unknown, fallback = 0): number => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
};

const toDateStr = (v: unknown): string | null => {
  if (!v) return null;
  const s = String(v).trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

const todayDateStr = (): string => new Date().toISOString().slice(0, 10);

const toTimeStr = (v: unknown): string | null => {
  if (!v) return null;
  const s = String(v).trim().replace('.', ':');
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}:${m[3] || '00'}`;
};

const toTs = (v: unknown): string | null => {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const toStr = (v: unknown, fallback = ''): string =>
  v === undefined || v === null ? fallback : String(v);

type Queryable = Pool | PoolClient;

const ALLOWED_FK_TABLES = new Set([
  'account',
  'client_external',
  'folders_klien',
  'calon_counselor',
  'counselor',
  'ruth_babysitter',
  'ruth_baby',
]);

async function validFk(q: Queryable, table: string, id: unknown): Promise<string | null> {
  if (!ALLOWED_FK_TABLES.has(table)) {
    throw new Error(`Invalid foreign key lookup table: ${table}`);
  }
  if (id === undefined || id === null) return null;
  const s = String(id).trim();
  if (!s) return null;
  const res = await q.query(`SELECT id FROM ${table} WHERE id = $1 LIMIT 1`, [s]);
  return res.rowCount && res.rowCount > 0 ? s : null;
}

function hydrateRaw<T>(row: any): T {
  if (row?.raw_data && typeof row.raw_data === 'object' && Object.keys(row.raw_data).length > 0) {
    return row.raw_data as T;
  }
  const { raw_data: _raw, record_kind: _rk, ...rest } = row;
  return rest as T;
}

function mapAccountRow(row: any): UserAccount {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    email: row.email || '',
    password: row.password,
    role: row.role as UserRole,
    account_type: row.account_type || 'counselor',
    mode: (row.mode === 'RUTH' ? 'RUTH' : 'BOAS'),
    avatar: row.avatar || '',
    permissions: row.permissions || {},
    token_version: row.token_version ?? 1,
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : toStr(row.created_at),
  };
}

class DatabaseStore {
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  public async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this._doInit().catch((err) => {
      this.initPromise = null;
      throw err;
    });
    return this.initPromise;
  }

  private async _doInit(): Promise<void> {
    if (this.initialized) return;

    const { rows: schemaCheck } = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM information_schema.columns
       WHERE table_schema = 'public'
         AND ((table_name = 'database_backups' AND column_name = 'package_data')
           OR (table_name = 'client_external' AND column_name = 'raw_data'))`
    );

    if ((schemaCheck[0]?.cnt ?? 0) < 2) {
      const ddl = generateSqlDdlSchema();
      const statements = ddl
        .split(/;\s*\n/)
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith('--'));

      for (const stmt of statements) {
        if (/^CREATE\s+EXTENSION/i.test(stmt)) {
          try {
            await pool.query(stmt);
          } catch {
            // Managed PostgreSQL hosts may already install or restrict CREATE EXTENSION
          }
          continue;
        }
        await pool.query(stmt);
      }

      const migrations = [
        `ALTER TABLE client_external ADD COLUMN IF NOT EXISTS record_kind VARCHAR(30) DEFAULT 'penjadwalan'`,
        `ALTER TABLE client_external ADD COLUMN IF NOT EXISTS tgl_masuk VARCHAR(50) DEFAULT ''`,
        `ALTER TABLE client_external ADD COLUMN IF NOT EXISTS tipe_klien VARCHAR(50) DEFAULT ''`,
        `ALTER TABLE client_external ADD COLUMN IF NOT EXISTS formulir_klien_id VARCHAR(100) DEFAULT ''`,
        `ALTER TABLE client_external ADD COLUMN IF NOT EXISTS client_external_id VARCHAR(100) DEFAULT ''`,
        `ALTER TABLE client_external ADD COLUMN IF NOT EXISTS raw_data JSONB DEFAULT '{}'::jsonb`,
        `ALTER TABLE folders_klien ADD COLUMN IF NOT EXISTS raw_data JSONB DEFAULT '{}'::jsonb`,
        `ALTER TABLE calon_counselor ADD COLUMN IF NOT EXISTS raw_data JSONB DEFAULT '{}'::jsonb`,
        `ALTER TABLE counselor ADD COLUMN IF NOT EXISTS raw_data JSONB DEFAULT '{}'::jsonb`,
        `ALTER TABLE client_external_counseling_history ADD COLUMN IF NOT EXISTS raw_data JSONB DEFAULT '{}'::jsonb`,
        `ALTER TABLE ruth_baby ADD COLUMN IF NOT EXISTS raw_data JSONB DEFAULT '{}'::jsonb`,
        `ALTER TABLE ruth_babysitter ADD COLUMN IF NOT EXISTS raw_data JSONB DEFAULT '{}'::jsonb`,
        `ALTER TABLE ruth_jadwal ADD COLUMN IF NOT EXISTS raw_data JSONB DEFAULT '{}'::jsonb`,
        `ALTER TABLE database_backups ADD COLUMN IF NOT EXISTS package_data JSONB`,
        `ALTER TABLE client_external_counseling_history DROP CONSTRAINT IF EXISTS client_external_counseling_history_client_external_id_fkey`,
        `ALTER TABLE client_external_counseling_history ADD CONSTRAINT client_external_counseling_history_client_external_id_fkey FOREIGN KEY (client_external_id) REFERENCES client_external(id) ON DELETE SET NULL`,
        `CREATE INDEX IF NOT EXISTS idx_client_external_record_kind ON client_external (record_kind)`,
      ];

      for (const m of migrations) {
        await pool.query(m);
      }
    }

    await pool.query(`ALTER TABLE database_backups ADD COLUMN IF NOT EXISTS scope VARCHAR(20) DEFAULT 'ALL'`);

    // Enforce FR-4.1: Make audit_logs strictly append-only at the PostgreSQL layer
    await pool.query(`
      CREATE OR REPLACE FUNCTION prevent_audit_logs_mutation()
      RETURNS TRIGGER AS $$
      BEGIN
        RAISE EXCEPTION 'FR-4.1 Violation: audit_logs bersifat immutable dan tidak dapat diubah atau dihapus.';
      END;
      $$ LANGUAGE plpgsql;
      DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
      CREATE TRIGGER trg_audit_logs_immutable
        BEFORE UPDATE OR DELETE ON audit_logs
        FOR EACH ROW EXECUTE FUNCTION prevent_audit_logs_mutation();
    `);

    // Seed an initial Head Admin ONLY when database has no admin account AND INITIAL_ADMIN_PASSWORD env var is explicitly set
    const { rows: adminCountRows } = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM account WHERE role = 'admin'`
    );
    if ((adminCountRows[0]?.cnt ?? 0) === 0) {
      const envAdminPass = String(process.env.INITIAL_ADMIN_PASSWORD || '').trim();
      const envAdminUser = String(process.env.INITIAL_ADMIN_USERNAME || 'headadmin').trim();
      if (envAdminPass.length >= 8 && envAdminUser.length >= 3) {
        const nowIso = new Date().toISOString();
        await pool.query(
          `INSERT INTO account (id, username, name, email, password, role, account_type, mode, avatar, permissions, token_version, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'admin', 'admin', 'BOAS', '', $6::jsonb, 1, $7, $7)
           ON CONFLICT (username) DO NOTHING`,
          [
            generateSecureId('usr'),
            envAdminUser,
            envAdminUser,
            String(process.env.INITIAL_ADMIN_EMAIL || '').trim(),
            hashPassword(envAdminPass),
            JSON.stringify(ADMIN_DEFAULT_PERMISSIONS),
            nowIso,
          ]
        );
        console.log(`[DB] Seeded initial Head Admin account (${envAdminUser}) from environment variables.`);
      } else {
        console.log('[DB] No Head Admin account present. Complete First-Run Setup or Restore Backup in the UI.');
      }
    }

    await this.ensureAccountCounselorLinks();
    await this.purgeOutdatedRuthJadwal();

    this.initialized = true;
    console.log('[DB] Connected and initialized PostgreSQL persistence.');
  }

  public async getBootstrapStatus(): Promise<{
    needsSetup: boolean;
    hasAccounts: boolean;
    hasAdmin: boolean;
    envAdminConfigured: boolean;
  }> {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS total_accounts,
              COUNT(*) FILTER (WHERE role = 'admin')::int AS admin_accounts
       FROM account`
    );
    const hasAccounts = (rows[0]?.total_accounts ?? 0) > 0;
    const hasAdmin = (rows[0]?.admin_accounts ?? 0) > 0;
    const envAdminPass = String(process.env.INITIAL_ADMIN_PASSWORD || '').trim();
    return {
      needsSetup: !hasAdmin,
      hasAccounts,
      hasAdmin,
      envAdminConfigured: envAdminPass.length >= 8,
    };
  }

  public async bootstrapInitialAdmin(input: {
    username: string;
    name: string;
    email?: string;
    password: string;
  }): Promise<UserAccount> {
    const username = String(input.username || '').trim();
    const name = String(input.name || username).trim();
    const email = String(input.email || '').trim();
    const password = String(input.password || '').trim();

    if (username.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
      throw new Error('Username minimal 3 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.');
    }
    if (name.length < 2) {
      throw new Error('Nama lengkap Head Admin minimal 2 karakter.');
    }
    if (password.length < 8) {
      throw new Error('Password Head Admin awal minimal 8 karakter.');
    }

    const client = await pool.connect();
    let createdRow: any;
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(728194)');

      const { rows: adminRows } = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM account WHERE role = 'admin'`
      );
      if ((adminRows[0]?.cnt ?? 0) > 0) {
        throw new Error('Akun Head Admin sudah terdaftar. Setup awal hanya tersedia sebelum ada Head Admin.');
      }

      const { rows: dupRows } = await client.query(
        `SELECT 1 FROM account WHERE LOWER(username) = LOWER($1) LIMIT 1`,
        [username]
      );
      if ((dupRows.length ?? 0) > 0) {
        throw new Error(`Username "${username}" sudah digunakan.`);
      }

      const nowIso = new Date().toISOString();
      const id = generateSecureId('usr');
      const hashed = hashPassword(password);
      const { rows } = await client.query(
        `INSERT INTO account (id, username, name, email, password, role, account_type, mode, avatar, permissions, token_version, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'admin', 'admin', 'BOAS', '', $6::jsonb, 1, $7, $7)
         RETURNING *`,
        [id, username, name, email, hashed, JSON.stringify(ADMIN_DEFAULT_PERMISSIONS), nowIso]
      );
      createdRow = rows[0];

      await this.recordAuditLog(
        name,
        'admin',
        'CREATE',
        'Audit Trail',
        `Inisialisasi akun Head Admin pertama: ${username} (${name})`,
        id,
        '127.0.0.1',
        client
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await this.ensureAccountCounselorLinks();
    return this.sanitizeUser(mapAccountRow(createdRow));
  }

  public async ensureAccountCounselorLinks(): Promise<void> {
    const counselorRoles = new Set<string>(['admin', 'counselor_boas', 'boas_counselor', 'counselor']);
    const nonCounselorRoles = ['counselor_ruth', 'ruth_coordinator', 'security_auditor'];

    const { rows: statusRows } = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM account a
          WHERE a.role IN ('admin', 'counselor_boas', 'boas_counselor', 'counselor')
            AND NOT EXISTS (SELECT 1 FROM counselor c WHERE c.account_id = a.id)) AS unlinked,
         (SELECT COUNT(*)::int FROM counselor c
          JOIN account a ON c.account_id = a.id
          WHERE a.role = ANY($1::text[])) AS non_counselor_linked`,
      [nonCounselorRoles]
    );

    const nonCounselorCount = statusRows[0]?.non_counselor_linked ?? 0;
    if (nonCounselorCount > 0) {
      await pool.query(
        `DELETE FROM counselor
         WHERE account_id IN (
           SELECT id FROM account WHERE role = ANY($1::text[])
         )`,
        [nonCounselorRoles]
      );
    }

    if ((statusRows[0]?.unlinked ?? 0) === 0) return;

    const [accounts, counselors, archived] = await Promise.all([
      this.getUsers(),
      this.getDaftarKonselor(),
      this.getArsip('BOAS'),
    ]);

    const cleanName = (s?: string) =>
      String(s || '')
        .replace(/^(kak|ibu|bapak|bp|ibu)\s+/i, '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toLowerCase();

    const defaultPosisiForRole = (acc: UserAccount): string => {
      switch (acc.role) {
        case 'admin':
          return 'Head Admin & Konselor';
        case 'counselor_boas':
          return 'Admin BOAS & Konselor';
        case 'boas_counselor':
        case 'counselor':
        default:
          return 'Konselor';
      }
    };

    const assignedCounselorIds = new Set(
      counselors.filter((c) => c.account_id).map((c) => c.id)
    );

    for (const acc of accounts) {
      if (!counselorRoles.has(acc.role)) continue;

      const alreadyLinked = counselors.some(
        (c) => c.account_id && String(c.account_id) === String(acc.id)
      );
      if (alreadyLinked) continue;

      const isArchivedForAccount = archived.some(
        (a) =>
          a.category === 'Daftar Konselor' &&
          a.data?.account_id &&
          String(a.data.account_id) === String(acc.id)
      );
      if (isArchivedForAccount) continue;

      const accEmail = (acc.email || '').trim().toLowerCase();
      const accClean = cleanName(acc.name || acc.username);

      const unlinkedMatch = counselors.find((c) => {
        if (c.account_id || assignedCounselorIds.has(c.id)) return false;
        if (accEmail && c.email && c.email.trim().toLowerCase() === accEmail) return true;
        const cClean = cleanName(c.nama);
        return Boolean(accClean && cClean && (cClean === accClean || cClean.includes(accClean) || accClean.includes(cClean)));
      });

      const now = new Date().toISOString();
      if (unlinkedMatch) {
        assignedCounselorIds.add(unlinkedMatch.id);
        const { data_hash: _h, ...rest } = unlinkedMatch;
        const updatedWithoutHash: DaftarKonselor = {
          ...rest,
          account_id: acc.id,
          updated_at: now,
        };
        await this.saveDaftarKonselor({
          ...updatedWithoutHash,
          data_hash: computeRecordHash(updatedWithoutHash as any),
        });
      } else {
        const newWithoutHash: DaftarKonselor = {
          id: `dk-acc-${acc.id}`,
          account_id: acc.id,
          nama: acc.name || acc.username,
          nama_lengkap: acc.name || acc.username,
          kelamin: 'P',
          no_wa: '',
          email: acc.email || '',
          alamat: '',
          posisi: defaultPosisiForRole(acc),
          keahlian_spesialisasi: '',
          status_aktif: 'Aktif',
          status_aktif_bool: true,
          tgl_diterima: (acc.created_at || now).slice(0, 10),
          created_at: acc.created_at || now,
          updated_at: now,
        };
        await this.saveDaftarKonselor({
          ...newWithoutHash,
          data_hash: computeRecordHash(newWithoutHash as any),
        });
      }
    }
  }

  public async close(): Promise<void> {
    await pool.end();
  }

  // ===================== USERS & AUTH =====================

  public sanitizeUser(user: UserAccount): UserAccount {
    const { password: _p, ...safe } = user;
    return safe as UserAccount;
  }

  public async getUsers(): Promise<UserAccount[]> {
    const { rows } = await pool.query('SELECT * FROM account ORDER BY created_at ASC');
    return rows.map(mapAccountRow);
  }

  public async getSafeUsers(): Promise<UserAccount[]> {
    const users = await this.getUsers();
    return users.map((u) => this.sanitizeUser(u));
  }

  public async findUserById(id: string): Promise<UserAccount | null> {
    const { rows } = await pool.query('SELECT * FROM account WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? mapAccountRow(rows[0]) : null;
  }

  public async findUserByUsername(username: string): Promise<UserAccount | null> {
    const { rows } = await pool.query('SELECT * FROM account WHERE LOWER(username) = LOWER($1) LIMIT 1', [username.trim()]);
    return rows[0] ? mapAccountRow(rows[0]) : null;
  }

  public async createUser(user: UserAccount): Promise<UserAccount> {
    const hashed = user.password ? encryptPassword(user.password) : '';
    const now = user.created_at || new Date().toISOString();
    const { rows } = await pool.query(
      `INSERT INTO account (id, username, name, email, password, role, account_type, mode, avatar, permissions, token_version, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $12)
       RETURNING *`,
      [
        user.id,
        user.username,
        user.name,
        user.email || '',
        hashed,
        user.role || 'counselor',
        user.account_type || 'counselor',
        user.mode === 'RUTH' ? 'RUTH' : 'BOAS',
        user.avatar || '',
        JSON.stringify(user.permissions || {}),
        user.token_version || 1,
        now,
      ]
    );
    return this.sanitizeUser(mapAccountRow(rows[0]));
  }

  public async updateUserPassword(userIdOrUsername: string, newPass: string): Promise<boolean> {
    const hashed = hashPassword(newPass);
    const res = await pool.query(
      `UPDATE account
       SET password = $2, token_version = COALESCE(token_version, 1) + 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 OR LOWER(username) = LOWER($1)`,
      [userIdOrUsername, hashed]
    );
    return (res.rowCount ?? 0) > 0;
  }

  public async verifyUserCredentials(username: string, plainPassword: string): Promise<UserAccount | null> {
    const trimmedUser = String(username || '').trim();
    const trimmedPass = String(plainPassword || '').trim();
    if (!trimmedUser || !trimmedPass) return null;

    const user = await this.findUserByUsername(trimmedUser);
    if (!user || !user.password) return null;

    const isValid = verifyPassword(trimmedPass, user.password);
    if (!isValid) return null;

    if (!user.password.startsWith('scrypt:')) {
      const upgraded = hashPassword(trimmedPass);
      await pool.query('UPDATE account SET password = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1', [user.id, upgraded]);
      user.password = upgraded;
    }
    return user;
  }

  public async updateUser(userId: string, updates: Partial<UserAccount>): Promise<UserAccount | null> {
    const current = await this.findUserById(userId);
    if (!current) return null;

    let privilegeChanged = false;
    const nextRole = updates.role && updates.role !== current.role ? (privilegeChanged = true, updates.role) : current.role;
    const nextMode = updates.mode && updates.mode !== current.mode ? (privilegeChanged = true, updates.mode) : current.mode;
    const nextAccType =
      updates.account_type && updates.account_type !== current.account_type
        ? (privilegeChanged = true, updates.account_type)
        : current.account_type;
    const nextName = updates.name || current.name;
    const nextEmail = updates.email !== undefined ? updates.email : current.email;
    const nextPerms = updates.permissions
      ? (privilegeChanged = true, { ...(current.permissions || {}), ...updates.permissions })
      : current.permissions || {};
    const nextTokenVersion = privilegeChanged ? (current.token_version || 1) + 1 : current.token_version || 1;

    const { rows } = await pool.query(
      `UPDATE account
       SET role = $2, mode = $3, account_type = $4, name = $5, email = $6, permissions = $7::jsonb, token_version = $8, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [userId, nextRole, nextMode, nextAccType, nextName, nextEmail, JSON.stringify(nextPerms), nextTokenVersion]
    );
    return rows[0] ? this.sanitizeUser(mapAccountRow(rows[0])) : null;
  }

  public async deleteUser(userId: string): Promise<boolean> {
    const res = await pool.query('DELETE FROM account WHERE id = $1', [userId]);
    return (res.rowCount ?? 0) > 0;
  }

  // ===================== PASSWORD RESET REQUESTS =====================

  public async getPasswordResetRequests(): Promise<PasswordResetRequest[]> {
    const { rows } = await pool.query('SELECT * FROM password_reset_requests ORDER BY created_at DESC');
    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      nama: r.nama || '',
      email: r.email || '',
      mode: r.mode || 'ALL',
      status: r.status || 'Menunggu Reset',
      catatan: r.catatan || '',
      created_at: r.created_at instanceof Date ? r.created_at.toISOString() : toStr(r.created_at),
      resolved_at: r.resolved_at instanceof Date ? r.resolved_at.toISOString() : r.resolved_at || undefined,
      resolved_by: r.resolved_by || undefined,
    }));
  }

  public async createPasswordResetRequest(req: PasswordResetRequest): Promise<PasswordResetRequest> {
    await pool.query(
      `INSERT INTO password_reset_requests (id, username, nama, email, mode, status, catatan, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [req.id, req.username, req.nama || '', req.email || '', req.mode || 'ALL', req.status, req.catatan || '', req.created_at]
    );
    return req;
  }

  public async resolvePasswordResetRequest(id: string, resolvedByIdOrName: string, newPassword?: string): Promise<boolean> {
    const { rows } = await pool.query('SELECT * FROM password_reset_requests WHERE id = $1 LIMIT 1', [id]);
    const reqItem = rows[0];
    if (!reqItem) return false;

    const resolvedByFk = await validFk(pool, 'account', resolvedByIdOrName);
    await pool.query(
      `UPDATE password_reset_requests
       SET status = 'Selesai', resolved_at = CURRENT_TIMESTAMP, resolved_by = $2
       WHERE id = $1`,
      [id, resolvedByFk]
    );
    if (newPassword) {
      await this.updateUserPassword(reqItem.username, newPassword);
    }
    return true;
  }

  // ===================== AUDIT LOGS =====================

  public async getAuditLogs(limit = 500): Promise<AuditLog[]> {
    const { rows } = await pool.query('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT $1', [limit]);
    return rows.map((r) => ({
      id: r.id,
      timestamp: r.timestamp instanceof Date ? r.timestamp.toISOString() : toStr(r.timestamp),
      actor_name: r.actor_name,
      actor_role: r.actor_role as UserRole,
      action: r.action || r.action_type,
      action_type: r.action_type,
      entity: r.entity || r.entity_type,
      entity_type: r.entity_type,
      record_id: r.record_id || undefined,
      entity_id: r.entity_id || undefined,
      details: r.details,
      integrity_hash: r.integrity_hash,
      ip_address: r.ip_address,
    }));
  }

  public async recordAuditLog(
    actorName: string,
    actorRole: UserRole,
    actionType: AuditLog['action_type'],
    entityType: AuditLog['entity_type'],
    details: string,
    recordId?: string,
    ip = '127.0.0.1',
    client: Queryable = pool
  ): Promise<AuditLog> {
    const ts = new Date().toISOString();
    const log: AuditLog = {
      id: generateSecureId('log'),
      timestamp: ts,
      actor_name: actorName || 'System',
      actor_role: actorRole || 'admin',
      action_type: actionType,
      entity_type: entityType,
      record_id: recordId,
      details,
      integrity_hash: computeRecordHash({ actorName, actionType, entityType, details, ts }),
      ip_address: ip,
    };

    await client.query(
      `INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, action, action_type, entity, entity_type, record_id, entity_id, details, integrity_hash, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        log.id,
        log.timestamp,
        log.actor_name,
        log.actor_role,
        String(actionType || ''),
        String(actionType || ''),
        String(entityType || ''),
        String(entityType || ''),
        recordId || '',
        recordId || '',
        log.details,
        log.integrity_hash || '',
        ip,
      ]
    );
    return log;
  }

  // ===================== CLIENT EXTERNAL (PENJADWALAN & FORMULIR) =====================

  private async upsertClientExternal(item: any, recordKind: 'penjadwalan' | 'formulir', client: Queryable = pool) {
    const editedBy = await validFk(client, 'account', item.edited_by);
    const namaLengkap = toStr(item.nama_lengkap || item.nama || 'Tanpa Nama');
    const createdAt = toTs(item.created_at) || new Date().toISOString();
    const updatedAt = toTs(item.updated_at) || createdAt;
    const editedAt = toTs(item.edited_at) || updatedAt;

    await client.query(
      `INSERT INTO client_external (
        id, input_timestamp, informed_consent, nama_lengkap, nama_panggilan, no_wa, email, kelamin,
        tempat_tanggal_lahir, usia, status_perkawinan, status_mengandung, alamat, anak_keberapa,
        status_orang_tua, tinggal_dengan_siapa, agama, suku_bangsa, pendidikan_terakhir, pekerjaan,
        nama_instansi, semester_kelas, permintaan_atas_siapa, masalah_utama,
        terakhir_ke_psikolog_psikiater, history_psikolog_psikiater_lama, riwayat_obat, tanda_masalah,
        file_bukti_pembayaran, source, client_category, data_hash, status_triase, status_sesi,
        pj_konselor, konselor_id, tanggal_jadwal, jam_mulai, jam_selesai, jam_sesi,
        tempat_konseling, online_offline, folder_id, catatan_jadwal, jumlah_sesi,
        record_kind, tgl_masuk, tipe_klien, formulir_klien_id, client_external_id, raw_data,
        edited_by, edited_at, created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,
        $25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42,$43,$44,$45,
        $46,$47,$48,$49,$50,$51::jsonb,$52,$53,$54,$55
      )
      ON CONFLICT (id) DO UPDATE SET
        input_timestamp = EXCLUDED.input_timestamp,
        informed_consent = EXCLUDED.informed_consent,
        nama_lengkap = EXCLUDED.nama_lengkap,
        nama_panggilan = EXCLUDED.nama_panggilan,
        no_wa = EXCLUDED.no_wa,
        email = EXCLUDED.email,
        kelamin = EXCLUDED.kelamin,
        tempat_tanggal_lahir = EXCLUDED.tempat_tanggal_lahir,
        usia = EXCLUDED.usia,
        status_perkawinan = EXCLUDED.status_perkawinan,
        status_mengandung = EXCLUDED.status_mengandung,
        alamat = EXCLUDED.alamat,
        anak_keberapa = EXCLUDED.anak_keberapa,
        status_orang_tua = EXCLUDED.status_orang_tua,
        tinggal_dengan_siapa = EXCLUDED.tinggal_dengan_siapa,
        agama = EXCLUDED.agama,
        suku_bangsa = EXCLUDED.suku_bangsa,
        pendidikan_terakhir = EXCLUDED.pendidikan_terakhir,
        pekerjaan = EXCLUDED.pekerjaan,
        nama_instansi = EXCLUDED.nama_instansi,
        semester_kelas = EXCLUDED.semester_kelas,
        permintaan_atas_siapa = EXCLUDED.permintaan_atas_siapa,
        masalah_utama = EXCLUDED.masalah_utama,
        terakhir_ke_psikolog_psikiater = EXCLUDED.terakhir_ke_psikolog_psikiater,
        history_psikolog_psikiater_lama = EXCLUDED.history_psikolog_psikiater_lama,
        riwayat_obat = EXCLUDED.riwayat_obat,
        tanda_masalah = EXCLUDED.tanda_masalah,
        file_bukti_pembayaran = EXCLUDED.file_bukti_pembayaran,
        source = EXCLUDED.source,
        client_category = EXCLUDED.client_category,
        data_hash = EXCLUDED.data_hash,
        status_triase = EXCLUDED.status_triase,
        status_sesi = EXCLUDED.status_sesi,
        pj_konselor = EXCLUDED.pj_konselor,
        konselor_id = EXCLUDED.konselor_id,
        tanggal_jadwal = EXCLUDED.tanggal_jadwal,
        jam_mulai = EXCLUDED.jam_mulai,
        jam_selesai = EXCLUDED.jam_selesai,
        jam_sesi = EXCLUDED.jam_sesi,
        tempat_konseling = EXCLUDED.tempat_konseling,
        online_offline = EXCLUDED.online_offline,
        folder_id = EXCLUDED.folder_id,
        catatan_jadwal = EXCLUDED.catatan_jadwal,
        jumlah_sesi = EXCLUDED.jumlah_sesi,
        record_kind = EXCLUDED.record_kind,
        tgl_masuk = EXCLUDED.tgl_masuk,
        tipe_klien = EXCLUDED.tipe_klien,
        formulir_klien_id = EXCLUDED.formulir_klien_id,
        client_external_id = EXCLUDED.client_external_id,
        raw_data = EXCLUDED.raw_data,
        edited_by = EXCLUDED.edited_by,
        edited_at = EXCLUDED.edited_at,
        updated_at = EXCLUDED.updated_at`,
      [
        item.id,
        toTs(item.input_timestamp || item.timestamp) || createdAt,
        item.informed_consent !== false,
        namaLengkap,
        toStr(item.nama_panggilan),
        toStr(item.no_wa),
        toStr(item.email),
        toStr(item.kelamin),
        toStr(item.tempat_tanggal_lahir),
        toInt(item.usia, 0),
        toStr(item.status_perkawinan),
        toStr(item.status_mengandung),
        toStr(item.alamat),
        toStr(item.anak_keberapa),
        toStr(item.status_orang_tua),
        toStr(item.tinggal_dengan_siapa),
        toStr(item.agama),
        toStr(item.suku_bangsa),
        toStr(item.pendidikan_terakhir),
        toStr(item.pekerjaan),
        toStr(item.nama_instansi),
        toStr(item.semester_kelas),
        toStr(item.permintaan_atas_siapa),
        toStr(item.masalah_utama),
        toStr(item.terakhir_ke_psikolog_psikiater),
        toStr(item.history_psikolog_psikiater_lama),
        toStr(item.riwayat_obat),
        toStr(item.tanda_masalah),
        toStr(item.file_bukti_pembayaran),
        toStr(item.source, 'Manual_Input'),
        toStr(item.client_category, 'client_external'),
        toStr(item.data_hash),
        toStr(item.status_triase, 'Belum Ditentukan'),
        toStr(item.status_sesi, 'Menunggu Sesi'),
        toStr(item.pj_konselor),
        toStr(item.konselor_id),
        toDateStr(item.tanggal_jadwal),
        toTimeStr(item.jam_mulai),
        toTimeStr(item.jam_selesai),
        toStr(item.jam_sesi),
        toStr(item.tempat_konseling),
        toStr(item.online_offline, 'Offline'),
        toStr(item.folder_id),
        toStr(item.catatan_jadwal),
        toInt(item.jumlah_sesi, 0),
        recordKind,
        toStr(item.tgl_masuk),
        toStr(item.tipe_klien),
        toStr(item.formulir_klien_id),
        toStr(item.client_external_id),
        JSON.stringify(item),
        editedBy,
        editedAt,
        createdAt,
        updatedAt,
      ]
    );
  }

  public async getPenjadwalanKlien(): Promise<PenjadwalanKlien[]> {
    const { rows } = await pool.query(
      `SELECT * FROM client_external WHERE COALESCE(record_kind, 'penjadwalan') = 'penjadwalan' ORDER BY created_at DESC`
    );
    return rows.map((r) => hydrateRaw<PenjadwalanKlien>(r));
  }

  public async getPenjadwalanKlienById(id: string): Promise<PenjadwalanKlien | null> {
    const { rows } = await pool.query(
      `SELECT * FROM client_external WHERE id = $1 AND COALESCE(record_kind, 'penjadwalan') = 'penjadwalan' LIMIT 1`,
      [id]
    );
    return rows[0] ? hydrateRaw<PenjadwalanKlien>(rows[0]) : null;
  }

  public async savePenjadwalanKlien(item: PenjadwalanKlien, client: Queryable = pool): Promise<PenjadwalanKlien> {
    await this.upsertClientExternal(item, 'penjadwalan', client);
    return item;
  }

  public async deletePenjadwalanKlien(id: string, client: Queryable = pool): Promise<PenjadwalanKlien | null> {
    const { rows } = await client.query(
      `DELETE FROM client_external WHERE id = $1 AND COALESCE(record_kind, 'penjadwalan') = 'penjadwalan' RETURNING *`,
      [id]
    );
    return rows[0] ? hydrateRaw<PenjadwalanKlien>(rows[0]) : null;
  }

  public async getFormulirKlien(): Promise<FormulirKlien[]> {
    const { rows } = await pool.query(
      `SELECT * FROM client_external WHERE record_kind = 'formulir' ORDER BY created_at DESC`
    );
    return rows.map((r) => hydrateRaw<FormulirKlien>(r));
  }

  public async getFormulirKlienById(id: string): Promise<FormulirKlien | null> {
    const { rows } = await pool.query(
      `SELECT * FROM client_external WHERE id = $1 AND record_kind = 'formulir' LIMIT 1`,
      [id]
    );
    return rows[0] ? hydrateRaw<FormulirKlien>(rows[0]) : null;
  }

  public async saveFormulirKlien(item: FormulirKlien, client: Queryable = pool): Promise<FormulirKlien> {
    await this.upsertClientExternal(item, 'formulir', client);
    return item;
  }

  public async deleteFormulirKlien(id: string, client: Queryable = pool): Promise<FormulirKlien | null> {
    const { rows } = await client.query(
      `DELETE FROM client_external WHERE id = $1 AND record_kind = 'formulir' RETURNING *`,
      [id]
    );
    return rows[0] ? hydrateRaw<FormulirKlien>(rows[0]) : null;
  }

  // ===================== FOLDERS KLIEN =====================

  public async getFoldersKlien(): Promise<FolderKlien[]> {
    const { rows } = await pool.query('SELECT * FROM folders_klien ORDER BY created_at DESC');
    return rows.map((r) => hydrateRaw<FolderKlien>(r));
  }

  public async getFolderKlienById(id: string): Promise<FolderKlien | null> {
    const { rows } = await pool.query('SELECT * FROM folders_klien WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? hydrateRaw<FolderKlien>(rows[0]) : null;
  }

  public async saveFolderKlien(item: FolderKlien, client: Queryable = pool): Promise<FolderKlien> {
    const editedBy = await validFk(client, 'account', item.edited_by);
    const createdAt = toTs(item.created_at) || new Date().toISOString();
    const updatedAt = toTs(item.updated_at) || createdAt;
    const editedAt = toTs(item.edited_at) || updatedAt;

    await client.query(
      `INSERT INTO folders_klien (id, klien_id, nama_klien, nama_folder, catatan, status_triase, pj_konselor, created_at, updated_at, raw_data, edited_by, edited_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12)
       ON CONFLICT (id) DO UPDATE SET
        klien_id = EXCLUDED.klien_id,
        nama_klien = EXCLUDED.nama_klien,
        nama_folder = EXCLUDED.nama_folder,
        catatan = EXCLUDED.catatan,
        status_triase = EXCLUDED.status_triase,
        pj_konselor = EXCLUDED.pj_konselor,
        updated_at = EXCLUDED.updated_at,
        raw_data = EXCLUDED.raw_data,
        edited_by = EXCLUDED.edited_by,
        edited_at = EXCLUDED.edited_at`,
      [
        item.id,
        toStr(item.klien_id),
        toStr(item.nama_klien),
        toStr(item.nama_folder),
        toStr(item.catatan),
        toStr(item.status_triase),
        toStr(item.pj_konselor),
        createdAt,
        updatedAt,
        JSON.stringify(item),
        editedBy,
        editedAt,
      ]
    );
    return item;
  }

  public async deleteFolderKlien(id: string): Promise<FolderKlien | null> {
    const { rows } = await pool.query('DELETE FROM folders_klien WHERE id = $1 RETURNING *', [id]);
    return rows[0] ? hydrateRaw<FolderKlien>(rows[0]) : null;
  }

  public async deleteFolderByKlienId(klienId: string, client: Queryable = pool): Promise<void> {
    await client.query('DELETE FROM folders_klien WHERE klien_id = $1', [klienId]);
  }

  // ===================== CALON KONSELOR =====================

  public async getCalonKonselor(): Promise<CalonKonselor[]> {
    const { rows } = await pool.query('SELECT * FROM calon_counselor ORDER BY created_at DESC');
    return rows.map((r) => hydrateRaw<CalonKonselor>(r));
  }

  public async getCalonKonselorById(id: string): Promise<CalonKonselor | null> {
    const { rows } = await pool.query('SELECT * FROM calon_counselor WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? hydrateRaw<CalonKonselor>(rows[0]) : null;
  }

  public async saveCalonKonselor(item: CalonKonselor, client: Queryable = pool): Promise<CalonKonselor> {
    const editedBy = await validFk(client, 'account', item.edited_by);
    const createdAt = toTs(item.created_at) || new Date().toISOString();
    const updatedAt = toTs(item.updated_at) || createdAt;
    const editedAt = toTs(item.edited_at) || updatedAt;

    await client.query(
      `INSERT INTO calon_counselor (
        id, nama, kelamin, tempat_tgl_lahir, no_wa, email, alamat, posisi, pengalaman,
        file_cv, komitmen_bulan, file_cv_komitmen_bulan, status_seleksi, data_hash,
        raw_data, edited_by, edited_at, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19)
      ON CONFLICT (id) DO UPDATE SET
        nama = EXCLUDED.nama,
        kelamin = EXCLUDED.kelamin,
        tempat_tgl_lahir = EXCLUDED.tempat_tgl_lahir,
        no_wa = EXCLUDED.no_wa,
        email = EXCLUDED.email,
        alamat = EXCLUDED.alamat,
        posisi = EXCLUDED.posisi,
        pengalaman = EXCLUDED.pengalaman,
        file_cv = EXCLUDED.file_cv,
        komitmen_bulan = EXCLUDED.komitmen_bulan,
        file_cv_komitmen_bulan = EXCLUDED.file_cv_komitmen_bulan,
        status_seleksi = EXCLUDED.status_seleksi,
        data_hash = EXCLUDED.data_hash,
        raw_data = EXCLUDED.raw_data,
        edited_by = EXCLUDED.edited_by,
        edited_at = EXCLUDED.edited_at,
        updated_at = EXCLUDED.updated_at`,
      [
        item.id,
        toStr(item.nama, 'Tanpa Nama'),
        toStr(item.kelamin),
        toStr(item.tempat_tgl_lahir),
        toStr(item.no_wa),
        toStr(item.email),
        toStr(item.alamat),
        toStr(item.posisi),
        toStr(item.pengalaman),
        toStr(item.file_cv),
        toInt(item.komitmen_bulan, 0),
        toStr(item.file_cv_komitmen_bulan),
        toStr(item.status_seleksi, 'Pending'),
        toStr(item.data_hash),
        JSON.stringify(item),
        editedBy,
        editedAt,
        createdAt,
        updatedAt,
      ]
    );
    return item;
  }

  public async deleteCalonKonselor(id: string, client: Queryable = pool): Promise<CalonKonselor | null> {
    const { rows } = await client.query('DELETE FROM calon_counselor WHERE id = $1 RETURNING *', [id]);
    return rows[0] ? hydrateRaw<CalonKonselor>(rows[0]) : null;
  }

  // ===================== DAFTAR KONSELOR =====================

  public async getDaftarKonselor(): Promise<DaftarKonselor[]> {
    const { rows } = await pool.query('SELECT * FROM counselor ORDER BY created_at DESC');
    return rows.map((r) => {
      const dk = hydrateRaw<DaftarKonselor>(r);
      return dk.data_hash ? dk : { ...dk, data_hash: computeRecordHash(dk as any) };
    });
  }

  public async getDaftarKonselorById(id: string): Promise<DaftarKonselor | null> {
    const { rows } = await pool.query('SELECT * FROM counselor WHERE id = $1 LIMIT 1', [id]);
    if (!rows[0]) return null;
    const dk = hydrateRaw<DaftarKonselor>(rows[0]);
    return dk.data_hash ? dk : { ...dk, data_hash: computeRecordHash(dk as any) };
  }

  public async saveDaftarKonselor(item: DaftarKonselor, client: Queryable = pool): Promise<DaftarKonselor> {
    const editedBy = await validFk(client, 'account', item.edited_by);
    const accountId = await validFk(client, 'account', item.account_id);
    const asalCalonId = await validFk(client, 'calon_counselor', item.asal_calon_id);
    const createdAt = toTs(item.created_at) || new Date().toISOString();
    const updatedAt = toTs(item.updated_at) || createdAt;
    const editedAt = toTs(item.edited_at) || updatedAt;

    await client.query(
      `INSERT INTO counselor (
        id, account_id, tgl_diterima, nama, nama_lengkap, kelamin, tempat_tgl_lahir, usia,
        no_wa, email, alamat, posisi, keahlian_spesialisasi, pengalaman, file_cv, komitmen_bulan,
        status_aktif, status_aktif_bool, asal_calon_id, data_hash, raw_data, edited_by, edited_at,
        created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22,$23,$24,$25)
      ON CONFLICT (id) DO UPDATE SET
        account_id = EXCLUDED.account_id,
        tgl_diterima = EXCLUDED.tgl_diterima,
        nama = EXCLUDED.nama,
        nama_lengkap = EXCLUDED.nama_lengkap,
        kelamin = EXCLUDED.kelamin,
        tempat_tgl_lahir = EXCLUDED.tempat_tgl_lahir,
        usia = EXCLUDED.usia,
        no_wa = EXCLUDED.no_wa,
        email = EXCLUDED.email,
        alamat = EXCLUDED.alamat,
        posisi = EXCLUDED.posisi,
        keahlian_spesialisasi = EXCLUDED.keahlian_spesialisasi,
        pengalaman = EXCLUDED.pengalaman,
        file_cv = EXCLUDED.file_cv,
        komitmen_bulan = EXCLUDED.komitmen_bulan,
        status_aktif = EXCLUDED.status_aktif,
        status_aktif_bool = EXCLUDED.status_aktif_bool,
        asal_calon_id = EXCLUDED.asal_calon_id,
        data_hash = EXCLUDED.data_hash,
        raw_data = EXCLUDED.raw_data,
        edited_by = EXCLUDED.edited_by,
        edited_at = EXCLUDED.edited_at,
        updated_at = EXCLUDED.updated_at`,
      [
        item.id,
        accountId,
        toDateStr(item.tgl_diterima),
        toStr(item.nama, 'Konselor'),
        toStr(item.nama_lengkap || item.nama),
        toStr(item.kelamin),
        toStr(item.tempat_tgl_lahir),
        toInt(item.usia, 0),
        toStr(item.no_wa),
        toStr(item.email),
        toStr(item.alamat),
        toStr(item.posisi),
        toStr(item.keahlian_spesialisasi),
        toStr(item.pengalaman),
        toStr(item.file_cv),
        toInt(item.komitmen_bulan, 0),
        toStr(item.status_aktif, 'Aktif'),
        item.status_aktif_bool ?? item.status_aktif === 'Aktif',
        asalCalonId,
        toStr(item.data_hash),
        JSON.stringify(item),
        editedBy,
        editedAt,
        createdAt,
        updatedAt,
      ]
    );
    return item;
  }

  public async deleteDaftarKonselor(id: string, client: Queryable = pool): Promise<DaftarKonselor | null> {
    const { rows } = await client.query('DELETE FROM counselor WHERE id = $1 RETURNING *', [id]);
    return rows[0] ? hydrateRaw<DaftarKonselor>(rows[0]) : null;
  }

  // ===================== LAPORAN SESI KONSELING =====================

  public async getLaporanSesiKonseling(): Promise<LaporanSesiKonseling[]> {
    const { rows } = await pool.query('SELECT * FROM client_external_counseling_history ORDER BY created_at DESC');
    return rows.map((r) => hydrateRaw<LaporanSesiKonseling>(r));
  }

  public async getLaporanSesiKonselingById(id: string): Promise<LaporanSesiKonseling | null> {
    const { rows } = await pool.query('SELECT * FROM client_external_counseling_history WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? hydrateRaw<LaporanSesiKonseling>(rows[0]) : null;
  }

  public async saveLaporanSesiKonseling(item: LaporanSesiKonseling, client: Queryable = pool): Promise<LaporanSesiKonseling> {
    const editedBy = await validFk(client, 'account', item.edited_by);
    const folderId = await validFk(client, 'folders_klien', item.folder_id);
    const clientExtId = await validFk(client, 'client_external', item.client_external_id || item.klien_id);
    const counselorId = await validFk(client, 'counselor', item.counselor_id);
    const createdAt = toTs(item.created_at) || new Date().toISOString();
    const updatedAt = toTs(item.updated_at) || createdAt;
    const editedAt = toTs(item.edited_at) || updatedAt;

    await client.query(
      `INSERT INTO client_external_counseling_history (
        id, jadwal_id, folder_id, klien_id, client_external_id, counselor_id, nama_konselor,
        tanggal, jam_mulai, jam_selesai, inisial_klien, keluhan_awal, hasil_konseling, intervensi,
        riwayat_obat, sesi_lanjutan, alasan_keterangan, catatan, sesi_ke, data_hash,
        raw_data, edited_by, edited_at, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22,$23,$24,$25)
      ON CONFLICT (id) DO UPDATE SET
        jadwal_id = EXCLUDED.jadwal_id,
        folder_id = EXCLUDED.folder_id,
        klien_id = EXCLUDED.klien_id,
        client_external_id = EXCLUDED.client_external_id,
        counselor_id = EXCLUDED.counselor_id,
        nama_konselor = EXCLUDED.nama_konselor,
        tanggal = EXCLUDED.tanggal,
        jam_mulai = EXCLUDED.jam_mulai,
        jam_selesai = EXCLUDED.jam_selesai,
        inisial_klien = EXCLUDED.inisial_klien,
        keluhan_awal = EXCLUDED.keluhan_awal,
        hasil_konseling = EXCLUDED.hasil_konseling,
        intervensi = EXCLUDED.intervensi,
        riwayat_obat = EXCLUDED.riwayat_obat,
        sesi_lanjutan = EXCLUDED.sesi_lanjutan,
        alasan_keterangan = EXCLUDED.alasan_keterangan,
        catatan = EXCLUDED.catatan,
        sesi_ke = EXCLUDED.sesi_ke,
        data_hash = EXCLUDED.data_hash,
        raw_data = EXCLUDED.raw_data,
        edited_by = EXCLUDED.edited_by,
        edited_at = EXCLUDED.edited_at,
        updated_at = EXCLUDED.updated_at`,
      [
        item.id,
        toStr(item.jadwal_id),
        folderId,
        toStr(item.klien_id),
        clientExtId,
        counselorId,
        toStr(item.nama_konselor),
        toDateStr(item.tanggal) || todayDateStr(),
        toTimeStr(item.jam_mulai) || '09:00:00',
        toTimeStr(item.jam_selesai) || '10:00:00',
        toStr(item.inisial_klien),
        toStr(item.keluhan_awal),
        toStr(item.hasil_konseling),
        toStr(item.intervensi),
        toStr(item.riwayat_obat),
        toStr(item.sesi_lanjutan, 'Tidak'),
        toStr(item.alasan_keterangan),
        toStr(item.catatan),
        toInt(item.sesi_ke, 1),
        toStr(item.data_hash),
        JSON.stringify(item),
        editedBy,
        editedAt,
        createdAt,
        updatedAt,
      ]
    );
    return item;
  }

  public async deleteLaporanSesiKonseling(id: string, client: Queryable = pool): Promise<LaporanSesiKonseling | null> {
    const { rows } = await client.query('DELETE FROM client_external_counseling_history WHERE id = $1 RETURNING *', [id]);
    return rows[0] ? hydrateRaw<LaporanSesiKonseling>(rows[0]) : null;
  }

  // ===================== RUTH: DATA PENGASUH =====================

  public async getDataPengasuh(): Promise<DataPengasuh[]> {
    const { rows } = await pool.query('SELECT * FROM ruth_babysitter ORDER BY created_at DESC');
    return rows.map((r) => hydrateRaw<DataPengasuh>(r));
  }

  public async getDataPengasuhById(id: string): Promise<DataPengasuh | null> {
    const { rows } = await pool.query('SELECT * FROM ruth_babysitter WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? hydrateRaw<DataPengasuh>(rows[0]) : null;
  }

  public async saveDataPengasuh(item: DataPengasuh, client: Queryable = pool): Promise<DataPengasuh> {
    const editedBy = await validFk(client, 'account', item.edited_by);
    const accountId = await validFk(client, 'account', item.account_id);
    const createdAt = toTs(item.created_at) || new Date().toISOString();
    const updatedAt = toTs(item.updated_at) || createdAt;
    const editedAt = toTs(item.edited_at) || updatedAt;

    await client.query(
      `INSERT INTO ruth_babysitter (
        id, account_id, nama, tipe, status, is_trained, training_status, jam_manual,
        total_jam_asuh, tempat_tanggal_lahir, alamat, email, no_wa, data_hash,
        raw_data, edited_by, edited_at, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,$18,$19)
      ON CONFLICT (id) DO UPDATE SET
        account_id = EXCLUDED.account_id,
        nama = EXCLUDED.nama,
        tipe = EXCLUDED.tipe,
        status = EXCLUDED.status,
        is_trained = EXCLUDED.is_trained,
        training_status = EXCLUDED.training_status,
        jam_manual = EXCLUDED.jam_manual,
        total_jam_asuh = EXCLUDED.total_jam_asuh,
        tempat_tanggal_lahir = EXCLUDED.tempat_tanggal_lahir,
        alamat = EXCLUDED.alamat,
        email = EXCLUDED.email,
        no_wa = EXCLUDED.no_wa,
        data_hash = EXCLUDED.data_hash,
        raw_data = EXCLUDED.raw_data,
        edited_by = EXCLUDED.edited_by,
        edited_at = EXCLUDED.edited_at,
        updated_at = EXCLUDED.updated_at`,
      [
        item.id,
        accountId,
        toStr(item.nama, 'Pengasuh'),
        toStr(item.tipe, 'Tetap'),
        toStr(item.status, 'Aktif'),
        item.is_trained ?? true,
        toStr(item.training_status, 'Sudah Ditraining'),
        toNum(item.jam_manual, 0),
        toNum(item.total_jam_asuh, 0),
        toStr(item.tempat_tanggal_lahir),
        toStr(item.alamat),
        toStr(item.email),
        toStr(item.no_wa),
        toStr(item.data_hash),
        JSON.stringify(item),
        editedBy,
        editedAt,
        createdAt,
        updatedAt,
      ]
    );
    return item;
  }

  public async deleteDataPengasuh(id: string, client: Queryable = pool): Promise<DataPengasuh | null> {
    const { rows } = await client.query('DELETE FROM ruth_babysitter WHERE id = $1 RETURNING *', [id]);
    return rows[0] ? hydrateRaw<DataPengasuh>(rows[0]) : null;
  }

  // ===================== RUTH: DATA BAYI =====================

  public async getDataBayi(): Promise<DataBayi[]> {
    const { rows } = await pool.query('SELECT * FROM ruth_baby ORDER BY created_at DESC');
    return rows.map((r) => hydrateRaw<DataBayi>(r));
  }

  public async getDataBayiById(id: string): Promise<DataBayi | null> {
    const { rows } = await pool.query('SELECT * FROM ruth_baby WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? hydrateRaw<DataBayi>(rows[0]) : null;
  }

  public async saveDataBayi(item: DataBayi, client: Queryable = pool): Promise<DataBayi> {
    const editedBy = await validFk(client, 'account', item.edited_by);
    const createdAt = toTs(item.created_at) || new Date().toISOString();
    const updatedAt = toTs(item.updated_at) || createdAt;
    const editedAt = toTs(item.edited_at) || updatedAt;

    await client.query(
      `INSERT INTO ruth_baby (
        id, nama, tempat_tanggal_lahir, tanggal_masuk, tanggal_keluar,
        berat_badan_kg, tinggi_badan_cm, panjang_badan_cm, status, catatan_medis,
        data_hash, raw_data, edited_by, edited_at, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16)
      ON CONFLICT (id) DO UPDATE SET
        nama = EXCLUDED.nama,
        tempat_tanggal_lahir = EXCLUDED.tempat_tanggal_lahir,
        tanggal_masuk = EXCLUDED.tanggal_masuk,
        tanggal_keluar = EXCLUDED.tanggal_keluar,
        berat_badan_kg = EXCLUDED.berat_badan_kg,
        tinggi_badan_cm = EXCLUDED.tinggi_badan_cm,
        panjang_badan_cm = EXCLUDED.panjang_badan_cm,
        status = EXCLUDED.status,
        catatan_medis = EXCLUDED.catatan_medis,
        data_hash = EXCLUDED.data_hash,
        raw_data = EXCLUDED.raw_data,
        edited_by = EXCLUDED.edited_by,
        edited_at = EXCLUDED.edited_at,
        updated_at = EXCLUDED.updated_at`,
      [
        item.id,
        toStr(item.nama, 'Bayi'),
        toStr(item.tempat_tanggal_lahir),
        toDateStr(item.tanggal_masuk) || todayDateStr(),
        toDateStr(item.tanggal_keluar),
        toNum(item.berat_badan_kg, 0),
        toNum(item.tinggi_badan_cm, 0),
        toNum(item.panjang_badan_cm, 0),
        toStr(item.status, 'Tinggal Di Yayasan'),
        toStr(item.catatan_medis),
        toStr(item.data_hash),
        JSON.stringify(item),
        editedBy,
        editedAt,
        createdAt,
        updatedAt,
      ]
    );
    return item;
  }

  public async deleteDataBayi(id: string, client: Queryable = pool): Promise<DataBayi | null> {
    const { rows } = await client.query('DELETE FROM ruth_baby WHERE id = $1 RETURNING *', [id]);
    return rows[0] ? hydrateRaw<DataBayi>(rows[0]) : null;
  }

  // ===================== RUTH: JADWAL PENGASUH =====================

  public async purgeOutdatedRuthJadwal(referenceDate: Date = new Date()): Promise<{ deletedCount: number; cutoffDate: string }> {
    const cutoffDate = getOneMonthCutoffDateStr(referenceDate);
    const { rows } = await pool.query(
      `DELETE FROM ruth_jadwal WHERE tanggal <= $1 RETURNING id, pengasuh, nama_pengasuh, tanggal`,
      [cutoffDate]
    );

    if (rows.length > 0) {
      await this.recordAuditLog(
        'Sistem Auto-Cleanup',
        'admin',
        'DELETE',
        'Jadwal Pengasuh',
        `Penghapusan otomatis ${rows.length} jadwal shift RUTH yang telah kedaluwarsa >= 1 bulan (tanggal <= ${cutoffDate}) untuk menjaga kebersihan database.`
      );
      console.log(`[RUTH AUTO-CLEANUP] Deleted ${rows.length} outdated schedule(s) with tanggal <= ${cutoffDate}.`);
    }

    return { deletedCount: rows.length, cutoffDate };
  }

  public async getJadwalPengasuh(): Promise<JadwalPengasuh[]> {
    await this.purgeOutdatedRuthJadwal();
    const { rows } = await pool.query('SELECT * FROM ruth_jadwal ORDER BY created_at DESC');
    return rows.map((r) => hydrateRaw<JadwalPengasuh>(r));
  }

  public async getJadwalPengasuhById(id: string): Promise<JadwalPengasuh | null> {
    const { rows } = await pool.query('SELECT * FROM ruth_jadwal WHERE id = $1 LIMIT 1', [id]);
    return rows[0] ? hydrateRaw<JadwalPengasuh>(rows[0]) : null;
  }

  public async saveJadwalPengasuh(item: JadwalPengasuh, client: Queryable = pool): Promise<JadwalPengasuh> {
    const editedBy = await validFk(client, 'account', item.edited_by);
    const pengasuhId = await validFk(client, 'ruth_babysitter', item.pengasuh_id);
    const bayi1Id = await validFk(client, 'ruth_baby', item.bayi_1_id);
    const bayi2Id = await validFk(client, 'ruth_baby', item.bayi_2_id);
    const bayi3Id = await validFk(client, 'ruth_baby', item.bayi_3_id);
    const createdAt = toTs(item.created_at) || new Date().toISOString();
    const updatedAt = toTs(item.updated_at) || createdAt;
    const editedAt = toTs(item.edited_at) || updatedAt;

    await client.query(
      `INSERT INTO ruth_jadwal (
        id, tanggal, pengasuh, nama_pengasuh, pengasuh_id, bayi_1_id, bayi_2_id, bayi_3_id,
        bayi_1, bayi_2, bayi_3, shift, jam_shift, shift_jam_manual, durasi_jam, status,
        tipe_pengasuh, keahlian, catatan, data_hash, raw_data, edited_by, edited_at,
        created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21::jsonb,$22,$23,$24,$25)
      ON CONFLICT (id) DO UPDATE SET
        tanggal = EXCLUDED.tanggal,
        pengasuh = EXCLUDED.pengasuh,
        nama_pengasuh = EXCLUDED.nama_pengasuh,
        pengasuh_id = EXCLUDED.pengasuh_id,
        bayi_1_id = EXCLUDED.bayi_1_id,
        bayi_2_id = EXCLUDED.bayi_2_id,
        bayi_3_id = EXCLUDED.bayi_3_id,
        bayi_1 = EXCLUDED.bayi_1,
        bayi_2 = EXCLUDED.bayi_2,
        bayi_3 = EXCLUDED.bayi_3,
        shift = EXCLUDED.shift,
        jam_shift = EXCLUDED.jam_shift,
        shift_jam_manual = EXCLUDED.shift_jam_manual,
        durasi_jam = EXCLUDED.durasi_jam,
        status = EXCLUDED.status,
        tipe_pengasuh = EXCLUDED.tipe_pengasuh,
        keahlian = EXCLUDED.keahlian,
        catatan = EXCLUDED.catatan,
        data_hash = EXCLUDED.data_hash,
        raw_data = EXCLUDED.raw_data,
        edited_by = EXCLUDED.edited_by,
        edited_at = EXCLUDED.edited_at,
        updated_at = EXCLUDED.updated_at`,
      [
        item.id,
        toDateStr(item.tanggal) || todayDateStr(),
        toStr(item.pengasuh),
        toStr(item.nama_pengasuh),
        pengasuhId,
        bayi1Id,
        bayi2Id,
        bayi3Id,
        toStr(item.bayi_1),
        toStr(item.bayi_2),
        toStr(item.bayi_3),
        toStr(item.shift),
        toStr(item.jam_shift),
        toStr(item.shift_jam_manual),
        toNum(item.durasi_jam, 8),
        toStr(item.status, 'Hadir'),
        toStr(item.tipe_pengasuh, 'Tetap'),
        toStr(item.keahlian),
        toStr(item.catatan),
        toStr(item.data_hash),
        JSON.stringify(item),
        editedBy,
        editedAt,
        createdAt,
        updatedAt,
      ]
    );
    return item;
  }

  public async deleteJadwalPengasuh(id: string, client: Queryable = pool): Promise<JadwalPengasuh | null> {
    const { rows } = await client.query('DELETE FROM ruth_jadwal WHERE id = $1 RETURNING *', [id]);
    return rows[0] ? hydrateRaw<JadwalPengasuh>(rows[0]) : null;
  }

  // ===================== ARSIP (BOAS & RUTH) =====================

  public async getArsip(module: 'BOAS' | 'RUTH'): Promise<ArchivedItem[]> {
    const { rows } = await pool.query(
      'SELECT * FROM arsip_records WHERE module = $1 ORDER BY archived_at DESC',
      [module]
    );
    return rows.map((r) => ({
      id: r.id,
      original_id: r.original_id,
      module: r.module,
      category: r.category,
      title: r.title,
      subtitle: r.subtitle || '',
      data: r.data,
      archived_at: r.archived_at instanceof Date ? r.archived_at.toISOString() : toStr(r.archived_at),
      archived_by: r.archived_by,
      reason: r.reason || undefined,
    }));
  }

  private async insertArchive(archived: ArchivedItem, client: Queryable) {
    await client.query(
      `INSERT INTO arsip_records (id, original_id, module, category, title, subtitle, data, archived_at, archived_by, reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)`,
      [
        archived.id,
        archived.original_id,
        archived.module,
        archived.category,
        archived.title,
        archived.subtitle,
        JSON.stringify(archived.data),
        archived.archived_at,
        archived.archived_by,
        archived.reason || '',
      ]
    );
  }

  public async archiveBoasItem(
    category: string,
    id: string,
    actorName: string,
    actorRole: UserRole,
    reason?: string
  ): Promise<ArchivedItem | null> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let itemData: any = null;
      let title = '';
      let subtitle = '';

      const k = await this.deletePenjadwalanKlien(id, client);
      if (k) {
        itemData = k;
        title = k.nama;
        subtitle = `Triase: ${k.status_triase} • Sesi: ${k.status_sesi}`;
        category = 'Penjadwalan Klien';
      }

      if (!itemData) {
        const c = await this.deleteCalonKonselor(id, client);
        if (c) {
          itemData = c;
          title = c.nama;
          subtitle = `${c.posisi} • Status: ${c.status_seleksi}`;
          category = 'Calon Konselor';
        }
      }

      if (!itemData) {
        const r = await this.deleteLaporanSesiKonseling(id, client);
        if (r) {
          itemData = r;
          title = `Inisial ${r.inisial_klien} (${r.nama_konselor})`;
          subtitle = `${r.tanggal} • ${r.jam_mulai} - ${r.jam_selesai}`;
          category = 'Laporan Sesi Konseling';
        }
      }

      if (!itemData) {
        const dk = await this.deleteDaftarKonselor(id, client);
        if (dk) {
          itemData = dk;
          title = dk.nama;
          subtitle = `${dk.posisi || 'Konselor'} • Status: ${dk.status_aktif}`;
          category = 'Daftar Konselor';
        }
      }

      if (!itemData) {
        const f = await this.deleteFormulirKlien(id, client);
        if (f) {
          itemData = f;
          title = f.nama_lengkap;
          subtitle = `Formulir Intake • Masalah: ${(f.masalah_utama || '').substring(0, 45)}...`;
          category = 'Formulir Klien';
        }
      }

      if (!itemData) {
        await client.query('ROLLBACK');
        return null;
      }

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

      await this.insertArchive(archived, client);
      await this.recordAuditLog(
        actorName,
        actorRole,
        'ARCHIVE',
        category as any,
        `Mengarsipkan data ${category}: ${title} (${id})`,
        id,
        '127.0.0.1',
        client
      );
      await client.query('COMMIT');
      return archived;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async restoreBoasItem(archiveId: string, actorName: string, actorRole: UserRole): Promise<boolean> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `DELETE FROM arsip_records WHERE id = $1 AND module = 'BOAS' RETURNING *`,
        [archiveId]
      );
      if (!rows[0]) {
        await client.query('ROLLBACK');
        return false;
      }
      const item = rows[0];
      const cleanData = { ...(item.data || {}) };
      delete cleanData.data_hash;
      cleanData.updated_at = new Date().toISOString();
      const restoredRecord: any = {
        ...cleanData,
        data_hash: computeRecordHash(cleanData),
      };

      switch (item.category) {
        case 'Calon Konselor':
          await this.saveCalonKonselor(restoredRecord, client);
          break;
        case 'Laporan Sesi Konseling':
          await this.saveLaporanSesiKonseling(restoredRecord, client);
          break;
        case 'Daftar Konselor':
          await this.saveDaftarKonselor(restoredRecord, client);
          break;
        case 'Formulir Klien':
          await this.saveFormulirKlien(restoredRecord, client);
          break;
        case 'Penjadwalan Klien':
        default:
          await this.savePenjadwalanKlien(restoredRecord, client);
          break;
      }

      await this.recordAuditLog(
        actorName,
        actorRole,
        'RESTORE',
        item.category as any,
        `Memulihkan data arsip ${item.category}: ${item.title} kembali ke tabel aktif`,
        item.original_id,
        '127.0.0.1',
        client
      );
      await client.query('COMMIT');
      return true;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async deleteBoasArchivedItem(archiveId: string, actorName: string, actorRole: UserRole): Promise<boolean> {
    const { rows } = await pool.query(
      `DELETE FROM arsip_records WHERE id = $1 AND module = 'BOAS' RETURNING *`,
      [archiveId]
    );
    if (!rows[0]) return false;
    await this.recordAuditLog(
      actorName,
      actorRole,
      'DELETE',
      'Audit Trail',
      `Menghapus permanen rekam arsip BOAS: ${rows[0].title} (${rows[0].id})`,
      rows[0].id
    );
    return true;
  }

  public async archiveRuthItem(
    category: string,
    id: string,
    actorName: string,
    actorRole: UserRole,
    reason?: string
  ): Promise<ArchivedItem | null> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let itemData: any = null;
      let title = '';
      let subtitle = '';

      const p = await this.deleteDataPengasuh(id, client);
      if (p) {
        itemData = p;
        title = p.nama;
        subtitle = `Tipe: ${p.tipe} • Status: ${p.status}`;
        category = 'Data Pengasuh';
      }

      if (!itemData) {
        const b = await this.deleteDataBayi(id, client);
        if (b) {
          itemData = b;
          title = b.nama;
          subtitle = `Status: ${b.status} • Masuk: ${b.tanggal_masuk}`;
          category = 'Data Bayi';
        }
      }

      if (!itemData) {
        const j = await this.deleteJadwalPengasuh(id, client);
        if (j) {
          itemData = j;
          title = `${j.nama_pengasuh || j.pengasuh} (${j.tanggal})`;
          subtitle = `Shift: ${j.jam_shift || j.shift || 'Pagi'} • ${j.catatan || 'Shift Terjadwal'}`;
          category = 'Jadwal Pengasuh';
        }
      }

      if (!itemData) {
        await client.query('ROLLBACK');
        return null;
      }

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

      await this.insertArchive(archived, client);
      await this.recordAuditLog(
        actorName,
        actorRole,
        'ARCHIVE',
        category as any,
        `Mengarsipkan data ${category}: ${title} (${id})`,
        id,
        '127.0.0.1',
        client
      );
      await client.query('COMMIT');
      return archived;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async restoreRuthItem(archiveId: string, actorName: string, actorRole: UserRole): Promise<boolean> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `DELETE FROM arsip_records WHERE id = $1 AND module = 'RUTH' RETURNING *`,
        [archiveId]
      );
      if (!rows[0]) {
        await client.query('ROLLBACK');
        return false;
      }
      const item = rows[0];
      const cleanData = { ...(item.data || {}) };
      delete cleanData.data_hash;
      cleanData.updated_at = new Date().toISOString();
      const restoredRecord: any = {
        ...cleanData,
        data_hash: computeRecordHash(cleanData),
      };

      switch (item.category) {
        case 'Data Bayi':
          await this.saveDataBayi(restoredRecord, client);
          break;
        case 'Jadwal Pengasuh':
          await this.saveJadwalPengasuh(restoredRecord, client);
          break;
        case 'Data Pengasuh':
        default:
          await this.saveDataPengasuh(restoredRecord, client);
          break;
      }

      await this.recordAuditLog(
        actorName,
        actorRole,
        'RESTORE',
        item.category as any,
        `Memulihkan data arsip ${item.category}: ${item.title} kembali ke aktif`,
        item.original_id,
        '127.0.0.1',
        client
      );
      await client.query('COMMIT');
      return true;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  public async deleteRuthArchivedItem(archiveId: string, actorName: string, actorRole: UserRole): Promise<boolean> {
    const { rows } = await pool.query(
      `DELETE FROM arsip_records WHERE id = $1 AND module = 'RUTH' RETURNING *`,
      [archiveId]
    );
    if (!rows[0]) return false;
    await this.recordAuditLog(
      actorName,
      actorRole,
      'DELETE',
      'Audit Trail',
      `Menghapus permanen rekam arsip RUTH: ${rows[0].title} (${rows[0].id})`,
      rows[0].id
    );
    return true;
  }

  // ===================== BACKUP & RESTORE =====================

  public async getBackupsMeta(scopeFilter: 'ALL' | 'BOAS' | 'RUTH' = 'ALL'): Promise<EncryptedBackupMeta[]> {
    const query =
      scopeFilter === 'ALL'
        ? `SELECT id, filename, timestamp, created_by, COALESCE(scope, 'ALL') AS scope, encryption_algorithm, sha256_checksum, records_count, size_bytes
           FROM database_backups ORDER BY timestamp DESC`
        : `SELECT id, filename, timestamp, created_by, COALESCE(scope, 'ALL') AS scope, encryption_algorithm, sha256_checksum, records_count, size_bytes
           FROM database_backups WHERE COALESCE(scope, 'ALL') = $1 ORDER BY timestamp DESC`;
    const { rows } = await pool.query(query, scopeFilter === 'ALL' ? [] : [scopeFilter]);
    return rows.map((r) => ({
      id: r.id,
      filename: r.filename,
      timestamp: r.timestamp instanceof Date ? r.timestamp.toISOString() : toStr(r.timestamp),
      created_by: r.created_by,
      scope: (r.scope === 'BOAS' || r.scope === 'RUTH' ? r.scope : 'ALL') as 'ALL' | 'BOAS' | 'RUTH',
      encryption_algorithm: r.encryption_algorithm || 'AES-256-GCM',
      sha256_checksum: r.sha256_checksum,
      records_count: Number(r.records_count || 0),
      size_bytes: Number(r.size_bytes || 0),
    }));
  }

  private resolveExternalBackupFilePath(filename: string): string | null {
    const rawDir = String(process.env.BACKUP_EXTERNAL_DIR || '').trim();
    if (!rawDir) return null;
    const baseDir = path.resolve(rawDir);
    const safeName = path.basename(String(filename || '')).replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!safeName) return null;
    const target = path.resolve(baseDir, safeName);
    if (!target.startsWith(baseDir + path.sep)) return null;
    return target;
  }

  public async getBackupById(
    id?: string,
    scopeFilter: 'ALL' | 'BOAS' | 'RUTH' = 'ALL'
  ): Promise<{ meta: EncryptedBackupMeta; packageData: any } | null> {
    let rows: any[];
    if (id) {
      const res =
        scopeFilter === 'ALL'
          ? await pool.query(`SELECT * FROM database_backups WHERE id = $1 LIMIT 1`, [id])
          : await pool.query(`SELECT * FROM database_backups WHERE id = $1 AND COALESCE(scope, 'ALL') = $2 LIMIT 1`, [id, scopeFilter]);
      rows = res.rows;
    } else {
      const res =
        scopeFilter === 'ALL'
          ? await pool.query(`SELECT * FROM database_backups ORDER BY timestamp DESC LIMIT 1`)
          : await pool.query(`SELECT * FROM database_backups WHERE COALESCE(scope, 'ALL') = $1 ORDER BY timestamp DESC LIMIT 1`, [scopeFilter]);
      rows = res.rows;
    }
    const row = rows[0];
    if (!row) return null;

    let pkg = row.package_data || null;
    if (!pkg) {
      const extPath = this.resolveExternalBackupFilePath(row.filename);
      if (extPath) {
        try {
          const content = await fs.readFile(extPath, 'utf8');
          const parsed = JSON.parse(content);
          pkg = parsed?.packageData || parsed;
        } catch {
          pkg = null;
        }
      }
    }
    if (!pkg) return null;

    const rowScope = (row.scope === 'BOAS' || row.scope === 'RUTH' ? row.scope : 'ALL') as 'ALL' | 'BOAS' | 'RUTH';
    return {
      meta: {
        id: row.id,
        filename: row.filename,
        timestamp: row.timestamp instanceof Date ? row.timestamp.toISOString() : toStr(row.timestamp),
        created_by: row.created_by,
        scope: rowScope,
        encryption_algorithm: row.encryption_algorithm || 'AES-256-GCM',
        sha256_checksum: row.sha256_checksum,
        records_count: Number(row.records_count || 0),
        size_bytes: Number(row.size_bytes || 0),
      },
      packageData: pkg,
    };
  }

  public async createBackup(createdBy: string, passphrase?: string, scope: 'ALL' | 'BOAS' | 'RUTH' = 'ALL') {
    const effectivePassphrase = String(passphrase || '').trim() || String(process.env.BACKUP_PASSPHRASE || '').trim();
    if (effectivePassphrase.length < 8) {
      throw new Error('Passphrase enkripsi backup wajib diisi minimal 8 karakter.');
    }

    const includeBoas = scope === 'ALL' || scope === 'BOAS';
    const includeRuth = scope === 'ALL' || scope === 'RUTH';

    const [
      penjadwalanKlien,
      calonKonselor,
      daftarKonselor,
      foldersKlien,
      laporanSesiKonseling,
      formulirKlien,
      arsipBoas,
      dataPengasuh,
      dataBayi,
      jadwalPengasuh,
      arsipRuth,
      allUsers,
      auditLogsRows,
      resetRequests,
    ] = await Promise.all([
      includeBoas ? this.getPenjadwalanKlien() : Promise.resolve([]),
      includeBoas ? this.getCalonKonselor() : Promise.resolve([]),
      includeBoas ? this.getDaftarKonselor() : Promise.resolve([]),
      includeBoas ? this.getFoldersKlien() : Promise.resolve([]),
      includeBoas ? this.getLaporanSesiKonseling() : Promise.resolve([]),
      includeBoas ? this.getFormulirKlien() : Promise.resolve([]),
      includeBoas ? this.getArsip('BOAS') : Promise.resolve([]),
      includeRuth ? this.getDataPengasuh() : Promise.resolve([]),
      includeRuth ? this.getDataBayi() : Promise.resolve([]),
      includeRuth ? this.getJadwalPengasuh() : Promise.resolve([]),
      includeRuth ? this.getArsip('RUTH') : Promise.resolve([]),
      this.getUsers(),
      scope === 'ALL'
        ? pool.query('SELECT * FROM audit_logs ORDER BY timestamp ASC').then((r) => r.rows)
        : Promise.resolve([]),
      this.getPasswordResetRequests(),
    ]);

    const users =
      scope === 'ALL'
        ? allUsers
        : allUsers.filter((u) => u.mode === scope);

    const scopedResetRequests =
      scope === 'ALL'
        ? resetRequests
        : resetRequests.filter((r) => r.mode === scope);

    const auditLogs = auditLogsRows.map((r: any) => ({
      id: r.id,
      timestamp: r.timestamp instanceof Date ? r.timestamp.toISOString() : toStr(r.timestamp),
      actor_name: r.actor_name,
      actor_role: r.actor_role as UserRole,
      action: r.action || r.action_type,
      action_type: r.action_type,
      entity: r.entity || r.entity_type,
      entity_type: r.entity_type,
      record_id: r.record_id || '',
      entity_id: r.entity_id || '',
      details: r.details,
      integrity_hash: r.integrity_hash,
      ip_address: r.ip_address || '127.0.0.1',
    }));

    const fullSnapshot: Record<string, any> = {
      exportedAt: new Date().toISOString(),
      version: '3.0.0-external',
      scope,
      users,
      passwordResetRequests: scopedResetRequests,
    };

    if (scope === 'ALL') {
      fullSnapshot.auditLogs = auditLogs;
    }

    if (includeBoas) {
      fullSnapshot.penjadwalanKlien = penjadwalanKlien;
      fullSnapshot.calonKonselor = calonKonselor;
      fullSnapshot.daftarKonselor = daftarKonselor;
      fullSnapshot.foldersKlien = foldersKlien;
      fullSnapshot.laporanSesiKonseling = laporanSesiKonseling;
      fullSnapshot.formulirKlien = formulirKlien;
      fullSnapshot.arsipBoas = arsipBoas;
    }

    if (includeRuth) {
      fullSnapshot.dataPengasuh = dataPengasuh;
      fullSnapshot.dataBayi = dataBayi;
      fullSnapshot.jadwalPengasuh = jadwalPengasuh;
      fullSnapshot.arsipRuth = arsipRuth;
    }

    const packageData = encryptDatabaseSnapshot(fullSnapshot, effectivePassphrase);
    const totalRecords =
      users.length +
      auditLogs.length +
      scopedResetRequests.length +
      penjadwalanKlien.length +
      calonKonselor.length +
      daftarKonselor.length +
      foldersKlien.length +
      laporanSesiKonseling.length +
      formulirKlien.length +
      arsipBoas.length +
      dataPengasuh.length +
      dataBayi.length +
      jadwalPengasuh.length +
      arsipRuth.length;

    const scopeSlug = scope === 'BOAS' ? 'boas' : scope === 'RUTH' ? 'ruth' : 'boas_ruth';
    const meta: EncryptedBackupMeta = {
      id: generateSecureId('bkp'),
      filename: `backup_${scopeSlug}_${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
      timestamp: new Date().toISOString(),
      created_by: createdBy,
      scope,
      encryption_algorithm: packageData.algorithm,
      sha256_checksum: packageData.checksum,
      records_count: totalRecords,
      size_bytes: JSON.stringify(packageData).length,
    };

    // Store encrypted backup externally (disk path if configured + client .json download), NOT inside the same PostgreSQL DB
    const extPath = this.resolveExternalBackupFilePath(meta.filename);
    if (extPath) {
      await fs.mkdir(path.dirname(extPath), { recursive: true });
      await fs.writeFile(extPath, JSON.stringify({ meta, packageData }, null, 2), { mode: 0o600 });
    }

    await pool.query(
      `INSERT INTO database_backups (id, filename, timestamp, created_by, scope, encryption_algorithm, sha256_checksum, records_count, size_bytes, package_data)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL)`,
      [
        meta.id,
        meta.filename,
        meta.timestamp,
        meta.created_by,
        meta.scope,
        meta.encryption_algorithm,
        meta.sha256_checksum,
        meta.records_count,
        meta.size_bytes,
      ]
    );

    return { meta, packageData };
  }

  public async restoreBackup(
    backupIdOrPackage: string | any,
    passphrase?: string,
    allowedScope: 'ALL' | 'BOAS' | 'RUTH' = 'ALL'
  ) {
    let packageData: any;
    let recordsCount = 0;

    if (typeof backupIdOrPackage === 'string') {
      const found = await this.getBackupById(backupIdOrPackage, allowedScope);
      if (!found || !found.packageData) {
        throw new Error(`Backup dengan ID ${backupIdOrPackage} tidak ditemukan di penyimpanan eksternal. Unggah file cadangan .json secara langsung.`);
      }
      packageData = found.packageData;
      recordsCount = Number(found.meta.records_count || 0);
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
    const hasBoasData = Boolean(
      decrypted.penjadwalanKlien ||
        decrypted.calonKonselor ||
        decrypted.daftarKonselor ||
        decrypted.foldersKlien ||
        decrypted.laporanSesiKonseling ||
        decrypted.formulirKlien ||
        decrypted.arsipBoas
    );
    const hasRuthData = Boolean(
      decrypted.dataPengasuh || decrypted.dataBayi || decrypted.jadwalPengasuh || decrypted.arsipRuth
    );
    const snapshotScope: 'ALL' | 'BOAS' | 'RUTH' =
      decrypted.scope === 'BOAS' || decrypted.scope === 'RUTH' || decrypted.scope === 'ALL'
        ? decrypted.scope
        : hasBoasData && hasRuthData
        ? 'ALL'
        : hasRuthData
        ? 'RUTH'
        : hasBoasData
        ? 'BOAS'
        : 'ALL';

    if (allowedScope === 'BOAS' && (snapshotScope !== 'BOAS' || hasRuthData)) {
      throw new Error('Akses Ditolak: Akun BOAS hanya diizinkan memulihkan file cadangan Database BOAS.');
    }
    if (allowedScope === 'RUTH' && (snapshotScope !== 'RUTH' || hasBoasData)) {
      throw new Error('Akses Ditolak: Akun RUTH hanya diizinkan memulihkan file cadangan Database RUTH.');
    }

    const restoreBoas = snapshotScope === 'ALL' || snapshotScope === 'BOAS';
    const restoreRuth = snapshotScope === 'ALL' || snapshotScope === 'RUTH';

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      if (Array.isArray(decrypted.users)) {
        for (const u of decrypted.users) {
          if (!u || typeof u.id !== 'string' || typeof u.username !== 'string') continue;
          const userMode = u.mode === 'RUTH' ? 'RUTH' : 'BOAS';
          if (allowedScope !== 'ALL') {
            if (userMode !== allowedScope) continue;
            // Non-Head-Admin scoped backups must not insert admin accounts or elevated permissions
            if (
              u.role === 'admin' ||
              u.role === 'counselor_boas' ||
              u.role === 'counselor_ruth' ||
              u.account_type === 'admin'
            ) {
              continue;
            }
          }

          const hasValidHash =
            typeof u.password === 'string' && (u.password.startsWith('scrypt:') || u.password.startsWith('enc:'));
          const safePasswordHash = hasValidHash
            ? u.password
            : hashPassword(crypto.randomBytes(32).toString('hex'));

          const existingRes = await client.query(
            'SELECT id FROM account WHERE id = $1 OR LOWER(username) = LOWER($2) LIMIT 1',
            [u.id, u.username]
          );

          const safePermissions =
            allowedScope === 'ALL'
              ? u.permissions || {}
              : {
                  can_view_audit_trail: false,
                  can_create_account: false,
                  can_reset_password: false,
                  can_manage_backup: false,
                  can_delete_account: false,
                };
          const safeRole =
            allowedScope === 'ALL'
              ? u.role || 'counselor'
              : userMode === 'RUTH'
              ? 'ruth_coordinator'
              : 'counselor';

          if ((existingRes.rowCount ?? 0) === 0) {
            await client.query(
              `INSERT INTO account (id, username, name, email, password, role, account_type, mode, avatar, permissions, token_version, created_at, updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$12)`,
              [
                u.id,
                u.username,
                u.name || u.username,
                u.email || '',
                safePasswordHash,
                safeRole,
                allowedScope === 'ALL' ? u.account_type || 'counselor' : 'counselor',
                userMode,
                u.avatar || '',
                JSON.stringify(safePermissions),
                u.token_version || 1,
                u.created_at || new Date().toISOString(),
              ]
            );
          } else if (allowedScope === 'ALL' && hasValidHash) {
            await client.query(
              `UPDATE account
               SET name = $2, email = $3, password = $4, role = $5, account_type = $6, mode = $7, permissions = $8::jsonb, token_version = $9, updated_at = CURRENT_TIMESTAMP
               WHERE id = $1`,
              [
                existingRes.rows[0].id,
                u.name || u.username,
                u.email || '',
                safePasswordHash,
                safeRole,
                u.account_type || 'counselor',
                userMode,
                JSON.stringify(safePermissions),
                u.token_version || 1,
              ]
            );
          }
        }
      }

      // Clear active entity tables in child -> parent FK order scoped to snapshot modules
      if (restoreBoas) {
        await client.query('DELETE FROM client_external_counseling_history');
        await client.query('DELETE FROM folders_klien');
        await client.query('DELETE FROM counselor');
        await client.query('DELETE FROM calon_counselor');
        await client.query('DELETE FROM client_external');
        await client.query(`DELETE FROM arsip_records WHERE module = 'BOAS'`);
      }
      if (restoreRuth) {
        await client.query('DELETE FROM ruth_jadwal');
        await client.query('DELETE FROM ruth_baby');
        await client.query('DELETE FROM ruth_babysitter');
        await client.query(`DELETE FROM arsip_records WHERE module = 'RUTH'`);
      }

      // Re-insert parent -> child order (validating record IDs)
      if (restoreBoas) {
        for (const c of decrypted.calonKonselor || []) if (c && typeof c.id === 'string') await this.saveCalonKonselor(c, client);
        for (const dk of decrypted.daftarKonselor || []) if (dk && typeof dk.id === 'string') await this.saveDaftarKonselor(dk, client);
        for (const k of decrypted.penjadwalanKlien || []) if (k && typeof k.id === 'string') await this.savePenjadwalanKlien(k, client);
        for (const f of decrypted.formulirKlien || []) if (f && typeof f.id === 'string') await this.saveFormulirKlien(f, client);
        for (const fld of decrypted.foldersKlien || []) if (fld && typeof fld.id === 'string') await this.saveFolderKlien(fld, client);
        for (const r of decrypted.laporanSesiKonseling || []) if (r && typeof r.id === 'string') await this.saveLaporanSesiKonseling(r, client);
        for (const a of decrypted.arsipBoas || []) if (a && typeof a.id === 'string') await this.insertArchive(a, client);
      }
      if (restoreRuth) {
        for (const b of decrypted.dataBayi || []) if (b && typeof b.id === 'string') await this.saveDataBayi(b, client);
        for (const p of decrypted.dataPengasuh || []) if (p && typeof p.id === 'string') await this.saveDataPengasuh(p, client);
        for (const j of decrypted.jadwalPengasuh || []) if (j && typeof j.id === 'string') await this.saveJadwalPengasuh(j, client);
        for (const a of decrypted.arsipRuth || []) if (a && typeof a.id === 'string') await this.insertArchive(a, client);
      }

      // Restore audit logs append-only (preserving FR-4.1 immutability; only Head Admin full restore)
      if (allowedScope === 'ALL' && Array.isArray(decrypted.auditLogs)) {
        for (const log of decrypted.auditLogs) {
          if (!log || typeof log.id !== 'string') continue;
          await client.query(
            `INSERT INTO audit_logs (id, timestamp, actor_name, actor_role, action, action_type, entity, entity_type, record_id, entity_id, details, integrity_hash, ip_address)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
             ON CONFLICT (id) DO NOTHING`,
            [
              log.id,
              toTs(log.timestamp) || new Date().toISOString(),
              toStr(log.actor_name, 'System'),
              toStr(log.actor_role, 'admin'),
              toStr(log.action || log.action_type),
              toStr(log.action_type || log.action),
              toStr(log.entity || log.entity_type),
              toStr(log.entity_type || log.entity),
              toStr(log.record_id),
              toStr(log.entity_id || log.record_id),
              toStr(log.details),
              toStr(log.integrity_hash),
              toStr(log.ip_address, '127.0.0.1'),
            ]
          );
        }
      }

      if (Array.isArray(decrypted.passwordResetRequests)) {
        for (const r of decrypted.passwordResetRequests) {
          if (!r || typeof r.id !== 'string') continue;
          if (allowedScope !== 'ALL' && r.mode !== allowedScope) continue;
          const resolvedByFk = await validFk(client, 'account', r.resolved_by);
          await client.query(
            `INSERT INTO password_reset_requests (id, username, nama, email, mode, status, catatan, created_at, resolved_at, resolved_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
             ON CONFLICT (id) DO NOTHING`,
            [
              r.id,
              toStr(r.username),
              toStr(r.nama),
              toStr(r.email),
              toStr(r.mode, 'ALL'),
              toStr(r.status, 'Menunggu Reset'),
              toStr(r.catatan),
              toTs(r.created_at) || new Date().toISOString(),
              toTs(r.resolved_at),
              resolvedByFk,
            ]
          );
        }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await this.ensureAccountCounselorLinks();

    const total =
      (Array.isArray(decrypted.users) ? decrypted.users.length : 0) +
      (allowedScope === 'ALL' && Array.isArray(decrypted.auditLogs) ? decrypted.auditLogs.length : 0) +
      (restoreBoas
        ? (decrypted.penjadwalanKlien?.length || 0) +
          (decrypted.calonKonselor?.length || 0) +
          (decrypted.daftarKonselor?.length || 0) +
          (decrypted.laporanSesiKonseling?.length || 0) +
          (decrypted.formulirKlien?.length || 0)
        : 0) +
      (restoreRuth
        ? (decrypted.dataPengasuh?.length || 0) +
          (decrypted.dataBayi?.length || 0) +
          (decrypted.jadwalPengasuh?.length || 0)
        : 0);

    return {
      restoredAt: new Date().toISOString(),
      scope: snapshotScope,
      recordsCount: recordsCount || total,
    };
  }

  private extractGoogleResourceId(
    rawInput: string,
    sourceType: 'sheets' | 'forms'
  ): string {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) {
      throw new Error('URL atau ID Google Sheets / Google Form wajib diisi.');
    }
    if (trimmed.includes('2PACX-')) {
      throw new Error(
        'Tautan publikasi web (/pub?output=csv) tidak lagi diizinkan demi privasi PII klien. Gunakan tautan edit privat Google Sheets atau Google Form bersama akun Google OAuth Anda.'
      );
    }
    if (/^[a-zA-Z0-9_-]{10,120}$/.test(trimmed)) {
      return trimmed;
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Format URL atau ID Google tidak valid.');
    }
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
      throw new Error('URL harus berasal dari domain resmi docs.google.com.');
    }
    const pattern =
      sourceType === 'sheets'
        ? /\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,120})/
        : /\/forms\/d\/([a-zA-Z0-9_-]{10,120})/;
    const match = parsed.pathname.match(pattern);
    if (!match?.[1]) {
      throw new Error(
        sourceType === 'sheets'
          ? 'ID Spreadsheet privat tidak ditemukan di URL Google Sheets tersebut.'
          : 'ID Form privat tidak ditemukan di URL Google Forms tersebut.'
      );
    }
    return match[1];
  }

  public async pullGoogleFormsResponses(options?: {
    accessToken?: string;
    sourceType?: 'sheets' | 'forms';
    resourceIdOrUrl?: string;
    sheetRange?: string;
    targetMode?: 'klien' | 'calon_konselor';
    actorId?: string;
  }): Promise<{
    records: (FormulirKlien | CalonKonselor)[];
    skippedCount: number;
    totalFetched: number;
  }> {
    const accessToken = String(options?.accessToken || '').trim();
    const sourceType: 'sheets' | 'forms' = options?.sourceType === 'forms' ? 'forms' : 'sheets';
    const targetMode: 'klien' | 'calon_konselor' = options?.targetMode === 'calon_konselor' ? 'calon_konselor' : 'klien';
    const resourceInput =
      String(options?.resourceIdOrUrl || '').trim() ||
      (sourceType === 'sheets'
        ? String(process.env.GOOGLE_SHEETS_ID || '').trim()
        : String(process.env.GOOGLE_FORMS_ID || '').trim());

    if (!accessToken) {
      throw new Error('Token OAuth Google (read-only) diperlukan untuk menarik respon secara privat melalui server.');
    }

    const resourceId = this.extractGoogleResourceId(resourceInput, sourceType);
    const authHeaders = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    };

    let origHeaders: string[] = [];
    let dataRows: string[][] = [];

    if (sourceType === 'sheets') {
      let range = String(options?.sheetRange || '').trim();
      if (range && !/^[A-Za-z0-9_ !\u00C0-\u024F:'-]{1,120}$/.test(range)) {
        throw new Error('Nama sheet atau range A1 tidak valid.');
      }

      if (!range) {
        const metaRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(resourceId)}?fields=sheets.properties.title`,
          { headers: authHeaders }
        );
        if (!metaRes.ok) {
          const errBody = await metaRes.json().catch(() => ({}));
          throw new Error(
            errBody?.error?.message || `Gagal mengakses metadata Google Sheets (HTTP ${metaRes.status}).`
          );
        }
        const metaJson: any = await metaRes.json();
        const firstTitle = metaJson?.sheets?.[0]?.properties?.title || 'Form Responses 1';
        const safeTitle = `'${String(firstTitle).replace(/'/g, "''")}'!A1:ZZ5000`;
        range = safeTitle;
      } else if (!range.includes('!')) {
        range = `'${range.replace(/'/g, "''")}'!A1:ZZ5000`;
      }

      const valuesRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(resourceId)}/values/${encodeURIComponent(range)}`,
        { headers: authHeaders }
      );
      if (!valuesRes.ok) {
        const errBody = await valuesRes.json().catch(() => ({}));
        throw new Error(
          errBody?.error?.message || `Gagal membaca isi Google Sheets privat (HTTP ${valuesRes.status}).`
        );
      }
      const valuesJson: any = await valuesRes.json();
      const rows2d: string[][] = Array.isArray(valuesJson?.values) ? valuesJson.values : [];
      if (rows2d.length < 2) {
        return { records: [], skippedCount: 0, totalFetched: 0 };
      }
      origHeaders = rows2d[0].map((h) => String(h ?? '').trim());
      dataRows = rows2d.slice(1).map((r) => origHeaders.map((_, idx) => String(r[idx] ?? '').trim()));
    } else {
      const [formMetaRes, responsesRes] = await Promise.all([
        fetch(`https://forms.googleapis.com/v1/forms/${encodeURIComponent(resourceId)}`, { headers: authHeaders }),
        fetch(`https://forms.googleapis.com/v1/forms/${encodeURIComponent(resourceId)}/responses`, { headers: authHeaders }),
      ]);

      if (!formMetaRes.ok) {
        const errBody = await formMetaRes.json().catch(() => ({}));
        throw new Error(
          errBody?.error?.message || `Gagal mengakses struktur Google Form privat (HTTP ${formMetaRes.status}).`
        );
      }
      if (!responsesRes.ok) {
        const errBody = await responsesRes.json().catch(() => ({}));
        throw new Error(
          errBody?.error?.message || `Gagal membaca respon Google Form privat (HTTP ${responsesRes.status}).`
        );
      }

      const formMeta: any = await formMetaRes.json();
      const responsesJson: any = await responsesRes.json();
      const questionCols: { id: string; title: string }[] = [];
      for (const item of formMeta?.items || []) {
        const qId = item?.questionItem?.question?.questionId;
        if (qId) {
          questionCols.push({ id: qId, title: String(item.title || qId).trim() });
        }
        const groupQs = item?.questionGroupItem?.questions;
        if (Array.isArray(groupQs)) {
          for (const gq of groupQs) {
            if (gq?.questionId) {
              questionCols.push({
                id: gq.questionId,
                title: String(item.title || gq.questionId).trim(),
              });
            }
          }
        }
      }

      const rawResponses: any[] = Array.isArray(responsesJson?.responses) ? responsesJson.responses : [];
      if (rawResponses.length === 0 || questionCols.length === 0) {
        return { records: [], skippedCount: 0, totalFetched: rawResponses.length };
      }

      origHeaders = ['Timestamp', ...questionCols.map((q) => q.title)];
      dataRows = rawResponses.map((resp) => {
        const answersObj = resp?.answers || {};
        const ts = String(resp?.lastSubmittedTime || resp?.createTime || '');
        const cells = questionCols.map((q) => {
          const textAnswers = answersObj[q.id]?.textAnswers?.answers;
          if (!Array.isArray(textAnswers)) return '';
          return textAnswers.map((a: any) => String(a?.value || '').trim()).filter(Boolean).join(', ');
        });
        return [ts, ...cells];
      });
    }

    const mapping = detectKonselingColumnMapping(origHeaders);
    const parsedRecords = buildRecordsFromMapping(
      origHeaders,
      dataRows,
      mapping,
      targetMode === 'calon_konselor'
    );

    if (parsedRecords.length === 0) {
      return { records: [], skippedCount: 0, totalFetched: 0 };
    }

    const now = new Date().toISOString();
    const normKey = (nama: string, noWa: string, email: string, ts: string) =>
      `${nama.trim().toLowerCase()}|${noWa.replace(/\D/g, '')}|${email.trim().toLowerCase()}|${ts.slice(0, 16).toLowerCase()}`;

    const savedRecords: (FormulirKlien | CalonKonselor)[] = [];
    let skippedCount = 0;

    if (targetMode === 'calon_konselor') {
      const existingList = await this.getCalonKonselor();
      const existingKeys = new Set(
        existingList.map((e) =>
          `${(e.nama || '').trim().toLowerCase()}|${(e.no_wa || '').replace(/\D/g, '')}|${(e.email || '').trim().toLowerCase()}`
        )
      );

      for (const parsed of parsedRecords) {
        const mapped = mapParsedRecordToCalonKonselor(parsed);
        const key = `${mapped.nama.trim().toLowerCase()}|${mapped.no_wa.replace(/\D/g, '')}|${mapped.email.trim().toLowerCase()}`;
        if (existingKeys.has(key)) {
          skippedCount++;
          continue;
        }
        existingKeys.add(key);
        const itemWithoutHash = {
          ...mapped,
          id: generateSecureId('clk'),
          edited_by: options?.actorId || 'System',
          edited_at: now,
          created_at: now,
          updated_at: now,
        };
        const item: CalonKonselor = {
          ...itemWithoutHash,
          data_hash: computeRecordHash(itemWithoutHash as any),
        };
        await this.saveCalonKonselor(item);
        savedRecords.push(item);
      }
    } else {
      const existingList = await this.getFormulirKlien();
      const existingKeys = new Set(
        existingList.map((e) =>
          normKey(e.nama_lengkap || '', e.no_wa || '', e.email || '', e.timestamp || e.input_timestamp || '')
        )
      );

      for (const parsed of parsedRecords) {
        const mapped = mapParsedRecordToFormulirKlien(parsed);
        const key = normKey(mapped.nama_lengkap, mapped.no_wa, mapped.email, mapped.timestamp || '');
        if (existingKeys.has(key)) {
          skippedCount++;
          continue;
        }
        existingKeys.add(key);
        const itemWithoutHash = {
          ...mapped,
          id: generateSecureId('dft'),
          input_timestamp: mapped.timestamp || now,
          edited_by: options?.actorId || 'System',
          edited_at: now,
          created_at: now,
          updated_at: now,
        };
        const item: FormulirKlien = {
          ...itemWithoutHash,
          data_hash: computeRecordHash(itemWithoutHash as any),
        };
        await this.saveFormulirKlien(item);
        savedRecords.push(item);
      }
    }

    return {
      records: savedRecords,
      skippedCount,
      totalFetched: parsedRecords.length,
    };
  }
}

export const db = new DatabaseStore();
