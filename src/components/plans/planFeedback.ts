import { toast } from '@/components/ui/toast'

// Save and copy confirmations describe the last plan action. Retire that
// one message on the next edit, leaving errors, downloads and Undo intact.
const statusId = 'plan-status'

export function showPlanStatus(message: string) {
  toast.success(message, { id: statusId })
}

export function clearPlanStatus() {
  toast.remove(statusId)
}
