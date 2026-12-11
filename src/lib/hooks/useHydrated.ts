'use client'

import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/** Keep server-rendered controls disabled until React can handle their input. */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  )
}
