'use client'

import { useEffect, useState } from 'react'
import { useActivePlanId } from '@/lib/stores/simulationStore'
import {
  useWorkspaceUiStore,
  type ComparisonOptions,
} from '@/components/workspace/useWorkspaceUiStore'
import { useFanRange } from './FanRange'

const initial: ComparisonOptions = {
  full: false,
  allFlows: false,
  differencesOnly: false,
  picked: null,
  period: 'all',
  scale: 'full',
  table: false,
  difference: false,
}

function read<Key extends keyof ComparisonOptions>(
  key: Key,
  planId: string
): ComparisonOptions[Key] {
  const { comparison } = useWorkspaceUiStore.getState()
  const options: ComparisonOptions = comparison?.planId === planId ? comparison : initial
  return options[key]
}

/** A language switch and a new full calculation can remount these
 * controls. Only remember choices, never results or plan data. */
function useRemember<Key extends keyof ComparisonOptions>(
  key: Key,
  planId: string,
  value: ComparisonOptions[Key]
) {
  useEffect(() => {
    useWorkspaceUiStore.setState(({ comparison }) => ({
      comparison: {
        ...(comparison?.planId === planId ? comparison : { ...initial, planId }),
        [key]: value,
      },
    }))
  }, [key, planId, value])
}

export function useComparisonChoice<Key extends keyof ComparisonOptions>(key: Key) {
  const id = useActivePlanId()
  const [value, set] = useState<ComparisonOptions[Key]>(() => read(key, id))
  useRemember(key, id, value)
  return [value, set] as const
}

export function useComparisonRange(
  ages: readonly number[],
  retirementAge: number,
  selection: number | null,
  change: (age: number | null) => void,
  loading: boolean
) {
  const id = useActivePlanId()
  const [period] = useState(() => read('period', id))
  const range = useFanRange(ages, retirementAge, selection, change, { initial: period, loading })
  useRemember('period', id, range.view)
  return range
}
