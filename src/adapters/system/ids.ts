import { randomBytes } from 'node:crypto';
import type { IdGenerator } from '../../application/ports.ts';

/** 18 bytes aleatorios del sistema en base64url: 24 caracteres de [A-Za-z0-9_-], 144 bits de azar. */
export const randomIds: IdGenerator = {
  next: () => randomBytes(18).toString('base64url'),
};
