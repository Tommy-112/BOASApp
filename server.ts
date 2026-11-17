import 'dotenv/config';
import crypto from 'node:crypto';
import { isIP } from 'node:net';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { db, PRESET_USERS } from './server/db.ts';
import { computeRecordHash, verifyRecordHash, createAuthToken, verifyAuthToken } from './server/crypto.ts';
import { DBDATAGRAM_RELATIONS, UserAccount, PasswordResetRequest } from './src/types.ts';
import { DBDATAGRAM_TABLES, generateSqlDdlSchema } from './src/schema/dbdiagram.ts';
import { computeCaregiverWeeklyWorkDays } from './src/utils/shiftCoverage.ts';

const asyncHandler =
  (fn: (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<any>) =>
  (req: express.Request, res: express.Response, next: express.NextFunction) =>
    Promise.resolve(fn(req, res, next)).catch(next);

async function startServer() {
  await db.init();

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
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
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

  const initialUsers = await db.getUsers();
  let currentUser = initialUsers[0] || PRESET_USERS[0];

  const generateSecureId = (prefix: string): string => {
    const rand = crypto.randomBytes(4).toString('hex');
    return `${prefix}-${Date.now()}-${rand}`;
  };

  // Resolve authenticated actor for the current request against PostgreSQL account table
  const resolveActor = async (req: express.Request): Promise<UserAccount> => {
    const authHeader = req.headers['authorization'] || (req.headers['x-auth-token'] as string);
    const rawToken = authHeader || req.body?.token;
    if (rawToken) {
      const token =
        typeof rawToken === 'string' && rawToken.startsWith('Bearer ')
          ? rawToken.slice(7)
          : String(rawToken);
      const verified = verifyAuthToken(token);
      if (verified && verified.id) {
        const realUser = await db.findUserById(verified.id);
        if (realUser) {
          const userTokenVer = realUser.token_version || 1;
          const tokenVer = verified.token_version || 1;
          if (tokenVer >= userTokenVer) {
            return realUser;
          }
        }
      }
    }

    if (process.env.NODE_ENV !== 'production') {
      const actorId = req.body?.actor?.id || (req.headers['x-user-id'] as string);
      if (actorId) {
        const realUser = await db.findUserById(actorId);
        if (realUser) return realUser;
      }

      const actorUsername = req.body?.actor?.username || (req.headers['x-user-username'] as string);
      if (actorUsername) {
        const realUser = await db.findUserByUsername(String(actorUsername));
        if (realUser) return realUser;
      }

      return currentUser;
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

  // ===================== AUTH ENDPOINTS =====================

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

      currentUser = matched;
      const safeUser = db.sanitizeUser(matched);
      const token = createAuthToken(safeUser);
      await db.recordAuditLog(
        matched.name,
        matched.role,
        'READ',
        'Audit Trail',
        `User login: ${matched.username} (${matched.role}, ${matched.mode})`
      );
      return res.json({
        success: true,
        user: safeUser,
        token,
      });
    })
  );

  app.get(
    '/api/auth/me',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      const availableUsers = await db.getSafeUsers();
      res.json({
        user: db.sanitizeUser(actor),
        availableUsers,
      });
    })
  );

  app.get(
    '/api/auth/users',
    asyncHandler(async (req, res) => {
      const users = await db.getSafeUsers();
      res.json({ users });
    })
  );

  app.post(
    '/api/auth/users',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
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

      const { username, name, password, role, mode, email, account_type } = req.body || {};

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

      const trimmedUser = String(username).trim();
      const existing = await db.findUserByUsername(trimmedUser);
      if (existing) {
        return res.status(400).json({ success: false, error: `Username "${trimmedUser}" sudah terdaftar.` });
      }

      const newUser: UserAccount = {
        id: `usr-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        username: trimmedUser,
        password: trimmedPass,
        name: String(name).trim(),
        role: role || 'counselor',
        account_type: account_type || (role === 'admin' ? 'admin' : 'counselor'),
        mode: mode === 'RUTH' ? 'RUTH' : 'BOAS',
        email: String(email || '').trim(),
        avatar: '',
        created_at: new Date().toISOString(),
      };

      const createdUser = await db.createUser(newUser);
      await db.recordAuditLog(
        actor.name || 'Admin',
        actor.role || 'admin',
        'CREATE',
        'Audit Trail',
        `Membuat akun pengguna baru: ${createdUser.username} (${createdUser.name}, Peran: ${createdUser.role}, Mode: ${createdUser.mode})`
      );

      res.json({
        success: true,
        user: createdUser,
        message: `Akun ${createdUser.username} berhasil dibuat untuk yayasan ${createdUser.mode}.`,
      });
    })
  );

  app.put(
    '/api/auth/users/:id/password',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const { newPassword } = req.body || {};
      const requestingUser = await resolveActor(req);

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

      if (targetUser.role === 'admin' && requestingUser.role !== 'admin' && !isSelf) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Head Admin yang berhak mereset password akun Head Admin.',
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

      if (targetUser.id === 'usr-lael' && role && role !== 'admin') {
        return res.status(400).json({
          success: false,
          error: 'Peran akun Head Admin utama sistem terproteksi dan tidak dapat diubah.',
        });
      }

      const updatedUser = await db.updateUser(id, {
        role,
        permissions,
        mode,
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

      if (id === 'usr-lael' || targetUser.role === 'admin') {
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

  app.post(
    '/api/auth/forgot-password',
    forgotPasswordRateLimiter,
    asyncHandler(async (req, res) => {
      const { username, email, catatan } = req.body || {};
      const inputVal = String(username || email || '').trim();

      if (!inputVal) {
        return res.status(400).json({ success: false, error: 'Harap masukkan username atau email Anda.' });
      }

      const users = await db.getUsers();
      const matchedUser = users.find(
        (u) =>
          u.username.toLowerCase() === inputVal.toLowerCase() ||
          (u.email && u.email.toLowerCase() === inputVal.toLowerCase())
      );

      const resetReq: PasswordResetRequest = {
        id: `rst-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        username: matchedUser ? matchedUser.username : inputVal,
        nama: matchedUser ? matchedUser.name : inputVal,
        email: matchedUser ? matchedUser.email : inputVal.includes('@') ? inputVal : '',
        mode: matchedUser ? matchedUser.mode : 'ALL',
        status: 'Menunggu Reset',
        catatan: catatan || 'Permintaan reset password diajukan dari halaman login.',
        created_at: new Date().toISOString(),
      };

      await db.createPasswordResetRequest(resetReq);
      await db.recordAuditLog(
        resetReq.username,
        'boas_counselor',
        'UPDATE',
        'Audit Trail',
        `Permintaan reset password diajukan untuk akun: ${resetReq.username} (${resetReq.mode}). Notifikasi dikirimkan ke Admin BOAS & Admin RUTH.`
      );

      res.json({
        success: true,
        message: `Permintaan reset password untuk "${resetReq.username}" telah terkirim. Admin BOAS dan Admin RUTH telah menerima notifikasi reset password.`,
        request: resetReq,
      });
    })
  );

  app.get(
    '/api/auth/password-reset-requests',
    asyncHandler(async (req, res) => {
      res.json({
        success: true,
        requests: await db.getPasswordResetRequests(),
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
        requestingUser.account_type === 'admin';
      if (!isAuthorizedAdmin) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Administrator yang berwenang untuk mereset password akun pengguna.',
        });
      }

      const adminName = resolvedBy || requestingUser.name || 'Admin';
      const requests = await db.getPasswordResetRequests();
      const reqItem = requests.find((r) => r.id === id);
      if (!reqItem) {
        return res.status(404).json({ success: false, error: 'Permintaan reset tidak ditemukan.' });
      }

      const targetUser = await db.findUserByUsername(reqItem.username);
      const isTargetHeadAdmin = targetUser?.role === 'admin' || reqItem.username.toLowerCase() === 'kaklael';

      if (isTargetHeadAdmin && requestingUser.role !== 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Head Admin yang berhak mereset password akun Head Admin.',
        });
      }

      const ok = await db.resolvePasswordResetRequest(id, requestingUser.id || adminName, newPassword);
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

  // Schema & Relational Database Architecture endpoint
  app.get('/api/schema/dbdiagram', (req, res) => {
    res.json({
      success: true,
      tables: DBDATAGRAM_TABLES,
      relations: DBDATAGRAM_RELATIONS,
      sql_ddl: generateSqlDdlSchema(),
    });
  });

  // ===================== RBAC MIDDLEWARE =====================

  app.use(
    '/api/boas',
    asyncHandler(async (req, res, next) => {
      const actor = await resolveActor(req);
      if (process.env.NODE_ENV === 'production' && actor.role === 'security_auditor') {
        return res.status(401).json({
          success: false,
          error: 'Autentikasi Diperlukan: Silakan login terlebih dahulu untuk mengakses data BOAS.',
        });
      }
      if (actor.role === 'counselor_ruth') {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Pengasuh RUTH tidak memiliki izin mengakses data konseling BOAS.',
        });
      }
      next();
    })
  );

  app.use(
    '/api/ruth',
    asyncHandler(async (req, res, next) => {
      const actor = await resolveActor(req);
      if (process.env.NODE_ENV === 'production' && actor.role === 'security_auditor') {
        return res.status(401).json({
          success: false,
          error: 'Autentikasi Diperlukan: Silakan login terlebih dahulu untuk mengakses data RUTH.',
        });
      }
      if (actor.role === 'counselor_boas') {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Counselor BOAS tidak memiliki izin mengakses data RUTH.',
        });
      }
      next();
    })
  );

  app.use(
    '/api/security',
    asyncHandler(async (req, res, next) => {
      const actor = await resolveActor(req);
      const hasSecurityAccess =
        actor.role === 'admin' ||
        actor.role === 'counselor_boas' ||
        actor.role === 'counselor_ruth' ||
        Boolean(actor.permissions?.can_view_audit_trail) ||
        Boolean(actor.permissions?.can_manage_backup);

      if (!hasSecurityAccess) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Administrator yang berhak mengakses Audit Trail dan Manajemen Keamanan.',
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
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'READ',
        'Penjadwalan Klien',
        'Mengakses daftar ringkasan penjadwalan klien dan status triase'
      );
      res.json({ success: true, data: synced });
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
        actor.role === 'counselor' ||
        actor.username?.toLowerCase() === 'kakeriska';
      if (isCounselor || (actor.role !== 'admin' && actor.role !== 'counselor_boas')) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Hanya Admin yang memiliki wewenang untuk membuat jadwal temu konseling untuk konselor.',
        });
      }

      const { item: _i, actor: _a, ...newKlien } = raw;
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
          id: `fld-${Date.now()}`,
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
      const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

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
          id: `fld-${Date.now()}`,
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
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'READ',
        'Calon Konselor',
        'Melihat daftar data calon konselor dan status seleksi'
      );
      res.json({ success: true, data: await db.getCalonKonselor() });
    })
  );

  app.post(
    '/api/boas/calon-konselor',
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const { item: _i, actor: _a, ...newCalon } = raw;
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
      res.status(201).json({ success: true, data: item, ...item });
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
      const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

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

      if (updated.status_seleksi === 'Lolos Seleksi') {
        const daftarKonselor = await db.getDaftarKonselor();
        const alreadyIn = daftarKonselor.some(
          (k) => k.asal_calon_id === id || k.nama.toLowerCase() === updated.nama.toLowerCase()
        );
        if (!alreadyIn) {
          const konselorItemWithoutHash = {
            id: `dk-${Date.now()}`,
            nama: updated.nama,
            kelamin: updated.kelamin,
            tempat_tgl_lahir: updated.tempat_tgl_lahir,
            no_wa: updated.no_wa,
            email: updated.email,
            alamat: updated.alamat,
            posisi: updated.posisi || 'Konselor BOAS',
            status_aktif: 'Aktif' as const,
            asal_calon_id: id,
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
        }
      }

      res.json({ success: true, data: updated, ...updated });
    })
  );

  app.delete(
    '/api/boas/calon-konselor/:id',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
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
      const { item: _i, actor: _a, ...newKonselor } = raw;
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
      const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

      if (!existing && payload.nama) {
        const clean = (s: string) => s.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
        const targetClean = clean(payload.nama);
        existing = allKonselor.find(
          (k) => clean(k.nama) === targetClean || clean(k.nama).includes(targetClean) || targetClean.includes(clean(k.nama))
        );
      }

      if (!existing) {
        const newWithoutHash = {
          ...payload,
          id: id.startsWith('temp-') ? `dk-${Date.now()}` : id,
          nama: payload.nama || 'Konselor BOAS',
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
  app.get(
    '/api/boas/folders-klien',
    asyncHandler(async (req, res) => {
      res.json({ success: true, data: await db.getFoldersKlien() });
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
      const { item: _i, actor: _a, ...newFolder } = raw;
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
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'READ',
        'Laporan Sesi Konseling',
        'Membuka rekam medis laporan sesi konseling (PHI Protected)'
      );
      res.json({ success: true, data: await db.getLaporanSesiKonseling() });
    })
  );

  app.post(
    ['/api/boas/laporan-sesi-konseling', '/api/boas/riwayat-konselor'],
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const { item: _i, actor: _a, ...newLaporan } = raw;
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
      const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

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
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'READ',
        'Formulir Klien',
        'Melihat arsip formulir klien dan informed consent'
      );
      res.json({ success: true, data: await db.getFormulirKlien() });
    })
  );

  app.post(
    ['/api/boas/formulir-klien', '/api/boas/daftar-klien'],
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const { item: _i, actor: _a, ...newFormulir } = raw;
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
      const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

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
    const pulledRecords = await db.pullGoogleFormsResponses();
    await db.recordAuditLog(
      actor.name,
      actor.role,
      'GFORM_SYNC',
      'Formulir Klien',
      `Tarik Data GForm Berhasil: Menarik ${pulledRecords.length} respons baru secara otomatis dengan hashing instan`
    );
    res.json({
      success: true,
      message: `Berhasil menarik ${pulledRecords.length} data formulir Google Form klien`,
      pulledCount: pulledRecords.length,
      records: pulledRecords,
    });
  });

  app.post('/api/boas/formulir-klien/sync-gform', handleGFormSync);
  app.post('/api/boas/daftar-klien/sync-gform', handleGFormSync);
  app.post('/api/boas/gform-sync', handleGFormSync);
  app.post('/api/boas/sync-gform', handleGFormSync);

  // ===================== RUTH ENDPOINTS =====================

  // 1. Data Pengasuh
  app.get(
    '/api/ruth/pengasuh',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'READ',
        'Pengasuh',
        'Melihat daftar data pengasuh dan status aktifitas'
      );
      res.json({ success: true, data: await db.getDataPengasuh() });
    })
  );

  app.post(
    '/api/ruth/pengasuh',
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const { item: _i, actor: _a, ...newPengasuh } = raw;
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
      const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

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
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'READ',
        'Data Bayi',
        'Melihat daftar catatan bayi asuhan RUTH'
      );
      res.json({ success: true, data: await db.getDataBayi() });
    })
  );

  app.post(
    '/api/ruth/bayi',
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const { item: _i, actor: _a, ...newBayi } = raw;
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
      const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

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
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'READ',
        'Jadwal Pengasuh',
        'Melihat jadwal shift tugas pengasuh dan alokasi bayi'
      );
      res.json({ success: true, data: await db.getJadwalPengasuh() });
    })
  );

  app.post(
    '/api/ruth/jadwal',
    asyncHandler(async (req, res) => {
      const raw = req.body.item || req.body;
      const actor = await resolveActor(req);
      const { item: _i, actor: _a, ...newJadwal } = raw;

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
      const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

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
      await db.recordAuditLog(actor.name, actor.role, 'READ', 'Arsip BOAS', 'Melihat rekam arsip berkas klinis BOAS');
      const items = await db.getArsip('BOAS');
      res.json({ success: true, data: items, items });
    })
  );

  app.post(
    '/api/boas/arsip',
    asyncHandler(async (req, res) => {
      const { category, id, reason } = req.body;
      const actor = await resolveActor(req);
      const archived = await db.archiveBoasItem(category, id, actor.name, actor.role, reason);
      if (!archived) return res.status(404).json({ error: 'Item tidak ditemukan untuk diarsipkan' });
      res.json({ success: true, data: archived });
    })
  );

  app.post(
    '/api/boas/arsip/:id/restore',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const actor = await resolveActor(req);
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
      const success = await db.deleteBoasArchivedItem(id, actor.name, actor.role);
      if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
      res.json({ success: true, deletedId: id });
    })
  );

  app.get(
    '/api/ruth/arsip',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      await db.recordAuditLog(actor.name, actor.role, 'READ', 'Arsip RUTH', 'Melihat rekam arsip RUTH');
      const items = await db.getArsip('RUTH');
      res.json({ success: true, data: items, items });
    })
  );

  app.post(
    '/api/ruth/arsip',
    asyncHandler(async (req, res) => {
      const { category, id, reason } = req.body;
      const actor = await resolveActor(req);
      const archived = await db.archiveRuthItem(category, id, actor.name, actor.role, reason);
      if (!archived) return res.status(404).json({ error: 'Item tidak ditemukan untuk diarsipkan' });
      res.json({ success: true, data: archived });
    })
  );

  app.post(
    '/api/ruth/arsip/:id/restore',
    asyncHandler(async (req, res) => {
      const { id } = req.params;
      const actor = await resolveActor(req);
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
      const success = await db.deleteRuthArchivedItem(id, actor.name, actor.role);
      if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
      res.json({ success: true, deletedId: id });
    })
  );

  // ===================== SECURITY & AUDIT ENDPOINTS =====================

  app.get(
    '/api/security/audit-logs',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
      const hasAccess = actor.role === 'admin' || Boolean(actor.permissions?.can_view_audit_trail);
      if (!hasAccess) {
        return res.status(403).json({
          success: false,
          error: 'Akses Ditolak: Memerlukan izin Audit Trail dari Head Admin.',
        });
      }
      res.json({ success: true, logs: await db.getAuditLogs() });
    })
  );

  app.get(
    '/api/security/backups',
    asyncHandler(async (req, res) => {
      res.json({ success: true, backups: await db.getBackupsMeta() });
    })
  );

  const handleCreateBackup = asyncHandler(async (req, res) => {
    const actor = await resolveActor(req);
    const { passphrase } = req.body || {};
    const { meta, packageData } = await db.createBackup(actor.name, passphrase);
    await db.recordAuditLog(
      actor.name,
      actor.role,
      'BACKUP_CREATE',
      'Database Backup',
      `Encrypted Database Backup dibuat: ${meta.filename} (${meta.id})`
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
      const found = await db.getBackupById(req.params.id);
      if (!found) {
        return res.status(404).json({ success: false, error: 'File cadangan backup tidak ditemukan.' });
      }
      const downloadPayload = {
        meta: found.meta,
        packageData: found.packageData,
      };
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${found.meta.filename}"`);
      res.send(JSON.stringify(downloadPayload, null, 2));
    })
  );

  const handleRestoreBackup = asyncHandler(async (req, res) => {
    const { passphrase, encryptedData, id: bodyId } = req.body || {};
    let id = req.params.id || bodyId || encryptedData;
    if (!id) {
      const backups = await db.getBackupsMeta();
      id = backups[0]?.id || '';
    }
    const actor = await resolveActor(req);
    try {
      if (!id) {
        return res.status(400).json({ success: false, error: 'Tidak ada data cadangan yang tersedia untuk dipulihkan.' });
      }
      const result = await db.restoreBackup(id, passphrase);
      const backupIdentifier = typeof id === 'string' ? id : 'snapshot-upload';
      await db.recordAuditLog(
        actor.name,
        actor.role,
        'BACKUP_RESTORE',
        'Database Backup',
        `Database berhasil di-restore dari backup ${backupIdentifier} (${result.recordsCount} records dipulihkan)`
      );
      res.json({ success: true, message: `Database berhasil dipulihkan (${result.recordsCount} rekaman data).`, result });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message || 'Gagal memulihkan database' });
    }
  });
  app.post('/api/security/restore', handleRestoreBackup);
  app.post('/api/security/backups/:id/restore', handleRestoreBackup);

  app.get(
    '/api/security/verify-integrity',
    asyncHandler(async (req, res) => {
      const actor = await resolveActor(req);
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
        db.getPenjadwalanKlien(),
        db.getCalonKonselor(),
        db.getLaporanSesiKonseling(),
        db.getFormulirKlien(),
        db.getDataPengasuh(),
        db.getDataBayi(),
        db.getJadwalPengasuh(),
        db.getDaftarKonselor(),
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
        'READ',
        'Database Backup',
        `Audit Integritas Data Kriptografis: ${totalValid}/${allChecked.length} records verified SHA-256 HMAC.`
      );

      res.json({
        success: !isCompromised,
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
      error: err?.message || 'Terjadi kesalahan internal pada server.',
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

  const shutdown = async () => {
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
