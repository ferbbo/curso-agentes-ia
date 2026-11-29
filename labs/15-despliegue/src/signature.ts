// Hito 1. Firma HMAC del webhook.
//
// Dado: sign (la usan las pruebas y run.ts para hacer de remitente). Tú escribes: verifySignature.
import { createHmac } from 'node:crypto';

/** Cabecera en la que viaja la firma, con el formato `sha256=<hex>` (el mismo que usa Meta). */
export const SIGNATURE_HEADER = 'x-hub-signature-256';

/** Firma un cuerpo (dado). */
export function sign(rawBody: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')}`;
}

/**
 * ¿La cabecera corresponde al HMAC SHA-256 del cuerpo crudo con este secreto?
 * La comparación debe ser en tiempo constante (`timingSafeEqual` de node:crypto, que lanza si las longitudes difieren).
 * Sin cabecera, con otro formato o con otra longitud, devuelve `false`: nunca lanza.
 */
export function verifySignature(rawBody: string, header: string | undefined, secret: string): boolean {
  throw new Error('TODO(hito 1): calcula el HMAC del cuerpo crudo y compáralo con la cabecera en tiempo constante');
}
