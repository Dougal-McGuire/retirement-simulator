'use client'

import { useCallback, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import type { LedgerSelection } from '@/components/charts/cashflowSankeyModel'
import { useActivePlanId } from '@/lib/stores/simulationStore'
import { useWorkspace } from './WorkspaceProvider'
import { useWorkspaceUiStore } from './useWorkspaceUiStore'
import './year.css'

/** Only an explicit year choice travels between tabs. Hovering, scrolling
 * or just looking at the default year still lets it track retirement age. */
export function useYearSelection() {
  const planId = useActivePlanId()
  const selection = useWorkspaceUiStore(({ inspection }) =>
    inspection?.planId === planId ? inspection.year : null
  )
  const setSelection = useCallback(
    (year: LedgerSelection | null) => {
      useWorkspaceUiStore.setState({ inspection: year === null ? null : { planId, year } })
    },
    [planId]
  )
  return { selection, setSelection }
}

interface YearStepperProps {
  ages: readonly number[]
  index: number
  onSelect: (year: number) => void
  children: ReactNode
}

export function YearStepper({ ages, index, onSelect, children }: YearStepperProps) {
  const t = useTranslations('workspace.year')
  return (
    <div className="ws-year-stepper">
      <button
        type="button"
        data-testid="previous-year"
        aria-label={t('previous')}
        disabled={index <= 0}
        onClick={() => onSelect(ages[index - 1])}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      {children}
      <button
        type="button"
        data-testid="next-year"
        aria-label={t('next')}
        disabled={index < 0 || index >= ages.length - 1}
        onClick={() => onSelect(ages[index + 1])}
      >
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
  )
}

/** A link to the booked year, including a working year before retirement. */
export function YearCashflowLink({
  age,
  testId = 'year-cashflow',
}: {
  age: number
  testId?: string
}) {
  const t = useTranslations('workspace.year')
  const { scrollToSection } = useWorkspace()
  const { setSelection } = useYearSelection()
  return (
    <button
      type="button"
      className="ws-year-link"
      data-testid={testId}
      aria-label={t('cashflow', { age })}
      onClick={() => {
        setSelection(age)
        scrollToSection('cashflow', { focus: true })
      }}
    >
      <span>{t('cashflow', { age })}</span>
      <span>{t('shortLink')}</span>
      <ArrowRight size={16} aria-hidden="true" />
    </button>
  )
}
