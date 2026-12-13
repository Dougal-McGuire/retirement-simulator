'use client'

import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useTranslations } from 'next-intl'
import { usePlanName } from './usePlanName'
import { MAX_PLAN_NAME_LENGTH } from '@/lib/plans/planName'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import './plan-prompt.css'

interface PlanNameDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  label: string
  placeholder: string
  confirmLabel: string
  /** Optional secondary action rendered next to cancel (used by the wizard). */
  secondaryLabel?: string
  onSecondary?: () => void
  initialName?: string
  inputId: string
  onConfirm: (name: string) => void
  /**
   * Where focus goes when the dialog closes. Defaults to whatever was focused
   * when it opened. These dialogs are opened from buttons and menu items rather
   * than a `DialogTrigger`, so without this Radix drops focus on `<body>` — which
   * also stranded keyboard users inside a parent dialog after Escape.
   */
  returnFocusRef?: RefObject<HTMLElement | null>
}

/** Shared name prompt for creating, renaming and saving plans. */
export function PlanNameDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  placeholder,
  confirmLabel,
  secondaryLabel,
  onSecondary,
  initialName = '',
  inputId,
  onConfirm,
  returnFocusRef,
}: PlanNameDialogProps) {
  const t = useTranslations('plans')
  // The suggestion can change when another tab saves a copy. Once the
  // user types, update only the preview until they close this prompt.
  const [typed, setTyped] = useState<string | null>(null)
  const name = typed ?? initialName
  const preview = usePlanName(open ? name : '')
  const inputRef = useRef<HTMLInputElement>(null)
  const openedFrom = useRef<HTMLElement | null>(null)

  // Layout effect: runs before Radix moves focus into the dialog.
  useLayoutEffect(() => {
    if (!open) {
      setTyped(null)
      return
    }
    const active = document.activeElement
    openedFrom.current = active instanceof HTMLElement && active !== document.body ? active : null
  }, [open])

  const confirm = () => {
    if (!preview.name) return
    onConfirm(preview.name)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="plan-prompt bg-card"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          inputRef.current?.focus({ preventScroll: true })
          inputRef.current?.select()
        }}
        onCloseAutoFocus={(event) => {
          // A fast edit can already have started by the time the dialog
          // restores focus. Returning to the menu would swallow its first key.
          const current = document.activeElement
          if (current && current !== document.body && current !== document.documentElement) {
            event.preventDefault()
            return
          }
          const target = returnFocusRef?.current ?? openedFrom.current
          if (!target?.isConnected) return
          event.preventDefault()
          target.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="plan-prompt-field">
          <Label htmlFor={inputId} className="text-sm font-medium">
            {label}
          </Label>
          <Input
            id={inputId}
            ref={inputRef}
            value={name}
            aria-describedby={preview.describedBy}
            maxLength={MAX_PLAN_NAME_LENGTH}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) confirm()
            }}
            placeholder={placeholder}
            className="border border-border bg-card px-3 py-2 font-semibold"
          />
          {preview.notice}
        </div>
        <DialogFooter className="sm:flex-wrap">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            {t('actions.cancel')}
          </Button>
          {secondaryLabel && onSecondary && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onSecondary()
                onOpenChange(false)
              }}
            >
              {secondaryLabel}
            </Button>
          )}
          <Button size="sm" onClick={confirm} disabled={!name.trim()}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
