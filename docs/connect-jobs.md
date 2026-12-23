Connect the tool where your jobs are finished, such as Glove. Each finished job is then recorded here by itself, and its one request is prepared in the same words as every other.

## Connect it

The owner does this once.

1. Open **Requests** in Doorplate and choose **Connect the job tool**. It shows an address and a signing secret. The secret is shown only then.
2. Enter both in the job tool, where it asks for the review tool. In Glove that is **More**, **Team**, **Connected tools**.

Both tools need a public address, so this does not work with a local trial. If you lose the secret, make a new one. The earlier one stops working at once.

Ask from one place only. Glove can also send review emails itself. If you connect it here, switch those off in Glove, or a customer is asked twice.

## What arrives

A finished job brings the name, email, phone and kind of work that the job tool has. Doorplate records it and prepares the request for the one site that allows asking. If several sites allow it, or none, the job waits under **Requests** as not asked yet, and you or your agent choose. Doorplate still sends nothing. A person or your agent sends the request and records the proof.

- A customer with an open problem is asked like everyone else. Leaving out those who may be unhappy is not honest, so Doorplate does not use that report.
- A customer who wants no messages in the job tool is opted out here. That is final.
- A second job for the same customer on the same day is recorded and not asked again.
- If a finished job is undone before the request went out, the request may no longer be sent.

The same event never counts twice, so the job tool can send it again at any time.

## For another tool

Send a POST with a JSON body to the address. Sign it with two headers: `X-Orbit-Timestamp`, the present time in Unix seconds, and `X-Orbit-Signature`, the hex HMAC-SHA256 of the timestamp, a full stop and the exact body, made with the secret.

```json
{
  "eventId": "a stable id",
  "type": "job.finished",
  "subject": "Sweep one flue",
  "occurredAt": "2027-03-05T16:00:00Z",
  "email": "mara@example.com",
  "data": { "job": "your id of the job", "customer": "your id of the customer", "name": "Mara", "phone": "01632 960144", "service": "Sweep one flue", "doNotContact": false }
}
```

`customer.changed` carries `data.customer` with `doNotContact`, or `data.job` with `undone`. Status 200 means recorded. Status 401 means the signature or the connection is wrong, 409 that the same id came with other content, and 503 that you should send it again.
