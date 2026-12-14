import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createAppServer } from './http/app.js';
import { Router } from './http/router.js';
import { registerApiRoutes } from './http/routes.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createBookingService } from './services/bookingService.js';
import { createEventService } from './services/eventService.js';
import { AUTH_SECRET, DATABASE_PATH, PORT } from './config.js';
import { createAuthService } from './services/authService.js';
import { createWaitlistService } from './services/waitlistService.js';
import { createCheckinService } from './services/checkinService.js';
import { createTicketTokens } from './lib/ticketToken.js';
import { createMaintenanceJob } from './jobs/maintenance.js';

// The one place where the layers are wired together. Tests call this too, and
// can pass in their own repository or payment gateway. With no repository, it
// uses an empty SQLite database in memory.
export function createTicketingServer({
  repository = createSqliteRepository(),
  paymentGateway = createMockPaymentGateway(),
  // The secret that signs login tokens. Tests pass their own.
  authSecret = AUTH_SECRET ?? randomBytes(32).toString('hex'),
  // The secret that signs ticket codes. With none, check in is switched off.
  ticketSecret = process.env.TICKET_SECRET,
} = {}) {
  const eventService = createEventService({ repository });
  const ticketTokens = ticketSecret ? createTicketTokens({ secret: ticketSecret }) : undefined;
  const waitlistService = createWaitlistService({ repository });
  const checkinService = ticketSecret ? createCheckinService({ repository, tickets: createTicketTokens({ secret: ticketSecret }) }) : undefined;
  const bookingService = createBookingService({ repository, paymentGateway, onSeatsFreed: (tierId) => waitlistService.offerSeats(tierId), tickets: ticketTokens });
  const authService = createAuthService({ repository, authSecret });
  const router = registerApiRoutes(new Router(), { eventService, bookingService, authService, waitlistService, checkinService, authSecret });
  return createAppServer({ router });
}

// Expire late waitlist offers on every tier, so seats pass to the next person.
async function expireLateOffers(repository, waitlistService) {
  for (const event of await repository.listEvents()) {
    for (const tier of await repository.listTiersForEvent(event.id)) {
      await waitlistService.expireOffers(tier.id);
    }
  }
}

// The real server keeps its data in a SQLite file, so it survives a restart.
export function startServer(port = PORT, databasePath = DATABASE_PATH) {
  const repository = createSqliteRepository({ path: databasePath });
  const server = createTicketingServer({ repository });
  const waitlistService = createWaitlistService({ repository });
  const job = createMaintenanceJob({ repository, onSeatsFreed: (tierId) => waitlistService.offerSeats(tierId) });
  const timer = setInterval(() => {
    job.expireUnpaidBookings().catch((error) => console.error('Expiry job failed:', error.message));
    expireLateOffers(repository, waitlistService).catch((error) => console.error('Offer expiry failed:', error.message));
  }, 60 * 1000);
  timer.unref();
  server.on('close', () => clearInterval(timer));
  server.on('close', () => repository.close());
  server.listen(port, () => {
    console.log(`Event ticketing server listening on port ${port}`);
    console.log(`Data is stored in ${databasePath}`);
    if (!AUTH_SECRET) console.log('AUTH_SECRET is not set: logins end when the server restarts.');
  });

  const shutDown = () => server.close(() => process.exit(0));
  process.once('SIGINT', shutDown);
  process.once('SIGTERM', shutDown);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}






