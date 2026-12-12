'use client'

import { useState, type ComponentProps } from 'react'
import { Link } from '@/navigation'

type SetupLinkProps = Pick<ComponentProps<typeof Link>, 'children' | 'className' | 'onNavigate'>

/** The same setup destination is in the dock, column and footer. Load it
 * when someone reaches for the link, leaving the initial chart and worker
 * free of requests for a different page. */
export function SetupLink(props: SetupLinkProps) {
  const [intent, setIntent] = useState(false)
  const prepare = () => setIntent(true)
  return (
    <Link
      {...props}
      href="/setup"
      prefetch={intent ? null : false}
      onFocus={prepare}
      onMouseEnter={prepare}
      onTouchStart={prepare}
    />
  )
}
