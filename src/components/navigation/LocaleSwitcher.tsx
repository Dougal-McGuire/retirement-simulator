'use client'

import { useTransition } from 'react'
import { Check } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { usePathname, useRouter } from '@/navigation'
import { defaultLocale, isLocale, locales } from '@/i18n/config'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

interface LocaleSwitcherProps {
  className?: string
  size?: 'sm' | 'default'
  choices?: boolean
  beforeChange?: (navigate: () => void) => void
}

export function LocaleSwitcher({
  className,
  size = 'sm',
  choices,
  beforeChange,
}: LocaleSwitcherProps) {
  const router = useRouter()
  const pathname = usePathname()
  const currentLocale = useLocale()
  const locale = isLocale(currentLocale) ? currentLocale : defaultLocale
  const t = useTranslations('localeSwitcher')
  const [isPending, startTransition] = useTransition()

  const handleChange = (nextLocale: string) => {
    if (!isLocale(nextLocale) || nextLocale === locale) return

    // A group can open while resolving a pending edit. Read the address
    // only when the actual switch is made, keeping duplicate query keys.
    const navigate = () =>
      startTransition(() => {
        const { search, hash } = window.location
        router.replace(pathname + search + hash, { locale: nextLocale, scroll: false })
      })
    if (beforeChange) beforeChange(navigate)
    else navigate()
  }

  if (choices) {
    return (
      <div className="workspace-language">
        <span aria-hidden="true">{t('label')}</span>
        <div role="group" aria-label={t('label')} aria-busy={isPending}>
          {locales.map((option) => (
            <button
              type="button"
              key={option}
              lang={option}
              aria-pressed={option === locale}
              disabled={isPending}
              onClick={() => handleChange(option)}
            >
              {option === locale && <Check size={16} aria-hidden="true" />}
              {t(`options.${option}`)}
            </button>
          ))}
        </div>
      </div>
    )
  }
  return (
    <Select value={locale} onValueChange={handleChange} disabled={isPending}>
      <SelectTrigger
        aria-label={t('label')}
        size={size}
        className={cn('w-48 justify-between', className)}
      >
        <SelectValue placeholder={t(`options.${locale}`)} />
      </SelectTrigger>
      <SelectContent>
        {locales.map((availableLocale) => (
          <SelectItem key={availableLocale} value={availableLocale} lang={availableLocale}>
            {t(`options.${availableLocale}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
