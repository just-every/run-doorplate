An agent reaches Doorplate through its MCP address, `/mcp` on your installation. You decide in company policy what it may do alone and what needs approval. **Agents** in the app shows what it did.

## Let your own agent in

The agent on your own computer needs only a key. You need no Business account and no mail. Open **Agents**, then **Let your own agent in**. Choose **Look only** or **Look and work**, make the key and run the command shown with it on the computer where the agent runs. A private copy is reachable only from its own computer.

You see each key there with its last use, and you can stop it at once. A stopped key does nothing more, and what it asked for no longer runs. Your other keys go on. No key can erase a person. **Look only** also reads the names and contacts of customers.

Under **Agents** you choose what waits for your yes. For customer contacts choose **Ask first** at **Reads or transfers sensitive information**. That covers recording a job, preparing a request, reading it to send it and recording an opt-out. A waiting request names the job and leaves the customer's contact out, so ask the agent whom it means before you approve. After the first save you change these choices under **Edit policy document**, in the same list.

## What the agent does

It reads what needs doing with `doorplate.workspace.read`. It opens your public pages with its own browser, or asks you to paste them, and records what they say with a copy. It compares them with your facts and tells you the exact correction. It records finished jobs, prepares requests, collects reviews and drafts answers. If you use other Run Edit Run tools that write to people, it carries between them who said stop, unless your mail relay does. A **Look only** key reads who said stop. A **Look and work** key also takes the stops of the other tools. A key made before version 0.1.5 can do neither, so make a new one for this.

## What stays with a person

A person approves each answer to a review in the app. A person, or your own mail system, sends each request. A person signs in to a listing site to correct it or to post an answer, unless your agent has its own permitted access there. A customer decides alone what to write, and whether to stop messages.

When your policy makes an agent's act wait for approval, you have 30 days to answer, or as long as the policy says. A yes runs the act once. A no, Stop, unpairing, revoking the key, agent or consent, or a policy that now forbids the act means it does not run.

## What no agent and no setting can do

Doorplate does not leave out customers who may be unhappy, offer anything for a review, write a review, post as a customer or record a listing without evidence. An opt-out cannot be undone. These are rules with a reason, and `doorplate.rules.read` gives both.

## Evidence

Prepared is not sent, submitted is not fixed and approved is not live. Each step needs its own proof. If something is unknown, Doorplate says unknown. It never shows zero for it.
