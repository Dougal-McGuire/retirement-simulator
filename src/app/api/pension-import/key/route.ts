/**
 * The signed-in account's own Claude API key.
 *
 *   GET    -> { key: { last4 } | null }
 *   PUT    { key } -> { key: { last4 } }, after the API accepted it
 *   DELETE -> { key: null }
 *
 * No answer ever contains the key; see `src/lib/server/importKey.ts`.
 */

import { currentAccountId, isImportAvailable, json, refuse } from '@/lib/server/importAccess'
import { deleteImportKey, isApiKey, readImportKey, writeImportKey } from '@/lib/server/importKey'
import { checkApiKey } from '@/lib/server/pensionExtraction'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_BODY_BYTES = 1024

const described = (key: string | null) => json({ key: key && { last4: key.slice(-4) } })

async function forAccount(action: (accountId: string) => Promise<Response>): Promise<Response> {
  if (!isImportAvailable()) return refuse('unavailable')
  const accountId = await currentAccountId()
  if (!accountId) return refuse('unauthorized')
  try {
    return await action(accountId)
  } catch {
    // Without the error itself: a store error may carry the command it failed on.
    console.error('[pension-import] key store failed')
    return refuse('busy')
  }
}

export const GET = () => forAccount(async (accountId) => described(await readImportKey(accountId)))

export const DELETE = () =>
  forAccount(async (accountId) => {
    await deleteImportKey(accountId)
    return described(null)
  })

export const PUT = (request: Request) =>
  forAccount(async (accountId) => {
    const length = Number(request.headers.get('content-length') ?? NaN)
    if (!(length > 0 && length <= MAX_BODY_BYTES)) return refuse('key-rejected')
    const body = (await request.json().catch(() => null)) as { key?: unknown } | null
    const key = typeof body?.key === 'string' ? body.key.trim() : null
    if (!isApiKey(key)) return refuse('key-rejected')
    const error = await checkApiKey(key)
    if (error) return refuse(error)
    await writeImportKey(accountId, key)
    return described(key)
  })
