# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

### Prompt 2:
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the architecture diagrams, booking state machine, Node HTTP router/server, configuration, startup script, and tests.
- **What came back:** A layered architecture document, explicit booking transitions, static-file HTTP server, `/health` route, startup configuration, and `node:test` coverage.
- **What was wrong (or "nothing"):** The first server draft relied on an implicit response/request property for HEAD handling and had redundant error-status logic; both were simplified. Added a regression test proving static requests cannot escape `public/`.

## Build 4

### Prompt 1: Build 4 prompt (docs/build-4.md)
- **What I asked:** The Build 4 prompt: an in-memory repository, event and booking services, a mock payment gateway, the API routes, `docs/api-examples.md` and API tests that start the real server.
- **What came back:** `src/repositories/memory.js`, `src/services/eventService.js`, `src/services/bookingService.js`, `src/lib/mockPaymentGateway.js`, `src/http/routes.js`, wiring in `src/server.js`, an error-code-to-status map in `src/http/app.js`, `docs/api-examples.md` and `test/api.test.js`.
- **What was wrong (or "nothing"):** In the Build 3 code, every DomainError came back as 400, so `SOLD_OUT` and `NOT_FOUND` would have had the wrong status; added one code-to-status map in `app.js`. The validation helpers lived privately inside `inventory.js`, so reusing them meant moving them to `src/domain/validation.js` rather than copying. Known gap left on purpose: two bookings at the same moment can both take the last seat (Build 5). *(My own review: add what you find when you read the code.)*
- **Rules I was unsure about:** whether `venue` is required (kept optional, as in Build 2); whether a stranger paying someone else's booking should get 403 or 404 (chose 403 `FORBIDDEN`); added `unpublish`, `GET /api/events/:id` and `GET /api/bookings/:reference`, which the prompt did not list but S04 and the curl examples need.

## Build 5

### Prompt 1: move to SQLite and reproduce the problem (docs/build-5.md)
- **What I asked:** `src/db/schema.sql` and `src/db/connection.js` on `node:sqlite`, a SQLite repository with the same methods as `memory.js`, `scripts/seed.js`, and `scripts/oversell-demo.js` firing 50 bookings at the last seat with `Promise.all`.
- **What came back:** The schema (users, events, ticket_tiers, bookings with PRIMARY KEY, FOREIGN KEY, UNIQUE and CHECK, including `CHECK (sold >= 0 AND sold <= capacity)`), `src/repositories/sqlite.js` with prepared `?` statements, the seed and oversell scripts, and `seed`/`oversell` in `package.json`.
- **What was wrong (or "nothing"):** The CHECK on `sold` did **not** catch the bug: every racing request saved `sold = 9 + 1 = 10`, so the column looked right while 50 bookings existed for 1 seat (a lost update). The demo had to count rows in `bookings`, not just read `sold`. SQLite also ignores FOREIGN KEY unless `PRAGMA foreign_keys = ON` is set on every connection. There is no signup yet, so bookings would fail their FOREIGN KEY on `users`; the repository inserts a bare user row the first time an id is seen (`INSERT OR IGNORE`).
- **Rules I was unsure about:** whether `users` should exist before Build 7 (kept it, with name, email and role empty for now).

### Prompt 2: fix it
- **What I asked:** Reserve seats with one atomic UPDATE and use the changed-row count; add `test/oversell.test.js`; show the demo before and after.
- **What came back:** `reserveSeats` and `releaseSeats` in both repositories, `bookingService.book` using `reserveSeats` instead of read-check-write, `cancel` using `releaseSeats`, and the oversell test. Demo before: 50 succeeded, 59 bookings for 10 seats. After: 1 succeeded, 49 `SOLD_OUT`, 10 bookings for 10 seats.
- **Why a lock variable or a second check does not work:** A second check reads the same stale number, because every request can read before any of them writes; checking twice only makes the gap smaller, not gone. A lock variable lives in one Node process, so a second server process (or a script writing to the same database) never sees it, and a forgotten unlock after an error blocks every later booking.
- **What was wrong (or "nothing"):** If saving the booking failed after the seat was taken, the seat stayed taken forever; added a `releaseSeats` in a `catch`. I checked that the test fails without the fix by putting the Build 4 lines back: all 4 oversell tests failed, then passed again with the fix. Known gap for Build 8: two cancel requests at the same moment could both pass the status check (refunds must release seats exactly once).


## Build 1

### Prompt 1: setting up and understanding the project
- **What I asked:** I asked Claude to walk me through running the project one step at a time: checking Node, cloning, installing, running the demo and the benchmark, and explaining the queue and inventory code.
- **What came back:** Step by step terminal commands, plus plain explanations of Map versus Array.find, the linked list queue, and how SOLD_OUT and cancelling work.
- **What was wrong (or "nothing"):** Claude ran a command that edited my benchmark file to 200_000 without asking me first, when I was stuck opening Notepad. It also told me to run npm install, but the README says this project has nothing to install, and that created an extra package-lock.json that I am not committing.

## Build 2 (my entry)

### Prompt 1: reviewing the existing Build 2 code with Claude
- **What I asked:** I did not run the Build 2 prompt, because the repo I cloned already had the Build 2 code and tests. I asked Claude to explain sorting.js, eventSearch.js and the search tests, and to help me draft my S04 criteria.
- **What came back:** Plain explanations of why the merge sort is stable, how filtering and sorting work, and a draft of three S04 criteria. npm test showed 194 tests passing.
- **What was wrong (or "nothing"):** I found nothing wrong in the code I read. Claude wrote my unpublish criterion before seeing the unpublish code, so I have not checked it against the code yet.

## Build 3 (my entry)

### Prompt 1: checking the existing Build 3 code with Claude
- **What I asked:** I did not run the Build 3 prompt, because the repo I cloned already had the Build 3 code. I asked Claude to help me check the three "Done when" items: the architecture diagrams, the booking state machine tests, and the /health route.
- **What came back:** Plain explanations of the architecture file and the state machine test, and step by step commands to run the tests and start the server. The state machine tests passed (3 of 3) and /health returned status ok.
- **What was wrong (or "nothing"):** I found nothing wrong in what I checked. I only read the architecture file and the state machine test, and I did not read the server and router code.

## Build 4 (my entry)

### Prompt 1: checking the existing Build 4 code with Claude
- **What I asked:** I did not run the Build 4 prompt, because the repo I cloned already had the Build 4 code. I asked Claude to help me check the three "Done when" items: the curl examples, the error shape, and the API tests.
- **What came back:** I ran the API tests and none failed (I did not note how many ran). I read src/http/app.js and learned that every error goes through one function, sendError, which always returns the same error shape, with a STATUS_BY_CODE map turning error codes into status codes. I did not run the curl examples myself. I relied on the API tests, which start the real server and send real requests.
- **What was wrong (or "nothing"):** I found nothing wrong in what I checked. I did not read the services, routes or repository code, and I did not test the curl examples, so I cannot say they work.

## Build 5 (my entry)

### Prompt 1: checking the existing Build 5 code with Claude
- **What I asked:** I did not run the Build 5 prompts, because the repo I cloned already had the Build 5 code. I asked Claude to help me check the three "Done when" items: the 50 people demo, the overselling test, and data surviving a restart.
- **What came back:** I ran `npm run oversell`. Before the fix, 50 bookings succeeded and the database held 59 bookings for 10 seats. After the fix, 1 succeeded, 49 got SOLD_OUT, and the database held 10 bookings for 10 seats. I also ran the oversell tests and none failed (I did not note how many ran). I saw a `ticketing.db` file on disk in the data folder.
- **What was wrong (or "nothing"):** I found nothing wrong in what I ran. I did not check that the test fails when the fix is removed, and I did not run a full restart test, so I cannot say that data survives a restart. I did not read the SQLite code.

## Build 6 (my entry)

### Prompt 1: checking the existing Build 6 code with Claude
- **What I asked:** I did not run the Build 6 prompt, because the repo I cloned already had the Build 6 website. I asked Claude to help me check the three "Done when" items by using the site in my browser.
- **What came back:** I started the server and opened the site. The home page listed 5 events with search, city, maximum price and sort controls, and I tested the search and filters and they worked. A sold out tier showed a red "Sold out" label and a greyed button. I booked 1 General ticket for Lagos Tech Meetup, and checkout showed the total, a booking reference and a seat hold countdown. I tried both the working test card and the declined card, and both behaved as expected.
- **What was wrong (or "nothing"):** I found nothing wrong in what I tried. I did not read the website code.

## Build 7 (my entry)

### Prompt 1: checking the existing Build 7 code with Claude
- **What I asked:** I did not run the Build 7 prompt, because the repo I cloned already had the Build 7 server code. I used Claude to explain what the three "Done when" items mean and what the tests cover.
- **What came back:** I ran the login and role tests (`test/auth.test.js`): 35 tests ran, 35 passed and 0 failed. The test names cover signup and login, bad, edited, expired and "none" algorithm tokens, wrong roles, and private data (one attendee cannot read another's booking, and one organizer cannot edit another's event).
- **What was wrong (or "nothing"):** I did not do the browser flow (sign up as an organizer, publish an event, sign up as an attendee, book and pay). An earlier version of this entry said I did, and that was not true, so I corrected it. The repo has no Build 7 website (no login, my tickets or organizer pages), and `public/js/api.js` still uses mock data. So one of the three "Done when" items is not met.


## Build 8 (my entry)

### Prompt 1: building the refund, expiry and waitlist rules with Claude in chat
- **What I asked:** The repo had no Build 8 code, so I used Claude in chat (not Claude Code) to write it one piece at a time. I pasted each piece into my project, ran the tests myself, and sent Claude the results. Claude read my existing files first (bookingService, both repositories, the schema, routes and server).
- **What came back:** A refund policy (`refundPolicy.js`, 8 tests), a controllable clock, a refund method on the mock gateway, cancelling a paid booking with a refund, a compare-and-set method on both repositories, an expiry job, a waitlist table and service (join, offers in order, accept, expiring offers), waitlist routes, `BOOKING_EXPIRED` on paying a stale booking, and a hook that offers freed seats to the waitlist. The suite went from 194 to 214 tests, all passing, and the server starts.
- **What was wrong (or "nothing"):**
  - `EVENT_STARTED` was missing from the status map, so it answered 400.
  - The old test "refuses to cancel a paid booking for now" expected a rule Build 8 removes, so it was rewritten.
  - My SQLite status statement sets `cancelled_at` to empty if no date is passed.
  - Claude sent three code blocks in one message and one did not run, so a test file failed to load.
  - A replace in `server.js` silently missed because of Windows line endings and left a duplicate declaration that would have crashed the server. I found it only because of a check.
  - A later edit to `server.js` was cut off while pasting, and it was redone in smaller pieces.
  - The 10 minute booking hold and 15 minute waitlist offer are Claude's guesses, as is a refund at the exact start time counting as started.
  - If the refund call fails after the status change, status and money can disagree.
  - My first waitlist route test built its "seats remain" tier with a helper that books every seat, so it failed on both repositories and was rewritten.
  - Later fix: I added API tests for the waitlist routes and tests for the waitlist on SQLite. Both passed, and no bug turned up in the SQLite methods (227 tests in total).
- **Not done:**
  - The website changes (refund amount before cancelling, "Join waitlist", offer countdown). The site still uses mock data because the Build 7 website is missing.
  - The debugging exercise, because `docs/debugging-exercise.md` is not in my folder.
  - The expiry timer is untested.
  - Paying a booking the job already expired gives `INVALID_TRANSITION`, not `BOOKING_EXPIRED`.
  - There is no route to list my own offers or to preview a refund.


## Build 9 (my entry)

### Prompt 1: building the server side of Build 9 with Claude in chat
- **What I asked:** The repo had no Build 9 code, so I used Claude in chat (not Claude Code) to write it one piece at a time. I pasted each piece into my project, ran the tests myself, and sent Claude the results.
- **What came back:** A signed ticket token (`ticketToken.js`), a check in service and `POST /api/checkin` for staff, an atomic check in on both repositories, a route that gives the owner of a paid booking their ticket code, security headers, a per address rate limiter on login and check in, a CI workflow, `.env.example` and a security checklist. The suite went from 255 to 270 tests, all passing, and the server starts.
- **What was wrong (or "nothing"):**
  - My replace script duplicated a line in `server.js` twice (`checkinService`, then `ticketTokens`) because that file has two similar functions. The tests could not catch it, because they never run `startServer`. I found it only through a boot check.
  - My script printed "nothing saved" but saved anyway, so the ticket route was half wired for two rounds.
  - The limits (10 logins and 60 scans a minute), the 16 character secret rule and the header values are Claude's choices, not from the prompt.
  - The cancelled booking test only checks for a 409 that is not a duplicate.
  - The wrong event test uses a made up event id.
  - The simultaneous scan tests run in one process, so they do not show two servers racing.
- **Not done:**
  - The QR code on a tickets page, `checkin.html`, and the full browser path. `public/js/qr.js`, `tickets.html` and the Build 7 pages are not in the repo.
  - The CI workflow ran on GitHub after my push, and I saw the "Tests" check with a green tick on the Checks tab of the pull request.
  - The "AI got this wrong" demo story is not written.
  - The rate limiter is in memory and per process.

