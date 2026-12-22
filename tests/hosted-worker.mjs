// Run after build. Use the same disposable workerd and migrated D1 as agent conformance.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { serveHosted } from '../node_modules/@runeditrun/rer/cli/hosted-output.mjs'
import { bootstrapOwner, hostedRequest, ownerBindings, ownerKeys, ownerSession } from '../node_modules/@runeditrun/rer/cli/hosted-owner.mjs'
import { accessToken, autonomousPolicy, policyEnvelope, seconds, signJws } from './agent-signing.mjs'
import surface from '../agent-surface.json' with {type:'json'}

/** The real built Worker with a claimed owner, a paired business and a signed company policy. */
export async function worker(t, {wrangler, fixturePreparation = true, meter} = {}) {
  const person = {email:'owner@example.invalid', sub:'owner'}
  const keys = await ownerKeys(process.cwd(), {}, person)
  const owner = ownerBindings(keys, {native:{}, email:person.email})
  const hosted = await serveHosted(process.cwd(), {
    wrangler, fixturePreparation, meter,
    bindings: {...owner, MAIL_PROVIDER:'none'},
    // Doorplate calls nobody. Anything it tried to fetch would be refused here.
    async outboundService() { return new Response(null, {status:403}) },
  })
  t.after(() => hosted.close())
  const {origin} = hosted
  const request = hostedRequest(hosted)
  const {cookie, failure} = await ownerSession(await bootstrapOwner({hosted, request, native:{},
    path:'/auth/bootstrap', claimToken:keys.token}))
  assert.equal(failure, undefined)
  const post = (path, body, headers) => request(origin + path, {method:'POST', body:JSON.stringify(body),
    headers:{origin, 'Content-Type':'application/json', ...headers}})
  const database = async () => (await hosted.preparation()).database('DB')
  const {issuer, installationId, kid, pair, business} = keys
  async function settingsRevision(rev, detached = false) {
    const iat = seconds()
    const settings = await signJws(pair.privateKey, kid, 'rer-business-settings+jwt', {
      v:1, iss:issuer, aud:origin, sub:installationId, business, email:person.email, owner_id:person.sub,
      jti:randomUUID(), iat, exp:iat+300, rev, values:{}, logo:null, team:null, ...(detached && {detached}),
    })
    assert.equal((await post('/api/rer/business-settings', {settings})).status, 200)
  }
  const stop = () => settingsRevision(2, true)
  async function retire({jti, exp}) {
    const iat = seconds()
    const revocation = await signJws(pair.privateKey, kid, 'rer-agent-access-revocation+jwt', {
      iss:issuer, aud:origin, installation_id:installationId, business, token_id:jti, token_exp:exp, iat, exp:iat+120,
    })
    assert.equal((await post('/api/rer/agent-access/revoke', {revocation})).status,200)
  }
  const context = {origin, person, business, surface, signer:{issuer, installationId, kid, privateKey:pair.privateKey},
    agentId:'keeper', consent:'trial', seq:0, revision:0}
  async function adopt(document, options) {
    const {policy,payload} = await policyEnvelope(context, document, options)
    assert.equal((await post('/api/rer/agent-policy', {policy})).status, 200)
    Object.assign(context,{revision:payload.revision,seq:payload.seq})
  }
  await settingsRevision(1)
  await adopt(autonomousPolicy())
  // Keep one synthetic bearer across role changes and Worker restarts.
  async function connect(overrides) {
    const authorization = 'Bearer ' + await accessToken(context,overrides)
    return (method, params = {}) => post('/mcp', {jsonrpc:'2.0', id:1, method, params}, {authorization})
  }
  const rpc = async (method, params, overrides) => (await connect(overrides))(method,params)
  async function call(name, args, refusal, overrides) {
    const tool = surface.tools.find(tool => tool.name === 'doorplate.' + name)
    const input = tool.readOnly ? args : {idempotency_key:randomUUID(), ...args}
    const response = await rpc('tools/call', {name:tool.name, arguments:input}, overrides)
    const {result, error} = await response.json()
    if (typeof refusal === 'number') return assert.equal(response.status,refusal)
    if (refusal === 'approval_required') {
      const meta = result._meta
      const pending = meta['com.runeditrun/approval'] ?? meta['com.runeditrun/error']?.approval
      assert.ok(pending?.id)
      return pending.id
    }
    const problem = result?.isError ? JSON.parse(result.content[0].text) : error?.data
    assert.equal(problem?.code, refusal, name + ' ' + (problem?.message ?? response.status))
    return refusal ? problem.message : result.structuredContent
  }
  async function discovery(overrides) {
    const response = await rpc('tools/list',{},overrides)
    assert.equal(response.status,200)
    return (await response.json()).result.tools
  }
  async function decisions(expected=200) {
    const iat = seconds()
    const pull = await signJws(pair.privateKey,kid,'rer-agent-decisions+jwt',{
      v:1,iss:issuer,aud:origin,sub:installationId,business,after:0,limit:200,iat,exp:iat+60,jti:randomUUID(),
    })
    const response = await post('/api/rer/agent-decisions',{pull})
    assert.equal(response.status,expected)
    if (expected===404) return assert.equal(await response.text(),'')
    const feed = await response.json()
    assert.equal(feed.more,false)
    return feed.decisions
  }
  return {stop, settingsRevision, retire, call, rpc, connect, discovery, decisions, request, origin, cookie, adopt, post, rebind:hosted.rebind, database}
}
