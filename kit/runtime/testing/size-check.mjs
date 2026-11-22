// DO NOT EDIT — locked file from the nuxt-base kit (runtime/testing/size-check.mjs). Its hash is recorded in
// .scaffold.json; `scaffold check` reports local edits and `scaffold update` overwrites them.
//
// size-check — the file-size guard of `gate` (t1450). A NEW source file (.ts/.tsx/.vue/.js/.mjs/.cjs) over 500 lines
// (501+) fails the gate; a
// file that was already over the limit when the baseline was taken may keep existing, but GROWING it prints a warning
// (exit 0 — existing debt is never refactored backwards, it is just not allowed to compound silently). Test files,
// generated files (.d.ts) and anything outside the source roots are not checked.
//
//   node tests/kit/size-check.mjs [dir ...]         the check (the gate stage); dirs replace the default source roots
//   node tests/kit/size-check.mjs --write-baseline  re-record the current sizes (adopt once, or after fixing/shrinking
//                                                   files so the baseline tightens instead of only ever growing)
//
// The baseline is tests/kit/size-baseline.json of the CURRENT package (app-owned, commit it): {"files": {"<path>":
// <lines>}} holding exactly the files over the limit. Missing file = empty baseline: with no baseline every
// over-limit file counts as new and fails — do not delete it to "fix" the gate.
//
// Exit codes: 0 clean (warnings allowed), 1 new over-limit source file, 2 usage.

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const LIMIT = 500
const ROOTS = ['src', 'app', 'server', 'shared', 'lib']
const EXTS = /\.(?:[cm]?[jt]s|tsx|jsx|vue)$/
// Never walked, at any depth: dependency trees, build output, test directories.
const SKIP_DIRS = new Set(['node_modules', '.git', '.nuxt', '.output', 'dist', 'coverage', 'test-results', 'playwright-report', 'tests', 'test', '__tests__'])
// Tests and declarations (generated) by name.
const SKIP_FILES = /\.(?:spec|test)\.[cm]?[jt]sx?$|\.d\.[cm]?ts$|\.snap$/

const baselinePath = join(process.cwd(), 'tests/kit/size-baseline.json')

const usage = (msg) => {
  process.stderr.write(`${msg ? msg + '\n\n' : ''}usage: node tests/kit/size-check.mjs [--write-baseline] [dir ...]\n`)
  process.exit(2)
}

const args = process.argv.slice(2)
const write = args.includes('--write-baseline')
const dirs = args.filter((a) => a !== '--write-baseline')
const bad = dirs.filter((a) => a.startsWith('-'))
if (bad.length) usage(`unknown arguments: ${bad.join(' ')}`)
const roots = dirs.length ? dirs.map((d) => d.replace(/\/+$/, '')) : ROOTS

/** Source files under the roots, repo-relative, sorted — excludes tests, generated files and build output. */
function sourceFiles() {
  const out = []
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue
        walk(join(dir, entry.name), `${prefix}${entry.name}/`)
      } else if (EXTS.test(entry.name) && !SKIP_FILES.test(entry.name)) {
        out.push(`${prefix}${entry.name}`)
      }
    }
  }
  for (const root of roots) if (existsSync(root) && statSync(root).isDirectory()) walk(root, `${root}/`)
  return out
}

const lines = (p) => {
  const content = readFileSync(p, 'utf8')
  // a trailing newline ends the last line, it does not start one — "500 lines" means exactly that
  return content === '' ? 0 : content.split('\n').length - (content.endsWith('\n') ? 1 : 0)
}

let baseline = {}
if (existsSync(baselinePath)) {
  try {
    const parsed = JSON.parse(readFileSync(baselinePath, 'utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof parsed.files !== 'object') usage(`invalid baseline ${baselinePath}: expected {"version":1,"files":{...}}`)
    baseline = parsed.files
  } catch (e) {
    usage(`cannot parse baseline ${baselinePath}: ${e.message}`)
  }
}

const files = sourceFiles()
const current = {}
for (const f of files) {
  const n = lines(f)
  if (n > LIMIT) current[f] = n
}

if (write) {
  const next = { version: 1, limit: LIMIT, files: current }
  writeFileSync(baselinePath, JSON.stringify(next, null, 2) + '\n')
  const added = Object.keys(current).filter((f) => baseline[f] === undefined)
  const dropped = Object.keys(baseline).filter((f) => current[f] === undefined)
  process.stdout.write(`size baseline ${baselinePath}: ${Object.keys(current).length} file(s) over ${LIMIT} lines (added ${added.length}, dropped ${dropped.length})\n`)
  for (const f of added) process.stdout.write(`  + ${f} (${current[f]})\n`)
  for (const f of dropped) process.stdout.write(`  - ${f}\n`)
  process.exit(0)
}

let errors = 0
const warnings = []
const fixed = []
for (const f of files) {
  const n = lines(f)
  if (n <= LIMIT) {
    if (baseline[f] !== undefined) fixed.push(f) // shrunk under the limit — prune with --write-baseline
    continue
  }
  const known = baseline[f]
  if (known === undefined) {
    errors++
    process.stdout.write(
      `error: new source file over ${LIMIT} lines: ${f} (${n})\n` +
        `  split it by responsibility (a composable, a component, a *.rules.ts module); tests and generated files are\n` +
        `  exempt by pattern. If this one genuinely must be this big, run \`node tests/kit/size-check.mjs --write-baseline\`\n` +
        `  and commit the baseline with your change — that records the exception instead of hiding it.\n`,
    )
  } else if (n > known) {
    warnings.push(`${f}: ${known} -> ${n} lines (over the ${LIMIT}-line limit, growing). Prefer extracting a piece; --write-baseline re-records the new size.`)
  }
}
for (const f of Object.keys(baseline).filter((f) => !files.includes(f))) warnings.push(`baseline entry matches no file: ${f} (deleted or renamed — --write-baseline prunes it)`)

for (const w of warnings) process.stdout.write(`warning: ${w}\n`)
if (fixed.length) process.stdout.write(`note: now under the limit, still in baseline: ${fixed.join(', ')} (--write-baseline tightens it)\n`)

if (errors) process.exit(1)
process.stdout.write(files.length ? `size-check: ${files.length} source files, ${Object.keys(current).length} over ${LIMIT} (baselined), 0 new\n` : 'size-check: no source files\n')
process.exit(0)
