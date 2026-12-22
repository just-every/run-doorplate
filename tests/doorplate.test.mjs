// The promises a business would notice breaking, through the agent door on a real local store.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { expireContacts } from '../src/doorplate/people.ts'
import { autonomousPolicy } from './agent-signing.mjs'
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
  for (const personal_line of ['Get 10% off next time.', 'If you were happy, please write.', 'Five stars would be lovely.']) {
    assert.equal(await refused('request.prepare', { ref: 'A', personal_line }), 'rule_refused', personal_line)
  }
  assert.equal(sql.prepare('SELECT count(*) AS n FROM doorplate_requests').get().n, 0)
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
  await write('request.record', { request_id: second.request_id, outcome: 'handed_over', at: new Date().toISOString(), by: 'Ines', evidence: 'Ines took it to send.' })
  assert.equal((await read('request.read', { request_id: second.request_id })).may_send, false, 'nobody sends it a second time')

  const link = new URL(text.match(/https:\S+\/stop\/\w+/)[0]).pathname
  assert.equal((await get(link)).status, 200)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM doorplate_optouts').get().n, 0, 'opening the link is not an opt-out')
  assert.equal((await web(new Request('https://doorplate.test' + link, { method: 'POST' }))).status, 200)
  assert.equal((await read('request.read', { request_id: second.request_id })).may_send, false)
  await write('job.record', job('B', 'mara@example.invalid', { another_job: true }))
  assert.equal(await refused('request.prepare', { ref: 'B' }), 'opted_out')
  assert.throws(() => sql.exec('DELETE FROM doorplate_optouts'), /final/)
})

test('erasing a person leaves nothing that names them, and they are still never asked', async t => {
  const { write, refused, sql, listing_id, env } = await company(t)
  const job = ref => ({ ref, finished_on: day(3).slice(0, 10), name: 'Jonquil Pereira', email: 'jonquil@example.invalid', phone: '07700 900123', what: 'Swept at 9 Larch Row' })
  await write('job.record', job('A'))
  const { request_id } = await write('request.prepare', { ref: 'A', personal_line: 'We swept the flue at Larch Row.' })
  await write('request.record', { request_id, outcome: 'sent', at: new Date().toISOString(), by: 'Mail', evidence: 'To jonquil@example.invalid' })
  const words = 'Late, and soot on the rug at Larch Row.'
  const { new: [{ review_id }] } = await write('review.record', { listing_id, read_at: day(1), read_by: 'Agent', copy: `Jonquil Pereira: ${words}`, reviews: [{ reviewer: 'Jonquil Pereira', rating: 2, text: words }] })
  await write('review.match', { review_id, ref: 'A' })
  await write('reply.draft', { review_id, text: 'Sorry, Jonquil.' })
  await write('person.erase', { email: 'jonquil@example.invalid' })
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
  await write('reply.record_live', live)
  assert.equal((await read('review.read', { review_id })).review.state, 'answered')
  // A later edit opens the review again and keeps what it said before.
  await write('review.record', { ...page, read_at: day(0), copy: 'Jon P. They came the next day.', reviews: [{ reviewer: 'Jon P.', rating: 4, text: 'They came the next day.', edit_of: review_id }] })
  const { review, earlier_versions } = await read('review.read', { review_id })
  assert.deepEqual([review.state, review.version, earlier_versions[0].text], ['new', 2, 'Nobody came.'])
})
