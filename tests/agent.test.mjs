import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { test } from 'node:test'
import { autonomousPolicy, signJws } from './agent-signing.mjs'
import { installation, installEditor, origin, agentSurface, code, done } from './agent-installation.mjs'

const page = 'https://maps.google.example/ashby-sweeps'
const copy = `Ashby Chimney Sweeps
4.6 (12 reviews)
Chimney sweep
Phone: 01632 960199
Website: https://ashby.example
Monday 09:00-17:00, Saturday Closed
Mara L. 5 stars
On time, tidy and clear about the cracked pot.
Jon P. 2 stars
Nobody came on Tuesday.`
const from = (step, pointer) => ({ $from: step, pointer })

// One pass over every tool from an empty installation. Base replays it several times on one store of the built
// Worker, so each step also holds when its work is already done.
const journey = [
  ['workspace.read', {}, ['standard']],
  ['connection.read', {}, ['standard']],
  ['rules.read', {}, ['standard']],
  ['fact.save', { name: 'Ashby Chimney Sweeps', phone: '01632 960144', website: 'https://ashby.example', hours: { mon: ['08:00-17:00'], sat: [] }, not_published: ['address'],
    source: 'Owner, by phone', confirmed_by: 'Ines Ashby', confirmed_at: '2026-03-02T09:00:00Z' }, ['standard']],
  ['fact.read', { field: 'phone' }, ['standard']],
  ['listing.save', { site: 'google', url: page, review_url: page + '/review', ownership: 'claimed', evidence: 'The owner showed the profile editor.', seen_at: '2026-03-04T10:00:00Z' }, ['standard']],
  ['listing.record_reading', { listing_id: from('listing.save', '/listing/id'), read_at: '2026-03-04T10:05:00Z', read_by: 'Agent', copy, name: 'Ashby Chimney Sweeps', phone: '01632 960199', website: 'https://ashby.example',
    hours: { mon: ['09:00-17:00'], sat: [] }, hours_text: 'Monday 09:00-17:00, Saturday Closed', not_shown: ['address'], rating: 4.6, review_count: 12 }, ['standard']],
  ['listing.compare', {}, ['standard']],
  ['listing.read', { listing_id: from('listing.save', '/listing/id') }, ['standard']],
  ['correction.record', { listing_id: from('listing.save', '/listing/id'), field: 'phone', entered: '01632 960144', submitted_at: '2026-03-04T11:00:00Z', submitted_by: 'Ines Ashby', evidence: 'The profile said: your edit is under review.' }, ['standard']],
  ['rules.save', { site: 'Sweep Directory', asking: 'allowed', note: 'Members may ask customers for an honest review.', quote: 'Members may invite any customer to leave a review.', source_url: 'https://sweeps.example/rules', read_at: '2026-03-04T12:00:00Z' }, ['standard']],
  ['job.record', { ref: 'J-101', finished_on: '2026-03-05', what: 'Swept two flues', name: 'Mara', email: 'mara@example.invalid' }, ['standard', 'sensitive']],
  ['job.record', { ref: 'J-102', finished_on: '2026-03-05', name: 'Cancelled visit' }, ['standard', 'sensitive'], 'job.cancelled'],
  ['job.skip', { ref: 'J-102', reason: 'job_cancelled' }, ['standard']],
  ['request.prepare', { ref: 'J-101', site: 'google' }, ['standard', 'sensitive']],
  ['request.read', { request_id: from('request.prepare', '/request_id') }, ['sensitive']],
  ['request.list', {}, ['standard']],
  ['request.record', { request_id: from('request.prepare', '/request_id'), outcome: 'not_sent', at: from('request.read', '/prepared_at'), by: 'Agent', evidence: 'No mail system in this trial.' }, ['standard']],
  ['optout.record', { email: 'someone@example.invalid', said_at: '2026-03-06T09:00:00Z', evidence: 'Said so on the phone.' }, ['standard', 'sensitive']],
  ['stops.read', {}, ['standard']],
  ['stops.take', { stops: [{ email: 'elsewhere@example.invalid', at: '2026-03-06', said_to: 'Newsletter, the link in a letter' }], since: from('stops.read', '/mark') }, ['standard']],
  ['review.record', { listing_id: from('listing.save', '/listing/id'), read_at: '2026-03-07T09:00:00Z', read_by: 'Agent', copy, reviews: [{ reviewer: 'Mara L.', rating: 5, text: 'On time, tidy and clear about the cracked pot.', posted_at: '2026-03-06' },
    { reviewer: 'Jon P.', rating: 2, text: 'Nobody came on Tuesday.', posted_at: '2026-03-05' }] }, ['standard']],
  ['review.import', { listing_id: from('listing.save', '/listing/id'), format: 'csv', data: 'reviewer,rating,text,date\nMara L.,5,"On time, tidy and clear about the cracked pot.",2026-03-06\nTess W.,4,Good job.,2026-03-01\n', source: 'Owner\'s export', exported_at: '2026-03-07T10:00:00Z' }, ['standard']],
  ['review.read', {}, ['standard']],
  ['review.match', { review_id: from('review.read', '/reviews/0/review_id'), ref: 'J-101' }, ['standard']],
  ['review.close', { review_id: from('review.read', '/reviews/2/review_id'), reason: 'Thanked in person.' }, ['standard']],
  ['reply.draft', { review_id: from('review.read', '/reviews/1/review_id'), text: 'We are sorry that nobody came on Tuesday. Please call us and we will come this week.' }, ['standard']],
  ['reply.record_live', { review_id: from('review.read', '/reviews/0/review_id'), read_at: '2026-03-08T09:00:00Z', read_by: 'Agent', posted_at: '2026-03-07', text: 'Thank you, Mara.', copy: 'Mara L. Response from the owner: Thank you, Mara.' }, ['standard']],
  ['enquiry.record', { site: 'google', month: '2026-03', number: 14, source: 'Owner\'s call log' }, ['standard']],
  ['number.read', { months: 12 }, ['standard']],
  ['outside.list', { since: '2026-03-01T00:00:00Z' }, ['standard']],
  ['person.erase', { email: 'someone@example.invalid' }, ['destructive', 'sensitive']],
].map(([name, args, classes, id = name]) => ({ id, tool: 'doorplate.' + name, args, expect: classes.map(risk => ({ class: risk })) }))

test('the committed agent surface is the one the tools declare', () => {
  const surface = agentSurface({ witness: { tool: 'doorplate.workspace.read', args: {} }, journey, verification: { fixtures: { module: 'tests/agent-one-day.mjs' } } })
  if (process.env.WRITE_SURFACE) writeFileSync('agent-surface.json', JSON.stringify(surface, null, 2) + '\n')
  assert.deepEqual(JSON.parse(readFileSync(new URL('../agent-surface.json', import.meta.url))), JSON.parse(JSON.stringify(surface)))
})

test('roles, scopes, Pause, policy, approval and Stop hold for every call', async t => {
  const { adopt, tool, call, send, cookie, open, sql } = await installation(t)
  await adopt(autonomousPolicy())
  const { tools } = await call('tools/list')
  assert.equal(tools.length, 31)
  const editor = installEditor(sql)
  const facts = { name: 'Ashby Chimney Sweeps', source: 'Owner', idempotency_key: 'facts' }
  assert.equal((await tool('fact.save', facts, { scope: 'doorplate:facts:read' })).status, 403)
  done(await tool('fact.save', facts, editor))
  // Repeating a call after a lost answer changes nothing more.
  done(await tool('fact.save', facts, editor))
  assert.equal(sql.prepare('SELECT count(*) AS n FROM doorplate_facts').get().n, 1)
  assert.equal(code(await tool('fact.save', { ...facts, name: 'Other' }, editor)), 'idempotency_conflict')
  assert.equal(code(await tool('person.erase', { email: 'a@example.invalid', idempotency_key: 'erase' }, editor)), 'forbidden')
  await send('/agents/api/pause', { paused: true }, { cookie })
  assert.equal(code(await tool('fact.save', { ...facts, idempotency_key: 'paused' })), 'agents_paused')
  assert.equal(sql.prepare('SELECT count(*) AS n FROM doorplate_facts').get().n, 1)
  // The claim shows who holds the installation, not that the owner is here. It pauses, and it lets nobody go on.
  assert.equal((await (await send('/agents/api/pause', { paused: false }, { cookie })).json()).code, 'person_proof_required')
  await send('/agents/api/pause', { paused: false }, { cookie: await open() })
  const policy = autonomousPolicy()
  policy.rules.push({ id: 'no-contacts', class: 'sensitive', do: 'blocked' })
  await adopt(policy)
  assert.equal(code(await tool('job.record', { ref: 'J-1', finished_on: '2026-03-01', idempotency_key: 'job' })), 'policy_blocked')
  assert.equal(sql.prepare('SELECT count(*) AS n FROM doorplate_jobs').get().n, 0)
  sql.exec('UPDATE bs_settings SET stopped=1')
  assert.equal((await tool('workspace.read')).status, 401)
  assert.ok(origin)
})

test('a person has 30 days to say yes, and a yes prepares the message once', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const { adopt, tool, send, open, sql, context } = await installation(t)
  let cookie = await open()
  const DAY = 86400000
  await adopt(autonomousPolicy())
  done(await tool('listing.save', { site: 'google', url: page, review_url: page + '/review', ownership: 'claimed', evidence: 'The owner showed the profile editor.', seen_at: '2026-03-04T10:00:00Z', idempotency_key: 'listing' }))
  for (const ref of ['A', 'B', 'C', 'D']) done(await tool('job.record', { ref, finished_on: '2026-03-05', name: 'Customer ' + ref, email: ref.toLowerCase() + '@example.invalid', idempotency_key: ref }))
  const held = autonomousPolicy()
  held.rules.push({ id: 'contact', class: 'sensitive', do: 'approval', approver: ['sponsor'], wait: 'P30D' })
  await adopt(held)
  // Each bearer lasts five minutes and carries a consent of its own.
  const ask = async (ref, overrides) => (await tool('request.prepare', { ref, site: 'google', idempotency_key: 'ask-' + ref }, { consent: crypto.randomUUID(), ...overrides }))
  const pending = result => result._meta['com.runeditrun/approval'] ?? result._meta['com.runeditrun/error'].approval
  const waiting = async (ref, overrides) => {
    const approval = pending(await ask(ref, overrides))
    const path = '/agents/api/approvals/' + approval.id
    const shown = (await (await send(path, undefined, { cookie })).json()).approval
    const yes = async () => {
      const body = await (await send(path + '/approve', { revision: shown.revision, summary_sha256: shown.summary_sha256 }, { cookie })).json()
      return body.approval ? body.approval.state : body.code
    }
    return { ...approval, yes }
  }
  const prepared = ref => sql.prepare('SELECT count(*) AS n FROM doorplate_requests r JOIN doorplate_jobs j ON j.id=r.job_id WHERE j.ref=?').get(ref).n
  const key = { jti: crypto.randomUUID(), exp: Math.floor(Date.now() / 1000) + 300 }
  const month = await waiting('A'), late = await waiting('B'), forbidden = await waiting('C'), retired = await waiting('D', key)
  assert.equal(Date.parse(month.expires_at), Date.now() + 30 * DAY)

  // The owner's sign-in lasts a week; this is the same person answering on a later day.
  sql.prepare('UPDATE oa_sessions SET expires_at=expires_at+?').run(60 * DAY)
  t.mock.timers.tick(DAY)
  const iat = Math.floor(Date.now() / 1000), { signer } = context
  const revocation = await signJws(signer.privateKey, signer.kid, 'rer-agent-access-revocation+jwt', { iss: signer.issuer, aud: origin,
    installation_id: signer.installationId, business: context.business, token_id: key.jti, token_exp: key.exp, iat, exp: iat + 120 })
  assert.equal((await send('/api/rer/agent-access/revoke', { revocation })).status, 200)
  t.mock.timers.tick(28 * DAY)
  await adopt(held)
  assert.equal(pending(await ask('A')).id, month.id)
  // Two yeses at once: one runs it, the other finds it running, done or just decided. A later yes changes nothing.
  const both = await Promise.all([month.yes(), month.yes()])
  assert.ok(both.includes('executed'), both.join())
  for (const state of both) assert.match(state, /^(executed|executing|approval_conflict)$/)
  assert.equal(await month.yes(), 'executed')
  const receipt = (await ask('A'))._meta['com.runeditrun/receipt']
  assert.equal(receipt.approval_id, month.id)
  assert.deepEqual((await ask('A'))._meta['com.runeditrun/receipt'], receipt)
  assert.equal(prepared('A'), 1)
  assert.equal(await retired.yes(), 'refused')

  const blocked = autonomousPolicy()
  blocked.rules.push({ id: 'contact', class: 'sensitive', do: 'blocked' })
  await adopt(blocked)
  assert.equal(await forbidden.yes(), 'refused')
  t.mock.timers.tick(2 * DAY)
  cookie = await open()
  await adopt(held)
  assert.equal(await late.yes(), 'approval_expired')
  assert.equal(code(await ask('B')), 'approval_expired')
  assert.deepEqual(['B', 'C', 'D'].map(prepared), [0, 0, 0])
})
