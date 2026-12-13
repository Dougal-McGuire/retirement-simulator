'use client'

import { useSyncExternalStore } from 'react'
import { ArrowRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Link } from '@/navigation'
import { Button } from '@/components/ui/button'
import { useAuthEnabled } from '@/components/auth/AuthProvider'
import { useHydrated } from '@/lib/hooks/useHydrated'
import { DEMO_PLAN_NAME_KEY } from '@/lib/plans/demoPlan'
import { parseSetupProgress, STEP_KEYS } from '@/lib/plans/setupProgress'
import { safeGetItem } from '@/lib/storage/safeStorage'
import { SETUP_PROGRESS_KEY } from '@/lib/stores/persistenceKey'
import { isUntouchedStarter, usePlanSyncStore } from '@/lib/stores/planSync'
import { useActivePlan, usePlanIsDirty } from '@/lib/stores/simulationStore'

/** Only the kind of work belongs on the public landing page. Never
 * render names, financial data, or guest labels during account resolution. */
export function useGuestWork() {
  const hydrated = useHydrated()
  const enabled = useAuthEnabled()
  const guest = usePlanSyncStore((s) => s.namespaceReady && !s.namespaceUserId)
  const plan = useActivePlan()
  const draft = usePlanIsDirty()
  if (!hydrated || (enabled && !guest) || !plan) return null
  if (draft) return 'draft'
  if (
    plan.createdAt === plan.updatedAt &&
    plan.nameKey &&
    (plan.nameKey === DEMO_PLAN_NAME_KEY || isUntouchedStarter(plan))
  )
    return 'fresh'
  return 'saved'
}

function subscribe(refresh: () => void) {
  window.addEventListener('storage', refresh)
  window.addEventListener('pageshow', refresh)
  return () => {
    window.removeEventListener('storage', refresh)
    window.removeEventListener('pageshow', refresh)
  }
}
const readProgress = () => safeGetItem(SETUP_PROGRESS_KEY)

export function LandingSetupLink() {
  const t = useTranslations('landing.hero')
  const work = useGuestWork()
  const plan = useActivePlan()
  const raw = useSyncExternalStore(subscribe, readProgress, () => null)
  const total = STEP_KEYS.length
  const progress = work && plan ? parseSetupProgress(raw, total, plan.id) : null
  // Merely opening step one leaves a bookmark. Keep the welcome for
  // someone who hasn't entered anything or visited another step.
  const resume =
    progress && (progress.currentStep > 0 || progress.completed.length > 0 || work === 'draft')
  const label = resume
    ? t('resume', { step: progress.currentStep + 1, total })
    : work === 'saved' || work === 'draft'
      ? t('review')
      : t('ctaPrimary')
  return (
    <Button asChild className="lp-cta">
      <Link href="/setup">
        {label}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </Button>
  )
}
