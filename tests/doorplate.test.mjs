// The promises a business would notice breaking, through the agent door on a real local store.
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'
import { expireContacts } from '../src/doorplate/people.ts'
import { autonomousPolicy, heldPolicy } from './agent-signing.mjs'
import { code, done, installation } from './agent-installation.mjs'

const url = 'https://maps.google.example/ashby', day = days => new Date(Date.now() - days * 86_400_000).toISOString()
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
  const { text, may_send } = await read('request.read', { request_id })
  assert.equal(may_send, true)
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

test('a finished job arrives from the job tool by itself and gets its one request', async t => {
  const { read, write, sql, web, cookie } = await company(t)
  const act = (name, headers = {}) => web(new Request(`https://doorplate.test/app/do/${name}`, { method: 'POST', headers: { origin: 'https://doorplate.test', cookie, 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: '' }))
  const connect = async () => {
    const shown = await (await act('tool.connect')).text()
    return { address: shown.match(/<pre id="address">([^<]+)/)[1], secret: shown.match(/<pre id="secret">([^<]+)/)[1] }
  }
  let tool = await connect()
  const send = async (event, { at = Math.floor(Date.now() / 1000), secret = tool.secret } = {}) => {
    const body = JSON.stringify(event)
    return (await web(new Request(tool.address, { method: 'POST', body, headers: { 'x-orbit-timestamp': String(at), 'x-orbit-signature': createHmac('sha256', secret).update(`${at}.${body}`).digest('hex') } }))).status
  }
  const finished = (eventId, job, customer, data) => ({ eventId, type: 'job.finished', subject: 'Sweep', occurredAt: day(1), email: `${customer}@example.invalid`,
    data: { job, customer, name: customer, service: 'Sweep one flue', invoice: 'open', openProblem: false, doNotContact: false, ...data } })
  const changed = (eventId, customer, data) => ({ eventId, type: 'customer.changed', subject: 'Customer changed', occurredAt: day(0), data: { customer, openProblem: false, doNotContact: false, undone: false, ...data } })
  const states = async () => Object.fromEntries((await read('request.list', {})).jobs.map(job => [job.ref, job.state]))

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

  assert.equal(JSON.stringify(sql.prepare('SELECT * FROM doorplate_job_tool').all()).includes(tool.secret), false)
  const { job_tool } = await read('connection.read', {})
  assert.deepEqual([job_tool.state, job_tool.events, JSON.stringify(job_tool).includes(tool.secret)], ['connected', 9, false])
  const old = tool.secret
  tool = await connect()
  assert.deepEqual([await send(finished('e10', 'job-6', 'kit'), { secret: old }), await send(finished('e10', 'job-6', 'kit'))], [401, 200])
  assert.equal((await act('tool.connect', { origin: 'https://elsewhere.example' })).status, 403)
  assert.equal((await act('tool.disconnect')).status, 200)
  assert.equal(await send(finished('e11', 'job-7', 'kit')), 401)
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
    assert.doesNotMatch(JSON.stringify(sql.prepare(`SELECT * FROM ${name}`).all()), /jonquil|pereira|larch|900123/i, name)
  }
  const doors = sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'agent_door_%'").all().filter(({ name }) => /jonquil|pereira|larch|900123/i.test(JSON.stringify(sql.prepare(`SELECT * FROM ${name}`).all())))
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
