import crypto from 'node:crypto';

const SYSTEM_SALT = process.env.SYSTEM_SALT || process.env.SECURITY_SALT || 'boas-ruth-secure-salt-2026';

/**
 * Computes a deterministic SHA-256 hash of any record for tamper-evidence
 */
export function computeRecordHash(data: Record<string, unknown>): string {
  // Exclude data_hash from computation if already present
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
export function encryptDatabaseSnapshot(payload: object, passphrase = 'boas-ruth-backup-key') {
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
  passphrase = 'boas-ruth-backup-key'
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
