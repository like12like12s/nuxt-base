// Where the kit gate puts its temp dirs: RAM when there is room for one more combo, os.tmpdir() otherwise.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { KIT_ROOT } from './helpers'
import { canExecute, measure, settings, sweep, workdirs } from './workdir.mjs'

let root: string
let ram: string
let disk: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nuxt-base-kit-test-workdir-'))
  ram = join(root, 'ram')
  disk = join(root, 'disk')
  mkdirSync(ram)
  mkdirSync(disk)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const make = (over: Record<string, unknown> = {}, room = { freeMb: 10_000, availableMb: 10_000 }) =>
  workdirs({ config: { ramDir: ram, needMb: 1000, spareMb: 2000 }, disk, room: () => room, usable: () => true, ...over })

describe('kit gate work dirs', () => {
  it('uses RAM when both the tmpfs and the memory have room', () => {
    const { dir, ram: inRam, reason } = make().create()
    expect({ inRam, reason }).toEqual({ inRam: true, reason: null })
    expect(dir).toMatch(new RegExp(`/ram/nuxt-base-kit-gate-\\d+-${process.pid}-`))
    expect(existsSync(dir)).toBe(true)
  })

  it('falls back to disk when the tmpfs is short', () => {
    const got = make({}, { freeMb: 999, availableMb: 10_000 }).create()
    expect(got.ram).toBe(false)
    expect(got.dir.startsWith(disk)).toBe(true)
    expect(got.reason).toContain('999 MB free, needs 1000')
  })

  it('falls back to disk when memory is short although the tmpfs has room', () => {
    const got = make({}, { freeMb: 10_000, availableMb: 2999 }).create()
    expect(got.ram).toBe(false)
    expect(got.reason).toContain('2999 MB of memory available, needs 3000')
  })

  it('counts the combos already in RAM, and gives their room back on release', () => {
    const dirs = make({}, { freeMb: 10_000, availableMb: 4000 })
    const [a, b, c] = [dirs.create(), dirs.create(), dirs.create()]
    expect([a.ram, b.ram, c.ram]).toEqual([true, true, false])
    dirs.release(c.dir) // a disk dir holds no room
    expect(dirs.create().ram).toBe(false)
    dirs.release(a.dir)
    expect(dirs.create().ram).toBe(true)
  })

  it('looks at the memory again for every combo', () => {
    let availableMb = 10_000
    const dirs = make({ room: () => ({ freeMb: 10_000, availableMb }) })
    const first = dirs.create()
    dirs.release(first.dir)
    availableMb = 100
    expect([first.ram, dirs.create().ram]).toEqual([true, false])
  })

  it('stays on disk for --keep, for `off`, without a tmpfs and on a noexec one', () => {
    expect(make({ keep: true }).create()).toMatchObject({ ram: false, reason: '--keep' })
    expect(make({ config: { ramDir: 'off', needMb: 1, spareMb: 1 } }).create()).toMatchObject({ ram: false, reason: 'KIT_GATE_RAM_DIR=off' })
    expect(make({ room: () => null }).create().reason).toContain('not a readable tmpfs')
    expect(make({ usable: () => false }).create().reason).toContain('noexec')
    expect(readdirSync(ram)).toEqual([])
  })

  it('sweeps only the dirs of runs that are gone', () => {
    for (const name of ['nuxt-base-kit-gate-7-11-abc', 'nuxt-base-kit-gate-7-22-abc', 'nuxt-base-kit-gate-8-11-abc', 'nuxt-base-kit-gate-probe-abc', 'other-11-abc']) mkdirSync(join(ram, name))
    expect(sweep(ram, (pid: number) => pid === 22, '7')).toEqual(['nuxt-base-kit-gate-7-11-abc'])
    expect(readdirSync(ram).sort()).toEqual(['nuxt-base-kit-gate-7-22-abc', 'nuxt-base-kit-gate-8-11-abc', 'nuxt-base-kit-gate-probe-abc', 'other-11-abc'])
    expect(sweep(join(root, 'missing'))).toEqual([])
  })

  it('reads its limits from the environment and refuses a bad one', () => {
    expect(settings({})).toEqual({ ramDir: '/dev/shm', needMb: 1024, spareMb: 8192 })
    expect(settings({ KIT_GATE_RAM_DIR: '/mnt/ram', KIT_GATE_RAM_MB: '512', KIT_GATE_RAM_SPARE_MB: '0' })).toEqual({ ramDir: '/mnt/ram', needMb: 512, spareMb: 0 })
    expect(() => settings({ KIT_GATE_RAM_MB: '2g' })).toThrow('KIT_GATE_RAM_MB')
  })

  it('probes for real: a missing dir is no tmpfs, and the probe leaves nothing behind', () => {
    expect(measure(join(root, 'missing'))).toBeNull()
    expect(canExecute(join(root, 'missing'))).toBe(false)
    expect(canExecute(ram)).toBe(true)
    expect(readdirSync(ram)).toEqual([])
  })

  it('is what the gate uses for every temp dir', () => {
    const gate = readFileSync(join(KIT_ROOT, 'tests/kit-gate.mjs'), 'utf8')
    expect(gate).not.toMatch(/mkdtempSync|tmpdir\(/)
    expect(gate.match(/workDirs\.release\(tmp\)/g)).toHaveLength(2)
  })
})
