import crypto from 'node:crypto';

const SYSTEM_SALT = process.env.SYSTEM_SALT || process.env.SECURITY_SALT || 'boas-ruth-secure-salt-2026';
const BACKUP_PASSPHRASE = process.env.BACKUP_PASSPHRASE || 'boas-ruth-backup-key';
const JWT_SECRET = process.env.JWT_SECRET || process.env.AUTH_SECRET || SYSTEM_SALT;

// 32-byte key derived deterministically from SYSTEM_SALT for AES-256-GCM password storage
const PWD_CIPHER_KEY = crypto.scryptSync(SYSTEM_SALT, 'boas-pwd-salt-v1', 32);

/**
 * Encrypts a plain password for secure at-rest storage (AES-256-GCM)
 */
export function encryptPassword(plain: string): string {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', PWD_CIPHER_KEY, iv);
  let enc = cipher.update(plain, 'utf8', 'hex');
  enc += cipher.final('hex');
  const tag = cipher.getAuthTag().toString('hex');
  return `enc:${iv.toString('hex')}:${tag}:${enc}`;
}

/**
 * Decrypts a stored password back to plain text.
 * If the password was stored as plain text, returns it safely as-is.
 */
export function decryptPassword(stored: string): string {
  if (!stored) return '';
  if (!stored.startsWith('enc:')) {
    // Stored as legacy plain text or scrypt legacy
    if (stored.includes(':')) {
      // Legacy salt:hash cannot be decrypted, will be handled by verifyPassword
      return stored;
    }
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
    return stored;
  }
}

/**
 * Alias for encryptPassword for compatibility
 */
export const hashPassword = encryptPassword;

/**
 * Verifies entered plain password against stored password
 * Supports encrypted passwords, plain text, and legacy salt:hash
 */
export function verifyPassword(enteredPlain: string, storedPassword: string): boolean {
  if (!enteredPlain || !storedPassword) return false;
  const cleanEntered = String(enteredPlain).trim();

  // 1. If stored using AES-256-GCM encryption
  if (storedPassword.startsWith('enc:')) {
    const decrypted = decryptPassword(storedPassword);
    return cleanEntered === decrypted.trim();
  }

  // 2. If stored in legacy salt:hash scrypt format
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

  // 3. Fallback: plain text comparison
  return cleanEntered === String(storedPassword).trim();
}

/**
 * Creates a stateless HMAC-signed JWT-like auth token
 */
export function createAuthToken(
  user: { id: string; username: string; role?: string; mode?: string; account_type?: string },
  secret = JWT_SECRET
): string {
  const payload = {
    id: user.id,
    username: user.username,
    role: user.role,
    mode: user.mode,
    account_type: user.account_type,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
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
    if (payload.exp && Date.now() > payload.exp) return null;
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
 * Encrypts a database snapshot using AES-256-GCM
 */
export function encryptDatabaseSnapshot(payload: object, passphrase = BACKUP_PASSPHRASE) {
  const serialized = JSON.stringify(payload);
  const iv = crypto.randomBytes(16);
  const key = crypto.scryptSync(passphrase, SYSTEM_SALT, 32);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(serialized, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag().toString('hex');
  const checksum = crypto.createHash('sha256').update(serialized).digest('hex');

  return {
    algorithm: 'AES-256-GCM',
    checksum,
    iv: iv.toString('hex'),
    authTag,
    encryptedData: encrypted,
  };
}

/**
 * Decrypts an encrypted database snapshot
 */
export function decryptDatabaseSnapshot(
  backupPackage: {
    algorithm: string;
    checksum: string;
    iv: string;
    authTag: string;
    encryptedData: string;
  },
  passphrase = BACKUP_PASSPHRASE
) {
  const iv = Buffer.from(backupPackage.iv, 'hex');
  const authTag = Buffer.from(backupPackage.authTag, 'hex');
  const key = crypto.scryptSync(passphrase, SYSTEM_SALT, 32);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(backupPackage.encryptedData, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  // Verify SHA-256 checksum
  const actualChecksum = crypto.createHash('sha256').update(decrypted).digest('hex');
  if (actualChecksum !== backupPackage.checksum) {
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
