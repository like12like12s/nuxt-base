// Where the kit gate puts its temp dirs. One combo writes up to 0.6 GB (node_modules, builds) that is deleted
// minutes later, so the dirs go to RAM (/dev/shm) when there is room, and to os.tmpdir() when there is not (t6595).
// Host requirement: logind's RemoveIPC=yes empties a user's /dev/shm when the last login session ends; a gate started
// outside a session needs lingering for its user (or KIT_GATE_RAM_DIR on another tmpfs).
// The choice is made per combo, right before it starts: other work on the machine may have taken the memory since.
//
// Environment knobs (read at run time):
//   KIT_GATE_RAM_DIR      tmpfs to use, default /dev/shm; `off` = always os.tmpdir()
//   KIT_GATE_RAM_MB       room one combo needs, default 1024 (largest seen: 0.6 GB, without e2e and docker)
//   KIT_GATE_RAM_SPARE_MB memory that must stay available for the processes themselves, default 8192
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, statfsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PREFIX = 'nuxt-base-kit-gate-'
const TMPFS_MAGIC = 0x01021994
const MB = 1024 * 1024

export function settings(env = process.env) {
  const mb = (name, fallback) => {
    if (!env[name]) return fallback
    const n = Number(env[name])
    if (!Number.isFinite(n) || n < 0) throw new Error(`kit gate: ${name} must be a number of megabytes, got "${env[name]}"`)
    return n
  }
  return { ramDir: env.KIT_GATE_RAM_DIR || '/dev/shm', needMb: mb('KIT_GATE_RAM_MB', 1024), spareMb: mb('KIT_GATE_RAM_SPARE_MB', 8192) }
}

/** Free space of the tmpfs and memory the kernel says is available, in MB. Null = not a tmpfs, or not readable. */
export function measure(ramDir) {
  try {
    const fs = statfsSync(ramDir)
    if (fs.type !== TMPFS_MAGIC) return null
    const available = readFileSync('/proc/meminfo', 'utf8').match(/^MemAvailable:\s+(\d+) kB/m)
    return available && { freeMb: (fs.bavail * fs.bsize) / MB, availableMb: Number(available[1]) / 1024 }
  } catch { return null }
}

/** npm packages ship binaries (esbuild, …), so a tmpfs mounted noexec is of no use. Also proves it is writable. */
export function canExecute(ramDir) {
  let dir
  try {
    dir = mkdtempSync(join(ramDir, `${PREFIX}probe-`))
    const file = join(dir, 'probe.sh')
    writeFileSync(file, '#!/bin/sh\nexit 0\n')
    chmodSync(file, 0o755)
    return spawnSync(file, { stdio: 'ignore', timeout: 5000 }).status === 0
  } catch { return false } finally { if (dir) rmSync(dir, { recursive: true, force: true }) }
}

// A pid only means something inside its pid namespace: a sandbox or container sharing the tmpfs must not judge ours.
const pidNamespace = () => { try { return readlinkSync('/proc/self/ns/pid').match(/\d+/)[0] } catch { return '0' } }
const alive = (pid) => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }

/** A run killed with SIGKILL cannot clean up, and what it leaves in a tmpfs holds memory until a reboot: remove the
 *  dirs whose run (pid namespace + pid in the name) is gone. */
export function sweep(ramDir, isAlive = alive, ns = pidNamespace()) {
  const removed = []
  let names = []
  try { names = readdirSync(ramDir) } catch { return removed }
  for (const name of names) {
    const pid = name.startsWith(PREFIX) && name.slice(PREFIX.length).match(/^(\d+)-(\d+)-/)
    if (!pid || pid[1] !== ns || isAlive(Number(pid[2]))) continue
    try { rmSync(join(ramDir, name), { recursive: true, force: true }); removed.push(name) } catch { /* another user's */ }
  }
  return removed
}

/**
 * `create()` -> { dir, ram, reason }; `release(dir)` once the dir is gone. Every open RAM dir counts with its full
 * `needMb` on top of what it already uses: too careful rather than out of memory halfway through a combo.
 *   keep   the dirs outlive the run (--keep): never in RAM
 */
export function workdirs({ keep = false, config = settings(), disk = tmpdir(), pid = process.pid, room = measure, usable = canExecute } = {}) {
  const { ramDir, needMb, spareMb } = config
  const open = new Set()
  let off = keep ? '--keep' : ramDir === 'off' ? 'KIT_GATE_RAM_DIR=off' : null
  if (!off && !room(ramDir)) off = `${ramDir} is not a readable tmpfs`
  if (!off) {
    sweep(ramDir)
    if (!usable(ramDir)) off = `${ramDir} is not writable or is mounted noexec`
  }
  const refusal = () => {
    if (off) return off
    const now = room(ramDir)
    if (!now) return `${ramDir} is not a readable tmpfs`
    const need = (open.size + 1) * needMb
    if (now.freeMb < need) return `${ramDir} has ${Math.floor(now.freeMb)} MB free, needs ${need}`
    if (now.availableMb < need + spareMb) return `${Math.floor(now.availableMb)} MB of memory available, needs ${need + spareMb}`
    return null
  }
  return {
    create() {
      const reason = refusal()
      const dir = mkdtempSync(join(reason ? disk : ramDir, `${PREFIX}${pidNamespace()}-${pid}-`))
      if (!reason) open.add(dir)
      return { dir, ram: !reason, reason }
    },
    release(dir) { open.delete(dir) },
  }
}
