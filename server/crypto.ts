import crypto from 'node:crypto';

// Cryptographic secret initialization: Never fall back to public literal strings.
// If explicit env variables are unset, generate per-process cryptographically random secrets.
const normalizeSecret = (val?: string): string => (val ? val.replace(/\s+/g, '') : '');
const hasEnvSalt = Boolean(normalizeSecret(process.env.SYSTEM_SALT) || normalizeSecret(process.env.SECURITY_SALT));
const hasEnvJwt = Boolean(normalizeSecret(process.env.JWT_SECRET) || normalizeSecret(process.env.AUTH_SECRET));
const SYSTEM_SALT = normalizeSecret(process.env.SYSTEM_SALT) || normalizeSecret(process.env.SECURITY_SALT) || crypto.randomBytes(32).toString('hex');
const ENV_BACKUP_PASSPHRASE = normalizeSecret(process.env.BACKUP_PASSPHRASE);
const JWT_SECRET = normalizeSecret(process.env.JWT_SECRET) || normalizeSecret(process.env.AUTH_SECRET) || crypto.randomBytes(32).toString('hex');

// 32-byte key derived deterministically from SYSTEM_SALT for legacy AES-256-GCM decryption
const PWD_CIPHER_KEY = crypto.scryptSync(SYSTEM_SALT, 'boas-pwd-salt-v1', 32);

if (!hasEnvSalt || !hasEnvJwt) {
  console.warn('[SECURITY] SYSTEM_SALT or JWT_SECRET is not set in environment variables. Using ephemeral random secrets for this process; configure persistent secrets in production.');
}

/**
 * Modern One-Way Password Hashing (OWASP & NIST SP 800-63B compliant).
 * Uses memory-hard scrypt with a unique cryptographically secure 16-byte random salt per user.
 */
export function hashPassword(plain: string): string {
  if (!plain) return '';
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

/**
 * Alias for backward compatibility
 */
export const encryptPassword = hashPassword;

/**
 * Decrypts legacy passwords stored in AES-256-GCM.
 * For new scrypt passwords, returns the hash representation.
 */
export function decryptPassword(stored: string): string {
  if (!stored) return '';
  if (!stored.startsWith('enc:')) {
    return stored;
  }
  try {
    const parts = stored.split(':');
    if (parts.length !== 4) return stored;
    const [, ivHex, tagHex, encHex] = parts;
    const decipher = crypto.createDecipheriv('aes-256-gcm', PWD_CIPHER_KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    let dec = decipher.update(encHex, 'hex', 'utf8');
    dec += decipher.final('utf8');
    return dec;
  } catch {
    return '';
  }
}

/**
 * Verifies entered plain password against stored password
 * Supports modern scrypt hashes, legacy AES-256-GCM, and legacy salt:hash
 */
export function verifyPassword(enteredPlain: string, storedPassword: string): boolean {
  if (!enteredPlain || !storedPassword) return false;
  const cleanEntered = String(enteredPlain).trim();

  // 1. Modern one-way scrypt hash
  if (storedPassword.startsWith('scrypt:')) {
    try {
      const parts = storedPassword.split(':');
      if (parts.length === 3) {
        const [, salt, expectedHash] = parts;
        const actualHash = crypto.scryptSync(cleanEntered, salt, 64).toString('hex');
        const bufActual = Buffer.from(actualHash);
        const bufExpected = Buffer.from(expectedHash);
        if (bufActual.length === bufExpected.length && crypto.timingSafeEqual(bufActual, bufExpected)) {
          return true;
        }
      }
    } catch {
      return false;
    }
    return false;
  }

  // 2. Legacy AES-256-GCM decryption
  if (storedPassword.startsWith('enc:')) {
    const decrypted = decryptPassword(storedPassword);
    const bufEntered = Buffer.from(cleanEntered);
    const bufDecrypted = Buffer.from(decrypted.trim());
    if (bufEntered.length === bufDecrypted.length && crypto.timingSafeEqual(bufEntered, bufDecrypted)) {
      return true;
    }
    return false;
  }

  // 3. Legacy salt:hash scrypt format
  if (storedPassword.includes(':')) {
    try {
      const parts = storedPassword.split(':');
      if (parts.length === 2) {
        const [salt, expectedHash] = parts;
        const actualHash = crypto.scryptSync(cleanEntered, salt, 64).toString('hex');
        const bufActual = Buffer.from(actualHash);
        const bufExpected = Buffer.from(expectedHash);
        if (bufActual.length === bufExpected.length && crypto.timingSafeEqual(bufActual, bufExpected)) {
          return true;
        }
      }
    } catch {
      // ignore
    }
  }

  // 4. Fallback: constant-time plain text comparison
  const bufEntered = Buffer.from(cleanEntered);
  const bufStored = Buffer.from(String(storedPassword).trim());
  if (bufEntered.length === bufStored.length) {
    return crypto.timingSafeEqual(bufEntered, bufStored);
  }
  return false;
}

/**
 * Creates a stateless HMAC-signed JWT-like auth token with token_version for revocation
 */
export function createAuthToken(
  user: { id: string; username: string; role?: string; mode?: string; account_type?: string; token_version?: number },
  secret = JWT_SECRET
): string {
  const now = Date.now();
  const payload = {
    jti: crypto.randomBytes(12).toString('hex'),
    id: user.id,
    username: user.username,
    role: user.role,
    mode: user.mode,
    account_type: user.account_type,
    token_version: user.token_version || 1,
    iat: now,
    exp: now + 7 * 24 * 60 * 60 * 1000, // 7 days max (15-min idle enforced per session)
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(bodyB64).digest('base64url');
  return `${bodyB64}.${sig}`;
}

/**
 * Verifies and decodes an auth token
 */
export function verifyAuthToken(token: string, secret = JWT_SECRET): any | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [bodyB64, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(bodyB64).digest('base64url');
  const bufSig = Buffer.from(sig);
  const bufExpected = Buffer.from(expectedSig);
  if (bufSig.length !== bufExpected.length) return null;
  if (!crypto.timingSafeEqual(bufSig, bufExpected)) return null;

  try {
    const payload = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

/**
 * Computes a deterministic SHA-256 hash of any record for tamper-evidence
 */
export function computeRecordHash(data: Record<string, unknown>): string {
  const cleanData: Record<string, unknown> = {};
  const sortedKeys = Object.keys(data)
    .filter((k) => k !== 'data_hash')
    .sort();

  for (const k of sortedKeys) {
    cleanData[k] = data[k];
  }

  const serialized = JSON.stringify(cleanData);
  return crypto.createHmac('sha256', SYSTEM_SALT).update(serialized).digest('hex');
}

/**
 * Verifies if the data_hash matches the computed record hash
 */
export function verifyRecordHash(data: Record<string, unknown>): boolean {
  if (!data || !data.data_hash) return false;
  try {
    const expected = computeRecordHash(data);
    const bufExpected = Buffer.from(expected);
    const bufActual = Buffer.from(String(data.data_hash));
    if (bufExpected.length !== bufActual.length) return false;
    return crypto.timingSafeEqual(bufExpected, bufActual);
  } catch {
    return false;
  }
}

/**
 * Encrypts a database snapshot using AES-256-GCM + WebCrypto-compatible PBKDF2-SHA256
 */
export function encryptDatabaseSnapshot(payload: object, passphrase?: string) {
  const effectivePassphrase = String(passphrase || '').trim() || ENV_BACKUP_PASSPHRASE;
  if (!effectivePassphrase) {
    throw new Error('Passphrase enkripsi backup wajib diisi.');
  }
  const serialized = JSON.stringify(payload);
  const iv = crypto.randomBytes(12);
  const salt = crypto.randomBytes(16);
  const iterations = 100000;
  const key = crypto.pbkdf2Sync(effectivePassphrase, salt, iterations, 32, 'sha256');

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(serialized, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag().toString('hex');
  const checksum = crypto.createHash('sha256').update(serialized).digest('hex');

  return {
    algorithm: 'AES-256-GCM',
    kdf: 'pbkdf2-sha256',
    iterations,
    salt: salt.toString('hex'),
    checksum,
    iv: iv.toString('hex'),
    authTag,
    encryptedData: encrypted,
  };
}

/**
 * Decrypts an encrypted database snapshot (supports both PBKDF2-SHA256 and legacy scrypt backups)
 */
export function decryptDatabaseSnapshot(
  backupPackage: {
    algorithm: string;
    kdf?: string;
    iterations?: number;
    salt?: string;
    checksum: string;
    iv: string;
    authTag: string;
    encryptedData: string;
  },
  passphrase?: string
) {
  const effectivePassphrase = String(passphrase || '').trim() || ENV_BACKUP_PASSPHRASE;
  if (!effectivePassphrase) {
    throw new Error('Passphrase dekripsi backup wajib diisi.');
  }
  if (
    !backupPackage ||
    typeof backupPackage.iv !== 'string' ||
    typeof backupPackage.authTag !== 'string' ||
    typeof backupPackage.encryptedData !== 'string' ||
    typeof backupPackage.checksum !== 'string'
  ) {
    throw new Error('Format paket backup terenkripsi tidak valid.');
  }

  const iv = Buffer.from(backupPackage.iv, 'hex');
  const authTag = Buffer.from(backupPackage.authTag, 'hex');
  const key =
    backupPackage.kdf === 'pbkdf2-sha256' && typeof backupPackage.salt === 'string' && backupPackage.salt
      ? crypto.pbkdf2Sync(
          effectivePassphrase,
          Buffer.from(backupPackage.salt, 'hex'),
          Math.min(Math.max(Number(backupPackage.iterations) || 100000, 10000), 1000000),
          32,
          'sha256'
        )
      : crypto.scryptSync(effectivePassphrase, SYSTEM_SALT, 32);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(backupPackage.encryptedData, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  // Verify SHA-256 checksum using constant-time comparison
  const actualChecksum = crypto.createHash('sha256').update(decrypted).digest('hex');
  const bufActual = Buffer.from(actualChecksum);
  const bufExpected = Buffer.from(backupPackage.checksum);
  if (bufActual.length !== bufExpected.length || !crypto.timingSafeEqual(bufActual, bufExpected)) {
    throw new Error('Integrity verification failed: Checksum mismatch in restored backup!');
  }

  return JSON.parse(decrypted);
}

/**
 * Generates collision-resistant unique identifier using timestamp and cryptographic random bytes.
 * Prevents Date.now() collision bugs under high concurrency or identical millisecond operations.
 */
export function generateSecureId(prefix = 'id'): string {
  const randomSuffix = crypto.randomBytes(4).toString('hex');
  return `${prefix}-${Date.now()}-${randomSuffix}`;
}
