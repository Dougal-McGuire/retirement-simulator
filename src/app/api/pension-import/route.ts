/**
 * Reads pension statements for the plan. Spec: `docs/specs/2026-12-24-pension-import.md`.
 *
 *   GET  /api/pension-import -> { available }
 *   POST /api/pension-import (multipart: files, locale) -> PensionExtraction
 *
 * Reading is paid for with the account's own API key (`./key`). The documents
 * are passed on to the model and dropped; see `src/lib/server/pensionExtraction.ts`.
 */

import {
  IMPORT_FILE_TYPES,
  MAX_FILES_PER_REQUEST,
  MAX_REQUEST_BYTES,
  MAX_UPLOAD_BYTES,
  type ImportFileType,
} from '@/lib/pensionImport/schema'
import { currentAccountId, isImportAvailable, json, refuse } from '@/lib/server/importAccess'
import { readImportKey } from '@/lib/server/importKey'
import { countImport } from '@/lib/server/importLimit'
import { extractPensions, type ImportFile } from '@/lib/server/pensionExtraction'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
/** A photographed letter can take the model well over a minute. */
export const maxDuration = 300

const startsWith = (data: Uint8Array, bytes: readonly number[], offset = 0) =>
  bytes.every((byte, index) => data[offset + index] === byte)

/** The type by content; the name and the declared type are the sender's claim. */
function sniffType(data: Uint8Array): ImportFileType | null {
  if (startsWith(data, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf'
  if (startsWith(data, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47])) return 'image/png'
  if (startsWith(data, [0x52, 0x49, 0x46, 0x46]) && startsWith(data, [0x57, 0x45, 0x42, 0x50], 8))
    return 'image/webp'
  return null
}

export function GET() {
  return json({ available: isImportAvailable() })
}

export async function POST(request: Request) {
  if (!isImportAvailable()) return refuse('unavailable')
  const accountId = await currentAccountId()
  if (!accountId) return refuse('unauthorized')

  // `formData()` buffers everything, so an undeclared length is refused as well.
  const length = Number(request.headers.get('content-length') ?? NaN)
  if (!(length > 0 && length <= MAX_REQUEST_BYTES)) return refuse('too-large')

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return refuse('unsupported')
  }
  const entries = form.getAll('files').filter((entry): entry is File => typeof entry !== 'string')
  if (entries.length === 0 || entries.length > MAX_FILES_PER_REQUEST) return refuse('unsupported')

  const files: ImportFile[] = []
  let total = 0
  for (const entry of entries) {
    const data = new Uint8Array(await entry.arrayBuffer())
    total += data.byteLength
    if (total > MAX_UPLOAD_BYTES) return refuse('too-large')
    const type = sniffType(data)
    if (!type || !IMPORT_FILE_TYPES.includes(type)) return refuse('unsupported')
    files.push({ type, data })
  }

  let apiKey: string | null
  try {
    apiKey = await readImportKey(accountId)
  } catch {
    console.error('[pension-import] key store failed')
    return refuse('busy')
  }
  if (!apiKey) return refuse('key-missing')

  const counted = await countImport(accountId)
  if (counted !== 'ok') return refuse(counted === 'limit' ? 'limit' : 'busy')

  const result = await extractPensions(
    apiKey,
    files,
    form.get('locale') === 'en' ? 'en' : 'de',
    request.signal
  )
  return result.status === 'ok' ? json(result.extraction) : refuse(result.error)
}
