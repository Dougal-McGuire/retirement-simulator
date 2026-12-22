'use client'

import { useTranslations } from 'next-intl'
import { LIFE_TABLE_PERIOD, longevityBeyond } from '@/lib/longevity/lifeTable'
import type { SimulationParams } from '@/types'
import { cn } from '@/lib/utils'

/** How many people of this age outlive the plan: what the last age is chosen against. */
export function LongevityNote({
  params,
  endAge = params.endAge,
  className,
}: {
  params: Pick<SimulationParams, 'currentAge' | 'endAge' | 'householdType'>
  endAge?: number
  className?: string
}) {
  const t = useTranslations('workspace.longevity')
  const share = longevityBeyond(params.currentAge, endAge)
  if (!share) return null
  const count = (value: number) => (value === 0 ? t('underOne') : String(value))
  return (
    <p className={cn('text-sm text-muted-foreground', className)} data-testid="longevity-note">
      {t('reach', {
        age: share.birthday,
        women: count(share.women),
        men: count(share.men),
      })}{' '}
      {params.householdType === 'couple' && `${t('either', { count: count(share.either) })} `}
      {t('source', { period: LIFE_TABLE_PERIOD })}
    </p>
  )
}
