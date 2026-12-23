# Doorplate · Listings and reviews

Doorplate looks after what public listing and review sites say about a company: Google Business Profile, Yelp, Nextdoor, trade directories, G2, Capterra and others. An agent does the work and a person approves what is said in the company's name. No listing site has to be connected.

## Run a private copy

From an empty folder, `npx -y @runeditrun/rer dev just-every/run-doorplate` fetches the published version and starts it. It needs Node 22 or later. The first start can take ten minutes.

Or, with Node 22.20.0 and pnpm 10.12.4, run these commands in a fresh checkout.

```sh
pnpm install --frozen-lockfile
pnpm exec rer dev
```

Open the private `RER_OPEN` address on that computer. You are then signed in as the owner. Development suppresses email. Keep this address, configuration and exports private. Stop with `pnpm exec rer dev --stop`. For a deployment use the [operations guide](OPERATIONS.md).

## Let your own agent in

The agent on your own computer, such as Claude Code or Codex, can work in Doorplate with a key. You need no Business account and no mail. This works in a private copy and in a deployment.

1. Signed in as the owner, open **Agents**, then **Let your own agent in**. The page is `/agents/keys`.
2. Name the agent, choose what it may do and for how long, and make the key. **Look only** reads everything, also the names and contacts of customers and who said stop. **Look and work** also records and prepares, and takes in the stops that people said to your other tools, but cannot erase a person.
3. The key is shown once. Copy the command shown with it and run it on the computer where the agent runs. A private copy is reachable only from its own computer, so the agent must run there too.
4. Start a new session of the agent and ask it to look after your listings and reviews.

The same page shows each key and when it was last used, and stops it at once. **Pause** under **Agents** holds every agent. Nobody but the owner can make a key, so an agent asks the owner for one.

Under **Agents** you also choose what waits for your yes. Until you set **Ask first** there, an agent with a **Look and work** key acts without asking you. One thing always needs a person: approving an answer to a review. For customer contacts choose **Ask first** at **Reads or transfers sensitive information**. A waiting request names the job, not the customer, so ask the agent whom it means before you approve.

The agent begins with the tool `doorplate.workspace.read`, which names what to do next. Try a private copy with invented customers. Its links open only on its own computer, so a real customer could not use the link that stops the messages.

## Start with what you know

If you already know the company, put it into a private file. In the checkout, run `pnpm exec rer setup --answers FILE` before the first start:

```json
{ "company": { "name": "Ashby Chimney Sweeps", "timeZone": "Europe/London", "phone": "01632 960144", "website": "https://ashby.example",
  "hours": { "mon": "08:00-17:00", "sun": "closed" }, "offers": [{ "name": "Sweep one flue" }], "category": "Chimney sweep", "serviceArea": "Ashby, Moira" } }
```

Only this command reads this form. An agent reads the form of `doorplate.fact.save` in the tool's own description. These become the first business facts, marked as not confirmed. The owner still confirms them, the time zone and whether the address is public. A fact that is already on record stays.

## What it does

1. **Facts.** One record of name, phone, address or service area, hours, services and links, with who confirmed each and when.
2. **Listings.** You or your agent read a public page and record what it says, with a copy. Doorplate shows each difference with the exact correction, the costliest first. It counts as fixed when a later reading shows it.
3. **Requests.** One honest request for each finished job and at most one follow-up. Doorplate prepares the text. Your own mail or the owner sends it, and the proof is recorded. An opt-out is final.
4. **Reviews.** Each review once, from pasted text or a file. A person approves an answer, and it is live only with its address and a copy.
5. **Numbers.** Rating, number, time to an answer and enquiries by site and month. Unknown stays unknown.

## What it never does

It does not ask only customers thought to be happy or steer unhappy ones elsewhere. It offers nothing for a review, writes no review, posts as no customer and records no listing without evidence. These are product rules with a reason, and no setting changes them. Sites have their own rules about asking. Doorplate keeps them as dated notes with their source and prepares no request where a site forbids it.

## Work with an agent

[Let your own agent in](#let-your-own-agent-in), or connect one through a Business at `/mcp`. Ask it to look after your listings and reviews. The [agent guide](src/doorplate/agent/README.md) shows a month of work. To see one played from start to end with two invented companies, build and run:

```sh
pnpm build
pnpm play
```

## Finished jobs

The owner can [connect the tool that holds the company's jobs](docs/connect-jobs.md), such as Glove. Each finished job then arrives by itself and its request is prepared. Without it, you or your agent record each job.

## Limits

Doorplate opens no listing site, sends no message and posts nothing. There is no connection to Google Business Profile yet. [What one needs](docs/connect-google.md) is written down. One installation serves one company with one set of facts.

[Product contract](CONTRACT.md) · [Acceptance](ACCEPTANCE.md) · [Guides](docs/getting-started.md) · [Base duties](BASELINE.md)
