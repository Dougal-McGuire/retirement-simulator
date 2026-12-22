import { RecommendationList } from '@/components/charts/RecommendationList'
import { AssumptionList } from './AssumptionList'
import { LeverImpactList } from './LeverImpactList'
import { UncertainFlowsList } from './UncertainFlowsList'

export function ImpactPanel() {
  return (
    <div className="ws-levers">
      <LeverImpactList />
      <UncertainFlowsList />
      <AssumptionList />
      <RecommendationList />
    </div>
  )
}
