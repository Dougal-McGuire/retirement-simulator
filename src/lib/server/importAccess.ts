/** SERVER ONLY — what both pension import routes share: who may use them, and how they answer. */

import { auth } from '@/auth'
import { isAuthConfigured } from '@/lib/auth/env'
import type { ImportErrorCode } from '@/lib/pensionImport/schema'
import { isCloudStoreConfigured } from '@/lib/server/planStore'

const STATUS: Record<ImportErrorCode, number> = {
  unauthorized: 401,
  unavailable: 501,
  'key-missing': 403,
  'key-rejected': 403,
  'no-credit': 402,
  'too-large': 413,
  'too-long': 413,
  unsupported: 415,
  unreadable: 422,
  'no-pension': 422,
  limit: 429,
  busy: 503,
  network: 499,
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export const refuse = (error: ImportErrorCode) => json({ error }, STATUS[error])

/** The store holds the accounts' API keys and the daily count. */
export const isImportAvailable = () => isAuthConfigured() && isCloudStoreConfigured()

export async function currentAccountId(): Promise<string | null> {
  try {
    const session = await auth()
    const id = session?.user?.id ?? session?.user?.email ?? null
    return typeof id === 'string' && id.trim() !== '' ? id.trim() : null
  } catch {
    console.error('[pension-import] session lookup failed')
    return null
  }
}
