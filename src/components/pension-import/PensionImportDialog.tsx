'use client'

import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { signIn } from 'next-auth/react'
import { useFormatter, useLocale, useTranslations } from 'next-intl'
import { FileText, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  ImportError,
  groupDocuments,
  isImportable,
  loadKey,
  readDocument,
  type ImportDocument,
  type SavedKey,
} from '@/lib/pensionImport/client'
import {
  buildProposals,
  defaultChoice,
  proposalFlow,
  type ImportPlan,
  type PensionProposal,
  type ProposalChoice,
} from '@/lib/pensionImport/proposal'
import {
  IMPORT_FILE_TYPES,
  MAX_DOCUMENTS,
  type ImportErrorCode,
  type PensionContract,
} from '@/lib/pensionImport/schema'
import { createFlowId } from '@/lib/plans/flowOps'
import { cn } from '@/lib/utils'
import type { CashFlow } from '@/types'
import { ImportKey } from './ImportKey'
import { ProposalCard } from './ProposalCard'
import './pension-import.css'

interface PensionImportDialogProps {
  signedIn: boolean
  plan: ImportPlan
  returnFocusRef: RefObject<HTMLButtonElement | null>
  onClose: () => void
  onImport: (flows: CashFlow[]) => void
}

interface ReviewItem {
  id: string
  proposal: PensionProposal
  choice: ProposalChoice
  included: boolean
}

interface Failure {
  label: string
  code: ImportErrorCode | 'no-amounts'
}

export function PensionImportDialog({
  signedIn,
  plan,
  returnFocusRef,
  onClose,
  onImport,
}: PensionImportDialogProps) {
  const t = useTranslations('pensionImport')
  const tFlows = useTranslations('setup.cashFlows')
  const locale = useLocale()
  const format = useFormatter()
  const inputId = useId()
  /** The account's API key: undefined while asking, an error code if that failed. */
  const [savedKey, setSavedKey] = useState<SavedKey | ImportErrorCode | null | undefined>()
  const [documents, setDocuments] = useState<ImportDocument[]>([])
  const [rejected, setRejected] = useState(0)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [failures, setFailures] = useState<Failure[]>([])
  const [items, setItems] = useState<ReviewItem[] | null>(null)
  const [dragging, setDragging] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    if (!signedIn) return
    const abort = new AbortController()
    loadKey(abort.signal).then(setSavedKey, (error) => {
      if (!abort.signal.aborted) setSavedKey(error instanceof ImportError ? error.code : 'busy')
    })
    return () => abort.abort()
  }, [signedIn])

  const label = (doc: ImportDocument) =>
    doc.id === 'photos' ? t('pick.photos', { count: doc.files.length }) : doc.files[0].name

  function addFiles(list: FileList | null) {
    const incoming = Array.from(list ?? [])
    const usable = incoming.filter(isImportable)
    const known = documents.flatMap((doc) => doc.files)
    const next = groupDocuments([
      ...known,
      ...usable.filter(
        (file) =>
          !known.some(
            (other) =>
              other.name === file.name &&
              other.size === file.size &&
              other.lastModified === file.lastModified
          )
      ),
    ])
    setDocuments(next.slice(0, MAX_DOCUMENTS))
    setRejected(incoming.length - usable.length + Math.max(0, next.length - MAX_DOCUMENTS))
    setFailures([])
  }

  async function read() {
    const abort = new AbortController()
    controller.current = abort
    setFailures([])
    setProgress({ done: 0, total: documents.length })
    const contracts: PensionContract[][] = documents.map(() => [])
    const problems: Failure[] = []
    // Two at a time: quick for a handful of letters without a burst of requests.
    let next = 0
    const worker = async () => {
      while (next < documents.length && !abort.signal.aborted) {
        const index = next++
        try {
          contracts[index] = await readDocument(documents[index], locale, abort.signal)
        } catch (error) {
          problems.push({
            label: label(documents[index]),
            code: error instanceof ImportError ? error.code : 'unreadable',
          })
        }
        setProgress((current) => current && { ...current, done: current.done + 1 })
      }
    }
    await Promise.all([worker(), worker()])
    if (abort.signal.aborted) return
    setProgress(null)

    const found = contracts.flat()
    const proposals = buildProposals(found, plan, {
      statutory: tFlows('defaults.statutoryPension'),
    })
    if (found.length > proposals.length)
      problems.push({ label: t('review.title', { count: found.length }), code: 'no-amounts' })
    setFailures(problems)
    if (proposals.length === 0) return
    setItems(
      proposals.map((proposal) => ({
        id: createFlowId(),
        proposal,
        choice: defaultChoice(proposal),
        included: !proposal.outdated,
      }))
    )
    requestAnimationFrame(() => heading.current?.focus())
  }

  function flowOf({ id, proposal, choice }: ReviewItem): CashFlow | null {
    const month = proposal.statementMonth
    const note = [
      month
        ? t('note.dated', {
            month: format.dateTime(new Date(`${month}-15T12:00:00Z`), {
              month: '2-digit',
              year: 'numeric',
            }),
          })
        : t('note.undated'),
      choice.payout === 'pension' &&
        choice.stopContributions &&
        proposal.paidUpShare !== null &&
        plan.retirementAge < choice.startAge &&
        t('note.contributions', { age: plan.retirementAge }),
    ]
      .filter(Boolean)
      .join(' · ')
    return proposalFlow(proposal, choice, plan, { id, note })
  }

  const update = (id: string, change: Partial<ReviewItem>) =>
    setItems(
      (current) => current?.map((item) => (item.id === id ? { ...item, ...change } : item)) ?? null
    )

  const included = items?.filter((item) => item.included) ?? []
  const flows = included.flatMap((item) => flowOf(item) ?? [])
  const targets = included.flatMap((item) => item.choice.replaces ?? [])
  const twice = targets.find((target, index) => targets.indexOf(target) !== index)
  const ready = flows.length > 0 && flows.length === included.length && twice === undefined

  function body() {
    if (!signedIn)
      return (
        <>
          <div className="pension-import-scroll">
            <DialogDescription>{t('signIn.text')}</DialogDescription>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button
              type="button"
              data-testid="pension-import-sign-in"
              onClick={() =>
                void signIn('google', {
                  redirectTo: `${window.location.pathname}${window.location.search}`,
                })
              }
            >
              {t('signIn.action')}
            </Button>
          </DialogFooter>
        </>
      )

    if (items)
      return (
        <>
          <div className="pension-import-scroll" data-testid="pension-import-review">
            <DialogDescription>{t('review.text')}</DialogDescription>
            {failureList}
            <ul className="pension-import-cards">
              {items.map((item) => (
                <li key={item.id}>
                  <ProposalCard
                    proposal={item.proposal}
                    choice={item.choice}
                    included={item.included}
                    plan={plan}
                    conflict={item.included && item.choice.replaces === (twice ?? '')}
                    onInclude={(value) => update(item.id, { included: value })}
                    onChange={(choice) => update(item.id, { choice })}
                  />
                </li>
              ))}
            </ul>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button
              type="button"
              disabled={!ready}
              data-testid="pension-import-apply"
              onClick={() => {
                onImport(flows)
                onClose()
              }}
            >
              {t('review.apply', { count: included.length })}
            </Button>
          </DialogFooter>
        </>
      )

    // Files can be picked once there is a key to read them with.
    if (!savedKey || typeof savedKey === 'string')
      return (
        <>
          <div className="pension-import-scroll">
            <DialogDescription>{t('pick.text')}</DialogDescription>
            {savedKey === undefined && <p role="status">{t('key.loading')}</p>}
            {typeof savedKey === 'string' && <p role="alert">{t(`errors.${savedKey}`)}</p>}
            {savedKey === null && <ImportKey saved={null} onChange={setSavedKey} />}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
          </DialogFooter>
        </>
      )

    return (
      <>
        <div className="pension-import-scroll">
          <DialogDescription>{t('pick.text')}</DialogDescription>
          {progress ? (
            <div className="pension-import-progress" role="status">
              <progress
                value={progress.done}
                max={progress.total}
                aria-label={t('reading.title')}
              />
              <strong>{t('reading.progress', progress)}</strong>
              <p>{t('reading.hint')}</p>
            </div>
          ) : (
            <>
              <label
                htmlFor={inputId}
                className={cn('pension-import-drop', dragging && 'is-dragging')}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setDragging(false)
                  addFiles(event.dataTransfer.files)
                }}
              >
                <input
                  id={inputId}
                  type="file"
                  multiple
                  className="sr-only"
                  data-testid="pension-import-files"
                  accept={IMPORT_FILE_TYPES.join(',')}
                  onChange={(event) => {
                    addFiles(event.target.files)
                    // Choosing the same file again has to count as a change.
                    event.target.value = ''
                  }}
                />
                <FileText size={20} aria-hidden="true" />
                <strong>{t('pick.choose')}</strong>
                <span>{t('pick.formats')}</span>
              </label>
              {rejected > 0 && <p role="alert">{t('pick.rejected', { count: rejected })}</p>}
              {documents.length > 0 && (
                <ul className="pension-import-files" data-testid="pension-import-list">
                  {documents.map((doc) => (
                    <li key={doc.id}>
                      <span>{label(doc)}</span>
                      <button
                        type="button"
                        aria-label={t('pick.remove', { name: label(doc) })}
                        onClick={() =>
                          setDocuments((current) => current.filter((entry) => entry.id !== doc.id))
                        }
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {failureList}
              <ImportKey saved={savedKey} onChange={setSavedKey} />
            </>
          )}
          <p className="pension-import-privacy" data-testid="pension-import-privacy">
            {t('privacy')}
          </p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            type="button"
            disabled={documents.length === 0 || progress !== null}
            data-testid="pension-import-read"
            onClick={() => void read()}
          >
            {t('pick.read')}
          </Button>
        </DialogFooter>
      </>
    )
  }

  const failureList = failures.length > 0 && (
    <ul className="pension-import-failures" role="alert" data-testid="pension-import-failures">
      {failures.map((failure, index) => (
        <li key={index}>
          <strong>{failure.label}</strong> {t(`errors.${failure.code}`)}
        </li>
      ))}
    </ul>
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="pension-import bg-card"
        data-testid="pension-import-dialog"
        // A stray tap beside the dialog must not throw away a paid reading.
        onInteractOutside={(event) => {
          if (progress || items) event.preventDefault()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          returnFocusRef.current?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader>
          <DialogTitle ref={heading} tabIndex={-1}>
            {items ? t('review.title', { count: items.length }) : t('title')}{' '}
            <span className="pension-import-beta">{t('beta')}</span>
          </DialogTitle>
        </DialogHeader>
        {body()}
      </DialogContent>
    </Dialog>
  )
}
