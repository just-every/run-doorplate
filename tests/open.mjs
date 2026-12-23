// Hosted isolated proof. Never expose the private development entry in logs.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { openRunSite } from './run-site.mjs'
import { chromium } from '@playwright/test'

const rer=(...args)=>execFileSync('pnpm',['exec','rer',...args],{encoding:'utf8',stdio:'pipe',timeout:360000})
let browser
try {
  const output=rer('dev')
  const address=output.match(/^RER_OPEN (\S+)/m)?.[1]
  if(!address || !['localhost','127.0.0.1'].includes(new URL(address).hostname)) throw Error('Local owner entry missing')
  const origin=new URL(address).origin
  browser=await chromium.launch()
  await openRunSite(browser, output.match(/^RER_SITE (\S+)/m)?.[1])
  const page=await browser.newPage()
  await page.goto(address)
  await page.waitForURL(url=>url.pathname==='/app')
  const picture = process.env.PICTURES
  const show = async (name, width) => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' is wider than the screen')
    if (picture) await page.screenshot({path:`${picture}/${name}-${width}.png`,fullPage:true})
  }
  const act = name => page.locator(`form[action="/app/do/${name}"]`)
  const fill = async (form, values) => {
    for (const [name,value] of Object.entries(values)) {
      const field = form.locator(`[name="${name}"]`).first()
      if (value === true) await field.check()
      else if (await field.evaluate(node => node.tagName) === 'SELECT') await field.selectOption(value)
      else await field.fill(value)
    }
    await form.locator('button').last().click()
    await page.getByRole('status').waitFor()
  }
  const open = async (path, summary) => {
    await page.goto(origin + path)
    if (summary) await page.getByText(summary,{exact:true}).first().click()
  }
  if (picture) for (const width of [1440,390]) { await page.setViewportSize({width,height:900}); await open('/app'); await show('empty',width) }
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:900})
    const wide = width === 1440, site = wide ? 'Google' : 'Sweep Finder', ref = 'J-' + width, customer = `mara${width}@example.invalid`
    if (wide) {
      await open('/app/facts','Name and category')
      await fill(act('fact.save').nth(0),{name:'Ashby Chimney Sweeps',category:'Chimney sweep',confirm:true})
      await open('/app/facts','Phone and website')
      await fill(act('fact.save').nth(1),{phone:'01632 960144',website:'https://ashby.example',confirm:true})
      await open('/app/facts','Hours')
      await page.locator('summary',{hasText:/^Hours$/}).click()
      await fill(act('fact.save').nth(4),{'hours.mon':'8:00 - 17:00','hours.sat':'closed',confirm:true})
      await open('/app/facts','Do not publish something')
      await fill(act('fact.save').nth(6),{not_published:true})
    }
    await open('/app/facts'); await show('facts',width)
    await open('/app/listings','Add a listing')
    const address = `https://${wide ? 'maps' : 'finder'}.example/ashby`
    await fill(act('listing.save'),{site,url:address,review_url:address+'/review',evidence:'Found under Hexham.'})
    await page.locator('tbody').getByRole('link',{name:wide ? 'Google Business Profile' : site}).click()
    await fill(act('listing.record_reading'),{copy:'Ashby Chimney Sweeps\n3 Mill Lane, Hexham\nPhone 01632 960199\nMonday 09:00-17:00\n4.6 (12)',
      name:'Ashby Chimney Sweeps',address:'3 Mill Lane, Hexham',phone:'01632 960199',rating:'4.6',review_count:'12'})
    await show('listing',width)
    await open('/app/listings')
    const wrong = page.locator('ol.list > li',{hasText:'Replace "01632 960199" with "01632 960144"'}).filter({hasText:site}).first()
    await wrong.waitFor()
    await wrong.locator('summary').click()
    await fill(wrong.locator('form'),{submitted_by:'Ines',evidence:'The site said: under review.'})
    await page.getByText('submitted, not seen live yet').first().waitFor()
    await show('listings',width)
    if (!wide) {
      // A site without a note is never chosen, so the owner is offered Google alone.
      await open('/app/requests')
      assert.equal(await page.locator('option[value="sweep-finder"]').count(),0)
    }
    await open('/app/requests')
    await fill(act('job.record'),{ref,finished_on:wide ? '2026-03-02' : '2026-03-03',what:'Swept two flues',name:'Mara',email:customer})
    await page.locator('li',{has:page.getByRole('heading',{name:ref})}).getByText('Prepare the request').click()
    await fill(act('request.prepare').first(),{personal_line:'We swept the two flues.'})
    await page.getByText('May be sent. Checked now.').waitFor()
    await page.getByText('Send to real customers only from an installation they can reach.').waitFor()
    const words = await page.locator('#text').textContent()
    await show('request',width)
    await fill(act('request.record'),{outcome:'sent',evidence:'Message id <1@mail.example.invalid>'})
    await page.getByText('Message id <1@mail.example.invalid>').waitFor()
    await open('/app/requests'); await show('requests',width)
    await open('/app/reviews')
    await fill(act('review.record'),{copy:`Mara ${width}: On time and tidy on day ${width}.`,review_reviewer:'Mara '+width,review_rating:'5',review_text:`On time and tidy on day ${width}.`})
    const review = page.locator('li',{has:page.getByRole('heading',{name:'Mara '+width})})
    await review.getByText('Write an answer').click()
    await fill(review.locator('form[action="/app/do/reply.draft"]'),{text:`Thank you, Mara. ${width}`})
    await fill(review.locator('form[action="/app/do/reply.approve"]'),{})
    await fill(review.locator('form[action="/app/do/reply.record_live"]'),{copy:`Mara ${width}. Answer: Thank you, Mara. ${width}`})
    await review.getByText('answered',{exact:true}).waitFor()
    await show('reviews',width)
    await open('/app/numbers')
    await fill(act('enquiry.record'),{site,number:'14',source:'Call log'})
    await show('numbers',width)
    // The customer uses the link in the message. Opening it does nothing. The button does.
    const visitor = await browser.newPage({viewport:{width,height:900}})
    await visitor.goto(words.match(/http\S+\/stop\/\w+/)[0])
    if (picture) await visitor.screenshot({path:`${picture}/stop-${width}.png`})
    await open('/app/requests?state=opted_out')
    assert.equal(await page.getByRole('heading',{name:ref}).count(),0)
    await visitor.getByRole('button',{name:'Stop the messages'}).click()
    await visitor.getByRole('heading',{name:'Done'}).waitFor()
    await visitor.close()
    await open('/app/requests?state=opted_out')
    await page.getByRole('heading',{name:ref}).waitFor()
    await fill(act('person.erase'),{email:customer})
    await open('/app/requests')
    await page.locator('li',{has:page.getByRole('heading',{name:ref})}).getByRole('link').first().click()
    await page.getByText('Do not send.').waitFor()
    assert.ok(!(await page.locator('main').textContent()).includes(customer))
    await open('/app'); await show('overview',width)
    for (const tab of await page.locator('.tabs a').all()) {
      const { x, width: size } = await tab.boundingBox()
      assert.ok(x >= 0 && x + size <= width, `${await tab.textContent()} is cut off in the menu at ${width}`)
    }
    console.log('Facts, listing, correction, request, review, answer, numbers, opt-out and erasure passed at',width)
  }
  // The owner lets an agent in from the overview, without a Business or mail, and stops it.
  const makeKey = async access => {
    await open('/app')
    await page.getByRole('link',{name:'Let your own agent in'}).click()
    await page.getByLabel('Name of the agent').fill(access)
    await page.locator(`input[name="access"][value="${access}"]`).check()
    await page.getByRole('button',{name:'Make key'}).click()
    await page.getByRole('heading',{name:'Your key is ready'}).waitFor()
    return {address:await page.locator('#key-address').textContent(),token:await page.locator('#key-token').textContent()}
  }
  const call = async ({address,token},name,args={}) => {
    const response = await fetch(address,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',accept:'application/json, text/event-stream'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'doorplate.'+name,arguments:args}})})
    return response.status === 200 && !(await response.json()).result.isError ? 'done' : response.status
  }
  const look = await makeKey('look'), work = await makeKey('work'), fact = {category:'Chimney sweep',source:'Owner'}
  assert.equal(await call(look,'workspace.read'),'done')
  assert.equal(await call(look,'fact.save',{...fact,idempotency_key:'look'}),403)
  assert.equal(await call(work,'fact.save',{...fact,idempotency_key:'work'}),'done')
  await open('/agents/keys')
  page.once('dialog',dialog => dialog.accept())
  await page.getByRole('button',{name:'Stop work'}).click()
  await page.getByRole('button',{name:'Stop work'}).waitFor({state:'detached'})
  await page.getByRole('button',{name:'Stop look'}).waitFor()
  assert.equal(await call(work,'workspace.read'),401)
  assert.equal(await call(look,'workspace.read'),'done')
  console.log('Own keys passed: look reads only, work writes, a stopped key is refused and the other goes on')
  rer('dev','--stop')
  const plan=rer('deploy','--dry-run','--json').trim().split('\n')
    .map(line=>JSON.parse(line)).find(event=>event.event==='result')
  assert.ok(plan)
  assert.equal(plan.dryRun,true)
  assert.equal(plan.deployed,false)
  assert.equal(plan.providerChecked,false)
  console.log('Offline application deploy plan passed with providerChecked=false')
} catch(error) {
  const message=String(error.message).split('\n')[0].replace(/https?:\S+/g,'[address]')
  console.error(error.name,message.slice(0,160))
  process.exitCode=1
} finally {
  await browser?.close()
  try {rer('dev','--stop')} catch {console.error('Could not stop development copy');process.exitCode=1}
}
