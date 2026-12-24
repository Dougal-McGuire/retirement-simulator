/**
 * SERVER ONLY — how many documents an account may have read per day.
 *
 * People pay for the reading with their own key; the limit keeps a mistake or
 * a stolen session from running up their bill and this deployment's compute
 * time. A store that cannot be asked means "no", never "unlimited".
 */

import { hashUserId } from '@/lib/stores/persistenceKey'
import { getCloudStoreConfig, planKeyNamespace, upstash } from '@/lib/server/planStore'

export const ACCOUNT_DAILY_LIMIT = 30
/** Longer than a day, so a counter outlives its own date in every time zone. */
const COUNTER_TTL_SECONDS = 2 * 24 * 60 * 60

/** Counts one document unless the limit is reached; 1 = go ahead, 0 = refused. */
export const COUNT_IMPORT_SCRIPT = `
if tonumber(redis.call('GET', KEYS[1]) or '0') >= tonumber(ARGV[1]) then return 0 end
redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 1
`

export async function countImport(
  accountId: string,
  now = new Date()
): Promise<'ok' | 'limit' | 'error'> {
  const config = getCloudStoreConfig()
  if (!config) return 'error'
  const day = now.toISOString().slice(0, 10)
  try {
    const result = await upstash(config, [
      'EVAL',
      COUNT_IMPORT_SCRIPT,
      '1',
      `${planKeyNamespace()}pension-import:v1:${day}:${hashUserId(accountId)}`,
      String(ACCOUNT_DAILY_LIMIT),
      String(COUNTER_TTL_SECONDS),
    ])
    return result === 1 ? 'ok' : 'limit'
  } catch (error) {
    console.error('[pension-import] counter failed:', error)
    return 'error'
  }
}
