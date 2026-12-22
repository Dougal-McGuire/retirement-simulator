'use client'

import { BookOpen } from 'lucide-react'
import { useTranslations } from 'next-intl'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { LIFE_TABLE_PERIOD, LIFE_TABLE_URL } from '@/lib/longevity/lifeTable'
import {
  HISTORICAL_FIRST_YEAR,
  HISTORICAL_LAST_YEAR,
  HISTORICAL_PATH_COUNT,
} from '@/lib/simulation/data/historicalMarket'

// Citations stay in their original language in both locales.

const SOURCES: readonly { key: string; label: string; href: string | null }[] = [
  {
    key: 'bengen',
    label: 'Bengen (1994): Determining Withdrawal Rates Using Historical Data',
    href: 'https://www.financialplanningassociation.org/sites/default/files/2021-04/MAR04%20Determining%20Withdrawal%20Rates%20Using%20Historical%20Data.pdf',
  },
  {
    key: 'guyton',
    label: 'Guyton & Klinger (2006): Decision Rules and Maximum Initial Withdrawal Rates',
    href: 'https://www.financialplanningassociation.org/article/journal/MAR06-decision-rules-and-maximum-initial-withdrawal-rates',
  },
  {
    key: 'schreiber',
    label:
      'Schreiber & Weber (2023): Entsparen im Alter – Entnahmestrategien für die Rentenphase (Strategie B1)',
    href: null,
  },
  {
    key: 'anarkulova',
    label: "Anarkulova, Cederburg, O'Doherty, Sias (2025): The Safe Withdrawal Rate",
    href: 'https://ssrn.com/abstract=4227132',
  },
  {
    key: 'ubs',
    label: 'Dimson, Marsh, Staunton (2025): UBS Global Investment Returns Yearbook',
    href: 'https://www.ubs.com/global/en/investment-bank/insights-and-data/2025/global-investment-returns-yearbook-2025.html',
  },
  {
    key: 'invstg',
    label: '§ 20 InvStG (Teilfreistellung)',
    href: 'https://www.gesetze-im-internet.de/invstg_2018/__20.html',
  },
  {
    key: 'estg',
    label: '§ 32d EStG (Abgeltungsteuer)',
    href: 'https://www.gesetze-im-internet.de/estg/__32d.html',
  },
  {
    key: 'lifeTable',
    label: `Statistisches Bundesamt (Destatis): Sterbetafeln ${LIFE_TABLE_PERIOD}`,
    href: LIFE_TABLE_URL,
  },
]

export function MethodologyDialog({
  triggerClassName = 'ws-link-button',
  testId = 'methodology-trigger',
  showIcon = false,
}: {
  triggerClassName?: string
  testId?: string
  showIcon?: boolean
}) {
  const t = useTranslations('workspace.methodology')
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className={triggerClassName} data-testid={testId}>
          {showIcon && <BookOpen size={15} aria-hidden="true" />}
          {t('trigger')}
        </button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[85vh] overflow-y-auto sm:max-w-2xl"
        data-testid="methodology-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('intro')}</DialogDescription>
        </DialogHeader>
        <div className="ws-methodology-body">
          <section>
            <h3>{t('model.title')}</h3>
            <p>
              {t('model.body', {
                count: HISTORICAL_PATH_COUNT,
                first: HISTORICAL_FIRST_YEAR,
                last: HISTORICAL_LAST_YEAR,
              })}
            </p>
          </section>
          <section>
            <h3>{t('taxes.title')}</h3>
            <p>{t('taxes.body')}</p>
          </section>
          <section>
            <h3>{t('rules.title')}</h3>
            <p>{t('rules.body')}</p>
          </section>
          <section>
            <h3>{t('limits.title')}</h3>
            <p>{t('limits.body')}</p>
          </section>
          <section>
            <h3>{t('sources.title')}</h3>
            <ul className="ws-methodology-sources">
              {SOURCES.map((source) => (
                <li key={source.key}>
                  {source.href ? (
                    <a href={source.href} target="_blank" rel="noopener noreferrer">
                      {source.label}
                    </a>
                  ) : (
                    source.label
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
