// Il link «cancella i miei dati» vale solo per l'indirizzo a cui è stato spedito.
// File con trattino basso: Vercel non lo espone come funzione.
import { createHmac, timingSafeEqual } from 'node:crypto';

// Senza una chiave dedicata si usa quella del foglio Google: esiste già in produzione
// e non è ricavabile dalla firma.
function sign(email) {
  const secret = process.env.UNSUBSCRIBE_SECRET?.trim() || process.env.GOOGLE_SHEETS_CREDENTIALS;
  return createHmac('sha256', secret)
    .update(`unsubscribe:v1:${email.trim().toLowerCase()}`)
    .digest('base64url');
}

export function isValidToken(email, token) {
  const expected = Buffer.from(sign(email));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function unsubscribeUrl(siteUrl, email) {
  return `${siteUrl}/api/unsubscribe?email=${encodeURIComponent(email)}&token=${sign(email)}`;
}
