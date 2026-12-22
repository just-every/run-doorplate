# Doorplate changelog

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
