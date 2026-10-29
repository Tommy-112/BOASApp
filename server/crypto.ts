import crypto from 'node:crypto';

const SYSTEM_SALT = process.env.SYSTEM_SALT || process.env.SECURITY_SALT || 'boas-ruth-secure-salt-2026';
const BACKUP_PASSPHRASE = process.env.BACKUP_PASSPHRASE || 'boas-ruth-backup-key';
const JWT_SECRET = process.env.JWT_SECRET || process.env.AUTH_SECRET || SYSTEM_SALT;

/**
 * Hashes a plain password using a random 16-byte salt and scrypt
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

/**
 * Verifies a plain password against a stored hashed string (or legacy plain text)
 */
export function verifyPassword(password: string, storedHashOrPlain: string): boolean {
  if (!storedHashOrPlain || typeof storedHashOrPlain !== 'string') return false;
  if (storedHashOrPlain.includes(':')) {
    const parts = storedHashOrPlain.split(':');
    if (parts.length !== 2) return false;
    const [salt, expectedHash] = parts;
    const actualHash = crypto.scryptSync(password, salt, 64).toString('hex');
    const bufActual = Buffer.from(actualHash);
    const bufExpected = Buffer.from(expectedHash);
    if (bufActual.length !== bufExpected.length) return false;
    return crypto.timingSafeEqual(bufActual, bufExpected);
  }
  // Safe comparison for legacy plain text passwords during transition
  const a = Buffer.from(password);
  const b = Buffer.from(storedHashOrPlain);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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
  if (!data.data_hash) return false;
  const expected = computeRecordHash(data);
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(data.data_hash)));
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
