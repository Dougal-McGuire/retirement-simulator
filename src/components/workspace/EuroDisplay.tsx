'use client'

import { useTranslations } from 'next-intl'
import { SegmentedRadio } from '@/components/ui/segmented-radio'
import { useDisplayReal, useSetDisplayReal } from '@/lib/stores/displayStore'

/**
 * Shared euro setting in setup, the workspace bar and the comparison dialog.
 * On narrow phones the bar uses short labels with full accessible names.
 */
export function EuroDisplay({ testId = 'display-toggle' }: { testId?: string }) {
  const t = useTranslations('simulation.display')
  const real = useDisplayReal()
  const setReal = useSetDisplayReal()
  const label = (full: string, short: string) => (
    <>
      <span className="workspace-euro-full">{full}</span>
      <span className="workspace-euro-short" aria-hidden="true">
        {short}
      </span>
    </>
  )
  return (
    <SegmentedRadio
      className="workspace-euro"
      ariaLabel={t('label')}
      testId={testId}
      value={real}
      onChange={setReal}
      options={[
        { value: false, label: label(t('nominal'), t('nominalShort')) },
        { value: true, label: label(t('real'), t('realShort')) },
      ]}
    />
  )
}
