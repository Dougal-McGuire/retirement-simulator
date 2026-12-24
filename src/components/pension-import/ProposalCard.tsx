'use client'

import { useId, useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import { Input } from '@/components/ui/input'
import { flowNumber } from '@/components/forms/fields/cashFlowDraftValidation'
import { useGroupedNumber } from '@/components/forms/fields/useGroupedNumber'
import { useMoney } from '@/lib/hooks/useMoney'
import {
  availableStarts,
  type ImportPlan,
  type PensionProposal,
  type ProposalChoice,
} from '@/lib/pensionImport/proposal'
import { cashFlowDisplayName } from '@/lib/plans/cashFlowName'

interface ProposalCardProps {
  proposal: PensionProposal
  choice: ProposalChoice
  included: boolean
  plan: ImportPlan
  /** Another card replaces the same entry of the plan. */
  conflict: boolean
  onInclude: (included: boolean) => void
  onChange: (choice: ProposalChoice) => void
}

/** One entitlement that was read: what goes into the plan, and where it comes from. */
export function ProposalCard({
  proposal,
  choice,
  included,
  plan,
  conflict,
  onInclude,
  onChange,
}: ProposalCardProps) {
  const t = useTranslations('pensionImport')
  const tFlows = useTranslations('setup.cashFlows')
  const format = useFormatter()
  const money = useMoney()
  const amountField = useGroupedNumber(0)
  const id = useId()
  const starts = availableStarts(proposal, choice, plan)
  const start = starts.find((entry) => entry.age === choice.startAge)
  const read = start?.amount
  const [typed, setTyped] = useState<string | null>(null)
  const [growth, setGrowth] = useState(
    choice.growthRate ? String(Number((choice.growthRate * 100).toPrecision(8))) : ''
  )
  const pension = choice.payout === 'pension'
  const estimates = starts.some((entry) => entry.estimated)

  /** Any other choice brings its own amount, so one typed by hand is let go. */
  function change(patch: Partial<ProposalChoice>) {
    const next: ProposalChoice = { ...choice, ...patch, amount: undefined }
    const options = availableStarts(proposal, next, plan)
    if (options.length > 0 && !options.some((entry) => entry.age === next.startAge))
      next.startAge = (
        options.find((entry) => entry.age === proposal.regularAge) ?? options[options.length - 1]
      ).age
    setTyped(null)
    onChange(next)
  }

  const replaceable = plan.flows.filter(
    (flow) => flow.kind === 'pension' || flow.id === proposal.replaces
  )
  const statement =
    proposal.statementMonth &&
    format.dateTime(new Date(`${proposal.statementMonth}-15T12:00:00Z`), {
      month: 'long',
      year: 'numeric',
    })
  const year = plan.baseYear + choice.startAge - plan.currentAge

  return (
    <fieldset className="pension-card" data-testid="pension-import-card" data-included={included}>
      <legend>
        <label>
          <input
            type="checkbox"
            checked={included}
            onChange={(event) => onInclude(event.target.checked)}
          />
          <span>
            {proposal.name}
            <small>{t(`categories.${proposal.category}`)}</small>
            {proposal.outdated && <small>{t('review.outdated', { month: statement ?? '' })}</small>}
          </span>
        </label>
      </legend>
      {included && (
        <div className="pension-card-fields">
          <div className="pension-card-wide">
            <label htmlFor={`${id}-name`}>{tFlows('fields.name')}</label>
            <Input
              id={`${id}-name`}
              value={choice.name}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => onChange({ ...choice, name: event.target.value })}
            />
          </div>
          {proposal.payouts.length > 1 && (
            <div>
              <label htmlFor={`${id}-payout`}>{t('review.payout')}</label>
              <select
                id={`${id}-payout`}
                value={choice.payout}
                onChange={(event) => change({ payout: event.target.value as 'pension' | 'lump' })}
              >
                {proposal.payouts.map((payout) => (
                  <option key={payout} value={payout}>
                    {t(`review.payouts.${payout}`)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {proposal.bases.length > 1 && (
            <div>
              <label htmlFor={`${id}-basis`}>{t('review.basis')}</label>
              <select
                id={`${id}-basis`}
                value={choice.basis}
                onChange={(event) =>
                  change({ basis: event.target.value as 'guaranteed' | 'projected' })
                }
              >
                {proposal.bases.map((basis) => (
                  <option key={basis} value={basis}>
                    {t(`review.bases.${basis}`)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor={`${id}-start`}>{t('review.start')}</label>
            <select
              id={`${id}-start`}
              data-testid="pension-import-start"
              value={choice.startAge}
              onChange={(event) => change({ startAge: Number(event.target.value) })}
            >
              {starts.map((entry) => (
                <option key={entry.age} value={entry.age}>
                  {t(entry.estimated ? 'review.startEstimated' : 'review.startOption', {
                    age: entry.age,
                    amount: money.full(entry.amount),
                  })}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-amount`}>
              {t(pension ? 'review.monthly' : 'review.lumpSum')}
            </label>
            <Input
              id={`${id}-amount`}
              ref={amountField.inputRef}
              data-testid="pension-import-amount"
              inputMode="numeric"
              autoComplete="off"
              value={typed ?? (read ? amountField.format(read) : '')}
              onChange={(event) => {
                const { display } = amountField.handleChange(event)
                const value = amountField.parse(display)
                setTyped(display)
                onChange({ ...choice, amount: value === read ? undefined : value || 0 })
              }}
            />
          </div>
          {pension && (
            <div>
              <label htmlFor={`${id}-growth`}>
                {t(proposal.inflationLinked ? 'review.growthReal' : 'review.growth')}
              </label>
              <Input
                id={`${id}-growth`}
                data-testid="pension-import-growth"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                value={growth}
                onChange={(event) => {
                  setGrowth(event.target.value)
                  const rate = flowNumber(event.target.value)
                  if (event.target.value.trim() === '') onChange({ ...choice, growthRate: 0 })
                  else if (rate !== undefined && Math.abs(rate) <= 10)
                    onChange({ ...choice, growthRate: rate / 100 })
                }}
              />
            </div>
          )}
          <div>
            <label htmlFor={`${id}-replace`}>{t('review.target')}</label>
            <select
              id={`${id}-replace`}
              data-testid="pension-import-target"
              value={choice.replaces ?? ''}
              aria-invalid={conflict || undefined}
              aria-describedby={conflict ? `${id}-conflict` : undefined}
              onChange={(event) => onChange({ ...choice, replaces: event.target.value || null })}
            >
              <option value="">{t('review.new')}</option>
              {replaceable.map((flow) => (
                <option key={flow.id} value={flow.id}>
                  {t('review.replace', {
                    name: cashFlowDisplayName(flow, (key) => tFlows(`defaults.${key}`)),
                    amount: money.full(flow.amount),
                  })}
                </option>
              ))}
            </select>
          </div>
          {conflict && (
            <p id={`${id}-conflict`} role="alert" className="pension-card-wide">
              {t('review.conflict')}
            </p>
          )}
          {proposal.paidUpShare !== null && plan.retirementAge < proposal.regularAge && (
            <label className="pension-card-check pension-card-wide">
              <input
                type="checkbox"
                data-testid="pension-import-stop"
                checked={choice.stopContributions}
                onChange={(event) => change({ stopContributions: event.target.checked })}
              />
              <span>
                {t('review.stop', { age: plan.retirementAge })}
                <small>{t('review.stopHint')}</small>
              </span>
            </label>
          )}
          <ul className="pension-card-facts pension-card-wide">
            <li>{t('review.firstYear', { year: String(year) })}</li>
            <li>{t(proposal.inflationLinked ? 'review.today' : 'review.nominal')}</li>
            {estimates && (
              <li>
                {t(
                  proposal.category === 'statutory'
                    ? 'review.estimatedStatutory'
                    : 'review.estimated'
                )}
              </li>
            )}
            {!pension && <li>{t('review.lumpTax')}</li>}
            {proposal.hints.map((hint, index) => (
              <li key={index}>{hint}</li>
            ))}
          </ul>
          {proposal.evidence.length > 0 && (
            <details className="pension-card-wide">
              <summary>
                {statement ? t('review.sourceDated', { month: statement }) : t('review.source')}
              </summary>
              <ul>
                {proposal.evidence.map((entry, index) => (
                  <li key={index}>
                    <q>{entry.quote}</q>
                    {entry.page !== null && ` ${t('review.page', { page: entry.page })}`}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </fieldset>
  )
}
