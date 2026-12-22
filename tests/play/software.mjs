// Quillstone, an invented maker of bookkeeping software with four people. Listed on G2, Capterra and a small directory.
import assert from 'node:assert/strict'

const g2 = 'https://g2.example/products/quillstone', capterra = 'https://capterra.example/p/quillstone', stack = 'https://stackfinder.example/quillstone'

export async function software(play) {
  const { at, date } = play
  let g2Page = 'Quillstone Ledger\nAccounting software\nWebsite: quillstone.example/old\n4.1 out of 5 (18 reviews)\nWhat it does: Invoicing, Bank import'

  await play.day(0, 'An empty installation')
  await play.next()
  play.owner('confirms the facts. The company publishes no phone and no address')
  await play.call('fact.save', { name: 'Quillstone', website: 'https://quillstone.example', category: 'Bookkeeping software', services: ['Invoicing', 'Bank import', 'VAT returns'], links: ['https://quillstone.example/help'],
    not_published: ['phone', 'address', 'hours', 'service_area'], source: 'Owner, in chat', confirmed_by: 'Rui Quill', confirmed_at: at() })
  const save = async (site, url, extra) => (await play.call('listing.save', { site, url, seen_at: at(10), ...extra })).listing.id
  const ids = {
    g2: await save('G2', g2, { review_url: g2 + '/reviews/start', ownership: 'claimed', evidence: 'The owner opened the vendor account.' }),
    capterra: await save('Capterra', capterra, { review_url: capterra + '/review', ownership: 'claimed', evidence: 'The owner opened the vendor portal.' }),
    stack: await save('Stackfinder', stack, { review_url: stack + '/add', evidence: 'Found by name.' }),
  }
  const readG2 = (name, website, services, rating, review_count) => play.call('listing.record_reading', { listing_id: ids.g2, read_at: at(11), read_by: 'Agent', copy: g2Page, name, website, category: 'Accounting software', services, rating, review_count })
  await readG2('Quillstone Ledger', 'quillstone.example/old', ['Invoicing', 'Bank import'], 4.1, 18)
  await play.call('listing.record_reading', { listing_id: ids.capterra, read_at: at(11), read_by: 'Agent', copy: 'Quillstone\nVisit website: https://quillstone.example\n4.5 (7)\nCategory: Bookkeeping software', name: 'Quillstone', website: 'https://quillstone.example', category: 'Bookkeeping software', rating: 4.5, review_count: 7 })
  await play.call('listing.record_reading', { listing_id: ids.stack, read_at: at(11), read_by: 'Agent', copy: 'Quillstone\nCall 01632 960777\nquillstone.example', name: 'Quillstone', phone: '01632 960777', website: 'quillstone.example' })
  const { differences } = await play.call('listing.compare')
  for (const row of differences) play.say(`${row.rank}. ${row.site_name}, ${row.field}: ${row.correction}`)
  assert.ok(differences.some(row => row.site === 'stackfinder' && row.field === 'phone'))
  play.owner('changes name, website and features in the G2 account')
  for (const [field, entered] of [['name', 'Quillstone'], ['website', 'https://quillstone.example'], ['services', 'Invoicing, Bank import, VAT returns']]) {
    await play.call('correction.record', { listing_id: ids.g2, field, entered, submitted_at: at(15), submitted_by: 'Rui Quill', evidence: 'The vendor account said: Saved, in moderation.' })
  }
  await play.next()

  await play.day(2, 'Who to ask')
  await play.call('rules.read')
  const moment = (ref, day, name, what) => play.call('job.record', { ref, kind: 'good_moment', finished_on: date(day), what, name, email: name.toLowerCase() + '@client.example.invalid' })
  await moment('CASE-81', 1, 'Lena', 'Solved a bank import case'); await moment('CASE-82', 1, 'Piet', 'Solved a login case'); await moment('REN-14', 2, 'Aya', 'Renewed for a year')
  await play.refused('request.prepare', { ref: 'CASE-81' }, 'invalid_arguments')
  await play.refused('request.prepare', { ref: 'CASE-81', site: 'Stackfinder' }, 'rule_refused')
  await play.refused('request.prepare', { ref: 'CASE-82', site: 'g2', personal_line: 'If you are not happy, write to us instead of posting.' }, 'rule_refused')
  await play.ask('CASE-81', { site: 'g2' }, 'Helpdesk'); await play.ask('CASE-82', { site: 'capterra' }, 'Helpdesk')
  play.owner('hands the third request over in a call')
  const { request_id } = await play.call('request.prepare', { ref: 'REN-14', site: 'g2', personal_line: 'You renewed for another year.' })
  await play.settle()
  await play.call('request.record', { request_id, outcome: 'handed_over', at: at(16), by: 'Rui Quill', evidence: 'Rui gave Aya the link during the call.' })

  await play.day(9, 'A file from G2')
  play.site('G2 shows the new name, website and features')
  play.customer('Lena and Aya write reviews')
  g2Page = 'Quillstone\nBookkeeping software\nWebsite: quillstone.example\n4.0 out of 5 (20 reviews)\nWhat it does: Invoicing, Bank import, VAT returns'
  await play.call('listing.record_reading', { listing_id: ids.g2, read_at: at(10), read_by: 'Agent', copy: g2Page, name: 'Quillstone', website: 'quillstone.example', category: 'Bookkeeping software', services: ['Invoicing', 'Bank import', 'VAT returns'], rating: 4, review_count: 20 })
  assert.equal((await play.call('listing.compare', { listing_id: ids.g2 })).differences.length, 0)
  play.owner('exports the reviews from the vendor account')
  const data = `Reviewer;Stars;Headline;Pros and cons;Submitted\nLena K.;3;Fine;"Import works again; support took two days.";${date(6)}\nAya S.;5;Solid;"VAT returns in minutes.";${date(8)}\n;4;;"";not a date\n`
  const imported = await play.call('review.import', { listing_id: ids.g2, format: 'csv', data, columns: { reviewer: 'Reviewer', rating: 'Stars', text: 'Pros and cons', posted_at: 'Submitted' }, source: 'G2 vendor account export', exported_at: at(9) })
  play.say(`${imported.new.length} new, refused rows: ${JSON.stringify(imported.rows_refused)}`)
  assert.equal(imported.new.length, 2)
  const [lena, aya] = imported.new.map(row => row.review_id)
  await play.call('review.match', { review_id: lena, ref: 'CASE-81' }); await play.call('review.match', { review_id: aya, ref: 'REN-14' })
  await play.call('reply.draft', { review_id: lena, text: 'Thank you, Lena. Two days was too long. We now answer import cases on the same day.' })
  await play.call('review.close', { review_id: aya, reason: 'Thanked in the call.' })
  await play.next()

  await play.day(11, 'The answer goes live')
  await play.approve(lena)
  play.owner('posts the answer on G2')
  await play.call('reply.record_live', { review_id: lena, url: g2 + '/reviews/1', read_at: at(15), read_by: 'Agent', posted_at: date(11), copy: 'Lena K. 3 stars. Import works again; support took two days. Quillstone answered: Thank you, Lena. Two days was too long. We now answer import cases on the same day.' })

  await play.day(20, 'A changed review and a follow-up')
  play.customer('Lena changes the review')
  const changed = await play.call('review.record', { listing_id: ids.g2, read_at: at(10), read_by: 'Agent', copy: 'Lena K. 5 stars. Import works again and support is quick now.', reviews: [{ reviewer: 'Lena K.', rating: 5, text: 'Import works again and support is quick now.', posted_at: date(19), edit_of: lena }] })
  assert.deepEqual([changed.new.length, changed.changed.length], [0, 1])
  await play.next()
  assert.equal((await play.call('review.read', { review_id: lena })).review.state, 'new')
  await play.call('review.close', { review_id: lena, reason: 'The first answer still fits.' })
  await play.ask('CASE-82', { follow_up: true }, 'Helpdesk')

  await play.day(29, 'The owner asks how the month went')
  await play.call('enquiry.record', { site: 'g2', month: play.month(29), number: 0, source: 'G2 vendor statistics, read by the owner' })
  const { sites } = await play.call('number.read', { months: 2 })
  for (const site of sites) for (const row of site.months) play.say(`${site.site_name} ${row.month}: rating ${row.rating ?? 'unknown'}, reviews ${row.review_count ?? 'unknown'}, days to an answer ${row.answer_days ?? 'unknown'}, enquiries ${row.enquiries ?? 'unknown'}`)
  assert.equal(sites.find(row => row.site === 'g2').months.at(-1).enquiries, 0)
  assert.equal(sites.find(row => row.site === 'capterra').months.at(-1).enquiries, null)
  const connection = await play.call('connection.read')
  play.say(`Google: ${connection.connections[0].state}. ${connection.connections[0].owner_steps.length} steps for the owner.`)
}
