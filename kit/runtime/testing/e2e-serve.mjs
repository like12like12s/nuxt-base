// nuxt-base kit — LOCKED FILE, DO NOT EDIT.
// `scaffold check` reports local edits and `scaffold update` overwrites them. Change it in the kit instead.
//
// `node e2e-serve.mjs <command> [args]`: the e2e web server of playwright.config.ts, which ends when playwright does.
// Playwright stops `webServer` from its own exit handler. A run killed by SIGKILL, or by the SIGTERM of `timeout`,
// never gets there, and the server is in a process group of its own, so the signal does not reach it either: it stayed
// up, and with a free port per run (e2e-port.mjs) no later run fails on it.
// The kernel closes the pipe Playwright holds on our stdin however Playwright ends: end of input = the runner is gone.
import { spawn } from 'node:child_process'
import { fstatSync } from 'node:fs'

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

// Only a pipe (a unix socket when Node made it) says anything about a runner: started by hand, stdin is a terminal or
// /dev/null, and the group would be the caller's.
const stdin = fstatSync(0)
if (process.platform !== 'win32' && (stdin.isFIFO() || stdin.isSocket())) {
  const runnerGone = () => process.kill(0, 'SIGKILL')
  process.stdin.once('end', runnerGone).once('error', runnerGone).resume()
}
