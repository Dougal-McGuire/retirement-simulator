/**
 * SERVER ONLY — each account's own Claude API key for reading pension papers.
 *
 * The key is a payment credential of the person, so it is encrypted before it
 * reaches the store (AES-256-GCM, key derived from the auth secret) and bound
 * to the account it belongs to: a copy of the database is not enough to use
 * it, and an entry moved to another account does not open. The browser only
 * ever learns the last four characters. After a change of the auth secret the
 * stored keys no longer open and people enter theirs again.
 */

import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto'
import { getAuthSecret } from '@/lib/auth/env'
import { getCloudStoreConfig, planKeyNamespace, upstash } from '@/lib/server/planStore'

const VERSION = 'v1'
/** Also keeps line breaks and other header characters out of the request to the API. */
const API_KEY = /^sk-ant-[A-Za-z0-9_-]{20,250}$/

export const isApiKey = (value: unknown): value is string =>
  typeof value === 'string' && API_KEY.test(value)

function encryptionKey(): Buffer {
  const secret = getAuthSecret()
  if (!secret) throw new Error('no auth secret')
  return Buffer.from(hkdfSync('sha256', secret, '', 'pension-import-key:v1', 32))
}

function encrypt(value: string, accountId: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  cipher.setAAD(Buffer.from(accountId))
  const sealed = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [
    VERSION,
    ...[iv, cipher.getAuthTag(), sealed].map((part) => part.toString('base64url')),
  ].join('.')
}

/** Null for anything that does not open with today's secret and this account. */
function decrypt(stored: string, accountId: string): string | null {
  const [version, iv, tag, sealed] = stored.split('.')
  if (version !== VERSION || !iv || !tag || !sealed) return null
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      encryptionKey(),
      Buffer.from(iv, 'base64url'),
      { authTagLength: 16 }
    )
    decipher.setAAD(Buffer.from(accountId))
    decipher.setAuthTag(Buffer.from(tag, 'base64url'))
    const value = Buffer.concat([
      decipher.update(Buffer.from(sealed, 'base64url')),
      decipher.final(),
    ]).toString('utf8')
    return isApiKey(value) ? value : null
  } catch {
    return null
  }
}

/** SHA-256 instead of `hashUserId`: two accounts must never share this entry. */
const storeKey = (accountId: string) =>
  `${planKeyNamespace()}pension-import-key:v1:${createHash('sha256').update(accountId).digest('hex')}`

function store() {
  const config = getCloudStoreConfig()
  if (!config) throw new Error('no store')
  return config
}

/** Throws when the store cannot be asked, so that never looks like "no key". */
export async function readImportKey(accountId: string): Promise<string | null> {
  const stored = await upstash(store(), ['GET', storeKey(accountId)])
  return typeof stored === 'string' ? decrypt(stored, accountId) : null
}

export async function writeImportKey(accountId: string, key: string): Promise<void> {
  await upstash(store(), ['SET', storeKey(accountId), encrypt(key, accountId)])
}

export async function deleteImportKey(accountId: string): Promise<void> {
  await upstash(store(), ['DEL', storeKey(accountId)])
}
