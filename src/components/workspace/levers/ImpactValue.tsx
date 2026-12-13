import { ArrowRight } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { useMoney } from '@/lib/hooks/useMoney'
import { useRateFormat } from '../ResultFigures'
import { WorstDecileUnit } from './SaturatedCallout'
import { impactBar, shownChange, type Impact, type ImpactBounds } from './impact'

interface Props {
  impact: Impact
  saturated: boolean
  bounds: ImpactBounds
  flow?: { on: boolean; name: string }
}

/** Show the change and the resulting figure together. The small bars
 * compare changes across the list, with one zero even on mixed signs. */
export function ImpactValue({ impact, saturated, bounds, flow }: Props) {
  const format = useFormatter()
  const rate = useRateFormat()
  const t = useTranslations('planDashboard.scenarios')
  const tl = useTranslations('workspace.levers')
  const tf = useTranslations('workspace.levers.flows')
  const money = useMoney()
  const value = shownChange(impact, saturated)
  const bar = impactBar(value, bounds)
  const tone = value > 0 ? 'ok' : value < 0 ? 'danger' : 'neutral'
  const sign = value > 0 ? '+' : value < 0 ? '−' : '±'
  const decimal = { minimumFractionDigits: 1, maximumFractionDigits: 1 }
  const delta = saturated
    ? sign + money.compact(Math.abs(value))
    : t('deltaPoints', { value: sign + format.number(Math.abs(value), decimal) })
  const result = saturated ? money.full(impact.worstDecileEnd) : rate(impact.successRate)
  const ariaKey = saturated
    ? flow?.on
      ? 'withoutAriaAssets'
      : 'withAriaAssets'
    : flow?.on
      ? 'withoutAria'
      : 'withAria'
  return (
    <>
      <span
        className={`ds-delta ds-delta--${tone}`}
        data-testid={flow ? 'uncertain-flow-delta' : 'stress-lever-delta'}
        data-value={flow ? impact.delta : undefined}
        aria-hidden={flow ? true : undefined}
      >
        {flow ? tf(flow.on ? 'without' : 'with', { delta }) : delta}
        {bar && (
          <span className="ws-impact-track" aria-hidden="true">
            <span style={{ left: bar.left + '%', width: bar.width + '%' }} />
            <i style={{ left: bar.zero + '%' }} />
          </span>
        )}
      </span>
      <ArrowRight size={14} aria-hidden="true" />
      <span className="ws-levers-effect-result" aria-hidden={flow ? true : undefined}>
        {!flow && <span className="sr-only">{tl('leadsTo')} </span>}
        {result}
        {saturated && <WorstDecileUnit />}
      </span>
      {flow && (
        <span className="sr-only">{tf(ariaKey, { name: flow.name, delta, value: result })}</span>
      )}
    </>
  )
}
