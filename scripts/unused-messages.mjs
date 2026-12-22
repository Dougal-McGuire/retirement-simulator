/**
 * Lists catalog messages no component reads: `pnpm i18n:unused`.
 *
 * Every `t(...)` call is resolved with the TypeScript checker, so keys built
 * from unions (`t(`sections.${id}.title`)`) count as read. A helper that is
 * handed a translator does not know its namespace; its keys count for every
 * message with that ending. Exits 1 when a message is left over.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '')
const config = ts.readConfigFile(`${root}/tsconfig.json`, ts.sys.readFile).config
const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root)
const files = parsed.fileNames.filter((f) => f.includes('/src/') && !f.includes('__tests__'))
const program = ts.createProgram(files, { ...parsed.options, noEmit: true, incremental: false })
const checker = program.getTypeChecker()

const messages = []
const collect = (node, prefix) => {
  for (const [key, value] of Object.entries(node))
    if (typeof value === 'object') collect(value, `${prefix}${key}.`)
    else messages.push(prefix + key)
}
collect(JSON.parse(readFileSync(`${root}/src/i18n/messages/en.json`, 'utf8')), '')

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The key patterns a type can hold; `.+` stands for a part only known at run time. */
function patterns(type) {
  if (type.isUnion()) return type.types.flatMap(patterns)
  if (type.isStringLiteral()) return [escape(type.value)]
  if (type.flags & ts.TypeFlags.TemplateLiteral) return [type.texts.map(escape).join('.+')]
  return []
}

/** Like `patterns`, but a template with a plain string in it still tells its fixed parts. */
function keyPatterns(argument) {
  const found = patterns(checker.getTypeAtLocation(argument))
  if (found.length > 0 || !ts.isTemplateExpression(argument)) return found
  const texts = [argument.head.text, ...argument.templateSpans.map((span) => span.literal.text)]
  return texts.some(Boolean) ? [texts.map(escape).join('.+')] : []
}

/** Namespaces of an identifier that holds a translator, or null when it is not declared here. */
function namespaces(node) {
  if (!ts.isIdentifier(node)) return null
  const declaration = checker.getSymbolAtLocation(node)?.valueDeclaration
  if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer)
    return null
  let call = declaration.initializer
  if (ts.isAwaitExpression(call)) call = call.expression
  if (!ts.isCallExpression(call) || !/^(use|get)Translations$/.test(call.expression.getText()))
    return null
  const [argument] = call.arguments
  if (!argument) return ['']
  if (!ts.isObjectLiteralExpression(argument)) return patterns(checker.getTypeAtLocation(argument))
  const named = argument.properties.find((property) => property.name?.getText() === 'namespace')
  return named ? patterns(checker.getTypeAtLocation(named.initializer)) : ['']
}

const read = new Set()
function visit(node) {
  if (ts.isCallExpression(node) && node.arguments[0]) {
    let callee = node.expression
    let whole = '' // `t.raw('group')` reads everything below the key.
    if (ts.isPropertyAccessExpression(callee) && /^(rich|raw|has|markup)$/.test(callee.name.text)) {
      if (callee.name.text === 'raw') whole = '(?:\\..+)?'
      callee = callee.expression
    }
    const known = namespaces(callee)
    const handed = ts.isIdentifier(callee) && /^(t([A-Z]\w*)?|translate)$/.test(callee.text)
    if (known || handed)
      for (const key of keyPatterns(node.arguments[0]))
        for (const namespace of known ?? ['.+'])
          read.add(`^${namespace ? `${namespace}\\.` : ''}${key}${whole}$`)
  }
  ts.forEachChild(node, visit)
}
for (const file of program.getSourceFiles()) if (files.includes(file.fileName)) visit(file)

const readers = [...read].map((pattern) => new RegExp(pattern))
const unused = messages.filter((key) => !readers.some((reader) => reader.test(key)))
for (const key of unused) console.log(key)
console.log(`${messages.length} messages, ${unused.length} unused`)
process.exitCode = unused.length > 0 ? 1 : 0
