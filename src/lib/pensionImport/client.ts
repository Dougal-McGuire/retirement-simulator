import {
  MAX_UPLOAD_BYTES,
  PensionExtractionSchema,
  isImportErrorCode,
  type ImportErrorCode,
  type PensionContract,
} from './schema'

const ENDPOINT = '/api/pension-import'
/** Enough for small print on an A4 page; phone photos are three times that. */
const MAX_IMAGE_EDGE = 2200

let availability: Promise<boolean> | null = null

/** Asked once per page load; a failed request is asked again next time. */
export function importAvailable(): Promise<boolean> {
  availability ??= fetch(ENDPOINT, { cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw new Error(String(response.status))
      return ((await response.json()) as { available?: unknown }).available === true
    })
    .catch(() => {
      availability = null
      return false
    })
  return availability
}

export class ImportError extends Error {
  constructor(readonly code: ImportErrorCode) {
    super(code)
  }
}

async function request(url: string, init: RequestInit): Promise<unknown> {
  let response: Response
  let body: unknown
  try {
    response = await fetch(url, { cache: 'no-store', ...init })
    body = await response.json().catch(() => null)
  } catch {
    throw new ImportError('network')
  }
  if (!response.ok) {
    const code = (body as { error?: unknown } | null)?.error
    throw new ImportError(
      isImportErrorCode(code) ? code : response.status === 413 ? 'too-large' : 'busy'
    )
  }
  return body
}

/** What the browser learns about the account's API key; the key itself never comes back. */
export interface SavedKey {
  last4: string
}

async function keyRequest(init: RequestInit): Promise<SavedKey | null> {
  const body = (await request(`${ENDPOINT}/key`, init)) as { key?: Partial<SavedKey> | null } | null
  const last4 = body?.key?.last4
  return typeof last4 === 'string' ? { last4 } : null
}

export const loadKey = (signal: AbortSignal) => keyRequest({ signal })
export const removeKey = () => keyRequest({ method: 'DELETE' })
export const saveKey = (key: string) =>
  keyRequest({
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key }),
  })

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
const isImage = (file: File) => file.type.startsWith('image/')

export interface ImportDocument {
  id: string
  files: File[]
}

/** Every PDF is a document of its own; photographs are the pages of one letter. */
export function groupDocuments(files: readonly File[]): ImportDocument[] {
  const pdfs = files.filter(isPdf)
  const images = files.filter((file) => !isPdf(file) && isImage(file))
  return [
    ...pdfs.map((file) => ({
      id: `${file.name}-${file.size}-${file.lastModified}`,
      files: [file],
    })),
    ...(images.length > 0 ? [{ id: 'photos', files: images }] : []),
  ]
}

export const isImportable = (file: File) => isPdf(file) || isImage(file)

/** Shrinks a photograph below the upload limit; the original if the browser cannot read it. */
async function shrinkImage(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82)
    )
    return blob && blob.size > 0 ? blob : file
  } catch {
    return file
  }
}

/** Reads one document. File names stay here: they often carry a person's name. */
export async function readDocument(
  doc: ImportDocument,
  locale: string,
  signal: AbortSignal
): Promise<PensionContract[]> {
  const form = new FormData()
  let total = 0
  for (const [index, file] of doc.files.entries()) {
    const part = isPdf(file) ? file : await shrinkImage(file)
    total += part.size
    form.append('files', part, isPdf(file) ? 'document.pdf' : `page-${index + 1}`)
  }
  if (total > MAX_UPLOAD_BYTES) throw new ImportError('too-large')
  form.append('locale', locale)

  const body = await request(ENDPOINT, { method: 'POST', body: form, signal })
  const parsed = PensionExtractionSchema.safeParse(body)
  if (!parsed.success) throw new ImportError('unreadable')
  return parsed.data.contracts
}
