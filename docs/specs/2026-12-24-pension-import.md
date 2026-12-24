# Reading pension papers into the plan

Signed-in people can upload pension statements and contracts. Claude transcribes
them, the browser turns the figures into plan entries, and the person checks
every entry before it goes into the draft.

## Flow

1. "Renten auslesen" in the entry list (`PensionImportButton`, workspace and
   setup). The button only exists where `GET /api/pension-import` answers
   `available: true`. Without a session the dialog offers the sign-in and has
   no file field.
2. The first time, the person enters their own Claude API key. There is no file
   field without one.
3. The person picks PDFs or photos. Every PDF is one document; all photos
   together are the pages of one letter. Photos are shrunk in the browser. File
   names are replaced before anything is sent.
4. `POST /api/pension-import` once per document, two at a time. A failed
   document is listed with its reason and does not hold back the others.
5. The review shows one card per entitlement: amount, start, guarantee or
   projection, pension or capital, yearly increase, what it replaces, and the
   passages the figures were read from.
6. "Übernehmen" writes to the draft. One toast undoes the whole import.

## Who does what

The model only transcribes (`src/lib/server/pensionExtraction.ts`). A figure the
document does not state is `null`. Every calculation is in
`src/lib/pensionImport/proposal.ts`, where it is tested:

| Rule | Treatment |
| --- | --- |
| Statutory pension | Quoted in today's euros, so `inflationLinked: true` |
| Early start, documented | Taken as printed |
| Early start, statutory | Estimated: 0.3 % per month (§ 77 SGB VI), from 63 (§ 36 SGB VI, 35 years of insurance). Marked as estimated |
| Early start, other contracts | Estimated only if the statement names a deduction |
| Contributions end with the plan's retirement | Between the entitlement earned so far and the full pension, in proportion to the years. Only if the statement gives both. Can be switched off per card |
| Yearly increase | Contractual percentage, or the plan's inflation when tied to prices. Increases that depend on surpluses count as 0 |
| Guarantee and projection | The guarantee is preselected |
| Tax | Follows the category. Private annuities use the Ertragsanteil of the starting age (§ 22 EStG) |
| Several letters on one pension | The newest counts. Older ones stay visible but unselected. Same month, or no date: both count |

The starts a statement allows are stored with the entry (`CashFlow.startOptions`)
and offered in its form, so the start can be moved later without the document.
Amounts typed by hand drop them. The field made `PLAN_SCHEMA_VERSION` 9.

## Privacy

- Documents go to Anthropic and nowhere else, and only to Claude Opus 5.6. There
  is no fallback to another model.
- Anthropic has no privacy switch per request or per key. Zero data retention is
  agreed for an organisation, and Opus 5.6 requires 30 days of storage unless
  Anthropic has cleared the organisation. API data is not used for training by
  default. The dialog says this next to the button that sends the files.
  Sources: platform.claude.com/docs/en/manage-claude/api-and-data-retention,
  privacy.claude.com articles 7996866 and 7996868 (read 2026-12-24).
- The request avoids everything that would keep data longer: files are sent
  inline, without the Files API, batches or caching.
- The server writes no file, name or answer to disk, to the store or to a log.
- The prompt tells the model never to return names, addresses, dates of birth,
  insurance or contract numbers.
- `src/i18n/__tests__/privacyClaims.test.ts` allows this one extra sender and
  keeps the SDK in one server module.

## Limits

- 4 MB per document (Vercel refuses bodies above 4.5 MB), 10 documents, 80,000
  input tokens. Tokens are counted before the paid call.
- 30 documents a day per account. If the store cannot be asked, the request is
  refused.
- The type is read from the file's first bytes, not from its name.

## API keys

Every account pays for its own reading (`src/lib/server/importKey.ts`).

- `PUT /api/pension-import/key` checks the format, asks the API for the model's
  description (free) and stores the key only if that worked.
- Stored with AES-256-GCM. The encryption key is derived from `AUTH_SECRET`, and
  the entry is bound to the account, so a copied entry does not open elsewhere.
- The browser only gets the last four characters back. The key is in no plan, no
  local storage and no log.
- Changing `AUTH_SECRET` makes the stored keys unreadable. People enter theirs
  again.
- Credentials in the server's environment are never used.

The feature needs sign-in and the plan store and no variable of its own.

## Not covered

- Password-protected PDFs, spreadsheets and HEIC photos in browsers that cannot
  decode them.
- The age of a second person: a start given as a date is right, one given only
  as an age is taken as the age of the plan's person.
- Reading quality is not measured in CI. The tests stub the service.
