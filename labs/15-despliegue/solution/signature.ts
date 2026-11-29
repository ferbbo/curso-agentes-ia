// Hito 1. Firma HMAC del webhook.
import { createHmac, timingSafeEqual } from 'node:crypto';

/** Cabecera en la que viaja la firma, con el formato `sha256=<hex>` (el mismo que usa Meta). */
export const SIGNATURE_HEADER = 'x-hub-signature-256';

/** Firma un cuerpo. La usan las pruebas y `run.ts` para hacer de remitente (dado). */
export function sign(rawBody: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')}`;
}

/**
 * ¿La cabecera corresponde al HMAC SHA-256 del cuerpo crudo con este secreto?
 * La comparación es en tiempo constante. Sin cabecera, con otro formato o con otra longitud, devuelve `false`.
 */
export function verifySignature(rawBody: string, header: string | undefined, secret: string): boolean {
  if (!header?.startsWith('sha256=')) return false;
  const recibida = Buffer.from(header.slice('sha256='.length), 'hex');
  const esperada = createHmac('sha256', secret).update(rawBody, 'utf8').digest();
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}
