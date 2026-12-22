import en from '../../../../i18n/messages/en.json'
import de from '../../../../i18n/messages/de.json'
import { WORKSPACE_SECTIONS } from '@/components/workspace/workspaceNav'

test.each([
  ['en', en],
  ['de', de],
] as const)('%s names every workspace section', (_locale, messages) => {
  const sections = messages.workspace.sections as Record<string, { title: string }>
  for (const id of WORKSPACE_SECTIONS) expect(sections[id].title).toBeTruthy()
  expect(messages.workspace.navigation).toBeTruthy()
})
