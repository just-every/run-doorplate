Connect the tool where your jobs are finished, such as Glove. Each finished job is then recorded here by itself, and its one request is prepared in the same words as every other.

## Connect it

The owner does this once.

1. Open **Requests** in Doorplate and choose **Connect the job tool**. It shows an address and a signing secret. The secret is shown only then.
2. Enter both in the job tool, where it asks for the review tool. In Glove that is **More**, **Team**, **Connected tools**.
3. Switch off review messages in the job tool itself. Doorplate cannot see them, so a customer would be asked twice. If they were on before, tell your agent since when.

Both tools need a public address, so this does not work with a local trial. If you lose the secret, make a new one. The earlier one stops working at once.

## What arrives

A finished job brings the name, email, phone and kind of work that the job tool has. Doorplate records it and prepares the request for the one site that allows asking. If several sites allow it, or none, the job waits under **Requests** as not asked yet, and you or your agent choose. Doorplate still sends nothing. A person or your agent sends the request and records the proof.

## Who is asked, and who is not

- A customer with an open problem is asked like everyone else. Leaving out those who may be unhappy is not honest, so Doorplate does not use that report.
- A customer who wants no messages in the job tool is opted out here, also for later jobs and when the word comes before the first job. That is final.
- Someone you erased stays erased. A later job of theirs is recorded without name and contact, and is not asked.
- If you or your agent marked a job as not to be asked, it stays that way when the job tool reports it again.
- A second job for the same customer on the same day is recorded and not asked again. A job on another day has its own request. Right before it is sent, your agent sees when this customer was asked before.
- If a finished job is undone before the request went out, the request may no longer be sent.
- A new job tool may send its whole past. A job that finished before you connected the tool is recorded without a request, because the tool may have asked that customer itself. You or your agent prepare it, or leave it out. A job more than 45 days old is left out by itself.

## For another tool

Send a POST with a JSON body to the address. Sign it with two headers: `X-Orbit-Timestamp`, the present time in Unix seconds, and `X-Orbit-Signature`, the hex HMAC-SHA256 of the timestamp, a full stop and the exact body, made with the secret. A signature is good for five minutes.

```json
{
  "eventId": "a stable id of this event",
  "type": "job.finished",
  "occurredAt": "2027-03-05T16:00:00Z",
  "email": "mara@example.com",
  "data": {
    "job": "your id of the job",
    "customer": "your id of the customer",
    "name": "Mara",
    "phone": "01632 960144",
    "service": "Sweep one flue",
    "doNotContact": false
  }
}
```

The job is recorded under `data.job`. If someone recorded the same job here by hand, use the same number, or it counts as another job.

Send `customer.changed` when something changes later. With `data.customer` and `doNotContact` true, the customer is not asked again. With `data.job` and `undone` true, that job is not asked about.

The same event never counts twice, so send it again until the answer is 200. These answers mean something else:

- 401: the signature is wrong or too old, or the tool is no longer connected.
- 409: the same `eventId` came before with other content.
- 503 or no answer: send the same body again, with a new timestamp and signature.
- 400: the body is not right. The answer says what to change.
