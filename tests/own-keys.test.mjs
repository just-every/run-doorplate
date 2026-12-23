import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alone, code, createAuthHandler, installation, operatorAuth, origin } from './agent-installation.mjs'

const classes = ['standard', 'sensitive', 'destructive', 'external', 'access']
const catalogue = { schema: 'rer-agent-policy/1', catalogue: 'rer-agent-classes/1' }
/** The owner's own rule on this installation: customer contact waits for a yes. */
const contactWaits = { ...catalogue, reviewers: ['role:owner'], spend: { none: true },
  rules: classes.map(name => ({ id: name, class: name, ...(name === 'sensitive' ? { do: 'approval', approver: ['role:owner'], wait: 'P30D' } : { do: 'autonomous' }) })) }

function agents(owner) {
  const person = async (path, body, method) => { const response = await owner.fetch(path, { cookie: owner.cookie, body, ...(method && { method }) }); return { status: response.status, body: await response.json() } }
  const make = async (name, access) => { const { status, body } = await person('/agents/api/keys', { name, access, days: 30 }); assert.equal(status, 201, JSON.stringify(body)); return body.key }
  const mcp = async (key, method, params) => {
    const response = await owner.fetch('/mcp', { authorization: 'Bearer ' + (key.token ?? key), body: { jsonrpc: '2.0', id: 1, method, params } }), payload = await response.json()
    return payload.result ?? { status: response.status, error: payload.error }
  }
  const call = (key, name, args = {}) => mcp(key, 'tools/call', { name: 'doorplate.' + name, arguments: args })
  const stop = key => person(`/agents/api/agents/${encodeURIComponent(key.agent)}/revoke`, {})
  return { person, make, mcp, call, stop }
}

test('an owner without a Business and without mail lets an agent in, says yes, stops it', async t => {
  const owner = await alone(t), { person, make, mcp, call, stop } = agents(owner)
  const page = await (await owner.fetch('/agents', { cookie: owner.cookie })).text()
  assert.match(page, /href="\/agents\/keys"/)
  assert.match(await (await owner.fetch('/app', { cookie: owner.cookie })).text(), /href="\/agents\/keys"/)
  const look = await make('Reader', 'look'), work = await make('Helper', 'work')

  // Look sees only reads. Work sees the rest, except erasing a person.
  const seen = async key => (await mcp(key, 'tools/list')).tools
  const reads = await seen(look), all = (await seen(work)).map(tool => tool.name)
  assert.ok(reads.length === 12 && reads.every(tool => tool.annotations.readOnlyHint), reads.map(tool => tool.name).join())
  assert.equal(all.length, 30)
  // Both may know who said stop. Only work may add a stop.
  const said = { stops: [{ email: 'nils@example.invalid', at: '2026-03-01', said_to: 'Newsletter' }], idempotency_key: 'stops' }
  assert.equal((await call(look, 'stops.take', said)).status, 403)
  assert.equal((await call(work, 'stops.take', said)).structuredContent.taken, 1)
  assert.deepEqual((await call(look, 'stops.read')).structuredContent.stops.map(row => row.email), ['nils@example.invalid'])
  assert.ok(!all.includes('doorplate.person.erase') && all.includes('doorplate.optout.record') && all.includes('doorplate.outside.list'))
  assert.equal((await call(look, 'workspace.read')).isError, false)
  const facts = { name: 'Ashby Chimney Sweeps', source: 'Owner', idempotency_key: 'facts' }
  assert.equal((await call(look, 'fact.save', facts)).status, 403)
  assert.equal((await call(work, 'person.erase', { email: 'a@example.invalid', idempotency_key: 'erase' })).status, 403)
  assert.equal(owner.sql.prepare('SELECT count(*) AS n FROM doorplate_facts').get().n, 0)
  assert.equal((await call(work, 'fact.save', facts)).isError, false)

  // The owner asks to be asked. The key cannot say yes, the owner can, once.
  assert.equal((await person('/agents/api/policy', { document: contactWaits }, 'PUT')).status, 200)
  const job = { ref: 'J-1', finished_on: '2026-03-05', name: 'Mara', email: 'mara@example.invalid', idempotency_key: 'job' }
  const pending = result => result._meta?.['com.runeditrun/approval'] ?? result._meta?.['com.runeditrun/error']?.approval ?? assert.fail(JSON.stringify(result))
  const approval = pending(await call(work, 'job.record', job))
  const jobs = () => owner.sql.prepare('SELECT count(*) AS n FROM doorplate_jobs').get().n
  assert.equal(jobs(), 0)
  // The overview speaks to the owner, and says that the agent waits. The agent keeps its own words.
  const overview = async () => (await owner.fetch('/app', { cookie: owner.cookie })).text()
  assert.match(await overview(), /href="\/agents">Answer a request from your agent</)
  assert.match(await overview(), /Confirm what is right: name/)
  assert.doesNotMatch(await overview(), /the owner/)
  assert.ok((await call(look, 'workspace.read')).structuredContent.next.some(step => step.do.startsWith('Ask the owner to confirm: name')))
  assert.equal((await owner.fetch(`/agents/api/approvals/${approval.id}/approve`, { authorization: 'Bearer ' + work.token, cookie: owner.cookie, body: {} })).status, 403)
  const shown = (await person('/agents/api/approvals/' + approval.id)).body.approval
  const yes = await person(`/agents/api/approvals/${approval.id}/approve`, { revision: shown.revision, summary_sha256: shown.summary_sha256 })
  assert.equal(yes.body.approval?.state, 'executed', JSON.stringify(yes.body))
  assert.equal(jobs(), 1)
  assert.doesNotMatch(await overview(), /from your agent/)

  // Pause stops both. Stop ends one key at once and what it asked for with it. The other goes on.
  await person('/agents/api/pause', { paused: true })
  for (const key of [look, work]) assert.equal(code(await call(key, 'workspace.read')), 'agents_paused')
  assert.equal((await person('/agents/api/pause', { paused: false })).status, 200)
  const late = pending(await call(work, 'job.record', { ...job, ref: 'J-2', idempotency_key: 'late' }))
  assert.equal((await stop(work)).status, 200)
  assert.equal((await call(work, 'workspace.read')).status, 401)
  const over = (await person('/agents/api/approvals/' + late.id)).body.approval
  await person(`/agents/api/approvals/${late.id}/approve`, { revision: over.revision, summary_sha256: over.summary_sha256 })
  assert.equal(jobs(), 1)
  assert.equal((await call(look, 'workspace.read')).isError, false)
  assert.equal((await call('rerk_' + '0'.repeat(64), 'workspace.read')).status, 401)
  const { keys } = (await person('/agents/api/keys')).body
  assert.deepEqual(keys.map(key => [key.name, key.state]).sort(), [['Helper', 'stopped'], ['Reader', 'active']])
  assert.ok(!JSON.stringify(keys).includes(look.token))
})

test('a fact is confirmed by a signed-in person, whatever an agent was told', async t => {
  const owner = await alone(t), { make, call } = agents(owner), work = await make('Helper', 'work')
  const run = async (name, args) => { const result = await call(work, name, { idempotency_key: crypto.randomUUID(), ...args }); assert.equal(result.isError, false, JSON.stringify(result)); return result.structuredContent }
  const facts = async () => Object.fromEntries((await call(work, 'fact.read')).structuredContent.facts.map(fact => [fact.field, fact]))
  const page = async path => (await owner.fetch(path, { cookie: owner.cookie })).text()
  const told = { confirmed_by: 'Ines Ashby', confirmed_at: '2026-03-02T09:00:00.000Z' }
  await run('fact.save', { phone: '01632 960144', hours: { mon: ['08:00-12:00', '13:00-17:00'], sun: [] }, links: ['https://ashby.example/a', 'https://ashby.example/b'], not_published: ['address'], source: 'Owner, by "phone"', ...told })
  for (const fact of Object.values(await facts())) assert.deepEqual([fact.confirmed_by, fact.confirmed_at, fact.said_to_be_confirmed], [null, null, { by: told.confirmed_by, at: told.confirmed_at }])
  // An agent that gives its own name has asked nobody.
  const agent = (await facts()).phone.recorded_by
  await run('fact.save', { name: 'Ashby Chimney Sweeps', source: 'Website', confirmed_by: agent, confirmed_at: told.confirmed_at })
  assert.deepEqual([(await facts()).name.confirmed_by, (await facts()).name.said_to_be_confirmed], [null, undefined])
  // The Listings page tells the owner to confirm. The agent is told to ask the owner.
  const { listing } = await run('listing.save', { site: 'google', url: 'https://maps.google.example/ashby', evidence: 'Found by name.', seen_at: '2026-03-04T10:00:00Z' })
  await run('listing.record_reading', { listing_id: listing.id, read_at: '2026-03-04T10:00:00Z', read_by: 'Agent', copy: 'Phone 01632 960199', phone: '01632 960199' })
  assert.match((await call(work, 'listing.compare')).structuredContent.differences[0].caution, /Ask the owner/)
  assert.match(await page('/app/listings'), /Confirm it under Facts before you change the listing/)
  assert.doesNotMatch(await page('/app/listings'), /Ask the owner/)
  assert.ok((await call(work, 'workspace.read')).structuredContent.next.some(step => step.do.startsWith('Ask the owner to confirm: ') && step.who === 'A signed-in person'))

  // One click for each fact, with the value the page shows and nothing else changed.
  const shown = await page('/app/facts'), before = await facts()
  assert.match(shown, new RegExp(`says that Ines Ashby confirmed it on`))
  const plain = value => value.replaceAll('&quot;', '"').replaceAll('&#39;', '\'').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
  const clicks = shown.split('<form ').filter(form => form.includes('this is right')).map(form => new URLSearchParams([...form.matchAll(/type="hidden" name="([^"]*)" value="([^"]*)"/g)].map(([, name, value]) => [name, plain(value)])))
  assert.equal(clicks.length, 5)
  for (const body of clicks) {
    const answer = await owner.web(new Request(origin + '/app/do/fact.save', { method: 'POST', headers: { origin, cookie: owner.cookie }, body }))
    assert.ok(answer.status < 400, await answer.text())
  }
  const after = await facts()
  for (const [field, fact] of Object.entries(after)) {
    assert.deepEqual([fact.value, fact.published, fact.source], [before[field].value, before[field].published, before[field].source])
    assert.ok(fact.confirmed_by && fact.confirmed_by === fact.recorded_by && fact.said_to_be_confirmed === undefined, field)
  }
  assert.doesNotMatch(await page('/app/facts'), /this is right|not confirmed/)
  assert.equal((await call(work, 'listing.compare')).structuredContent.differences[0].caution, undefined)
})

test('the customer\'s own stop is listed for the owner\'s agent, without words or names', async t => {
  const owner = await alone(t), { make, call } = agents(owner)
  const work = await make('Helper', 'work'), page = 'https://maps.google.example/ashby-sweeps', since = new Date(Date.now() - 1000).toISOString()
  const run = async (name, args) => { const result = await call(work, name, { idempotency_key: crypto.randomUUID(), ...args }); assert.equal(result.isError, false, JSON.stringify(result)); return result.structuredContent }
  const read = async (name, args) => (await call(work, name, args)).structuredContent
  await run('fact.save', { name: 'Ashby Chimney Sweeps', source: 'Owner' })
  await run('listing.save', { site: 'google', url: page, review_url: page + '/review', ownership: 'claimed', evidence: 'The owner showed it.', seen_at: '2026-03-04T10:00:00Z' })
  for (const [ref, email] of [['A', 'mara@example.invalid'], ['B', 'jon@example.invalid'], ['C', 'tess@example.invalid']]) await run('job.record', { ref, finished_on: '2026-03-05', name: 'Mara Lind', email, phone: '01632 96014' + ref.charCodeAt() })
  const asked = {}
  for (const ref of ['A', 'B', 'C']) asked[ref] = (await run('request.prepare', { ref, site: 'google' })).request_id
  // The company wrote B's no down itself. That is not somebody outside.
  await run('optout.record', { job_id: owner.sql.prepare("SELECT id FROM doorplate_jobs WHERE ref='B'").get().id, said_at: new Date().toISOString(), evidence: 'Said so on the phone.' })
  assert.deepEqual(await read('outside.list', { since }), { events: [], more: false })
  const links = {}
  for (const ref of ['A', 'B', 'C']) links[ref] = '/stop/' + owner.sql.prepare('SELECT stop_token FROM doorplate_requests WHERE id=?').get(asked[ref]).stop_token
  const click = async (ref, button = '') => assert.equal((await owner.fetch(links[ref] + button, { method: 'POST' })).status, 200)
  const page_ = async () => (await owner.fetch('/app/requests?state=opted_out', { cookie: owner.cookie })).text()
  await click('A')
  assert.match(await page_(), /no messages about reviews\. Where: the link in a review request, with “Stop the messages”/)
  assert.deepEqual((await read('request.list', { state: 'opted_out' })).jobs.map(job => [job.ref, job.stopped.letters]), [['B', 'all'], ['A', 'about_reviews']])
  const { events, more } = await read('outside.list', { since })
  assert.equal(more, false)
  // The address and the number are one person and one click.
  assert.equal(owner.sql.prepare("SELECT count(*) AS n FROM doorplate_optouts WHERE evidence LIKE '%link%'").get().n, 2)
  assert.deepEqual(events, [{ id: 'stop:' + asked.A, kind: 'asked_to_stop', at: events[0].at, waits: false, open: { tool: 'doorplate.request.read', args: { request_id: asked.A } } }])
  assert.doesNotMatch(JSON.stringify(events), /mara|lind|01632/i)
  assert.equal((await read(events[0].open.tool.slice(10), events[0].open.args)).may_send, false)
  // A later job of the same person takes the stop over. Nobody clicked again.
  await run('job.record', { ref: 'D', finished_on: '2026-03-06', name: 'Mara Lind', email: 'mara@example.invalid', phone: '01632 960999' })
  assert.equal((await read('outside.list', { since })).events.length, 1)
  assert.deepEqual((await read('stops.read')).stops.map(row => row.email), ['jon@example.invalid'], 'a no to review requests stays here')
  await click('C', '?all=1')
  const ids = async () => (await read('outside.list', { since })).events.map(event => event.id)
  assert.deepEqual(await ids(), ['stop:' + asked.A, 'stop-all:' + asked.C])
  assert.match(await page_(), /no letters from the company at all\. Where: the link in a review request, with “Stop all letters”/)
  // The other button afterwards is something new. Neither a third click nor a later job is.
  await click('A', '?all=1')
  const both = await ids()
  assert.deepEqual(both, ['stop-all:' + asked.C, 'stop-all:' + asked.A])
  assert.deepEqual((await read('stops.read')).stops.map(row => row.email).sort(), ['jon@example.invalid', 'mara@example.invalid', 'tess@example.invalid'])
  await click('A'), await click('A', '?all=1')
  await run('job.record', { ref: 'E', finished_on: '2026-03-07', name: 'Mara Lind', email: 'mara@example.invalid', phone: '01632 960888' })
  assert.deepEqual(await ids(), both)
  // Erasing the person takes the event away and keeps the stop itself.
  const erased = await owner.web(new Request(origin + '/app/do/person.erase', { method: 'POST', headers: { origin, cookie: owner.cookie }, body: new URLSearchParams({ email: 'tess@example.invalid' }) }))
  assert.equal(erased.status, 200, await erased.text())
  assert.deepEqual(await ids(), ['stop-all:' + asked.A])
  assert.deepEqual((await read('stops.read')).stops.map(row => row.email).sort(), ['jon@example.invalid', 'mara@example.invalid'])
  assert.doesNotMatch(JSON.stringify(await read('request.list', {})), /example\.invalid|01632|link in/)
})

test('an owner whom mail reaches makes a key only after a mailed link', async t => {
  const owner = await alone(t), { make, person } = agents(owner)
  Object.assign(owner.env, { MAIL_PROVIDER: 'resend', MAIL_FROM: 'app@example.test', MAIL_API_KEY: 'synthetic' })
  const refused = await person('/agents/api/keys', { name: 'Helper', access: 'work', days: 30 })
  assert.deepEqual([refused.status, refused.body.code], [403, 'step_up_required'])
  const mails = []
  t.mock.method(globalThis, 'fetch', async (url, init) => { mails.push(String(init.body)); return Response.json({ id: crypto.randomUUID() }) })
  const auth = (path, body) => createAuthHandler(operatorAuth(owner.env))(new Request(origin + path, { method: 'POST', body: JSON.stringify(body),
    headers: { origin, 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1' } }))
  assert.equal((await auth('/auth/magic-link', { email: owner.env.OWNER_EMAIL })).status, 202)
  assert.equal(mails.length, 1)
  const confirmed = await auth('/auth/confirm', { token: /\/auth\/confirm\?token=([\w-]+)/.exec(mails[0])[1] })
  assert.equal(confirmed.status, 303)
  owner.cookie = confirmed.headers.get('set-cookie').split(';')[0]
  await make('Helper', 'work')
})

test('the owner of a paired installation turns imports by agents off and on again', async t => {
  const { adopt, tool, send, open } = await installation(t)
  const { autonomousPolicy } = await import('./agent-signing.mjs')
  await adopt(autonomousPolicy())
  const cookie = await open(), turn = async to => assert.equal((await send('/agents/api/imports/' + to, {}, { cookie })).status, 200)
  const at = '2026-03-07T10:00:00Z', key = () => ({ idempotency_key: crypto.randomUUID() })
  const listing = await tool('listing.save', { site: 'google', url: 'https://maps.google.com/?cid=1', evidence: 'The owner showed it.', seen_at: at, ...key() })
  assert.equal(listing.isError, false, JSON.stringify(listing))
  const file = () => ({ listing_id: listing.structuredContent.listing.id, format: 'csv', data: 'reviewer,rating,text,date\nMara L.,5,On time.,2026-03-06\n', source: 'Export', exported_at: at, ...key() })
  // The signed link opens imports. Nobody sets anything.
  const first = file()
  assert.equal((await tool('review.import', first)).isError, false)
  await turn('off')
  assert.equal(code(await tool('review.import', file())), 'imports_closed')
  // A finished import still answers its retry, and work that brings in no file goes on.
  assert.equal((await tool('review.import', first)).isError, false)
  assert.equal((await tool('fact.save', { name: 'Ashby Chimney Sweeps', source: 'Owner', ...key() })).isError, false)
  await turn('on')
  assert.equal((await tool('review.import', file())).isError, false)
})

test('a paired owner makes a key after Open from the Business, and the Business agent goes on', async t => {
  const { adopt, tool, send, cookie, open, sql } = await installation(t)
  const { autonomousPolicy } = await import('./agent-signing.mjs')
  await adopt(autonomousPolicy())
  const make = async session => (await send('/agents/api/keys', { name: 'Helper', access: 'work', days: 7 }, { cookie: session })).json()
  assert.equal((await make(cookie)).code, 'person_proof_required')
  const { key } = await make(await open())
  const own = () => send('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'doorplate.workspace.read', arguments: {} } }, { authorization: 'Bearer ' + key.token })
  assert.equal((await own()).status, 200)
  assert.equal((await tool('workspace.read')).isError, false)
  // Stopping needs no proof. It only takes away.
  assert.equal((await send(`/agents/api/agents/${encodeURIComponent(key.agent)}/revoke`, {}, { cookie })).status, 200)
  assert.equal((await own()).status, 401)
  assert.equal((await tool('workspace.read')).isError, false)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM agent_door_installer_grants').get().n, 1)
})
