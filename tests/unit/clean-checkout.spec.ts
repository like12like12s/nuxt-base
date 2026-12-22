// @vitest-environment node
// Replays t1841: ai verify runs the suite on a clean checkout of HEAD whose node_modules leads to the source checkout's:
// one symlink for the whole directory, or (since t4872) a real directory with one symlink per package. @nuxt/test-utils then injects its runtime entry from outside the project root, which Vite's fs.allow
// refused, so every nuxt-environment spec failed before a single test ran.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vitest'

const REPO = fileURLToPath(new URL('../..', import.meta.url))
// one nuxt spec is enough: every one failed the same way, at setup-file injection, before any test ran
const SPEC = 'tests/unit/composables.spec.ts'

const links = {
  'one symlink': (from: string, to: string) => symlinkSync(from, to),
  'one symlink per package': (from: string, to: string) => {
    mkdirSync(to)
    for (const name of readdirSync(from)) {
      if (name.startsWith('.')) continue
      if (!name.startsWith('@')) { symlinkSync(join(from, name), join(to, name)); continue }
      mkdirSync(join(to, name))
      for (const pkg of readdirSync(join(from, name))) symlinkSync(join(from, name, pkg), join(to, name, pkg))
    }
  },
}

describe('nuxt-environment specs on a checkout whose node_modules is linked (t1841)', () => {
  it.each(Object.entries(links))('%s: run and pass instead of failing on /@fs/.../@nuxt/test-utils/dist/runtime/entry.mjs', (_layout, link) => {
    const ls = spawnSync('git', ['ls-files', '-z'], { cwd: REPO, encoding: 'utf8' })
    expect(ls.status, ls.stderr).toBe(0)
    const tracked = ls.stdout.split('\0')
    const needed = tracked.filter(f => f && !f.startsWith('kit/') && (!f.startsWith('tests/') || f === SPEC))
    const dir = mkdtempSync(join(tmpdir(), 'nuxt-base-symlinked-nm-'))
    try {
      for (const f of needed) {
        mkdirSync(dirname(join(dir, f)), { recursive: true })
        cpSync(join(REPO, f), join(dir, f))
      }
      link(join(REPO, 'node_modules'), join(dir, 'node_modules'))
      // the outer run's VITEST* variables would make the inner vitest think it is a worker of this one
      // CI sets FORCE_COLOR, which puts ANSI codes between "Test Files" and "1 passed" (t1880): ask for plain output
      // and strip anything that still slips through
      const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST') && k !== 'TEST' && k !== 'NODE_ENV' && k !== 'FORCE_COLOR')), NO_COLOR: '1' }
      const run = spawnSync(process.execPath, [join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', SPEC], { cwd: dir, env, encoding: 'utf8', timeout: 100_000, killSignal: 'SIGKILL' })
      const output = stripVTControlCharacters(`${run.stdout}\n${run.stderr}`)
      expect(output).not.toContain('Cannot find module')
      expect(output).toMatch(/Test Files\s+1 passed/)
      expect(run.status).toBe(0)
    }
    finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 120_000)

  it('the kit nuxt-app template carries the same fs.allow for its generated apps', () => {
    const template = readFileSync(join(REPO, 'kit/kinds/nuxt-app/files/vitest.config.ts'), 'utf8')
    expect(template).toContain("fileURLToPath(new URL('./node_modules', import.meta.url))")
    expect(template).toContain('dirname(dirname(realpathSync(testUtils)))')
    expect(template).toContain('server: { fs: { allow: nodeModules } }')
  })
})
