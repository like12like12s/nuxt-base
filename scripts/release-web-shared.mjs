#!/usr/bin/env node
// Release packages/web-shared as its own git tag `web-shared-v<version>` (version = its package.json).
//
// npm cannot install a subfolder of a tag tarball, and installing the whole layer would pull nuxt into a plain Vite app
// through the layer's peer dependencies. So the tag points at a commit whose ROOT is the package: package.json,
// README.md and the built dist/ (JS + .d.ts: plain Node — a Playwright spec importing a constant — refuses .ts files
// under node_modules). That commit has no parent and is on no branch; the layer's own vX.Y.Z tags are untouched.
//
// The package's specs run first; HEAD must be on origin (the tag message names it).
//
//   node scripts/release-web-shared.mjs [--dry-run]     then: git push origin web-shared-v<version>
//
// Exit: 0 tagged (or dry run ok), 1 refused / build failed.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)))
const PKG = 'packages/web-shared'
const dryRun = process.argv.includes('--dry-run')

const tmp = mkdtempSync(join(tmpdir(), 'nuxt-base-web-shared-'))
function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, { cwd: REPO, encoding: 'utf8', env: { ...process.env, ...env } })
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed:\n${r.stdout ?? ''}${r.stderr ?? ''}`)
  return r.stdout.trim()
}

try {
  const { version } = JSON.parse(readFileSync(join(REPO, PKG, 'package.json'), 'utf8'))
  const tag = `web-shared-v${version}`
  if (!dryRun) {
    if (run('git', ['status', '--porcelain', '--', PKG, 'kit/runtime/testing'])) throw new Error(`${PKG} or kit/runtime/testing has uncommitted changes — commit first`)
    // a consumer's lockfile pins the tarball's hash: a tag is never moved
    if (run('git', ['tag', '--list', tag]) || run('git', ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`]))
      throw new Error(`${tag} exists — bump the version in ${PKG}/package.json`)
    if (!run('git', ['branch', '--remotes', '--contains', 'HEAD'])) throw new Error('HEAD is not on origin — push it first')
  }
  const bin = (name) => join(REPO, 'node_modules/.bin', name)
  run(bin('vitest'), ['run', PKG])
  const root = join(tmp, 'root')
  run(bin('tsc'), ['-p', `${PKG}/tsconfig.json`, '--outDir', join(root, 'dist')])
  // the kit's Playwright layout helpers, for apps the kit did not generate (one source: kit/runtime/testing)
  run(bin('tsc'), ['-p', `${PKG}/tsconfig.testing.json`, '--outDir', join(root, 'dist/testing')])
  for (const f of ['package.json', 'README.md']) cpSync(join(REPO, PKG, f), join(root, f))
  // plumbing with an index of its own: the checkout and its index are never touched
  const env = { GIT_INDEX_FILE: join(tmp, 'index') }
  run('git', [`--work-tree=${root}`, 'add', '--all', '--force', root], env)
  const tree = run('git', ['write-tree'], env)
  const files = run('git', ['ls-tree', '-r', '--name-only', tree]).split('\n')
  if (dryRun) {
    console.log(`release-web-shared: dry run ok — ${tag}, ${files.length} files`)
  } else {
    const commit = run('git', ['commit-tree', tree, '-m', `${tag} (built from ${run('git', ['rev-parse', '--short', 'HEAD'])})`])
    run('git', ['tag', tag, commit])
    console.log(`release-web-shared: ${tag} -> ${commit.slice(0, 10)}, ${files.length} files. Next: git push origin ${tag}`)
  }
} catch (err) {
  console.error(`release-web-shared: ${err.message}`)
  process.exitCode = 1
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
