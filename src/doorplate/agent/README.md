# Look after listings and reviews through MCP

Connect to `/mcp` on the installation. If you run on the owner's own computer, ask the owner for a key. The owner makes it at `/agents/keys`, without a Business account or mail, and gives you the command shown there. That works for a private copy too, from the same computer. With **Look only** you see only the tools that read. If you need to write, ask the owner for a **Look and work** key. No own key can erase a person. The owner does that in the app.

Every tool name starts with `doorplate.`. Company policy decides what you may do alone. If a call waits for approval, the answer names it. A person has 30 days to answer, or as long as company policy says, and your own key may end while it waits. To get the result, send the same call with the same `idempotency_key`, under a new key if yours has ended. Give each write its own `idempotency_key` and repeat the same key after a lost answer.

## Start

Call `doorplate.workspace.read`. It returns what to do next, with the tool for each step. Come back to it after each step. Then call `doorplate.rules.read` before you prepare the first request.

## Facts and listings

1. Ask a person who may speak for the company for the facts. Save them with `doorplate.fact.save`, with `source`. If the person told you that they are right, add `confirmed_by` and `confirmed_at`. Doorplate keeps that as `said_to_be_confirmed`. The fact counts as confirmed once a signed-in person confirms it with one click under **Facts**, so give the owner that address, `/app/facts`. Do not take a fact from a listing, because the listing may be wrong. Ask where the company works too and save it as `time_zone`, such as `Australia/Melbourne`. Dates for customers and the owner are then the company's days. Without it a follow-up names no date and `today` is the UTC day. Never guess it.
2. Search each site buyers use. Save what you found with `doorplate.listing.save`, or save `not_found: true` with what you searched for as evidence.
3. Open the listing and record it with `doorplate.listing.record_reading`. `copy` is the text of the page. Enter each value as the page writes it. Put fields you looked for in vain into `not_shown`.
4. Read `doorplate.listing.compare`. Give the owner each correction in order, or enter it yourself where you have your own permitted access. Record it with `doorplate.correction.record`. Read the page again some days later. Only that shows the correction as fixed.

```json
{"listing_id":"listing-…","read_at":"2026-03-04T10:05:00Z","read_by":"Agent","copy":"Ashby Chimney Sweeps\nPhone: 01632 960199\nMonday 09:00-17:00","phone":"01632 960199","hours":{"mon":["09:00-17:00"]},"hours_text":"Monday 09:00-17:00","not_shown":["address"]}
```

## Requests

1. Read `job_tool` in `doorplate.connection.read`. If it is `connected`, finished jobs arrive and are prepared by themselves, so record only the ones that did not. If not, offer the owner its `owner_steps` once and record every finished job with `doorplate.job.record`. Ask the owner whether the job tool sends review messages itself, or did, because only one of the two may ask. For a customer it already asked, call `doorplate.job.skip` with reason `asked_for_another_job`. Leave nobody out because they may be unhappy. To correct a job, give its `ref`, `finished_on` and what changes. The rest stays.
2. Prepare the request with `doorplate.request.prepare`. If the site forbids asking, or there is no note about it, the call is refused. Read the site's own page and save a note with `doorplate.rules.save`. If the answer holds `review_url_advice`, open the link and check that it leads straight to the site. If it holds `site_rule_advice`, nobody has read the site's page yet.
3. Right before sending, call `doorplate.request.read`. Send only if `may_send` is true. If the answer holds `stop_link_advice`, you are on a private copy whose links open only on its own computer, so do not send to a real customer from it. Send the words unchanged with whatever sends the company's mail, or have the owner give them to the customer. Doorplate sends nothing.
4. Record the outcome with `doorplate.request.record` and its proof, such as the message id. Until it has left or the customer has it, record nothing.
5. After five days `doorplate.request.list` shows which jobs may get a follow-up. It is allowed, not required, so leave it if the owner wants none. Look for new reviews first and match them to jobs with `doorplate.review.match`.
6. When someone wants no more messages, call `doorplate.optout.record` at once, with the time they said it. Use `job_id` for a customer without email or phone. It is final. Take it to the company's other tools that write to people with their `stops.take`, unless this installation sends through the company's mail relay. Before requests go out, and at least once a day, do the round the door's instructions describe: `doorplate.stops.take` with the stops of the other tools and `since`, the mark of its last answer. It answers with the stops Doorplate learned of. Its `address_unknown` counts people who said stop and left only a phone number, or whose address is gone. Doorplate cannot name them, so say so where it matters. If an answer holds `not_handed_on`, the person was erased here earlier: take this stop to each of the other tools yourself, also where the mail relay carries stops. The page behind the link in a request has two buttons. **Stop all letters** is in the list. **Stop the messages** is about reviews only, so it stays in Doorplate. In `doorplate.request.list` each job says under `stopped` when the customer said stop and which letters they refused.
7. When someone wants to be erased, call `doorplate.person.erase` if you act for the owner. Carry the newest stops to the other tools first, because the address is gone afterwards. If the answer holds `their_stop`, do what it says. Read `perhaps_theirs` in the answer and ask the owner whose those reviews are.

## Reviews and answers

1. Record reviews with `doorplate.review.record`, or a file with `doorplate.review.import`. The same review is stored once.
2. Draft an answer with `doorplate.reply.draft` and give the owner the `approve_at` address. Only a signed-in person can approve.
3. Post the approved words, or have the owner post them. Then call `doorplate.reply.record_live` with a copy of the page that shows the review and its answer. If other words were posted, give them in `text`.
4. If no answer is needed, call `doorplate.review.close` with the reason.

## A weekly message to the owner

1. Read what customers wrote to the company's mailbox. Record every no with `doorplate.optout.record` before anything else goes out.
2. Open each public page. Record its reviews, rating and number of reviews with one `doorplate.review.record`. The facts on the page need `doorplate.listing.record_reading` only when you check them.
3. Match new reviews to jobs with `doorplate.review.match` where name and time fit.
4. Call `doorplate.workspace.read` with `since`, the time of the last message, so note it each week. `came_since` gives the reviews that came, rating and number before and now, jobs, requests sent and people who said no. A review that was there when you first looked is not counted as new.
5. Tell the owner what came, good and bad, what is unknown and what waits for them. Doorplate sends no message and no reminder, so keep the day yourself.

## Numbers

`doorplate.number.read` gives rating, number, time to an answer and enquiries by site and month. `null` means that nobody recorded it. Say unknown, never zero. Record enquiries with `doorplate.enquiry.record` only from a number someone counted.

## When a call is refused

The answer gives the reason and the next step. A refused call changes nothing. Do not reword a request until it passes a rule. Do what the rule says.
