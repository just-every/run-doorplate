An agent reaches Doorplate through its MCP address, `/mcp` on your installation. You decide in company policy what it may do alone and what needs approval. **Agents** in the app shows what it did.

## What the agent does

It reads what needs doing with `doorplate.workspace.read`. It opens your public pages with its own browser, or asks you to paste them, and records what they say with a copy. It compares them with your facts and tells you the exact correction. It records finished jobs, prepares requests, collects reviews and drafts answers. If you use other Run Edit Run tools that write to people, it carries between them who said stop, unless your mail relay does. For that its key needs `stops:read` and `stops:write`.

## What stays with a person

A person approves each answer to a review in the app. A person, or your own mail system, sends each request. A person signs in to a listing site to correct it or to post an answer, unless your agent has its own permitted access there. A customer decides alone what to write, and whether to stop messages.

When your policy makes an agent's act wait for approval, you have 30 days to answer, or as long as the policy says. A yes runs the act once. A no, Stop, unpairing, revoking the key, agent or consent, or a policy that now forbids the act means it does not run.

## What no agent and no setting can do

Doorplate does not leave out customers who may be unhappy, offer anything for a review, write a review, post as a customer or record a listing without evidence. An opt-out cannot be undone. These are rules with a reason, and `doorplate.rules.read` gives both.

## Evidence

Prepared is not sent, submitted is not fixed and approved is not live. Each step needs its own proof. If something is unknown, Doorplate says unknown. It never shows zero for it.
