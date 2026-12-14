# Security checklist

| What we protect | How | Where |
|---|---|---|
| Passwords | Stored only as scrypt hashes, never as text | src/lib/password.js |
| Login sessions | Signed, expiring tokens; a wrong algorithm is rejected | src/lib/token.js |
| Who may do what | Roles checked on the server, and ownership of bookings and events | src/http/guards.js |
| Ticket QR codes | HMAC SHA256 signature, constant time compare, no personal data in the code | src/lib/ticketToken.js |
| Door scans | One atomic UPDATE, so only one of two simultaneous scans is admitted | src/repositories |
| Overselling | One atomic UPDATE reserves seats | src/repositories |
| Browser attacks | Content-Security-Policy with no inline scripts, nosniff, Referrer-Policy | src/http/securityHeaders.js |
| Guessing attacks | Per address rate limit on login and check in | src/lib/rateLimit.js |
| Secrets | Read from environment variables; .env.example lists them with no values | .env.example |

## Known gaps
- The rate limiter is in memory and per process, and keys on the connection address.
- Ticket codes are not yet shown as QR codes, and there is no check in page.
- No test proves the CI workflow runs; that needs a push to GitHub.
