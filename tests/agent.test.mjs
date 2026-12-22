import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { test } from 'node:test'
import { autonomousPolicy } from './agent-signing.mjs'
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
  ['person.erase', { email: 'someone@example.invalid' }, ['destructive', 'sensitive']],
].map(([name, args, classes, id = name]) => ({ id, tool: 'doorplate.' + name, args, expect: classes.map(risk => ({ class: risk })) }))

test('the committed agent surface is the one the tools declare', () => {
  const surface = agentSurface({ witness: { tool: 'doorplate.workspace.read', args: {} }, journey })
  if (process.env.WRITE_SURFACE) writeFileSync('agent-surface.json', JSON.stringify(surface, null, 2) + '\n')
  assert.deepEqual(JSON.parse(readFileSync(new URL('../agent-surface.json', import.meta.url))), JSON.parse(JSON.stringify(surface)))
})

test('roles, scopes, Pause, policy, approval and Stop hold for every call', async t => {
  const { adopt, tool, call, send, cookie, sql } = await installation(t)
  await adopt(autonomousPolicy())
  const { tools } = await call('tools/list')
  assert.equal(tools.length, 28)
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
  await send('/agents/api/pause', { paused: false }, { cookie })
  const policy = autonomousPolicy()
  policy.rules.push({ id: 'no-contacts', class: 'sensitive', do: 'blocked' })
  await adopt(policy)
  assert.equal(code(await tool('job.record', { ref: 'J-1', finished_on: '2026-03-01', idempotency_key: 'job' })), 'policy_blocked')
  assert.equal(sql.prepare('SELECT count(*) AS n FROM doorplate_jobs').get().n, 0)
  sql.exec('UPDATE bs_settings SET stopped=1')
  assert.equal((await tool('workspace.read')).status, 401)
  assert.ok(origin)
})
