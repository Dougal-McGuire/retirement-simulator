'use client'

import { memo } from 'react'
import { useTranslations } from 'next-intl'
import { ArrowRight, X } from 'lucide-react'
import { useDismissWelcome, useWelcomeDismissed } from '@/lib/stores/displayStore'
import { useExamplePlan } from './useExamplePlan'
import { SetupLink } from './SetupLink'

/**
 * Quiet, single-line nudge for first-time visitors still looking at the default
 * example plan: leads straight into the guided 2-minute setup wizard and hides
 * automatically as soon as they edit anything, add a plan, or dismiss it.
 */
export const PristineSetupBanner = memo(function PristineSetupBanner() {
  const t = useTranslations('workspace.column.pristine')
  const dismissed = useWelcomeDismissed()
  const dismiss = useDismissWelcome()
  const pristine = useExamplePlan()
  if (!pristine || dismissed) return null
  return (
    <div className="ws-pristine-banner" data-testid="pristine-setup-banner">
      <SetupLink className="ws-pristine-link" data-testid="pristine-setup-link">
        <span>{t('cta')}</span>
        <ArrowRight size={14} aria-hidden="true" />
      </SetupLink>
      <button
        type="button"
        className="ws-pristine-dismiss"
        data-testid="pristine-setup-dismiss"
        aria-label={t('dismiss')}
        title={t('dismiss')}
        onClick={dismiss}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  )
})
