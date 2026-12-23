import type { PublicUser } from '@krikpulse/contracts';

declare global {
  namespace Express {
    interface Request {
      auth?: PublicUser;
    }
  }
}
