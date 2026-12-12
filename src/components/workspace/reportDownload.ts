import type { SimulationResults, SimulationStore } from '@/types'
import { isUsableResults } from '@/lib/results/usableResults'
import { areSimulationParamsEqual } from '@/lib/simulation/planInsights'
import { runSimulationInClient } from '@/lib/simulation/workerClient'
import { useSimulationStore } from '@/lib/stores/simulationStore'
import { euroUnitFilenameSuffix, resolveEuroUnit } from '@/lib/pdf-generator/euroUnit'
import { ReportGenerationError } from '@/lib/pdf-generator/client/reportErrors'
import { reportFilename } from '@/lib/pdf-generator/client/reportFile'

function saveBlob(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Safari can cancel the download if the URL goes away inside the click.
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000)
}

/** A just-applied item can still be in the debounce window. Start that
 * calculation now, then use only a result for the exact requested inputs.
 * If editing continued in the meantime, the store drops the older run.
 * Recompute the snapshot in isolation in that case. */
export async function reportResults(snapshot: SimulationStore): Promise<SimulationResults> {
  const matches = (result: SimulationResults | null): result is SimulationResults =>
    isUsableResults(result) && areSimulationParamsEqual(snapshot.params, result.params)
  if (matches(snapshot.results)) return snapshot.results

  if (!snapshot.isLoading) await snapshot.runSimulation()
  const latest = useSimulationStore.getState()
  if (matches(latest.results)) return latest.results
  if (snapshot.isLoading || !areSimulationParamsEqual(snapshot.params, latest.params)) {
    return runSimulationInClient(snapshot.params)
  }
  throw new ReportGenerationError('render')
}

interface Request {
  snapshot: SimulationStore
  planName?: string
  locale: 'de' | 'en'
  displayReal: boolean
}

/** The unit, plan name and draft flag travel with the inputs the reader
 * chose. No changes after the click can rename the file or its contents. */
export async function downloadReport({ snapshot, planName, locale, displayReal }: Request) {
  const results = await reportResults(snapshot)
  let reportModule: typeof import('@/lib/pdf-generator/client/generateReportPdf')
  try {
    reportModule = await import('@/lib/pdf-generator/client/generateReportPdf')
  } catch (cause) {
    throw new ReportGenerationError('chunkLoad', cause)
  }
  const date = new Date()
  const blob = await reportModule.generateReportPdf({
    params: snapshot.params,
    results,
    locale,
    planName,
    isDraft: snapshot.isDirty,
    displayReal,
  })
  // Results without real series fall back to nominal even with today's € selected.
  const unitSuffix = euroUnitFilenameSuffix(resolveEuroUnit(results, displayReal), locale)
  saveBlob(blob, reportFilename(planName, unitSuffix, date, snapshot.isDirty ? locale : undefined))
}
