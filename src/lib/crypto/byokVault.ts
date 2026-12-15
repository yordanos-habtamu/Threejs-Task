import crypto from 'node:crypto';

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
  keyLast4: string;
}

const ALGORITHM = 'aes-256-gcm';
const CURRENT_KEY_VERSION = 1;

function getMasterKeyBuffer(): Buffer {
  const hex = process.env.BYOK_MASTER_KEY?.trim();
  if (!hex || hex.length !== 64 || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error(
      'BYOK_MASTER_KEY must be a 64-character hex string (32 bytes). Generate one with `openssl rand -hex 32`.'
    );
  }
  return Buffer.from(hex, 'hex');
}

/**
 * Encrypts a user's LLM API key using AES-256-GCM.
 * Only ciphertext, iv, authTag, and the last 4 characters are stored in Postgres.
 */
export function encryptApiKey(plaintextKey: string): EncryptedPayload {
  const cleaned = plaintextKey.trim();
  if (!cleaned) {
    throw new Error('API key cannot be empty.');
  }

  const key = getMasterKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(cleaned, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion: CURRENT_KEY_VERSION,
    keyLast4: cleaned.slice(-4),
  };
}

/**
 * Decrypts a stored BYOK key strictly in server memory for a single outbound request.
 * Never serialize or return this value to the client.
 */
export function decryptApiKey(record: {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}): string {
  if (record.keyVersion !== 1) {
    throw new Error(`Unsupported BYOK keyVersion: ${record.keyVersion}`);
  }

  const key = getMasterKeyBuffer();
  const iv = Buffer.from(record.iv, 'base64');
  const authTag = Buffer.from(record.authTag, 'base64');
  const ciphertext = Buffer.from(record.ciphertext, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
