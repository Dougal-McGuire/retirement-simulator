import { useEffect, useReducer, useState } from 'react'
import type { RetirementAgeComparison } from '@/lib/simulation/retirementFrontier'
import { useWorkspaceUiStore } from '../useWorkspaceUiStore'

interface AgeSettings {
  budgetOverride: string | null
  probability: string
  endOverride: string | null
  maxOverride: string | null
  final: boolean
  includeIncome: boolean
}

const defaults: AgeSettings = {
  budgetOverride: null,
  probability: '90',
  endOverride: null,
  maxOverride: null,
  final: false,
  includeIncome: true,
}

interface Run {
  inputs: string
  status: 'running' | 'error' | 'done'
  progress?: { done: number; total: number }
  result?: RetirementAgeComparison
}

export interface AgeTrial {
  scope: string
  settings: AgeSettings
  inspected: number | null
  completed: Run | null
}

/**
 * A language switch remounts this form. Keep one in-memory snapshot so
 * even an unfinished input survives, without repeating a detailed run.
 * A completed result is still subject to the full input check in the form.
 * Worker progress, errors and UI focus belong to the current mount only.
 */
export function useAgeTrial(scope: string) {
  const [restored] = useState(() => {
    const saved = useWorkspaceUiStore.getState().ageTrial
    return saved?.scope === scope ? saved : null
  })
  const [settings, edit] = useReducer(
    (current: AgeSettings, change: Partial<AgeSettings>) => ({ ...current, ...change }),
    restored?.settings ?? defaults
  )
  const [inspected, setInspected] = useState<number | null>(restored?.inspected ?? null)
  const [run, setRun] = useState<Run | null>(restored?.completed ?? null)
  const completed = run?.status === 'done' ? run : null
  useEffect(() => {
    useWorkspaceUiStore.setState({ ageTrial: { scope, settings, inspected, completed } })
  }, [scope, settings, inspected, completed])

  const changed = (Object.keys(defaults) as (keyof AgeSettings)[]).some(
    (key) => settings[key] !== defaults[key]
  )
  return {
    settings,
    edit,
    changed,
    resetSettings: () => edit(defaults),
    inspected,
    setInspected,
    run,
    setRun,
    autoStart: !restored?.completed && !changed,
  }
}
