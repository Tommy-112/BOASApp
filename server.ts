import 'dotenv/config';
import crypto from 'node:crypto';
import { isIP } from 'node:net';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { db } from './server/db.ts';
import { computeRecordHash, verifyRecordHash, createAuthToken, verifyAuthToken } from './server/crypto.ts';
import { DBDATAGRAM_RELATIONS, UserAccount, PasswordResetRequest } from './src/types.ts';
import { DBDATAGRAM_TABLES, generateSqlDdlSchema } from './src/schema/dbdiagram.ts';
import { computeCaregiverWeeklyWorkDays, getOneMonthCutoffDateStr } from './src/utils/shiftCoverage.ts';

const asyncHandler =
  (fn: (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<any>) =>
  (req: express.Request, res: express.Response, next: express.NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);

async function startServer() {
  // Kick off PostgreSQL initialization without blocking HTTP port startup
  void db.init().catch((err) => {
    console.error('[DB INIT ERROR] Will retry on first API request:', err?.message || err);
  });

  const app = express();
  // Trust immediate reverse proxy (Cloud Run / AI Studio) so req.ip reflects client IP
  app.set('trust proxy', 1);
  const PORT = Number(process.env.PORT) || 3000;

  // Production-grade security headers with Helmet (configured safe for AI Studio preview iframe)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      frameguard: false,
    })
  );

  // Additional defensive headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Support JSON & URL-encoded bodies up to 25MB (for database backups and attachments)
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Defense-in-depth: Recursively sanitize and prevent prototype pollution in request payloads
  app.use((req, res, next) => {
    const sanitize = (obj: any): any => {
      if (!obj || typeof obj !== 'object') return obj;
      if (Array.isArray(obj)) return obj.map(sanitize);
      const clean: any = {};
      for (const key of Object.keys(obj)) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
          continue;
        }
        clean[key] = sanitize(obj[key]);
      }
      return clean;
    };
    if (req.body) req.body = sanitize(req.body);
    if (req.query) req.query = sanitize(req.query);
    next();
  });

  // Cross-Origin Resource Sharing (CORS)
  const localOriginRegex = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
  const appUrlOrigin = (() => {
    try {
      return process.env.APP_URL ? new URL(process.env.APP_URL).origin : '';
    } catch {
      return '';
    }
  })();
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const explicitOrigin = process.env.ALLOWED_ORIGIN;
    const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const requestOrigin = forwardedHost ? `${req.protocol || 'https'}://${forwardedHost}` : '';
    const isAllowed =
      typeof origin === 'string' &&
      (origin === explicitOrigin ||
        (appUrlOrigin && origin === appUrlOrigin) ||
        (requestOrigin && origin === requestOrigin) ||
        localOriginRegex.test(origin));
    if (isAllowed && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-role, x-user-id, x-auth-token');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // Rate Limiting (handles both X-Forwarded-For via trust proxy and RFC 7239 Forwarded header)
  const getClientIpKey = (req: express.Request): string => {
    const forwarded = req.headers['forwarded'];
    if (typeof forwarded === 'string') {
      const match = forwarded.match(/for=(?:"\[([^\]]+)\](?::\d+)?"|"([^";,]+)"|\[([^\]]+)\](?::\d+)?|([^;\s,]+))/i);
      const rawIp = match?.[1] || match?.[2] || match?.[3] || match?.[4] || '';
      const candidate = (rawIp.match(/:/g) || []).length === 1 ? rawIp.replace(/:\d+$/, '') : rawIp;
      if (isIP(candidate)) return ipKeyGenerator(candidate);
    }
    const fallbackIp = req.ip || req.socket?.remoteAddress || '127.0.0.1';
    return ipKeyGenerator(isIP(fallbackIp) ? fallbackIp : '127.0.0.1');
  };

  const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getClientIpKey,
    message: {
      success: false,
      error: 'Terlalu banyak percobaan masuk dari alamat IP ini. Harap tunggu beberapa saat sebelum mencoba kembali demi keamanan akun.',
    },
  });

  const forgotPasswordRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getClientIpKey,
    message: {
      success: false,
      error: 'Terlalu banyak permohonan reset password. Harap tunggu beberapa saat sebelum mencoba kembali.',
    },
  });

  const apiGeneralLimiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 800,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: getClientIpKey,
    message: {
      success: false,
      error: 'Batas frekuensi panggilan API terlampaui. Harap perlambat request Anda.',
    },
  });

  app.use('/api/', apiGeneralLimiter);
  app.use(
    '/api',
    asyncHandler(async (_req, _res, next) => {
      await db.init();
      next();
    })
  );

  const generateSecureId = (prefix: string): string => {
    const rand = crypto.randomBytes(4).toString('hex');
    return `${prefix}-${Date.now()}-${rand}`;
  };

  const pickFields = <T = Record<string, any>>(src: any, allowed: readonly string[]): T => {
    const out: Record<string, any> = {};
    if (!src || typeof src !== 'object') return out as T;
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(src, key) && src[key] !== undefined) {
        out[key] = src[key];
      }
    }
    return out as T;
  };

  const PENJADWALAN_FIELDS = [
    'nama', 'tgl_masuk', 'alamat', 'email', 'kelamin', 'tipe_klien', 'status_triase',
    'status_sesi', 'jumlah_sesi', 'formulir_klien_id', 'client_external_id', 'pj_konselor',
    'konselor_id', 'tanggal_jadwal', 'jam_mulai', 'jam_selesai', 'jam_sesi',
    'tempat_konseling', 'online_offline', 'folder_id', 'catatan_jadwal', 'nama_lengkap',
    'nama_panggilan', 'no_wa', 'tempat_tanggal_lahir', 'usia', 'status_perkawinan',
    'status_mengandung', 'anak_keberapa', 'status_orang_tua', 'tinggal_dengan_siapa',
    'agama', 'suku_bangsa', 'pendidikan_terakhir', 'pekerjaan', 'nama_instansi',
    'semester_kelas', 'permintaan_atas_siapa', 'masalah_utama',
    'terakhir_ke_psikolog_psikiater', 'history_psikolog_psikiater_lama', 'riwayat_obat',
    'tanda_masalah', 'file_bukti_pembayaran', 'informed_consent',
  ] as const;

  const CALON_KONSELOR_FIELDS = [
    'nama', 'kelamin', 'tempat_tgl_lahir', 'no_wa', 'email', 'alamat', 'posisi',
    'pengalaman', 'file_cv', 'komitmen_bulan', 'file_cv_komitmen_bulan', 'status_seleksi',
  ] as const;

  const DAFTAR_KONSELOR_FIELDS = [
    'nama', 'nama_lengkap', 'kelamin', 'tempat_tgl_lahir', 'usia', 'no_wa', 'email',
    'alamat', 'posisi', 'keahlian_spesialisasi', 'pengalaman', 'file_cv', 'komitmen_bulan',
    'status_aktif', 'status_aktif_bool', 'asal_calon_id', 'account_id', 'tgl_diterima',
  ] as const;

  const FOLDER_KLIEN_FIELDS = [
    'klien_id', 'nama_klien', 'nama_folder', 'catatan', 'status_triase', 'pj_konselor', 'allowed_counselors',
  ] as const;

  const LAPORAN_SESI_FIELDS = [
    'jadwal_id', 'folder_id', 'klien_id', 'client_external_id', 'counselor_id',
    'jam_mulai', 'jam_selesai', 'inisial_klien', 'tanggal', 'nama_konselor',
    'keluhan_awal', 'hasil_konseling', 'intervensi', 'riwayat_obat',
    'sesi_lanjutan', 'alasan_keterangan', 'catatan', 'sesi_ke',
  ] as const;

  const FORMULIR_KLIEN_FIELDS = [
    'timestamp', 'input_timestamp', 'informed_consent', 'nama_lengkap', 'nama_panggilan',
    'no_wa', 'email', 'kelamin', 'tempat_tanggal_lahir', 'usia', 'status_perkawinan',
    'status_mengandung', 'alamat', 'anak_keberapa', 'status_orang_tua',
    'tinggal_dengan_siapa', 'agama', 'suku_bangsa', 'pendidikan_terakhir', 'pekerjaan',
    'nama_instansi', 'semester_kelas', 'permintaan_atas_siapa', 'masalah_utama',
    'terakhir_ke_psikolog_psikiater', 'history_psikolog_psikiater_lama', 'riwayat_obat',
    'tanda_masalah', 'file_bukti_pembayaran', 'source', 'client_category',
  ] as const;

  const DATA_PENGASUH_FIELDS = [
    'account_id', 'nama', 'tipe', 'status', 'is_trained', 'training_status',
    'jam_manual', 'total_jam_asuh', 'tempat_tanggal_lahir', 'alamat', 'email', 'no_wa',
  ] as const;

  const DATA_BAYI_FIELDS = [
    'nama', 'tempat_tanggal_lahir', 'tanggal_masuk', 'tanggal_keluar',
    'berat_badan_kg', 'tinggi_badan_cm', 'panjang_badan_cm', 'status', 'catatan_medis',
  ] as const;

  const JADWAL_PENGASUH_FIELDS = [
    'tanggal', 'nama_pengasuh', 'pengasuh', 'pengasuh_id', 'bayi_1_id', 'bayi_2_id',
    'bayi_3_id', 'shift', 'jam_shift', 'shift_jam_manual', 'durasi_jam', 'status',
    'bayi_1', 'bayi_2', 'bayi_3', 'tipe_pengasuh', 'keahlian', 'catatan',
  ] as const;

  // 15-minute inactivity session timeout tracking (per token session jti)
  const SESSION_IDLE_TIMEOUT_MS = 15 * 60 * 1000;
  const activeSessionLastSeen = new Map<string, number>();
  const revokedSessions = new Map<string, number>();

  const getSessionKey = (verified: any): string =>
    verified?.jti ? String(verified.jti) : `${verified?.id || 'unknown'}:${verified?.token_version || 1}`;

  const pruneSessionMaps = (now: number) => {
    if (activeSessionLastSeen.size > 1000) {
      for (const [k, ts] of activeSessionLastSeen.entries()) {
        if (now - ts > SESSION_IDLE_TIMEOUT_MS) activeSessionLastSeen.delete(k);
      }
    }
    if (revokedSessions.size > 1000) {
      for (const [k, exp] of revokedSessions.entries()) {
        if (now > exp) revokedSessions.delete(k);
      }
    }
  };

  // Resolve authenticated actor strictly via cryptographically verified HMAC token
  const resolveActor = async (req: express.Request): Promise<UserAccount> => {
    const authHeader = req.headers['authorization'] || (req.headers['x-auth-token'] as string);
    const rawToken = authHeader;
    if (rawToken) {
      const token =
        typeof rawToken === 'string' && rawToken.startsWith('Bearer ')
          ? rawToken.slice(7)
          : String(rawToken);
      const verified = verifyAuthToken(token);
      if (verified && verified.id) {
        const now = Date.now();
        const sessionKey = getSessionKey(verified);
        if (!revokedSessions.has(sessionKey)) {
          const lastSeen = activeSessionLastSeen.get(sessionKey);
          const isIdleExpired =
            lastSeen !== undefined
              ? now - lastSeen > SESSION_IDLE_TIMEOUT_MS
              : typeof verified.iat === 'number' && now - verified.iat > SESSION_IDLE_TIMEOUT_MS;

          if (isIdleExpired) {
            activeSessionLastSeen.delete(sessionKey);
            revokedSessions.set(sessionKey, verified.exp || now + 7 * 24 * 60 * 60 * 1000);
          } else {
            const realUser = await db.findUserById(verified.id);
            if (realUser) {
              const userTokenVer = realUser.token_version || 1;
              const tokenVer = verified.token_version || 1;
              if (tokenVer === userTokenVer) {
                activeSessionLastSeen.set(sessionKey, now);
                pruneSessionMaps(now);
                return realUser;
              }
            }
          }
        }
      }
    }

    return {
      id: 'usr-guest',
      username: 'guest',
      name: 'Pengunjung',
      role: 'security_auditor',
      account_type: 'guest',
      mode: 'BOAS',
      avatar: '',
      email: '',
      permissions: {
        can_view_audit_trail: false,
        can_create_account: false,
        can_reset_password: false,
        can_manage_backup: false,
        can_delete_account: false,
      },
    };
  };

  // ===================== AUTH & BOOTSTRAP ENDPOINTS =====================

  app.get(
    '/api/auth/bootstrap-status',
    asyncHandler(async (_req, res) => {
      const status = await db.getBootstrapStatus();
      res.json({ success: true, ...status });
    })
  );

  app.post(
    '/api/auth/bootstrap-admin',
    authRateLimiter,
    asyncHandler(async (req, res) => {
      const { username, name, email, password } = req.body || {};
      try {
        const createdUser = await db.bootstrapInitialAdmin({
          username: String(username || ''),
          name: String(name || ''),
          email: String(email || ''),
          password: String(password || ''),
        });
        const token = createAuthToken(createdUser);
        const verified = verifyAuthToken(token);
        if (verified) {
          activeSessionLastSeen.set(getSessionKey(verified), Date.now());
        }
        return res.status(201).json({
          success: true,
          token,
          user: createdUser,
          message: 'Akun Head Admin pertama berhasil dibuat.',
        });
      } catch (err: any) {
        const msg = String(err?.message || 'Gagal membuat Head Admin awal.');
        const status = msg.includes('sudah terdaftar') ? 409 : 400;
        return res.status(status).json({ success: false, error: msg });
      }
    })
  );

  app.post(
    '/api/auth/bootstrap-restore',
    authRateLimiter,
    asyncHandler(async (req, res) => {
      const status = await db.getBootstrapStatus();
      if (status.hasAccounts) {
        return res.status(403).json({
          success: false,
          error: 'Pemulihan awal tanpa login hanya diizinkan saat database akun masih kosong. Silakan login terlebih dahulu.',
        });
      }
      const { passphrase, encryptedData } = req.body || {};
      if (!encryptedData || typeof encryptedData !== 'object') {
        return res.status(400).json({
          success: false,
          error: 'File snapshot backup .json terenkripsi wajib diunggah.',
        });
      }
      try {
        const result = await db.restoreBackup(encryptedData, String(passphrase || ''), 'ALL');
        await db.recordAuditLog(
          'Disaster Recovery Bootstrap',
          'admin',
          'BACKUP_RESTORE',
          'Database Backup',
          `Pemulihan darurat ke database kosong selesai (${result.scope}, ${result.recordsCount} rekaman dipulihkan).`
        );
        return res.json({
          success: true,
          message: `Database berhasil dipulihkan (${result.recordsCount} rekaman termasuk akun pengguna). Silakan login menggunakan akun yang dipulihkan.`,
          result,
        });
      } catch (err: any) {
        return res.status(400).json({
          success: false,
          error: err?.message || 'Gagal memulihkan database dari backup.',
        });
      }
    })
  );

  app.post(
    '/api/auth/login',
    authRateLimiter,
    asyncHandler(async (req, res) => {
      const { username, password } = req.body || {};
      const trimmedUser = String(username || '').trim();
      const trimmedPass = String(password || '');

      const matched = await db.verifyUserCredentials(trimmedUser, trimmedPass);

      if (!matched) {
        return res.status(401).json({
          success: false,
          error: 'Username atau password salah.',
        });
      }

      const safeUser = db.sanitizeUser(matched);
      const token = createAuthToken(safeUser);
      const verified = verifyAuthToken(token);
      if (verified) {
        activeSessionLastSeen.set(getSessionKey(verified), Date.now());
      }
      await db.recordAuditLog(
        matched.name,
        matched.role,
        'LOGIN',
        'Audit Trail',
        `User login: ${matched.username} (${matched.role}, ${matched.mode})`
      );
      return res.json({
        success: true,
        user: safeUser,
        token,
        idleTimeoutMs: SESSION_IDLE_TIMEOUT_MS,
      });
    })
  );

  app.post(
    '/api/auth/ping',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (actor.id === 'usr-guest') {
        return res.status(401).json({
          success: false,
          sessionExpired: true,
          error: 'Sesi Anda telah berakhir karena tidak ada aktivitas. Silakan login kembali.',
        });
      }
      res.json({ success: true, idleTimeoutMs: SESSION_IDLE_TIMEOUT_MS });
    })
  );

  app.post(
    '/api/auth/logout',
    asyncHandler(async (req, res) => {
      const authHeader = req.headers['authorization'] || (req.headers['x-auth-token'] as string);
      const token =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7)
          : String(authHeader || '');
      const verified = token ? verifyAuthToken(token) : null;
      if (verified && verified.id) {
        const now = Date.now();
        const sessionKey = getSessionKey(verified);
        activeSessionLastSeen.delete(sessionKey);
        revokedSessions.set(sessionKey, verified.exp || now + 7 * 24 * 60 * 60 * 1000);
        const realUser = await db.findUserById(verified.id);
        if (realUser) {
          const isTimeout = req.body?.reason === 'idle_timeout';
          await db.recordAuditLog(
            realUser.name,
            realUser.role,
            'LOGOUT',
            'Audit Trail',
            isTimeout
              ? `Sesi berakhir otomatis setelah 15 menit tidak aktif: ${realUser.username}`
              : `User logout: ${realUser.username}`
          );
        }
      }
      res.json({ success: true });
    })
  );

  const getActorFoundationScope = (actor: UserAccount): 'ALL' | 'BOAS' | 'RUTH' => {
    if (actor.role === 'admin') return 'ALL';
    if (actor.role === 'counselor_ruth' || (actor.role !== 'counselor_boas' && actor.mode === 'RUTH')) {
      return 'RUTH';
    }
    return 'BOAS';
  };

  app.get(
    '/api/auth/me',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      const allUsers = await db.getSafeUsers();
      const scope = getActorFoundationScope(actor);
      const availableUsers =
        actor.role === 'security_auditor'
          ? []
          : scope === 'ALL'
          ? allUsers
          : allUsers.filter((u) => u.mode === scope);
      res.json({
        user: db.sanitizeUser(actor),
        availableUsers,
      });
    })
  );

  app.get(
    '/api/auth/users',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (actor.role === 'security_auditor') {
        return res.status(401).json({ success: false, error: 'Autentikasi Diperlukan.' });
      }
      const allUsers = await db.getSafeUsers();
      const scope = getActorFoundationScope(actor);
      const users = scope === 'ALL' ? allUsers : allUsers.filter((u) => u.mode === scope);
      res.json({ users });
    })
  );

  app.post(
    '/api/auth/users',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (actor.id === 'usr-guest') {
        return res.status(401).json({ success: false, error: 'Autentikasi Diperlukan.' });
      }
      const isAuthorized =
        actor.role === 'admin' ||
        actor.role === 'counselor_boas' ||
        actor.role === 'counselor_ruth' ||
        Boolean(actor.permissions?.can_create_account);

      if (!isAuthorized) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Administrator yang berhak membuat akun pengguna baru.',
        });
      }

      const {
        username,
        name,
        password,
        role,
        mode,
        email,
        account_type,
        konselor_id,
        asal_calon_id,
        counselor_data,
      } = req.body || {};

      if (!username || !password || !name) {
        return res.status(400).json({ success: false, error: 'Username, Nama, dan Password wajib diisi.' });
      }

      const trimmedPass = String(password).trim();
      if (trimmedPass.length < 6) {
        return res.status(400).json({ success: false, error: 'Password minimal 6 karakter demi standar keamanan akun.' });
      }

      if (role === 'admin' && actor.role !== 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Head Admin yang berhak membuat akun dengan peran Head Admin.',
        });
      }

      const VALID_USER_ROLES = ['admin', 'counselor_boas', 'counselor_ruth', 'boas_counselor', 'counselor', 'ruth_coordinator'] as const;
      const trimmedUser = String(username).trim();
      const actorScope = getActorFoundationScope(actor);
      const normalizedMode = mode === 'RUTH' ? 'RUTH' : 'BOAS';
      const normalizedRole = role || (actorScope === 'RUTH' ? 'ruth_coordinator' : 'counselor');

      if (!VALID_USER_ROLES.includes(normalizedRole)) {
        return res.status(400).json({
          success: false,
          error: 'Peran pengguna tidak valid.',
        });
      }

      const canonicalRole = normalizedRole === 'boas_counselor' ? 'counselor' : normalizedRole;

      // Admin BOAS can create unified Konselor accounts
      if (actorScope === 'BOAS' && (normalizedMode !== 'BOAS' || canonicalRole !== 'counselor')) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Admin BOAS hanya dapat membuat akun khusus Konselor.',
        });
      }
      if (actorScope === 'RUTH' && (normalizedMode !== 'RUTH' || canonicalRole !== 'ruth_coordinator')) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Akun RUTH hanya dapat membuat akun Koordinator Pengasuh / Relawan RUTH.',
        });
      }

      const existing = await db.findUserByUsername(trimmedUser);
      if (existing) {
        return res.status(400).json({ success: false, error: `Username "${trimmedUser}" sudah terdaftar.` });
      }

      const now = new Date().toISOString();
      const effectiveMode = actorScope === 'ALL' ? (canonicalRole === 'counselor' ? 'BOAS' : normalizedMode) : actorScope;
      const effectiveAccountType =
        actorScope === 'ALL'
          ? account_type || (canonicalRole === 'admin' || canonicalRole === 'counselor_boas' || canonicalRole === 'counselor_ruth' ? 'admin' : 'counselor')
          : 'counselor';

      const newUser: UserAccount = {
        id: generateSecureId('usr'),
        username: trimmedUser,
        password: trimmedPass,
        name: String(name).trim(),
        role: canonicalRole,
        account_type: effectiveAccountType,
        mode: effectiveMode,
        email: String(email || '').trim(),
        avatar: '',
        created_at: now,
      };

      const createdUser = await db.createUser(newUser);

      const isCounselorAccount =
        createdUser.role === 'admin' ||
        createdUser.role === 'counselor_boas' ||
        createdUser.role === 'boas_counselor' ||
        createdUser.role === 'counselor';

      let linkedCounselor: any = null;
      if (isCounselorAccount) {
        // Ensure counselor/BOAS accounts have linked counselor data in PostgreSQL
        const cInput = (counselor_data && typeof counselor_data === 'object' ? counselor_data : req.body) || {};
        const allCounselors = await db.getDaftarKonselor();
        const targetKonselorId = konselor_id || cInput.konselor_id;
        const targetCalonId = asal_calon_id || cInput.asal_calon_id;

        let existingCounselor = targetKonselorId
          ? allCounselors.find((k) => k.id === targetKonselorId)
          : undefined;
        if (!existingCounselor && targetCalonId) {
          existingCounselor = allCounselors.find((k) => k.asal_calon_id === targetCalonId);
        }

        const defaultPosisi =
          createdUser.role === 'admin'
            ? 'Head Admin & Konselor'
            : createdUser.role === 'counselor_boas'
            ? 'Admin BOAS & Konselor'
            : 'Konselor';

        if (existingCounselor) {
          const { data_hash: _oldHash, ...rest } = existingCounselor;
          const updatedWithoutHash = {
            ...rest,
            account_id: createdUser.id,
            nama: cInput.nama || existingCounselor.nama || createdUser.name,
            email: cInput.email || existingCounselor.email || createdUser.email || '',
            no_wa: cInput.no_wa ?? existingCounselor.no_wa ?? '',
            kelamin: cInput.kelamin || existingCounselor.kelamin || 'P',
            tempat_tgl_lahir: cInput.tempat_tgl_lahir ?? existingCounselor.tempat_tgl_lahir ?? '',
            alamat: cInput.alamat ?? existingCounselor.alamat ?? '',
            posisi: cInput.posisi || existingCounselor.posisi || defaultPosisi,
            keahlian_spesialisasi: cInput.keahlian_spesialisasi ?? existingCounselor.keahlian_spesialisasi ?? '',
            pengalaman: cInput.pengalaman ?? existingCounselor.pengalaman ?? '',
            komitmen_bulan: cInput.komitmen_bulan ?? existingCounselor.komitmen_bulan,
            edited_by: actor.id || actor.name,
            edited_at: now,
            updated_at: now,
          };
          linkedCounselor = await db.saveDaftarKonselor({
            ...updatedWithoutHash,
            data_hash: computeRecordHash(updatedWithoutHash),
          });
        } else {
          const newWithoutHash = {
            id: generateSecureId('dk'),
            account_id: createdUser.id,
            asal_calon_id: targetCalonId || undefined,
            nama: cInput.nama || createdUser.name,
            nama_lengkap: cInput.nama || createdUser.name,
            kelamin: (cInput.kelamin === 'L' ? 'L' : 'P') as 'L' | 'P',
            tempat_tgl_lahir: cInput.tempat_tgl_lahir || '',
            no_wa: cInput.no_wa || '',
            email: cInput.email || createdUser.email || '',
            alamat: cInput.alamat || '',
            posisi: cInput.posisi || defaultPosisi,
            keahlian_spesialisasi: cInput.keahlian_spesialisasi || '',
            pengalaman: cInput.pengalaman || '',
            komitmen_bulan: cInput.komitmen_bulan ? Number(cInput.komitmen_bulan) : undefined,
            status_aktif: 'Aktif' as const,
            status_aktif_bool: true,
            tgl_diterima: now.slice(0, 10),
            edited_by: actor.id || actor.name,
            edited_at: now,
            created_at: now,
            updated_at: now,
          };
          linkedCounselor = await db.saveDaftarKonselor({
            ...newWithoutHash,
            data_hash: computeRecordHash(newWithoutHash),
          });
        }
      }

      await db.recordAuditLog(
        actor.name || 'Admin',
        actor.role || 'admin',
        'CREATE',
        'Audit Trail',
        `Membuat akun pengguna baru: ${createdUser.username} (${createdUser.name}, Peran: ${createdUser.role}, Mode: ${createdUser.mode})${linkedCounselor ? ` & menghubungkan profil konselor ${linkedCounselor.id}` : ''}`
      );

      res.json({
        success: true,
        user: createdUser,
        counselor: linkedCounselor,
        message: linkedCounselor
          ? `Akun ${createdUser.username} berhasil dibuat & terhubung dengan data konselor.`
          : `Akun ${createdUser.username} berhasil dibuat.`,
      });
    })
  );

  app.put(
    '/api/auth/users/:id/password',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const { newPassword } = req.body || {};
      const requestingUser = await resolveActor(req);
      if (requestingUser.id === 'usr-guest') {
        return res.status(401).json({ success: false, error: 'Autentikasi Diperlukan.' });
      }

      const targetUser = await db.findUserById(id);
      if (!targetUser) {
        return res.status(404).json({ success: false, error: 'Pengguna tidak ditemukan.' });
      }

      const isSelf = requestingUser.id === id;
      const isAuthorizedAdmin =
        requestingUser.role === 'admin' ||
        requestingUser.role === 'counselor_boas' ||
        requestingUser.role === 'counselor_ruth' ||
        Boolean(requestingUser.permissions?.can_reset_password);

      if (!isSelf && !isAuthorizedAdmin) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Anda tidak memiliki wewenang untuk mengubah password akun ini.',
        });
      }

      const targetIsAnyAdmin =
        targetUser.role === 'admin' ||
        targetUser.role === 'counselor_boas' ||
        targetUser.role === 'counselor_ruth' ||
        targetUser.account_type === 'admin';
      if (targetIsAnyAdmin && requestingUser.role !== 'admin' && !isSelf) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Head Admin yang berhak mereset password akun Administrator.',
        });
      }

      const reqScope = getActorFoundationScope(requestingUser);
      if (!isSelf && reqScope !== 'ALL' && targetUser.mode !== reqScope) {
        return res.status(403).json({
          success: false,
          error: `Akses Ditolak: Akun ${reqScope} hanya dapat mereset password pengguna dalam ruang lingkup ${reqScope}.`,
        });
      }

      if (!newPassword || String(newPassword).trim().length < 6) {
        return res.status(400).json({ success: false, error: 'Password baru minimal 6 karakter demi keamanan akun.' });
      }

      const success = await db.updateUserPassword(id, String(newPassword).trim());
      if (!success) {
        return res.status(404).json({ success: false, error: 'Pengguna tidak ditemukan.' });
      }

      await db.recordAuditLog(
        requestingUser.name || 'Admin',
        requestingUser.role || 'admin',
        'UPDATE',
        'Audit Trail',
        `Admin ${requestingUser.name} mereset password akun ${targetUser.username} (${targetUser.name})`
      );
      res.json({ success: true, message: 'Password pengguna berhasil diperbarui.' });
    })
  );

  app.put(
    '/api/auth/users/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const { role, permissions, mode, name, email, account_type } = req.body || {};
      const requestingUser = await resolveActor(req);
      if (requestingUser.id === 'usr-guest') {
        return res.status(401).json({ success: false, error: 'Autentikasi Diperlukan.' });
      }

      if (requestingUser.role !== 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Head Admin yang berhak mengelola peran dan hak akses akun.',
        });
      }

      const targetUser = await db.findUserById(id);
      if (!targetUser) {
        return res.status(404).json({ success: false, error: 'Pengguna tidak ditemukan.' });
      }

      const VALID_ROLES = new Set(['admin', 'counselor_boas', 'counselor_ruth', 'boas_counselor', 'counselor', 'ruth_coordinator']);
      if (role !== undefined && !VALID_ROLES.has(role)) {
        return res.status(400).json({ success: false, error: 'Peran pengguna tidak valid.' });
      }
      if (mode !== undefined && mode !== 'BOAS' && mode !== 'RUTH') {
        return res.status(400).json({ success: false, error: 'Mode yayasan harus BOAS atau RUTH.' });
      }

      if (targetUser.role === 'admin' && ((role && role !== 'admin') || (account_type && account_type !== 'admin'))) {
        return res.status(400).json({
          success: false,
          error: 'Peran akun Head Admin utama sistem terproteksi dan tidak dapat diubah.',
        });
      }

      const canonicalUpdatedRole = role === 'boas_counselor' ? 'counselor' : role;
      const updatedUser = await db.updateUser(id, {
        role: canonicalUpdatedRole,
        permissions,
        mode: canonicalUpdatedRole === 'counselor' ? 'BOAS' : mode,
        name,
        email,
        account_type,
      });

      await db.recordAuditLog(
        requestingUser.name || 'Head Admin',
        requestingUser.role || 'admin',
        'UPDATE',
        'Audit Trail',
        `Head Admin ${requestingUser.name} memperbarui peran dan hak akses akun ${targetUser.username} (${targetUser.name})`
      );

      res.json({
        success: true,
        user: updatedUser,
        users: await db.getSafeUsers(),
        message: `Hak akses untuk ${targetUser.name} (@${targetUser.username}) berhasil diperbarui.`,
      });
    })
  );

  app.delete(
    '/api/auth/users/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const actor = await resolveActor(req);
      if (actor.id === 'usr-guest') {
        return res.status(401).json({ success: false, error: 'Autentikasi Diperlukan.' });
      }

      const isAuthorizedAdmin =
        actor.role === 'admin' ||
        actor.role === 'counselor_boas' ||
        actor.role === 'counselor_ruth' ||
        Boolean(actor.permissions?.can_delete_account);

      if (!isAuthorizedAdmin) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Administrator yang berwenang untuk menghapus akun pengguna.',
        });
      }

      const targetUser = await db.findUserById(id);
      if (!targetUser) {
        return res.status(404).json({ success: false, error: 'Pengguna tidak ditemukan.' });
      }

      if (targetUser.role === 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Akun Head Admin utama yayasan tidak dapat dihapus.',
        });
      }

      if (actor && actor.id === targetUser.id) {
        return res.status(403).json({
          success: false,
          error: 'Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif.',
        });
      }

      const isNormalAdmin =
        targetUser.role === 'counselor_boas' ||
        targetUser.role === 'counselor_ruth' ||
        targetUser.account_type === 'admin';

      if (isNormalAdmin && actor.role !== 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Head Admin yang memiliki wewenang untuk menghapus akun Admin normal (Admin BOAS & Admin RUTH).',
        });
      }

      const actorScope = getActorFoundationScope(actor);
      if (actorScope !== 'ALL' && targetUser.mode !== actorScope) {
        return res.status(403).json({
          success: false,
          error: `Akses Ditolak: Akun ${actorScope} hanya dapat menghapus pengguna dalam ruang lingkup ${actorScope}.`,
        });
      }

      const success = await db.deleteUser(id);
      if (!success) {
        return res.status(404).json({ success: false, error: 'Pengguna tidak ditemukan.' });
      }

      await db.recordAuditLog(
        actor.name || 'Head Admin',
        actor.role || 'admin',
        'DELETE',
        'Audit Trail',
        `Menghapus akun ${isNormalAdmin ? (targetUser.role === 'counselor_boas' ? 'Admin BOAS' : 'Admin RUTH') : 'pengguna'}: ${targetUser.username} (${targetUser.name})`
      );

      res.json({ success: true, message: `Akun ${targetUser.username} berhasil dihapus.` });
    })
  );

  const isAdminAccount = (u?: UserAccount | null): boolean =>
    Boolean(
      u &&
        (u.role === 'admin' ||
          u.role === 'counselor_boas' ||
          u.role === 'counselor_ruth' ||
          u.account_type === 'admin')
    );

  const getResetRequestTargetScope = (
    reqItem: PasswordResetRequest,
    users: UserAccount[]
  ): 'BOAS' | 'RUTH' | 'HEAD_ADMIN' => {
    if (reqItem.mode === 'HEAD_ADMIN') return 'HEAD_ADMIN';
    const targetUser = users.find(
      (u) =>
        u.username.toLowerCase() === reqItem.username.toLowerCase() ||
        (reqItem.email && u.email && u.email.toLowerCase() === reqItem.email.toLowerCase())
    );
    if (isAdminAccount(targetUser)) {
      return 'HEAD_ADMIN';
    }
    if (reqItem.mode === 'RUTH' || targetUser?.mode === 'RUTH') return 'RUTH';
    if (reqItem.mode === 'BOAS' || targetUser?.mode === 'BOAS') return 'BOAS';
    return 'HEAD_ADMIN';
  };

  app.post(
    '/api/auth/forgot-password',
    forgotPasswordRateLimiter,
    asyncHandler(async (req, res) => {
      const { username, email, catatan } = req.body || {};
      const inputVal = String(username || email || '').trim().slice(0, 150);

      if (!inputVal) {
        return res.status(400).json({ success: false, error: 'Harap masukkan username atau email Anda.' });
      }

      const users = await db.getUsers();
      const matchedUser = users.find(
        (u) =>
          u.username.toLowerCase() === inputVal.toLowerCase() ||
          (u.email && u.email.toLowerCase() === inputVal.toLowerCase())
      );

      const cleanNote = catatan ? String(catatan).trim().slice(0, 500) : '';

      let targetMode: 'BOAS' | 'RUTH' | 'HEAD_ADMIN' = 'HEAD_ADMIN';
      if (matchedUser) {
        if (isAdminAccount(matchedUser)) {
          targetMode = 'HEAD_ADMIN';
        } else if (matchedUser.mode === 'RUTH') {
          targetMode = 'RUTH';
        } else {
          targetMode = 'BOAS';
        }
      }

      const recipients =
        targetMode === 'HEAD_ADMIN'
          ? ['Head Admin']
          : targetMode === 'RUTH'
          ? ['Admin RUTH', 'Head Admin']
          : ['Admin BOAS', 'Head Admin'];

      const resetReq: PasswordResetRequest = {
        id: generateSecureId('rst'),
        username: matchedUser ? matchedUser.username : inputVal,
        nama: matchedUser ? matchedUser.name : inputVal,
        email: matchedUser ? matchedUser.email : inputVal.includes('@') ? inputVal : '',
        mode: targetMode,
        status: 'Menunggu Reset',
        catatan: cleanNote,
        created_at: new Date().toISOString(),
      };

      await db.createPasswordResetRequest(resetReq);
      await db.recordAuditLog(
        resetReq.username,
        matchedUser?.role || 'counselor',
        'UPDATE',
        'Audit Trail',
        `Permintaan reset password diajukan untuk akun: ${resetReq.username} (${targetMode}). Notifikasi dikirimkan khusus ke ${recipients.join(' & ')}.`
      );

      res.json({
        success: true,
        message: 'Jika akun terdaftar, permintaan reset password telah dikirimkan ke Administrator terkait.',
        recipients: ['Administrator'],
      });
    })
  );

  app.get(
    '/api/auth/password-reset-requests',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (actor.role === 'security_auditor') {
        return res.status(401).json({ success: false, error: 'Autentikasi Diperlukan.' });
      }
      const canViewResets =
        actor.role === 'admin' ||
        actor.role === 'counselor_boas' ||
        actor.role === 'counselor_ruth' ||
        Boolean(actor.permissions?.can_reset_password);
      if (!canViewResets) {
        return res.json({ success: true, requests: [] });
      }

      const [allRequests, users] = await Promise.all([
        db.getPasswordResetRequests(),
        db.getUsers(),
      ]);

      const actorScope = getActorFoundationScope(actor);
      const requests =
        actorScope === 'ALL'
          ? allRequests
          : allRequests.filter((r) => getResetRequestTargetScope(r, users) === actorScope);
      res.json({
        success: true,
        requests,
      });
    })
  );

  app.post(
    '/api/auth/password-reset-requests/:id/resolve',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const { newPassword, resolvedBy } = req.body || {};
      const requestingUser = await resolveActor(req);

      const isAuthorizedAdmin =
        requestingUser.role === 'admin' ||
        requestingUser.role === 'counselor_boas' ||
        requestingUser.role === 'counselor_ruth' ||
        requestingUser.account_type === 'admin' ||
        Boolean(requestingUser.permissions?.can_reset_password);
      if (!isAuthorizedAdmin) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Administrator yang berwenang untuk mereset password akun pengguna.',
        });
      }

      if (!newPassword || String(newPassword).trim().length < 6) {
        return res.status(400).json({
          success: false,
          error: 'Password baru minimal 6 karakter demi keamanan akun.',
        });
      }

      const adminName = requestingUser.name || requestingUser.username || 'Admin';
      const [requests, users] = await Promise.all([
        db.getPasswordResetRequests(),
        db.getUsers(),
      ]);
      const reqItem = requests.find((r) => r.id === id);
      if (!reqItem) {
        return res.status(404).json({ success: false, error: 'Permintaan reset tidak ditemukan.' });
      }

      const targetScope = getResetRequestTargetScope(reqItem, users);
      if (targetScope === 'HEAD_ADMIN' && requestingUser.role !== 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Permintaan reset password untuk akun Admin / Head Admin hanya dapat diproses oleh Head Admin.',
        });
      }

      const reqScope = getActorFoundationScope(requestingUser);
      if (reqScope !== 'ALL' && targetScope !== reqScope) {
        return res.status(403).json({
          success: false,
          error: `Akses Ditolak: Akun ${reqScope} hanya dapat menyelesaikan permintaan reset ruang lingkup ${reqScope}.`,
        });
      }

      const ok = await db.resolvePasswordResetRequest(id, requestingUser.id || adminName, String(newPassword).trim());
      if (!ok) {
        return res.status(404).json({ success: false, error: 'Permintaan reset tidak ditemukan.' });
      }

      await db.recordAuditLog(
        adminName,
        requestingUser.role || 'admin',
        'UPDATE',
        'Audit Trail',
        `Admin ${adminName} menyetujui dan memproses reset password untuk permintaan @${reqItem.username}`
      );

      res.json({
        success: true,
        message: 'Permintaan reset password telah diselesaikan dan password akun telah diperbarui.',
      });
    })
  );

  // Schema & Relational Database Architecture endpoint (Admin Only)
  app.get(
    '/api/schema/dbdiagram',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (actor.role === 'security_auditor') {
        return res.status(401).json({ success: false, error: 'Autentikasi Diperlukan.' });
      }
      if (actor.role !== 'admin' && actor.role !== 'counselor_boas' && actor.role !== 'counselor_ruth') {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Khusus Administrator.' });
      }
      res.json({
        success: true,
        tables: DBDATAGRAM_TABLES,
        relations: DBDATAGRAM_RELATIONS,
        sql_ddl: generateSqlDdlSchema(),
      });
    })
  );

  // ===================== RBAC MIDDLEWARE =====================

  app.use(
    '/api/boas',
    asyncHandler(async (req, res, next) => {
      const actor = await resolveActor(req);
      if (actor.role === 'security_auditor') {
        return res.status(401).json({
          success: false,
          error: 'Autentikasi Diperlukan: Silakan login terlebih dahulu untuk mengakses data BOAS.',
        });
      }
      const isAllowedBoas =
        actor.role === 'admin' ||
        actor.role === 'counselor_boas' ||
        actor.role === 'boas_counselor' ||
        actor.role === 'counselor';
      if (!isAllowedBoas) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Akun Anda tidak memiliki izin mengakses data konseling BOAS.',
        });
      }
      next();
    })
  );

  app.use(
    '/api/ruth',
    asyncHandler(async (req, res, next) => {
      const actor = await resolveActor(req);
      if (actor.role === 'security_auditor') {
        return res.status(401).json({
          success: false,
          error: 'Autentikasi Diperlukan: Silakan login terlebih dahulu untuk mengakses data RUTH.',
        });
      }
      const isAllowedRuth =
        actor.role === 'admin' ||
        actor.role === 'counselor_ruth' ||
        actor.role === 'ruth_coordinator';
      if (!isAllowedRuth) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Akun Anda tidak memiliki izin mengakses data RUTH.',
        });
      }
      next();
    })
  );

  app.use(
    '/api/security',
    asyncHandler(async (req, res, next) => {
      if (req.path === '/audit-export') {
        return next();
      }
      const actor = await resolveActor(req);
      if (actor.role === 'security_auditor') {
        return res.status(401).json({
          success: false,
          error: 'Autentikasi Diperlukan: Silakan login terlebih dahulu.',
        });
      }
      const hasSecurityAccess =
        actor.role === 'admin' ||
        actor.role === 'counselor_boas' ||
        actor.role === 'counselor_ruth' ||
        Boolean(actor.permissions?.can_manage_backup);

      if (!hasSecurityAccess) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Administrator yang berhak mengakses Manajemen Keamanan.',
        });
      }
      next();
    })
  );

  const isBoasAdmin = (actor: any): boolean => {
    const role = actor?.role;
    const mode = actor?.mode;
    const accType = actor?.account_type;
    return role === 'admin' || role === 'counselor_boas' || (accType === 'admin' && mode === 'BOAS');
  };

  const isRuthAdmin = (actor: any): boolean => {
    const role = actor?.role;
    const mode = actor?.mode;
    const accType = actor?.account_type;
    return role === 'admin' || role === 'counselor_ruth' || (accType === 'admin' && mode === 'RUTH');
  };

  const handleResourceDelete = async <T extends { id: string }>(
    res: express.Response,
    actor: UserAccount,
    id: string,
    reqBody: any,
    isAdmin: boolean,
    adminErrMsg: string,
    deletePermanentFn: (id: string) => Promise<T | null>,
    entityName: any,
    itemLabel: (item: T) => string,
    archiveFn: (id: string, reason?: string) => Promise<any>,
    onAfterRemove?: (item: T) => Promise<void> | void
  ) => {
    const reason = reqBody?.reason;
    const isPermanent = Boolean(reqBody?.permanent || reqBody?.isPermanent || reqBody?.withoutTrace);

    if (isPermanent) {
      if (!isAdmin) {
        return res.status(403).json({ success: false, error: adminErrMsg });
      }
      const removed = await deletePermanentFn(id);
      if (!removed) return res.status(404).json({ error: `${entityName} tidak ditemukan` });
      if (onAfterRemove) await onAfterRemove(removed);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'DELETE',
        entityName,
        `Menghapus permanen ${entityName}: ${itemLabel(removed)} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = await archiveFn(id, reason);
    if (!archived) return res.status(404).json({ error: `${entityName} tidak ditemukan` });
    if (onAfterRemove) await onAfterRemove(archived.data as T);
    return res.json({ success: true, deletedId: id, archived });
  };

  // ===================== BOAS ENDPOINTS =====================

  const computeAutoStatusSesi = (jadwal: any, laporanList: any[]): 'Menunggu Sesi' | 'Aktif Konseling' | 'Selesai' => {
    const matchingLogs = laporanList.filter(
      (r) =>
        (r.jadwal_id && r.jadwal_id === jadwal.id) ||
        r.klien_id === jadwal.id ||
        (r.inisial_klien &&
          jadwal.nama &&
          r.inisial_klien.trim().toLowerCase() === jadwal.nama.trim().toLowerCase())
    );
    if (matchingLogs.length > 0 && matchingLogs[0].sesi_lanjutan === 'Tidak') {
      return 'Selesai';
    }

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const scheduleDate = String(jadwal.tanggal_jadwal || jadwal.tgl_masuk || '').slice(0, 10);

    if (scheduleDate && scheduleDate > todayStr) {
      return 'Menunggu Sesi';
    }
    return 'Aktif Konseling';
  };

  const syncAllPenjadwalanStatusSesi = async (penjadwalanList?: any[], laporanList?: any[]) => {
    const [jadwals, laporans] = await Promise.all([
      penjadwalanList ? Promise.resolve(penjadwalanList) : db.getPenjadwalanKlien(),
      laporanList ? Promise.resolve(laporanList) : db.getLaporanSesiKonseling(),
    ]);

    const result = [];
    for (const k of jadwals) {
      const autoStatus = computeAutoStatusSesi(k, laporans);
      if (k.status_sesi !== autoStatus) {
        const updated = { ...k, status_sesi: autoStatus };
        await db.savePenjadwalanKlien(updated);
        result.push(updated);
      } else {
        result.push(k);
      }
    }
    return result;
  };

  const sanitizeRuthClientRecord = <T extends Record<string, any>>(record: T): T => {
    const isRuth =
      record.client_category === 'client_ruth' ||
      record.tipe_klien === 'Klien Ruth' ||
      record.tipe_klien === 'client_ruth';

    if (!isRuth) return record;

    return {
      ...record,
      kelamin: 'P',
      nama_lengkap: record.nama_lengkap || record.nama || '',
      nama: record.nama || record.nama_lengkap || '',
      nama_panggilan: record.nama_panggilan || '',
      usia: record.usia !== undefined && record.usia !== null && record.usia !== '' ? Number(record.usia) : null,
      agama: record.agama || '',
      status_mengandung: record.status_mengandung || null,
      no_wa: null,
      email: null,
      alamat: null,
      tempat_tanggal_lahir: null,
      suku_bangsa: null,
      pendidikan_terakhir: null,
      pekerjaan: null,
      nama_instansi: null,
      semester_kelas: null,
      status_perkawinan: null,
      status_orang_tua: null,
      anak_keberapa: null,
      tinggal_dengan_siapa: null,
      permintaan_atas_siapa: null,
      file_bukti_pembayaran: null,
    };
  };

  // 1. Penjadwalan Klien
  app.get(
    ['/api/boas/penjadwalan-klien', '/api/boas/klien'],
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      const synced = await syncAllPenjadwalanStatusSesi();
      if (isBoasAdmin(actor)) {
        return res.json({ success: true, data: synced });
      }
      const ctx = await getCounselorAccessContext(actor, synced);
      const filtered = synced.filter(
        (k: any) =>
          ctx.matchesActorSchedule(k) ||
          ctx.accessibleClientIds.has(String(k.id || '')) ||
          ctx.accessibleClientNames.has(String(k.nama || '').trim().toLowerCase())
      );
      res.json({ success: true, data: filtered });
    })
  );

  app.post(
    ['/api/boas/penjadwalan-klien', '/api/boas/klien'],
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const isCounselor =
        actor.account_type === 'counselor' ||
        actor.role === 'boas_counselor' ||
        actor.role === 'counselor';
      if (isCounselor || (actor.role !== 'admin' && actor.role !== 'counselor_boas')) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin yang memiliki wewenang untuk membuat jadwal temu konseling untuk konselor.',
        });
      }

      const newKlien = pickFields<any>(raw, PENJADWALAN_FIELDS);
      const id = generateSecureId('kln');
      const now = new Date().toISOString();
      const laporans = await db.getLaporanSesiKonseling();
      const autoStatusSesi = computeAutoStatusSesi({ ...newKlien, id }, laporans);
      const itemWithoutHash = sanitizeRuthClientRecord({
        ...newKlien,
        id,
        status_sesi: autoStatusSesi,
        edited_by: actor.id || actor.name,
        edited_at: now,
        created_at: now,
        updated_at: now,
      });
      const item = {
        ...itemWithoutHash,
        data_hash: computeRecordHash(itemWithoutHash),
      };

      await db.savePenjadwalanKlien(item);

      // Sync with Folder Klien
      const folders = await db.getFoldersKlien();
      const existingFolder = folders.find(
        (f) => f.klien_id === id || f.nama_klien.trim().toLowerCase() === item.nama.trim().toLowerCase()
      );
      if (existingFolder) {
        await db.saveFolderKlien({
          ...existingFolder,
          klien_id: id,
          nama_klien: item.nama,
          status_triase: item.status_triase,
          pj_konselor: item.pj_konselor,
          updated_at: now,
        });
      } else {
        await db.saveFolderKlien({
          id: generateSecureId('fld'),
          klien_id: id,
          nama_klien: item.nama,
          nama_folder: `Berkas Konseling ${item.nama}`,
          status_triase: item.status_triase,
          pj_konselor: item.pj_konselor,
          catatan: `Berkas otomatis Penjadwalan Klien - P. Jawab: ${item.pj_konselor || 'Belum Ditentukan'}`,
          created_at: now,
          updated_at: now,
        });
      }

      await db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Penjadwalan Klien',
        `Menambahkan jadwal konseling klien baru: ${item.nama} (P. Jawab: ${item.pj_konselor || 'Belum Ditentukan'}, Triase: ${item.status_triase || 'Belum Ditentukan'})`,
        id
      );
      res.status(201).json({ success: true, data: item, ...item });
    })
  );

  app.put(
    ['/api/boas/penjadwalan-klien/:id', '/api/boas/klien/:id'],
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const existing = await db.getPenjadwalanKlienById(id);
      if (!existing) return res.status(404).json({ error: 'Penjadwalan klien tidak ditemukan' });

      const now = new Date().toISOString();
      const rawUpdates = req.body.updates || req.body.item || req.body;
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak mengubah jadwal penjadwalan klien.',
        });
      }
      const payload = pickFields<any>(rawUpdates, PENJADWALAN_FIELDS);

      const mergedCandidate = {
        ...existing,
        ...payload,
        id,
      };
      const laporans = await db.getLaporanSesiKonseling();
      const autoStatusSesi = computeAutoStatusSesi(mergedCandidate, laporans);
      const updatedWithoutHash = sanitizeRuthClientRecord({
        ...mergedCandidate,
        status_sesi: autoStatusSesi,
        edited_by: actor.id || actor.name,
        edited_at: now,
        updated_at: now,
      });
      const updated = {
        ...updatedWithoutHash,
        data_hash: computeRecordHash(updatedWithoutHash),
      };

      await db.savePenjadwalanKlien(updated);

      const folders = await db.getFoldersKlien();
      const existingFolder = folders.find(
        (f) => f.klien_id === id || f.nama_klien.trim().toLowerCase() === updated.nama.trim().toLowerCase()
      );
      if (existingFolder) {
        await db.saveFolderKlien({
          ...existingFolder,
          nama_klien: updated.nama,
          status_triase: updated.status_triase,
          pj_konselor: updated.pj_konselor,
          updated_at: now,
        });
      } else {
        await db.saveFolderKlien({
          id: generateSecureId('fld'),
          klien_id: id,
          nama_klien: updated.nama,
          nama_folder: `Berkas Konseling ${updated.nama}`,
          status_triase: updated.status_triase,
          pj_konselor: updated.pj_konselor,
          catatan: `Berkas Penjadwalan Klien - P. Jawab: ${updated.pj_konselor || 'Belum Ditentukan'}`,
          created_at: now,
          updated_at: now,
        });
      }

      await db.recordAuditLog(
        actor.name,
        actor.role,
        'UPDATE',
        'Penjadwalan Klien',
        `Memperbarui penjadwalan klien: ${updated.nama} (Triase: ${updated.status_triase}, Sesi: ${updated.status_sesi})`,
        id
      );
      res.json({ success: true, data: updated, ...updated });
    })
  );

  app.delete(
    ['/api/boas/penjadwalan-klien/:id', '/api/boas/klien/:id'],
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus atau mengarsipkan penjadwalan klien.',
        });
      }
      await handleResourceDelete(
        res,
        actor,
        req.params.id,
        req.body,
        isBoasAdmin(actor),
        'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.',
        (id) => db.deletePenjadwalanKlien(id),
        'Penjadwalan Klien',
        (k: any) => k.nama,
        (id, reason) => db.archiveBoasItem('Penjadwalan Klien', id, actor.name, actor.role, reason),
        async (item: any) => {
          await db.deleteFolderByKlienId(item.id);
        }
      );
    })
  );

  // 2. Calon Konselor
  app.get(
    '/api/boas/calon-konselor',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak melihat data calon konselor.',
        });
      }
      res.json({ success: true, data: await db.getCalonKonselor() });
    })
  );

  const ensureKonselorForAcceptedCalon = async (calon: any, actor: UserAccount, now: string) => {
    if (calon.status_seleksi !== 'Lolos Seleksi') return null;
    const daftarKonselor = await db.getDaftarKonselor();
    const existingKonselor = daftarKonselor.find(
      (k) => k.asal_calon_id === calon.id || k.nama.toLowerCase() === String(calon.nama || '').toLowerCase()
    );
    if (existingKonselor) return existingKonselor;

    const konselorItemWithoutHash = {
      id: generateSecureId('dk'),
      nama: calon.nama,
      nama_lengkap: calon.nama,
      kelamin: calon.kelamin || 'P',
      tempat_tgl_lahir: calon.tempat_tgl_lahir || '',
      no_wa: calon.no_wa || '',
      email: calon.email || '',
      alamat: calon.alamat || '',
      posisi: calon.posisi || 'Konselor',
      pengalaman: calon.pengalaman || '',
      file_cv: calon.file_cv || calon.file_cv_komitmen_bulan || '',
      komitmen_bulan: calon.komitmen_bulan,
      tgl_diterima: now.slice(0, 10),
      status_aktif: 'Aktif' as const,
      status_aktif_bool: true,
      asal_calon_id: calon.id,
      edited_by: actor.id || actor.name,
      edited_at: now,
      created_at: now,
      updated_at: now,
    };
    const konselorItem = {
      ...konselorItemWithoutHash,
      data_hash: computeRecordHash(konselorItemWithoutHash),
    };
    await db.saveDaftarKonselor(konselorItem);
    await db.recordAuditLog(
      actor.name,
      actor.role,
      'CREATE',
      'Daftar Konselor' as any,
      `Otomatis menambahkan calon konselor lolos seleksi ke Daftar Konselor: ${konselorItem.nama}`,
      konselorItem.id
    );
    return konselorItem;
  };

  app.post(
    '/api/boas/calon-konselor',
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak mengelola data calon konselor.',
        });
      }
      const newCalon = pickFields<any>(raw, CALON_KONSELOR_FIELDS);
      const id = generateSecureId('ck');
      const now = new Date().toISOString();
      const itemWithoutHash = {
        ...newCalon,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        created_at: now,
        updated_at: now,
      };
      const item = {
        ...itemWithoutHash,
        data_hash: computeRecordHash(itemWithoutHash),
      };
      await db.saveCalonKonselor(item);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Calon Konselor',
        `Mendaftarkan calon konselor baru: ${item.nama} - Posisi: ${item.posisi}`,
        id
      );
      const konselor = await ensureKonselorForAcceptedCalon(item, actor, now);
      res.status(201).json({ success: true, data: item, konselor, ...item });
    })
  );

  app.put(
    '/api/boas/calon-konselor/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const existing = await db.getCalonKonselorById(id);
      if (!existing) return res.status(404).json({ error: 'Calon konselor tidak ditemukan' });

      const now = new Date().toISOString();
      const rawUpdates = req.body.updates || req.body.item || req.body;
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak mengubah data calon konselor.',
        });
      }
      const payload = pickFields<any>(rawUpdates, CALON_KONSELOR_FIELDS);

      const updatedWithoutHash = {
        ...existing,
        ...payload,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        updated_at: now,
      };
      const updated = {
        ...updatedWithoutHash,
        data_hash: computeRecordHash(updatedWithoutHash),
      };
      await db.saveCalonKonselor(updated);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'UPDATE',
        'Calon Konselor',
        `Memperbarui data calon konselor: ${updated.nama} (${updated.status_seleksi})`,
        id
      );

      const konselor = await ensureKonselorForAcceptedCalon(updated, actor, now);

      res.json({ success: true, data: updated, konselor, ...updated });
    })
  );

  app.delete(
    '/api/boas/calon-konselor/:id',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus atau mengarsipkan calon konselor.',
        });
      }
      await handleResourceDelete(
        res,
        actor,
        req.params.id,
        req.body,
        isBoasAdmin(actor),
        'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.',
        (id) => db.deleteCalonKonselor(id),
        'Calon Konselor',
        (c: any) => c.nama,
        (id, reason) => db.archiveBoasItem('Calon Konselor', id, actor.name, actor.role, reason)
      );
    })
  );

  // 2b. Daftar Konselor
  app.get(
    '/api/boas/daftar-konselor',
    asyncHandler(async (req, res) => {
      res.json({ success: true, data: await db.getDaftarKonselor() });
    })
  );

  app.post(
    '/api/boas/daftar-konselor',
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menambahkan konselor baru.',
        });
      }
      const newKonselor = pickFields<any>(raw, DAFTAR_KONSELOR_FIELDS);
      const id = generateSecureId('dk');
      const now = new Date().toISOString();
      const itemWithoutHash = {
        ...newKonselor,
        id,
        status_aktif: newKonselor.status_aktif || 'Aktif',
        edited_by: actor.id || actor.name,
        edited_at: now,
        created_at: now,
        updated_at: now,
      };
      const item = {
        ...itemWithoutHash,
        data_hash: computeRecordHash(itemWithoutHash),
      };
      await db.saveDaftarKonselor(item);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Daftar Konselor' as any,
        `Menambahkan konselor baru ke daftar: ${item.nama}`,
        id
      );
      res.status(201).json({ success: true, data: item, ...item });
    })
  );

  app.put(
    '/api/boas/daftar-konselor/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const allKonselor = await db.getDaftarKonselor();
      let existing = allKonselor.find((k) => k.id === id);

      const now = new Date().toISOString();
      const rawUpdates = req.body.updates || req.body.item || req.body;
      const actor = await resolveActor(req);
      const actorIsAdmin = isBoasAdmin(actor);
      const payload = pickFields<any>(rawUpdates, DAFTAR_KONSELOR_FIELDS);
      const clean = (s: string) => String(s || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

      if (!existing && actorIsAdmin && payload.nama) {
        const targetClean = clean(payload.nama);
        existing = allKonselor.find(
          (k) => targetClean.length >= 3 && clean(k.nama) === targetClean
        );
      }

      if (!actorIsAdmin) {
        const isOwnExisting =
          existing &&
          (String(existing.account_id || '') === actor.id || clean(existing.nama) === clean(actor.name));
        if (!isOwnExisting) {
          return res.status(403).json({
            success: false,
            error: 'Akses Ditolak: Konselor hanya dapat memperbarui profil akun miliknya sendiri.',
          });
        }
        // Prevent non-admin counselors from spoofing counselor names or identity fields used in ownership checks
        delete payload.nama;
        delete payload.nama_lengkap;
        delete payload.account_id;
        delete payload.asal_calon_id;
        delete payload.posisi;
        delete payload.status_aktif;
        delete payload.status_aktif_bool;
        delete payload.tgl_diterima;
      }

      if (!existing) {
        const newWithoutHash = {
          ...payload,
          id: id.startsWith('temp-') ? generateSecureId('dk') : id,
          nama: payload.nama || 'Konselor',
          status_aktif: payload.status_aktif || 'Aktif',
          edited_by: actor.id || actor.name,
          edited_at: now,
          created_at: now,
          updated_at: now,
        };
        const newItem = {
          ...newWithoutHash,
          data_hash: computeRecordHash(newWithoutHash),
        };
        await db.saveDaftarKonselor(newItem);
        await db.recordAuditLog(
          actor.name,
          actor.role,
          'CREATE',
          'Daftar Konselor' as any,
          `Mendaftarkan profil konselor baru dari akun: ${newItem.nama}`,
          newItem.id
        );
        return res.json({ success: true, data: newItem, ...newItem });
      }

      const updatedWithoutHash = {
        ...existing,
        ...payload,
        id: existing.id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        updated_at: now,
      };
      const updated = {
        ...updatedWithoutHash,
        data_hash: computeRecordHash(updatedWithoutHash),
      };
      await db.saveDaftarKonselor(updated);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'UPDATE',
        'Daftar Konselor' as any,
        `Memperbarui profil konselor: ${updated.nama} (${updated.status_aktif})`,
        updated.id
      );
      res.json({ success: true, data: updated, ...updated });
    })
  );

  app.delete(
    '/api/boas/daftar-konselor/:id',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus atau mengarsipkan data konselor.',
        });
      }
      await handleResourceDelete(
        res,
        actor,
        req.params.id,
        req.body,
        isBoasAdmin(actor),
        'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.',
        (id) => db.deleteDaftarKonselor(id),
        'Daftar Konselor' as any,
        (k: any) => k.nama,
        (id, reason) => db.archiveBoasItem('Daftar Konselor', id, actor.name, actor.role, reason)
      );
    })
  );

  // 2c. Folders Klien
  const normalizeAllowedCounselors = (rawVal: unknown): string[] => {
    if (!Array.isArray(rawVal)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of rawVal) {
      if (typeof entry !== 'string') continue;
      const trimmed = entry.trim().slice(0, 120);
      const lower = trimmed.toLowerCase();
      if (trimmed && !seen.has(lower) && out.length < 50) {
        seen.add(lower);
        out.push(trimmed);
      }
    }
    return out;
  };

  const actorMatchesCounselorLabel = (
    actor: UserAccount,
    label?: string,
    extraAliases: string[] = []
  ): boolean => {
    if (!label) return false;
    const cf = String(label).trim().toLowerCase();
    if (!cf) return false;
    const candidates = [
      (actor?.name || '').trim().toLowerCase(),
      (actor?.username || '').trim().toLowerCase(),
      ...extraAliases.map((a) => String(a || '').trim().toLowerCase()),
    ].filter(Boolean);
    return candidates.some((cand) => {
      const candClean = cand.replace(/^kak/, '').trim();
      const parts = cand.split(/\s+/).filter((p) => p.length > 2 && p !== 'kak');
      return (
        cf.includes(cand) ||
        cand.includes(cf) ||
        (candClean.length > 2 && (cf.includes(candClean) || candClean.includes(cf))) ||
        parts.some((part) => cf.includes(part) || part.includes(cf))
      );
    });
  };

  const getCounselorAccessContext = async (
    actor: UserAccount,
    preloadedJadwals?: any[],
    preloadedFolders?: any[],
    preloadedLaporans?: any[]
  ) => {
    const [folders, jadwals, laporans, konselors] = await Promise.all([
      preloadedFolders ? Promise.resolve(preloadedFolders) : db.getFoldersKlien(),
      preloadedJadwals ? Promise.resolve(preloadedJadwals) : db.getPenjadwalanKlien(),
      preloadedLaporans ? Promise.resolve(preloadedLaporans) : db.getLaporanSesiKonseling(),
      db.getDaftarKonselor(),
    ]);

    const linkedKonselor = konselors.find(
      (dk) => dk.account_id && actor?.id && String(dk.account_id) === String(actor.id)
    );
    const extraAliases = [linkedKonselor?.nama || '', linkedKonselor?.nama_lengkap || ''].filter(Boolean);

    const matchesLabel = (label?: string) => actorMatchesCounselorLabel(actor, label, extraAliases);
    const matchesActorSchedule = (k: any) =>
      (k?.konselor_id && actor?.id && String(k.konselor_id) === String(actor.id)) ||
      matchesLabel(k?.pj_konselor);

    const accessibleFolderIds = new Set<string>();
    const accessibleClientIds = new Set<string>();
    const accessibleClientNames = new Set<string>();

    for (const k of jadwals) {
      if (matchesActorSchedule(k)) {
        if (k.id) accessibleClientIds.add(String(k.id));
        if (k.nama) accessibleClientNames.add(String(k.nama).trim().toLowerCase());
      }
    }

    for (const f of folders) {
      const isDirectOwner = matchesLabel(f.pj_konselor);
      const isShared =
        Array.isArray(f.allowed_counselors) &&
        f.allowed_counselors.some((c: string) => matchesLabel(c) || String(c).trim() === String(actor.id));
      const linkedJadwal = jadwals.find(
        (k: any) =>
          (f.klien_id && k.id === f.klien_id) ||
          (f.nama_klien && k.nama && k.nama.trim().toLowerCase() === f.nama_klien.trim().toLowerCase())
      );
      const isLinkedClient = Boolean(linkedJadwal && matchesActorSchedule(linkedJadwal));
      const hasAuthoredReport = laporans.some(
        (r: any) =>
          (r.folder_id === f.id || (f.klien_id && r.klien_id === f.klien_id)) &&
          matchesLabel(r.nama_konselor)
      );

      if (isDirectOwner || isShared || isLinkedClient || hasAuthoredReport) {
        if (f.id) accessibleFolderIds.add(String(f.id));
        if (f.klien_id) accessibleClientIds.add(String(f.klien_id));
        if (f.nama_klien) accessibleClientNames.add(String(f.nama_klien).trim().toLowerCase());
      }
    }

    return {
      folders,
      jadwals,
      laporans,
      matchesLabel,
      matchesActorSchedule,
      accessibleFolderIds,
      accessibleClientIds,
      accessibleClientNames,
      canAccessLaporan: (r: any) =>
        matchesLabel(r.nama_konselor) ||
        (r.folder_id && accessibleFolderIds.has(String(r.folder_id))) ||
        (r.klien_id && accessibleClientIds.has(String(r.klien_id))) ||
        (r.jadwal_id && accessibleClientIds.has(String(r.jadwal_id))) ||
        (r.inisial_klien && accessibleClientNames.has(String(r.inisial_klien).trim().toLowerCase())),
    };
  };

  app.get(
    '/api/boas/folders-klien',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      const folders = await db.getFoldersKlien();
      if (isBoasAdmin(actor)) {
        return res.json({ success: true, data: folders });
      }
      const ctx = await getCounselorAccessContext(actor, undefined, folders);
      res.json({
        success: true,
        data: folders.filter((f) => ctx.accessibleFolderIds.has(String(f.id))),
      });
    })
  );

  app.post(
    '/api/boas/folders-klien',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (actor.role === 'security_auditor') {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Diperlukan hak akses klinis BOAS.' });
      }
      const raw = req.body.item || req.body;
      const newFolder = pickFields<any>(raw, FOLDER_KLIEN_FIELDS);
      if (!isBoasAdmin(actor)) {
        const ctx = await getCounselorAccessContext(actor);
        const klienIdStr = String(newFolder.klien_id || '').trim();
        const klienNamaLower = String(newFolder.nama_klien || '').trim().toLowerCase();
        const allowedById = Boolean(klienIdStr && ctx.accessibleClientIds.has(klienIdStr));
        const allowedByName = !klienNamaLower || ctx.accessibleClientNames.has(klienNamaLower);
        if (!klienIdStr || !allowedById || !allowedByName) {
          return res.status(403).json({
            success: false,
            error: 'Akses Ditolak: Konselor hanya dapat membuat folder untuk klien yang ditugaskan kepadanya.',
          });
        }
        newFolder.pj_konselor = actor.name || actor.username;
      }
      if (raw && Object.prototype.hasOwnProperty.call(raw, 'allowed_counselors')) {
        newFolder.allowed_counselors = normalizeAllowedCounselors(raw.allowed_counselors);
      }
      const id = generateSecureId('fld');
      const now = new Date().toISOString();
      const item = {
        ...newFolder,
        id,
        created_at: now,
        updated_at: now,
      };
      await db.saveFolderKlien(item);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Laporan Sesi Konseling',
        `Membuat folder berkas klien baru: ${item.nama_folder || item.nama_klien}`,
        id
      );
      res.status(201).json({ success: true, data: item, ...item });
    })
  );

  app.put(
    '/api/boas/folders-klien/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const actor = await resolveActor(req);
      if (actor.role === 'security_auditor') {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Diperlukan hak akses klinis BOAS.' });
      }
      const existing = await db.getFolderKlienById(id);
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Folder klien tidak ditemukan' });
      }
      const adminUser = isBoasAdmin(actor);
      const isOwnerOrShared =
        actorMatchesCounselorLabel(actor, existing.pj_konselor) ||
        (Array.isArray(existing.allowed_counselors) &&
          existing.allowed_counselors.some((c) => actorMatchesCounselorLabel(actor, c)));
      if (!adminUser && !isOwnerOrShared) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Anda tidak memiliki izin mengubah pengaturan akses folder ini.',
        });
      }

      const rawUpdates = req.body.updates || req.body.item || req.body;
      const allowedFields = adminUser
        ? FOLDER_KLIEN_FIELDS
        : (['nama_folder', 'catatan', 'allowed_counselors'] as const);
      const payload = pickFields<any>(rawUpdates, allowedFields);
      if (Object.prototype.hasOwnProperty.call(payload, 'allowed_counselors')) {
        payload.allowed_counselors = normalizeAllowedCounselors(payload.allowed_counselors);
      }

      const now = new Date().toISOString();
      const updated = {
        ...existing,
        ...payload,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        updated_at: now,
      };
      await db.saveFolderKlien(updated);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'UPDATE',
        'Laporan Sesi Konseling',
        `Memperbarui pengaturan folder klien: ${updated.nama_folder || updated.nama_klien}`,
        id
      );
      res.json({ success: true, data: updated, ...updated });
    })
  );

  app.delete(
    '/api/boas/folders-klien/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus berkas folder klien.',
        });
      }
      const removed = await db.deleteFolderKlien(id);
      if (!removed) return res.status(404).json({ error: 'Folder tidak ditemukan' });
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'DELETE',
        'Laporan Sesi Konseling',
        `Menghapus folder berkas klien: ${removed.nama_folder || removed.nama_klien} (${id})`,
        id
      );
      res.json({ success: true, deletedId: id });
    })
  );

  // 3. Laporan Sesi Konseling
  app.get(
    ['/api/boas/laporan-sesi-konseling', '/api/boas/riwayat-konselor'],
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      const laporans = await db.getLaporanSesiKonseling();
      if (isBoasAdmin(actor)) {
        return res.json({ success: true, data: laporans });
      }
      const ctx = await getCounselorAccessContext(actor, undefined, undefined, laporans);
      res.json({ success: true, data: laporans.filter((r) => ctx.canAccessLaporan(r)) });
    })
  );

  app.post(
    ['/api/boas/laporan-sesi-konseling', '/api/boas/riwayat-konselor'],
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const newLaporan = pickFields<any>(raw, LAPORAN_SESI_FIELDS);
      if (!isBoasAdmin(actor)) {
        const ctx = await getCounselorAccessContext(actor);
        const hasFolderAccess = Boolean(newLaporan.folder_id && ctx.accessibleFolderIds.has(String(newLaporan.folder_id)));
        const targetClientId = newLaporan.jadwal_id || newLaporan.klien_id;
        const hasClientAccess = Boolean(targetClientId && ctx.accessibleClientIds.has(String(targetClientId)));
        if (newLaporan.folder_id && !hasFolderAccess) {
          return res.status(403).json({
            success: false,
            error: 'Akses Ditolak: Anda tidak memiliki akses ke folder konseling ini.',
          });
        }
        if (!hasFolderAccess && !hasClientAccess) {
          return res.status(403).json({
            success: false,
            error: 'Akses Ditolak: Konselor hanya dapat membuat laporan untuk klien atau folder yang ditugaskan/dibagikan.',
          });
        }
        newLaporan.nama_konselor = actor.name || actor.username;
      }
      const id = generateSecureId('rwk');
      const now = new Date().toISOString();
      const itemWithoutHash = {
        ...newLaporan,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        created_at: now,
        updated_at: now,
      };
      const item = {
        ...itemWithoutHash,
        data_hash: computeRecordHash(itemWithoutHash),
      };
      await db.saveLaporanSesiKonseling(item);
      await syncAllPenjadwalanStatusSesi();
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Laporan Sesi Konseling',
        `Menyimpan laporan sesi konseling untuk inisial ${item.inisial_klien} (${item.nama_konselor})`,
        id
      );
      res.status(201).json({ success: true, data: item, ...item });
    })
  );

  app.put(
    ['/api/boas/laporan-sesi-konseling/:id', '/api/boas/riwayat-konselor/:id'],
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const existing = await db.getLaporanSesiKonselingById(id);
      if (!existing) return res.status(404).json({ error: 'Laporan sesi konseling tidak ditemukan' });

      const now = new Date().toISOString();
      const rawUpdates = req.body.updates || req.body.item || req.body;
      const actor = await resolveActor(req);
      const adminUser = isBoasAdmin(actor);
      if (!adminUser) {
        const ctx = await getCounselorAccessContext(actor);
        if (!ctx.canAccessLaporan(existing)) {
          return res.status(403).json({
            success: false,
            error: 'Akses Ditolak: Anda tidak memiliki izin mengubah laporan sesi konseling ini.',
          });
        }
      }
      const payload = pickFields<any>(rawUpdates, LAPORAN_SESI_FIELDS);
      if (!adminUser) {
        delete payload.nama_konselor;
        delete payload.folder_id;
        delete payload.klien_id;
        delete payload.jadwal_id;
        delete payload.client_external_id;
      }

      const updatedWithoutHash = {
        ...existing,
        ...payload,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        updated_at: now,
      };
      const updated = {
        ...updatedWithoutHash,
        data_hash: computeRecordHash(updatedWithoutHash),
      };
      await db.saveLaporanSesiKonseling(updated);
      await syncAllPenjadwalanStatusSesi();
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'UPDATE',
        'Laporan Sesi Konseling',
        `Memperbarui catatan klinis sesi inisial ${updated.inisial_klien}`,
        id
      );
      res.json({ success: true, data: updated, ...updated });
    })
  );

  app.delete(
    ['/api/boas/laporan-sesi-konseling/:id', '/api/boas/riwayat-konselor/:id'],
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        const existing = await db.getLaporanSesiKonselingById(req.params.id);
        if (!existing) return res.status(404).json({ error: 'Laporan Sesi Konseling tidak ditemukan' });
        const ctx = await getCounselorAccessContext(actor);
        if (!ctx.canAccessLaporan(existing)) {
          return res.status(403).json({
            success: false,
            error: 'Akses Ditolak: Anda tidak memiliki izin menghapus laporan sesi konseling ini.',
          });
        }
      }
      await handleResourceDelete(
        res,
        actor,
        req.params.id,
        req.body,
        isBoasAdmin(actor),
        'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.',
        (id) => db.deleteLaporanSesiKonseling(id),
        'Laporan Sesi Konseling',
        (r: any) => `Inisial ${r.inisial_klien}`,
        (id, reason) => db.archiveBoasItem('Laporan Sesi Konseling', id, actor.name, actor.role, reason),
        async () => {
          await syncAllPenjadwalanStatusSesi();
        }
      );
    })
  );

  // 4. Formulir Klien
  app.get(
    ['/api/boas/formulir-klien', '/api/boas/daftar-klien'],
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak melihat data formulir intake klien.',
        });
      }
      res.json({ success: true, data: await db.getFormulirKlien() });
    })
  );

  app.post(
    ['/api/boas/formulir-klien', '/api/boas/daftar-klien'],
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menambahkan formulir klien.',
        });
      }
      const newFormulir = pickFields<any>(raw, FORMULIR_KLIEN_FIELDS);
      const id = generateSecureId('dft');
      const now = new Date().toISOString();
      const itemWithoutHash = sanitizeRuthClientRecord({
        ...newFormulir,
        id,
        input_timestamp: newFormulir.input_timestamp || newFormulir.timestamp || now,
        edited_by: actor.id || actor.name,
        edited_at: now,
        created_at: now,
        updated_at: now,
      });
      const item = {
        ...itemWithoutHash,
        data_hash: computeRecordHash(itemWithoutHash),
      };
      await db.saveFormulirKlien(item);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Formulir Klien',
        `Formulir intake klien manual: ${item.nama_lengkap} (Consent: ${item.informed_consent ? 'Valid' : 'Invalid'})`,
        id
      );
      res.status(201).json({ success: true, data: item, ...item });
    })
  );

  app.put(
    ['/api/boas/formulir-klien/:id', '/api/boas/daftar-klien/:id'],
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const existing = await db.getFormulirKlienById(id);
      if (!existing) return res.status(404).json({ error: 'Data formulir klien tidak ditemukan' });

      const now = new Date().toISOString();
      const rawUpdates = req.body.updates || req.body.item || req.body;
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak mengubah formulir klien.',
        });
      }
      const payload = pickFields<any>(rawUpdates, FORMULIR_KLIEN_FIELDS);

      const updatedWithoutHash = sanitizeRuthClientRecord({
        ...existing,
        ...payload,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        updated_at: now,
      });
      const updated = {
        ...updatedWithoutHash,
        data_hash: computeRecordHash(updatedWithoutHash),
      };
      await db.saveFormulirKlien(updated);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'UPDATE',
        'Formulir Klien',
        `Memperbarui formulir klien: ${updated.nama_lengkap}`,
        id
      );
      res.json({ success: true, data: updated, ...updated });
    })
  );

  app.delete(
    ['/api/boas/formulir-klien/:id', '/api/boas/daftar-klien/:id'],
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus atau mengarsipkan formulir klien.',
        });
      }
      await handleResourceDelete(
        res,
        actor,
        req.params.id,
        req.body,
        isBoasAdmin(actor),
        'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.',
        (id) => db.deleteFormulirKlien(id),
        'Formulir Klien',
        (f: any) => f.nama_lengkap,
        (id, reason) => db.archiveBoasItem('Formulir Klien', id, actor.name, actor.role, reason)
      );
    })
  );

  const handleGFormSync = asyncHandler(async (req, res) => {
    const actor = await resolveActor(req);
    if (!isBoasAdmin(actor)) {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Hanya Admin BOAS yang berhak melakukan sinkronisasi Google Form.',
      });
    }

    const { accessToken, sourceType, resourceIdOrUrl, sheetRange, targetMode: bodyTargetMode } = req.body || {};
    const targetMode: 'klien' | 'calon_konselor' =
      req.path.includes('calon-konselor') || bodyTargetMode === 'calon_konselor'
        ? 'calon_konselor'
        : 'klien';

    try {
      const result = await db.pullGoogleFormsResponses({
        accessToken: typeof accessToken === 'string' ? accessToken : '',
        sourceType: sourceType === 'forms' ? 'forms' : 'sheets',
        resourceIdOrUrl: typeof resourceIdOrUrl === 'string' ? resourceIdOrUrl : '',
        sheetRange: typeof sheetRange === 'string' ? sheetRange : '',
        targetMode,
        actorId: actor.id || actor.name,
      });

      const entityLabel = targetMode === 'calon_konselor' ? 'Calon Konselor' : 'Formulir Klien';
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'GFORM_SYNC',
        entityLabel,
        `Sinkronisasi Privat Google API (${sourceType === 'forms' ? 'Forms API' : 'Sheets API'}): ${result.records.length} data baru diimpor (${result.skippedCount} duplikat dilewati)`
      );

      res.json({
        success: true,
        message: `Berhasil menyinkronkan ${result.records.length} data baru (${result.skippedCount} data duplikat dilewati).`,
        pulledCount: result.records.length,
        skippedCount: result.skippedCount,
        totalFetched: result.totalFetched,
        records: result.records,
      });
    } catch (err: any) {
      const msg = String(err?.message || 'Gagal menyinkronkan Google Form privat.');
      const status = msg.includes('401') ? 401 : msg.includes('403') ? 403 : 400;
      return res.status(status).json({
        success: false,
        error: msg,
      });
    }
  });

  app.post('/api/boas/formulir-klien/sync-gform', handleGFormSync);
  app.post('/api/boas/daftar-klien/sync-gform', handleGFormSync);
  app.post('/api/boas/calon-konselor/sync-gform', handleGFormSync);
  app.post('/api/boas/gform-sync', handleGFormSync);
  app.post('/api/boas/sync-gform', handleGFormSync);

  // ===================== RUTH ENDPOINTS =====================

  // 1. Data Pengasuh
  app.get(
    '/api/ruth/pengasuh',
    asyncHandler(async (_req, res) => {
      res.json({ success: true, data: await db.getDataPengasuh() });
    })
  );

  app.post(
    '/api/ruth/pengasuh',
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const newPengasuh = pickFields<any>(raw, DATA_PENGASUH_FIELDS);
      const id = generateSecureId('pgs');
      const now = new Date().toISOString();
      const itemWithoutHash = {
        ...newPengasuh,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        created_at: now,
        updated_at: now,
      };
      const item = {
        ...itemWithoutHash,
        data_hash: computeRecordHash(itemWithoutHash),
      };
      await db.saveDataPengasuh(item);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Pengasuh',
        `Menambahkan data pengasuh baru: ${item.nama} (${item.tipe})`,
        id
      );
      res.status(201).json({ success: true, data: item, ...item });
    })
  );

  app.put(
    '/api/ruth/pengasuh/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const existing = await db.getDataPengasuhById(id);
      if (!existing) return res.status(404).json({ error: 'Pengasuh tidak ditemukan' });

      const now = new Date().toISOString();
      const rawUpdates = req.body.updates || req.body.item || req.body;
      const actor = await resolveActor(req);
      const payload = pickFields<any>(rawUpdates, DATA_PENGASUH_FIELDS);

      const updatedWithoutHash = {
        ...existing,
        ...payload,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        updated_at: now,
      };
      const updated = {
        ...updatedWithoutHash,
        data_hash: computeRecordHash(updatedWithoutHash),
      };
      await db.saveDataPengasuh(updated);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'UPDATE',
        'Pengasuh',
        `Memperbarui data pengasuh: ${updated.nama} (Status: ${updated.status})`,
        id
      );
      res.json({ success: true, data: updated, ...updated });
    })
  );

  app.delete(
    '/api/ruth/pengasuh/:id',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      await handleResourceDelete(
        res,
        actor,
        req.params.id,
        req.body,
        isRuthAdmin(actor),
        'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus data secara permanen.',
        (id) => db.deleteDataPengasuh(id),
        'Pengasuh',
        (p: any) => p.nama,
        (id, reason) => db.archiveRuthItem('Data Pengasuh', id, actor.name, actor.role, reason)
      );
    })
  );

  // 2. Data Bayi
  app.get(
    '/api/ruth/bayi',
    asyncHandler(async (_req, res) => {
      res.json({ success: true, data: await db.getDataBayi() });
    })
  );

  app.post(
    '/api/ruth/bayi',
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const newBayi = pickFields<any>(raw, DATA_BAYI_FIELDS);
      const id = generateSecureId('by');
      const now = new Date().toISOString();
      const itemWithoutHash = {
        ...newBayi,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        created_at: now,
        updated_at: now,
      };
      const item = {
        ...itemWithoutHash,
        data_hash: computeRecordHash(itemWithoutHash),
      };
      await db.saveDataBayi(item);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Data Bayi',
        `Mendaftarkan bayi baru masuk ke yayasan: ${item.nama}`,
        id
      );
      res.status(201).json({ success: true, data: item, ...item });
    })
  );

  app.put(
    '/api/ruth/bayi/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const existing = await db.getDataBayiById(id);
      if (!existing) return res.status(404).json({ error: 'Data bayi tidak ditemukan' });

      const now = new Date().toISOString();
      const rawUpdates = req.body.updates || req.body.item || req.body;
      const actor = await resolveActor(req);
      const payload = pickFields<any>(rawUpdates, DATA_BAYI_FIELDS);

      const updatedWithoutHash = {
        ...existing,
        ...payload,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        updated_at: now,
      };
      const updated = {
        ...updatedWithoutHash,
        data_hash: computeRecordHash(updatedWithoutHash),
      };
      await db.saveDataBayi(updated);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'UPDATE',
        'Data Bayi',
        `Memperbarui status bayi: ${updated.nama} (${updated.status})`,
        id
      );
      res.json({ success: true, data: updated, ...updated });
    })
  );

  app.delete(
    '/api/ruth/bayi/:id',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      await handleResourceDelete(
        res,
        actor,
        req.params.id,
        req.body,
        isRuthAdmin(actor),
        'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus data secara permanen.',
        (id) => db.deleteDataBayi(id),
        'Data Bayi',
        (b: any) => b.nama,
        (id, reason) => db.archiveRuthItem('Data Bayi', id, actor.name, actor.role, reason)
      );
    })
  );

  // 3. Jadwal Pengasuh
  app.get(
    '/api/ruth/jadwal',
    asyncHandler(async (_req, res) => {
      const jadwalList = await db.getJadwalPengasuh();
      res.json({
        success: true,
        data: jadwalList,
        retentionMeta: {
          cutoffDate: getOneMonthCutoffDateStr(),
          retentionMonths: 1,
        },
      });
    })
  );

  app.post(
    '/api/ruth/jadwal',
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const newJadwal = pickFields<any>(raw, JADWAL_PENGASUH_FIELDS);

      const caregiverName = newJadwal.nama_pengasuh || newJadwal.pengasuh;
      const targetDate = newJadwal.tanggal;
      const shiftStatus = String(newJadwal.status || 'Hadir').trim().toLowerCase();

      if (caregiverName && targetDate && shiftStatus !== 'cuti' && shiftStatus !== 'izin') {
        const allJadwal = await db.getJadwalPengasuh();
        const check = computeCaregiverWeeklyWorkDays(caregiverName, targetDate, allJadwal);
        if (!check.canScheduleOnTargetDate) {
          return res.status(400).json({
            success: false,
            error:
              check.validationReason ||
              `Pengasuh ${caregiverName} telah mencapai batas maksimal 5 hari kerja mengasuh minggu ini dan wajib libur 2 hari.`,
          });
        }
      }

      const id = generateSecureId('jdw');
      const now = new Date().toISOString();
      const itemWithoutHash = {
        ...newJadwal,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        created_at: now,
        updated_at: now,
      };
      const item = {
        ...itemWithoutHash,
        data_hash: computeRecordHash(itemWithoutHash),
      };
      await db.saveJadwalPengasuh(item);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Jadwal Pengasuh',
        `Menetapkan jadwal shift: ${item.pengasuh} (${item.jam_shift || item.shift})`,
        id
      );
      res.status(201).json({ success: true, data: item, ...item });
    })
  );

  app.put(
    '/api/ruth/jadwal/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const existing = await db.getJadwalPengasuhById(id);
      if (!existing) return res.status(404).json({ error: 'Jadwal tidak ditemukan' });

      const now = new Date().toISOString();
      const rawUpdates = req.body.updates || req.body.item || req.body;
      const actor = await resolveActor(req);
      const payload = pickFields<any>(rawUpdates, JADWAL_PENGASUH_FIELDS);

      const caregiverName = payload.nama_pengasuh || payload.pengasuh || existing.pengasuh || existing.nama_pengasuh;
      const targetDate = payload.tanggal || existing.tanggal;
      const shiftStatus = String(payload.status || existing.status || 'Hadir').trim().toLowerCase();

      if (caregiverName && targetDate && shiftStatus !== 'cuti' && shiftStatus !== 'izin') {
        const allJadwal = await db.getJadwalPengasuh();
        const check = computeCaregiverWeeklyWorkDays(caregiverName, targetDate, allJadwal, id);
        if (!check.canScheduleOnTargetDate) {
          return res.status(400).json({
            success: false,
            error:
              check.validationReason ||
              `Pengasuh ${caregiverName} telah mencapai batas maksimal 5 hari kerja mengasuh minggu ini dan wajib libur 2 hari.`,
          });
        }
      }

      const updatedWithoutHash = {
        ...existing,
        ...payload,
        id,
        edited_by: actor.id || actor.name,
        edited_at: now,
        updated_at: now,
      };
      const updated = {
        ...updatedWithoutHash,
        data_hash: computeRecordHash(updatedWithoutHash),
      };
      await db.saveJadwalPengasuh(updated);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'UPDATE',
        'Jadwal Pengasuh',
        `Perubahan jadwal tugas pengasuh: ${updated.pengasuh} (${updated.jam_shift || updated.shift})`,
        id
      );
      res.json({ success: true, data: updated, ...updated });
    })
  );

  app.delete(
    '/api/ruth/jadwal/:id',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      await handleResourceDelete(
        res,
        actor,
        req.params.id,
        req.body,
        isRuthAdmin(actor),
        'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus data secara permanen.',
        (id) => db.deleteJadwalPengasuh(id),
        'Jadwal Pengasuh',
        (j: any) => `${j.nama_pengasuh || j.pengasuh} (${j.tanggal})`,
        (id, reason) => db.archiveRuthItem('Jadwal Pengasuh', id, actor.name, actor.role, reason)
      );
    })
  );

  // ===================== ARSIP ENDPOINTS (BOAS & RUTH) =====================

  app.get(
    '/api/boas/arsip',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak melihat arsip BOAS.',
        });
      }
      const items = await db.getArsip('BOAS');
      res.json({ success: true, data: items, items });
    })
  );

  app.post(
    '/api/boas/arsip',
    asyncHandler(async (req, res) => {
      const { category, id, reason } = req.body;
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak mengarsipkan item secara langsung.',
        });
      }
      const archived = await db.archiveBoasItem(category, id, actor.name, actor.role, reason);
      if (!archived) return res.status(404).json({ error: 'Item tidak ditemukan untuk diarsipkan' });
      res.json({ success: true, data: archived });
    })
  );

  app.post(
    '/api/boas/arsip/bulk-restore',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak memulihkan data dari arsip BOAS.',
        });
      }
      const rawIds: string[] = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string').map((x: string) => x.trim()).filter(Boolean)
        : [];
      const ids: string[] = Array.from(new Set<string>(rawIds)).slice(0, 500);
      if (ids.length === 0) {
        return res.status(400).json({ success: false, error: 'Pilih minimal satu item arsip untuk dipulihkan.' });
      }
      let restoredCount = 0;
      for (const id of ids) {
        const ok = await db.restoreBoasItem(id, actor.name, actor.role);
        if (ok) restoredCount++;
      }
      res.json({ success: true, restoredCount, message: `${restoredCount} data berhasil dipulihkan dari arsip BOAS` });
    })
  );

  app.post(
    '/api/boas/arsip/bulk-delete',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus permanen item arsip BOAS.',
        });
      }
      const rawIds: string[] = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string').map((x: string) => x.trim()).filter(Boolean)
        : [];
      const ids: string[] = Array.from(new Set<string>(rawIds)).slice(0, 500);
      if (ids.length === 0) {
        return res.status(400).json({ success: false, error: 'Pilih minimal satu item arsip untuk dihapus permanen.' });
      }
      let deletedCount = 0;
      for (const id of ids) {
        const ok = await db.deleteBoasArchivedItem(id, actor.name, actor.role);
        if (ok) deletedCount++;
      }
      res.json({ success: true, deletedCount, message: `${deletedCount} berkas arsip BOAS dihapus permanen` });
    })
  );

  app.post(
    '/api/boas/arsip/:id/restore',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak memulihkan data dari arsip BOAS.',
        });
      }
      const success = await db.restoreBoasItem(id, actor.name, actor.role);
      if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
      res.json({ success: true, message: 'Data berhasil dipulihkan dari arsip BOAS' });
    })
  );

  app.delete(
    '/api/boas/arsip/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const actor = await resolveActor(req);
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus permanen item arsip BOAS.',
        });
      }
      const success = await db.deleteBoasArchivedItem(id, actor.name, actor.role);
      if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
      res.json({ success: true, deletedId: id });
    })
  );

  app.get(
    '/api/ruth/arsip',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin RUTH yang berhak melihat arsip RUTH.',
        });
      }
      const items = await db.getArsip('RUTH');
      res.json({ success: true, data: items, items });
    })
  );

  app.post(
    '/api/ruth/arsip',
    asyncHandler(async (req, res) => {
      const { category, id, reason } = req.body;
      const actor = await resolveActor(req);
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin RUTH yang berhak mengarsipkan item secara langsung.',
        });
      }
      const archived = await db.archiveRuthItem(category, id, actor.name, actor.role, reason);
      if (!archived) return res.status(404).json({ error: 'Item tidak ditemukan untuk diarsipkan' });
      res.json({ success: true, data: archived });
    })
  );

  app.post(
    '/api/ruth/arsip/bulk-restore',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin RUTH yang berhak memulihkan data dari arsip RUTH.',
        });
      }
      const rawIds: string[] = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string').map((x: string) => x.trim()).filter(Boolean)
        : [];
      const ids: string[] = Array.from(new Set<string>(rawIds)).slice(0, 500);
      if (ids.length === 0) {
        return res.status(400).json({ success: false, error: 'Pilih minimal satu item arsip untuk dipulihkan.' });
      }
      let restoredCount = 0;
      for (const id of ids) {
        const ok = await db.restoreRuthItem(id, actor.name, actor.role);
        if (ok) restoredCount++;
      }
      res.json({ success: true, restoredCount, message: `${restoredCount} data berhasil dipulihkan dari arsip RUTH` });
    })
  );

  app.post(
    '/api/ruth/arsip/bulk-delete',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus permanen item arsip RUTH.',
        });
      }
      const rawIds: string[] = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string').map((x: string) => x.trim()).filter(Boolean)
        : [];
      const ids: string[] = Array.from(new Set<string>(rawIds)).slice(0, 500);
      if (ids.length === 0) {
        return res.status(400).json({ success: false, error: 'Pilih minimal satu item arsip untuk dihapus permanen.' });
      }
      let deletedCount = 0;
      for (const id of ids) {
        const ok = await db.deleteRuthArchivedItem(id, actor.name, actor.role);
        if (ok) deletedCount++;
      }
      res.json({ success: true, deletedCount, message: `${deletedCount} berkas arsip RUTH dihapus permanen` });
    })
  );

  app.post(
    '/api/ruth/arsip/:id/restore',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const actor = await resolveActor(req);
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin RUTH yang berhak memulihkan data dari arsip RUTH.',
        });
      }
      const success = await db.restoreRuthItem(id, actor.name, actor.role);
      if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
      res.json({ success: true, message: 'Data berhasil dipulihkan dari arsip RUTH' });
    })
  );

  app.delete(
    '/api/ruth/arsip/:id',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const actor = await resolveActor(req);
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus permanen item arsip RUTH.',
        });
      }
      const success = await db.deleteRuthArchivedItem(id, actor.name, actor.role);
      if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
      res.json({ success: true, deletedId: id });
    })
  );

  // ===================== SECURITY & AUDIT ENDPOINTS =====================

  const getActorBackupScope = (actor: UserAccount): 'ALL' | 'BOAS' | 'RUTH' | null => {
    if (actor.role === 'admin') return 'ALL';
    if (actor.role === 'counselor_boas') return 'BOAS';
    if (actor.role === 'counselor_ruth') return 'RUTH';
    if (actor.permissions?.can_manage_backup) {
      return actor.mode === 'RUTH' ? 'RUTH' : 'BOAS';
    }
    return null;
  };

  app.get(
    '/api/security/audit-logs',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (actor.role !== 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Audit Trail eksklusif hanya dapat diakses oleh Head Admin.',
        });
      }
      res.json({ success: true, logs: await db.getAuditLogs() });
    })
  );

  app.post(
    '/api/security/audit-logs/bulk-delete',
    asyncHandler(async (_req, res) => {
      return res.status(403).json({
        success: false,
        error: 'Audit log bersifat immutable dan tidak dapat diubah atau dihapus (FR-4.1).',
      });
    })
  );

  app.delete('/api/security/audit-logs*', (_req, res) => {
    return res.status(403).json({
      success: false,
      error: 'Audit log bersifat immutable dan tidak dapat diubah atau dihapus (FR-4.1).',
    });
  });

  app.put('/api/security/audit-logs*', (_req, res) => {
    return res.status(403).json({
      success: false,
      error: 'Audit log bersifat immutable dan tidak dapat diubah atau dihapus (FR-4.1).',
    });
  });

  app.post(
    '/api/security/audit-export',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      if (actor.id === 'usr-guest') {
        return res.status(401).json({ success: false, error: 'Autentikasi diperlukan.' });
      }
      const { format, entityType, details, recordId } = req.body || {};
      const upperFormat = String(format || '').toUpperCase();
      if (!['PDF', 'CSV', 'JSON'].includes(upperFormat)) {
        return res.status(400).json({ success: false, error: 'Format ekspor harus PDF, CSV, atau JSON.' });
      }
      const safeEntity = String(entityType || 'Laporan Sistem').trim().slice(0, 80) || 'Laporan Sistem';
      const safeDetails =
        String(details || `Ekspor data ${safeEntity} dalam format ${upperFormat}`).trim().slice(0, 500);
      const safeRecordId = recordId ? String(recordId).trim().slice(0, 80) : undefined;
      const clientIp = req.ip || '127.0.0.1';
      await db.recordAuditLog(actor.name, actor.role, 'EXPORT', safeEntity, safeDetails, safeRecordId, clientIp);
      res.status(201).json({ success: true });
    })
  );

  app.get(
    '/api/security/backups',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      const actorScope = getActorBackupScope(actor);
      if (!actorScope) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Anda tidak memiliki izin melihat cadangan database.' });
      }
      res.json({ success: true, backups: await db.getBackupsMeta(actorScope) });
    })
  );

  const handleCreateBackup = asyncHandler(async (req, res) => {
    const actor = await resolveActor(req);
    const actorScope = getActorBackupScope(actor);
    if (!actorScope) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Anda tidak memiliki izin membuat cadangan database.' });
    }

    const { passphrase, scope: rawRequestedScope } = req.body || {};
    const effectivePassphrase = String(passphrase || '').trim() || String(process.env.BACKUP_PASSPHRASE || '').trim();
    if (effectivePassphrase.length < 8) {
      return res.status(400).json({
        success: false,
        error: 'Passphrase enkripsi backup wajib diisi minimal 8 karakter.',
      });
    }

    const requestedScope =
      rawRequestedScope === 'BOAS' || rawRequestedScope === 'RUTH' || rawRequestedScope === 'ALL'
        ? rawRequestedScope
        : undefined;

    if (actor.role !== 'admin' && requestedScope && requestedScope !== actorScope) {
      return res.status(403).json({
        success: false,
        error: `Akses Ditolak: Akun ${actorScope} hanya dapat membuat dan mengunduh cadangan database ${actorScope}. Hanya Head Admin yang dapat mengunduh gabungan BOAS & RUTH.`,
      });
    }

    const effectiveScope: 'ALL' | 'BOAS' | 'RUTH' =
      actor.role === 'admin' ? requestedScope || 'ALL' : actorScope;

    const { meta, packageData } = await db.createBackup(actor.name, effectivePassphrase, effectiveScope);
    await db.recordAuditLog(
      actor.name,
      actor.role,
      'BACKUP_CREATE',
      'Database Backup',
      `Encrypted Database Backup (${effectiveScope}) dibuat: ${meta.filename} (${meta.id})`
    );
    res.status(201).json({
      success: true,
      meta,
      packageData,
      backup: {
        meta,
        packageData,
        data_records_count: meta.records_count,
        filename: meta.filename,
      },
      ...meta,
    });
  });
  app.post('/api/security/backup', handleCreateBackup);
  app.post('/api/security/backups', handleCreateBackup);

  app.get(
    ['/api/security/backup/download', '/api/security/backups/:id/download'],
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      const actorScope = getActorBackupScope(actor);
      if (!actorScope) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Anda tidak memiliki izin mengunduh cadangan database.' });
      }
      const found = await db.getBackupById(req.params.id, actorScope);
      if (!found) {
        return res.status(404).json({
          success: false,
          error: `File cadangan backup ${actorScope === 'ALL' ? '' : actorScope + ' '}tidak ditemukan atau berada di luar wewenang akun Anda.`,
        });
      }
      const downloadPayload = {
        meta: found.meta,
        packageData: found.packageData,
      };
      const clientIp = req.ip || '127.0.0.1';
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'EXPORT',
        'Database Backup',
        `Unduh file cadangan backup JSON (${found.meta.scope || 'ALL'}): ${found.meta.filename}`,
        found.meta.id,
        clientIp
      );
      const safeDownloadName = path
        .basename(String(found.meta.filename || 'backup.json'))
        .replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
      res.send(JSON.stringify(downloadPayload, null, 2));
    })
  );

  const handleRestoreBackup = asyncHandler(async (req, res) => {
    const actor = await resolveActor(req);
    const actorScope = getActorBackupScope(actor);
    if (!actorScope) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Anda tidak memiliki izin memulihkan database.' });
    }
    const { passphrase, encryptedData, id: bodyId } = req.body || {};
    let id = req.params.id || bodyId || encryptedData;
    if (!id) {
      const backups = await db.getBackupsMeta(actorScope);
      id = backups[0]?.id || '';
    }
    try {
      if (!id) {
        return res.status(400).json({ success: false, error: 'Tidak ada data cadangan yang tersedia untuk dipulihkan.' });
      }
      const result = await db.restoreBackup(id, passphrase, actorScope);
      const backupIdentifier = typeof id === 'string' ? id : 'snapshot-upload';
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'BACKUP_RESTORE',
        'Database Backup',
        `Database (${result.scope}) berhasil di-restore dari backup ${backupIdentifier} (${result.recordsCount} records dipulihkan)`
      );
      res.json({ success: true, message: `Database (${result.scope}) berhasil dipulihkan (${result.recordsCount} rekaman data).`, result });
    } catch (err: any) {
      const status = String(err?.message || '').startsWith('Akses Ditolak') ? 403 : 400;
      res.status(status).json({ success: false, error: err.message || 'Gagal memulihkan database' });
    }
  });
  app.post('/api/security/restore', handleRestoreBackup);
  app.post('/api/security/backups/:id/restore', handleRestoreBackup);

  app.get(
    '/api/security/verify-integrity',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      const actorScope = getActorBackupScope(actor);
      if (!actorScope) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak.' });
      }
      const includeBoas = actorScope === 'ALL' || actorScope === 'BOAS';
      const includeRuth = actorScope === 'ALL' || actorScope === 'RUTH';

      const [
        penjadwalanKlien,
        calonKonselor,
        laporanSesiKonseling,
        formulirKlien,
        dataPengasuh,
        dataBayi,
        jadwalPengasuh,
        daftarKonselor,
      ] = await Promise.all([
        includeBoas ? db.getPenjadwalanKlien() : Promise.resolve([]),
        includeBoas ? db.getCalonKonselor() : Promise.resolve([]),
        includeBoas ? db.getLaporanSesiKonseling() : Promise.resolve([]),
        includeBoas ? db.getFormulirKlien() : Promise.resolve([]),
        includeRuth ? db.getDataPengasuh() : Promise.resolve([]),
        includeRuth ? db.getDataBayi() : Promise.resolve([]),
        includeRuth ? db.getJadwalPengasuh() : Promise.resolve([]),
        includeBoas ? db.getDaftarKonselor() : Promise.resolve([]),
      ]);

      const results = {
        penjadwalanKlien: penjadwalanKlien.map((k) => ({ id: k.id, nama: k.nama, valid: verifyRecordHash(k as any) })),
        calonKonselor: calonKonselor.map((c) => ({ id: c.id, nama: c.nama, valid: verifyRecordHash(c as any) })),
        laporanSesiKonseling: laporanSesiKonseling.map((r) => ({ id: r.id, inisial: r.inisial_klien, valid: verifyRecordHash(r as any) })),
        formulirKlien: formulirKlien.map((d) => ({ id: d.id, nama: d.nama_lengkap, valid: verifyRecordHash(d as any) })),
        dataPengasuh: dataPengasuh.map((p) => ({ id: p.id, nama: p.nama, valid: verifyRecordHash(p as any) })),
        dataBayi: dataBayi.map((b) => ({ id: b.id, nama: b.nama, valid: verifyRecordHash(b as any) })),
        jadwalPengasuh: jadwalPengasuh.map((j) => ({ id: j.id, pengasuh: j.pengasuh, valid: verifyRecordHash(j as any) })),
        daftarKonselor: daftarKonselor.map((k) => ({ id: k.id, nama: k.nama, valid: verifyRecordHash(k as any) })),
      };

      const allChecked = [
        ...results.penjadwalanKlien,
        ...results.calonKonselor,
        ...results.laporanSesiKonseling,
        ...results.formulirKlien,
        ...results.dataPengasuh,
        ...results.dataBayi,
        ...results.jadwalPengasuh,
        ...results.daftarKonselor,
      ];

      const totalValid = allChecked.filter((x) => x.valid).length;
      const isCompromised = totalValid !== allChecked.length;

      await db.recordAuditLog(
        actor.name,
        actor.role,
        'SECURITY_CHECK',
        'Database Backup',
        `Audit Integritas Data Kriptografis (${actorScope}): ${totalValid}/${allChecked.length} records verified SHA-256 HMAC.`
      );

      res.json({
        success: !isCompromised,
        scope: actorScope,
        timestamp: new Date().toISOString(),
        totalChecked: allChecked.length,
        totalValid,
        isCompromised,
        details: results,
      });
    })
  );

  // Global error handler
  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[EXPRESS ERROR]', err);
    res.status(500).json({
      success: false,
      error: process.env.NODE_ENV === 'production'
        ? 'Terjadi kesalahan internal pada server.'
        : err?.message || 'Terjadi kesalahan internal pada server.',
    });
  });

  app.all('/api/*', (req, res) => {
    res.status(404).json({ error: `API route ${req.method} ${req.path} not found` });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });

  // Periodic background auto-cleanup for RUTH schedules outdated >= 1 month
  const ruthCleanupInterval = setInterval(() => {
    void db.purgeOutdatedRuthJadwal().catch((err) => {
      console.error('[RUTH AUTO-CLEANUP ERROR]', err?.message || err);
    });
  }, 6 * 60 * 60 * 1000);
  ruthCleanupInterval.unref();

  const shutdown = async () => {
    clearInterval(ruthCleanupInterval);
    server.close();
    await db.close();
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('[SERVER STARTUP ERROR]', err);
  process.exit(1);
});
