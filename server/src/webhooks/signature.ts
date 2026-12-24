import { createHmac, timingSafeEqual } from 'node:crypto';

/** `timestamp` is Unix seconds. It is signed with the body, so an old request cannot get a new date. */
export function sign(secret: string, timestamp: string, body: string | Buffer): string {
  return createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex');
}

export function isValidSignature(secret: string, timestamp: string, body: string | Buffer, signature: string): boolean {
  const expected = Buffer.from(sign(secret, timestamp, body));
  const received = Buffer.from(signature);
  return received.length === expected.length && timingSafeEqual(received, expected);
}
