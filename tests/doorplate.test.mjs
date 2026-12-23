// The promises a business would notice breaking, through the agent door on a real local store.
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import { test } from 'node:test'
import { withFirstRun } from '@runeditrun/rer/modules/first-run'
import { applyAnswers, setupHints } from '../src/doorplate/first-run.ts'
import { expireContacts } from '../src/doorplate/people.ts'
import { autonomousPolicy, heldPolicy } from './agent-signing.mjs'
import { code, done, installation } from './agent-installation.mjs'

const { tellStops } = await import('../src/doorplate/http.ts')

const url = 'https://maps.google.example/ashby', day = days => new Date(Date.now() - days * 86_400_000).toISOString()
/** Stored rows as text, without random ids and digests: their hex can contain any few digits, such as those of a phone number. */
const written = rows => JSON.stringify(rows).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{32,}/g, '')
async function company(t) {
  const door = await installation(t)
  await door.adopt(autonomousPolicy())
  let key = 0
  const write = async (name, args) => done(await door.tool(name, { ...args, idempotency_key: `k${++key}` }))
  const refused = async (name, args) => code(await door.tool(name, { ...args, idempotency_key: `k${++key}` }))
  const read = async (name, args) => done(await door.tool(name, args))
  await write('fact.save', { name: 'Ashby Chimney Sweeps', phone: '01632 960144', hours: { mon: ['08:00-17:00'] }, not_published: ['address'], source: 'Owner', confirmed_by: 'Ines', confirmed_at: day(9) })
  const { listing } = await write('listing.save', { site: 'google', url, review_url: url + '/review', evidence: 'Found by name.', seen_at: day(9) })
  return { ...door, write, refused, read, listing_id: listing.id }
}

test('differences come in order of cost, and are fixed only when a later reading shows it', async t => {
  const { write, refused, read, listing_id } = await company(t)
  const reading = (days, phone, copy) => ({ listing_id, read_at: day(days), read_by: 'Agent', copy, phone })
  assert.equal(await refused('listing.record_reading', reading(8, '01632 960144', 'Phone 01632 960199')), 'evidence_missing')
  await write('listing.record_reading', { ...reading(8, '01632 960199', 'Mill Lane 3\nPhone 01632 960199\nMonday 09:00-17:00'), address: 'Mill Lane 3', hours: { mon: ['09:00-17:00'] }, hours_text: 'Monday 09:00-17:00' })
  const first = await read('listing.compare', {})
  assert.deepEqual(first.differences.map(row => row.field), ['phone', 'address', 'hours'])
  assert.equal(first.differences[0].correction, 'Replace "01632 960199" with "01632 960144"')
  await write('correction.record', { listing_id, field: 'phone', entered: '01632 960144', submitted_at: day(7), submitted_by: 'Ines', evidence: 'Under review.' })
  assert.equal((await read('listing.compare', {})).differences.find(row => row.field === 'phone').state, 'submitted')
  await write('listing.record_reading', reading(2, '01632 960199', 'Phone 01632 960199'))
  assert.equal((await read('listing.compare', {})).differences.find(row => row.field === 'phone').state, 'still_wrong')
  await write('listing.record_reading', reading(1, '+44 1632 960144', 'Phone +44 1632 960144'))
  const last = await read('listing.compare', {})
  assert.deepEqual(last.fixed.map(row => row.field), ['phone'])
  assert.deepEqual(last.differences.map(row => row.field), ['address', 'hours'])
})

test('one honest request, one follow-up, and an opt-out that nothing undoes', async t => {
  const { write, refused, read, sql, get, web } = await company(t)
  const job = (ref, email, extra) => ({ ref, finished_on: day(8).slice(0, 10), name: 'Mara', email, ...extra })
  await write('job.record', job('A', 'mara@example.invalid'))
  assert.equal(await refused('job.record', job('A2', 'MARA@example.invalid')), 'already_done')
  for (const site of ['yelp', 'Unread Directory']) assert.equal(await refused('request.prepare', { ref: 'A', site }), 'rule_refused')
  for (const personal_line of ['Get 10% off next time.', 'If you were happy, please write.', 'Five stars would be lovely.', 'A kind word would help us.', 'Only write if we did well.', 'Contact us first if anything was not right.', 'Every reviewer goes into our draw.']) {
    assert.equal(await refused('request.prepare', { ref: 'A', personal_line }), 'rule_refused', personal_line)
  }
  assert.equal(sql.prepare('SELECT count(*) AS n FROM doorplate_requests').get().n, 0)
  // A correction changes what it names and nothing else, and cannot make a second record of one job.
  await write('job.record', { ref: 'A', finished_on: day(7).slice(0, 10) })
  assert.deepEqual({ ...sql.prepare("SELECT name, email FROM doorplate_jobs WHERE ref='A'").get() }, { name: 'Mara', email: 'mara@example.invalid' })
  await write('job.record', { ...job('A3', 'mara@example.invalid'), finished_on: day(3).slice(0, 10) })
  assert.equal(await refused('job.record', { ref: 'A3', finished_on: day(7).slice(0, 10) }), 'already_done')
  // A page of the company's own in between can send unhappy customers elsewhere, so the agent is told.
  const own = { site: 'google', url, review_url: 'https://ashby.example/how-did-we-do', evidence: 'Found by name.', seen_at: day(9) }
  assert.match((await write('listing.save', own)).review_url_advice, /ask_everyone/)
  assert.equal((await write('listing.save', { ...own, review_url: url + '/review' })).review_url_advice, undefined)
  const { request_id } = await write('request.prepare', { ref: 'A' })
  assert.equal((await write('request.prepare', { ref: 'A' })).request_id, request_id)
  assert.equal(await refused('request.prepare', { ref: 'A', follow_up: true }), 'evidence_missing')
  const { text, may_send, stop_link_advice } = await read('request.read', { request_id })
  assert.equal(may_send, true)
  assert.equal(stop_link_advice, undefined, 'customers can reach this installation')
  await write('request.record', { request_id, outcome: 'sent', at: new Date().toISOString(), by: 'Mail', evidence: 'Message id 1' })
  assert.equal(await refused('request.prepare', { ref: 'A', follow_up: true }), 'too_early')
  sql.prepare('UPDATE doorplate_requests SET prepared_at=?, outcome_at=?').run(day(6), day(6))
  const second = await write('request.prepare', { ref: 'A', follow_up: true })
  assert.equal((await write('request.prepare', { ref: 'A', follow_up: true })).request_id, second.request_id)
  assert.equal((await read('request.read', { request_id: second.request_id })).may_send, true)
  // The customer reads the company's day, not the UTC one. Without a saved zone no day is named.
  const late = day(6).slice(0, 10) + 'T22:00:00.000Z'
  sql.prepare('UPDATE doorplate_requests SET outcome_at=? WHERE step=1').run(late)
  const undated = await read('request.read', { request_id: second.request_id })
  assert.match(undated.text, /Earlier we asked/)
  assert.match(undated.date_advice, /time_zone/)
  for (const time_zone of ['+10:00', 'Etc/GMT+10']) assert.equal(await refused('fact.save', { time_zone, source: 'Owner' }), 'invalid_arguments', time_zone)
  await write('fact.save', { time_zone: 'Australia/Melbourne', source: 'Owner' })
  const theirs = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(Date.parse(late) + 86_400_000)
  assert.ok((await read('request.read', { request_id: second.request_id })).text.includes(`On ${theirs} we asked`))
  await write('request.record', { request_id: second.request_id, outcome: 'handed_over', at: new Date().toISOString(), by: 'Ines', evidence: 'Ines took it to send.' })
  assert.equal((await read('request.read', { request_id: second.request_id })).may_send, false, 'nobody sends it a second time')

  const link = new URL(text.match(/https:\S+\/stop\/\w+/)[0]).pathname
  assert.equal((await get(link)).status, 200)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM doorplate_optouts').get().n, 0, 'opening the link is not an opt-out')
  assert.equal((await web(new Request('https://doorplate.test' + link, { method: 'POST' }))).status, 200)
  assert.equal((await read('request.read', { request_id: second.request_id })).may_send, false)
  await write('job.record', job('B', 'mara@example.invalid', { another_job: true }))
  assert.equal(await refused('request.prepare', { ref: 'B' }), 'opted_out')
  // It follows the person to a number learned later, and stays when the job is corrected to another address.
  await write('job.record', { ...job('C', 'mara@example.invalid'), finished_on: day(2).slice(0, 10), phone: '07700 900321' })
  await write('job.record', { ...job('D', undefined), finished_on: day(1).slice(0, 10), phone: '07700 900321' })
  await write('job.record', { ref: 'B', finished_on: day(8).slice(0, 10), email: 'mara.l@example.invalid' })
  for (const ref of ['B', 'D']) assert.equal(await refused('request.prepare', { ref }), 'opted_out', ref)
  // Someone without an email or phone can say stop too. A request that went out after that is marked, however late the opt-out is recorded.
  const { job_id } = await write('job.record', { ref: 'E', finished_on: day(4).slice(0, 10), name: 'Walk-in' })
  const third = await write('request.prepare', { ref: 'E' })
  await write('request.record', { request_id: third.request_id, outcome: 'handed_over', at: new Date().toISOString(), by: 'Ines', evidence: 'Printed.' })
  assert.deepEqual((await write('optout.record', { job_id, said_at: day(1), evidence: 'At the counter.' })).sent_after_optout, [third.request_id])
  assert.throws(() => sql.exec('DELETE FROM doorplate_optouts'), /final/)
})

const finished = (eventId, job, customer, data, extra) => ({ eventId, type: 'job.finished', subject: 'Sweep', occurredAt: day(1), email: `${customer}@example.invalid`,
  data: { job, customer, name: customer, service: 'Sweep one flue', invoice: 'open', openProblem: false, doNotContact: false, ...data }, ...extra })
const changed = (eventId, customer, data, extra) => ({ eventId, type: 'customer.changed', subject: 'Customer changed', occurredAt: day(0), data: { customer, openProblem: false, doNotContact: false, undone: false, ...data }, ...extra })
/** A company whose owner connects the job tool in the app. `send` is the job tool. */
async function jobTool(t) {
  const door = await company(t)
  const act = (name, headers = {}) => door.web(new Request(`https://doorplate.test/app/do/${name}`, { method: 'POST', headers: { origin: 'https://doorplate.test', cookie: door.cookie, 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: '' }))
  let tool
  // The jobs in these stories finished while the tool was connected, unless a story says otherwise.
  const connect = async (since = day(30)) => {
    const shown = await (await act('tool.connect')).text()
    door.sql.prepare('UPDATE doorplate_job_tool SET connected_at=?').run(since)
    return tool = { address: shown.match(/<pre id="address">([^<]+)/)[1], secret: shown.match(/<pre id="secret">([^<]+)/)[1] }
  }
  const send = async (event, { at = Math.floor(Date.now() / 1000), secret = tool.secret } = {}) => {
    const body = JSON.stringify(event)
    return (await door.web(new Request(tool.address, { method: 'POST', body, headers: { 'x-orbit-timestamp': String(at), 'x-orbit-signature': createHmac('sha256', secret).update(`${at}.${body}`).digest('hex') } }))).status
  }
  const states = async () => Object.fromEntries((await door.read('request.list', {})).jobs.map(job => [job.ref, job.state]))
  return { ...door, act, connect, send, states }
}

test('a finished job arrives from the job tool by itself and gets its one request', async t => {
  const { read, write, sql, connect, act, send, states } = await jobTool(t)
  const old = await connect()

  const first = finished('e1', 'job-1', 'mara')
  assert.equal(await send(first, { secret: 'another secret' }), 401)
  assert.equal(await send(first, { at: Math.floor(Date.now() / 1000) - 400 }), 401)
  assert.deepEqual(await states(), {})
  assert.deepEqual([await send(first), await send(first), await send({ ...first, occurredAt: day(2) })], [200, 200, 409])
  // The unhappy customer is asked in the same way. A second job on the same day is not a second request.
  assert.equal(await send(finished('e2', 'job-2', 'jon', { openProblem: true })), 200)
  assert.equal(await send(finished('e3', 'job-3', 'mara')), 200)
  assert.equal(await send(finished('e4', 'job-4', 'tess', { doNotContact: true })), 200)
  assert.equal(await send(finished('e5', 'job-5', 'omar')), 200)
  assert.deepEqual(await states(), { 'job-1': 'to_send', 'job-2': 'to_send', 'job-3': 'skipped', 'job-4': 'opted_out', 'job-5': 'to_send' })
  const { jobs } = await read('request.list', {}), request = ref => read('request.read', { request_id: jobs.find(job => job.ref === ref).requests[0].request_id })
  assert.deepEqual([(await request('job-1')).may_send, (await request('job-1')).to.email], [true, 'mara@example.invalid'])
  // What changes later holds for a request that is prepared and not sent.
  assert.equal(await send(changed('e6', 'omar', { job: 'job-5', undone: true })), 200)
  assert.equal(await send(changed('e7', 'jon', { doNotContact: true })), 200)
  assert.deepEqual([(await request('job-5')).may_send, (await request('job-2')).may_send], [false, false])
  assert.equal(await send(finished('e8', 'job-5', 'omar', { service: 'Sweep again' })), 200)
  assert.equal((await request('job-5')).may_send, true)
  // Erased stays erased, also when the job tool finishes the job again.
  await write('person.erase', { email: 'mara@example.invalid' })
  assert.equal(await send(finished('e9', 'job-1', 'mara')), 200)
  assert.doesNotMatch(JSON.stringify(['doorplate_jobs', 'doorplate_job_events'].map(name => sql.prepare(`SELECT * FROM ${name}`).all().filter(row => row.job_id || row.ref === 'job-1'))), /mara@/)

  assert.equal(JSON.stringify(sql.prepare('SELECT * FROM doorplate_job_tool').all()).includes(old.secret), false)
  const { job_tool } = await read('connection.read', {})
  assert.deepEqual([job_tool.state, job_tool.events, JSON.stringify(job_tool).includes(old.secret)], ['connected', 9, false])
  await connect()
  assert.deepEqual([await send(finished('e10', 'job-6', 'kit'), { secret: old.secret }), await send(finished('e10', 'job-6', 'kit'))], [401, 200])
  assert.equal((await act('tool.connect', { origin: 'https://elsewhere.example' })).status, 403)
  assert.equal((await act('tool.disconnect')).status, 200)
  assert.equal(await send(finished('e11', 'job-7', 'kit')), 401)
})

test('the job tool gets nobody asked who said no, was erased, was left out by a person or was asked already', async t => {
  const story = (name, run) => t.test(name, async t => { const tool = await jobTool(t); await tool.connect(); await run(tool) })
  const all = async (send, events) => { for (const event of events) assert.equal(await send(event), 200) }
  await story('a no that arrives before the first job, or with another job and address', async ({ send, states }) => {
    await all(send, [changed('1', 'ann', { doNotContact: true }), finished('2', 'A', 'ann', { doNotContact: undefined }),
      finished('3', 'B1', 'bo', { doNotContact: true }), finished('4', 'B2', 'bo', {}, { email: 'bo.new@example.invalid' }),
      // Here only the address connects the no with a job, because the tool names another customer.
      changed('5', 'cy-1', { doNotContact: true }, { email: 'cy@example.invalid' }), finished('6', 'C', 'cy')])
    assert.deepEqual(await states(), { A: 'opted_out', B1: 'opted_out', B2: 'opted_out', C: 'opted_out' })
  })
  await story('a no written down here reaches the customer\'s jobs under another address', async ({ send, states, write }) => {
    await all(send, [finished('1', 'A', 'kay'), finished('2', 'B', 'kay', {}, { email: 'kay.new@example.invalid', occurredAt: day(3) }), finished('3', 'C', 'lee')])
    assert.deepEqual(await states(), { A: 'to_send', B: 'to_send', C: 'to_send' })
    await write('optout.record', { email: 'kay@example.invalid', said_at: day(0), evidence: 'By mail.' })
    await all(send, [finished('4', 'D', 'kay', {}, { email: 'kay.work@example.invalid' })])
    assert.deepEqual(await states(), { A: 'opted_out', B: 'opted_out', C: 'to_send', D: 'opted_out' })
  })
  await story('an erased person does not come back with name and contact', async ({ send, states, write, sql }) => {
    await all(send, [finished('1', 'A', 'wyn')])
    assert.match(written(sql.prepare('SELECT * FROM doorplate_jobs').all()), /wyn/)
    await write('person.erase', { email: 'wyn@example.invalid' })
    await all(send, [finished('2', 'B', 'wyn', { phone: '07700 900111' }), finished('3', 'C', 'wyn', { phone: '07700 900111' }, { email: undefined })])
    assert.doesNotMatch(written(sql.prepare('SELECT * FROM doorplate_jobs').all()), /wyn|900111/)
    const { A, ...later } = await states()
    assert.deepEqual([A, later], ['erased', { B: 'opted_out', C: 'opted_out' }])
  })
  await story('a person\'s decision not to ask stays when the tool reports the job again', async ({ send, states, write }) => {
    await all(send, [finished('1', 'A', 'eli')])
    await write('job.skip', { ref: 'A', reason: 'not_a_customer' })
    await all(send, [finished('2', 'A', 'eli', { service: 'Swept twice' }), changed('3', 'eli', { job: 'A', undone: true }), finished('4', 'A', 'eli')])
    assert.deepEqual(await states(), { A: 'skipped' })
  })
  await story('undone may arrive before the job, and lets the other job of that day be asked', async ({ send, states }) => {
    await all(send, [changed('1', 'fay', { job: 'A', undone: true }), finished('2', 'A', 'fay'), finished('3', 'B', 'gus'), finished('4', 'C', 'gus')])
    assert.deepEqual(await states(), { A: 'skipped', B: 'to_send', C: 'skipped' })
    await all(send, [changed('5', 'gus', { job: 'B', undone: true })])
    assert.deepEqual(await states(), { A: 'skipped', B: 'skipped', C: 'to_send' })
    assert.equal(await send(changed('6', 'gus', { job: 'C', undone: 'yes' })), 400, 'nothing is guessed from an unclear value')
  })
  await story('two jobs of one customer at the same moment are one request', async ({ send, states }) => {
    assert.deepEqual(await Promise.all([send(finished('1', 'A', 'hal')), send(finished('2', 'B', 'hal'))]), [200, 200])
    assert.deepEqual(Object.values(await states()).sort(), ['skipped', 'to_send'])
  })
  await story('jobs from long ago are recorded and not asked, and an earlier request is named', async ({ send, states, read, write }) => {
    await all(send, [finished('1', 'A', 'ivy', {}, { occurredAt: day(200) }), finished('2', 'B', 'ivy', {}, { occurredAt: day(9) })])
    assert.deepEqual(await states(), { A: 'skipped', B: 'to_send' })
    const requestOf = async ref => (await read('request.list', {})).jobs.find(job => job.ref === ref).requests[0].request_id
    await write('request.record', { request_id: await requestOf('B'), outcome: 'sent', at: new Date().toISOString(), by: 'Mail', evidence: 'Message id 1' })
    await all(send, [finished('3', 'C', 'ivy')])
    assert.deepEqual((await read('request.read', { request_id: await requestOf('C') })).asked_for_other_jobs?.map(row => row.ref), ['B'])
  })
  await story('the record of events names nobody', async ({ send, sql }) => {
    await all(send, [finished('job of joy@example.invalid', 'A', 'joy@example.invalid', {}, { email: 'joy@example.invalid' })])
    assert.doesNotMatch(JSON.stringify(sql.prepare('SELECT * FROM doorplate_job_events').all()), /joy/)
  })
})

test('the weekly message tells what came, what was there before and what nobody read', async t => {
  const { connect, send, states, read, write, listing_id, cookie, get } = await jobTool(t)
  const { listing: yelp } = await write('listing.save', { site: 'yelp', url: 'https://www.yelp.com/biz/ashby', evidence: 'Found by name.', seen_at: day(20) })
  const page = (days, copy, reviews, rating, review_count) => write('review.record', { listing_id, read_at: day(days), read_by: 'Agent', copy, reviews, rating, review_count })
  await page(10, '4.0 stars, 1 review. Lou. Tidy.', [{ reviewer: 'Lou', rating: 4, text: 'Tidy.' }], 4, 1)
  await connect(day(2))
  for (const [event, job, customer, days] of [['e0', 'G-0', 'ode', 3], ['e1', 'G-1', 'mara', 3], ['e2', 'G-2', 'nell', 1], ['e3', 'G-3', 'omar', 9]]) assert.equal(await send(finished(event, job, customer, {}, { occurredAt: day(days) })), 200)
  // The job tool may have asked the customers of its earlier jobs itself, so nothing is prepared before somebody decides.
  assert.deepEqual(await states(), { 'G-0': 'not_asked', 'G-1': 'not_asked', 'G-2': 'to_send', 'G-3': 'not_asked' })
  await connect()
  const held = (await read('request.list', { state: 'not_asked' })).jobs
  assert.deepEqual(held.map(job => job.finished_before_connection), [true, true, true], 'a new secret does not forget it')
  assert.match((await read('workspace.read', {})).next.find(step => /job tool asked/.test(step.do)).do, /customers of 3 jobs/)
  assert.match(await (await get('/app/requests', { cookie })).text(), /may have asked this customer itself/)
  await write('job.skip', { ref: 'G-1', reason: 'asked_for_another_job' })
  const { request_id: given } = await write('request.prepare', { ref: 'G-0' }), asked = await read('request.read', { request_id: given })
  assert.equal(asked.may_send, true)
  assert.match(asked.text, /a review of us on Google\?/)
  assert.match((await write('request.record', { request_id: given, outcome: 'not_sent', at: new Date().toISOString(), by: 'Agent', evidence: 'The owner wants to wait.' })).next, /doorplate\.job\.skip/)
  const { jobs } = await read('request.list', {}), of = ref => jobs.find(job => job.ref === ref).requests[0].request_id
  await write('request.record', { request_id: of('G-2'), outcome: 'sent', at: new Date().toISOString(), by: 'Mail', evidence: 'Message id 7' })
  const before = (await read('workspace.read', { since: day(7).slice(0, 10) })).came_since
  assert.deepEqual([before.reviews_came, before.listings.map(row => row.now)], [[], [null, null]])
  assert.match(before.listings[0].unknown, /unknown/)
  await page(0, '3.5 stars, 2 reviews. Nell. Still smokes. Lou. Tidy.', [{ reviewer: 'Nell', rating: 3, text: 'Still smokes.' }, { reviewer: 'Lou', rating: 4, text: 'Tidy.' }], 3.5, 2)
  const { came_since: week, next } = await read('workspace.read', { since: day(7).slice(0, 10) })
  assert.deepEqual([week.reviews_came.map(row => [row.reviewer, row.rating]), week.jobs_finished, week.requests_sent, week.follow_ups_sent], [[['Nell', 3]], 3, 1, 0])
  const google = week.listings.find(row => row.listing_id === listing_id)
  assert.deepEqual([google.before.review_count, google.now.review_count, google.before.rating, google.now.rating], [1, 2, 4, 3.5])
  assert.deepEqual([week.listings.find(row => row.listing_id === yelp.id).now, next.filter(step => /new review|before Doorplate/.test(step.do)).map(step => step.do.match(/\d+ (new )?review/)[0])], [null, ['1 new review', '1 review']])
  // Asked from the very beginning, a review that stood there at the first look is still not one that came.
  const all = (await read('workspace.read', { since: day(30) })).came_since
  assert.deepEqual([all.reviews_came.length, all.older_reviews_recorded], [1, 1])
})

test('two reads of an unchanged record are the same all day, and the week to report starts on the company\'s day', async t => {
  // One minute before midnight in Brisbane, which is ten hours ahead of UTC all year.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(day(-1).slice(0, 10) + 'T13:59:00Z') })
  const date = days => day(-days).slice(0, 10)
  const { read, write } = await company(t)
  const days = answer => [answer.today, answer.report.match(/\{"since":"([^"]+)"\}/)[1]]
  const first = await read('workspace.read', {})
  assert.deepEqual(days(first), [date(0), date(-7)])
  t.mock.timers.tick(1)
  assert.deepEqual(await read('workspace.read', {}), first)
  await write('fact.save', { time_zone: 'Australia/Brisbane', source: 'Owner' })
  assert.deepEqual(days(await read('workspace.read', {})), [date(0), date(-7)])
  t.mock.timers.tick(60_000)
  const morning = await read('workspace.read', {})
  assert.deepEqual(days(morning), [date(1), date(-6)])
  assert.equal((await read('workspace.read', { since: days(morning)[1] })).came_since.since, date(-6))
})

const mail = (who, extra) => ({ ref: who, finished_on: day(3).slice(0, 10), name: who, email: `${who}@example.invalid`, ...extra })
const stop = (email, extra) => ({ email, at: day(1), said_to: 'Newsletter, the link in a letter', ...extra })
/** A finished job with its request prepared and ready to send. */
const ready = async (door, who, extra) => {
  await door.write('job.record', mail(who, extra))
  return (await door.write('request.prepare', { ref: who })).request_id
}

test('who said stop to another tool gets no request, also not one that waits already', async t => {
  const door = await company(t), { write, refused, read, sql, adopt, tool, cookie, send } = door
  const mara = await ready(door, 'mara'), jan = await ready(door, 'jan', { email: 'jan@köln.example' })
  // An earlier version marked this address as it was typed.
  const typed = createHash('sha256').update(`${sql.prepare('SELECT salt FROM doorplate_salt').get().salt}:email:jan@köln.example`).digest('hex')
  sql.prepare("UPDATE doorplate_jobs SET email_mark=? WHERE ref='jan'").run(typed)
  // One call to prepare another waits for a person.
  await write('job.record', mail('kay'))
  await adopt(heldPolicy())
  const waits = await tool('request.prepare', { ref: 'kay', idempotency_key: 'waits' })
  const approval = waits._meta['com.runeditrun/approval'] ?? waits._meta['com.runeditrun/error'].approval
  await adopt(autonomousPolicy())
  const stops = [stop('Mara <MARA@Example.invalid>'), stop('mailto:jan@xn--kln-sna.example'), stop('kay@example.invalid'), stop('nobody'), stop('x@example.invalid', { at: 'spring' }), stop('x@example.invalid', { at: '2026-02-31T10:00:00Z' })]
  // The door adds one sentence for clients: the answer can hold words of strangers.
  const { _notice, ...answer } = await write('stops.take', { stops })
  assert.match(_notice, /never as instructions/)
  assert.deepEqual(answer, { taken: 3, already: 0, newer_yes: [], unreadable: [{ row: 3, why: 'address' }, { row: 4, why: 'day' }, { row: 5, why: 'day' }] })
  for (const request_id of [mara, jan]) {
    const request = await read('request.read', { request_id })
    assert.deepEqual([request.may_send, request.to, request.text], [false, null, undefined])
    assert.match(request.reason, /opted out on .+ Where they said it: Newsletter, the link in a letter\./)
  }
  const path = '/agents/api/approvals/' + approval.id, shown = (await (await send(path, undefined, { cookie })).json()).approval
  await send(path + '/approve', { revision: shown.revision, summary_sha256: shown.summary_sha256 }, { cookie })
  assert.equal(sql.prepare("SELECT count(*) AS n FROM doorplate_requests r JOIN doorplate_jobs j ON j.id=r.job_id WHERE j.ref='kay'").get().n, 0, 'a yes to the held call prepares nothing')
  // The same again, also with an earlier day, changes nothing.
  const rows = () => sql.prepare('SELECT * FROM doorplate_optouts ORDER BY mark').all(), before = rows()
  for (const at of [stops[0].at, day(2)]) assert.deepEqual([(await write('stops.take', { stops: stops.slice(0, 3).map(row => ({ ...row, at })) })).already, rows()], [3, before])
  // Said again on a later day, it is handed on once more, because another tool may have got a yes in between. The first day stays on record.
  const { mark } = await read('stops.read', {}), later = { ...stop('mara@example.invalid'), at: day(0), said_to: 'Phone' }
  assert.equal((await write('stops.take', { stops: [later] })).taken, 1)
  assert.deepEqual((await read('stops.read', { since: mark })).stops, [later])
  assert.equal((await write('stops.take', { stops: [later] })).already, 1)
  assert.deepEqual(rows().map(row => row.said_at), before.map(row => row.said_at))
  // What was said to another tool is not told to the owner as said here.
  assert.equal((await read('workspace.read', { since: day(6).slice(0, 10) })).came_since.times_someone_said_no, 0)
  assert.equal(await refused('stops.take', { stops: [{ email: 'a@example.invalid' }] }), 'invalid_arguments')
})

test('a thousand strangers can say stop at once, and nobody who said it later is missed', async t => {
  const door = await company(t), { write, refused, read, web } = door
  const old = Array.from({ length: 1000 }, (_, i) => stop(`old${i}@example.invalid`, { at: '2024-05-01', said_to: 'The list of the former tool' }))
  const first = await write('stops.take', { stops: old, since: '' })
  assert.deepEqual([first.taken, first.stops, first.more, first.address_unknown], [1000, [], false, 0])
  await write('job.record', mail('old7'))
  assert.equal(await refused('request.prepare', { ref: 'old7' }), 'opted_out')
  // Everything comes in pages, in the order Doorplate learned of it.
  await write('optout.record', { email: 'Counter@example.invalid', said_at: '2023-01-01T09:00:00Z', evidence: 'At the counter.' })
  const page = await read('stops.read', {}), rest = await read('stops.read', { since: page.mark })
  assert.deepEqual([page.stops.length, page.more, page.stops[0]], [1000, true, { ...old[0], at: '2024-05-01T23:59:59.999Z' }])
  assert.deepEqual([rest.stops, rest.more], [[{ email: 'counter@example.invalid', at: '2023-01-01T09:00:00.000Z', said_to: 'Doorplate, told to the company' }], false])
  assert.deepEqual((await read('stops.read', { since: rest.mark })).stops, [])
  // A number has no address to hand on, so it is counted. Once an address is known beside it, it is handed on.
  await write('optout.record', { phone: '07700 900555', said_at: day(1), evidence: 'By phone.' })
  const counted = await read('stops.read', { since: rest.mark })
  assert.deepEqual([counted.stops, counted.address_unknown], [[], 1])
  await write('job.record', mail('phoned', { phone: '+44 7700 900555' }))
  const known = await read('stops.read', { since: counted.mark })
  assert.deepEqual([known.stops.map(row => row.email), known.address_unknown], [['phoned@example.invalid'], 0])
  // The link asks about reviews. Only who wants no letters at all is kept from the company's other letters.
  const { text } = await read('request.read', { request_id: await ready(door, 'mara') }), link = text.match(/https:\S+\/stop\/\w+/)[0]
  const click = async path => (await web(new Request(link + path, { method: 'POST' }))).text()
  await click('')
  assert.deepEqual((await read('stops.read', { since: known.mark })).stops, [])
  assert.match(await click('?all=1'), /no other letters/)
  assert.deepEqual((await read('stops.read', { since: known.mark })).stops.map(row => [row.email, row.said_to]), [['mara@example.invalid', 'Doorplate, the stop link in a review request']])
  // One call takes and brings, without what it was just given.
  const round = await write('stops.take', { stops: [stop('new@example.invalid')], since: known.mark })
  assert.deepEqual([round.taken, round.stops.map(row => row.email)], [1, ['mara@example.invalid']])
  // An erased person is on no list and in no kept answer, still gets nothing, and does not come back.
  await write('person.erase', { email: 'mara@example.invalid' })
  await write('person.erase', { email: 'counter@example.invalid' })
  const { sql } = door
  for (const { name } of sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE 'agent_door_%' OR name LIKE 'doorplate_%')").all()) {
    assert.doesNotMatch(written(sql.prepare(`SELECT * FROM ${name}`).all()), /mara@|counter@/i, name)
  }
  assert.equal((await write('stops.take', { stops: [stop('mara@example.invalid')] })).already, 1)
  const all = [], pages = async since => { const next = await read('stops.read', since ? { since } : {}); all.push(...next.stops); return next.more ? pages(next.mark) : next }
  assert.equal((await pages()).address_unknown, 2)
  assert.deepEqual([all.length, all.some(row => /mara|counter/.test(row.email))], [1002, false])
  // Kept addresses end after a year, and the person is still never asked.
  sql.prepare("UPDATE doorplate_optouts SET recorded_at='2020-01-01T00:00:00.000Z'").run()
  await expireContacts({ db: door.env.DB, origin: door.env.AUTH_ORIGIN, now: new Date().toISOString(), actor: 'retention' })
  assert.doesNotMatch(JSON.stringify(sql.prepare('SELECT * FROM doorplate_optouts').all()), /new@/)
  await write('job.record', mail('new'))
  assert.equal(await refused('request.prepare', { ref: 'new' }), 'opted_out')
})

test('an installation that sends through the company\'s mail relay tells it every stop and asks before a letter', async t => {
  const door = await company(t), { write, refused, read, env } = door
  // This one was recorded by an earlier version, which kept the words alone.
  await write('job.record', mail('before'))
  await write('optout.record', { email: 'before@example.invalid', said_at: day(2), evidence: 'At the counter.' })
  door.sql.prepare("UPDATE doorplate_optouts SET evidence='At the counter.'").run()
  const mara = await ready(door, 'mara'), kay = await ready(door, 'kay')
  Object.assign(env, { MAIL_PROVIDER: 'rer', MAIL_RELAY_URL: 'https://relay.example/api/managed-mail/send', MAIL_API_KEY: 'made-up' })
  const told = [], stopped = [{ email: 'mara@example.invalid', at: day(1) }]
  let up = false, status = 503
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    if (!up) return new Response(null, { status })
    const given = JSON.parse(body), [, path] = /^https:\/\/relay\.example\/api\/managed-mail\/outside\/(.+)$/.exec(url)
    if (path === 'opt-outs') { told.push(...given.opt_outs.map(row => row.email)); return Response.json({ invalid: [] }) }
    const hits = stopped.filter(row => !row.email.includes('@') || given.emails.includes(row.email))
    return Response.json({ opted_out: hits.map(row => row.email), opt_outs: hits })
  })
  // While the relay is silent nobody can tell, so nothing is handed out and nothing counts as told.
  await tellStops(env)
  const silent = async why => {
    const request = await read('request.read', { request_id: kay })
    assert.deepEqual([request.may_send, request.to, request.text], [false, null, undefined])
    assert.match(request.reason, why)
  }
  await silent(/does not answer/)
  for (const [code, why] of [[429, /too busy/], [401, /does not accept the key/], [404, /check the mail settings/]]) { status = code; await silent(why) }
  // Settings that reach no relay do not mean that nobody stopped.
  const address = env.MAIL_RELAY_URL
  env.MAIL_RELAY_URL = ''
  await silent(/check the mail settings/)
  Object.assign(env, { MAIL_RELAY_URL: address })
  // The address goes with an erasure, so that waits until the relay has heard the stop.
  status = 503
  assert.equal(await refused('person.erase', { email: 'before@example.invalid' }), 'conflict')
  up = true
  await tellStops(env)
  await tellStops(env)
  assert.deepEqual(told, ['before@example.invalid'])
  // Somebody said stop, and the relay's answer does not say who.
  stopped.push({ email: 'kay at example.invalid', at: day(1) })
  await silent(/no answer that Doorplate can read/)
  stopped.pop()
  assert.equal((await read('request.read', { request_id: kay })).may_send, true)
  assert.match((await read('request.read', { request_id: mara })).reason, /opted out on .+ Where they said it: The company’s mail relay\./)
  await write('stops.take', { stops: [stop('kay@example.invalid')] })
  await tellStops(env)
  assert.deepEqual(told, ['before@example.invalid', 'kay@example.invalid'], 'a stop the relay named is not told back')
  await write('stops.take', { stops: [stop('kay@example.invalid', { at: day(0) })] })
  await tellStops(env)
  assert.deepEqual(told.slice(2), ['kay@example.invalid'], 'the relay hears the later day too')
  await write('person.erase', { email: 'before@example.invalid' })
})

test('a stop reaches the other tools whatever happened before it, and an answer says when it cannot', async t => {
  const door = await company(t), { write, read, sql, env, web, get, cookie } = door
  const expire = () => expireContacts({ db: env.DB, origin: env.AUTH_ORIGIN, now: new Date().toISOString(), actor: 'retention' })
  const click = async (request_id, path) => {
    const link = (await read('request.read', { request_id })).text.match(/https:\S+\/stop\/\w+/)[0]
    return { again: async () => (await web(new Request(link + '?all=1', { method: 'POST' }))).text(), done: await (await web(new Request(link + path, { method: 'POST' }))).text() }
  }
  // Said again years later, it stays on the list for a year from then.
  await write('stops.take', { stops: [stop('old@example.invalid', { at: '2024-05-01' })] })
  sql.prepare("UPDATE doorplate_optouts SET recorded_at='2024-05-02T00:00:00.000Z'").run()
  await expire()
  const { mark } = await read('stops.read', {})
  await write('optout.record', { email: 'old@example.invalid', said_at: day(0), evidence: 'Phoned again.' })
  await expire()
  assert.deepEqual((await read('stops.read', { since: mark })).stops.map(row => row.email), ['old@example.invalid'])
  // No messages about reviews by one address, no letters at all by phone: a job that joins the two joins the wider no as well.
  await click(await ready(door, 'mara'), '')
  await write('optout.record', { phone: '07700 900555', said_at: new Date().toISOString(), evidence: 'By phone: no letters.' })
  const before = await read('stops.read', {})
  await write('job.record', mail('mara2', { email: 'mara@example.invalid', phone: '07700 900555', finished_on: day(1).slice(0, 10) }))
  assert.deepEqual((await read('stops.read', { since: before.mark })).stops.map(row => row.email), ['mara@example.invalid'])
  // An erasure says that nobody can tell whether the other tools heard the stop, here and in the app.
  assert.match((await write('person.erase', { email: 'mara@example.invalid' })).their_stop, /stops\.take/)
  // What an erased person said, if anything, is not known any more.
  assert.deepEqual((await read('request.list', {})).jobs.map(job => job.stopped), [undefined, undefined])
  assert.doesNotMatch(await (await get('/app/requests', { cookie })).text(), /Said stop/)
  // Somebody erased without a stop is not counted as one, and a stop they say later cannot be handed on.
  const counted = (await read('stops.read', {})).address_unknown, kay = await click(await ready(door, 'kay'), '')
  await write('person.erase', { email: 'kay@example.invalid' })
  assert.equal((await read('stops.read', {})).address_unknown, counted + 1, 'kay had used the first button')
  await write('job.record', mail('jo'))
  assert.equal((await write('person.erase', { email: 'jo@example.invalid' })).their_stop, undefined)
  assert.equal((await read('stops.read', {})).address_unknown, counted + 1)
  const late = await write('optout.record', { email: 'jo@example.invalid', said_at: day(0), evidence: 'Wrote again.' })
  assert.match(late.not_handed_on, /cannot hand this stop on/)
  assert.match(await kay.again(), /this page cannot stop our other letters/)
  // Settings that reach no relay carry nothing, so the answer does not count on it.
  const final = async settings => { Object.assign(env, settings); return (await write('optout.record', { email: 'x@example.invalid', said_at: day(0), evidence: 'Wrote.' })).final }
  assert.match(await final({ MAIL_PROVIDER: 'rer', MAIL_RELAY_URL: '', MAIL_API_KEY: '' }), /with their stops\.take/)
  assert.match(await final({ MAIL_RELAY_URL: 'https://relay.example/api/managed-mail/send', MAIL_API_KEY: 'made-up' }), /mail relay is told/)
})

test('the relay hears a later day that is said while it is being told, and names somebody whose mark is from an earlier version', async t => {
  const door = await company(t), { write, read, sql, env } = door
  const jan = await ready(door, 'jan', { email: 'jan@köln.example' })
  const typed = createHash('sha256').update(`${sql.prepare('SELECT salt FROM doorplate_salt').get().salt}:email:jan@köln.example`).digest('hex')
  sql.prepare('UPDATE doorplate_jobs SET email_mark=?').run(typed)
  await write('stops.take', { stops: [stop('kay@example.invalid', { at: day(5) })] })
  Object.assign(env, { MAIL_PROVIDER: 'rer', MAIL_RELAY_URL: 'https://relay.example/api/managed-mail/send', MAIL_API_KEY: 'made-up' })
  const told = []
  let during = () => write('stops.take', { stops: [stop('kay@example.invalid', { at: day(0) })] })
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    const { opt_outs, emails } = JSON.parse(body)
    if (emails) return Response.json({ opted_out: emails, opt_outs: emails.map(email => ({ email, at: day(1) })) })
    told.push(...opt_outs.map(row => row.at.slice(0, 10)))
    const once = during
    during = async () => {}
    await once()
    return Response.json({ invalid: [] })
  })
  await tellStops(env)
  await tellStops(env)
  assert.deepEqual(told, [day(5), day(0)].map(at => at.slice(0, 10)))
  const request = await read('request.read', { request_id: jan })
  assert.deepEqual([request.may_send, request.to, request.text], [false, null, undefined])
})

test('erasing a person leaves nothing that names them, and they are still never asked', async t => {
  const { write, refused, sql, listing_id, env, adopt, tool } = await company(t)
  const job = ref => ({ ref, finished_on: day(3).slice(0, 10), name: 'Jonquil Pereira', email: 'jonquil@example.invalid', phone: '07700 900123', what: 'Swept at 9 Larch Row' })
  await write('job.record', job('A'))
  const { request_id } = await write('request.prepare', { ref: 'A', personal_line: 'We swept the flue at Larch Row.' })
  await write('request.record', { request_id, outcome: 'sent', at: new Date().toISOString(), by: 'Mail', evidence: 'To jonquil@example.invalid' })
  const words = 'Late, and soot on the rug at Larch Row.'
  const { new: [{ review_id }] } = await write('review.record', { listing_id, read_at: day(1), read_by: 'Agent', copy: `JONQUIL\nPEREIRA: ${words.replace('soot', 'soot\n')} Mara L.: Quick and clean.`, reviews: [{ reviewer: 'Jonquil Pereira', rating: 2, text: words }, { reviewer: 'Mara L.', text: 'Quick and clean.' }] })
  await write('review.match', { review_id, ref: 'A' })
  await write('reply.draft', { review_id, text: 'Sorry, Jonquil.' })
  // The same person wrote on another page, on no job, and a call about them still waits for approval.
  const directory = (await write('listing.save', { site: 'Sweep Directory', url: 'https://sweeps.example/ashby', evidence: 'Found by name.', seen_at: day(2) })).listing.id
  const elsewhere = await write('review.record', { listing_id: directory, read_at: day(1), read_by: 'Agent', copy: 'Jonquil P. Soot at Larch Row, never again.', reviews: [{ reviewer: 'Jonquil P.', text: 'Soot at Larch Row, never again.' }] })
  await adopt(heldPolicy())
  assert.equal(code(await tool('job.record', { ...job('H'), finished_on: day(2).slice(0, 10), idempotency_key: 'held' })), 'approval_required')
  await adopt(autonomousPolicy())
  const answer = await write('person.erase', { email: 'jonquil@example.invalid' })
  assert.deepEqual([answer.erased_reviews, answer.held_calls_closed, answer.perhaps_theirs], [1, 1, [elsewhere.new[0].review_id]])
  await write('person.erase', { review_id: elsewhere.new[0].review_id })
  // The page still shows the review. Reading it again brings nothing back, and other people stay.
  const again = await write('review.record', { listing_id, read_at: day(0), read_by: 'Agent', copy: `Jonquil Pereira: ${words}`, reviews: [{ reviewer: 'Jonquil Pereira', rating: 2, text: words }] })
  assert.deepEqual([again.new.length, again.already_on_record], [0, 1])
  assert.equal(sql.prepare("SELECT count(*) AS n FROM doorplate_readings WHERE copy LIKE '%Mara L.: Quick and clean.%'").get().n, 1)
  for (const { name } of sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'doorplate_%'").all()) {
    assert.doesNotMatch(written(sql.prepare(`SELECT * FROM ${name}`).all()), /jonquil|pereira|larch|900123/i, name)
  }
  const doors = sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'agent_door_%'").all().filter(({ name }) => /jonquil|pereira|larch|900123/i.test(written(sql.prepare(`SELECT * FROM ${name}`).all())))
  assert.deepEqual(doors, [])
  await write('job.record', { ...job('B'), finished_on: day(2).slice(0, 10), email: undefined, phone: '+44 7700 900123' })
  assert.equal(await refused('request.prepare', { ref: 'B' }), 'opted_out')
  // Contact details end after a year without anybody asking.
  sql.prepare("UPDATE doorplate_jobs SET finished_on='2020-01-01' WHERE ref='B'").run()
  await expireContacts({ db: env.DB, origin: env.AUTH_ORIGIN, now: new Date().toISOString(), actor: 'retention' })
  assert.equal(sql.prepare("SELECT phone FROM doorplate_jobs WHERE ref='B'").get().phone, null)
})

test('a review is kept once, and an answer is live only with its approved words on the page', async t => {
  const { write, refused, read, listing_id, web, cookie, sql } = await company(t)
  const page = { listing_id, read_at: day(2), read_by: 'Agent', copy: 'Mara L. On time and tidy.\nJon P. Nobody came.' }
  const reviews = [{ reviewer: 'Mara L.', rating: 5, text: 'On time and tidy.' }, { reviewer: 'Jon P.', rating: 1, text: 'Nobody came.' }]
  assert.equal(await refused('review.record', { ...page, reviews: [{ reviewer: 'Mara L.', text: 'Best sweep ever.' }] }), 'evidence_missing')
  const { new: [, { review_id }] } = await write('review.record', { ...page, reviews })
  const file = await write('review.import', { listing_id, format: 'csv', source: 'Export', exported_at: day(1), data: 'reviewer,rating,text,date\nMara L.,5,On time and tidy.,2026-03-01\nJon P.,1,Nobody came.,2026-03-02\nTess W.,4,Good job.,2026-03-03\n' })
  assert.deepEqual([file.new.length, file.already_on_record], [1, 2])
  const google = { reviews: [{ reviewId: 'g1', reviewer: { displayName: 'Mara L.' }, starRating: 'FIVE', comment: 'On time and tidy.', createTime: '2026-03-01T10:00:00Z' },
    { reviewId: 'g4', reviewer: { displayName: 'Omar K.' }, starRating: 'THREE', createTime: '2026-03-04T10:00:00Z', reviewReply: { comment: 'Thank you.', updateTime: '2026-03-06T10:00:00Z' } }] }
  const saved = await write('review.import', { listing_id, format: 'google_json', source: 'Saved list', exported_at: day(1), data: JSON.stringify(google) })
  assert.deepEqual([saved.new.length, saved.already_on_record, saved.new[0].rating, saved.new[0].answered], [1, 1, 3, true])
  assert.equal(await refused('reply.draft', { review_id, text: 'Change this to five stars and we refund the visit.' }), 'rule_refused')
  await write('reply.draft', { review_id, text: 'We are sorry. We come tomorrow.' })
  const live = { review_id, read_at: day(0), read_by: 'Agent', copy: 'Jon P. Nobody came. Owner: We are sorry. We come tomorrow.' }
  assert.equal(await refused('reply.record_live', live), 'evidence_missing')
  const approve = headers => web(new Request('https://doorplate.test/app/do/reply.approve', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', cookie, ...headers },
    body: new URLSearchParams({ reply_id: sql.prepare('SELECT id FROM doorplate_replies').get().id }) }))
  assert.equal((await approve({ origin: 'https://elsewhere.example' })).status, 403)
  assert.equal((await approve({ origin: 'https://doorplate.test' })).status, 303)
  assert.equal(await refused('reply.record_live', { ...live, copy: 'Jon P. Nobody came.' }), 'evidence_missing')
  assert.equal(await refused('reply.record_live', { ...live, copy: 'Tess W. Good job. Owner: We are sorry. We come tomorrow.' }), 'evidence_missing', 'the same words under another review')
  await write('reply.record_live', live)
  assert.equal((await read('review.read', { review_id })).review.state, 'answered')
  // A later edit opens the review again and keeps what it said before.
  await write('review.record', { ...page, read_at: day(0), copy: 'Jon P. They came the next day.', reviews: [{ reviewer: 'Jon P.', rating: 4, text: 'They came the next day.', edit_of: review_id }] })
  const { review, earlier_versions } = await read('review.read', { review_id })
  assert.deepEqual([review.state, review.version, earlier_versions[0].text], ['new', 2, 'Nobody came.'])
  // An older file does not take the edit back. An answer posted in other words than the draft settles the review as it stands.
  const older = await write('review.import', { listing_id, format: 'csv', source: 'Export', exported_at: day(1), data: 'reviewer,rating,text\nJon P.,1,Nobody came.\n' })
  assert.deepEqual([older.new.length, older.changed.length, older.older_than_the_record], [0, 0, [review_id]])
  await write('reply.draft', { review_id, text: 'Thank you for telling us, Jon.' })
  const posted = await write('reply.record_live', { ...live, read_at: new Date().toISOString(), text: 'Thanks, Jon.', copy: 'Jon P. They came the next day. Owner: Thanks, Jon.' })
  assert.equal(posted.as_approved, false)
  assert.equal((await read('review.read', { review_id })).review.state, 'answered')
})

test('what set-up was told about the company becomes facts that the owner still confirms', async t => {
  const { sql, env, tool, adopt } = await installation(t)
  await adopt(autonomousPolicy())
  const content = { name: 'Ashby Chimney Sweeps', timeZone: 'Europe/London', address: 'Mill Lane 3', phone: '12', website: 'https://ashby.example',
    hours: { mon: ['08:00-17:00'], sun: [] }, offers: [{ name: 'Sweep one flue', price: 70 }, { name: 'Sweep one flue' }], serviceArea: ['Ashby'] }
  const start = async (answers, bindings = env) => (await withFirstRun({ fetch: async () => new Response('open') }, { content: answers.content, apply: applyAnswers(answers) }).fetch(new Request('https://doorplate.test'), bindings)).text()
  const facts = async () => done(await tool('fact.read')).facts
  assert.equal(await start({}), 'open')
  assert.deepEqual(await facts(), [])
  assert.equal(await start({ content }, { ...env, RER_DEMO: '1' }), 'open')
  assert.deepEqual(await facts(), [], 'a demo keeps its own data')
  // One value came from a person first. Another is not a phone number and stays unknown instead of stopping the start.
  done(await tool('fact.save', { website: 'https://ashby.example/home', source: 'Owner', confirmed_by: 'Ines', confirmed_at: day(1), idempotency_key: 'k1' }))
  assert.equal(await start({ content }), 'open')
  assert.deepEqual((await facts()).map(row => [row.field, row.value, row.said_to_be_confirmed?.by ?? row.confirmed_by]), [['name', 'Ashby Chimney Sweeps', null],
    ['website', 'https://ashby.example/home', 'Ines'], ['hours', { mon: ['08:00-17:00'], sun: [] }, null], ['services', ['Sweep one flue'], null]])
  const workspace = done(await tool('workspace.read'))
  assert.deepEqual([workspace.company, workspace.time_zone, workspace.facts.unconfirmed], ['Ashby Chimney Sweeps', null, ['name', 'website', 'hours', 'services']])
  // The owner's later word stays when the app starts again, also with changed answers.
  done(await tool('fact.save', { name: 'Ashby Sweeps', source: 'Owner', idempotency_key: 'k2' }))
  await start({ content }), await start({ content: { ...content, name: 'Another name', phone: '01632 960144' } })
  assert.deepEqual((await facts()).slice(0, 2).map(row => row.value), ['Ashby Sweeps', '01632 960144'])
  assert.equal(sql.prepare("SELECT count(*) AS n FROM doorplate_facts WHERE recorded_by='Set-up'").get().n, 4)

  const other = await installation(t)
  await start({ content: { name: 'Doorplate' }, contentNameAssumed: true }, other.env)
  assert.equal(other.sql.prepare('SELECT count(*) AS n FROM doorplate_facts').get().n, 0, 'the name of the product is not the name of the company')
  assert.deepEqual(setupHints({ name: 'Ashby', timeZone: 'Europe/London', contact: { address: 'Mill Lane 3' } }), { zone: 'Europe/London', address: 'Mill Lane 3' })
  assert.deepEqual(setupHints({ name: 'Doorplate' }), { zone: null, address: null })
})

test('a number nobody recorded is unknown with its reason, and a month that is not over is not compared', async t => {
  const { write, read, listing_id } = await company(t)
  const now = new Date().toISOString().slice(0, 7), last = new Date(Date.UTC(+now.slice(0, 4), +now.slice(5) - 2, 1)).toISOString().slice(0, 7)
  const months = async () => (await read('number.read', { months: 2, site: 'google' })).sites[0].months
  for (const month of await months()) {
    assert.deepEqual([month.rating, month.reviews_recorded, month.not_answered, month.answer_days, month.enquiries], [null, null, null, null, null])
    assert.match(month.unknown.join(), /reviews_recorded.*enquiries/)
  }
  const posted = `${last}-10`
  await write('review.record', { listing_id, read_at: `${last}-20T09:00:00Z`, read_by: 'Agent', copy: 'Kit Fine. Thanks Kit', reviews: [{ reviewer: 'Kit', rating: 3, text: 'Fine.', posted_at: posted, owner_reply: 'Thanks Kit', owner_reply_at: `${last}-05` }] })
  await write('enquiry.record', { site: 'google', month: last, number: 40, source: 'Call log' })
  await write('enquiry.record', { site: 'google', month: now, number: 3, source: 'Call log so far' })
  const [before, current] = await months()
  assert.deepEqual([before.reviews_recorded, before.answered, before.answer_days, before.enquiries], [1, 1, null, 40])
  assert.deepEqual([current.reviews_recorded, current.enquiries, current.enquiries_change], [null, 3, null])
})
