// An earlier archive with a later one beside it: which restores go on, and which are refused before anything is written.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createPortability } from '@runeditrun/rer/modules/portability'
import { exportArchive } from '@runeditrun/rer/modules/portability/files'
import { portabilityPolicy } from '../scripts/installer/portability.mjs'
import { checkedRestore } from '../scripts/installer/restore-check.mjs'
import { expireContacts } from '../src/doorplate/people.ts'
import { autonomousPolicy } from './agent-signing.mjs'
import { done, installation } from './agent-installation.mjs'

const url = 'https://maps.google.example/ashby', day = days => new Date(Date.now() - days * 86_400_000).toISOString()

async function company(t) {
  const door = await installation(t), root = await mkdtemp(join(tmpdir(), 'doorplate-restore-'))
  t.after(() => rm(root, { recursive: true }))
  await door.adopt(autonomousPolicy())
  let key = 0, archives = 0
  const write = async (name, args) => done(await door.tool(name, { ...args, idempotency_key: `k${++key}` }))
  const read = async (name, args) => done(await door.tool(name, args))
  await write('fact.save', { name: 'Ashby Chimney Sweeps', phone: '01632 960144', source: 'Owner' })
  const listing_id =(await write('listing.save', { site: 'google', url, review_url: url + '/review', evidence: 'Found by name.', seen_at: day(9) })).listing.id
  /** A finished job with its request, and the customer's own link in it. */
  const customer = async (who, extra) => {
    const { job_id } = await write('job.record', { ref: who, finished_on: day(3).slice(0, 10), name: who, email: `${who}@example.invalid`, ...extra })
    const { request_id } = await write('request.prepare', { ref: who })
    const link = (await read('request.read', { request_id })).text.match(/https:\S+\/stop\/\w+/)[0]
    return { job_id, press: (all = '') => door.web(new Request(link + all, { method: 'POST' })) }
  }
  const press = (name, fields) => door.web(new Request('https://doorplate.test/app/do/' + name, { method: 'POST', body: new URLSearchParams(fields),
    headers: { origin: 'https://doorplate.test', cookie: door.cookie, 'Content-Type': 'application/x-www-form-urlencoded' } }))
  const archive = async () => {
    const path = join(root, `${++archives}.rer`)
    await exportArchive(await createPortability({ db: door.env.DB, policy: portabilityPolicy }), path, [])
    return path
  }
  return { ...door, write, read, listing_id, customer, press, archive, root }
}
/** Whether the restore itself is reached. What it does then is not Doorplate's. */
async function restore(root, path, journal) {
  let reached = false
  try { await checkedRestore({ async import() { reached = true } }).import({ root, path, journal }) } catch (error) {
    assert.deepEqual([error.code, error.exitCode, reached], ['restore_refused', 4, false], error.stack)
    assert.match(error.message, /Restore the later backup alone, without --journal: rer import --input \d+\.rer$/)
    return 'refused'
  }
  assert.ok(reached)
  return 'restored'
}
const stop = (who, extra) => ({ email: `${who}@example.invalid`, at: day(2), said_to: 'Newsletter, the link in a letter', ...extra })

test('an earlier archive is restored only when no stop is newer', async t => {
  const { write, customer, sql, archive, root } = await company(t)
  const link = await customer('link'), letters = await customer('letters')
  await customer('kay')
  await write('stops.take', { stops: [stop('told')] })
  let last = await archive()
  const newer = async change => {
    const before = last
    await change()
    last = await archive()
    assert.deepEqual([await restore(root, last), await restore(root, last, before)], ['restored', 'restored'])
    return restore(root, before, last)
  }
  assert.equal(await newer(() => write('job.record', { ref: 'later', finished_on: day(1).slice(0, 10), email: 'later@example.invalid' })), 'restored')
  // The relay heard of it, or an earlier version kept the words alone: neither is a new stop.
  assert.equal(await newer(() => sql.prepare("UPDATE doorplate_optouts SET evidence=json_set(evidence,'$.told','x')").run()), 'restored')
  for (const [why, change] of Object.entries({
    'the first button': () => link.press(), 'the second button': () => letters.press('?all=1'),
    'reviews before, every letter now': () => link.press('?all=1'),
    'told to the company': () => write('optout.record', { email: 'kay@example.invalid', said_at: day(0), evidence: 'At the counter.' }),
    'from another tool': () => write('stops.take', { stops: [stop('stranger')] }),
    'again on a later day': () => write('stops.take', { stops: [stop('told', { at: day(0) })] }),
    'from the job tool, before any job': () => sql.prepare("INSERT INTO doorplate_job_events VALUES ('e','d','customer.changed','c',NULL,NULL,1,0,0,?,?)").run(day(0), day(0)),
  })) assert.equal(await newer(change), 'refused', why)
  sql.prepare("UPDATE doorplate_optouts SET evidence='At the counter.' WHERE evidence LIKE '%At the counter.%'").run()
  last = await archive()
  assert.equal(await newer(() => sql.prepare("UPDATE doorplate_optouts SET evidence=json_object('text',evidence,'told','x') WHERE evidence='At the counter.'").run()), 'restored')
})

test('an earlier archive is restored only when nobody was erased and no approved answer was taken back since', async t => {
  const { write, customer, press, sql, env, archive, root, listing_id } = await company(t)
  const other = await company(t), { job_id } = await customer('mara')
  await customer('kay')
  const { new: [{ review_id }] } = await write('review.record', { listing_id, read_at: day(1), read_by: 'Agent', copy: 'Jon P. Nobody came.', reviews: [{ reviewer: 'Jon P.', rating: 1, text: 'Nobody came.' }] })
  const { reply_id } = await write('reply.draft', { review_id, text: 'We are sorry. We come tomorrow.' })
  const draft = await archive()
  assert.equal((await press('reply.approve', { reply_id })).status, 303)
  const approved = await archive()
  assert.equal(await restore(root, draft, approved), 'restored')
  await write('reply.record_live', { review_id, read_at: day(0), read_by: 'Agent', copy: 'Jon P. Nobody came. Owner: We are sorry. We come tomorrow.' })
  assert.equal(await restore(root, approved, await archive()), 'restored', 'posted as approved')
  await write('reply.draft', { review_id, text: 'We are sorry. We come on Monday.' })
  const redrafted = await archive()
  assert.deepEqual([await restore(root, approved, redrafted), await restore(root, draft, redrafted)], ['refused', 'restored'])

  await write('person.erase', { job_id })
  const erased = await archive()
  assert.equal(await restore(root, redrafted, erased), 'refused')
  assert.equal(await restore(root, erased, await archive()), 'restored', 'both archives are without this person')
  sql.prepare("UPDATE doorplate_jobs SET finished_on='2020-01-01' WHERE ref='kay'").run()
  await expireContacts({ db: env.DB, origin: env.AUTH_ORIGIN, now: new Date().toISOString(), actor: 'retention' })
  assert.equal(await restore(root, erased, await archive()), 'refused', 'contact details ended')
  // Another installation, and a damaged file, are for the restore itself to refuse.
  await other.write('stops.take', { stops: [stop('told')] })
  assert.deepEqual([await restore(root, erased, await other.archive()), await restore(root, erased, new URL('../package.json', import.meta.url).pathname)], ['restored', 'restored'])
})
