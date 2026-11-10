import crypto from 'node:crypto';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { db, PRESET_USERS } from './server/db.ts';
import { computeRecordHash, verifyRecordHash, createAuthToken, verifyAuthToken } from './server/crypto.ts';
import { UserRole, DBDATAGRAM_RELATIONS, UserAccount, PasswordResetRequest } from './src/types.ts';
import { DBDATAGRAM_TABLES, generateSqlDdlSchema } from './src/schema/dbdiagram.ts';
import { computeCaregiverWeeklyWorkDays } from './src/utils/shiftCoverage.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Production-grade security headers with Helmet (configured safe for AI Studio preview iframe)
  app.use(
    helmet({
      contentSecurityPolicy: false, // Preserves Vite inline scripts and styles
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      frameguard: false, // Preserves AI Studio / Cloud Run iframe embedding
    })
  );

  // Additional defensive headers: Prevent MIME-type sniffing and excessive referrer leakage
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

  // Cross-Origin Resource Sharing (CORS) for Cloudflare Pages, Workers & custom domains
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-role, x-user-id, x-auth-token');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // Rate Limiting: Mitigate brute-force credential attacks and API abuse
  const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 25, // max 25 login attempts per 15 min per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: 'Terlalu banyak percobaan masuk dari alamat IP ini. Harap tunggu beberapa saat sebelum mencoba kembali demi keamanan akun.',
    },
  });

  const forgotPasswordRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10, // max 10 requests per 15 min per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: 'Terlalu banyak permohonan reset password. Harap tunggu beberapa saat sebelum mencoba kembali.',
    },
  });

  const apiGeneralLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 800, // generous 800 requests/min per IP
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: 'Batas frekuensi panggilan API terlampaui. Harap perlambat request Anda.',
    },
  });

  app.use('/api/', apiGeneralLimiter);

  // Normalize and sanitize any nested items in DatabaseStore on startup
  const sanitizeStore = (list: any[]) => {
    return list.map((entry) => {
      if (entry && entry.item && typeof entry.item === 'object') {
        const inner = entry.item;
        return {
          ...entry,
          ...inner,
          id: entry.id || inner.id || `item-${Date.now()}`,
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
  db.laporanSesiKonseling = sanitizeStore(db.laporanSesiKonseling);
  db.formulirKlien = sanitizeStore(db.formulirKlien);
  db.arsipBoas = sanitizeStore(db.arsipBoas);
  db.dataPengasuh = sanitizeStore(db.dataPengasuh);
  db.dataBayi = sanitizeStore(db.dataBayi);
  db.jadwalPengasuh = sanitizeStore(db.jadwalPengasuh);
  db.arsipRuth = sanitizeStore(db.arsipRuth);

  // Fallback default user (Admin)
  let currentUser = db.getUsers()[0] || PRESET_USERS[0];

  // Cryptographically collision-resistant ID generator
  const generateSecureId = (prefix: string): string => {
    const rand = crypto.randomBytes(4).toString('hex');
    return prefix + '-' + Date.now() + '-' + rand;
  };

  // Helper to safely resolve the authenticated actor for the current request
  const resolveActor = (req: express.Request): UserAccount => {
    // 1. Check Bearer token, x-auth-token header, or request body token
    const authHeader = req.headers['authorization'] || (req.headers['x-auth-token'] as string);
    const rawToken = authHeader || req.body?.token;
    if (rawToken) {
      const token = typeof rawToken === 'string' && rawToken.startsWith('Bearer ')
        ? rawToken.slice(7)
        : String(rawToken);
      const verified = verifyAuthToken(token);
      if (verified && verified.id) {
        const realUser = db.getUsers().find((u) => u.id === verified.id);
        if (realUser) {
          // Token Revocation Enforcement: Invalidate tokens issued prior to password or role changes
          const userTokenVer = realUser.token_version || 1;
          const tokenVer = verified.token_version || 1;
          if (tokenVer >= userTokenVer) {
            return realUser;
          }
        }
      }
    }

    // 2. In non-production development environments, support client-supplied actor for quick testing
    if (process.env.NODE_ENV !== 'production') {
      const actorId = req.body?.actor?.id || (req.headers['x-user-id'] as string);
      if (actorId) {
        const realUser = db.getUsers().find((u) => u.id === actorId);
        if (realUser) return realUser;
      }

      const actorUsername = req.body?.actor?.username || (req.headers['x-user-username'] as string);
      if (actorUsername) {
        const realUser = db.getUsers().find((u) => u.username.toLowerCase() === String(actorUsername).toLowerCase());
        if (realUser) return realUser;
      }

      return currentUser;
    }

    // 3. In production, unauthenticated requests get a restricted guest account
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

  // Auth Endpoints
  app.post('/api/auth/login', authRateLimiter, (req, res) => {
    const { username, password } = req.body || {};
    const trimmedUser = String(username || '').trim();
    const trimmedPass = String(password || '');

    const matched = db.verifyUserCredentials(trimmedUser, trimmedPass);

    if (!matched) {
      return res.status(401).json({
        success: false,
        error: 'Username atau password salah.',
      });
    }

    currentUser = matched;
    const safeUser = db.sanitizeUser(matched);
    const token = createAuthToken(safeUser);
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

  app.get('/api/auth/me', (req, res) => {
    const actor = resolveActor(req);
    res.json({
      user: db.sanitizeUser(actor),
      availableUsers: db.getSafeUsers(),
    });
  });

  app.get('/api/auth/users', (req, res) => {
    res.json({
      users: db.getSafeUsers(),
    });
  });

  // Create new user account (BOAS or RUTH) - accessible by authorized admins
  app.post('/api/auth/users', (req, res) => {
    const actor = resolveActor(req);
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
    if (db.getUsers().some((u) => u.username.toLowerCase() === trimmedUser.toLowerCase())) {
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

    db.createUser(newUser);
    db.recordAuditLog(
      actor.name || 'Admin',
      actor.role || 'admin',
      'CREATE',
      'Audit Trail',
      `Membuat akun pengguna baru: ${newUser.username} (${newUser.name}, Peran: ${newUser.role}, Mode: ${newUser.mode})`
    );

    res.json({
      success: true,
      user: newUser,
      message: `Akun ${newUser.username} berhasil dibuat untuk yayasan ${newUser.mode}.`,
    });
  });

  // Update user password
  app.put('/api/auth/users/:id/password', (req, res) => {
    const { id } = req.params;
    const { newPassword } = req.body || {};
    const requestingUser = resolveActor(req);

    const targetUser = db.getUsers().find((u) => u.id === id);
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

    // Normal admin for BOAS and RUTH cannot reset password of Head Admin
    if (targetUser.role === 'admin' && requestingUser.role !== 'admin' && !isSelf) {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Hanya Head Admin yang berhak mereset password akun Head Admin.',
      });
    }

    if (!newPassword || String(newPassword).trim().length < 6) {
      return res.status(400).json({ success: false, error: 'Password baru minimal 6 karakter demi keamanan akun.' });
    }
    const success = db.updateUserPassword(id, String(newPassword).trim());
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
  app.put('/api/auth/users/:id', (req, res) => {
    const { id } = req.params;
    const { role, permissions, mode, name, email, account_type } = req.body || {};
    const requestingUser = resolveActor(req);

    if (requestingUser.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Hanya Head Admin yang berhak mengelola peran dan hak akses akun.',
      });
    }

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
  app.delete('/api/auth/users/:id', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);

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

  // Forgot password request from login screen
  app.post('/api/auth/forgot-password', forgotPasswordRateLimiter, (req, res) => {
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

    const resetReq: PasswordResetRequest = {
      id: `rst-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      username: matchedUser ? matchedUser.username : inputVal,
      nama: matchedUser ? matchedUser.name : inputVal,
      email: matchedUser ? matchedUser.email : (inputVal.includes('@') ? inputVal : ''),
      mode: matchedUser ? matchedUser.mode : 'ALL',
      status: 'Menunggu Reset',
      catatan: catatan || 'Permintaan reset password diajukan dari halaman login.',
      created_at: new Date().toISOString(),
    };

    db.createPasswordResetRequest(resetReq);
    db.recordAuditLog(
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
  });

  // List password reset requests
  app.get('/api/auth/password-reset-requests', (req, res) => {
    res.json({
      success: true,
      requests: db.getPasswordResetRequests(),
    });
  });

  // Resolve password reset request (set new password)
  app.post('/api/auth/password-reset-requests/:id/resolve', (req, res) => {
    const { id } = req.params;
    const { newPassword, resolvedBy, actor } = req.body || {};
    const requestingUser = resolveActor(req);

    const isAuthorizedAdmin = requestingUser.role === 'admin' || requestingUser.role === 'counselor_boas' || requestingUser.role === 'counselor_ruth' || requestingUser.account_type === 'admin';
    if (!isAuthorizedAdmin) {
      return res.status(403).json({
        success: false,
        error: 'Akses Ditolak: Hanya Administrator yang berwenang untuk mereset password akun pengguna.',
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

  // Schema & Relational Database Architecture endpoint (dbdiagram integration)
  app.get('/api/schema/dbdiagram', (req, res) => {
    res.json({
      success: true,
      tables: DBDATAGRAM_TABLES,
      relations: DBDATAGRAM_RELATIONS,
      sql_ddl: generateSqlDdlSchema(),
    });
  });

  app.post('/api/auth/switch', (req, res) => {
    const actor = resolveActor(req);
    if (process.env.NODE_ENV === 'production' && actor.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Fitur ganti akun langsung diproteksi hanya untuk Head Admin.' });
    }
    const { userId } = req.body;
    const target = db.getUsers().find((u) => u.id === userId);
    if (target) {
      currentUser = target;
      const safe = db.sanitizeUser(target);
      const token = createAuthToken(safe);
      db.recordAuditLog(
        target.name,
        target.role,
        'READ',
        'Penjadwalan Klien',
        `User login / switch role to ${target.name} (${target.role})`
      );
      return res.json({ success: true, user: safe, token });
    }
    return res.status(404).json({ error: 'User not found' });
  });

  // Role-Based Access Control Middleware Enforcing Strict Separation
  app.use('/api/boas', (req, res, next) => {
    const actor = resolveActor(req);
    if (process.env.NODE_ENV === 'production' && actor.role === 'security_auditor') {
      return res.status(401).json({
        success: false,
        error: 'Autentikasi Diperlukan: Silakan login terlebih dahulu untuk mengakses data BOAS.',
      });
    }
    if (actor.role === 'counselor_ruth') {
      return res.status(403).json({ 
        success: false, 
        error: 'Akses Ditolak: Pengasuh RUTH tidak memiliki izin mengakses data konseling BOAS.' 
      });
    }
    next();
  });

  app.use('/api/ruth', (req, res, next) => {
    const actor = resolveActor(req);
    if (process.env.NODE_ENV === 'production' && actor.role === 'security_auditor') {
      return res.status(401).json({
        success: false,
        error: 'Autentikasi Diperlukan: Silakan login terlebih dahulu untuk mengakses data RUTH.',
      });
    }
    if (actor.role === 'counselor_boas') {
      return res.status(403).json({ 
        success: false, 
        error: 'Akses Ditolak: Counselor BOAS tidak memiliki izin mengakses data RUTH.' 
      });
    }
    next();
  });

  app.use('/api/security', (req, res, next) => {
    const actor = resolveActor(req);
    const hasSecurityAccess =
      actor.role === 'admin' ||
      actor.role === 'counselor_boas' ||
      actor.role === 'counselor_ruth' ||
      Boolean(actor.permissions?.can_view_audit_trail) ||
      Boolean(actor.permissions?.can_manage_backup);

    if (!hasSecurityAccess) {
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
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'READ',
      'Penjadwalan Klien',
      'Mengakses daftar ringkasan penjadwalan klien dan status triase'
    );
    res.json({ success: true, data: db.penjadwalanKlien });
  });

  app.post(['/api/boas/penjadwalan-klien', '/api/boas/klien'], (req, res) => {
    const raw = req.body.item || req.body;
    const actor = resolveActor(req);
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
    const id = generateSecureId("kln");
    const now = new Date().toISOString();
    const autoStatusSesi = computeAutoStatusSesi({ ...newKlien, id });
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

    db.recordAuditLog(
      actor.name,
      actor.role,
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
    const actor = resolveActor(req);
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
      edited_by: actor.id || actor.name,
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

    db.recordAuditLog(
      actor.name,
      actor.role,
      'UPDATE',
      'Penjadwalan Klien',
      `Memperbarui penjadwalan klien: ${updated.nama} (Triase: ${updated.status_triase}, Sesi: ${updated.status_sesi})`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete(['/api/boas/penjadwalan-klien/:id', '/api/boas/klien/:id'], (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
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
      db.recordAuditLog(
        actor.name,
        actor.role,
        'DELETE',
        'Penjadwalan Klien',
        `Menghapus permanen data penjadwalan klien: ${removed.nama} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveBoasItem('Penjadwalan Klien', id, actor.name, actor.role, reason);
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

    const id = generateSecureId("kln-gform");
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
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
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

    const id = generateSecureId("ck-gform");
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
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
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
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'READ',
      'Calon Konselor',
      'Melihat daftar data calon konselor dan status seleksi'
    );
    res.json({ success: true, data: db.calonKonselor });
  });

  app.post('/api/boas/calon-konselor', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = resolveActor(req);
    const { item: _i, actor: _a, ...newCalon } = raw;
    const id = generateSecureId("ck");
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
    db.calonKonselor.unshift(item);
    db.recordAuditLog(
      actor.name,
      actor.role,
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
    const actor = resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const updatedWithoutHash = {
      ...db.calonKonselor[idx],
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
    db.calonKonselor[idx] = updated;
    db.recordAuditLog(
      actor.name,
      actor.role,
      'UPDATE',
      'Calon Konselor',
      `Memperbarui data calon konselor: ${updated.nama} (${updated.status_seleksi})`,
      id
    );

    // Auto-add to Daftar Konselor if status is 'Lolos Seleksi'
    if (updated.status_seleksi === 'Lolos Seleksi') {
      const alreadyIn = db.daftarKonselor.some((k) => k.asal_calon_id === id || k.nama.toLowerCase() === updated.nama.toLowerCase());
      if (!alreadyIn) {
        const konselorItem = {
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
        db.daftarKonselor.unshift(konselorItem);
        db.recordAuditLog(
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
  });

  app.delete('/api/boas/calon-konselor/:id', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.' });
      }
      const idx = db.calonKonselor.findIndex((c) => c.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Calon konselor tidak ditemukan' });
      const removed = db.calonKonselor.splice(idx, 1)[0];
      db.recordAuditLog(
        actor.name,
        actor.role,
        'DELETE',
        'Calon Konselor',
        `Menghapus permanen calon konselor: ${removed.nama} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveBoasItem('Calon Konselor', id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Calon konselor tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  // 2b. DAFTAR KONSELOR (Verified Counselors)
  app.get('/api/boas/daftar-konselor', (req, res) => {
    res.json({ success: true, data: db.daftarKonselor });
  });

  app.post('/api/boas/daftar-konselor', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = resolveActor(req);
    const { item: _i, actor: _a, ...newKonselor } = raw;
    const id = generateSecureId("dk");
    const now = new Date().toISOString();
    const item = {
      ...newKonselor,
      id,
      status_aktif: newKonselor.status_aktif || 'Aktif',
      edited_by: actor.id || actor.name,
      edited_at: now,
      created_at: now,
      updated_at: now,
    };
    db.daftarKonselor.unshift(item);
    db.recordAuditLog(
      actor.name,
      actor.role,
      'CREATE',
      'Daftar Konselor' as any,
      `Menambahkan konselor baru ke daftar: ${item.nama}`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  app.put('/api/boas/daftar-konselor/:id', (req, res) => {
    const { id } = req.params;
    let idx = db.daftarKonselor.findIndex((k) => k.id === id);

    const now = new Date().toISOString();
    const rawUpdates = req.body.updates || req.body.item || req.body;
    const actor = resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    if (idx === -1 && payload.nama) {
      const clean = (s: string) => s.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const targetClean = clean(payload.nama);
      idx = db.daftarKonselor.findIndex((k) => clean(k.nama) === targetClean || clean(k.nama).includes(targetClean) || targetClean.includes(clean(k.nama)));
    }

    if (idx === -1) {
      const newItem = {
        ...payload,
        id: id.startsWith('temp-') ? `dk-${Date.now()}` : id,
        nama: payload.nama || 'Konselor BOAS',
        status_aktif: payload.status_aktif || 'Aktif',
        edited_by: actor.id || actor.name,
        edited_at: now,
        created_at: now,
        updated_at: now,
      };
      db.daftarKonselor.unshift(newItem);
      db.recordAuditLog(
        actor.name,
        actor.role,
        'CREATE',
        'Daftar Konselor' as any,
        `Mendaftarkan profil konselor baru dari akun: ${newItem.nama}`,
        newItem.id
      );
      return res.json({ success: true, data: newItem, ...newItem });
    }

    const updated = {
      ...db.daftarKonselor[idx],
      ...payload,
      id: db.daftarKonselor[idx].id,
      edited_by: actor.id || actor.name,
      edited_at: now,
      updated_at: now,
    };
    db.daftarKonselor[idx] = updated;
    db.recordAuditLog(
      actor.name,
      actor.role,
      'UPDATE',
      'Daftar Konselor' as any,
      `Memperbarui profil konselor: ${updated.nama} (${updated.status_aktif})`,
      updated.id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete('/api/boas/daftar-konselor/:id', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.' });
      }
      const idx = db.daftarKonselor.findIndex((k) => k.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Konselor tidak ditemukan' });
      const removed = db.daftarKonselor.splice(idx, 1)[0];
      db.recordAuditLog(
        actor.name,
        actor.role,
        'DELETE',
        'Daftar Konselor' as any,
        `Menghapus permanen profil konselor: ${removed.nama} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveBoasItem('Daftar Konselor', id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Konselor tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  // 2c. FOLDERS KLIEN (For Foldering System in Laporan Sesi Konseling)
  app.get('/api/boas/folders-klien', (req, res) => {
    res.json({ success: true, data: db.foldersKlien });
  });

  app.post('/api/boas/folders-klien', (req, res) => {
    const actor = resolveActor(req);
    if (actor.role === 'security_auditor') {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Diperlukan hak akses klinis BOAS.' });
    }
    const raw = req.body.item || req.body;
    const { item: _i, actor: _a, ...newFolder } = raw;
    const id = generateSecureId("fld");
    const now = new Date().toISOString();
    const item = {
      ...newFolder,
      id,
      created_at: now,
      updated_at: now,
    };
    db.foldersKlien.unshift(item);
    db.recordAuditLog(
      actor.name,
      actor.role,
      'CREATE',
      'Laporan Sesi Konseling',
      `Membuat folder berkas klien baru: ${item.nama_folder || item.nama_klien}`,
      id
    );
    res.status(201).json({ success: true, data: item, ...item });
  });

  app.delete('/api/boas/folders-klien/:id', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
    if (!isBoasAdmin(actor)) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus berkas folder klien.' });
    }
    const idx = db.foldersKlien.findIndex((f) => f.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Folder tidak ditemukan' });
    const removed = db.foldersKlien.splice(idx, 1)[0];
    db.recordAuditLog(
      actor.name,
      actor.role,
      'DELETE',
      'Laporan Sesi Konseling',
      `Menghapus folder berkas klien: ${removed.nama_folder || removed.nama_klien} (${id})`,
      id
    );
    res.json({ success: true, deletedId: id });
  });

  // 3. Laporan Sesi Konseling
  app.get(['/api/boas/laporan-sesi-konseling', '/api/boas/riwayat-konselor'], (req, res) => {
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'READ',
      'Laporan Sesi Konseling',
      'Membuka rekam medis laporan sesi konseling (PHI Protected)'
    );
    res.json({ success: true, data: db.laporanSesiKonseling });
  });

  app.post(['/api/boas/laporan-sesi-konseling', '/api/boas/riwayat-konselor'], (req, res) => {
    const raw = req.body.item || req.body;
    const actor = resolveActor(req);
    const { item: _i, actor: _a, ...newLaporan } = raw;
    const id = generateSecureId("rwk");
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
    db.laporanSesiKonseling.unshift(item);
    syncAllPenjadwalanStatusSesi();
    db.recordAuditLog(
      actor.name,
      actor.role,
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
    const actor = resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const updatedWithoutHash = {
      ...db.laporanSesiKonseling[idx],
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
    db.laporanSesiKonseling[idx] = updated;
    syncAllPenjadwalanStatusSesi();
    db.recordAuditLog(
      actor.name,
      actor.role,
      'UPDATE',
      'Laporan Sesi Konseling',
      `Memperbarui catatan klinis sesi inisial ${updated.inisial_klien}`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete(['/api/boas/laporan-sesi-konseling/:id', '/api/boas/riwayat-konselor/:id'], (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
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
      db.recordAuditLog(
        actor.name,
        actor.role,
        'DELETE',
        'Laporan Sesi Konseling',
        `Menghapus permanen rekam sesi konseling: Inisial ${removed.inisial_klien} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveBoasItem('Laporan Sesi Konseling', id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Laporan sesi tidak ditemukan' });
    syncAllPenjadwalanStatusSesi();
    res.json({ success: true, deletedId: id, archived });
  });

  // 4. Formulir Klien (Intake Form & GForm)
  app.get(['/api/boas/formulir-klien', '/api/boas/daftar-klien'], (req, res) => {
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'READ',
      'Formulir Klien',
      'Melihat arsip formulir klien dan informed consent'
    );
    res.json({ success: true, data: db.formulirKlien });
  });

  app.post(['/api/boas/formulir-klien', '/api/boas/daftar-klien'], (req, res) => {
    const raw = req.body.item || req.body;
    const actor = resolveActor(req);
    const { item: _i, actor: _a, ...newFormulir } = raw;
    const id = generateSecureId("dft");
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
    db.formulirKlien.unshift(item);
    db.recordAuditLog(
      actor.name,
      actor.role,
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
    const actor = resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const updatedWithoutHash = sanitizeRuthClientRecord({
      ...db.formulirKlien[idx],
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
    db.formulirKlien[idx] = updated;
    db.recordAuditLog(
      actor.name,
      actor.role,
      'UPDATE',
      'Formulir Klien',
      `Memperbarui formulir klien: ${updated.nama_lengkap}`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete(['/api/boas/formulir-klien/:id', '/api/boas/daftar-klien/:id'], (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isBoasAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin BOAS yang berhak menghapus data secara permanen.' });
      }
      const idx = db.formulirKlien.findIndex((d) => d.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Data formulir klien tidak ditemukan' });
      const removed = db.formulirKlien.splice(idx, 1)[0];
      db.recordAuditLog(
        actor.name,
        actor.role,
        'DELETE',
        'Formulir Klien',
        `Menghapus permanen berkas formulir intake klien: ${removed.nama_lengkap} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveBoasItem('Formulir Klien', id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Data formulir klien tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  const handleGFormSync = (req: express.Request, res: express.Response) => {
    const pulledRecords = db.pullGoogleFormsResponses();
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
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
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'READ',
      'Pengasuh',
      'Melihat daftar data pengasuh dan status aktifitas'
    );
    res.json({ success: true, data: db.dataPengasuh });
  });

  app.post('/api/ruth/pengasuh', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = resolveActor(req);
    const { item: _i, actor: _a, ...newPengasuh } = raw;
    const id = generateSecureId("pgs");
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
    db.dataPengasuh.unshift(item);
    db.recordAuditLog(
      actor.name,
      actor.role,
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
    const actor = resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const updatedWithoutHash = {
      ...db.dataPengasuh[idx],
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
    db.dataPengasuh[idx] = updated;
    db.recordAuditLog(
      actor.name,
      actor.role,
      'UPDATE',
      'Pengasuh',
      `Memperbarui data pengasuh: ${updated.nama} (Status: ${updated.status})`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete('/api/ruth/pengasuh/:id', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus data secara permanen.' });
      }
      const idx = db.dataPengasuh.findIndex((p) => p.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Pengasuh tidak ditemukan' });
      const removed = db.dataPengasuh.splice(idx, 1)[0];
      db.recordAuditLog(
        actor.name,
        actor.role,
        'DELETE',
        'Pengasuh',
        `Menghapus permanen data pengasuh: ${removed.nama} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveRuthItem('Data Pengasuh', id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Pengasuh tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  // 2. Data Bayi
  app.get('/api/ruth/bayi', (req, res) => {
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'READ',
      'Data Bayi',
      'Melihat daftar catatan bayi asuhan RUTH'
    );
    res.json({ success: true, data: db.dataBayi });
  });

  app.post('/api/ruth/bayi', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = resolveActor(req);
    const { item: _i, actor: _a, ...newBayi } = raw;
    const id = generateSecureId("by");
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
    db.dataBayi.unshift(item);
    db.recordAuditLog(
      actor.name,
      actor.role,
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
    const actor = resolveActor(req);
    const { updates: _u, item: _i, actor: _a, ...payload } = rawUpdates;

    const updatedWithoutHash = {
      ...db.dataBayi[idx],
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
    db.dataBayi[idx] = updated;
    db.recordAuditLog(
      actor.name,
      actor.role,
      'UPDATE',
      'Data Bayi',
      `Memperbarui status bayi: ${updated.nama} (${updated.status})`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete('/api/ruth/bayi/:id', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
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
      db.recordAuditLog(
        actor.name,
        actor.role,
        'DELETE',
        'Data Bayi',
        `Menghapus permanen data bayi: ${removed.nama} (${id})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, purged: true, permanent: true, item: removed });
    }

    const archived = db.archiveRuthItem('Data Bayi', id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Data bayi tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  // 3. Jadwal Pengasuh
  app.get('/api/ruth/jadwal', (req, res) => {
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'READ',
      'Jadwal Pengasuh',
      'Melihat jadwal shift tugas pengasuh dan alokasi bayi'
    );
    res.json({ success: true, data: db.jadwalPengasuh });
  });

  app.post('/api/ruth/jadwal', (req, res) => {
    const raw = req.body.item || req.body;
    const actor = resolveActor(req);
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

    const id = generateSecureId("jdw");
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
    db.jadwalPengasuh.unshift(item);
    db.recordAuditLog(
      actor.name,
      actor.role,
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
    const actor = resolveActor(req);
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
      edited_by: actor.id || actor.name,
      edited_at: now,
      updated_at: now,
    };
    const updated = {
      ...updatedWithoutHash,
      data_hash: computeRecordHash(updatedWithoutHash),
    };
    db.jadwalPengasuh[idx] = updated;
    db.recordAuditLog(
      actor.name,
      actor.role,
      'UPDATE',
      'Jadwal Pengasuh',
      `Perubahan jadwal tugas pengasuh: ${updated.pengasuh} (${updated.jam_shift || updated.shift})`,
      id
    );
    res.json({ success: true, data: updated, ...updated });
  });

  app.delete('/api/ruth/jadwal/:id', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
    const reason = req.body?.reason;
    const isPermanent = Boolean(req.body?.permanent || req.body?.isPermanent || req.body?.withoutTrace);

    if (isPermanent) {
      if (!isRuthAdmin(actor)) {
        return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Admin RUTH yang berhak menghapus data secara permanen.' });
      }
      const idx = db.jadwalPengasuh.findIndex((j) => j.id === id);
      if (idx === -1) return res.status(404).json({ error: 'Jadwal tidak ditemukan' });
      const removed = db.jadwalPengasuh.splice(idx, 1)[0];
      db.recordAuditLog(
        actor.name,
        actor.role,
        'DELETE',
        'Jadwal Pengasuh',
        `Menghapus permanen jadwal shift: ${removed.nama_pengasuh || removed.pengasuh} (${removed.tanggal})${reason ? ` - Alasan: ${reason}` : ''}`,
        id
      );
      return res.json({ success: true, deletedId: id, permanent: true, item: removed });
    }

    const archived = db.archiveRuthItem('Jadwal Pengasuh', id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Jadwal tidak ditemukan' });
    res.json({ success: true, deletedId: id, archived });
  });

  // ===================== ARSIP ENDPOINTS (BOAS & RUTH) =====================

  // BOAS Archive
  app.get('/api/boas/arsip', (req, res) => {
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'READ',
      'Arsip BOAS',
      'Melihat rekam arsip berkas klinis BOAS'
    );
    res.json({ success: true, data: db.arsipBoas, items: db.arsipBoas });
  });

  app.post('/api/boas/arsip', (req, res) => {
    const { category, id, reason } = req.body;
    const actor = resolveActor(req);
    const archived = db.archiveBoasItem(category, id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Item tidak ditemukan untuk diarsipkan' });
    res.json({ success: true, data: archived });
  });

  app.post('/api/boas/arsip/:id/restore', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
    const success = db.restoreBoasItem(id, actor.name, actor.role);
    if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
    res.json({ success: true, message: 'Data berhasil dipulihkan dari arsip BOAS' });
  });

  app.delete('/api/boas/arsip/:id', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
    const success = db.deleteBoasArchivedItem(id, actor.name, actor.role);
    if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
    res.json({ success: true, deletedId: id });
  });

  // RUTH Archive
  app.get('/api/ruth/arsip', (req, res) => {
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'READ',
      'Arsip RUTH',
      'Melihat rekam arsip RUTH'
    );
    res.json({ success: true, data: db.arsipRuth, items: db.arsipRuth });
  });

  app.post('/api/ruth/arsip', (req, res) => {
    const { category, id, reason } = req.body;
    const actor = resolveActor(req);
    const archived = db.archiveRuthItem(category, id, actor.name, actor.role, reason);
    if (!archived) return res.status(404).json({ error: 'Item tidak ditemukan untuk diarsipkan' });
    res.json({ success: true, data: archived });
  });

  app.post('/api/ruth/arsip/:id/restore', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
    const success = db.restoreRuthItem(id, actor.name, actor.role);
    if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
    res.json({ success: true, message: 'Data berhasil dipulihkan dari arsip RUTH' });
  });

  app.delete('/api/ruth/arsip/:id', (req, res) => {
    const { id } = req.params;
    const actor = resolveActor(req);
    const success = db.deleteRuthArchivedItem(id, actor.name, actor.role);
    if (!success) return res.status(404).json({ error: 'Item arsip tidak ditemukan' });
    res.json({ success: true, deletedId: id });
  });

  // ===================== SECURITY & AUDIT ENDPOINTS =====================

  // Audit Logs
  const handleAuditLogs = (req: express.Request, res: express.Response) => {
    const actor = resolveActor(req);
    const hasAccess = actor.role === 'admin' || Boolean(actor.permissions?.can_view_audit_trail);
    if (!hasAccess) {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Memerlukan izin Audit Trail dari Head Admin.' });
    }
    res.json({ success: true, logs: db.auditLogs });
  };
  app.get('/api/security/audit-logs', handleAuditLogs);

  // Encrypted Database Backups
  const handleGetBackups = (req: express.Request, res: express.Response) => {
    res.json({ success: true, backups: db.backups.map((b) => b.meta) });
  };
  app.get('/api/security/backups', handleGetBackups);

  const handleCreateBackup = (req: express.Request, res: express.Response) => {
    const actor = resolveActor(req);
    const { passphrase } = req.body || {};
    const { meta, packageData } = db.createBackup(actor.name, passphrase);
    db.recordAuditLog(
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
  };
  app.post('/api/security/backup', handleCreateBackup);
  app.post('/api/security/backups', handleCreateBackup);

  // Direct download endpoint for backup JSON file
  app.get(['/api/security/backup/download', '/api/security/backups/:id/download'], (req, res) => {
    const actor = resolveActor(req);
    const id = req.params.id || (db.backups.length > 0 ? db.backups[0].meta.id : '');
    const found = db.backups.find((b) => b.meta.id === id) || db.backups[0];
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
  });

  const handleRestoreBackup = (req: express.Request, res: express.Response) => {
    const { passphrase, encryptedData, id: bodyId } = req.body || {};
    const id = req.params.id || bodyId || (encryptedData ? encryptedData : (db.backups.length > 0 ? db.backups[0].meta.id : ''));
    const actor = resolveActor(req);
    try {
      if (!id) {
        return res.status(400).json({ success: false, error: 'Tidak ada data cadangan yang tersedia untuk dipulihkan.' });
      }
      const result = db.restoreBackup(id, passphrase);
      const backupIdentifier = typeof id === 'string' ? id : 'snapshot-upload';
      db.recordAuditLog(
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
  };
  app.post('/api/security/restore', handleRestoreBackup);
  app.post('/api/security/backups/:id/restore', handleRestoreBackup);

  // Hash Integrity Verification Audit
  const handleVerifyIntegrity = (req: express.Request, res: express.Response) => {
    const results = {
      penjadwalanKlien: db.penjadwalanKlien.map((k) => ({ id: k.id, nama: k.nama, valid: verifyRecordHash(k as any) })),
      calonKonselor: db.calonKonselor.map((c) => ({ id: c.id, nama: c.nama, valid: verifyRecordHash(c as any) })),
      laporanSesiKonseling: db.laporanSesiKonseling.map((r) => ({ id: r.id, inisial: r.inisial_klien, valid: verifyRecordHash(r as any) })),
      formulirKlien: db.formulirKlien.map((d) => ({ id: d.id, nama: d.nama_lengkap, valid: verifyRecordHash(d as any) })),
      dataPengasuh: db.dataPengasuh.map((p) => ({ id: p.id, nama: p.nama, valid: verifyRecordHash(p as any) })),
      dataBayi: db.dataBayi.map((b) => ({ id: b.id, nama: b.nama, valid: verifyRecordHash(b as any) })),
      jadwalPengasuh: db.jadwalPengasuh.map((j) => ({ id: j.id, pengasuh: j.pengasuh, valid: verifyRecordHash(j as any) })),
      daftarKonselor: db.daftarKonselor.map((k) => ({ id: k.id, nama: k.nama, valid: verifyRecordHash(k as any) })),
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

    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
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

  // System Utility: Clear All Dummy Data (Head Admin only)
  app.post(['/api/system/clear-dummy-data', '/api/system/clear-all-data'], (req, res) => {
    const actor = resolveActor(req);
    if (actor.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Head Admin yang berhak mengosongkan database sistem.' });
    }
    db.clearAllDummyData();
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'DELETE',
      'Audit Trail',
      'Seluruh data dummy berhasil dihapus dari sistem.'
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

  // System Utility: Reset & Seed Dummy Data for Testing (Head Admin only)
  app.post(['/api/system/seed-dummy-data', '/api/system/generate-dummy-data', '/api/dev/seed-dummy-data', '/api/system/reset-dummy-data'], (req, res) => {
    const actor = resolveActor(req);
    if (actor.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Akses Ditolak: Hanya Head Admin yang berhak memuat ulang data dummy pengujian.' });
    }
    db.resetAndSeedDummyData();
    db.recordAuditLog(
      resolveActor(req).name,
      resolveActor(req).role,
      'CREATE',
      'Audit Trail',
      'Data dummy pengujian berhasil dibuat ulang (termasuk jadwal kerja pengasuh 6 hari).'
    );

    res.json({
      success: true,
      message: 'Data dummy pengujian berhasil dimuat (Pengasuh dijadwalkan 6 hari kerja minggu ini)!',
      dataBayiCount: db.dataBayi.length,
      dataPengasuhCount: db.dataPengasuh.length,
      jadwalPengasuhCount: db.jadwalPengasuh.length,
      penjadwalanKlienCount: db.penjadwalanKlien.length,
      formulirKlienCount: db.formulirKlien.length,
      daftarKonselorCount: db.daftarKonselor.length,
    });
  });

  // Global error handler for uncaught exceptions
  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[EXPRESS ERROR]', err);
    res.status(500).json({
      success: false,
      error: err?.message || 'Terjadi kesalahan internal pada server.',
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
