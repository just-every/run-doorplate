import { storageReady } from './doorplate/readiness.ts'
import { expireContacts } from './doorplate/people.ts'
import { doorplate, tellStops } from './doorplate/http'
import { withDemo } from './modules/demo/index.mjs'
import { withFirstRun } from '@runeditrun/rer/modules/first-run'
import { applyAnswers, type Answers } from './doorplate/first-run.ts'
import firstRun from './first-run.json'
import { rejectedResponse } from './base/rejected-response'
import start from '@tanstack/react-start/server-entry'
import { Hono } from 'hono'
import { dispatch } from './base/dispatch'
import { staticAssetResponse } from './base/static-assets'
import { deploymentHealth } from './base/deployment-health'
import { lobbyResponse } from './base/lobby'
import { setupStateResponse } from './base/setup-state'
import { authResponse, operatorAuth, runtimeBindings, type Bindings } from './auth.server'
import { identity } from './identity'

const api = new Hono<{ Bindings: Bindings }>()
api.get('/health', async context => {
  const { env } = context
  if (!await storageReady(env.DB)) return context.json({ status: 'unavailable', ok: false }, 503)
  return context.json({ status: 'ok', ...deploymentHealth(env) })
})

// Start documents keep their own cache policy and add no-transform, so no proxy
// rewrites the HTML React hydrates (Cloudflare's email address obfuscation
// honours it; src/base/hydration/README.md).
function noTransform(response: Response): Response {
  const headers = new Headers(response.headers), policy = headers.get('cache-control')
  headers.set('cache-control', policy ? `${policy}, no-transform` : 'no-transform')
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

const answers: Answers = firstRun
const worker = {
  async scheduled(_event, env) {
    await expireContacts({ db: env.DB, origin: env.AUTH_ORIGIN, now: new Date().toISOString(), actor: 'retention' })
    await tellStops(runtimeBindings(env))
  },
  async fetch(request, env, execution) {
    const asset = await staticAssetResponse(request, env)
    if (asset) return asset
    const auth = await authResponse(request, env, work => execution.waitUntil(work))
    if (auth) return auth
    // The installed variant: the Lobby at / and the public claim state it reads.
    // Local dev serves the saved origin's data at its own port (RER_DEV_ORIGIN).
    const state = await setupStateResponse(request, runtimeBindings(env))
    if (state) return state
    const lobby = await lobbyResponse(request, runtimeBindings(env), identity, undefined, request => operatorAuth(runtimeBindings(env)).getSession(request))
    if (lobby) return lobby
    const product = await doorplate(request, runtimeBindings(env))
    if (product) {
      if (request.method !== 'GET' && request.method !== 'HEAD') execution.waitUntil(tellStops(runtimeBindings(env)))
      // A refusal can come before the body is read. Unread, it can cost the caller this answer or the next one.
      return rejectedResponse(request, product)
    }
    return rejectedResponse(request, await dispatch(request, () => api.fetch(request, env, execution), async () => noTransform(await start.fetch(request))))
  },
} satisfies ExportedHandler<Bindings>

export default withDemo<Bindings, ExportedHandler<Bindings>>(withFirstRun<Bindings, ExportedHandler<Bindings>>(worker, { content: answers.content, apply: applyAnswers(answers) }))
