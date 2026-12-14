'use client'

import { useTranslations } from 'next-intl'
import { yearForAge } from '@/lib/simulation/cashFlows'
import {
  LAST_RETIREMENT_AGE,
  timelineCorrection,
  type TimelineAges,
} from '@/lib/validation/fieldValidation'

export function useTimelineCorrection(ages: TimelineAges) {
  const t = useTranslations('workspace.timelineHold')
  const fix = timelineCorrection(ages)
  if (!fix) return null
  const { field, age } = fix
  if (field === 'currentAge') return { ...fix, message: t('limit'), action: t('currentAge') }
  const when = { age, year: String(yearForAge(age, ages.currentAge)) }
  if (field === 'endAge') {
    const message =
      ages.retirementAge <= ages.currentAge || ages.retirementAge > LAST_RETIREMENT_AGE
        ? t('extendFirst', { current: ages.currentAge, end: ages.endAge, age })
        : t('extend', { end: age })
    return { ...fix, message, action: t('chooseEnd', when) }
  }
  return {
    ...fix,
    message:
      ages.retirementAge > LAST_RETIREMENT_AGE
        ? t('latest', { age })
        : age === fix.max
          ? t('only', { age })
          : t('range', { min: age, max: fix.max }),
    action: t('chooseRetirement', when),
  }
}
