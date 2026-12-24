/** The model call is mocked: this pins who may read documents, which ones, and how many. */
import { createFakeUpstash, type FakeUpstash } from '@/lib/server/testing/fakeUpstash'
import { ACCOUNT_DAILY_LIMIT } from '@/lib/server/importLimit'
import { MAX_REQUEST_BYTES } from '@/lib/pensionImport/schema'

const authMock = jest.fn()
jest.mock('@/auth', () => ({ auth: () => authMock() }))

const countTokens = jest.fn()
const create = jest.fn()
const retrieve = jest.fn()
const clientOptions = jest.fn()
jest.mock('@anthropic-ai/sdk', () => {
  const actual = jest.requireActual('@anthropic-ai/sdk')
  class Client {
    beta = { messages: { countTokens, create } }
    models = { retrieve }
    constructor(options: unknown) {
      clientOptions(options)
    }
  }
  const errors = ['APIError', 'APIUserAbortError']
  for (const name of errors) Object.assign(Client, { [name]: actual.default[name] })
  return { __esModule: true, default: Client }
})

import Anthropic from '@anthropic-ai/sdk'
import { GET, POST } from '../route'
import * as keyRoute from '../key/route'

const env = { ...process.env }
const realFetch = global.fetch
let store: FakeUpstash
let errors: jest.SpyInstance

const KEY = `sk-ant-api03-${'a'.repeat(40)}-wxyz`
const PDF = '%PDF-1.7 statement'
const extraction = {
  isPensionDocument: true,
  contracts: [
    {
      provider: 'Versorgungswerk',
      product: 'Altersrente',
      category: 'professional',
      statementMonth: '2026-05',
      startOptions: [
        {
          startMonth: null,
          startAge: 67,
          isRegular: true,
          monthlyGuaranteed: null,
          monthlyProjected: 1500,
          lumpSumGuaranteed: null,
          lumpSumProjected: null,
        },
      ],
      monthlyIfContributionsStop: null,
      earliestStartAge: null,
      reductionPercentPerMonth: null,
      increase: { kind: 'unknown', percentPerYear: null },
      priceBasis: 'nominal',
      lastPaymentAge: null,
      hints: [],
      evidence: [],
    },
  ],
}
const answer = (body: unknown, stop_reason = 'end_turn') => ({
  stop_reason,
  content: [{ type: 'text', text: typeof body === 'string' ? body : JSON.stringify(body) }],
})

async function upload(files: BlobPart[] = [PDF], length?: string | null) {
  const form = new FormData()
  files.forEach((file, index) => form.append('files', new Blob([file]), `f${index}`))
  form.append('locale', 'de')
  const encoded = new Response(form)
  const body = await encoded.arrayBuffer()
  const headers: Record<string, string> = {
    'content-type': encoded.headers.get('content-type')!,
  }
  if (length !== null) headers['content-length'] = length ?? String(body.byteLength)
  const response = await POST(
    new Request('https://example.com/api/pension-import', { method: 'POST', headers, body })
  )
  return { status: response.status, body: await response.json() }
}

async function putKey(key: unknown) {
  const body = JSON.stringify({ key })
  const response = await keyRoute.PUT(
    new Request('https://example.com/api/pension-import/key', {
      method: 'PUT',
      headers: { 'content-length': String(body.length) },
      body,
    })
  )
  return { status: response.status, body: await response.json() }
}
const failure = (status: number, message = 'secret') =>
  Anthropic.APIError.generate(status, { error: { message } }, message, new Headers())

beforeEach(async () => {
  process.env = {
    ...env,
    AUTH_SECRET: 's',
    GOOGLE_CLIENT_ID: 'i',
    GOOGLE_CLIENT_SECRET: 'c',
    KV_REST_API_URL: 'https://redis.example.com',
    KV_REST_API_TOKEN: 't',
    // The server's own credentials must never pay for a reading.
    ANTHROPIC_API_KEY: 'server-key',
  }
  store = createFakeUpstash()
  global.fetch = store.fetch as typeof fetch
  authMock.mockReset().mockResolvedValue({ user: { id: 'account' } })
  countTokens.mockReset().mockResolvedValue({ input_tokens: 9000 })
  create.mockReset().mockResolvedValue(answer(extraction))
  retrieve.mockReset().mockResolvedValue({ id: 'claude-opus-5-6' })
  errors = jest.spyOn(console, 'error').mockImplementation(() => {})
  await putKey(KEY)
  store.commands.length = 0
  clientOptions.mockReset()
})
afterEach(() => errors.mockRestore())
afterAll(() => {
  process.env = env
  global.fetch = realFetch
})

it.each(['KV_REST_API_URL', 'AUTH_SECRET'])('is off without %s', async (name) => {
  expect(await GET().json()).toEqual({ available: true })
  delete process.env[name]
  expect(await GET().json()).toEqual({ available: false })
  expect((await upload()).status).toBe(501)
  expect(create).not.toHaveBeenCalled()
})

it('refuses a reader who is not signed in', async () => {
  authMock.mockResolvedValue(null)
  expect(await upload()).toEqual({ status: 401, body: { error: 'unauthorized' } })
  expect(store.commands).toHaveLength(0)
})

it('returns what was read and sends the file as a document', async () => {
  expect(await upload()).toEqual({ status: 200, body: extraction })
  const [request] = create.mock.calls[0]
  expect(request.model).toBe('claude-opus-5-6')
  // One fixed model: no silent switch to another one.
  expect(request.fallbacks).toBeUndefined()
  expect(clientOptions).toHaveBeenCalledWith(
    expect.objectContaining({ apiKey: KEY, authToken: null })
  )
  expect(request.messages[0].content[0]).toEqual({
    type: 'document',
    source: {
      type: 'base64',
      media_type: 'application/pdf',
      data: Buffer.from(PDF).toString('base64'),
    },
  })
  expect(request.output_config.format.type).toBe('json_schema')
  expect(errors).not.toHaveBeenCalled()
})

it('goes by content, not by the declared type', async () => {
  expect(await upload(['<html>'])).toEqual({ status: 415, body: { error: 'unsupported' } })
  expect((await upload([])).status).toBe(415)
  await upload([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])])
  expect(create.mock.calls[0][0].messages[0].content[0].source.media_type).toBe('image/jpeg')
})

it('refuses bodies above the limit or without a length', async () => {
  expect((await upload([PDF], String(MAX_REQUEST_BYTES + 1))).status).toBe(413)
  expect((await upload([PDF], null)).status).toBe(413)
  expect(store.commands).toHaveLength(0)
})

it('stops at the daily limit of the account', async () => {
  for (let i = 0; i < ACCOUNT_DAILY_LIMIT; i++) expect((await upload()).status).toBe(200)
  expect(await upload()).toEqual({ status: 429, body: { error: 'limit' } })
  authMock.mockResolvedValue({ user: { id: 'other' } })
  await putKey(KEY)
  expect((await upload()).status).toBe(200)
  expect(create).toHaveBeenCalledTimes(ACCOUNT_DAILY_LIMIT + 1)
  expect(Object.keys(store.data).join()).not.toContain('account')
})

it('does not read when the count cannot be kept', async () => {
  store.failNext = 1
  expect(await upload()).toEqual({ status: 503, body: { error: 'busy' } })
  expect(create).not.toHaveBeenCalled()
})

it('refuses a document of hundreds of pages before paying for it', async () => {
  countTokens.mockResolvedValue({ input_tokens: 500_000 })
  expect(await upload()).toEqual({ status: 413, body: { error: 'too-long' } })
  expect(create).not.toHaveBeenCalled()
})

it.each([
  [answer(extraction, 'refusal'), 'unreadable'],
  [answer(extraction, 'schema_enforcement_failed'), 'unreadable'],
  [answer('{"isPensionDocument":'), 'unreadable'],
  [answer({ isPensionDocument: true }), 'unreadable'],
  [{ stop_reason: 'end_turn', content: [] }, 'unreadable'],
  [answer({ isPensionDocument: false, contracts: [] }), 'no-pension'],
])('turns an unusable answer into an error code (%#)', async (response, error) => {
  create.mockResolvedValue(response)
  expect(await upload()).toEqual({ status: 422, body: { error } })
})

it('names the kind of an API failure without logging what the document says', async () => {
  for (const [status, error] of [
    [400, 'unreadable'],
    [401, 'key-rejected'],
    [402, 'no-credit'],
    [404, 'key-rejected'],
    [529, 'busy'],
  ] as const) {
    create.mockRejectedValueOnce(failure(status))
    expect((await upload()).body).toEqual({ error })
  }
  create.mockRejectedValueOnce(failure(400, 'Your credit balance is too low'))
  expect((await upload()).body).toEqual({ error: 'no-credit' })
  create.mockRejectedValueOnce(failure(400, 'must have data retention enabled'))
  expect((await upload()).body).toEqual({ error: 'key-rejected' })
  expect(JSON.stringify(errors.mock.calls)).not.toContain('secret')
})

describe('the API key of an account', () => {
  const status = async () => (await keyRoute.GET()).json()

  it('is stored encrypted and only shown by its last characters', async () => {
    expect(await putKey(` ${KEY} `)).toEqual({ status: 200, body: { key: { last4: 'wxyz' } } })
    expect(await status()).toEqual({ key: { last4: 'wxyz' } })
    const stored = JSON.stringify(store)
    expect(stored).not.toContain(KEY)
    expect(stored).not.toContain('account')
  })

  it('is refused by format, or when the API does not take it, and then keeps the old one', async () => {
    for (const key of ['', 7, null, 'sk-other', `${KEY}\r\nx: y`])
      expect(await putKey(key)).toEqual({ status: 403, body: { error: 'key-rejected' } })
    expect(retrieve).toHaveBeenCalledTimes(1)
    retrieve.mockRejectedValueOnce(failure(401))
    expect((await putKey(KEY.replace('wxyz', 'nope'))).body).toEqual({ error: 'key-rejected' })
    expect(await status()).toEqual({ key: { last4: 'wxyz' } })
  })

  it('belongs to one account, even if its entry is copied to another', async () => {
    const own = Object.entries(store.data)[0]
    authMock.mockResolvedValue({ user: { id: 'other' } })
    expect(await status()).toEqual({ key: null })
    expect(await upload()).toEqual({ status: 403, body: { error: 'key-missing' } })
    await putKey(KEY)
    const other = Object.keys(store.data).find((name) => name !== own[0])!
    store.data[other] = own[1]
    expect(await status()).toEqual({ key: null })
    expect(create).not.toHaveBeenCalled()
  })

  it('does not open after the auth secret changed', async () => {
    process.env.AUTH_SECRET = 'new'
    expect(await status()).toEqual({ key: null })
  })

  it('can be removed', async () => {
    expect(await (await keyRoute.DELETE()).json()).toEqual({ key: null })
    expect(store.data).toEqual({})
    expect((await upload()).body).toEqual({ error: 'key-missing' })
  })

  it('needs a session, and a store that fails is not "no key"', async () => {
    store.failNext = 1
    expect((await keyRoute.GET()).status).toBe(503)
    authMock.mockResolvedValue(null)
    expect((await keyRoute.GET()).status).toBe(401)
    expect((await putKey(KEY)).status).toBe(401)
    expect((await keyRoute.DELETE()).status).toBe(401)
  })
})
