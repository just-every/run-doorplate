# Doorplate operations

Start a fresh copy with `npx -y --cache .rer-home/npm @runeditrun/rer@0.2.282 dev just-every/run-doorplate`.
It clones Doorplate, installs dependencies, sets up a local owner and starts the app.
For later runs, enter `run-doorplate` and run `rer dev`. Run first-party operations
from the checkout root. `rer VERB` below means
`npx -y --cache .rer-home/npm @runeditrun/rer@0.2.282 VERB`, matching Doorplate's pin
in `package.json`. See [local commands](RUN-LOCALLY.md) and the
[command contract](SEED-COMMAND-CONTRACT.md) for flags and effects.

To install for a real owner instead, run the verbs yourself inside the checkout:

```sh
rer install
rer setup --owner-email you@example.com
rer dev
```

Supply the designated mailbox from company records through a private answers file or `--owner-email`. Open the printed `RER_OPEN` link to sign in as the owner. Development
and demo mail is silently suppressed. Stop `dev` with
`rer dev --stop` or Ctrl-C, and stop `preview` with
`rer preview --stop` before build or verification.

In dev and demo, invite a person and choose **Sign in as <name>** in operator
access or at `/signin`. The same one-click entry opens `/app` with their assigned
role. Each local browser profile first opens `RER_OPEN` for the checkout key
cookie. Mail is silently suppressed; there is no email-reading step.
## Finding older approvals and reviews

Sign in at `/agents`. Follow **Older approvals** and **Older reviews** independently. Each **Newest** link resets one queue. Keep cursors and decision links private. A cursor confers no access.

## Deployment checks

Before a deploy, run the tests for files you touched and `rer build`.
`rer verify` runs the whole suite in CI. With locked dependencies installed,
use the pinned CLI to generate Doorplate's offline plan:

```sh
rer deploy --dry-run --json
```

Version 0.2.282 builds locally and uses Base's `local-plan` for Doorplate's
`deploy.json`. Expect `"dryRun": true`, `"deployed": false` and
`"providerChecked": false`. The plan makes zero provider requests. Hosted
readiness still requires an owner-authorized deployment and evidence of upload
acceptance, hosted health and any required production mail delivery. Follow the
public [set-up guide](https://github.com/runeditrun/agent-harness/blob/main/skills/set-up/SKILL.md).

Use `rer describe` to inspect the checkout's actual
capabilities. `rer check --profile first-party` validates the
declared command contract; it does not run application journeys or contact a
provider.
## Local data and recovery

Setup and development use explicit owner identity and real local migrations.
Dev and preview use the same owner and canonical `.wrangler/state`. Local dev
sign-in uses the checkout’s private key; keep `RER_OPEN` private. Private
settings are kept in `.dev.vars` with mode 0600 and are not copied into build output.

To back up and restore a local installation, stop dev and preview before
exporting. Check that the export succeeded, keep the archive private and run
the import in an empty destination. See the [local recovery steps](RUN-LOCALLY.md#back-up-and-restore-this-installation).

```sh
rer export --output exports/installation.rer
# In the empty destination, restore the latest archive.
rer import --input /private/path/installation.rer --yes
```

When restoring an earlier archive, supply the latest trusted archive from the same installation
with `--journal /private/path/latest.rer`. Erasure and expiry advance the portability epoch.
An earlier archive is restored this way only if since then nobody said stop, nobody was erased, no contact
details expired and no approved answer was replaced. Otherwise Doorplate refuses before it writes anything.
Then restore the latest archive alone, without `--journal`. Never restore the earlier one alone to get
past the refusal. Archive files can hold contact information and mode 0600 does not provide encryption. Protect backups and the latest journal in encrypted independent storage.
Scheduling, off-host storage and disaster recovery remain duties of the installation operator.

Keep a private source reference and configuration backup. Stop writes before taking a database snapshot. Preserve all applied migration names and bytes. Restore to an empty target, validate owner access and revocations, then compare facts, listings, requests, reviews and opt-outs. Keep requests unsent until the comparison succeeds, because an older archive may lack a newer opt-out.
## Public routes

Two product routes work without a sign-in: `/stop/{token}` and `/api/doorplate/jobs`.

`/stop/{token}` is for customers. A message to a customer carries the link. Opening it changes nothing, because mail programs open links by themselves. One button stops messages about reviews, the other all letters of the company. The token identifies one request and shows no personal details. Keep request logs private, because they hold these addresses.

`/api/doorplate/jobs` takes finished jobs from the [connected job tool](docs/connect-jobs.md) and refuses everything it did not sign in the last five minutes. The owner makes the secret under **Requests**. It is stored sealed with `SESSION_SECRET` and is in no archive. After a restore, or after `SESSION_SECRET` changes, the owner makes a new one. Until then the job tool gets 401. Agent Pause does not stop these jobs, because they are only recorded and prepared. **Disconnect** does.

Everything under `/app` needs a signed-in person with a role in this workspace. `/mcp` is the agent door.

## Contacts and erasure

The Worker runs once an hour and removes the name, email and phone of jobs that finished more than 365 days ago. Verify on a real installation that the schedule runs. The owner can erase one person at any time in **Requests**.

Erasure removes the name, contact, what was done, proof notes, matched reviews and their words in stored page copies. One-way marks stay, made with a secret of this installation, so an erased person or someone who opted out is still recognised. Reviews that nobody matched to a job are public text and stay. Match a review to its job before erasing, or it is not found.

An action that waits for approval keeps its arguments at the agent door until it is decided. Decide or reject waiting approvals about a person before you erase them.

Opt-outs are never deleted. The database refuses it. After you restore an archive, record every opt-out that arrived after it was made, before anything is sent.

With a stop that holds for the whole company, the opt-out also keeps the email address, because the other tools need it to recognise the person. It is removed 365 days after it was recorded, and at once when the person is erased. The one-way mark stays.

If `MAIL_PROVIDER` is `rer`, Doorplate tells the relay at `MAIL_RELAY_URL` who said stop, after each change and once an hour, and asks it before a request to an email address is read as ready to send. If the relay cannot say it, because it does not answer, asks to wait, refuses the key or is not where the settings say, the request says so and is not ready. An erasure waits while the relay does not answer and has not heard this person's stop. Without the relay nothing is told or asked, and an agent carries the stops with `doorplate.stops.read` and `doorplate.stops.take`.

## Keys for the owner's own agent

An owner makes and stops keys at `/agents/keys`. No Business account and no mail is needed. A key is shown once and only its hash is stored. It is in no archive, so after a restore the owner makes a new one. It ends on its end date, when the owner stops it, or when the access of the person who made it changes. The default policy asks a person only before payments and before steps that need their own account at a provider. Under **Agents** the owner chooses what else waits for a yes.

In an installation paired with a Business, only a person who opened Doorplate from the Business, or signed in by mail or an identity provider, can decide a request, resume agents or make a key. The first claim and a session from before 0.1.4 do not count for that. Open Doorplate from the Business once. Reading, Pause and Stop always work.

Where Doorplate can send mail to the owner, a new key also needs a sign-in by mailed link, or an Open from the Business, within the last ten minutes. The page offers the link.

In a paired installation the owner can turn off imports of review files by agents, and on again, under **Records coming in** on **Agents**. They are on while the link to the Business holds. When that link ends they are off until the owner turns them on. The import form in the app stays open to people.

## Undo an update

Keep the previous Worker build and its assets. Pause agents, take an archive, then restore the previous build. Never rewind the database or remove a migration.

Going back from 0.1.6 to 0.1.5 changes nothing but the version number. 0.1.6 only added a picture to the listing. To go back to 0.1.4 or earlier, read on.

Going back from 0.1.5 to 0.1.4 undoes no migration. 0.1.4 opens, exports and restores the same data, all keys go on, and nobody who used either stop button, or whose stop was recorded or taken over, is asked. 0.1.4 has no `doorplate.stops.read` and `doorplate.stops.take` and does not ask or tell the mail relay. Do a last round of stops before you go back. Until you update again, ask the other tools and the relay who said stop before you send a request, and record each stop by hand under **Requests**. A fact that only an agent called confirmed shows as confirmed again. If you have to restore on 0.1.4, restore the newest archive alone.

Before going back from 0.1.4 to 0.1.3, take the archive on 0.1.4. 0.1.3 refuses to export or restore data that has migrations 0027 to 0029 (`migration_ledger:unknown`), so there is no new archive until you update again. 0.1.3 has no page for the owner's own keys and refuses every key with 401. An agent connected through a Business goes on. A request that an own key left waiting can still be approved there and then runs, so reject what you no longer want. After updating again, keys that were not stopped and have not ended work again.

After going back to 0.1.0, the owner does not answer requests made on 0.1.1 or later until the update is done again. On 0.1.0, a yes after the agent's key has ended closes the request for good and nothing runs. Requests left unanswered are good again after updating.

Before going back from 0.1.3 to 0.1.2, take the archive on 0.1.3. 0.1.2 refuses to export or restore data that has migration 0026 (`migration_ledger:unknown`), so there is no new archive until you update again. The two tables of finished jobs stay in the database unused, and the job tool gets 404. 0.1.2 does not look at the reason a job is not asked once its request is prepared, so it shows such a request as ready to send. Note the jobs marked "not asked, with a reason" before you go back and do not send theirs. After updating again, the job tool works with the same secret. What it could not deliver in between is recorded when it sends it again. What it does not send again, record by hand.

After going back from 0.1.2 to 0.1.1, the saved time zone stays but is not used: a follow-up and `today` name the UTC day again, so read a follow-up before it is sent. 0.1.1 does not know `time_zone`, so answer or reject waiting requests that save one before you go back.
