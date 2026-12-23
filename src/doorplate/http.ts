import { type Bindings, operatorAuth } from '../auth.server'
import { createBusinessSettings } from '../modules/business-settings/index.ts'
import branding from '../branding.json'
import { workspaceRole } from './access.ts'
import { agentResponse } from './agent/index.ts'
import { app } from './app/index.ts'
import { problem } from './app/shell.ts'
import { stopPage } from './app/stop.ts'
import { jobEvents } from './job-events.ts'
import { jobToolPath } from './job-tool.ts'
import { Invalid } from './model.ts'
import { relayStops } from './stops/company-stops.ts'
import { tellRelay } from './stops/index.ts'

/** Tell the company's mail relay who said stop, where this installation sends through it. Runs after every change and every hour. */
export async function tellStops(env: Bindings) {
  const relay = relayStops(env)
  if (relay) await tellRelay({ db: env.DB, origin: env.AUTH_ORIGIN, now: new Date().toISOString(), actor: 'Mail relay', relay }, `${env.MAIL_RELAY_URL} ${env.MAIL_API_KEY}`)
}

export async function doorplate(request: Request, env: Bindings) {
  const { pathname } = new URL(request.url)
  const business = () => createBusinessSettings({ db: env.DB, trust: env.RER_BUSINESS_TRUST,
    business: { settings: 1, values: ['display_name'], team: { roles: { admin: 'member', member: 'member' } } }, team: operatorAuth(env).businessTeam })
  const name = async () => (await business().publicBrand()).displayName ?? branding.name
  const relay = relayStops(env), base = { db: env.DB, origin: env.AUTH_ORIGIN, now: new Date().toISOString(), ...(relay ? { relay } : {}) }
  try {
    if (pathname === '/api/rer/business-settings') return await business().handle(request)
    if (pathname === jobToolPath) return await jobEvents({ ...base, actor: 'Job tool' }, env.SESSION_SECRET, request)
    if (pathname.startsWith('/stop/')) return await stopPage({ ...base, actor: 'The customer' }, request, await name())
    if (pathname === '/app' || pathname.startsWith('/app/')) {
      const session = await operatorAuth(env).getSession(request)
      if (!session) return new Response(null, { status: 303, headers: { Location: '/signin', 'Cache-Control': 'no-store' } })
      const role = workspaceRole({ role: session.operator.role, active: session.operator.status === 'active' })
      if (!role) throw new Invalid('Your account has no access to this workspace.', 'forbidden')
      return await app({ ...base, actor: session.operator.displayName || session.operator.email }, request, await name(), role, env.SESSION_SECRET)
    }
    return await agentResponse(request, env)
  } catch (error) {
    if (!(error instanceof Invalid)) throw error
    return new Response(problem(branding.name, error.message).replaceAll('Not saved', 'Not available').replace('Go back and change it', 'Go back'), { status: error.status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
  }
}
