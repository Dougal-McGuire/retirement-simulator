import type { ReactElement } from 'react'
import { toast } from '@/components/ui/toast'

// Save and copy confirmations describe the last plan action. Retire that
// one message on the next edit, leaving errors, downloads and Undo intact.
const statusId = 'plan-status'
const restoredId = 'plan-restored'

export function showPlanStatus(message: string) {
  toast.success(message, { id: statusId, className: 'ui-dialog-notice' })
}

export function clearPlanStatus() {
  toast.remove(statusId)
}

// A recovered draft becomes dirty immediately. Keep its confirmation separate
// from the save notice that the first keystroke retires.
export function showPlanRestored(message: string | ReactElement) {
  toast.success(message, { id: restoredId, className: 'ui-dialog-notice' })
}

export function clearPlanConfirmations() {
  clearPlanStatus()
  toast.remove(restoredId)
}
