// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { cleanup, cli, cloneKit, gitKit, read, setKitVersion, snapshot, tmp } from './helpers'

afterAll(cleanup)

function project(args: string[], kit?: string) {
  const dir = join(tmp('lock'), 'app')
  const r = cli(['new', 'demo-app', ...args, '--dir', dir, '--json'], { kit })
  expect(r.status).toBe(0)
  return dir
}

// Finding #2: gitleaks (rule generic-api-key) stopped the very first commit of a fresh project on the bare sha256 of
// `…/kit/auth/tokens.ts` in .scaffold.json. The hash is now written as `sha256:<hex>`.
describe('.scaffold.json and secret scanners', () => {
  const FULL = ['--kind', 'fullstack', '--with', 'db,auth,api,trace,og,security,jobs,notify', '--deploy', 'container']

  it('locked hashes carry the algorithm prefix; none is a bare hex string', () => {
    const locked = JSON.parse(read(project(FULL), '.scaffold.json')).locked as Record<string, string>
    expect(Object.keys(locked).length).toBeGreaterThan(30)
    for (const [path, hash] of Object.entries(locked)) expect(hash, path).toMatch(/^sha256:[0-9a-f]{64}$/)
  })

  it('a manifest with bare hashes (kit <= 0.2.0) is still clean; update rewrites it in the new form and changes no file', () => {
    const dir = project(FULL)
    const file = join(dir, '.scaffold.json')
    const manifest = JSON.parse(readFileSync(file, 'utf8'))
    for (const path of Object.keys(manifest.locked)) manifest.locked[path] = manifest.locked[path].replace(/^sha256:/, '')
    writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n')
    const before = snapshot(dir)
    const check = cli(['check', dir, '--json'])
    expect(check.status, check.stdout).toBe(0)
    expect(check.json.drift).toEqual([])
    // an edit is still found through the old form
    appendFileSync(join(dir, 'api/src/kit/auth/tokens.ts'), '\n// edited\n')
    expect(cli(['check', dir, '--json']).json.drift).toEqual([{ path: 'api/src/kit/auth/tokens.ts', reason: 'modified' }])
    const update = cli(['update', dir, '--json'])
    expect(update.json.updated).toEqual(['api/src/kit/auth/tokens.ts'])
    const after = snapshot(dir)
    expect(Object.keys(after).filter((path) => after[path] !== before[path])).toEqual(['.scaffold.json'])
    for (const hash of Object.values(JSON.parse(readFileSync(file, 'utf8')).locked)) expect(hash).toMatch(/^sha256:/)
  })

  const hasGitleaks = !spawnSync('gitleaks', ['version'], { stdio: 'ignore' }).error
  if (!hasGitleaks) process.stderr.write('SKIPPED: gitleaks is not installed — the default-config scan of a fresh scaffold did not run (the kit gate and CI run it)\n')
  // K2 (review 2): scaffold + git + three gitleaks runs took > 5 s on a CI runner — the timeout is explicit.
  it.skipIf(!hasGitleaks)('a fresh project passes `gitleaks protect --staged` and `gitleaks detect` with the default config — and the scan is real', { timeout: 120_000 }, () => {
    const dir = project(FULL)
    // no repo config and no machine-wide one: the scanner's built-in rules
    const env = { ...process.env, GITLEAKS_CONFIG: '', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' }
    const git = (...args: string[]) => spawnSync('git', ['-c', 'user.name=kit', '-c', 'user.email=kit@example.invalid', ...args], { cwd: dir, env, encoding: 'utf8' })
    expect(git('init', '-q').status).toBe(0)
    expect(git('add', '-A').status).toBe(0)
    const staged = spawnSync('gitleaks', ['protect', '--staged', '--no-banner', '--redact', '-v'], { cwd: dir, env, encoding: 'utf8' })
    expect(staged.status, staged.stdout + staged.stderr).toBe(0)
    expect(git('commit', '-q', '-m', 'scaffold').status).toBe(0)
    const detect = spawnSync('gitleaks', ['detect', '--source', '.', '--no-banner', '--redact', '-v'], { cwd: dir, env, encoding: 'utf8' })
    expect(detect.status, detect.stdout + detect.stderr).toBe(0)

    // the same scan does fail on the old form — so the two green runs above mean something
    const file = join(dir, '.scaffold.json')
    writeFileSync(file, readFileSync(file, 'utf8').replaceAll('"sha256:', '"'))
    git('add', '-A')
    const old = spawnSync('gitleaks', ['protect', '--staged', '--no-banner', '--redact', '-v'], { cwd: dir, env, encoding: 'utf8' })
    expect(old.status).toBe(1)
    expect(old.stdout + old.stderr).toMatch(/\.scaffold\.json/)
  })
})

describe('check', () => {
  it('a fresh project is clean (exit 0)', () => {
    for (const kind of ['nuxt-app', 'api', 'fullstack']) {
      const r = cli(['check', project(['--kind', kind, '--deploy', 'container']), '--json'])
      expect(r.status, kind).toBe(0)
      expect(r.json).toMatchObject({ ok: true, clean: true, drift: [] })
    }
  })

  it('an edited locked file is drift (exit 1); the default dir is the cwd', () => {
    const dir = project(['--kind', 'api'])
    appendFileSync(join(dir, 'src/kit/api/env.ts'), '\n// local tweak\n')
    const r = cli(['check', '--json'], { cwd: dir })
    expect(r.status).toBe(1)
    expect(r.json.clean).toBe(false)
    expect(r.json.drift).toEqual([{ path: 'src/kit/api/env.ts', reason: 'modified' }])
    const plain = cli(['check', dir])
    expect(plain.status).toBe(1)
    expect(plain.stdout).toContain('modified  src/kit/api/env.ts')
  })

  it('a missing locked file is drift (exit 1)', () => {
    const dir = project(['--kind', 'fullstack', '--deploy', 'container'])
    rmSync(join(dir, 'api/Dockerfile'))
    const r = cli(['check', dir, '--json'])
    expect(r.status).toBe(1)
    expect(r.json.drift).toEqual([{ path: 'api/Dockerfile', reason: 'missing' }])
  })

  it('editing app-owned files is not drift', () => {
    const dir = project(['--kind', 'api'])
    appendFileSync(join(dir, 'src/app.ts'), '\n// my route\n')
    appendFileSync(join(dir, 'README.md'), '\nnotes\n')
    expect(cli(['check', dir, '--json']).status).toBe(0)
  })

  it('a newer kit: changed, added and removed locked files are drift', () => {
    const kit = cloneKit('1.0.0')
    const dir = project(['--kind', 'api'], kit)
    appendFileSync(join(kit, 'runtime/api/log.ts'), '\n// kit v2\n')
    const kindFile = join(kit, 'kinds/api/kind.json')
    const kind = JSON.parse(read(kit, 'kinds/api/kind.json'))
    kind.contributes.api.locked = kind.contributes.api.locked.filter((l: any) => l.to !== 'src/kit/api/shutdown.ts')
    writeFileSync(join(kit, 'runtime/api/extra.ts'), '// DO NOT EDIT\nexport const extra = 1\n')
    kind.contributes.api.locked.push({ from: 'runtime/api/extra.ts', to: 'src/kit/api/extra.ts' })
    writeFileSync(kindFile, JSON.stringify(kind))
    const r = cli(['check', dir, '--json'], { kit })
    expect(r.status).toBe(1)
    expect(r.json.drift).toEqual([
      { path: 'src/kit/api/extra.ts', reason: 'new-in-kit' },
      { path: 'src/kit/api/log.ts', reason: 'outdated' },
      { path: 'src/kit/api/shutdown.ts', reason: 'removed-from-kit' },
    ])
  })

  it('a layer tag behind the kit is drift; a custom ref (local path, newer tag) is not', () => {
    const kit = cloneKit('1.0.0')
    const dir = project(['--kind', 'nuxt-app'], kit)
    expect(cli(['check', dir, '--json'], { kit }).status).toBe(0)
    setKitVersion(kit, '1.1.0')
    const r = cli(['check', dir, '--json'], { kit })
    expect(r.status).toBe(1)
    expect(r.json.drift).toEqual([])
    expect(r.json.layer).toEqual({ current: 'github:like12like12s/nuxt-base#v1.0.0', latest: 'github:like12like12s/nuxt-base#v1.1.0', behind: true, installed: true })
    expect(cli(['check', dir], { kit }).stdout).toContain('layer-behind')

    const ctx = join(tmp('ctx'), 'ctx.json')
    writeFileSync(ctx, JSON.stringify({ layerRef: '/somewhere/nuxt-base' }))
    const local = project(['--kind', 'nuxt-app', '--context', ctx], kit)
    expect(cli(['check', local, '--json'], { kit }).status).toBe(0)
    // an api project has no layer at all
    const api = project(['--kind', 'api'], kit)
    expect(cli(['check', api, '--json'], { kit }).json.layer).toBeNull()
  })
})

describe('update', () => {
  // K-L1 (review 2): the v0.2.0 kit run on a v0.3.0 project re-copied 25 locked files (fixes undone) and said ok.
  it('refuses a project whose kit version is newer than the running kit (exit 4, kit_older) and writes nothing', () => {
    const dir = project(['--kind', 'fullstack', '--deploy', 'container'])
    const file = join(dir, '.scaffold.json')
    const manifest = JSON.parse(readFileSync(file, 'utf8'))
    const current = manifest.kit as string
    const [major, minor, patch] = current.split('.').map(Number)
    appendFileSync(join(dir, 'api/src/kit/api/env.ts'), '\n// a newer kit wrote this\n')
    for (const newer of [`${major}.${minor}.${patch! + 1}`, `${major}.${minor! + 1}.0`, `${major! + 1}.0.0`, '9.9.9']) {
      writeFileSync(file, JSON.stringify({ ...manifest, kit: newer }, null, 2) + '\n')
      const before = snapshot(dir)
      const r = cli(['update', dir, '--json'])
      expect(r.status, newer).toBe(4)
      expect(r.json).toMatchObject({ ok: false, code: 'kit_older' })
      expect(r.json.message).toContain(`is at kit ${newer}, this kit is ${current}`)
      expect(snapshot(dir)).toEqual(before)
    }
    // text form: the message on stderr, same exit code
    const plain = cli(['update', dir])
    expect(plain.status).toBe(4)
    expect(plain.stderr).toContain('an older kit never updates a newer project')
    // semver, not string order: 0.10.0 is newer than 0.9.0 — and the same or an older version updates as before
    const kit = cloneKit('0.9.0')
    writeFileSync(file, JSON.stringify({ ...manifest, kit: '0.10.0' }, null, 2) + '\n')
    expect(cli(['update', dir, '--json'], { kit }).json).toMatchObject({ ok: false, code: 'kit_older' })
    writeFileSync(file, JSON.stringify({ ...manifest, kit: '0.9.0' }, null, 2) + '\n')
    expect(cli(['update', dir, '--json'], { kit }).status).toBe(0)
    writeFileSync(file, JSON.stringify({ ...manifest, kit: '0.2.0' }, null, 2) + '\n')
    expect(cli(['update', dir, '--json'], { kit }).status).toBe(0)
  })

  // fix4 B3: UPGRADING notes said "copy from a freshly scaffolded project" — the kit can print that file itself.
  it('--show <path> prints a file as this kit generates it for this project — app-owned or locked — and writes nothing', () => {
    const dir = project(['--kind', 'fullstack', '--with', 'db,auth,api,og,security', '--deploy', 'container'])
    const original = read(dir, 'api/src/app.ts')
    appendFileSync(join(dir, 'api/src/app.ts'), '\n// my own route\n')
    rmSync(join(dir, 'ui/server/og.ts'))
    const before = snapshot(dir)
    const plain = cli(['update', dir, '--show', 'api/src/app.ts'])
    expect(plain.status).toBe(0)
    expect(plain.stdout).toBe(original) // byte for byte: it can be piped into diff
    expect(cli(['update', '--show', './ui/server/og.ts'], { cwd: dir }).stdout).toContain('export const RECORDS')
    const shown = cli(['update', dir, '--show', 'docker/docker-compose.yml', '--json'])
    expect(shown.json).toMatchObject({ ok: true, path: 'docker/docker-compose.yml', owner: 'app', kit: { current: JSON.parse(read(dir, '.scaffold.json')).kit } })
    expect(shown.json.content).toContain('API_URL: http://api:3000')
    expect(cli(['update', dir, '--show', 'api/src/kit/api/env.ts', '--json']).json.owner).toBe('kit')
    expect(snapshot(dir)).toEqual(before)
    // a path the kit does not generate for this project: exit 2, with the neighbours
    const unknown = cli(['update', dir, '--show', 'api/src/nope.ts', '--json'])
    expect(unknown.status).toBe(2)
    expect(unknown.json).toMatchObject({ ok: false, code: 'unknown_file' })
    expect(unknown.json.message).toContain('api/src/app.ts')
    expect(cli(['update', dir, '--show', '../outside', '--json']).json.code).toBe('unknown_file')
  })

  it('restores edited and missing locked files and leaves app-owned files alone', () => {
    const dir = project(['--kind', 'fullstack', '--deploy', 'container'])
    const before = snapshot(dir)
    appendFileSync(join(dir, 'api/src/kit/api/env.ts'), '\n// local tweak\n')
    rmSync(join(dir, 'ui/Dockerfile'))
    appendFileSync(join(dir, 'api/src/app.ts'), '\n// my route\n')
    mkdirSync(join(dir, 'api/src/routes'))
    writeFileSync(join(dir, 'api/src/routes/mine.ts'), 'export {}\n')
    expect(cli(['check', dir, '--json']).status).toBe(1)

    const r = cli(['update', dir, '--json'])
    expect(r.status).toBe(0)
    expect(r.json.updated).toEqual(['api/src/kit/api/env.ts', 'ui/Dockerfile'])
    expect(cli(['check', dir, '--json']).status).toBe(0)
    const after = snapshot(dir)
    expect(after['api/src/kit/api/env.ts']).toBe(before['api/src/kit/api/env.ts'])
    expect(after['ui/Dockerfile']).toBe(before['ui/Dockerfile'])
    expect(read(dir, 'api/src/app.ts')).toContain('// my route')
    expect(after['api/src/routes/mine.ts']).toBeTruthy()
    // nothing else changed
    for (const path of Object.keys(before)) if (path !== 'api/src/app.ts') expect(after[path], path).toBe(before[path])
  })

  it('on a clean project changes nothing', () => {
    const dir = project(['--kind', 'nuxt-app', '--deploy', 'pm2'])
    const before = snapshot(dir)
    const r = cli(['update', dir, '--json'])
    expect(r.json).toMatchObject({ ok: true, updated: [], orphaned: [], layer: null, warnings: [] })
    expect(snapshot(dir)).toEqual(before)
  })

  it('moves a project to a newer kit: locked files, layer tag in package.json and .scaffold.json — nothing else (installed layer, t3800)', () => {
    const kit = cloneKit('1.0.0')
    const dir = project(['--kind', 'fullstack'], kit)
    appendFileSync(join(dir, 'ui/app/pages/index.vue'), '\n<!-- mine -->\n')
    const before = snapshot(dir)
    setKitVersion(kit, '1.2.0')
    appendFileSync(join(kit, 'runtime/api/log.ts'), '\n// kit 1.2\n')

    const r = cli(['update', dir, '--json'], { kit })
    expect(r.status).toBe(0)
    expect(r.json.updated).toEqual(['api/src/kit/api/log.ts'])
    expect(r.json.kit).toEqual({ from: '1.0.0', to: '1.2.0', commit: null, unreleased: false })
    expect(r.json.layer).toEqual({ from: 'github:like12like12s/nuxt-base#v1.0.0', to: 'github:like12like12s/nuxt-base#v1.2.0', file: 'ui/package.json' })
    expect(JSON.parse(read(dir, 'ui/package.json')).devDependencies['@like12like12s/nuxt-base']).toBe('https://github.com/like12like12s/nuxt-base/archive/refs/tags/v1.2.0.tar.gz')
    expect(r.json.warnings).toEqual([expect.stringContaining('run npm install in ui')])
    expect(read(dir, 'api/src/kit/api/log.ts')).toContain('// kit 1.2')
    const manifest = JSON.parse(read(dir, '.scaffold.json'))
    expect(manifest).toMatchObject({ kit: '1.2.0', layerRef: 'github:like12like12s/nuxt-base#v1.2.0' })
    expect(cli(['check', dir, '--json'], { kit }).status).toBe(0)

    const after = snapshot(dir)
    const changed = Object.keys(after).filter((p) => after[p] !== before[p]).sort()
    expect(changed).toEqual(['.scaffold.json', 'api/src/kit/api/log.ts', 'ui/package.json'])
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort())
  })


  it('moves a project to a newer kit: locked files, layer tag in nuxt.config.ts and .scaffold.json — nothing else (github: extends, before 0.5.15)', () => {
    const kit = cloneKit('0.5.10')
    const dir = project(['--kind', 'fullstack'], kit)
    appendFileSync(join(dir, 'ui/app/pages/index.vue'), '\n<!-- mine -->\n')
    const before = snapshot(dir)
    setKitVersion(kit, '0.5.14')
    appendFileSync(join(kit, 'runtime/api/log.ts'), '\n// kit 0.5.14\n')

    const r = cli(['update', dir, '--json'], { kit })
    expect(r.status).toBe(0)
    expect(r.json.updated).toEqual(['api/src/kit/api/log.ts'])
    expect(r.json.kit).toEqual({ from: '0.5.10', to: '0.5.14', commit: null, unreleased: false })
    expect(r.json.layer).toEqual({ from: 'github:like12like12s/nuxt-base#v0.5.10', to: 'github:like12like12s/nuxt-base#v0.5.14', file: 'ui/nuxt.config.ts' })
    expect(read(dir, 'ui/nuxt.config.ts')).toContain(`extends: ['github:like12like12s/nuxt-base#v0.5.14']`)
    expect(read(dir, 'api/src/kit/api/log.ts')).toContain('// kit 0.5.14')
    const manifest = JSON.parse(read(dir, '.scaffold.json'))
    expect(manifest).toMatchObject({ kit: '0.5.14', layerRef: 'github:like12like12s/nuxt-base#v0.5.14' })
    expect(cli(['check', dir, '--json'], { kit }).status).toBe(0)

    const after = snapshot(dir)
    const changed = Object.keys(after).filter((p) => after[p] !== before[p]).sort()
    expect(changed).toEqual(['.scaffold.json', 'api/src/kit/api/log.ts', 'ui/nuxt.config.ts'])
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort())
  })

  it('a locked file the kit no longer ships is left in place and dropped from the manifest', () => {
    const kit = cloneKit('1.0.0')
    const dir = project(['--kind', 'api'], kit)
    const kind = JSON.parse(read(kit, 'kinds/api/kind.json'))
    kind.contributes.api.locked = kind.contributes.api.locked.filter((l: any) => l.to !== 'src/kit/api/shutdown.ts')
    writeFileSync(join(kit, 'kinds/api/kind.json'), JSON.stringify(kind))
    const r = cli(['update', dir, '--json'], { kit })
    expect(r.json.orphaned).toEqual(['src/kit/api/shutdown.ts'])
    expect(read(dir, 'src/kit/api/shutdown.ts')).toContain('gracefulShutdown')
    expect(Object.keys(JSON.parse(read(dir, '.scaffold.json')).locked)).not.toContain('src/kit/api/shutdown.ts')
    expect(cli(['check', dir, '--json'], { kit }).status).toBe(0)
  })

  describe('a path the kit newly locks', () => {
    const EXTRA = 'src/kit/api/extra.ts'
    const CONTENT = '// DO NOT EDIT\nexport const extra = 1\n'
    // The project is at 1.0.0; the kit then (1.1.0 unless said otherwise) changes log.ts and locks `to` for the first time.
    function newlyLocked({ to = EXTRA, kit = cloneKit('1.0.0'), version = '1.1.0' } = {}) {
      const dir = project(['--kind', 'api'], kit)
      if (version !== '1.0.0') setKitVersion(kit, version)
      appendFileSync(join(kit, 'runtime/api/log.ts'), '\n// kit 1.1\n')
      writeFileSync(join(kit, 'runtime/api/extra.ts'), CONTENT)
      const kind = JSON.parse(read(kit, 'kinds/api/kind.json'))
      kind.contributes.api.locked.push({ from: 'runtime/api/extra.ts', to })
      writeFileSync(join(kit, 'kinds/api/kind.json'), JSON.stringify(kind))
      return { kit, dir }
    }
    const lockedPaths = (dir: string) => Object.keys(JSON.parse(read(dir, '.scaffold.json')).locked)

    it('free: the file is created and locked', () => {
      const { kit, dir } = newlyLocked()
      expect(cli(['update', dir, '--json'], { kit }).json.updated).toEqual([EXTRA, 'src/kit/api/log.ts'])
      expect(read(dir, EXTRA)).toBe(CONTENT)
      expect(lockedPaths(dir)).toContain(EXTRA)
      expect(cli(['check', dir, '--json'], { kit }).status).toBe(0)
    })

    it('taken by a file of the app: update stops (exit 3) and writes nothing; after moving the file it goes through', () => {
      const { kit, dir } = newlyLocked()
      writeFileSync(join(dir, EXTRA), 'export const mine = true\n')
      const before = snapshot(dir)
      const check = cli(['check', dir, '--json'], { kit })
      expect(check.status).toBe(1)
      expect(check.json.drift).toEqual([{ path: EXTRA, reason: 'new-in-kit', taken: true }, { path: 'src/kit/api/log.ts', reason: 'outdated' }])
      expect(cli(['check', dir], { kit }).stdout).toContain(`new-in-kit  ${EXTRA}  (the app has its own file there`)

      const r = cli(['update', dir, '--json'], { kit })
      expect(r.status).toBe(3)
      expect(r.json).toMatchObject({ ok: false, code: 'locked_path_taken' })
      expect(r.json.message).toContain(EXTRA)
      expect(snapshot(dir)).toEqual(before) // log.ts and the manifest too
      expect(cli(['update', dir, '--show', EXTRA], { kit }).stdout).toBe(CONTENT) // the way out the message names

      renameSync(join(dir, EXTRA), join(dir, 'src/mine.ts'))
      expect(cli(['update', dir, '--json'], { kit }).status).toBe(0)
      expect(read(dir, EXTRA)).toBe(CONTENT)
      expect(read(dir, 'src/mine.ts')).toContain('mine = true')
      expect(cli(['check', dir, '--json'], { kit }).status).toBe(0)
    })

    it("already the kit's content: not in the way, it becomes locked", () => {
      const { kit, dir } = newlyLocked()
      writeFileSync(join(dir, EXTRA), CONTENT)
      expect(cli(['check', dir, '--json'], { kit }).json.drift[0]).toEqual({ path: EXTRA, reason: 'new-in-kit' })
      expect(cli(['update', dir, '--json'], { kit }).status).toBe(0)
      expect(lockedPaths(dir)).toContain(EXTRA)
    })

    it('taken by a symlink (also a dangling one) or a directory: the same stop', () => {
      const { kit, dir } = newlyLocked()
      writeFileSync(join(dir, 'src/target.ts'), CONTENT)
      const put = [
        () => symlinkSync('../../target.ts', join(dir, EXTRA)),
        () => symlinkSync('nowhere.ts', join(dir, EXTRA)),
        () => mkdirSync(join(dir, EXTRA)),
      ]
      for (const place of put) {
        place()
        const before = snapshot(dir)
        expect(cli(['update', dir, '--json'], { kit })).toMatchObject({ status: 3, json: { code: 'locked_path_taken' } })
        expect(snapshot(dir)).toEqual(before)
        rmSync(join(dir, EXTRA), { recursive: true })
      }
    })

    it('its parent is a file, or a link that dangles or leaves the project: the same stop, before the first write', () => {
      const { kit, dir } = newlyLocked({ to: 'src/kit/zed/extra.ts' })
      const parent = join(dir, 'src/kit/zed')
      const outside = tmp('outside')
      for (const place of [() => writeFileSync(parent, 'mine\n'), () => symlinkSync('nowhere', parent), () => symlinkSync(outside, parent)]) {
        place()
        const before = snapshot(dir)
        expect(cli(['update', dir, '--json'], { kit })).toMatchObject({ status: 3, json: { code: 'locked_path_taken' } })
        expect(snapshot(dir)).toEqual(before)
        expect(readdirSync(outside)).toEqual([])
        rmSync(parent)
      }
      expect(cli(['update', dir, '--json'], { kit }).status).toBe(0)
    })

    it('locked by unreleased work of a kit at the version of the project: the same stop', () => {
      const { kit, dir } = newlyLocked({ kit: gitKit('1.0.0'), version: '1.0.0' })
      writeFileSync(join(dir, EXTRA), 'export const mine = true\n')
      const check = cli(['check', dir, '--json'], { kit })
      expect(check.json).toMatchObject({ state: 'kit-unreleased', drift: [], unreleased: [{ path: EXTRA, taken: true }, { reason: 'outdated' }] })
      expect(cli(['update', dir, '--json'], { kit })).toMatchObject({ status: 3, json: { code: 'locked_path_taken' } })
      expect(read(dir, EXTRA)).toContain('mine = true')
    })
  })

  it('warns instead of guessing when the layer tag is no longer in nuxt.config.ts', () => {
    const kit = cloneKit('0.5.10')
    const dir = project(['--kind', 'nuxt-app'], kit)
    writeFileSync(join(dir, 'nuxt.config.ts'), `export default defineNuxtConfig({ extends: [process.env.LAYER!] })\n`)
    setKitVersion(kit, '0.5.11')
    const r = cli(['update', dir, '--json'], { kit })
    expect(r.status).toBe(0)
    expect(r.json.layer).toBeNull()
    expect(r.json.warnings[0]).toContain('by hand')
    expect(cli(['check', dir, '--json'], { kit }).status).toBe(1) // still behind — not papered over
  })

  it('warns instead of guessing when an installed layer is no longer pinned to a release tarball', () => {
    const kit = cloneKit('1.0.0')
    const dir = project(['--kind', 'nuxt-app'], kit)
    const pkg = JSON.parse(read(dir, 'package.json'))
    pkg.devDependencies['@like12like12s/nuxt-base'] = 'file:../nuxt-base'
    writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
    setKitVersion(kit, '1.1.0')
    const r = cli(['update', dir, '--json'], { kit })
    expect(r.status).toBe(0)
    expect(r.json.layer).toBeNull()
    expect(r.json.warnings[0]).toContain('by hand')
    expect(read(dir, 'package.json')).toContain('file:../nuxt-base')
  })
})

describe('layer tag: nuxt.config.ts is what counts (t1088)', () => {
  const ref = (v: string) => `github:like12like12s/nuxt-base#v${v}`

  it('a tag edited by hand to an older one is drift although .scaffold.json still says the new one', () => {
    const kit = cloneKit('0.5.12')
    for (const [kind, config] of [['nuxt-app', 'nuxt.config.ts'], ['fullstack', 'ui/nuxt.config.ts']] as const) {
      const dir = project(['--kind', kind], kit)
      expect(cli(['check', dir, '--json'], { kit }).status, kind).toBe(0)
      writeFileSync(join(dir, config), read(dir, config).replace(ref('0.5.12'), ref('0.5.11')))
      expect(JSON.parse(read(dir, '.scaffold.json')).layerRef).toBe(ref('0.5.12'))
      const r = cli(['check', dir, '--json'], { kit })
      expect(r.status, kind).toBe(1)
      expect(r.json).toMatchObject({ clean: false, drift: [], layer: { current: ref('0.5.11'), latest: ref('0.5.12'), behind: true } })

      const u = cli(['update', dir, '--json'], { kit })
      expect(u.json.layer).toEqual({ from: ref('0.5.11'), to: ref('0.5.12'), file: config })
      expect(read(dir, config)).toContain(`extends: ['${ref('0.5.12')}']`)
      expect(cli(['check', dir, '--json'], { kit }).status, kind).toBe(0)
    }
  })

  it('a stale manifest does not hide it either way: config ahead of the manifest is clean, and update records it', () => {
    const kit = cloneKit('0.5.10')
    const dir = project(['--kind', 'nuxt-app'], kit)
    setKitVersion(kit, '0.5.11')
    // bumped by hand in nuxt.config.ts only
    writeFileSync(join(dir, 'nuxt.config.ts'), read(dir, 'nuxt.config.ts').replace(ref('0.5.10'), ref('0.5.11')))
    const r = cli(['check', dir, '--json'], { kit })
    expect(r.json.layer).toEqual({ current: ref('0.5.11'), latest: ref('0.5.11'), behind: false })
    expect(r.status).toBe(0)
    cli(['update', dir, '--json'], { kit })
    expect(JSON.parse(read(dir, '.scaffold.json')).layerRef).toBe(ref('0.5.11'))
  })

  it('a half-migrated app (tarball pinned, config still extends github:) reads the config tag — what the build uses', () => {
    const kit = cloneKit('0.5.20')
    const dir = project(['--kind', 'nuxt-app'], kit)
    writeFileSync(join(dir, 'nuxt.config.ts'), `export default defineNuxtConfig({ extends: ['${ref('0.5.14')}'] })\n`)
    const r = cli(['check', dir, '--json'], { kit })
    expect(r.json.layer).toEqual({ current: ref('0.5.14'), latest: ref('0.5.20'), behind: true })
  })

  it('an installed layer: the tag package.json pins is what counts, and update bumps it there (t3800)', () => {
    const kit = cloneKit('1.2.0')
    const tarball = (v: string) => `https://github.com/like12like12s/nuxt-base/archive/refs/tags/v${v}.tar.gz`
    for (const [kind, ui] of [['nuxt-app', ''], ['fullstack', 'ui/']] as const) {
      const dir = project(['--kind', kind], kit)
      expect(read(dir, `${ui}nuxt.config.ts`)).toContain('extends: [nuxtBase(import.meta.url)]')
      expect(read(dir, `${ui}nuxt.config.ts`)).not.toMatch(/extends: \[['"]github:/)
      writeFileSync(join(dir, `${ui}package.json`), read(dir, `${ui}package.json`).replace(tarball('1.2.0'), tarball('1.1.0')))
      const r = cli(['check', dir, '--json'], { kit })
      expect(r.status, kind).toBe(1)
      expect(r.json.layer).toEqual({ current: ref('1.1.0'), latest: ref('1.2.0'), behind: true, installed: true })
      const u = cli(['update', dir, '--json'], { kit })
      expect(u.json.layer).toEqual({ from: ref('1.1.0'), to: ref('1.2.0'), file: `${ui}package.json` })
      expect(read(dir, `${ui}package.json`)).toContain(tarball('1.2.0'))
      expect(cli(['check', dir, '--json'], { kit }).status, kind).toBe(0)
    }
  })

  // L11: inside() is lexical — a symlink in the project used to make `update` / `add` overwrite a file outside it
  it('never writes through a symlink that leaves the project: update and add stop (exit 2), the outside file is untouched', () => {
    const dir = project(['--kind', 'api', '--with', 'jobs'])
    const outside = tmp('outside')
    writeFileSync(join(outside, 'victim.ts'), 'do not touch\n')

    // a locked file replaced by a link to a file elsewhere
    rmSync(join(dir, 'src/kit/api/env.ts'))
    symlinkSync(join(outside, 'victim.ts'), join(dir, 'src/kit/api/env.ts'))
    const update = cli(['update', dir, '--json'])
    expect(update.status).toBe(2)
    expect(update.json).toMatchObject({ ok: false, code: 'path_escape' })
    expect(readFileSync(join(outside, 'victim.ts'), 'utf8')).toBe('do not touch\n')
    rmSync(join(dir, 'src/kit/api/env.ts'))
    expect(cli(['update', dir, '--json']).status).toBe(0) // the link gone, update restores the real file

    // a directory the generator writes into, linked out of the project
    rmSync(join(dir, 'src/jobs'), { recursive: true })
    mkdirSync(join(outside, 'jobs'))
    writeFileSync(join(outside, 'jobs/index.ts'), '// kit:anchor job-imports\nexport const jobs = {\n  // kit:anchor jobs\n}\n')
    symlinkSync(join(outside, 'jobs'), join(dir, 'src/jobs'))
    const add = cli(['add', 'job', 'nightly', '--dir', dir, '--json'])
    expect(add.status).toBe(2)
    expect(add.json.code).toBe('path_escape')
    expect(readdirSync(join(outside, 'jobs'))).toEqual(['index.ts'])
    expect(readFileSync(join(outside, 'jobs/index.ts'), 'utf8')).not.toContain('nightly')
  })

  it('links that stay inside the project keep working (the `api -> .` service dir of a container project)', () => {
    const dir = project(['--kind', 'api', '--deploy', 'container'])
    appendFileSync(join(dir, 'src/kit/api/env.ts'), '\n// edited\n')
    expect(cli(['update', dir, '--json']).json.updated).toEqual(['src/kit/api/env.ts'])
    expect(cli(['check', dir, '--json']).status).toBe(0)
  })
})

describe('what check / update say about a project (t6793)', () => {
  it('check with an older kit than the project is refused (exit 4, kit_older), never "outdated" drift', () => {
    const kit = cloneKit('1.0.0')
    const dir = project(['--kind', 'api'], kit)
    setKitVersion(kit, '0.9.0')
    appendFileSync(join(kit, 'runtime/api/log.ts'), '\n// an older form\n')
    const r = cli(['check', dir, '--json'], { kit })
    expect(r.status).toBe(4)
    expect(r.json).toMatchObject({ ok: false, code: 'kit_older' })
    expect(r.json.message).toContain('is at kit 1.0.0, this kit is 0.9.0')
  })

  it('the text form names the version of the project when it is not the one of the kit', () => {
    const kit = cloneKit('1.0.0')
    const dir = project(['--kind', 'api'], kit)
    expect(cli(['check', dir], { kit }).stdout).not.toContain('project at')
    setKitVersion(kit, '1.1.0')
    expect(cli(['check', dir], { kit }).stdout).toContain('(kit 1.1.0; project at kit 1.0.0)')
  })

  it('update names the local edits it overwrote — not files that were only outdated, missing or already the kit\'s', () => {
    const kit = cloneKit('1.0.0')
    const dir = project(['--kind', 'api', '--with', 'api'], kit)
    appendFileSync(join(dir, 'src/kit/api/env.ts'), '\n// my edit\n')
    rmSync(join(dir, 'src/kit/api/shutdown.ts'))
    for (const file of ['log', 'errors']) appendFileSync(join(kit, `runtime/api/${file}.ts`), '\n// kit 1.1\n')
    writeFileSync(join(dir, 'src/kit/api/errors.ts'), cli(['update', dir, '--show', 'src/kit/api/errors.ts'], { kit }).stdout)
    const r = cli(['update', dir, '--json'], { kit })
    expect(r.status).toBe(0)
    expect(r.json.updated).toEqual(['src/kit/api/env.ts', 'src/kit/api/errors.ts', 'src/kit/api/log.ts', 'src/kit/api/shutdown.ts'])
    expect(r.json.overwritten).toEqual(['src/kit/api/env.ts'])
    expect(r.json.warnings).toEqual([expect.stringMatching(/overwritten.*src\/kit\/api\/env\.ts/)])
    expect(cli(['update', dir, '--json'], { kit }).json).toMatchObject({ updated: [], overwritten: [], warnings: [] })
    appendFileSync(join(dir, 'src/kit/api/env.ts'), '\n// again\n')
    expect(cli(['update', dir], { kit }).stdout).toContain('src/kit/api/env.ts  (your edit was overwritten)')
  })

  it('the layer bump leaves another dependency at the same version alone', () => {
    const kit = cloneKit('1.0.0')
    const dir = project(['--kind', 'nuxt-app'], kit)
    const other = 'https://github.com/x/other/archive/refs/tags/v1.0.0.tar.gz'
    const pkg = JSON.parse(read(dir, 'package.json'))
    pkg.dependencies = { ...pkg.dependencies, other }
    writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
    setKitVersion(kit, '1.1.0')
    expect(cli(['update', dir, '--json'], { kit }).json.layer).toMatchObject({ file: 'package.json' })
    const after = JSON.parse(read(dir, 'package.json'))
    expect(after.dependencies.other).toBe(other)
    expect(after.devDependencies['@like12like12s/nuxt-base']).toContain('/v1.1.0.tar.gz')
  })

  it('a directory at a locked path, or a file where its folder was, is drift — and update stops before writing', () => {
    const dir = project(['--kind', 'api'])
    rmSync(join(dir, 'src/kit/api/env.ts'))
    mkdirSync(join(dir, 'src/kit/api/env.ts'))
    appendFileSync(join(dir, 'src/kit/api/log.ts'), '\n// edited\n')
    const check = cli(['check', dir, '--json'])
    expect(check.status, check.stderr).toBe(1)
    expect(check.json.drift).toContainEqual({ path: 'src/kit/api/env.ts', reason: 'modified', taken: true })
    const before = snapshot(dir)
    const update = cli(['update', dir, '--json'])
    expect(update.status).toBe(3)
    expect(update.json).toMatchObject({ ok: false, code: 'locked_path_taken' })
    expect(snapshot(dir)).toEqual(before)

    rmSync(join(dir, 'src/kit/api'), { recursive: true })
    writeFileSync(join(dir, 'src/kit/api'), 'a file\n')
    expect(cli(['check', dir, '--json']).json.drift).toContainEqual({ path: 'src/kit/api/env.ts', reason: 'missing', taken: true })
    expect(cli(['update', dir, '--json']).json.code).toBe('locked_path_taken')
  })
})
