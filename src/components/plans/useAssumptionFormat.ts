'use client'

import { useCallback } from 'react'
import { useFormatter, useTranslations } from 'next-intl'
import type { AssumptionKind } from '@/lib/simulation/planDiff'
import { useMoney } from '@/lib/hooks/useMoney'

/**
 * Renders a raw assumption value in the active locale.
 *
 * The diff layer keeps values numeric and unit-tagged; this hook is the single
 * place that decides how a unit reads (currency, rate, years, strategy label),
 * so the comparison table and the stress-lever dialog never disagree.
 */
export function useAssumptionValueFormatter() {
  const format = useFormatter()
  const tStrategy = useTranslations('parameterControls.fields.withdrawalStrategy.options')
  const tMarketModel = useTranslations('parameterControls.fields.marketModel.options')
  const tToggle = useTranslations('parameterControls.toggle')
  const tHousehold = useTranslations('parameterControls.fields.householdType.options')
  const tTiming = useTranslations('plans.comparison.incomeTiming')
  const tSwitch = useTranslations('plans.comparison.flowSwitch')
  const money = useMoney()

  return useCallback(
    (value: number | string, kind: AssumptionKind): string => {
      if (typeof value === 'string') {
        if (kind === 'strategy') return tStrategy(`${value}.label`)
        if (kind === 'marketModel') return tMarketModel(`${value}.label`)
        if (kind === 'toggle') return tToggle(value === 'on' ? 'on' : 'off')
        if (kind === 'householdType') return tHousehold(`${value}.label`)
        if (kind === 'oneOffIncomeTiming') {
          return tTiming(value === 'bookingAge' ? 'bookingAge' : 'yearEnd')
        }
        if (kind === 'flowSwitch') {
          return tSwitch(value === 'on' ? 'on' : value === 'off' ? 'off' : 'absent')
        }
        return value
      }

      switch (kind) {
        case 'currency':
          return money.full(value, { cents: 'auto' })
        case 'rate':
          return format.number(value, {
            style: 'percent',
            minimumFractionDigits: 1,
            maximumFractionDigits: 5,
          })
        case 'percentPoints':
          return format.number(value / 100, {
            style: 'percent',
            minimumFractionDigits: 0,
            maximumFractionDigits: 5,
          })
        case 'years':
          return format.number(value, { style: 'unit', unit: 'year', unitDisplay: 'short' })
        default:
          return format.number(value)
      }
    },
    [format, money, tStrategy, tMarketModel, tToggle, tHousehold, tSwitch, tTiming]
  )
}
