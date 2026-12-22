// Ashby Chimney Sweeps, an invented two-person company. Listed on Google, Yelp and a trade directory.
import assert from 'node:assert/strict'

const google = 'https://maps.google.example/ashby', yelp = 'https://yelp.example/biz/ashby', guild = 'https://sweeps-guild.example/find/ashby'

/** What the pages show. Only the owner or a customer changes them, as on a real site. */
const page = shown => ({
  google: `Ashby Chimney Sweeps
${shown.rating} · ${shown.count} reviews
Chimney sweep · ${shown.googleAddress}
Phone: ${shown.googlePhone}
ashby.example
Hours: Monday 09:00-17:00 Tuesday 09:00-17:00 Wednesday 09:00-17:00 Thursday 09:00-17:00 Friday 09:00-17:00 Saturday ${shown.googleSaturday} Sunday Closed
Reviews
${shown.reviews.join('\n')}`,
  yelp: 'Ashby Sweeps & Stoves\nChimney Sweeps\n(01632) 960 144\nashby.example\nMon-Fri 9:00 AM - 5:00 PM',
  guild: 'Ashby Chimney Sweeps\nMember since 2014\nTel 01632 960144\nWeb www.ashby-sweeps.example\nAreas: Hexham, Corbridge',
})

export async function sweep(play) {
  const { at, date } = play
  const shown = { rating: '4.4', count: 9, googleAddress: '3 Mill Lane, Hexham', googlePhone: '01632 960199', googleSaturday: 'Closed', reviews: ['Dee F. ★★★★★ Good sweep, no mess at all.'] }

  await play.day(0, 'An empty installation')
  assert.equal((await play.next())[0].tool, 'doorplate.fact.save')
  play.owner('gives the facts on the phone and confirms them')
  const weekdays = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri'].map(day => [day, ['09:00-17:00']]))
  await play.call('fact.save', { name: 'Ashby Chimney Sweeps', phone: '01632 960144', website: 'https://ashby.example', service_area: 'Hexham, Corbridge, Haltwhistle', category: 'Chimney sweep',
    hours: { ...weekdays, sat: ['09:00-13:00'], sun: [] }, services: ['Chimney sweeping', 'Stove servicing', 'Bird nest removal'], not_published: ['address'], source: 'Owner, by phone', confirmed_by: 'Ines Ashby', confirmed_at: at() })
  await play.next()

  const save = async (site, url, extra) => (await play.call('listing.save', { site, url, seen_at: at(10), ...extra })).listing.id
  const ids = {
    google: await save('Google', google, { review_url: google + '/review', ownership: 'claimed', evidence: 'The owner opened the profile editor.' }),
    yelp: await save('Yelp', yelp, { ownership: 'unclaimed', evidence: 'The page says: Unclaimed.' }),
    guild: await save('Sweeps Guild', guild, { review_url: guild + '/review', evidence: 'Found under Hexham in the member search.' }),
  }
  await play.call('listing.save', { site: 'Nextdoor', not_found: true, evidence: 'Searched for Ashby and chimney sweep near Hexham. No page of the company.', seen_at: at(10) })
  const read = (site, values, hour = 11) => play.call('listing.record_reading', { listing_id: ids[site], read_at: at(hour), read_by: 'Agent', copy: page(shown)[site], ...values })
  const googleHours = () => ({ hours: { ...weekdays, sat: shown.googleSaturday === 'Closed' ? [] : [shown.googleSaturday], sun: [] }, hours_text: page(shown).google.split('\n').find(line => line.startsWith('Hours')) })
  const readGoogle = () => read('google', { name: 'Ashby Chimney Sweeps', phone: shown.googlePhone, website: 'ashby.example', category: 'Chimney sweep', rating: Number(shown.rating), review_count: shown.count,
    ...(shown.googleAddress === 'Serves Hexham' ? { service_area: 'Hexham', not_shown: ['address'] } : { address: shown.googleAddress, not_shown: ['service_area'] }), ...googleHours() })
  await play.refused('listing.record_reading', { listing_id: ids.google, read_at: at(11), read_by: 'Agent', copy: page(shown).google, phone: '01632 960144' }, 'evidence_missing')
  await readGoogle()
  await read('yelp', { name: 'Ashby Sweeps & Stoves', phone: '(01632) 960 144', website: 'ashby.example', hours: weekdays, hours_text: 'Mon-Fri 9:00 AM - 5:00 PM', not_shown: ['address', 'service_area'] })
  await read('guild', { name: 'Ashby Chimney Sweeps', phone: '01632 960144', website: 'www.ashby-sweeps.example', service_area: 'Hexham, Corbridge', not_shown: ['hours'] })

  const { differences, unchecked } = await play.call('listing.compare')
  for (const row of differences) play.say(`${row.rank}. ${row.site_name}, ${row.field}: ${row.correction}`)
  assert.equal(differences[0].field, 'phone')
  for (const row of unchecked) play.say(`${row.site_name}, ${row.fields.join(', ')}: ${row.reason}`)
  await play.next()
  const correct = async (site, field, entered) => play.call('correction.record', { listing_id: ids[site], field, entered, submitted_at: at(15), submitted_by: 'Ines Ashby', evidence: 'The owner saw: Your edit is under review.' })
  play.owner('enters phone, Saturday hours and service area in the Google profile')
  await correct('google', 'phone', '01632 960144')
  await correct('google', 'hours', 'Saturday 09:00-13:00')
  await correct('google', 'address', 'Removed')
  assert.equal((await play.call('listing.compare', { listing_id: ids.google })).differences.find(row => row.field === 'phone').state, 'submitted')

  await play.day(3, 'The first jobs')
  const { sites } = await play.call('rules.read')
  for (const site of sites) play.say(`${site.name}: asking ${site.asking}. ${site.note.slice(0, 90)}`)
  const job = (ref, day, name, email, extra) => play.call('job.record', { ref, finished_on: date(day), what: 'Swept the flue', name, ...(email && { email: email + '@example.invalid' }), ...extra })
  await job('A-201', 1, 'Mara', 'mara'); await job('A-202', 2, 'Jon', 'jon'); await job('A-203', 2, 'Bea', 'bea'); await job('A-204', 3, 'Walk-in')
  await play.refused('request.prepare', { ref: 'A-201', site: 'Yelp' }, 'rule_refused')
  await play.refused('request.prepare', { ref: 'A-201', site: 'google', personal_line: 'Leave five stars and get 10% off your next sweep.' }, 'rule_refused')
  await play.refused('request.prepare', { ref: 'A-201', site: 'Sweeps Guild' }, 'rule_refused')
  play.say('Jon was unhappy on the day. He is asked in the same words as everyone.')
  await play.ask('A-201', { site: 'google', personal_line: 'We swept the two flues on Tuesday.' })
  await play.ask('A-202', { site: 'google' })
  const bea = await play.ask('A-203', { site: 'google' })
  await play.call('job.skip', { ref: 'A-204', reason: 'no_contact' })
  assert.equal((await play.call('request.prepare', { ref: 'A-201', site: 'google' })).already, true)

  await play.day(4, 'A customer wants no messages')
  play.customer('Bea opens the link in the message and stops them')
  await play.stop(bea.text)
  await job('A-205', 4, 'Bea', 'bea')
  await play.refused('request.prepare', { ref: 'A-205', site: 'google' }, 'opted_out')

  await play.day(7, 'Google shows the corrections, two reviews arrive')
  play.site('Google takes the phone and the address, and leaves Saturday as it was')
  Object.assign(shown, { googlePhone: '01632 960144', googleAddress: 'Serves Hexham', rating: '4.2', count: 11 })
  play.customer('Mara and Jon write reviews')
  shown.reviews.unshift('Mara L. ★★★★★ On time, tidy and clear about the cracked pot.', 'Jon P. ★★ Came two hours late and left soot on the rug.')
  await readGoogle()
  const again = await play.call('listing.compare', { listing_id: ids.google })
  assert.deepEqual(again.fixed.map(row => row.field).sort(), ['address', 'phone'])
  assert.equal(again.differences.find(row => row.field === 'hours').state, 'still_wrong')
  play.say(`Seen live: ${again.fixed.map(row => row.field).join(', ')}. Still wrong: hours.`)
  const mara = { reviewer: 'Mara L.', rating: 5, text: 'On time, tidy and clear about the cracked pot.', posted_at: date(5) }, jon = { reviewer: 'Jon P.', rating: 2, text: 'Came two hours late and left soot on the rug.', posted_at: date(6) }
  const added = await play.call('review.record', { listing_id: ids.google, read_at: at(10), read_by: 'Agent', copy: page(shown).google, rating: 4.2, review_count: 11, reviews: [mara, jon, { reviewer: 'Dee F.', rating: 5, text: 'Good sweep, no mess at all.' }] })
  assert.equal(added.new.length, 3)
  const [maraId, jonId, deeId] = added.new.map(row => row.review_id)
  await play.call('review.match', { review_id: maraId, ref: 'A-201' }); await play.call('review.match', { review_id: jonId, ref: 'A-202' })
  await play.next()
  await play.refused('reply.draft', { review_id: jonId, text: 'Sorry, Jon. Change this to five stars and we refund the visit.' }, 'rule_refused')
  await play.call('reply.draft', { review_id: jonId, text: 'Jon, we are sorry that we were late and left soot. Please call Ines on 01632 960144 and we will clean the rug.' })
  await play.call('reply.draft', { review_id: maraId, text: 'Thank you, Mara. Do have that pot looked at before the winter.' })
  await play.call('review.close', { review_id: deeId, reason: 'From last year and already thanked by phone.' })
  play.say('Both answers wait for a person.')

  await play.day(8, 'The answers go live')
  for (const id of [jonId, maraId]) await play.approve(id)
  play.owner('posts both answers on Google')
  const { reviews } = await play.call('review.read', { state: 'approved' })
  assert.equal(reviews.length, 2)
  await play.refused('reply.record_live', { review_id: jonId, read_at: at(16), read_by: 'Agent', posted_at: at(15), copy: page(shown).google }, 'evidence_missing')
  shown.reviews = shown.reviews.flatMap(line => { const found = reviews.find(row => line.startsWith(row.reviewer)); return found ? [line, 'Response from the owner: ' + found.draft.text] : [line] })
  for (const id of [jonId, maraId]) {
    const live = await play.call('reply.record_live', { review_id: id, read_at: at(16), read_by: 'Agent', posted_at: at(15), copy: page(shown).google })
    assert.equal(live.as_approved, true)
  }

  await play.day(12, 'More jobs, and one phone call')
  await job('A-206', 10, 'Tess', 'tess'); await job('A-207', 11, 'Omar', 'omar'); await job('A-208', 12, 'Mara', 'mara')
  await play.ask('A-206', { site: 'google' }); await play.ask('A-207', { site: 'google' })
  const second = await play.call('request.prepare', { ref: 'A-208', site: 'google' })
  assert.equal(second.asked_for_other_jobs.length, 1)
  play.say(second.advice)
  await play.call('job.skip', { ref: 'A-208', reason: 'asked_for_another_job' })
  play.customer('Omar tells the owner on the phone that he wants no more messages')
  await play.call('optout.record', { email: 'omar@example.invalid', said_at: at(17), evidence: 'Said so to Ines on the phone.' })
  await play.owner('reads the directory\'s rules with the agent')
  await play.call('rules.save', { site: 'Sweeps Guild', asking: 'allowed', note: 'Members may ask any customer. No reward.', quote: 'You may invite any customer to review your work. Rewards are not permitted.', source_url: 'https://sweeps-guild.example/rules', read_at: at(17) })

  await play.day(19, 'One follow-up, no more')
  const { jobs } = await play.call('request.list', { state: 'follow_up_due' })
  assert.deepEqual(jobs.map(row => row.ref), ['A-206'])
  await play.ask('A-206', { follow_up: true })
  await play.refused('request.prepare', { ref: 'A-207', follow_up: true }, 'opted_out')
  assert.equal((await play.call('request.prepare', { ref: 'A-206', follow_up: true })).already, true)
  play.owner('corrects Saturday on Google once more, and the web address in the directory')
  await correct('google', 'hours', 'Saturday 09:00-13:00'); await correct('guild', 'website', 'https://ashby.example')

  await play.day(26, 'The last look of the month')
  play.customer('Tess writes a review')
  play.site('Google shows the new Saturday hours')
  Object.assign(shown, { googleSaturday: '09:00-13:00', rating: '4.3', count: 12 })
  shown.reviews.unshift('Tess W. ★★★★ Good job and a fair price.')
  await readGoogle()
  play.owner('exports the Google reviews as a file')
  const file = ['reviewer,rating,text,date', ...[mara, jon].map(row => `${row.reviewer},${row.rating},"${row.text}",${row.posted_at}`), `Tess W.,4,"Good job and a fair price.",${date(24)}`].join('\n')
  const imported = await play.call('review.import', { listing_id: ids.google, format: 'csv', data: file, source: 'Owner\'s export from Google', exported_at: at(10) })
  assert.deepEqual([imported.new.length, imported.already_on_record], [1, 2])
  await play.call('review.match', { review_id: imported.new[0].review_id, ref: 'A-206' })
  play.owner('counts enquiries in the call log: 11 from Google this month so far, 6 the month before')
  await play.call('enquiry.record', { site: 'google', month: play.month(0), number: 6, source: 'Owner\'s call log' })
  await play.call('enquiry.record', { site: 'google', month: play.month(26), number: 11, source: 'Owner\'s call log' })
  await play.next()

  await play.day(29, 'The owner asks how the month went')
  const { sites: numbers } = await play.call('number.read', { months: 2 })
  for (const site of numbers) for (const row of site.months) play.say(`${site.site_name} ${row.month}: rating ${row.rating ?? 'unknown'}, reviews ${row.review_count ?? 'unknown'}, days to an answer ${row.answer_days ?? 'unknown'}, enquiries ${row.enquiries ?? 'unknown'}`)
  assert.equal(numbers.find(row => row.site === 'yelp').months.at(-1).enquiries, null)
  const left = await play.call('listing.compare')
  play.say(`Still to correct: ${left.differences.map(row => `${row.site_name} ${row.field}`).join(', ')}`)
  play.customer('Jon asks to be erased')
  await play.call('person.erase', { email: 'jon@example.invalid' })
  await job('A-209', 28, 'Jon', 'jon')
  await play.refused('request.prepare', { ref: 'A-209', site: 'google' }, 'opted_out')
  const { totals } = await play.call('request.list')
  play.say('Jobs: ' + Object.entries(totals).map(([state, number]) => `${number} ${state}`).join(', '))
}
