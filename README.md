# Doorplate · Listings and reviews

Doorplate looks after what public listing and review sites say about a company: Google Business Profile, Yelp, Nextdoor, trade directories, G2, Capterra and others. An agent does the work and a person approves what is said in the company's name. No listing site has to be connected.

## Run a private copy

With Node 22.20.0 and pnpm 10.12.4, run these commands in a fresh checkout.

```sh
pnpm install --frozen-lockfile
pnpm exec rer dev
```

Open the private `RER_OPEN` address on that computer. Development suppresses email. Keep this address, configuration and exports private. Stop with `pnpm exec rer dev --stop`. For a deployment use the [operations guide](OPERATIONS.md).

If you already know the company, put it into a private file and run `pnpm exec rer setup --answers FILE` first:

```json
{ "company": { "name": "Ashby Chimney Sweeps", "timeZone": "Europe/London", "phone": "01632 960144", "website": "https://ashby.example",
  "hours": { "mon": "08:00-17:00", "sun": "closed" }, "offers": [{ "name": "Sweep one flue" }], "category": "Chimney sweep", "serviceArea": "Ashby, Moira" } }
```

These become the first business facts, marked as not confirmed. The owner still confirms them, the time zone and whether the address is public. A fact that is already on record stays.

## What it does

1. **Facts.** One record of name, phone, address or service area, hours, services and links, with who confirmed each and when.
2. **Listings.** You or your agent read a public page and record what it says, with a copy. Doorplate shows each difference with the exact correction, the costliest first. It counts as fixed when a later reading shows it.
3. **Requests.** One honest request for each finished job and at most one follow-up. Doorplate prepares the text. Your own mail or the owner sends it, and the proof is recorded. An opt-out is final.
4. **Reviews.** Each review once, from pasted text or a file. A person approves an answer, and it is live only with its address and a copy.
5. **Numbers.** Rating, number, time to an answer and enquiries by site and month. Unknown stays unknown.

## What it never does

It does not ask only customers thought to be happy or steer unhappy ones elsewhere. It offers nothing for a review, writes no review, posts as no customer and records no listing without evidence. These are product rules with a reason, and no setting changes them. Sites have their own rules about asking. Doorplate keeps them as dated notes with their source and prepares no request where a site forbids it.

## Work with an agent

Connect an agent at `/mcp` and ask it to look after your listings and reviews. The [agent guide](src/doorplate/agent/README.md) shows a month of work. To see one played from start to end with two invented companies, build and run:

```sh
pnpm build
pnpm play
```

## Finished jobs

The owner can [connect the tool that holds the company's jobs](docs/connect-jobs.md), such as Glove. Each finished job then arrives by itself and its request is prepared. Without it, you or your agent record each job.

## Limits

Doorplate opens no listing site, sends no message and posts nothing. There is no connection to Google Business Profile yet. [What one needs](docs/connect-google.md) is written down. One installation serves one company with one set of facts.

[Product contract](CONTRACT.md) · [Acceptance](ACCEPTANCE.md) · [Guides](docs/getting-started.md) · [Base duties](BASELINE.md)
