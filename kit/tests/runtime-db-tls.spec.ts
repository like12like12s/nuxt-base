// @vitest-environment node
// What `?ssl=true` in DATABASE_URL accepts as "the MySQL server" (kit/runtime/db/{connect,mysql}.ts). No MySQL needed:
// a stand-in server speaks the protocol up to the TLS upgrade and records whether the client went on to log in — the
// login carries the credentials, so it must never follow a certificate that was issued for another host.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSecureContext, getCACertificates, setDefaultCACertificates, TLSSocket } from 'node:tls'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { openDatabase, parseDatabaseUrl } from '../runtime/db/connect'

const dir = mkdtempSync(join(tmpdir(), 'kit-db-tls-'))
const systemCas = getCACertificates('default')
const openssl = (...args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' })
const newKey = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes']

function makeCa(name: string): void {
  openssl('req', '-x509', ...newKey, '-days', '2', '-subj', `/CN=${name}`, '-keyout', `${name}.key`, '-out', `${name}.pem`)
}

function issue(ca: string, name: string, san: string): void {
  writeFileSync(join(dir, `${name}.ext`), `subjectAltName=${san}\n`)
  openssl('req', ...newKey, '-subj', `/CN=${name}`, '-keyout', `${name}.key`, '-out', `${name}.csr`)
  openssl('x509', '-req', '-in', `${name}.csr`, '-CA', `${ca}.pem`, '-CAkey', `${ca}.key`, '-CAcreateserial', '-days', '2', '-extfile', `${name}.ext`, '-out', `${name}.pem`)
}

beforeAll(() => {
  makeCa('trusted-ca')
  makeCa('unknown-ca')
  issue('trusted-ca', 'right-host', 'DNS:localhost')
  issue('trusted-ca', 'other-host', 'DNS:db.example.com')
  issue('unknown-ca', 'unknown-issuer', 'DNS:localhost')
  setDefaultCACertificates([...systemCas, readFileSync(join(dir, 'trusted-ca.pem'), 'utf8')])
})
afterAll(() => {
  setDefaultCACertificates(systemCas)
  rmSync(dir, { recursive: true, force: true })
})

const packet = (sequence: number, body: Buffer) => Buffer.concat([Buffer.from([body.length & 0xff, body.length >> 8, 0, sequence]), body])

/** The server's first packet (protocol 10): offers TLS and mysql_native_password. */
const greeting = () => packet(0, Buffer.concat([
  Buffer.from([10]), Buffer.from('8.4.0-stand-in\0'), Buffer.from([1, 0, 0, 0]), Buffer.from('12345678\0'),
  Buffer.from([0x00, 0x8a]), // PROTOCOL_41 | SSL | SECURE_CONNECTION
  Buffer.from([45, 2, 0]), Buffer.from([0x08, 0x00]), // charset, status, PLUGIN_AUTH
  Buffer.from([21]), Buffer.alloc(10), Buffer.from('123456789012\0'), Buffer.from('mysql_native_password\0'),
]))
const denied = (sequence: number) => packet(sequence, Buffer.concat([Buffer.from([0xff, 0x15, 0x04]), Buffer.from('#28000stand-in: login refused')]))

const servers: Server[] = []
afterEach(async () => { for (const s of servers.splice(0)) await new Promise((resolve) => s.close(resolve)) })

/** Connects with the kit's data layer to a server that presents `cert`; `logins` = how often credentials were sent. */
async function connectTo(cert: string): Promise<{ error: { code?: string; message: string }; logins: number }> {
  let logins = 0
  const secureContext = createSecureContext({ key: readFileSync(join(dir, `${cert}.key`)), cert: readFileSync(join(dir, `${cert}.pem`)) })
  const server = createServer((socket) => {
    socket.on('error', () => undefined)
    const onReadable = () => {
      // Exactly the SSLRequest packet (4 + 32 bytes): the TLS ClientHello may sit behind it in the same chunk.
      if (socket.read(36) === null) return
      socket.off('readable', onReadable)
      const secure = new TLSSocket(socket, { isServer: true, secureContext })
      secure.on('error', () => undefined)
      secure.once('data', (login: Buffer) => {
        logins++
        secure.end(denied(login[3]! + 1))
      })
    }
    socket.on('readable', onReadable)
    socket.write(greeting())
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))
  const { port } = server.address() as AddressInfo
  const url = new URL(`mysql://localhost:${port}/app`)
  Object.assign(url, { username: 'app', password: 'not-a-secret', search: '?ssl=true' })
  const database = openDatabase({ url: url.toString(), retries: 0, connectTimeoutMs: 3000 })
  try {
    const error = await database.ping().then(() => { throw new Error('the stand-in server never accepts a login') }, (e) => e)
    return { error, logins }
  } finally {
    await database.close()
  }
}

describe('DATABASE_URL ?ssl=true: which server gets the credentials', () => {
  it('a trusted certificate issued for the host in the URL: goes on to log in', async () => {
    expect(await connectTo('right-host')).toMatchObject({ error: { code: 'ER_ACCESS_DENIED_ERROR' }, logins: 1 })
  })

  it('a trusted certificate issued for another host: refused before the login', async () => {
    expect(await connectTo('other-host')).toMatchObject({ error: { code: 'HANDSHAKE_SSL_ERROR', message: expect.stringContaining('does not match certificate') }, logins: 0 })
  })

  it('the right host name from an unknown CA: refused before the login', async () => {
    expect(await connectTo('unknown-issuer')).toMatchObject({ error: { code: 'HANDSHAKE_SSL_ERROR', message: expect.stringContaining('unable to verify') }, logins: 0 })
  })

  // The driver would compare the certificate with `localhost` instead of the address: refused up front.
  it('an IP address: refused with the reason, before any connection; the URL still parses without TLS', () => {
    for (const host of ['127.0.0.1', '192.0.2.5', '[::1]']) {
      expect(() => parseDatabaseUrl(`mysql://${host}:3306/app?ssl=true`), host).toThrow('?ssl=true needs the host name')
      expect(parseDatabaseUrl(`mysql://${host}:3306/app`), host).not.toHaveProperty('ssl')
    }
  })
})
