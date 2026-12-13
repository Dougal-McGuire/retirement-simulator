import {
  latestUndoNotice,
  subscribeToUndos,
  unregisterUndo,
  clearUndos,
  pruneUndos,
  registerUndo,
  runLatestUndo,
} from '../undoRegistry'

describe('undo registry (Ctrl/Cmd+Z on toasts)', () => {
  beforeEach(() => clearUndos())

  it('exposes exactly the notice the keyboard would undo, also after pruning', () => {
    const seen: Array<string | undefined> = []
    const stop = subscribeToUndos(() => seen.push(latestUndoNotice()))
    registerUndo('a', () => {}, 'first')
    registerUndo('b', () => {}, 'second')
    unregisterUndo('b')
    registerUndo('c', () => {}, 'third')
    runLatestUndo()
    pruneUndos(new Set(), Date.now() + 5000)
    stop()
    registerUndo('d', () => {}, 'other')
    expect(seen).toEqual(['first', 'second', 'first', 'third', 'first', undefined])
  })

  it('runs the newest undo once, then the one before', () => {
    const calls: string[] = []
    registerUndo('a', () => calls.push('a'))
    registerUndo('b', () => calls.push('b'))
    expect(runLatestUndo()).toBe(true)
    expect(runLatestUndo()).toBe(true)
    expect(runLatestUndo()).toBe(false)
    expect(calls).toEqual(['b', 'a'])
  })

  it('forgets the undo of a toast that left the screen, not of a brand-new one', () => {
    const calls: string[] = []
    registerUndo('gone', () => calls.push('gone'))
    registerUndo('fresh', () => calls.push('fresh'))
    const later = Date.now() + 5000
    pruneUndos(new Set(['fresh']), later)
    expect(runLatestUndo()).toBe(true)
    expect(runLatestUndo()).toBe(false)
    expect(calls).toEqual(['fresh'])

    registerUndo('new', () => calls.push('new'))
    pruneUndos(new Set())
    expect(runLatestUndo()).toBe(true)
    expect(calls).toEqual(['fresh', 'new'])
  })
})
