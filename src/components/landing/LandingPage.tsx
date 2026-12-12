import { Suspense } from 'react'
import { ArrowRight, ShieldCheck, Sunrise, ChartNoAxesCombined } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'
import { Link } from '@/navigation'
import { Button } from '@/components/ui/button'
import { ExamplePlanButton } from '@/components/plans/ExamplePlanButton'
import { AppearanceSwitch } from '@/components/navigation/AppearanceSwitch'
import { FanChartPreview } from './FanChartPreview'
import { LandingHeaderActions } from './LandingHeaderActions'
import { getLandingPreviews } from './preview-data'
import './landing.css'

/**
 * The landing page: one screen in the workspace's own visual language — the
 * same bar, type scale, colours and asset chart — so a stranger sees what the
 * app is before opening it. Returning visitors with a session never get here:
 * the proxy forwards them to the workspace (`src/proxy.ts`).
 */
export function LandingPage() {
  const t = useTranslations('landing')
  const format = useFormatter()
  const year = String(new Date().getFullYear())

  const examples = getLandingPreviews()
  const runsLabel = format.number(examples.default.runs)

  return (
    <div className="lp">
      <header id="navigation" className="lp-bar">
        <div className="lp-bar-inner">
          <Link href="/" className="lp-name">
            <Sunrise aria-hidden="true" />
            <span>{t('nav.appName')}</span>
          </Link>
          <div className="lp-actions">
            {/* `useSearchParams` inside needs a boundary for static rendering;
                the fallback is the bar without its buttons for one tick. */}
            <Suspense fallback={null}>
              <LandingHeaderActions />
            </Suspense>
          </div>
        </div>
      </header>

      <main id="main-content" className="lp-main">
        <div className="lp-hero">
          <div className="lp-copy">
            <p className="lp-eyebrow">
              <ChartNoAxesCombined size={16} aria-hidden="true" />
              {t('hero.badge')}
            </p>
            <h1 className="lp-title">
              {t('hero.titleLine1')} <span>{t('hero.titleLine2', { runs: runsLabel })}</span>
            </h1>
            <p className="lp-lede">{t('hero.lede')}</p>
            <p className="lp-text">{t('hero.subtitle')}</p>
          </div>
          <div className="lp-ctas">
            <Button asChild className="lp-cta">
              <Link href="/setup">
                {t('hero.ctaPrimary')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <ExamplePlanButton variant="outline" />
          </div>

          <div className="lp-preview">
            <FanChartPreview examples={examples} />
          </div>
          <p className="lp-note">
            <ShieldCheck size={18} aria-hidden="true" />
            {t('hero.note')}
          </p>
        </div>
      </main>

      <footer className="lp-foot">
        <div className="lp-foot-inner">
          <p className="lp-foot-text">{t('footer.copyright', { year })}</p>
          <nav className="lp-foot-links" aria-label={t('footer.label')}>
            <Link href="/setup">{t('footer.setup')}</Link>
            <Link href="/simulation">{t('footer.simulation')}</Link>
          </nav>
          <AppearanceSwitch />
        </div>
      </footer>
    </div>
  )
}
