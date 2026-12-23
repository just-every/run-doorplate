# Doorplate: agent instructions

Doorplate is a Run Edit Run seed at just-every/run-doorplate with the run site run-doorplate.com: a product its company runs or
changes to fit. `rer VERB` means
`npx -y --cache .rer-home/npm @runeditrun/rer@PIN VERB`, `PIN` being the version in `package.json`.

## Launch for review

`rer dev` gives a local look and sets up a fresh checkout itself: allow ten minutes, rerun if it times out.
Give the owner `RER_READY`'s address; `RER_OPEN` is a credential for the owner alone. Stop it with
`rer dev --stop`.

## Set up for a company

Follow the public [set-up skill](https://github.com/runeditrun/agent-harness/blob/main/skills/set-up/SKILL.md)
for an authorized company installation. Keep provider inputs in private files and verify the actual installation
before reporting readiness. The README describes the isolated local trial.

## Change it

Read `CONTRACT.md`, then change anything to fit. Every private route and server function checks the session and role
itself. Applied migrations never change; schema changes go in new numbered files. CI runs `rer verify`. Keep the
[agent door](https://github.com/runeditrun/base/blob/main/modules/agent-door/ADOPTING.md) current.

## Update and data

[take-update](https://github.com/runeditrun/agent-harness/blob/main/skills/take-update/SKILL.md) merges a release;
a pin move is `node /path/to/base/foundation/pin-move.mjs --to VERSION`, then regenerate the source lock last.
Use the [archive and restore procedure](OPERATIONS.md) with the latest journal after contact erasure.

<!-- The sections above are Base's, regenerated from Base's foundation/template/AGENTS.md. Everything below is this seed's own and is kept as it is. -->

## Work on Doorplate

`src/doorplate` holds the product. Each job is one file with its rules and its storage: `facts.ts`, `listings.ts`,
`compare.ts`, `corrections.ts`, `requests.ts`, `people.ts`, `reviews.ts`, `replies.ts`, `numbers.ts`. `commands.ts` names
every command once. The agent door (`agent/`) and the pages (`app/`) call the same commands with the same schemas, so
change a rule in the command and never in one of its callers. `connections.ts` is the seam for a provider.
`stops/` records who said stop, hands it on to the company's other tools and takes theirs.
`job-tool.ts` takes the signed calls of the job tool and `job-events.ts` decides what each one means. `first-run.ts` puts
what `rer setup --answers` was told into the facts.

Keep these true in every change:

- Unknown is null with a reason. Never show it as zero.
- Prepared, submitted and approved are not sent, fixed and live. Each needs its own evidence.
- The rules in `rules.ts` have no setting. Do not add one.
- An opt-out has no way back, and a new record does not get around it.
- `reply.approve` belongs to a signed-in person. It is not an agent tool.
- Tools that write return no contact details. Only `doorplate.request.read` gives them, and `doorplate.stops.read` and
  `doorplate.stops.take` give the address of who said stop.
- `stops/company-stops.ts` is the same file in every tool of a company. Do not change it here alone.

After you change a tool, run `WRITE_SURFACE=1 node --experimental-strip-types --test tests/agent.test.mjs` to write
`agent-surface.json`. After you change `CONTRACT.md`, run `node src/base/contract-docs.mjs write`. Then play a month with
`pnpm play`. To use a running installation, follow the [agent guide](src/doorplate/agent/README.md).

Pinned reference: https://github.com/runeditrun/base/blob/95ba3ad68ef2100d558c61c47c2bfdd699c00327/TANSTACK-START-MIGRATION.md
Native-session/runtime evidence: https://github.com/runeditrun/base/tree/95ba3ad68ef2100d558c61c47c2bfdd699c00327/default-seed
