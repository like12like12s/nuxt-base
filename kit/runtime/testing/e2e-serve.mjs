// nuxt-base kit — LOCKED FILE, DO NOT EDIT.
// `scaffold check` reports local edits and `scaffold update` overwrites them. Change it in the kit instead.
//
// `node e2e-serve.mjs <command> [args]`: the e2e web server of playwright.config.ts, which ends when playwright does.
// Playwright stops `webServer` from its own exit handler. A run killed by SIGKILL, or by the SIGTERM of `timeout`,
// never gets there, and the server is in a process group of its own, so the signal does not reach it either: it stayed
// up, and with a free port per run (e2e-port.mjs) no later run fails on it.
// The kernel closes the pipe Playwright holds on our stdin however Playwright ends: end of input = the runner is gone.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, fstatSync, readdirSync, readFileSync } from 'node:fs'

const [command, ...args] = process.argv.slice(2)
if (!command) {
  console.error('usage: node e2e-serve.mjs <command> [args]')
  process.exit(64)
}

// Same group as ours, so Playwright's own group kill at the end of a normal run still reaches the server.
const child = spawn(command, args, { stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' })
child.once('error', (error) => {
  console.error(`e2e-serve: ${command}: ${error.message}`)
  process.exit(127)
})
child.once('exit', (code) => process.exit(code ?? 1))

/** [pid, parent pid] of every process: from /proc on Linux (slim images have no `ps`), else from `ps`. */
function procRows() {
  return readdirSync('/proc').filter((name) => /^\d+$/.test(name)).flatMap((pid) => {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
      return [[Number(pid), Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1])]] // the name may hold spaces
    } catch { return [] } // ended meanwhile
  })
}
function psRows() {
  const { stdout } = spawnSync('ps', ['-Ao', 'pid=,ppid='], { encoding: 'utf8' })
  return (stdout ?? '').trim().split('\n').map((line) => line.trim().split(/\s+/).map(Number))
}

/** Our descendants, parents first. The process group is not usable for this: started from a script it is the caller's. */
function descendants() {
  const rows = existsSync('/proc/self/stat') ? procRows() : psRows()
  const found = [process.pid]
  for (const parent of found) for (const [pid, ppid] of rows) if (ppid === parent) found.push(pid)
  return found.slice(1)
}

function runnerGone() {
  for (const pid of [...descendants(), child.pid]) {
    try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ }
  }
  process.exit(1)
}

// Only a pipe (a unix socket when Node made it) can end with a runner; a terminal or /dev/null says nothing.
const stdin = fstatSync(0)
if (process.platform !== 'win32' && (stdin.isFIFO() || stdin.isSocket())) {
  process.stdin.once('end', runnerGone).once('error', runnerGone).resume()
}
