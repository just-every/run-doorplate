# Set up Doorplate

Run the [private setup](README.md) or use the declared setup fields in `rer-setup.json`. Choose a company owner and use an origin the company controls. Confirm the installed name, sign-in and public origin first, because each request to a customer carries a stop link on that origin.

Then gather the business facts from someone who may speak for the company: name, phone, website, address or service area, hours and services. Record who confirmed them and when. List the sites where buyers look, open each listing and record what it says. Leave anything nobody knows out. It then shows as unknown.

An agent can do this through `/mcp`. The owner makes it a key at `/agents/keys`, or it uses the existing company connection. The [agent guide](src/doorplate/agent/README.md) shows the steps. People control policy and Pause in the agent settings. Never put customer lists, credentials or exports into the source repository.
