import { domainError } from './errors.ts';
import type { DomainError } from './errors.ts';
import type { DecisionContext, DomainEvent } from './events.ts';
import { err, ok } from './result.ts';
import type { Result } from './result.ts';

export const NAME_MAX_LENGTH = 40;

/** Caracteres de control y de formato invisibles (categorías Unicode Cc y Cf). */
const INVISIBLE = /[\p{Cc}\p{Cf}]/u;

/** Los dos caracteres de formato que unen emojis compuestos (ZWNJ y ZWJ): esos se conservan. */
const EMOJI_JOINERS: ReadonlySet<number> = new Set([0x200c, 0x200d]);

/** Rellenos Hangul: Unicode los cuenta como letras, pero no dibujan nada. */
const BLANK_LETTERS: ReadonlySet<number> = new Set([0x115f, 0x1160, 0x3164, 0xffa0]);

/** Algo que se pueda leer: una letra, un número o un emoji. */
const READABLE = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;

function isDropped(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  if (BLANK_LETTERS.has(code)) return true;
  return INVISIBLE.test(char) && !EMOJI_JOINERS.has(code);
}

/**
 * Alta de cliente. `ctx.customerId` es el id del cliente nuevo.
 * El nombre se guarda sin caracteres que no se ven (de control, de formato y letras en blanco), y
 * recortado (trim). Si después de eso no tiene ninguna letra, número ni emoji, o tiene más de
 * NAME_MAX_LENGTH caracteres → `invalid_name`.
 * Éxito: [CustomerRegistered].
 */
export function registerCustomer(name: string, ctx: DecisionContext): Result<DomainEvent[], DomainError> {
  const cleaned = [...name]
    .filter((char) => !isDropped(char))
    .join('')
    .trim();
  if (!READABLE.test(cleaned) || cleaned.length > NAME_MAX_LENGTH) {
    return err(
      domainError('invalid_name', `El nombre tiene que tener entre 1 y ${NAME_MAX_LENGTH} caracteres, con alguna letra o número.`),
    );
  }
  return ok([{ type: 'CustomerRegistered', customerId: ctx.customerId, at: ctx.now, name: cleaned }]);
}

/** Nombre del cliente según su CustomerRegistered, o null si entre sus eventos no hay ninguno. */
export function customerName(customerEvents: readonly DomainEvent[]): string | null {
  for (const event of customerEvents) {
    if (event.type === 'CustomerRegistered') return event.name;
  }
  return null;
}
