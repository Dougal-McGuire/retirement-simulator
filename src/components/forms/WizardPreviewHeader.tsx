'use client'

import { Loader2 } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { InfoTip } from '@/components/ui/info-tip'
import { SegmentedRadio } from '@/components/ui/segmented-radio'

// Keep the selected option and its keyboard focus in place while the worker
// runs. The value in the form is always the plan's path count.
export function WizardPreviewHeader({
  pending,
  historical,
  total,
  quick,
  selected,
  completed,
  onChange,
}: {
  pending: boolean
  historical: boolean
  total: number
  quick: number
  selected: number
  completed: number | undefined
  onChange?: (full: boolean) => void
}) {
  const t = useTranslations('setup.liveResult')
  const format = useFormatter()
  const choose = !historical && quick < total ? onChange : undefined
  const count = choose ? selected : completed
  const runs = count === undefined ? '' : format.number(count)
  const note = historical ? 'historicalNote' : count === total ? 'allNote' : 'note'
  return (
    <div className="setup-live-head">
      <strong>
        {pending ? (
          <span className="setup-live-state" role="status">
            <Loader2 className="animate-spin" size={14} aria-hidden="true" />
            {t('computing')}
          </span>
        ) : (
          <>
            <span className="setup-preview-long">{t('label')}</span>
            <span className="setup-preview-short" aria-hidden="true">
              {t('short')}
            </span>
          </>
        )}
      </strong>
      {choose ? (
        <SegmentedRadio
          testId="setup-preview-size"
          className="setup-preview-size"
          ariaLabel={t('size')}
          value={selected === total}
          onChange={choose}
          options={[
            { value: false, label: t('paths', { runs: format.number(quick) }) },
            { value: true, label: t('all', { runs: format.number(total) }) },
          ]}
        />
      ) : runs && !pending ? (
        <span className="setup-live-state">{t(historical ? 'historical' : 'paths', { runs })}</span>
      ) : null}
      {runs && (choose || !pending) && (
        <InfoTip
          side="bottom"
          label={t('label')}
          content={t(note, { runs, total: format.number(total) })}
        />
      )}
    </div>
  )
}
