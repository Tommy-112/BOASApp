import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { db, PRESET_USERS } from './server/db.ts';
import { computeRecordHash, verifyRecordHash, createAuthToken, verifyAuthToken, generateSecureId } from './server/crypto.ts';
import { UserRole, DBDATAGRAM_RELATIONS, UserAccount, PasswordResetRequest } from './src/types.ts';
import { DBDATAGRAM_TABLES, generateSqlDdlSchema } from './src/schema/dbdiagram.ts';
import { computeCaregiverWeeklyWorkDays } from './src/utils/shiftCoverage.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Defensive HTTP security headers
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  // Configure CORS with explicit origin validation to prevent arbitrary external website data exfiltration
  const allowedOriginsList = process.env.ALLOWED_ORIGINS 
    ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
    : null;

  app.use(cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, same-origin browser requests)
      if (!origin) return callback(null, true);
      if (allowedOriginsList) {
        if (allowedOriginsList.includes(origin) || allowedOriginsList.includes('*')) {
          return callback(null, true);
        }
        return callback(new Error('Origin CORS tidak diizinkan'));
      }
      // Allow localhost, internal dev servers, Cloud Run, and Cloudflare Pages
      const isTrustedOrigin = 
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
        origin.endsWith('.run.app') ||
        origin.endsWith('.pages.dev');
      if (isTrustedOrigin) {
        return callback(null, true);
      }
      // In development mode, allow the origin
      if (process.env.NODE_ENV !== 'production') {
        return callback(null, true);
      }
      return callback(new Error('Origin tidak diizinkan oleh kebijakan CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-auth-token', 'Accept'],
  }));

  // 7. Increase body limit to 20MB to prevent crashes on large encrypted backup restores and photo archives
  app.use(express.json({ limit: '20mb' }));
  app.use(express.urlencoded({ extended: true, limit: '20mb' }));

  // Normalize and sanitize any nested items in DatabaseStore on startup
  const sanitizeStore = (list: any[]) => {
    return list.map((entry) => {
      if (entry && entry.item && typeof entry.item === 'object') {
        const inner = entry.item;
        return {
          ...entry,
          ...inner,
          id: entry.id || inner.id || generateSecureId('item'),
          created_at: entry.created_at || inner.created_at || new Date().toISOString(),
          updated_at: entry.updated_at || inner.updated_at || new Date().toISOString(),
          data_hash: entry.data_hash || computeRecordHash(inner),
        };
      }
      return entry;
    });
  };

  db.penjadwalanKlien = sanitizeStore(db.penjadwalanKlien);
  db.calonKonselor = sanitizeStore(db.calonKonselor);
  db.daftarKonselor = sanitizeStore(db.daftarKonselor);
  db.laporanSesiKonseling = sanitizeStore(db.laporanSesiKonseling);
  db.formulirKlien = sanitizeStore(db.formulirKlien);
  db.arsipBoas = sanitizeStore(db.arsipBoas);
  db.dataPengasuh = sanitizeStore(db.dataPengasuh);
  db.dataBayi = sanitizeStore(db.dataBayi);
  db.jadwalPengasuh = sanitizeStore(db.jadwalPengasuh);
  db.arsipRuth = sanitizeStore(db.arsipRuth);

  // 1 & 2. STRICT AUTHENTICATION: Cryptographic token verification ONLY.
  // Rejects client header/body impersonation (x-user-id / actor.id spoofing).
  // Returns null if unauthenticated or invalid token (no head admin fallback!).
  const resolveActor = (req: express.Request): UserAccount | null => {
    let token: string | null = null;
    const authHeader = req.headers['authorization'] || (req.headers['x-auth-token'] as string);
    if (authHeader) {
      token = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7)
        : String(authHeader);
    } else if (req.headers.cookie) {
      const match = req.headers.cookie.match(/(?:^|;\s*)boas_auth_token=([^;]+)/);
      if (match) {
        token = decodeURIComponent(match[1].trim());
      }
    }

    if (!token) return null;

    const verified = verifyAuthToken(token);
    if (verified && verified.id) {
      const realUser = db.getUsers().find((u) => u.id === verified.id);
      if (realUser) {
        // Enforce token revocation if user password changed or token_version was incremented
        if (verified.token_version !== undefined && verified.token_version !== (realUser.token_version || 1)) {
          return null;
        }
        return realUser;
      }
    }

    return null;
  };

  // Helper to extract actor details for audit logs
  const getActorInfo = (req: express.Request): { name: string; role: UserRole } => {
    const actor = resolveActor(req);
    return {
      name: actor?.name || 'Administrator',
      role: (actor?.role || 'admin') as UserRole,
    };
  };

  // Middleware: Require valid authenticated token
  const requireAuth = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const actor = resolveActor(req);
    if (!actor) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Sesi tidak valid atau token autentikasi tidak ditemukan. Silakan login.',
      });
    }
    (req as any).user = actor;
    next();
  };

  // Middleware: Require Head Admin role
  const isHeadAdmin = (user: UserAccount | null | undefined): boolean => {
    return Boolean(user && user.role === 'admin');
  };

  const requireHeadAdmin = (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const actor = resolveActor(req);
    if (!actor) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Autentikasi token diperlukan.',
      });
    }
    if (!isHeadAdmin(actor)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Hanya Head Admin yang berhak melakukan tindakan administratif ini.',
      });
    }
    (req as any).user = actor;
    next();
  };

  // In-memory brute force protection tracking (IP + Username)
  const loginAttemptsStore = new Map<string, { count: number; lockedUntil: number }>();
  const MAX_LOGIN_ATTEMPTS = 5;
  const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes lockout

  const forgotPasswordLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: 'Peringatan Keamanan: Terlalu banyak permintaan reset password. Silakan coba lagi setelah 15 menit.',
      });
    },
  });

  // Auth Endpoints: Login with active brute-force protection and progressive warnings
  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body || {};
    const trimmedUser = String(username || '').trim();
    const trimmedPass = String(password || '');

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const attemptKey = `${clientIp}:${trimmedUser.toLowerCase()}`;
    const now = Date.now();

    // Prevent memory leaks: prune expired entries when store grows
    if (loginAttemptsStore.size > 200) {
      for (const [key, val] of loginAttemptsStore.entries()) {
        if (val.lockedUntil <= now) {
          loginAttemptsStore.delete(key);
        }
      }
    }

    const attemptData = loginAttemptsStore.get(attemptKey);

    // Check if account/IP is currently locked
    if (attemptData && attemptData.lockedUntil > now) {
      const remainingMinutes = Math.ceil((attemptData.lockedUntil - now) / 60000);
      return res.status(429).json({
        success: false,
        error: `Peringatan Keamanan: Akun dikunci sementara karena terlalu banyak percobaan login yang gagal. Silakan tunggu ${remainingMinutes} menit lagi sebelum mencoba kembali.`,
        locked: true,
        retryAfterMinutes: remainingMinutes,
      });
    }

    const matched = db.verifyUserCredentials(trimmedUser, trimmedPass);

    if (!matched) {
      const currentAttempts = (attemptData && attemptData.lockedUntil <= now ? 0 : attemptData?.count || 0) + 1;
      const remaining = Math.max(0, MAX_LOGIN_ATTEMPTS - currentAttempts);

      if (currentAttempts >= MAX_LOGIN_ATTEMPTS) {
        loginAttemptsStore.set(attemptKey, { count: currentAttempts, lockedUntil: now + LOCKOUT_DURATION_MS });
        db.recordAuditLog(
          trimmedUser || 'Unknown',
          'counselor',
          'UPDATE',
          'Audit Trail',
          `Peringatan Keamanan: Percobaan login gagal mencapai batas maksimal (5 kali) dari IP ${clientIp}. Akun dikunci 15 menit.`
        );
        return res.status(429).json({
          success: false,
          error: 'Peringatan Keamanan: Terlalu banyak percobaan login yang gagal. Akun dikunci sementara demi keamanan. Silakan tunggu 15 menit sebelum mencoba kembali.',
          locked: true,
          retryAfterMinutes: 15,
        });
      } else {
        loginAttemptsStore.set(attemptKey, { count: currentAttempts, lockedUntil: 0 });
        return res.status(401).json({
          success: false,
          error: `Username atau password salah. Peringatan: Sisa ${remaining} percobaan sebelum akun dikunci sementara.`,
          remainingAttempts: remaining,
        });
      }
    }

    // Success: clear failed attempts
    loginAttemptsStore.delete(attemptKey);

    const safeUser = db.sanitizeUser(matched);
    const token = createAuthToken(safeUser);
    res.cookie('boas_auth_token', token, {
      path: '/',
      sameSite: 'lax',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
    });
    db.recordAuditLog(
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
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const actor = (req as any).user as UserAccount;
    res.json({
      user: db.sanitizeUser(actor),
      availableUsers: db.getSafeUsers(),
    });
  });

  app.get('/api/auth/users', requireAuth, (req, res) => {
    res.json({
      users: db.getSafeUsers(),
    });
  });

  // Create new user account (BOAS or RUTH) - accessible by authorized admins
  app.post('/api/auth/users', requireAuth, (req, res) => {
    const actor = (req as any).user as UserAccount;
    const isAllowedToCreate = actor.role === 'admin' || actor.role === 'counselor_boas' || actor.role === 'counselor_ruth' || actor.permissions?.can_create_account;
    if (!isAllowedToCreate) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Anda tidak memiliki izin untuk membuat akun baru.' });
    }

    const { username, name, password, role, mode, email, account_type } = req.body || {};
    
    const trimmedUser = String(username || '').trim();
    const cleanPassword = String(password || '');

    if (!trimmedUser || !cleanPassword || !name) {
      return res.status(400).json({ success: false, error: 'Username, Nama, dan Password wajib diisi.' });
    }

    if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(trimmedUser)) {
      return res.status(400).json({
        success: false,
        error: 'Format Username tidak valid: Gunakan 3-30 karakter (huruf, angka, titik, underscore, atau tanda hubung).',
      });
    }

    if (cleanPassword.length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Password tidak aman: Password akun baru minimal harus 6 karakter.',
      });
    }

    // Security: Prevent privilege escalation
    if (role === 'admin' && actor.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Hanya Head Admin yang berhak membuat akun dengan peran Head Admin.',
      });
    }

    if (db.getUsers().some((u) => u.username.toLowerCase() === trimmedUser.toLowerCase())) {
      return res.status(400).json({ success: false, error: `Username "${trimmedUser}" sudah terdaftar.` });
    }

    const newUser: UserAccount = {
      id: generateSecureId('usr'),
      username: trimmedUser,
      password: String(password),
      name: String(name).trim(),
      role: role || 'counselor',
      account_type: account_type || (role === 'admin' ? 'admin' : 'counselor'),
      mode: mode === 'RUTH' ? 'RUTH' : 'BOAS',
      email: String(email || '').trim(),
      avatar: '',
      created_at: new Date().toISOString(),
    };

    const createdUser = db.createUser(newUser);
    db.recordAuditLog(
      actor.name || 'Admin',
      actor.role || 'admin',
      'CREATE',
      'Audit Trail',
      `Membuat akun pengguna baru: ${newUser.username} (${newUser.name}, Peran: ${newUser.role}, Mode: ${newUser.mode})`
    );

    res.json({
      success: true,
      user: db.sanitizeUser(createdUser),
      message: `Akun ${newUser.username} berhasil dibuat untuk yayasan ${newUser.mode}.`,
    });
  });

  // Update user password
  app.put('/api/auth/users/:id/password', requireAuth, (req, res) => {
    const { id } = req.params;
    const { newPassword } = req.body || {};
    const requestingUser = (req as any).user as UserAccount;

    const isAllowedToReset = requestingUser.role === 'admin' || requestingUser.role === 'counselor_boas' || requestingUser.role === 'counselor_ruth' || requestingUser.permissions?.can_reset_password;
    if (!isAllowedToReset) {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Anda tidak memiliki hak akses untuk mereset password pengguna.',
      });
    }

    const targetUser = db.getUsers().find((u) => u.id === id);
    if (!targetUser) {
      return res.status(404).json({ success: false, error: 'Pengguna tidak ditemukan.' });
    }

    // Normal admin for BOAS (Kak Grace) and RUTH (Kak Conny) cannot reset password of Head Admin
    if (targetUser.role === 'admin' && requestingUser.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Hanya Head Admin yang berhak mereset password akun Head Admin.',
      });
    }

    if (!newPassword || newPassword.length < 4) {
      return res.status(400).json({ success: false, error: 'Password baru minimal 4 karakter.' });
    }
    const success = db.updateUserPassword(id, newPassword);
    if (!success) {
      return res.status(404).json({ success: false, error: 'Pengguna tidak ditemukan.' });
    }
    db.recordAuditLog(
      requestingUser.name || 'Admin',
      requestingUser.role || 'admin',
      'UPDATE',
      'Audit Trail',
      `Admin ${requestingUser.name} mereset password akun ${targetUser.username} (${targetUser.name})`
    );
    res.json({ success: true, message: 'Password pengguna berhasil diperbarui.' });
  });

  // Update user role and granular permissions (Head Admin only)
  app.put('/api/auth/users/:id', requireHeadAdmin, (req, res) => {
    const { id } = req.params;
    const { role, permissions, mode, name, email, account_type } = req.body || {};
    const requestingUser = (req as any).user as UserAccount;

    const targetUser = db.getUsers().find((u) => u.id === id);
    if (!targetUser) {
      return res.status(404).json({ success: false, error: 'Pengguna tidak ditemukan.' });
    }

    if (targetUser.id === 'usr-lael' && role && role !== 'admin') {
      return res.status(400).json({
        success: false,
        error: 'Peran akun Head Admin utama sistem terproteksi dan tidak dapat diubah.',
      });
    }

    const updatedUser = db.updateUser(id, {
      role,
      permissions,
      mode,
      name,
      email,
      account_type,
    });

    db.recordAuditLog(
      requestingUser.name || 'Head Admin',
      requestingUser.role || 'admin',
      'UPDATE',
      'Audit Trail',
      `Head Admin ${requestingUser.name} memperbarui peran dan hak akses akun ${targetUser.username} (${targetUser.name})`
    );

    res.json({
      success: true,
      user: updatedUser,
      users: db.getSafeUsers(),
      message: `Hak akses untuk ${targetUser.name} (@${targetUser.username}) berhasil diperbarui.`,
    });
  });

  // Delete user (Head Admin can delete normal admins and staff, root Head Admin is protected)
  app.delete('/api/auth/users/:id', requireAuth, (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user as UserAccount;

    const targetUser = db.getUsers().find((u) => u.id === id);
    if (!targetUser) {
      return res.status(404).json({ success: false, error: 'Pengguna tidak ditemukan.' });
    }

    // Root Head Admin or self cannot be deleted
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

    // Ensure actor has deletion permissions
    const isAllowedToDelete =
      actor.role === 'admin' || Boolean(actor.permissions?.can_delete_account);
    if (!isAllowedToDelete) {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Anda tidak memiliki wewenang untuk menghapus akun pengguna.',
      });
    }

    const isNormalAdmin =
      targetUser.role === 'counselor_boas' ||
      targetUser.role === 'counselor_ruth' ||
      targetUser.account_type === 'admin';

    // Only Head Admin can delete normal admins (Admin BOAS and Admin RUTH)
    if (isNormalAdmin && actor.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Hanya Head Admin yang memiliki wewenang untuk menghapus akun Admin normal (Admin BOAS & Admin RUTH).',
      });
    }

    const success = db.deleteUser(id);
    if (!success) {
      return res.status(404).json({ success: false, error: 'Pengguna tidak ditemukan.' });
    }

    db.recordAuditLog(
      actor.name || 'Head Admin',
      actor.role || 'admin',
      'DELETE',
      'Audit Trail',
      `Menghapus akun ${isNormalAdmin ? (targetUser.role === 'counselor_boas' ? 'Admin BOAS' : 'Admin RUTH') : 'pengguna'}: ${targetUser.username} (${targetUser.name})`
    );

    res.json({ success: true, message: `Akun ${targetUser.username} berhasil dihapus.` });
  });

  // Forgot password request from login screen (unauthenticated) - rate limited and enumeration protected
  app.post('/api/auth/forgot-password', forgotPasswordLimiter, (req, res) => {
    const { username, email, catatan } = req.body || {};
    const inputVal = String(username || email || '').trim();

    if (!inputVal) {
      return res.status(400).json({ success: false, error: 'Harap masukkan username atau email Anda.' });
    }

    const matchedUser = db.getUsers().find(
      (u) =>
        u.username.toLowerCase() === inputVal.toLowerCase() ||
        (u.email && u.email.toLowerCase() === inputVal.toLowerCase())
    );

    if (matchedUser) {
      const resetReq: PasswordResetRequest = {
        id: generateSecureId('rst'),
        username: matchedUser.username,
        nama: matchedUser.name,
        email: matchedUser.email || (inputVal.includes('@') ? inputVal : ''),
        mode: matchedUser.mode,
        status: 'Menunggu Reset',
        catatan: catatan || 'Permintaan reset password diajukan dari halaman login.',
        created_at: new Date().toISOString(),
      };

      db.createPasswordResetRequest(resetReq);
      db.recordAuditLog(
        resetReq.username,
        'counselor',
        'UPDATE',
        'Audit Trail',
        `Permintaan reset password diajukan untuk akun: ${resetReq.username} (${resetReq.mode}). Notifikasi diteruskan ke Administrator yayasan.`
      );
    } else {
      // Record audit log of lookup on unregistered identifier for security monitoring
      db.recordAuditLog(
        inputVal.slice(0, 50),
        'counselor',
        'READ',
        'Audit Trail',
        `Percobaan pengajuan reset password untuk username/email tidak terdaftar: "${inputVal.slice(0, 50)}"`
      );
    }

    // Always respond with a generic success message without leaking account existence or user object
    res.json({
      success: true,
      message: `Permintaan reset password untuk "${inputVal}" telah diproses. Notifikasi telah diteruskan kepada Administrator sistem.`,
    });
  });

  // List password reset requests (sanitized to prevent credential exposure)
  app.get('/api/auth/password-reset-requests', requireAuth, (req, res) => {
    const sanitizedRequests = db.getPasswordResetRequests().map((r) => {
      const { new_password: _np, ...safeReq } = r as any;
      return safeReq;
    });
    res.json({
      success: true,
      requests: sanitizedRequests,
    });
  });

  // 4. Resolve password reset request (set new password) - Restricted to authorized administrators only
  app.post('/api/auth/password-reset-requests/:id/resolve', requireAuth, (req, res) => {
    const { id } = req.params;
    const { newPassword, resolvedBy } = req.body || {};
    const requestingUser = (req as any).user as UserAccount;

    // Issue 4: Verify requesting user is an authorized administrator
    const isAuthorizedAdmin = 
      requestingUser.role === 'admin' ||
      requestingUser.role === 'counselor_boas' ||
      requestingUser.role === 'counselor_ruth' ||
      Boolean(requestingUser.permissions?.can_reset_password);

    if (!isAuthorizedAdmin) {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Hanya administrator atau staf dengan izin can_reset_password yang berhak menyetujui reset password.',
      });
    }

    const adminName = resolvedBy || requestingUser.name || 'Admin';

    const reqItem = db.getPasswordResetRequests().find((r) => r.id === id);
    if (!reqItem) {
      return res.status(404).json({ success: false, error: 'Permintaan reset tidak ditemukan.' });
    }

    const targetUser = db.getUsers().find(
      (u) => u.username.toLowerCase() === reqItem.username.toLowerCase()
    );
    const isTargetHeadAdmin = targetUser?.role === 'admin' || reqItem.username.toLowerCase() === 'kaklael';

    // Normal admin for BOAS and RUTH cannot reset password of Head Admin
    if (isTargetHeadAdmin && requestingUser.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Hanya Head Admin yang berhak mereset password akun Head Admin.',
      });
    }

    const ok = db.resolvePasswordResetRequest(id, adminName, newPassword);
    if (!ok) {
      return res.status(404).json({ success: false, error: 'Permintaan reset tidak ditemukan.' });
    }

    db.recordAuditLog(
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
  });

  // Schema & Relational Database Architecture endpoint (protected by authentication)
  app.get('/api/schema/dbdiagram', requireAuth, (req, res) => {
    res.json({
      success: true,
      tables: DBDATAGRAM_TABLES,
      relations: DBDATAGRAM_RELATIONS,
      sql_ddl: generateSqlDdlSchema(),
    });
  });

  // 3. User Switch / Impersonation - Guarded by requireHeadAdmin and blocked in production
  app.post('/api/auth/switch', requireHeadAdmin, (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({ success: false, error: 'Endpoint peralihan akun dinonaktifkan di environment production.' });
    }
    const { userId } = req.body;
    const target = db.getUsers().find((u) => u.id === userId);
    if (target) {
      const safe = db.sanitizeUser(target);
      const token = createAuthToken(safe);
      const actorInfo = getActorInfo(req);
      db.recordAuditLog(
        actorInfo.name,
        actorInfo.role,
        'READ',
        'Penjadwalan Klien',
        `Admin switched role/account to ${target.name} (${target.role})`
      );
      return res.json({ success: true, user: safe, token });
    }
    return res.status(404).json({ error: 'User not found' });
  });

  // Role-Based Access Control Middleware Enforcing Strict Separation & Verification
  app.use('/api/boas', requireAuth, (req, res, next) => {
    const actor = (req as any).user as UserAccount;
    if (actor.role === 'counselor_ruth') {
      return res.status(403).json({ 
        success: false, 
        error: 'Akses Ditolak: Pengasuh RUTH tidak memiliki izin mengakses data konseling BOAS.' 
      });
    }
    next();
  });

  app.use('/api/ruth', requireAuth, (req, res, next) => {
    const actor = (req as any).user as UserAccount;
    if (actor.role === 'counselor_boas') {
      return res.status(403).json({ 
        success: false, 
        error: 'Akses Ditolak: Counselor BOAS tidak memiliki izin mengakses data RUTH.' 
      });
    }
    next();
  });

  app.use('/api/security', requireAuth, (req, res, next) => {
    const actor = (req as any).user as UserAccount;
    const canAccessSecurity = 
      actor.role === 'admin' || 
      Boolean(actor.permissions?.can_manage_backup) || 
      Boolean(actor.permissions?.can_view_audit_trail);

    if (!canAccessSecurity) {
      return res.status(403).json({ 
        success: false, 
        error: 'Akses Ditolak: Hanya Administrator yang berhak mengakses Audit Trail dan Manajemen Keamanan.' 
      });
    }
    next();
  });

  // Helper: Verify criteria-based admin authorization (BOAS for BOAS, RUTH for RUTH)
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

  // ===================== BOAS ENDPOINTS =====================

  // Helper: Automatically compute status_sesi on the backend based on exact schedule date and session logbook completion
  const computeAutoStatusSesi = (jadwal: any): 'Menunggu Sesi' | 'Aktif Konseling' | 'Selesai' => {
    const matchingLogs = db.laporanSesiKonseling.filter(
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

  const syncAllPenjadwalanStatusSesi = () => {
    db.penjadwalanKlien = db.penjadwalanKlien.map((k) => {
      const autoStatus = computeAutoStatusSesi(k);
      if (k.status_sesi !== autoStatus) {
        return { ...k, status_sesi: autoStatus };
      }
      return k;
    });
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

      // Non-essential data is strictly set to null in the database without altering schema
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
  app.get(['/api/boas/penjadwalan-klien', '/api/boas/klien'], (req, res) => {
    syncAllPenjadwalanStatusSesi();
    const actor = (req as any).user || getActorInfo(req);
    db.recordAuditLog(
      actor.name,
      actor.role,
      'READ',
      'Penjadwalan Klien',
      'Mengakses daftar ringkasan penjadwalan klien dan status triase'
    );
    res.json({ success: true, data: db.penjadwalanKlien });
  });

  app.post(['/api/boas/penjadwalan-klien', '/api/boas/klien'], (req, res) => {
    const raw = req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const isCounselor =
      actor?.account_type === 'counselor' ||
      actor?.role === 'boas_counselor' ||
      actor?.role === 'counselor' ||
      actor?.username?.toLowerCase() === 'kakeriska';
    if (isCounselor || (actor?.role !== 'admin' && actor?.role !== 'counselor_boas')) {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Hanya Admin yang memiliki wewenang untuk membuat jadwal temu konseling untuk konselor.',
      });
    }
    const { item: _i, actor: _a, ...newKlien } = raw;
    const id = generateSecureId('kln');
    const now = new Date().toISOString();
    const autoStatusSesi = computeAutoStatusSesi({ ...newKlien, id });
    const itemWithoutHash = sanitizeRuthClientRecord({
      ...newKlien,
      id,
      status_sesi: autoStatusSesi,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      created_at: now,
      updated_at: now,
    });
    const item = {
      ...itemWithoutHash,
      data_hash: computeRecordHash(itemWithoutHash),
    };
    db.penjadwalanKlien.unshift(item);

    // Sync with Folder Klien to ensure no data mix up!
    const existingFolderIdx = db.foldersKlien.findIndex(
      (f) => f.klien_id === id || f.nama_klien.trim().toLowerCase() === item.nama.trim().toLowerCase()
    );
    if (existingFolderIdx !== -1) {
      db.foldersKlien[existingFolderIdx] = {
        ...db.foldersKlien[existingFolderIdx],
        klien_id: id,
        nama_klien: item.nama,
        status_triase: item.status_triase,
        pj_konselor: item.pj_konselor,
        updated_at: now,
      };
    } else {
      db.foldersKlien.push({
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
    db.persistToDisk();

    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'CREATE',
      'Penjadwalan Klien',
      `Menambahkan jadwal konseling klien baru: ${item.nama} (P. Jawab: ${item.pj_konselor || 'Belum Ditentukan'}, Triase: ${item.status_triase || 'Belum Ditentukan'})`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  app.put(['/api/boas/penjadwalan-klien/:id', '/api/boas/klien/:id'], (req, res) => {
    const { id } = req.params;
    const idx = db.penjadwalanKlien.findIndex((k) => k.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Penjadwalan klien tidak ditemukan' });

    const now = new Date().toISOString();
    const rawUpdates = req.body.updates || req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const mergedCandidate = {
      ...db.penjadwalanKlien[idx],
      ...payload,
      id,
    };
    const autoStatusSesi = computeAutoStatusSesi(mergedCandidate);
    const updatedWithoutHash = sanitizeRuthClientRecord({
      ...mergedCandidate,
      status_sesi: autoStatusSesi,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      updated_at: now,
    });
    const updated = {
      ...updatedWithoutHash,
      data_hash: computeRecordHash(updatedWithoutHash),
    };
    db.penjadwalanKlien[idx] = updated;

    // Keep Folder Klien in sync with updated client status_triase & pj_konselor
    const folderIdx = db.foldersKlien.findIndex(
      (f) => f.klien_id === id || f.nama_klien.trim().toLowerCase() === updated.nama.trim().toLowerCase()
    );
    if (folderIdx !== -1) {
      db.foldersKlien[folderIdx] = {
        ...db.foldersKlien[folderIdx],
        nama_klien: updated.nama,
        status_triase: updated.status_triase,
        pj_konselor: updated.pj_konselor,
        updated_at: now,
      };
    } else {
      db.foldersKlien.push({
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
    db.persistToDisk();

    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'UPDATE',
      'Penjadwalan Klien',
      `Memperbarui penjadwalan klien: ${updated.nama} (Triase: ${updated.status_triase}, Sesi: ${updated.status_sesi})`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete(['/api/boas/penjadwalan-klien/:id', '/api/boas/klien/:id'], (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.' });
      }
      const idx = db.penjadwalanKlien.findIndex((k) => k.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Penjadwalan klien tidak ditemukan' });
      const removed = db.penjadwalanKlien.splice(idx, 1)[0];
      const fIdx = db.foldersKlien.findIndex((f) => f.klien_id === id);
      if (fIdx !== -1) db.foldersKlien.splice(fIdx, 1);
      db.persistToDisk();
      db.recordAuditLog(
        actor?.name || 'Admin',
        actor?.role || 'admin',
        'DELETE',
        'Penjadwalan Klien',
        `Menghapus permanen data penjadwalan klien: ${removed.nama} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveBoasItem('Penjadwalan Klien', id, actor?.name || 'Admin', actor?.role || 'admin', reason);
    if (!archived) return res.status(404).json({ error: 'Penjadwalan klien tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  /**
   * =============================================================================
   * DEVELOPER GFORM FETCH FOR PENJADWALAN KLIEN
   * =============================================================================
   * Endpoint penarikan data Google Form khusus untuk entitas Penjadwalan Klien.
   * Mendukung penarikan sukses otomatis maupun pengujian notifikasi kegagalan.
   * =============================================================================
   */
  app.post(['/api/boas/penjadwalan-klien/gform-fetch', '/api/boas/klien/gform-fetch'], (req, res) => {
    const actor = (req as any).user || resolveActor(req);
    if (!isBoasAdmin(actor)) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menarik data otomatis Google Form klien.' });
    }
    const { simulateError } = req.body || {};

    if (simulateError) {
      return res.status(502).json({
        success: false,
        error: 'Koneksi ke Google Form gagal: Gateway Timeout (HTTP 502). Endpoint formulir tidak merespons atau izin akses webhook ditolak.',
      });
    }

    // Ambil sampel data dari respon Google Form terbaru
    const now = new Date().toISOString();
    const gformNames = [
      'Bagas Aditya Nugraha',
      'Nadira Safitri Putri',
      'Dimas Arya Kusuma',
      'Larasati Anggraini',
    ];
    const chosenName = gformNames[Math.floor(Math.random() * gformNames.length)];
    const emailPrefix = chosenName.toLowerCase().replace(/\s+/g, '.');

    const id = generateSecureId('kln-gform');
    const newKlienData = {
      id,
      nama: chosenName,
      tgl_masuk: now.split('T')[0],
      alamat: 'Jl. Melati Raya No. 24, Jakarta Selatan (Data GForm)',
      email: `${emailPrefix}@gmail.com`,
      kelamin: 'L' as const,
      status_triase: 'Kode Kuning' as const,
      status_sesi: 'Menunggu Sesi' as const,
      created_at: now,
      updated_at: now,
    };

    const itemWithHash = {
      ...newKlienData,
      data_hash: computeRecordHash(newKlienData),
    };

    db.penjadwalanKlien.unshift(itemWithHash);
    db.persistToDisk();
    const actorInfoGform = getActorInfo(req);
    db.recordAuditLog(
      actorInfoGform.name,
      actorInfoGform.role,
      'GFORM_SYNC',
      'Penjadwalan Klien',
      `Tarik Data GForm Berhasil: Menambahkan klien baru ${itemWithHash.nama} (Triase: ${itemWithHash.status_triase})`,
      id
    );

    res.json({
      success: true,
      message: `Berhasil menarik data respon Google Form atas nama ${itemWithHash.nama}`,
      client: itemWithHash,
      pulledCount: 1,
    });
  });

  // 2. Calon Konselor
  /**
   * =============================================================================
   * DEVELOPER GFORM FETCH FOR CALON KONSELOR
   * =============================================================================
   * Endpoint penarikan data Google Form khusus untuk pendaftaran Calon Konselor.
   * Mendukung penarikan data pelamar sukses maupun pengujian notifikasi kegagalan.
   * =============================================================================
   */
  app.post('/api/boas/calon-konselor/gform-fetch', (req, res) => {
    const actor = (req as any).user || resolveActor(req);
    if (!isBoasAdmin(actor)) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menarik data Google Form rekrutmen konselor.' });
    }
    const { simulateError } = req.body || {};

    if (simulateError) {
      return res.status(502).json({
        success: false,
        error: 'Koneksi ke Google Form Rekrutmen gagal: Gateway Timeout (HTTP 502). Endpoint formulir rekrutmen konselor tidak merespons atau webhook belum dikonfigurasi.',
      });
    }

    const now = new Date().toISOString();
    const gformApplicants = [
      {
        nama: 'dr. Faisal Ramadhan, Sp.KJ',
        kelamin: 'L' as const,
        tempat_tgl_lahir: 'Yogyakarta, 12 Agustus 1991',
        posisi: 'Psikiater Konsultan Adiksi & Krisis',
        pengalaman: '5 Tahun Penanganan Klinis & Hospital Triage',
      },
      {
        nama: 'Anindya Saraswati, M.Psi., Psikolog',
        kelamin: 'P' as const,
        tempat_tgl_lahir: 'Surabaya, 28 Oktober 1993',
        posisi: 'Psikolog Klinis Dewasa & Trauma Healing',
        pengalaman: '4 Tahun Praktik Konseling Komunitas',
      },
      {
        nama: 'Reza Pratama, M.Psi., Psikolog',
        kelamin: 'L' as const,
        tempat_tgl_lahir: 'Semarang, 05 Maret 1992',
        posisi: 'Konselor Keluarga & Remaja',
        pengalaman: '3.5 Tahun di Pusat Konseling Remaja',
      },
      {
        nama: 'dr. Maya Kartika, Sp.KJ',
        kelamin: 'P' as const,
        tempat_tgl_lahir: 'Bandung, 19 Januari 1990',
        posisi: 'Spesialis Kedokteran Jiwa Klinis',
        pengalaman: '6 Tahun Penanganan Depresi & Kecemasan',
      },
    ];
    const chosen = gformApplicants[Math.floor(Math.random() * gformApplicants.length)];
    const emailPrefix = chosen.nama.toLowerCase().replace(/[^a-z0-9]/g, '.').replace(/\.+/g, '.');

    const id = generateSecureId('ck-gform');
    const newCalonData = {
      id,
      nama: chosen.nama,
      kelamin: chosen.kelamin,
      tempat_tgl_lahir: chosen.tempat_tgl_lahir,
      no_wa: '+6281' + Math.floor(10000000 + Math.random() * 90000000),
      email: `${emailPrefix}@gmail.com`,
      alamat: 'Jl. Surya Kencana No. 42, Jawa Barat (Respons Google Form)',
      posisi: chosen.posisi,
      pengalaman: chosen.pengalaman,
      file_cv_komitmen_bulan: `CV_${chosen.nama.split(' ')[0]}_2026.pdf (Komitmen 12 Bulan)`,
      status_seleksi: 'Screening Dokumen' as const,
      created_at: now,
      updated_at: now,
    };

    const itemWithHash = {
      ...newCalonData,
      data_hash: computeRecordHash(newCalonData),
    };

    db.calonKonselor.unshift(itemWithHash);
    db.persistToDisk();
    const actorInfoCalon = getActorInfo(req);
    db.recordAuditLog(
      actorInfoCalon.name,
      actorInfoCalon.role,
      'GFORM_SYNC',
      'Calon Konselor',
      `Tarik Data GForm Rekrutmen Berhasil: Calon Konselor ${itemWithHash.nama} - Posisi: ${itemWithHash.posisi}`,
      id
    );

    res.json({
      success: true,
      message: `Berhasil menarik data formulir pendaftaran calon konselor atas nama ${itemWithHash.nama}`,
      calon: itemWithHash,
      pulledCount: 1,
    });
  });

  app.get('/api/boas/calon-konselor', (req, res) => {
    const actorInfo = getActorInfo(req);
    db.recordAuditLog(
      actorInfo.name,
      actorInfo.role,
      'READ',
      'Calon Konselor',
      'Melihat daftar data calon konselor dan status seleksi'
    );
    res.json({ success: true, data: db.calonKonselor });
  });

  app.post('/api/boas/calon-konselor', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { item: _i, actor: _a, ...newCalon } = raw;
    const id = generateSecureId('ck');
    const now = new Date().toISOString();
    const itemWithoutHash = {
      ...newCalon,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      created_at: now,
      updated_at: now,
    };
    const item = {
      ...itemWithoutHash,
      data_hash: computeRecordHash(itemWithoutHash),
    };
    db.calonKonselor.unshift(item);
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'CREATE',
      'Calon Konselor',
      `Mendaftarkan calon konselor baru: ${item.nama} - Posisi: ${item.posisi}`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  app.put('/api/boas/calon-konselor/:id', (req, res) => {
    const { id } = req.params;
    const idx = db.calonKonselor.findIndex((c) => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Calon konselor tidak ditemukan' });

    const now = new Date().toISOString();
    const rawUpdates = req.body.updates || req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const updatedWithoutHash = {
      ...db.calonKonselor[idx],
      ...payload,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      updated_at: now,
    };
    const updated = {
      ...updatedWithoutHash,
      data_hash: computeRecordHash(updatedWithoutHash),
    };
    db.calonKonselor[idx] = updated;
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'UPDATE',
      'Calon Konselor',
      `Memperbarui data calon konselor: ${updated.nama} (${updated.status_seleksi})`,
      id
    );

    // Auto-add to Daftar Konselor if status is 'Lolos Seleksi'
    if (updated.status_seleksi === 'Lolos Seleksi') {
      const alreadyIn = db.daftarKonselor.some((k) => k.asal_calon_id === id || k.nama.toLowerCase() === updated.nama.toLowerCase());
      if (!alreadyIn) {
        const konselorItemWithoutHash = {
          id: generateSecureId('dk'),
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
        db.daftarKonselor.unshift(konselorItem);
        db.persistToDisk();
        db.recordAuditLog(
          actor?.name || 'Admin',
          actor?.role || 'admin',
          'CREATE',
          'Daftar Konselor' as any,
          `Otomatis menambahkan calon konselor lolos seleksi ke Daftar Konselor: ${konselorItem.nama}`,
          konselorItem.id
        );
      }
    }

    res.json({ success: true, data: updated, ...updated });
  });

  app.delete('/api/boas/calon-konselor/:id', (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.' });
      }
      const idx = db.calonKonselor.findIndex((c) => c.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Calon konselor tidak ditemukan' });
      const removed = db.calonKonselor.splice(idx, 1)[0];
      db.persistToDisk();
      db.recordAuditLog(
        actor?.name || 'Admin',
        actor?.role || 'admin',
        'DELETE',
        'Calon Konselor',
        `Menghapus permanen calon konselor: ${removed.nama} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveBoasItem('Calon Konselor', id, actor?.name || 'Admin', actor?.role || 'admin', reason);
    if (!archived) return res.status(404).json({ error: 'Calon konselor tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  // 2b. DAFTAR KONSELOR (Verified Counselors)
  app.get('/api/boas/daftar-konselor', (req, res) => {
    res.json({ success: true, data: db.daftarKonselor });
  });

  // 8. Implement computeRecordHash and persistToDisk for Daftar Konselor POST
  app.post('/api/boas/daftar-konselor', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { item: _i, actor: _a, ...newKonselor } = raw;
    const id = generateSecureId('dk');
    const now = new Date().toISOString();
    const itemWithoutHash = {
      ...newKonselor,
      id,
      status_aktif: newKonselor.status_aktif || 'Aktif',
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      created_at: now,
      updated_at: now,
    };
    const item = {
      ...itemWithoutHash,
      data_hash: computeRecordHash(itemWithoutHash),
    };
    db.daftarKonselor.unshift(item);
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'CREATE',
      'Daftar Konselor' as any,
      `Menambahkan konselor baru ke daftar: ${item.nama}`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  // 8. Implement computeRecordHash and persistToDisk for Daftar Konselor PUT
  app.put('/api/boas/daftar-konselor/:id', (req, res) => {
    const { id } = req.params;
    let idx = db.daftarKonselor.findIndex((k) => k.id === id);

    const now = new Date().toISOString();
    const rawUpdates = req.body.updates || req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    if (idx === -1 && payload.nama) {
      const clean = (s: string) => s.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const targetClean = clean(payload.nama);
      idx = db.daftarKonselor.findIndex((k) => clean(k.nama) === targetClean || clean(k.nama).includes(targetClean) || targetClean.includes(clean(k.nama)));
    }

    if (idx === -1) {
      const newItemWithoutHash = {
        ...payload,
        id: id.startsWith('temp-') ? generateSecureId('dk') : id,
        nama: payload.nama || 'Konselor BOAS',
        status_aktif: payload.status_aktif || 'Aktif',
        edited_by: actor?.id || actor?.name || 'Admin',
        edited_at: now,
        created_at: now,
        updated_at: now,
      };
      const newItem = {
        ...newItemWithoutHash,
        data_hash: computeRecordHash(newItemWithoutHash),
      };
      db.daftarKonselor.unshift(newItem);
      db.persistToDisk();
      db.recordAuditLog(
        actor?.name || 'Admin',
        actor?.role || 'admin',
        'CREATE',
        'Daftar Konselor' as any,
        `Mendaftarkan profil konselor baru dari akun: ${newItem.nama}`,
        newItem.id
      );
      return res.json({ success: true, data: newItem, ...newItem });
    }

    const updatedWithoutHash = {
      ...db.daftarKonselor[idx],
      ...payload,
      id: db.daftarKonselor[idx].id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      updated_at: now,
    };
    delete (updatedWithoutHash as any).data_hash;
    const updated = {
      ...updatedWithoutHash,
      data_hash: computeRecordHash(updatedWithoutHash),
    };
    db.daftarKonselor[idx] = updated;
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'UPDATE',
      'Daftar Konselor' as any,
      `Memperbarui profil konselor: ${updated.nama} (${updated.status_aktif})`,
      updated.id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete('/api/boas/daftar-konselor/:id', (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.' });
      }
      const idx = db.daftarKonselor.findIndex((k) => k.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Konselor tidak ditemukan' });
      const removed = db.daftarKonselor.splice(idx, 1)[0];
      db.persistToDisk();
      db.recordAuditLog(
        actor?.name || 'Admin',
        actor?.role || 'admin',
        'DELETE',
        'Daftar Konselor' as any,
        `Menghapus permanen profil konselor: ${removed.nama} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveBoasItem('Daftar Konselor', id, actor?.name || 'Admin', actor?.role || 'admin', reason);
    if (!archived) return res.status(404).json({ error: 'Konselor tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  // 2c. FOLDERS KLIEN (For Foldering System in Laporan Sesi Konseling)
  app.get('/api/boas/folders-klien', (req, res) => {
    res.json({ success: true, data: db.foldersKlien });
  });

  // 5. Add db.persistToDisk(), audit logging, and collision-resistant ID to Folders Klien POST
  app.post('/api/boas/folders-klien', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { item: _i, actor: _a, ...newFolder } = raw;
    const id = generateSecureId('fld');
    const now = new Date().toISOString();
    const item = {
      ...newFolder,
      id,
      created_at: now,
      updated_at: now,
    };
    db.foldersKlien.unshift(item);
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'CREATE',
      'Penjadwalan Klien',
      `Membuat folder berkas klien baru: ${item.nama_folder || item.nama_klien}`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  // 5. Add db.persistToDisk(), role check, and audit logging to Folders Klien DELETE
  app.delete('/api/boas/folders-klien/:id', (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || resolveActor(req);
    if (!isBoasAdmin(actor)) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus folder berkas klien.' });
    }
    const idx = db.foldersKlien.findIndex((f) => f.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Folder tidak ditemukan' });
    const removed = db.foldersKlien.splice(idx, 1)[0];
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'DELETE',
      'Penjadwalan Klien',
      `Menghapus folder berkas klien: ${removed.nama_folder || removed.nama_klien}`,
      id
    );
    res.json({ success: true, deletedId: id });
  });

  // 3. Laporan Sesi Konseling
  app.get(['/api/boas/laporan-sesi-konseling', '/api/boas/riwayat-konselor'], (req, res) => {
    const actorInfo = getActorInfo(req);
    db.recordAuditLog(
      actorInfo.name,
      actorInfo.role,
      'READ',
      'Laporan Sesi Konseling',
      'Membuka rekam medis laporan sesi konseling (PHI Protected)'
    );
    res.json({ success: true, data: db.laporanSesiKonseling });
  });

  app.post(['/api/boas/laporan-sesi-konseling', '/api/boas/riwayat-konselor'], (req, res) => {
    const raw = req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { item: _i, actor: _a, ...newLaporan } = raw;
    const id = generateSecureId('rwk');
    const now = new Date().toISOString();
    const itemWithoutHash = {
      ...newLaporan,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      created_at: now,
      updated_at: now,
    };
    const item = {
      ...itemWithoutHash,
      data_hash: computeRecordHash(itemWithoutHash),
    };
    db.laporanSesiKonseling.unshift(item);
    syncAllPenjadwalanStatusSesi();
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'CREATE',
      'Laporan Sesi Konseling',
      `Menyimpan laporan sesi konseling untuk inisial ${item.inisial_klien} (${item.nama_konselor})`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  app.put(['/api/boas/laporan-sesi-konseling/:id', '/api/boas/riwayat-konselor/:id'], (req, res) => {
    const { id } = req.params;
    const idx = db.laporanSesiKonseling.findIndex((r) => r.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Laporan sesi konseling tidak ditemukan' });

    const now = new Date().toISOString();
    const rawUpdates = req.body.updates || req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const existing = db.laporanSesiKonseling[idx];

    // Authorization: Only authoring counselor or BOAS admin can modify clinical notes
    const isOwner =
      Boolean(actor?.name && existing.nama_konselor && actor.name.trim().toLowerCase() === existing.nama_konselor.trim().toLowerCase()) ||
      Boolean(actor?.id && existing.edited_by && actor.id === existing.edited_by);

    if (!isBoasAdmin(actor) && !isOwner) {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Anda hanya berhak memperbarui catatan sesi konseling yang Anda buat sendiri.',
      });
    }

    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const updatedWithoutHash = {
      ...db.laporanSesiKonseling[idx],
      ...payload,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      updated_at: now,
    };
    const updated = {
      ...updatedWithoutHash,
      data_hash: computeRecordHash(updatedWithoutHash),
    };
    db.laporanSesiKonseling[idx] = updated;
    syncAllPenjadwalanStatusSesi();
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'UPDATE',
      'Laporan Sesi Konseling',
      `Memperbarui catatan klinis sesi inisial ${updated.inisial_klien}`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete(['/api/boas/laporan-sesi-konseling/:id', '/api/boas/riwayat-konselor/:id'], (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || resolveActor(req);
    const existing = db.laporanSesiKonseling.find((r) => r.id === id);
    if (!existing) return res.status(404).json({ error: 'Laporan sesi tidak ditemukan' });

    // Authorization: Only authoring counselor or BOAS admin can delete/archive clinical notes
    const isOwner =
      Boolean(actor?.name && existing.nama_konselor && actor.name.trim().toLowerCase() === existing.nama_konselor.trim().toLowerCase()) ||
      Boolean(actor?.id && existing.edited_by && actor.id === existing.edited_by);

    if (!isBoasAdmin(actor) && !isOwner) {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Anda hanya berhak menghapus atau mengarsipkan catatan sesi konseling yang Anda buat sendiri.',
      });
    }

    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.' });
      }
      const idx = db.laporanSesiKonseling.findIndex((r) => r.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Laporan sesi tidak ditemukan' });
      const removed = db.laporanSesiKonseling.splice(idx, 1)[0];
      syncAllPenjadwalanStatusSesi();
      db.persistToDisk();
      db.recordAuditLog(
        actor?.name || 'Admin',
        actor?.role || 'admin',
        'DELETE',
        'Laporan Sesi Konseling',
        `Menghapus permanen rekam sesi konseling: Inisial ${removed.inisial_klien} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveBoasItem('Laporan Sesi Konseling', id, actor?.name || 'Admin', actor?.role || 'admin', reason);
    if (!archived) return res.status(404).json({ error: 'Laporan sesi tidak ditemukan' });
    syncAllPenjadwalanStatusSesi();
    res.json({ success: true, deletedId: id, archived });
  });

  // 4. Formulir Klien (Intake Form & GForm)
  app.get(['/api/boas/formulir-klien', '/api/boas/daftar-klien'], (req, res) => {
    const actorInfo = getActorInfo(req);
    db.recordAuditLog(
      actorInfo.name,
      actorInfo.role,
      'READ',
      'Formulir Klien',
      'Melihat arsip formulir klien dan informed consent'
    );
    res.json({ success: true, data: db.formulirKlien });
  });

  app.post(['/api/boas/formulir-klien', '/api/boas/daftar-klien'], (req, res) => {
    const raw = req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { item: _i, actor: _a, ...newFormulir } = raw;
    const id = generateSecureId('dft');
    const now = new Date().toISOString();
    const itemWithoutHash = sanitizeRuthClientRecord({
      ...newFormulir,
      id,
      input_timestamp: newFormulir.input_timestamp || newFormulir.timestamp || now,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      created_at: now,
      updated_at: now,
    });
    const item = {
      ...itemWithoutHash,
      data_hash: computeRecordHash(itemWithoutHash),
    };
    db.formulirKlien.unshift(item);
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'CREATE',
      'Formulir Klien',
      `Formulir intake klien manual: ${item.nama_lengkap} (Consent: ${item.informed_consent ? 'Valid' : 'Invalid'})`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  app.put(['/api/boas/formulir-klien/:id', '/api/boas/daftar-klien/:id'], (req, res) => {
    const { id } = req.params;
    const idx = db.formulirKlien.findIndex((d) => d.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Data formulir klien tidak ditemukan' });

    const now = new Date().toISOString();
    const rawUpdates = req.body.updates || req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const updatedWithoutHash = sanitizeRuthClientRecord({
      ...db.formulirKlien[idx],
      ...payload,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      updated_at: now,
    });
    const updated = {
      ...updatedWithoutHash,
      data_hash: computeRecordHash(updatedWithoutHash),
    };
    db.formulirKlien[idx] = updated;
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'UPDATE',
      'Formulir Klien',
      `Memperbarui formulir klien: ${updated.nama_lengkap}`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete(['/api/boas/formulir-klien/:id', '/api/boas/daftar-klien/:id'], (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.' });
      }
      const idx = db.formulirKlien.findIndex((d) => d.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Data formulir klien tidak ditemukan' });
      const removed = db.formulirKlien.splice(idx, 1)[0];
      db.persistToDisk();
      db.recordAuditLog(
        actor?.name || 'Admin',
        actor?.role || 'admin',
        'DELETE',
        'Formulir Klien',
        `Menghapus permanen berkas formulir intake klien: ${removed.nama_lengkap} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveBoasItem('Formulir Klien', id, actor?.name || 'Admin', actor?.role || 'admin', reason);
    if (!archived) return res.status(404).json({ error: 'Data formulir klien tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  const handleGFormSync = (req: express.Request, res: express.Response) => {
    const actor = (req as any).user || resolveActor(req);
    if (!isBoasAdmin(actor)) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak melakukan sinkronisasi otomatis Google Form.' });
    }
    const pulledRecords = db.pullGoogleFormsResponses();
    const actorInfo = getActorInfo(req);
    db.recordAuditLog(
      actorInfo.name,
      actorInfo.role,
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
  };

  app.post('/api/boas/formulir-klien/sync-gform', handleGFormSync);
  app.post('/api/boas/daftar-klien/sync-gform', handleGFormSync);
  app.post('/api/boas/gform-sync', handleGFormSync);
  app.post('/api/boas/sync-gform', handleGFormSync);

  // ===================== RUTH ENDPOINTS =====================

  // 1. Data Pengasuh
  app.get('/api/ruth/pengasuh', (req, res) => {
    const actorInfo = getActorInfo(req);
    db.recordAuditLog(
      actorInfo.name,
      actorInfo.role,
      'READ',
      'Pengasuh',
      'Melihat daftar data pengasuh dan status aktifitas'
    );
    res.json({ success: true, data: db.dataPengasuh });
  });

  app.post('/api/ruth/pengasuh', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { item: _i, actor: _a, ...newPengasuh } = raw;
    const id = generateSecureId('pgs');
    const now = new Date().toISOString();
    const itemWithoutHash = {
      ...newPengasuh,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      created_at: now,
      updated_at: now,
    };
    const item = {
      ...itemWithoutHash,
      data_hash: computeRecordHash(itemWithoutHash),
    };
    db.dataPengasuh.unshift(item);
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'CREATE',
      'Pengasuh',
      `Menambahkan data pengasuh baru: ${item.nama} (${item.tipe})`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  app.put('/api/ruth/pengasuh/:id', (req, res) => {
    const { id } = req.params;
    const idx = db.dataPengasuh.findIndex((p) => p.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Pengasuh tidak ditemukan' });

    const now = new Date().toISOString();
    const rawUpdates = req.body.updates || req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const updatedWithoutHash = {
      ...db.dataPengasuh[idx],
      ...payload,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      updated_at: now,
    };
    const updated = {
      ...updatedWithoutHash,
      data_hash: computeRecordHash(updatedWithoutHash),
    };
    db.dataPengasuh[idx] = updated;
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'UPDATE',
      'Pengasuh',
      `Memperbarui data pengasuh: ${updated.nama} (Status: ${updated.status})`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete('/api/ruth/pengasuh/:id', (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus data secara permanen.' });
      }
      const idx = db.dataPengasuh.findIndex((p) => p.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Pengasuh tidak ditemukan' });
      const removed = db.dataPengasuh.splice(idx, 1)[0];
      db.persistToDisk();
      db.recordAuditLog(
        actor?.name || 'Admin',
        actor?.role || 'admin',
        'DELETE',
        'Pengasuh',
        `Menghapus permanen data pengasuh: ${removed.nama} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveRuthItem('Data Pengasuh', id, actor?.name || 'Admin', actor?.role || 'admin', reason);
    if (!archived) return res.status(404).json({ error: 'Pengasuh tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  // 2. Data Bayi
  app.get('/api/ruth/bayi', (req, res) => {
    const actorInfo = getActorInfo(req);
    db.recordAuditLog(
      actorInfo.name,
      actorInfo.role,
      'READ',
      'Data Bayi',
      'Melihat daftar catatan bayi asuhan RUTH'
    );
    res.json({ success: true, data: db.dataBayi });
  });

  app.post('/api/ruth/bayi', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { item: _i, actor: _a, ...newBayi } = raw;
    const id = generateSecureId('by');
    const now = new Date().toISOString();
    const itemWithoutHash = {
      ...newBayi,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      created_at: now,
      updated_at: now,
    };
    const item = {
      ...itemWithoutHash,
      data_hash: computeRecordHash(itemWithoutHash),
    };
    db.dataBayi.unshift(item);
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'CREATE',
      'Data Bayi',
      `Mendaftarkan bayi baru masuk ke yayasan: ${item.nama}`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  app.put('/api/ruth/bayi/:id', (req, res) => {
    const { id } = req.params;
    const idx = db.dataBayi.findIndex((b) => b.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Data bayi tidak ditemukan' });

    const now = new Date().toISOString();
    const rawUpdates = req.body.updates || req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const updatedWithoutHash = {
      ...db.dataBayi[idx],
      ...payload,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      updated_at: now,
    };
    const updated = {
      ...updatedWithoutHash,
      data_hash: computeRecordHash(updatedWithoutHash),
    };
    db.dataBayi[idx] = updated;
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'UPDATE',
      'Data Bayi',
      `Memperbarui status bayi: ${updated.nama} (${updated.status})`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete('/api/ruth/bayi/:id', (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    // Special admin exception: delete without a trace directly without leaving an archive entry
    if (isPermanent) {
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus data secara permanen.' });
      }
      const idx = db.dataBayi.findIndex((b) => b.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Data bayi tidak ditemukan' });
      const removed = db.dataBayi.splice(idx, 1)[0];
      db.persistToDisk();
      db.recordAuditLog(
        actor?.name || 'Admin',
        actor?.role || 'admin',
        'DELETE',
        'Data Bayi',
        `Menghapus permanen data bayi: ${removed.nama} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, purged: true, permanent: true, item: removed });
    }

    const archived = db.archiveRuthItem('Data Bayi', id, actor?.name || 'Admin', actor?.role || 'admin', reason);
    if (!archived) return res.status(404).json({ error: 'Data bayi tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  // 3. Jadwal Pengasuh
  app.get('/api/ruth/jadwal', (req, res) => {
    const actorInfo = getActorInfo(req);
    db.recordAuditLog(
      actorInfo.name,
      actorInfo.role,
      'READ',
      'Jadwal Pengasuh',
      'Melihat jadwal shift tugas pengasuh dan alokasi bayi'
    );
    res.json({ success: true, data: db.jadwalPengasuh });
  });

  app.post('/api/ruth/jadwal', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { item: _i, actor: _a, ...newJadwal } = raw;

    // Validate 5-day work limit (if 5 days of ngasuh work taken, cannot be scheduled for other 2 days)
    const caregiverName = newJadwal.nama_pengasuh || newJadwal.pengasuh;
    const targetDate = newJadwal.tanggal;
    const shiftStatus = String(newJadwal.status || 'Hadir').trim().toLowerCase();

    if (caregiverName && targetDate && shiftStatus !== 'cuti' && shiftStatus !== 'izin') {
      const check = computeCaregiverWeeklyWorkDays(caregiverName, targetDate, db.jadwalPengasuh);
      if (!check.canScheduleOnTargetDate) {
        return res.status(400).json({
          success: false,
          error: check.validationReason || `Pengasuh ${caregiverName} telah mencapai batas maksimal 5 hari kerja mengasuh minggu ini dan wajib libur 2 hari.`,
        });
      }
    }

    const id = generateSecureId('jdw');
    const now = new Date().toISOString();
    const itemWithoutHash = {
      ...newJadwal,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      created_at: now,
      updated_at: now,
    };
    const item = {
      ...itemWithoutHash,
      data_hash: computeRecordHash(itemWithoutHash),
    };
    db.jadwalPengasuh.unshift(item);
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'CREATE',
      'Jadwal Pengasuh',
      `Menetapkan jadwal shift: ${item.pengasuh} (${item.jam_shift || item.shift})`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  app.put('/api/ruth/jadwal/:id', (req, res) => {
    const { id } = req.params;
    const idx = db.jadwalPengasuh.findIndex((j) => j.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Jadwal tidak ditemukan' });

    const now = new Date().toISOString();
    const rawUpdates = req.body.updates || req.body.item || req.body;
    const actor = (req as any).user || resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    // Validate 5-day work limit on update
    const caregiverName = payload.nama_pengasuh || payload.pengasuh || db.jadwalPengasuh[idx].pengasuh || db.jadwalPengasuh[idx].nama_pengasuh;
    const targetDate = payload.tanggal || db.jadwalPengasuh[idx].tanggal;
    const shiftStatus = String(payload.status || db.jadwalPengasuh[idx].status || 'Hadir').trim().toLowerCase();

    if (caregiverName && targetDate && shiftStatus !== 'cuti' && shiftStatus !== 'izin') {
      const check = computeCaregiverWeeklyWorkDays(caregiverName, targetDate, db.jadwalPengasuh, id);
      if (!check.canScheduleOnTargetDate) {
        return res.status(400).json({
          success: false,
          error: check.validationReason || `Pengasuh ${caregiverName} telah mencapai batas maksimal 5 hari kerja mengasuh minggu ini dan wajib libur 2 hari.`,
        });
      }
    }

    const updatedWithoutHash = {
      ...db.jadwalPengasuh[idx],
      ...payload,
      id,
      edited_by: actor?.id || actor?.name || 'Admin',
      edited_at: now,
      updated_at: now,
    };
    const updated = {
      ...updatedWithoutHash,
      data_hash: computeRecordHash(updatedWithoutHash),
    };
    db.jadwalPengasuh[idx] = updated;
    db.persistToDisk();
    db.recordAuditLog(
      actor?.name || 'Admin',
      actor?.role || 'admin',
      'UPDATE',
      'Jadwal Pengasuh',
      `Perubahan jadwal tugas pengasuh: ${updated.pengasuh} (${updated.jam_shift || updated.shift})`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete('/api/ruth/jadwal/:id', (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus data secara permanen.' });
      }
      const idx = db.jadwalPengasuh.findIndex((j) => j.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Jadwal tidak ditemukan' });
      const removed = db.jadwalPengasuh.splice(idx, 1)[0];
      db.persistToDisk();
      db.recordAuditLog(
        actor?.name || 'Admin',
        actor?.role || 'admin',
        'DELETE',
        'Jadwal Pengasuh',
        `Menghapus permanen jadwal shift: ${removed.nama_pengasuh || removed.pengasuh} (${removed.tanggal})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveRuthItem('Jadwal Pengasuh', id, actor?.name || 'Admin', actor?.role || 'admin', reason);
    if (!archived) return res.status(404).json({ error: 'Jadwal tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  // ===================== ARSIP ENDPOINTS (BOAS & RUTH) =====================

  // BOAS Archive
  app.get('/api/boas/arsip', (req, res) => {
    const actor = (req as any).user || getActorInfo(req);
    db.recordAuditLog(
      actor.name,
      actor.role,
      'READ',
      'Arsip BOAS',
      'Melihat rekam arsip berkas klinis BOAS'
    );
    res.json({ success: true, data: db.arsipBoas, items: db.arsipBoas });
  });

  app.post('/api/boas/arsip', (req, res) => {
    const { category, id, reason } = req.body;
    const actor = (req as any).user || getActorInfo(req);
    const archived = db.archiveBoasItem(category, id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Item tidak ditemukan untuk diarsipkan' });
    res.json({ success: true, data: archived });
  });

  app.post('/api/boas/arsip/:id/restore', (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || getActorInfo(req);
    if (!isBoasAdmin(actor)) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak memulihkan data arsip.' });
    }
    const success = db.restoreBoasItem(id, actor.name, actor.role);
    if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
    res.json({ success: true, message: 'Data berhasil dipulihkan dari arsip BOAS' });
  });

  app.delete('/api/boas/arsip/:id', (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || getActorInfo(req);
    if (!isBoasAdmin(actor)) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data arsip secara permanen.' });
    }
    const success = db.deleteBoasArchivedItem(id, actor.name, actor.role);
    if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
    res.json({ success: true, deletedId: id });
  });

  // RUTH Archive
  app.get('/api/ruth/arsip', (req, res) => {
    const actor = (req as any).user || getActorInfo(req);
    db.recordAuditLog(
      actor.name,
      actor.role,
      'READ',
      'Arsip RUTH',
      'Melihat rekam arsip RUTH'
    );
    res.json({ success: true, data: db.arsipRuth, items: db.arsipRuth });
  });

  app.post('/api/ruth/arsip', (req, res) => {
    const { category, id, reason } = req.body;
    const actor = (req as any).user || getActorInfo(req);
    const archived = db.archiveRuthItem(category, id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Item tidak ditemukan untuk diarsipkan' });
    res.json({ success: true, data: archived });
  });

  app.post('/api/ruth/arsip/:id/restore', (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || getActorInfo(req);
    if (!isRuthAdmin(actor)) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin RUTH yang berhak memulihkan data arsip.' });
    }
    const success = db.restoreRuthItem(id, actor.name, actor.role);
    if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
    res.json({ success: true, message: 'Data berhasil dipulihkan dari arsip RUTH' });
  });

  app.delete('/api/ruth/arsip/:id', (req, res) => {
    const { id } = req.params;
    const actor = (req as any).user || getActorInfo(req);
    if (!isRuthAdmin(actor)) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus data arsip secara permanen.' });
    }
    const success = db.deleteRuthArchivedItem(id, actor.name, actor.role);
    if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
    res.json({ success: true, deletedId: id });
  });

  // ===================== SECURITY & AUDIT ENDPOINTS =====================

  // Audit Logs (with tenant separation for BOAS vs RUTH)
  const handleAuditLogs = (req: express.Request, res: express.Response) => {
    const actor = (req as any).user || resolveActor(req);
    if (!actor) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Autentikasi diperlukan.' });
    }
    const hasAccess = actor.role === 'admin' || Boolean(actor.permissions?.can_view_audit_trail);
    if (!hasAccess) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Memerlukan izin Audit Trail dari Head Admin.' });
    }

    // Head Admin sees all global activity logs
    if (actor.role === 'admin') {
      return res.json({ success: true, logs: db.auditLogs });
    }

    // Tenant-isolated logs: BOAS admin only sees BOAS-relevant entries, RUTH admin only sees RUTH-relevant entries
    const isRuthActor = actor.mode === 'RUTH' || actor.role === 'counselor_ruth';
    const isBoasActor = actor.mode === 'BOAS' || actor.role === 'counselor_boas';

    const ruthTargets = new Set(['Pengasuh', 'Data Bayi', 'Jadwal Pengasuh', 'Arsip RUTH']);
    const boasTargets = new Set(['Penjadwalan Klien', 'Calon Konselor', 'Daftar Konselor', 'Laporan Sesi Konseling', 'Formulir Klien', 'Arsip BOAS']);

    const filteredLogs = db.auditLogs.filter((log) => {
      const targetStr = String(log.entity_type || (log as any).target || '');
      if (isRuthActor) {
        return ruthTargets.has(targetStr) || log.details?.includes('RUTH') || log.actor_role === 'counselor_ruth';
      }
      if (isBoasActor) {
        return boasTargets.has(targetStr) || log.details?.includes('BOAS') || log.actor_role === 'counselor_boas' || log.actor_role === 'boas_counselor';
      }
      return false;
    });

    res.json({ success: true, logs: filteredLogs });
  };
  app.get('/api/security/audit-logs', handleAuditLogs);

  // Encrypted Database Backups
  const handleGetBackups = (req: express.Request, res: express.Response) => {
    res.json({ success: true, backups: db.backups.map((b) => b.meta) });
  };
  app.get('/api/security/backups', handleGetBackups);

  const handleCreateBackup = (req: express.Request, res: express.Response) => {
    const actor = (req as any).user || resolveActor(req);
    if (!actor) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Autentikasi diperlukan.' });
    }
    const hasAccess = actor.role === 'admin' || Boolean(actor.permissions?.can_manage_backup);
    if (!hasAccess) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Memerlukan izin manajemen backup dari Head Admin.' });
    }
    const meta = db.createBackup(actor.name);
    db.recordAuditLog(
      actor.name,
      actor.role,
      'BACKUP_CREATE',
      'Database Backup',
      `Encrypted Database Backup dibuat: ${meta.filename} (${meta.id})`
    );
    res.status(201).json({ success: true, ...meta, meta });
  };
  app.post('/api/security/backup', handleCreateBackup);
  app.post('/api/security/backups', handleCreateBackup);

  const handleRestoreBackup = (req: express.Request, res: express.Response) => {
    const id = req.params.id || (db.backups.length > 0 ? db.backups[0].meta.id : '');
    const { passphrase } = req.body || {};
    const actor = (req as any).user || resolveActor(req);
    if (!actor) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Autentikasi diperlukan.' });
    }
    const hasAccess = actor.role === 'admin' || Boolean(actor.permissions?.can_manage_backup);
    if (!hasAccess) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Memerlukan izin manajemen backup dari Head Admin.' });
    }
    try {
      if (!id) {
        return res.status(400).json({ success: false, error: 'Tidak ada backup yang tersedia untuk dipulihkan.' });
      }
      const result = db.restoreBackup(id, passphrase);
      db.recordAuditLog(
        actor.name,
        actor.role,
        'BACKUP_RESTORE',
        'Database Backup',
        `Database berhasil di-restore dari backup ${id} (${result.recordsCount} records dipulihkan)`
      );
      res.json({ success: true, result });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message || 'Gagal memulihkan database' });
    }
  };
  app.post('/api/security/restore', handleRestoreBackup);
  app.post('/api/security/backups/:id/restore', handleRestoreBackup);

  // 8. Hash Integrity Verification Audit (includes daftarKonselor)
  const handleVerifyIntegrity = (req: express.Request, res: express.Response) => {
    const results = {
      penjadwalanKlien: db.penjadwalanKlien.map((k) => ({ id: k.id, nama: k.nama, valid: verifyRecordHash(k as any) })),
      calonKonselor: db.calonKonselor.map((c) => ({ id: c.id, nama: c.nama, valid: verifyRecordHash(c as any) })),
      daftarKonselor: db.daftarKonselor.map((dk) => ({ id: dk.id, nama: dk.nama, valid: verifyRecordHash(dk as any) })),
      laporanSesiKonseling: db.laporanSesiKonseling.map((r) => ({ id: r.id, inisial: r.inisial_klien, valid: verifyRecordHash(r as any) })),
      formulirKlien: db.formulirKlien.map((d) => ({ id: d.id, nama: d.nama_lengkap, valid: verifyRecordHash(d as any) })),
      dataPengasuh: db.dataPengasuh.map((p) => ({ id: p.id, nama: p.nama, valid: verifyRecordHash(p as any) })),
      dataBayi: db.dataBayi.map((b) => ({ id: b.id, nama: b.nama, valid: verifyRecordHash(b as any) })),
      jadwalPengasuh: db.jadwalPengasuh.map((j) => ({ id: j.id, pengasuh: j.pengasuh, valid: verifyRecordHash(j as any) })),
    };

    const allChecked = [
      ...results.penjadwalanKlien,
      ...results.calonKonselor,
      ...results.daftarKonselor,
      ...results.laporanSesiKonseling,
      ...results.formulirKlien,
      ...results.dataPengasuh,
      ...results.dataBayi,
      ...results.jadwalPengasuh,
    ];

    const totalValid = allChecked.filter((x) => x.valid).length;
    const isCompromised = totalValid !== allChecked.length;
    const actor = (req as any).user || getActorInfo(req);

    db.recordAuditLog(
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
  };
  app.get('/api/security/verify-integrity', handleVerifyIntegrity);

  // 3. System Utility: Clear All Dummy Data (Restricted to Head Admin & disabled in production)
  app.post(['/api/system/clear-dummy-data', '/api/system/clear-all-data'], requireHeadAdmin, (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({
        success: false,
        error: 'Tindakan Ditolak: Endpoint pembersihan data sistem dinonaktifkan di production.',
      });
    }

    const actor = (req as any).user || getActorInfo(req);
    db.clearAllDummyData();
    db.recordAuditLog(
      actor.name,
      actor.role,
      'DELETE',
      'Audit Trail',
      'Seluruh data dummy berhasil dihapus dari sistem oleh Head Admin.'
    );

    res.json({
      success: true,
      message: 'Seluruh data dummy berhasil dihapus!',
      dataBayiCount: db.dataBayi.length,
      jadwalPengasuhCount: db.jadwalPengasuh.length,
      penjadwalanKlienCount: db.penjadwalanKlien.length,
      formulirKlienCount: db.formulirKlien.length,
      daftarKonselorCount: db.daftarKonselor.length,
    });
  });

  // 3. System Utility: Reset & Seed Dummy Data (Restricted to Head Admin & disabled in production)
  app.post(
    ['/api/system/seed-dummy-data', '/api/system/generate-dummy-data', '/api/dev/seed-dummy-data', '/api/system/reset-dummy-data'],
    requireHeadAdmin,
    (req, res) => {
      if (process.env.NODE_ENV === 'production') {
        return res.status(403).json({
          success: false,
          error: 'Tindakan Ditolak: Endpoint seeding data sistem dinonaktifkan di production.',
        });
      }

      const actor = (req as any).user || getActorInfo(req);
      db.resetAndSeedDummyData();
      db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Audit Trail',
        'Data dummy pengujian berhasil dimuat ulang oleh Head Admin.'
      );

      res.json({
        success: true,
        message: 'Data dummy pengujian berhasil dimuat (Siti Rahmawati dijadwalkan 6 hari kerja minggu ini)!',
        dataBayiCount: db.dataBayi.length,
        dataPengasuhCount: db.dataPengasuh.length,
        jadwalPengasuhCount: db.jadwalPengasuh.length,
        penjadwalanKlienCount: db.penjadwalanKlien.length,
        formulirKlienCount: db.formulirKlien.length,
        daftarKonselorCount: db.daftarKonselor.length,
      });
    }
  );

  // Centralized Error-Handling Middleware for API routes to avoid leaking internal paths and stack traces
  app.use('/api', (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('[API ERROR]', err);
    if (res.headersSent) {
      return next(err);
    }
    const statusCode = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    res.status(statusCode).json({
      success: false,
      error: statusCode === 500 ? 'Terjadi kesalahan sistem internal. Silakan hubungi Administrator.' : (err.message || 'Permintaan gagal diproses.'),
    });
  });

  // 404 handler specifically for API routes to never return HTML to fetch()
  app.all('/api/*', (req, res) => {
    res.status(404).json({ error: `API route ${req.method} ${req.path} not found` });
  });


  // Vite middleware for development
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
