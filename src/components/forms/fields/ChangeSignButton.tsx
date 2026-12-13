'use client'

import { useLayoutEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { changeSign } from '@/lib/utils/changeSign'
import './signed-number.css'

/** Decimal keyboards do not always have a minus key. Keep the edit live
 * across a tap, including the caret and the starting value for Escape. */
export function ChangeSignButton({
  id,
  label,
  disabled,
  onEdit,
}: {
  id: string
  label: string
  disabled?: boolean
  onEdit: (raw: string) => void
}) {
  const t = useTranslations('setup.buttons')
  const name = t('changeSign', { label })
  const selection = useRef<ReturnType<typeof changeSign> | null>(null)
  useLayoutEffect(() => {
    const next = selection.current
    if (!next) return
    selection.current = null
    const input = document.activeElement
    if (input instanceof HTMLInputElement && input.id === id && input.value === next.display) {
      input.setSelectionRange(next.start, next.end)
    }
  })
  return (
    <button
      type="button"
      data-testid={`${id}-sign`}
      disabled={disabled}
      className="number-sign"
      aria-label={name}
      aria-controls={id}
      title={name}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        const input = document.getElementById(id)
        if (!(input instanceof HTMLInputElement) || input.disabled) return
        const { value } = input
        const editing = input === document.activeElement
        const start = editing ? (input.selectionStart ?? value.length) : value.length
        const end = editing ? (input.selectionEnd ?? start) : start
        input.focus({ preventScroll: true })
        const next = changeSign(value, start, end)
        selection.current = next
        onEdit(next.display)
      }}
    >
      ±
    </button>
  )
}
