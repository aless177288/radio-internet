import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer, request } from 'node:http'
import { createServer as createHttps } from 'node:https'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import EmbeddedPostgres from 'embedded-postgres'
import smtp from 'smtp-server'

const base = fileURLToPath(new URL('../../',import.meta.url))
const apiDir = join(base,'apps/api')
const webDir = join(base,'apps/web/dist')
export const requireApi = createRequire(join(apiDir,'package.json'))
export const adminEmail = 'admin@example.test'
export const password = 'Test-auth-only-2026!'
export const authPath = '/api/v1/auth'
export const adminPath = '/api/v1/admin'

async function listen(server) {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return server.address().port
}

async function close(server) {
  if (!server.listening) return
  await new Promise(resolve => server.close(resolve))
}

export async function freePort() {
  const server = createServer()
  const port = await listen(server)
  await close(server)
  return port
}

export async function eventually(operation) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const result = await operation()
    if (result) return result
    await new Promise(resolve => setTimeout(resolve,100))
  }
  throw new Error('La condición de prueba no se cumplió a tiempo.')
}

function wavFixture() {
  const rate = 8000
  const duration = 30
  const wav = Buffer.alloc(44 + rate * duration * 2)
  wav.write('RIFF',0)
  wav.writeUInt32LE(wav.length - 8,4)
  wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16)
  wav.writeUInt16LE(1,20)
  wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(rate,24)
  wav.writeUInt32LE(rate * 2,28)
  wav.writeUInt16LE(2,32)
  wav.writeUInt16LE(16,34)
  wav.write('data',36)
  wav.writeUInt32LE(wav.length - 44,40)
  return wav
}

export async function startPortal(t) {
  const directory = await mkdtemp(join(tmpdir(),'sitreradio-portal-'))
  const keyFile = join(directory,'tls.key')
  const certFile = join(directory,'tls.crt')
  const children = new Set()
  const servers = []
  const output = []
  let postgres
  let current
  async function stopApi(process) {
    if (!process || process.exitCode !== null || process.signalCode) return
    const exit = once(process,'exit')
    process.kill()
    await exit
  }
  t.after(async () => {
    await Promise.all([...children].map(stopApi))
    await Promise.all(servers.map(close))
    if (postgres) await postgres.stop().catch(() => {})
    await rm(directory,{ recursive:true,force:true })
  })

  const certificate = spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',keyFile,'-out',certFile,
    '-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{encoding:'utf8'})
  assert.equal(certificate.status,0,certificate.error?.message || certificate.stderr)
  const tls = { key:await readFile(keyFile),cert:await readFile(certFile) }
  const smtpInbox = []
  const smtpServer = new smtp.SMTPServer({
    ...tls,authOptional:true,
    onData(stream,_session,done) {
      let data = ''
      stream.on('data',part => { data += part })
      stream.on('end',() => { smtpInbox.push(data); done() })
    },
  })
  const smtpSocket = smtpServer.listen(0,'127.0.0.1')
  servers.push(smtpSocket)
  await once(smtpSocket,'listening')
  const smtpPort = smtpSocket.address().port

  let streamUrl
  const wav = wavFixture()
  const fixture = createHttps(tls,(req,res) => {
    if (req.url === '/status-json.xsl') {
      res.setHeader('Content-Type','application/json')
      res.end(JSON.stringify({icestats:{source:{ listenurl:streamUrl,listeners:0,listener_peak:5 }}}))
    } else if (req.url === '/live') {
      res.setHeader('Content-Type','audio/wav')
      res.end(wav)
    } else res.writeHead(404).end()
  })
  servers.push(fixture)
  const fixturePort = await listen(fixture)
  streamUrl = 'https://127.0.0.1:' + fixturePort + '/live'

  const apiPort = await freePort()
  const pgPort = await freePort()
  const proxy = createServer(async (req,res) => {
    const path = new URL(req.url,'http://127.0.0.1').pathname
    if (path === '/local-audio') {
      res.writeHead(200,{'Content-Type':'audio/wav'}).end(wav)
      return
    }
    if (/^\/(?:api|health)\//.test(path)) {
      const upstream = request({ host:'127.0.0.1',port:apiPort,path:req.url,method:req.method,
        headers:{ ...req.headers,'x-forwarded-for':req.socket.remoteAddress } }, response => {
        res.writeHead(response.statusCode,response.headers)
        response.pipe(res)
      })
      upstream.on('error',() => res.writeHead(502).end())
      req.pipe(upstream)
      return
    }
    const asset = /^\/(?:assets|fonts|images)\/[\w.-]+$/.test(path)
    if (!asset && !/^\/(?:radio|impresos|admin|revista(?:\/(?:archivo|comparte|boletines\/[a-z0-9-]+))?\/?|ciclismo(?:\/paseos\/[0-9a-f-]{36})?)?$/i.test(path)) {
      res.writeHead(404).end()
      return
    }
    const filename = asset ? join(webDir,path) : join(webDir,'index.html')
    try {
      const bytes = await readFile(filename)
      const staticTypes = {
        js:'application/javascript',css:'text/css',woff2:'font/woff2',
        webp:'image/webp',jpg:'image/jpeg',png:'image/png',
      }
      const type = staticTypes[filename.split('.').at(-1)] || 'text/html'
      res.writeHead(200,{'Content-Type':type}).end(bytes)
    } catch { res.writeHead(404).end() }
  })
  servers.push(proxy)
  const root = 'http://127.0.0.1:' + await listen(proxy)
  const origin = { Origin:root }
  const pgConfig = { host:'127.0.0.1',port:pgPort,database:'postgres',user:'sitreradio',password }
  postgres = new EmbeddedPostgres({
    databaseDir:join(directory,'pg'),user:pgConfig.user,password,port:pgPort,
    persistent:true,onLog:() => {},onError:console.error,
  })
  await postgres.initialise()
  await postgres.start()
  const env = {
    ...process.env,APP_ENV:'development', PGHOST:pgConfig.host, PGPORT:String(pgPort), PGDATABASE:pgConfig.database,
    PGUSER:pgConfig.user,PGPASSWORD:password,AUTH_KEY:randomBytes(32).toString('hex'),
    SMTP_HOST:'127.0.0.1',SMTP_PORT:String(smtpPort),SMTP_FROM:'auth@example.test',SMTP_USER:'',SMTP_PASSWORD:'',
    RADIO_ICECAST_STATUS_URL:new URL('/status-json.xsl',streamUrl).href,RADIO_ICECAST_STREAM_URL:streamUrl,RADIO_ICECAST_MOUNT:'/live',
    CYCLING_TILE_URL:'',CYCLING_TILE_ATTRIBUTION:'',MEDIA_ROOT:join(directory,'media'),
    NODE_EXTRA_CA_CERTS:certFile,API_PORT:String(apiPort),APP_ORIGIN:root,MIGRATIONS_DIR:join(base,'db/migrations'),
  }
  function cli(script,args = [],input) {
    return spawnSync(process.execPath,[join(apiDir,script),...args],{ env,input,encoding:'utf8' })
  }
  async function launchApi(extra = {}) {
    const settings = { ...env,...extra }
    const child = spawn(process.execPath,[join(apiDir,'server.mjs')],{env:settings,stdio:['ignore','pipe','pipe']})
    children.add(child)
    for (const channel of [child.stdout,child.stderr]) channel.on('data',data => {
      output.push(String(data))
      if (output.length > 50) output.shift()
    })
    try {
      await eventually(async () => {
        if (child.exitCode !== null) throw new Error('Fastify terminó antes de estar listo.')
        return (await fetch('http://127.0.0.1:' + settings.API_PORT + '/health/ready').catch(() => null))?.ok
      })
    } catch (error) {
      t.diagnostic(output.slice(-8).join(''))
      throw error
    }
    return child
  }

  const migration = cli('migrate.mjs')
  assert.equal(migration.status,0,migration.stderr)
  assert.equal(cli('migrate.mjs').status,0)
  const first = cli('bootstrap-admin.mjs',[adminEmail,'Administración'],password + '\n')
  assert.equal(first.status,0,first.stderr)
  assert.equal(cli('bootstrap-admin.mjs',['second@example.test','Repetido'],password + '\n').status,1)
  current = await launchApi()

  async function call(path,expected,{method,body,session,headers = {}} = {}) {
    const response = await fetch(root + path,{
      method:method || (body ? 'POST' : 'GET'),
      headers:{ ...origin,...(body && { 'Content-Type':'application/json' }),
        ...(session && {Cookie:session.cookie,'X-CSRF-Token':session.csrf}),...headers },
      body:body && JSON.stringify(body),
    })
    const text = await response.text()
    assert.equal(response.status,expected,path + ': ' + text)
    return { body:text ? JSON.parse(text) : null,cookie:response.headers.get('set-cookie')?.split(';')[0],
      rawCookie:response.headers.get('set-cookie') }
  }
  async function login(email,pass,code) {
    const response = await call(authPath + '/login',200,{ body:{email,password:pass,...(code && {code})} })
    assert.match(response.rawCookie,/HttpOnly/i)
    assert.match(response.rawCookie,/SameSite=Lax/i)
    const {body} = await call(authPath + '/session',200,{ session:{cookie:response.cookie,csrf:''} })
    return { cookie:response.cookie,csrf:body.csrfToken,user:body.user,permissions:body.permissions }
  }
  async function restart() {
    await stopApi(current)
    await postgres.stop()
    await postgres.start()
    current = await launchApi()
  }
  async function restoreBackup() {
    const databaseBackup = join(directory,'portal.dump')
    const mediaBackup = join(directory,'medios.tar.gz')
    const restoredMedia = join(directory,'media-restored')
    const restoredDatabase = 'portal_restored'
    const omit = ['sessions','password_reset_tokens','auth_rate_limits'].map(table => '--exclude-table-data=public.' + table)
    const utility = (command,args,settings = env) => {
      const result = spawnSync(command,args,{ env:settings,encoding:'utf8' })
      assert.equal(result.status,0,result.error?.message || result.stderr)
    }

    await stopApi(current)
    utility(process.env.TEST_PG_DUMP || 'pg_dump',['-Fc',...omit,'-f',databaseBackup])
    utility('tar',['-czf',mediaBackup,'-C',env.MEDIA_ROOT,'.'])
    const connection = new (requireApi('pg').Client)(pgConfig)
    await connection.connect()
    try { await connection.query('CREATE DATABASE portal_restored') }
    finally { await connection.end() }
    utility(process.env.TEST_PG_RESTORE || 'pg_restore',[
      '--exit-on-error','--no-owner','-d',restoredDatabase,databaseBackup,
    ])
    await mkdir(restoredMedia,{ mode:0o700 })
    utility('tar',['--no-same-owner','-xzf',mediaBackup,'-C',restoredMedia])
    current = await launchApi({ PGDATABASE:restoredDatabase,MEDIA_ROOT:restoredMedia })
  }
  return { call,login,root,origin,streamUrl,smtpInbox,pgConfig,launchApi,stopApi,restart,restoreBackup }
}
