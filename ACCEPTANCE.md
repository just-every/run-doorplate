<!-- Generated from CONTRACT.md by contract-docs. Edit CONTRACT.md, then regenerate. -->

# Accept a Doorplate installation

The primary journey: The company's agent records the confirmed facts, reads each public listing and works through the differences in order of what they cost. It records each finished job, prepares one honest request, proves what was sent, records new reviews once, drafts a reply that a person approves and shows how the numbers move.

## Progress

| Tier | Done | Partial | Missing | Total |
| --- | ---: | ---: | ---: | ---: |
| Core | 11 | 0 | 1 | 12 |
| Agent surface | 0 | 0 | 0 | 0 |
| Later | 0 | 0 | 2 | 2 |
| Full target | 11 | 0 | 3 | 14 |

Judged from the code and tests at commit `a34b6d8ed4ab7a3342bba2c47ea651b503830935` (2026-12-22). Field proof register: 0 rows; 0 passed, 0 failed, 0 not run.

## Core

### Core · Facts and listings

#### FACT-001 — Keep one record of the business facts

Core · published · **done**

**Requirement.** Keep one current value for each of name, category, address, service area, phone, website, hours, services and links. Each version holds its source, who confirmed it and when. Only a signed-in person confirms a fact. What an agent was told is kept as that. A fact the company does not publish differs from a fact nobody has recorded. Earlier versions remain readable. What set-up was told about the company is on record from the first start, not confirmed, and replaces nothing.

**Acceptance.**

1. Record a phone number confirmed by the owner, then a corrected one. The current record shows the second with its source, person and time. The first stays in the history.
2. Mark the address as not published. The record says so, and a listing that shows an address is reported as a difference.
3. Set up with the name and phone of a company, then start. Both are on record as not confirmed. Correct one, then start again. The correction stays.
4. Let an agent save a fact and name the owner as the one who confirmed it. The fact is on record as not confirmed, with what the agent was told. The owner confirms it in the app with one click, and it counts as confirmed.

**Evidence.** `tests/doorplate.test.mjs`, `tests/open.mjs`
**Gap.** None.

#### LIST-001 — Record a listing as it was read

Core · published · **done**

**Requirement.** Record where the company is listed, or that a search found nothing. A reading keeps the address, the time, who read it and a copy of the text. Every value taken from a reading must occur in its copy. A field that was looked for and absent differs from one nobody looked at. A claimed listing needs evidence.

**Acceptance.**

1. Record a pasted Google listing. A phone number that is not in the pasted copy is refused with the reason.
2. Record that a search on another site found nothing. The site shows as missing with the search as evidence, never as a listing.

**Evidence.** `tests/doorplate.test.mjs`, `tests/play-month.mjs`
**Gap.** None.

#### LIST-002 — Correct the differences that cost most first

Core · published · **done**

**Requirement.** Compare the latest reading of each listing with the current facts. Show each difference with what the listing says, what it should say, where to change it, why it costs enquiries and who confirmed the fact. Order them by a stated rule. A correction is submitted when someone records it, and fixed only when a later reading shows it.

**Acceptance.**

1. A wrong phone number comes before a wrong opening hour, and both name the exact text to enter.
2. Record a submitted correction. It stays open until a later reading shows the right value, and then shows the time it was seen.

**Evidence.** `tests/doorplate.test.mjs`, `tests/play-month.mjs`
**Gap.** None.

### Core · Honest requests

#### RULE-001 — Know the rules before asking

Core · published · **done**

**Requirement.** Doorplate never asks only customers thought to be happy, steers unhappy ones elsewhere, pays or rewards for reviews, writes a review, posts as a customer or claims a listing it cannot show. Each rule is given with its reason and has no setting. Site rules are dated notes with their source. A request is refused where the current note says the site forbids asking, or where there is no note.

**Acceptance.**

1. Prepare a request for Yelp. It is refused with the note, its date and source, and no request exists. A starter note says that nobody read the page.
2. Add a personal line that offers a discount or asks only satisfied customers. It is refused with the reason.
3. Save a review link that is not an address of the site. The answer says so and why it matters.

**Evidence.** `tests/doorplate.test.mjs`, `tests/play-month.mjs`
**Gap.** None.

#### ASK-001 — Ask once, and at most once more

Core · published · **done**

**Requirement.** Record each finished job or good moment once. Prepare one request with the same neutral wording for everyone, and at most one follow-up after proof that the first was sent and a wait. Doorplate sends nothing: whatever sends the company's mail sends it, or the owner hands it over, and the outcome is recorded with evidence. Jobs that were never asked stay visible.

**Acceptance.**

1. Prepare the first request twice. The second call returns the first request. A follow-up before the first is proven sent, or a third request, is refused.
2. Record the same customer and day under another reference. It is refused unless it is stated to be another job. The same holds for a correction.
3. Leave a job unasked. It appears in the list of jobs that were not asked, with its reason or without one.

**Evidence.** `tests/doorplate.test.mjs`, `tests/play-month.mjs`
**Gap.** None.

#### ASK-002 — An opt-out is final

Core · published · **done**

**Requirement.** A customer can stop messages from the link in the message or by telling anyone at the company. No tool, setting or new record undoes it. It holds for every address and number that jobs connect with the person. Erasing a person removes their contact details, their reviews, their part of saved copies and calls about them that wait for approval. It leaves a one-way mark, so they are never asked again. Who told another tool of the company to stop gets no request either, and who tells Doorplate to stop is handed on to the other tools, through the company's mail relay where it has one. The link in a message first asks only about messages like it. That answer stays in Doorplate. Who chooses no letters at all is handed on.

**Acceptance.**

1. Open the link and confirm. No request can be prepared or read as ready to send for that person on any job. A send recorded later is kept and marked as sent after the opt-out.
2. Erase the person and record a new job with the same address. Asking is still refused.
3. Erase a person who wrote a review. Reading the page again brings neither the name nor the words back. Reviews on no job that may be theirs are named, not erased.
4. A customer without email or phone says stop. Their job is not asked.
5. Give Doorplate a stop said to another tool while a request to that person is prepared or waits for approval. It is not handed out, and the reason says where and when they said stop. The same stop again changes nothing, and a thousand people it has never seen are taken at once.
6. Read who said stop since a mark. Everybody Doorplate learned of since then is there, also with an earlier day. A stop kept only for a phone number is counted, not listed.
7. With a mail relay, a request is read as ready only after the relay said that the person did not stop. While the relay does not answer, it is not.

**Evidence.** `tests/doorplate.test.mjs`, `tests/open.mjs`
**Gap.** None.

#### ASK-003 — Finished jobs arrive by themselves

Core · published · **done**

**Requirement.** The owner connects the tool that holds the company's jobs with an address and a signing secret shown once. Each finished job it reports is recorded once and its request is prepared under the same rules as any other. A customer who wants no messages there is opted out here, whatever comes first and under whatever address a later job arrives. A person who was erased does not come back with name or contact. What a person decided about a job is not undone by a later report. A finished job that is undone before its request went out may no longer be asked about. A job that finished before the tool was connected is recorded without a request, because the tool may have asked this customer itself, and the owner is asked to decide. An open problem is no reason to leave a customer out.

**Acceptance.**

1. Report a finished job twice. One job and one prepared request exist. The same event with other content is refused.
2. Report a job with a wrong or outdated signature, or after the owner made a new secret. It is refused and nothing is recorded.
3. Report a customer who wants no messages, then a job that is undone. Neither request may be sent.
4. Report that a customer wants no messages, then their first job, then another with a new address. Neither is asked.
5. Report two jobs of one customer at the same moment. Both are on record and one request exists.
6. Report a job that finished before the tool was connected. It is on record without a request, and the overview says to ask the owner whether the tool asked this customer.

**Evidence.** `tests/doorplate.test.mjs`
**Gap.** None.

### Core · Reviews and answers

#### REVIEW-001 — Collect every review once

Core · published · **done**

**Requirement.** Record reviews from pasted text, a file or a connection, each once per listing. A changed review keeps its earlier versions. New reviews are shown to the owner and the agent until they are answered or closed.

**Acceptance.**

1. Paste a page with two reviews, then import a file that holds the same two and a third. Three reviews exist.
2. A review whose words are not in the pasted copy is refused.
3. Import an older file after a reviewer changed the review. The newer words stay.

**Evidence.** `tests/doorplate.test.mjs`, `tests/play-month.mjs`
**Gap.** None.

#### REPLY-001 — Answer with a person's approval

Core · published · **done**

**Requirement.** Draft a reply. A signed-in person approves the exact text. A reply is live only with the address, the time and a copy of the page that shows it with its review. A changed draft needs approval again.

**Acceptance.**

1. Draft and approve a reply, then record it live. The review shows the answer, its address and how long it took.
2. Record a reply that is not in the copy, or a copy that shows it only under another review. Both are refused.

**Evidence.** `tests/doorplate.test.mjs`, `tests/open.mjs`
**Gap.** None.

#### NUM-001 — Show how the numbers move

Core · published · **done**

**Requirement.** Show rating, number of reviews, answer time and enquiries by site and by month, with the source of each. A number nobody recorded is null with a reason. Change is shown only between two known values, and for enquiries only when the month is over. For a message to the owner, tell what came since a given day. A review that was on the page at the first look did not come since then, unless its own date says so. A page nobody read since then is unknown.

**Acceptance.**

1. Record readings in two months. The change in rating and number is shown. A month without a reading shows unknown.
2. Record enquiries for one site. Other sites stay unknown.
3. Before anyone recorded a review of a site, its reviews and answers are unknown, not zero.
4. Record a page with one review, and a week later the same page with two. Asked what came since the week began, Doorplate names only the second, with the rating and number before and now.

**Evidence.** `tests/doorplate.test.mjs`, `tests/play-month.mjs`
**Gap.** None.

### Agent surface

#### DOORPLATE-AGENT-001 — Do the whole job through MCP

Core · published · **done**

**Requirement.** An agent with standing access does every step above through the agent door, except the steps that belong to a person: approving a reply, posting on a site, sending with the company's own mail and opting out. Refusals name the reason and the next step. Company policy, Pause, Stop and withdrawal apply to every call.

**Acceptance.**

1. Starting from an empty installation and only the tools and their texts, an agent takes a company through one month.
2. Pause agents. A write is refused and changes nothing.

**Evidence.** `tests/play-month.mjs`, `tests/agent.test.mjs`
**Gap.** None.

### Core · Connections

#### CONNECT-001 — Read and answer through Google Business Profile

Core · target · **missing**

**Requirement.** With the owner's Google access, read the verified profile and its reviews and post an approved reply, using the same records as pasted text.

**Acceptance.**

1. Connect one verified profile. Its reviews arrive once, including those already pasted.
2. Post an approved reply once and read it back from the profile.

**Evidence.** None.
**Gap.** No connection exists. `src/doorplate/connections.ts` holds the seam and the steps for the owner.

## Agent surface

None.

## Later

### Later

#### FACT-101 — Several locations and special hours

Later · target · **missing**

**Requirement.** Keep facts for each location and for named dates such as holidays.

**Acceptance.**

1. Two locations with different phone numbers are compared with their own listings.

**Evidence.** None.
**Gap.** One installation keeps one set of facts and weekly hours.

#### REVIEW-101 — Tell the owner outside the app

Later · target · **missing**

**Requirement.** Send the owner a note when a new review arrives, through a channel they chose.

**Acceptance.**

1. A new review produces one note to the owner. Importing it again produces none.

**Evidence.** None.
**Gap.** New reviews show in the app and to the agent. Nothing is sent.

## Field proof register

No field outcomes are claimed. Every example uses invented companies.
