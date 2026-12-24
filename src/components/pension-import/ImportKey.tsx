'use client'

import { useId, useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ImportError, removeKey, saveKey, type SavedKey } from '@/lib/pensionImport/client'
import type { ImportErrorCode } from '@/lib/pensionImport/schema'

/** Where people create a key for their own Claude account. */
const KEYS_URL = 'https://platform.claude.com/settings/keys'

interface ImportKeyProps {
  saved: SavedKey | null
  onChange: (saved: SavedKey | null) => void
}

/**
 * The account's own API key: a form while there is none, one line afterwards.
 * What is typed lives in this component only and is cleared once it is saved.
 */
export function ImportKey({ saved, onChange }: ImportKeyProps) {
  const t = useTranslations('pensionImport')
  const id = useId()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ImportErrorCode | null>(null)

  async function run(action: () => Promise<SavedKey | null>) {
    setBusy(true)
    setError(null)
    try {
      onChange(await action())
      setValue('')
      setEditing(false)
    } catch (failure) {
      setError(failure instanceof ImportError ? failure.code : 'busy')
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (value.trim()) void run(() => saveKey(value.trim()))
  }

  const problem = error && (
    <p id={`${id}-error`} role="alert">
      {t(`errors.${error}`)}
    </p>
  )

  if (saved && !editing)
    return (
      <div className="pension-key-line" data-testid="pension-import-key-saved">
        <span>{t('key.saved', { last4: saved.last4 })}</span>
        <button type="button" disabled={busy} onClick={() => setEditing(true)}>
          {t('key.change')}
        </button>
        <button type="button" disabled={busy} onClick={() => void run(removeKey)}>
          {t('key.remove')}
        </button>
        {problem}
      </div>
    )

  return (
    <form className="pension-key-form" data-testid="pension-import-key-form" onSubmit={submit}>
      <p>{t('key.text')}</p>
      <ol>
        <li>
          {t.rich('key.create', {
            link: (chunks) => (
              <a href={KEYS_URL} target="_blank" rel="noreferrer">
                {chunks}
              </a>
            ),
          })}
        </li>
        <li>{t('key.credit')}</li>
        <li>{t('key.paste')}</li>
      </ol>
      <label htmlFor={`${id}-key`}>{t('key.label')}</label>
      <Input
        id={`${id}-key`}
        type="password"
        data-testid="pension-import-key"
        placeholder="sk-ant-…"
        // A password manager would offer the sign-in password of this site.
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={300}
        value={value}
        aria-invalid={error !== null || undefined}
        aria-describedby={error ? `${id}-error` : `${id}-storage`}
        onChange={(event) => setValue(event.target.value)}
      />
      {problem}
      <small id={`${id}-storage`}>{t('key.storage')}</small>
      <div className="pension-key-actions">
        <Button
          type="submit"
          disabled={busy || !value.trim()}
          data-testid="pension-import-key-save"
        >
          {t(busy ? 'key.checking' : 'key.save')}
        </Button>
        {saved && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setEditing(false)
              setValue('')
              setError(null)
            }}
          >
            {t('cancel')}
          </Button>
        )}
      </div>
    </form>
  )
}
