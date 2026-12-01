# Vendor Desk (MERN)

Automated vendor onboarding: a submission goes in, four rule stages run live, and out comes
**approved / pending / rejected** with the reasoning and a drafted reply to the vendor.
Pending cases can be decided by a person (with a required note) or resubmitted with fixes.

- **MongoDB + Mongoose** stores every run, the vendor master, and the audit trail
- **Express** runs the rule engine and streams stage results to the browser
- **React (Vite)** gives the live run view and the records dashboard
- **Gemini API** reads uploaded PDFs/images and fills the form. The decisions themselves come from plain, readable rules, never from the model
- No authentication, by design

## Run it

Prerequisites: Node 18+, a running MongoDB (local or Atlas), a Gemini API key from https://aistudio.google.com/apikey

```bash
npm run install:all
cp server/.env.example server/.env      # then set MONGODB_URI and GEMINI_API_KEY
npm run dev
```

Open http://localhost:5173 (API on http://localhost:5000).

Check the rules without a database or API key: `npm test`

## Project layout

```
server/src
  index.js            Express app, Mongo connection, seeds the vendor master
  models/             Run (audit record), Vendor (existing vendors for duplicate checks)
  lib/validate.js     The rule engine: 4 stages, decide(), draftEmail()
  lib/gemini.js       Document reading with model fallback and retries
  lib/samples.js      Demo scenarios
  routes/runs.js      Streaming review, records, human review, reset
  routes/extract.js   Upload endpoint (multer) that calls Gemini
client/src
  pages/              Records, New review, Record detail, Rulebook
  components/         Stage cards, progress rail, review actions
```

## The four stages

| Stage | What it checks |
|---|---|
| Completeness | Required fields and the three required documents |
| Format validation | Tax ID per country (GSTIN, EIN, VAT), email, IFSC/routing/IBAN checksum |
| Cross-reference | Bank holder and every document name against the legal name (suffix-insensitive fuzzy match), IBAN country vs declared country |
| Risk screening | Sanctions list, duplicate tax ID, duplicate bank account, free email domains |

Outcome rule: any **block** means rejected; any **fail/warn** means pending; otherwise approved.

## Demo scenarios (buttons on the New review page)

| Scenario | Expected | Why it is interesting |
|---|---|---|
| Clean submission | approved | "Pvt Ltd" vs "PRIVATE LIMITED" still matches |
| Incomplete form | pending | Missing tax ID and bank letter produce a numbered ask to the vendor |
| Wrong tax ID format | pending | A US EIN given for an Indian vendor |
| Bank name mismatch | pending | Account belongs to a different party: a fraud signal |
| Bank change, known vendor | pending | Same vendor, new account. Not a duplicate, but a classic payment-fraud pattern |
| Duplicate bank account | rejected | Account already belongs to another vendor |
| Sanctions hit | rejected | Hard block, escalated, reason never shared with the vendor |

## API

| Method | Path | Purpose |
|---|---|---|
| POST | /api/runs | Run a review (newline-delimited JSON stream of stage events) |
| GET | /api/runs | List records |
| GET | /api/runs/:id | One record, with resubmission links |
| POST | /api/runs/:id/review | Human approve/reject with a required note (atomic) |
| DELETE | /api/runs | Clear all records |
| POST | /api/extract | Upload up to 5 files, Gemini returns a filled submission |
| GET | /api/samples, /api/rules | Demo scenarios and rule reference |

## Assumptions

- Three documents are required: incorporation certificate, tax certificate, bank letter
- Supported countries: IN, US, GB, DE. Anything else goes to manual review
- The sanctions list is a small built-in sample, and the vendor master is seeded with one vendor (Globex Supplies Ltd) so duplicate detection can be demonstrated
- Emails are drafted, not sent
