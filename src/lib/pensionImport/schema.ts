import { z } from 'zod'

/**
 * What is read out of a pension statement. Shared by the server, which has a
 * model fill it in, and the browser, which checks the answer again.
 *
 * Everything a statement may leave out is `null`: a missing figure has to have
 * a place in the schema, or the model would be pushed to invent one.
 */

export const PENSION_CATEGORIES = [
  'statutory',
  'professional',
  'occupational',
  'directCommitment',
  'civilService',
  'basis',
  'riester',
  'private',
  'other',
] as const
export type PensionCategory = (typeof PENSION_CATEGORIES)[number]

const StartOptionSchema = z.object({
  startMonth: z.string().nullable().describe('First payment as YYYY-MM, if the document dates it'),
  startAge: z.number().nullable().describe('Age at the first payment, if the document states it'),
  isRegular: z.boolean().describe('True for the regular (contractual or statutory) start'),
  monthlyGuaranteed: z.number().nullable().describe('Guaranteed gross monthly pension in euros'),
  monthlyProjected: z
    .number()
    .nullable()
    .describe('Projected gross monthly pension in euros, not guaranteed'),
  lumpSumGuaranteed: z.number().nullable().describe('Guaranteed capital option in euros'),
  lumpSumProjected: z.number().nullable().describe('Projected capital option in euros'),
})

export const PensionContractSchema = z.object({
  provider: z.string().describe('Institution that pays, e.g. "Deutsche Rentenversicherung"'),
  product: z.string().describe('Short product name without any contract number'),
  category: z.enum(PENSION_CATEGORIES),
  statementMonth: z.string().nullable().describe('Date of the statement as YYYY-MM'),
  startOptions: z.array(StartOptionSchema),
  monthlyIfContributionsStop: z
    .number()
    .nullable()
    .describe('Monthly pension at the regular start if nothing more is paid in from now on'),
  earliestStartAge: z.number().nullable(),
  reductionPercentPerMonth: z
    .number()
    .nullable()
    .describe('Deduction per month of early start in percent, e.g. 0.3'),
  increase: z.object({
    kind: z.enum(['none', 'fixed', 'inflation', 'statutory', 'profitShare', 'unknown']),
    percentPerYear: z.number().nullable(),
  }),
  priceBasis: z.enum(['today', 'nominal']),
  lastPaymentAge: z.number().nullable().describe('Only for a pension that ends before death'),
  hints: z.array(z.string()),
  evidence: z.array(
    z.object({ page: z.number().nullable(), quote: z.string().describe('Short literal quote') })
  ),
})
export type PensionContract = z.infer<typeof PensionContractSchema>

export const PensionExtractionSchema = z.object({
  isPensionDocument: z.boolean(),
  contracts: z.array(PensionContractSchema),
})
export type PensionExtraction = z.infer<typeof PensionExtractionSchema>

/** Vercel refuses request bodies above 4.5 MB; the form around the files needs a little room. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024
export const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 64 * 1024
/** Files in one request: the photographed pages of one letter. */
export const MAX_FILES_PER_REQUEST = 10
/** Documents a reader can hand over at once. */
export const MAX_DOCUMENTS = 10

export const IMPORT_FILE_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const
export type ImportFileType = (typeof IMPORT_FILE_TYPES)[number]

export const IMPORT_ERRORS = [
  'unauthorized',
  'unavailable',
  'key-missing',
  'key-rejected',
  'no-credit',
  'too-large',
  'too-long',
  'unsupported',
  'unreadable',
  'no-pension',
  'limit',
  'busy',
  'network',
] as const
export type ImportErrorCode = (typeof IMPORT_ERRORS)[number]

export const isImportErrorCode = (value: unknown): value is ImportErrorCode =>
  typeof value === 'string' && (IMPORT_ERRORS as readonly string[]).includes(value)
