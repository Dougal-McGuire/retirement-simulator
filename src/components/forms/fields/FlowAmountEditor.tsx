'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from '@/components/ui/toast'
import { isValidFlowAmount } from './cashFlowDraftValidation'
import { useGroupedNumber } from './useGroupedNumber'

interface FlowAmountEditorProps {
  name: string
  amount: number
  formatted: string
  frequency: string
  onCommit: (amount: number) => void
}

/** The column's quick edit changes just the amount. Partial numbers stay
 * local, so clearing the field doesn't briefly remove an income or expense. */
export function FlowAmountEditor({
  name,
  amount,
  formatted,
  frequency,
  onCommit,
}: FlowAmountEditorProps) {
  const t = useTranslations('workspace.column.flows')
  const error = useTranslations('setup.cashFlows.errors')
  const field = useGroupedNumber(0)
  const button = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const [draft, setDraft] = useState<string | null>(null)
  const [refused, setRefused] = useState(false)
  const errorId = useId()
  const editing = draft !== null

  useLayoutEffect(() => {
    if (editing) {
      field.inputRef.current?.focus({ preventScroll: true })
      field.inputRef.current?.select()
    } else if (restoreFocus.current) {
      restoreFocus.current = false
      button.current?.focus({ preventScroll: true })
    }
  }, [editing, field.inputRef])

  useLayoutEffect(() => {
    const row = field.inputRef.current?.closest('tr')
    const panel = row?.closest<HTMLElement>('.ws-panel-body')
    if (!editing || !row || !panel) return
    // Keep both the message and the edited row above the phone's save
    // controls. Do not scroll the page or displace the results alongside it.
    const roomForSave = panel.closest('[data-mode="sheet"]') ? 52 : 0
    const below =
      row.getBoundingClientRect().bottom + roomForSave + 8 - panel.getBoundingClientRect().bottom
    if (below > 0) panel.scrollTop += below
  }, [editing, refused, field.inputRef])

  if (!editing) {
    return (
      <button
        ref={button}
        type="button"
        className="ws-flow-amount"
        aria-label={t('editAmount', { name, amount: formatted })}
        onClick={() => {
          setRefused(false)
          setDraft(field.format(amount))
        }}
      >
        {formatted}
      </button>
    )
  }

  const finish = (action: 'enter' | 'escape' | 'blur') => {
    // Removing a focused input can itself dispatch a blur.
    if (restoreFocus.current) return
    const next = Math.round(field.parse(draft))
    if (action !== 'escape' && !isValidFlowAmount(next)) {
      if (action === 'enter') {
        setRefused(true)
        return
      }
      toast.error(t('keptAmount', { name, amount: formatted }))
    } else if (action !== 'escape' && next !== amount) {
      onCommit(next)
    }
    restoreFocus.current = action !== 'blur'
    setDraft(null)
  }

  return (
    <span className="ws-flow-amount-edit">
      <input
        ref={field.inputRef}
        type="text"
        inputMode="numeric"
        enterKeyHint="done"
        aria-label={t('amountField', { name, frequency })}
        value={draft}
        aria-invalid={refused || undefined}
        aria-describedby={refused ? errorId : undefined}
        onChange={(event) => {
          setDraft(field.handleChange(event).display)
          setRefused(false)
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape'))
            return
          event.preventDefault()
          finish(event.key === 'Enter' ? 'enter' : 'escape')
        }}
        onBlur={() => finish('blur')}
      />
      <span aria-hidden="true">€</span>
      {refused && (
        <span id={errorId} role="alert">
          {error('amount')}
        </span>
      )}
    </span>
  )
}
