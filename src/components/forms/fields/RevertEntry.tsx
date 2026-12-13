'use client'

import { Undo2 } from 'lucide-react'
import { useTranslations } from 'next-intl'

/** Restore just this edit, retaining any earlier unsaved change. */
export function RevertEntry({
  id,
  inputId = id,
  value,
  showValue = false,
  onRevert,
}: {
  id: string
  inputId?: string
  value: string
  showValue?: boolean
  onRevert: () => void
}) {
  const t = useTranslations('workspace.column')
  const label = value ? t('revertEntry', { value }) : t('cancelEntry')
  return (
    <button
      type="button"
      data-testid={`${id}-revert`}
      className="ws-revert-entry"
      aria-label={label}
      aria-controls={inputId}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        const input = document.getElementById(inputId)
        input?.focus({ preventScroll: true })
        onRevert()
        requestAnimationFrame(() => {
          if (input instanceof HTMLInputElement && document.activeElement === input) input.select()
        })
      }}
    >
      <Undo2 size={17} aria-hidden="true" />
      {showValue && <span>{value}</span>}
    </button>
  )
}
