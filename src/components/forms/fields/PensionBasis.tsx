'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useMoney } from '@/lib/hooks/useMoney'
import { pensionWorthAtAge } from '@/lib/simulation/cashFlows'

interface PensionBasisProps {
  id: string
  linked: boolean
  amount: number
  growthRate: number
  /** First and last age the pension pays inside the plan; null while an age is invalid. */
  ages: { start: number; from: number; to: number } | null
  currentAge: number
  expectedInflation: number
  onChange: (linked: boolean) => void
}

/**
 * Whether a pension is quoted in today's euros or as a fixed payment moves a
 * plan more than almost any other input, so it is asked next to the amount and
 * answered with the figures it leads to.
 */
export function PensionBasis({
  id,
  linked,
  amount,
  growthRate,
  ages,
  currentAge,
  expectedInflation,
  onChange,
}: PensionBasisProps) {
  const t = useTranslations('setup.cashFlows.pension')
  const format = useFormatter()
  const money = useMoney()
  const rows =
    ages && amount > 0
      ? [...new Set([ages.from, ages.to])].map((age) => ({
          age,
          ...pensionWorthAtAge(
            { amount, growthRate, inflationLinked: linked, startAge: ages.start },
            age,
            { currentAge, legalRetirementAge: ages.start, expectedInflation }
          ),
        }))
      : []
  return (
    <fieldset className="budget-field budget-basis">
      <legend>{t('legend')}</legend>
      {([true, false] as const).map((option) => {
        const name = option ? 'today' : 'fixed'
        return (
          <label key={name} htmlFor={`${id}-${name}`} data-checked={linked === option || undefined}>
            <input
              type="radio"
              id={`${id}-${name}`}
              name={id}
              checked={linked === option}
              aria-describedby={`${id}-${name}-hint`}
              onChange={() => onChange(option)}
            />
            <span>
              <strong>{t(name)}</strong>
              <span id={`${id}-${name}-hint`}>{t(`${name}Hint`)}</span>
            </span>
          </label>
        )
      })}
      {rows.length > 0 && (
        <table data-testid="pension-worth">
          <caption>
            {t('caption', {
              rate: format.number(expectedInflation, {
                style: 'percent',
                maximumFractionDigits: 2,
              }),
            })}
          </caption>
          <thead>
            <tr>
              <th scope="col">{t('age')}</th>
              <th scope="col">{t('paid')}</th>
              <th scope="col">{t('worth')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ age, nominal, real }) => (
              <tr key={age}>
                <th scope="row">{age}</th>
                <td>{money.full(nominal)}</td>
                <td>{money.full(real)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </fieldset>
  )
}
