'use client'

import { useContext, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslations } from 'next-intl'
import { toast } from '@/components/ui/toast'
import { stickyHeadingHeight } from '@/components/workspace/edit/focusField'
import { isValidFlowAmount } from './cashFlowDraftValidation'
import { useGroupedNumber } from './useGroupedNumber'
import { FlowPendingContext } from './flowEditorGuard'

interface FlowAmountEditorProps {
  id: string
  name: string
  amount: number
  formatted: string
  frequency: string
  onCommit: (amount: number) => void
}

/** The column's quick edit changes just the amount. Partial numbers stay
 * local, so clearing the field doesn't briefly remove an income or expense. */
export function FlowAmountEditor({
  id,
  name,
  amount,
  formatted,
  frequency,
  onCommit,
}: FlowAmountEditorProps) {
  const t = useTranslations('workspace.column.flows')
  const error = useTranslations('setup.cashFlows.errors')
  const field = useGroupedNumber(0)
  const workspace = useContext(FlowPendingContext)
  const button = useRef<HTMLButtonElement>(null)
  const restoreFocus = useRef(false)
  const [draft, setDraft] = useState<string | null>(null)
  const [refused, setRefused] = useState(false)
  const errorId = useId()
  const editing = draft !== null
  const notify = workspace?.setPrice
  const changed = editing && draft !== field.format(amount)
  useLayoutEffect(() => {
    if (!notify || !changed) return
    notify(id)
    return () => notify(null)
  }, [notify, changed, id])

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
    const editor = field.inputRef.current?.parentElement
    const row = editor?.closest('tr')
    if (!editing || !editor || !row) return
    const panel = row.closest<HTMLElement>('.ws-panel-body')
    const setup = row.closest('.setup-main')

    // Both layouts pin controls above and below the rows. Reveal an error
    // where it occurs without scrolling the results pane alongside the list.
    const reveal = () => {
      const fieldBox = editor.getBoundingClientRect()
      const preview = setup?.querySelector('.setup-live')?.getBoundingClientRect()
      const top = panel
        ? panel.getBoundingClientRect().top + stickyHeadingHeight(editor)
        : preview && preview.left < fieldBox.right
          ? preview.bottom
          : 0
      const bottom =
        panel?.getBoundingClientRect().bottom ??
        setup?.querySelector('.theme-wizard-actions')?.getBoundingClientRect().top ??
        window.innerHeight
      const rowBox = row.getBoundingClientRect()
      const box = rowBox.height + 16 <= bottom - top ? rowBox : fieldBox
      const delta = Math.max(0, box.bottom + 8 - bottom) || Math.min(0, box.top - top - 8)
      if (!delta) return
      if (panel) panel.scrollTop += delta
      else if (setup) window.scrollBy({ top: delta, behavior: 'instant' })
    }
    reveal()
    window.addEventListener('resize', reveal)
    return () => window.removeEventListener('resize', reveal)
  }, [editing, refused, field.inputRef])

  const finish = (action: 'enter' | 'escape' | 'blur') => {
    // Removing a focused input can itself dispatch a blur.
    if (restoreFocus.current || draft === null) return true
    const next = Math.round(field.parse(draft))
    if (action !== 'escape' && !isValidFlowAmount(next)) {
      if (action === 'enter') {
        setRefused(true)
        field.inputRef.current?.focus({ preventScroll: true })
        return false
      }
      toast.error(t('keptAmount', { name, amount: formatted }))
    } else if (action !== 'escape' && next !== amount) {
      onCommit(next)
    }
    restoreFocus.current = action !== 'blur'
    setDraft(null)
    return true
  }

  // The next command may also apply a second item's form. Finish the quick
  // amount synchronously so that form sees the fresh list.
  useImperativeHandle(
    editing ? workspace?.quick : null,
    () => () => flushSync(() => finish('enter'))
  )

  if (!editing) {
    return (
      <button
        id={id}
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

  return (
    <span className="ws-flow-amount-edit">
      <input
        id={id}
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
          if (event.nativeEvent.isComposing) return
          if (event.key !== 'Enter' && event.key !== 'Escape') return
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
