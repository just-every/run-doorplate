// One month for two invented companies, played through the agent door of the real built Worker on a
// disposable store. Run it after `pnpm build` with `pnpm play`, or name one: `pnpm play -- sweep`.
//
// The script is the agent. Where a step belongs to somebody else it says so: [owner] signs in, confirms,
// sends or posts, [customer] uses the link in a message, [site] is a page the script holds as text.
// The Worker keeps real time, so the month is the last 30 days. After each day the script moves the times
// that the Worker stamped to that day. That is the only thing it changes behind the Worker's back.
import assert from 'node:assert/strict'
import { software } from './play/software.mjs'
import { sweep } from './play/sweep.mjs'
import { worker } from './hosted-worker.mjs'

const stamps = {
  doorplate_facts: ['recorded_at'], doorplate_listings: ['recorded_at'], doorplate_readings: ['recorded_at'], doorplate_corrections: ['recorded_at'],
  doorplate_jobs: ['recorded_at', 'skipped_at'], doorplate_requests: ['prepared_at'], doorplate_optouts: ['said_at', 'recorded_at'],
  doorplate_reviews: ['closed_at'], doorplate_replies: ['drafted_at', 'approved_at'], doorplate_enquiries: ['recorded_at'],
}

export async function month(name, story, say = console.log) {
  const closing = [], began = Date.now()
  const app = await worker({ after: close => closing.push(close) })
  try {
    const db = await app.database(), start = began - 30 * 86_400_000
    let today = 0, calls = 0
    const at = (hour = 9, day = today) => new Date(Math.floor(start / 86_400_000) * 86_400_000 + day * 86_400_000 + hour * 3_600_000).toISOString().replace('.000Z', 'Z')
    const line = (who, text) => say(`  ${who.padEnd(11)}${text}`)
    async function settle() {
      for (const [table, columns] of Object.entries(stamps)) for (const column of columns) {
        await db.prepare(`UPDATE ${table} SET ${column}=? WHERE ${column}>=?`).bind(at(12), new Date(began).toISOString()).run()
      }
    }
    const play = {
      at, app,
      date: day => at(0, day).slice(0, 10),
      month: day => at(0, day).slice(0, 7),
      /** Move to a later day of the story. */
      async day(number, title) { await settle(); today = number; say(`\nDay ${number}: ${title}`) },
      say: text => line('[agent]', text),
      owner: text => line('[owner]', text),
      customer: text => line('[customer]', text),
      site: text => line('[site]', text),
      async call(tool, args = {}) { calls++; const result = await app.call(tool, args); return result },
      /** A call that has to be refused. The reason is what the agent works with. */
      async refused(tool, args, code) { calls++; const reason = await app.call(tool, args, code); line('[refused]', `${tool}: ${reason}`); return reason },
      /** What the installation says to do next. */
      async next() {
        const { next } = await play.call('workspace.read')
        for (const step of next.slice(0, 4)) line('[next]', `${step.do}${step.tool ? ` (${step.tool})` : ''}`)
        return next
      },
      /** The owner signs in and approves one draft. */
      async approve(review_id) {
        const { review } = await play.call('review.read', { review_id })
        const response = await app.request(app.origin + '/app/do/reply.approve', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ reply_id: review.draft.reply_id, back: '/app/reviews' }).toString(),
          headers: { origin: app.origin, cookie: app.cookie, 'Content-Type': 'application/x-www-form-urlencoded' } })
        assert.equal(response.status, 303, 'the owner could not approve')
        line('[owner]', 'approves the exact words in the app')
      },
      /** The customer opens the link in the message and presses the button. */
      async stop(text) {
        const [address] = text.match(/https:\S+\/stop\/[0-9a-f]{32}/)
        assert.equal((await app.request(address)).status, 200)
        assert.equal((await app.request(address, { method: 'POST' })).status, 200)
      },
      /** Prepare one request, check it, have it sent and record the proof. */
      async ask(ref, extra = {}, by = 'Company mail') {
        const { request_id } = await play.call('request.prepare', { ref, ...extra })
        await settle()
        const request = await play.call('request.read', { request_id })
        assert.equal(request.may_send, true)
        line('[owner]', `${by} sends the ${request.step === 1 ? 'request' : 'follow-up'} for ${ref}`)
        await play.call('request.record', { request_id, outcome: 'sent', at: at(14), by, evidence: `Message id <${ref.toLowerCase()}-${request.step}@mail.example.invalid>` })
        return request
      },
      settle,
    }
    say(`\n=== ${name}`)
    await story(play)
    say(`\n  ${calls} calls in ${((Date.now() - began) / 1000).toFixed(1)} s`)
  } finally { for (const close of closing.reverse()) await close() }
}

const stories = { sweep, software }
const wanted = process.argv.slice(2).filter(name => name !== '--')
for (const name of wanted.length ? wanted : Object.keys(stories)) {
  assert.ok(stories[name], `There is no story ${name}. Use ${Object.keys(stories).join(' or ')}.`)
  await month(name, stories[name])
}
