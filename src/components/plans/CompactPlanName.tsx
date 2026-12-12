/** Similar plans often differ only at the end, for example "Retire at 62"
 * and "Retire at 65". Give the suffix priority when space is tight. */
export function CompactPlanName({ name }: { name: string }) {
  const segments = Array.from(
    new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(name)
  )
  const split = segments.length > 6 ? segments.at(-4)!.index : name.length
  return (
    <span className="flex min-w-0 overflow-hidden whitespace-pre" title={name}>
      <span className="min-w-0 overflow-hidden text-ellipsis">{name.slice(0, split)}</span>
      {split < name.length && <span className="shrink-0">{name.slice(split)}</span>}
    </span>
  )
}

export function planNotice(action: string, name: string) {
  return (
    <span className="block min-w-0 w-full">
      {action} <CompactPlanName name={name} />
    </span>
  )
}
