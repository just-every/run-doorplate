# Doorplate changelog

## 0.1.6 — 2026-12-24

Doorplate's listing now shows a real picture of the **Overview**, so you can see, before you install it, what it tells you to work on first.

What changes for you:

- The picture shows an invented plumbing company: its next steps in order, which listings to correct, how many jobs were asked and the newest reviews.
- Doorplate itself works as in 0.1.5. No page, setting, permission or tool changes.

Updating: no database migration, and nobody has to sign in again. From 0.1.5 there is nothing to prepare. From 0.1.4 or earlier, read **Updating** under 0.1.5 below and under each version after yours.

Undoing to 0.1.5: restore the previous build. Nothing else changes back: data, keys, waiting requests and stops stay. To go back further, read **Undo an update** in `OPERATIONS.md`.

Known money faults: none is known. Doorplate moves no money, and its changelog and docs name none.

## 0.1.5 — 2026-12-23

A customer who tells any of your Run Edit Run tools to stop now gets no review request from Doorplate, and your other tools hear of a customer who tells Doorplate.

What changes for you:

- The page behind the link in a request has a second button, **Stop all letters**. The first, **Stop the messages**, is about reviews only and stays in Doorplate. A no that you, your agent or your job tool record stops all letters.
- If your mail goes through your company's mail relay, stops travel by themselves. Doorplate asks the relay before a request is ready to send. While the relay cannot say whether somebody stopped, the request is held back and says why.
- Without a relay your agent carries the stops, at least once a day, with `doorplate.stops.read` and `doorplate.stops.take`. The other tools need a version that has these two calls as well.
- **Requests** shows for each job which button the customer used and when. `doorplate.request.list` and `doorplate.outside.list` tell your agent the same.
- A **Look only** key can read who said stop. A **Look and work** key can also take the stops of other tools. Keys made before 0.1.5 keep what they could do, so make a new key for this.
- Only a signed-in person confirms a fact now, with one click under **Facts**. If an agent says that you confirmed something, the page shows it and asks you.
- The **Listings** page tells you to confirm a fact yourself. Before, it told the owner to ask the owner.
- Where mail reaches you, making a key asks for a fresh sign-in by mailed link, or an Open from the Business, within the last ten minutes.
- In a Doorplate paired with a Business you can turn off imports of review files by agents, under **Records coming in** on **Agents**. Once the link to the Business has ended they stay off until you turn them on.
- Recording a stop, or erasing a person, now says when Doorplate cannot hand the stop on, so that you or your agent take it to your other tools.
- With `--journal`, an earlier backup is restored only if nobody said stop, was erased or had their contact details removed since, and no yes to an answer was taken back. Otherwise Doorplate refuses before it writes anything and names the backup to restore alone.
- A refused call always brings its reason. Before, the connection could break instead.

Updating: no database migration. Nobody has to sign in again. Every call accepted on 0.1.4 stays accepted, and waiting requests, people, roles and keys stay. Facts that an agent recorded as confirmed by you ask you once more. Everything you confirmed in the app stays confirmed.

Undoing to 0.1.4: restore the previous build. No migration is undone, and every stop holds there too. 0.1.4 neither hands stops on nor hears of them. Until you have updated again, ask your other tools who said stop before you send a request, and record each stop by hand under **Requests**. A fact that only an agent called confirmed shows as confirmed again there. Keys made on 0.1.5 go on.

Known money faults: none is known. Doorplate moves no money, and its changelog and docs name none.

## 0.1.4 — 2026-12-23

The agent on your own computer can now work in Doorplate with a key you make in the browser. You need no Business account and no mail.

What changes for you:

- Open **Agents**, then **Let your own agent in**, at `/agents/keys`. Make a key and run the command shown with it on the computer where your agent runs. This also works in a private copy.
- A **Look only** key reads everything, also the names and contacts of customers, and changes nothing.
- A **Look and work** key also records facts, listings, jobs, opt-outs, reviews and numbers, prepares requests and drafts answers. It cannot erase a person.
- A **Look and work** key acts without asking you until you set **Ask first** at `/agents`. One thing always needs a person: approving an answer to a review. In a Doorplate paired with a Business, the Business sets what waits for a yes.
- You see each key with its last use. Stop ends one key at once, and what it asked for no longer runs. Pause holds every agent.
- The overview speaks to you as the owner, and a request from your agent that waits for your yes comes first. Before, it told the owner to ask the owner and did not mention the request.
- On a phone the menu shows every page. Before, it ran off the screen before **Agents**.
- `doorplate.outside.list` tells an agent which customers used the link that stops the messages, by id and time only.
- In a private copy Doorplate says that a customer could not open the stop link, so nobody sends a real request from there. Where a request may not be sent, its instructions now say so too.

Updating: three database migrations, `0027_business_open.sql`, `0028_agent_standing_approvals.sql` and `0029_outside_stops.sql`. They add two empty tables with their indexes and triggers and one index on opt-outs, and change no record. Apply them before the new Worker serves. In a Doorplate paired with a Business, each person who answers requests, resumes agents or makes keys opens Doorplate from the Business once, or signs in again by mail or an identity provider. Without a Business nobody has to sign in again. Waiting requests, people, roles and agents connected through a Business stay.

Undoing to 0.1.3: make an export on 0.1.4 before you go back. 0.1.3 refuses to export or restore data that has the new migrations. No migration is undone. 0.1.3 has no page for your own keys and refuses them, and an agent connected through a Business goes on. A request that such a key left waiting can still be approved there and then runs, so reject what you no longer want. After updating again, keys that you did not stop and that have not ended work again.

Known money faults: none is known. Doorplate moves no money, and its changelog and docs name none.

## 0.1.3 — 2026-12-23

Finished jobs now reach Doorplate by themselves from the tool that holds them, and your agent can tell you every week what came.

What changes for you:

- Connect your job tool, such as Glove, under **Requests**. Each finished job is recorded once and its one request is prepared, in the same words for everyone. A customer with an open problem is asked like everyone else. Doorplate still sends nothing itself.
- Nobody is asked who said no, in the job tool or here, was erased, or whose job was undone. The no also reaches their later jobs and jobs under another address. A job you marked as not to be asked stays that way.
- Jobs that finished before you connected the tool are recorded without a request, because the tool may have asked those customers itself. Doorplate asks you, and you or your agent prepare the request or leave the job out. Jobs more than 45 days old are left out.
- For a weekly message, `doorplate.workspace.read` takes `since`. It returns the reviews that came, the rating and number on each page before and now, jobs, requests sent and how often someone said no. Reviews that were there when a page was first recorded are not news, and a page nobody read is unknown.
- What `rer setup --answers` is told about the company now becomes its first business facts, for you to confirm. Before, set-up said "Company applied" and Doorplate held no company until someone saved a fact by hand. The address is not taken over, because it may be private: Doorplate asks.
- The overview starts with new reviews, those with one or two stars first, then answers that wait for a person or for posting.
- The text to customers says "Google" instead of "Google Business Profile". A category in the plural, such as "Chimney Sweeps", no longer counts as a difference.

Updating: one database migration, `0026_finished_jobs.sql`. It adds two empty tables and changes no record. An installation that was set up before keeps its facts. To give it the answers from set-up, run `rer setup --answers` again and deploy. A fact already on record stays as it is.

Undoing to 0.1.2: take a new archive before you go back. 0.1.2 refuses to export or restore data that has the new migration. There the job tool gets 404, and it works again once you have updated again. Jobs, requests and opt-outs stay and work, but 0.1.2 does not know which jobs were undone or left out after their request was prepared, and shows those requests as ready to send. So before going back, note the jobs marked "not asked, with a reason" under **Requests**, and do not send theirs. 0.1.2 also does not say that a job finished before the tool was connected.

Known money faults: none is known. Doorplate moves no money, and its changelog and docs name none.

## 0.1.2 — 2026-12-22

Customers, the owner and agents now read the date in the company's own time zone.

What changes for you:

- Save the time zone where the company works, under **Facts** or with `doorplate.fact.save` as `time_zone`, for example `Australia/Melbourne`. The overview and `doorplate.workspace.read` ask for it until it is saved.
- A follow-up says "On 3 June 2027 we asked". Before, it showed the UTC day, so before 10:00 in eastern Australia it named the day before, and after 20:00 in New York in summer the day after.
- Until the zone is saved, a follow-up names no day ("Earlier we asked") and Doorplate tells the agent why. It never guesses a zone.
- The day of a site note and of an opt-out in a refusal, `today`, the date a new job form starts with, days shown in the app and the check for the same customer on the same day use the same zone. Without it these stay UTC days, marked as UTC where a person or agent reads them, and the job form starts empty.
- With the zone saved, two records of one customer on the same company day are recognised also when one carries a time and the other only a date. If they really are two jobs, say `another_job`.
- A date somebody typed as a date stays as typed. Times shown with a clock time stay in UTC and say so. Months in the numbers are still UTC months.

Updating: no database migration. Save the time zone after updating.

Undoing to 0.1.1: the saved zone stays but is not used, so follow-ups name the UTC day again. Read a follow-up before it is sent, and answer or reject waiting requests that save a time zone before you go back. Undoing to 0.1.0: do not answer requests made on 0.1.1 or later until you have updated again. On 0.1.0, a yes after the agent's key has ended closes the request for good and nothing runs.

Known money faults: none is known. Doorplate moves no money, and its changelog and docs name none.

## 0.1.1 — 2026-12-22

When an agent needs a person's yes, the person now has 30 days to answer, or as long as company policy says.

What changes for you:

- A waiting request no longer ends with the agent's sign-in key, about five minutes after it was made. Answer it the same day or three weeks later.
- A yes runs the act once, also when two yeses arrive or the yes is late. After the deadline it has expired and nothing runs.
- A no, Stop, unpairing, or revoking the key, the agent or your consent still ends the agent's authority at once. After you revoke an agent in the app or unpair, a request can still show as waiting; a yes then closes it and nothing runs.
- A policy that forbids the act by the time you say yes stops it.
- A request keeps what the agent sent, which can include customer contact details. As before, those are removed a year after its deadline, and the deadline can now be 30 days out. Erasing a person still closes a waiting request.
- A policy you saved with a shorter wait keeps it. The earlier quick setup form wrote one day (`P1D`): change the wait to `P30D` to get 30 days.

Updating: requests already waiting keep their short deadline, and an expired one stays expired. The agent asks again and the new request waits 30 days. No database migration.

Undoing to 0.1.0: requests made on 0.1.1 stay listed, but do not answer them until you have updated again. On 0.1.0, a yes after the agent's key has ended closes the request with `approval_authority_lost`, nothing runs, and it stays closed after you update again. Requests you leave unanswered are good again after updating. 0.1.0 also refuses keys longer than 15 minutes, so an agent signed in with a longer one has to sign in again.

Known money faults: none is known. Doorplate moves no money, and its changelog and docs name none.

Parts taken from Base rer-v0.2.275: the agent door's approval wait and the access revocation endpoint.

## 0.1.0 — 2026-12-22

Doorplate keeps one record of business facts, compares public listings with it, prepares one honest review request for each job, collects reviews once, keeps approved replies with their proof and shows the numbers by site and month.

First version. Install with an empty store and apply migrations 0001 to 0025.
