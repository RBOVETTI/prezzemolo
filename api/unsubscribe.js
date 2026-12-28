import nodemailer from 'nodemailer';
import { google } from 'googleapis';
import { allow, clientIp, HOUR, MINUTE } from './_rate-limit.js';
import { isValidToken, unsubscribeUrl } from './_unsubscribe-token.js';

// Si cancella solo con il link firmato spedito a quell'indirizzo.
// Chi non lo ha (vecchie email, pagina privacy) lo chiede e lo riceve per posta.

const EMAIL = /^[^\s@,;<>()"]+@[^\s@,;<>()"]+\.[^\s@,;<>()"]+$/;

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const params = (req.method === 'GET' ? req.query : req.body) || {};
  const text = value => (typeof value === 'string' ? value.trim() : '');
  const email = text(params.email);
  const token = text(params.token);

  try {
    if (email && token && isValidToken(email, token)) {
      await removeFromGoogleSheets(email);
      return send(res, 200, 'Dati Cancellati con Successo', `
        <p>I tuoi dati associati all'email <strong>${escapeHtml(email)}</strong> sono stati rimossi dal nostro database.</p>
        <p>Non riceverai più comunicazioni da parte nostra.</p>
        <p>Grazie per averci dato fiducia.</p>`);
    }

    if (req.method === 'GET') {
      return send(res, 200, 'Cancella i tuoi dati', requestForm(email));
    }

    if (email.length > 254 || !EMAIL.test(email)) {
      return send(res, 400, 'Email non valida', requestForm(email));
    }

    if (!allow(`unsubscribe-ip:${clientIp(req)}`, 5, 10 * MINUTE)) {
      return send(res, 429, 'Troppe richieste', '<p>Riprova tra qualche minuto.<br><em>Please try again in a few minutes.</em></p>');
    }

    await sendConfirmationLink(email);
    // Stessa risposta che l'indirizzo sia in archivio o no
    return send(res, 200, 'Controlla la posta', `
      <p>Se l'indirizzo è nel nostro archivio, riceverai un'email con il link per confermare la cancellazione.</p>
      <p><em>If the address is in our records, you will receive an email with a link to confirm the deletion.</em></p>`);
  } catch (error) {
    console.error('Errore unsubscribe:', error);
    return send(res, 500, 'Errore', '<p>Si è verificato un errore durante la cancellazione dei dati. Riprova più tardi o contattaci direttamente.</p>');
  }
}

function sheetsClient() {
  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(process.env.GOOGLE_SHEETS_CREDENTIALS),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return google.sheets({ version: 'v4', auth });
}

// Righe del foglio (numerate da 1) che contengono l'indirizzo; la colonna C è l'email
async function findRows(sheets, email) {
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: process.env.GOOGLE_SHEETS_ID,
    range: 'Leads!A:G',
  });
  const address = email.toLowerCase();
  return (response.data.values || [])
    .map((values, index) => ({ values, number: index + 1 }))
    .filter(row => row.values[2]?.toLowerCase() === address);
}

async function removeFromGoogleSheets(email) {
  const sheets = sheetsClient();
  for (const { number } of await findRows(sheets, email)) {
    await sheets.spreadsheets.values.clear({
      spreadsheetId: process.env.GOOGLE_SHEETS_ID,
      range: `Leads!A${number}:G${number}`,
    });
  }
}

// La colonna G ricorda l'ultimo link spedito: al massimo uno all'ora per indirizzo
async function sendConfirmationLink(email) {
  if (!allow(`unsubscribe-email:${email.toLowerCase()}`, 1, HOUR)) return;

  const sheets = sheetsClient();
  const rows = await findRows(sheets, email);
  if (rows.length === 0) return;
  if (rows.some(row => Date.now() - Date.parse(row.values[6]) < HOUR)) return;

  // Se nella cella c'è altro (un appunto del proprietario) non la si tocca
  const free = rows.find(row => !row.values[6] || !Number.isNaN(Date.parse(row.values[6])));
  if (free) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: process.env.GOOGLE_SHEETS_ID,
      range: `Leads!G${free.number}`,
      valueInputOption: 'RAW',
      resource: { values: [[new Date().toISOString()]] },
    });
  }

  const stored = rows[0].values[2];
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://writing.rbovetti.com';
  const link = escapeHtml(unsubscribeUrl(siteUrl, stored));
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
  });

  await transporter.sendMail({
    from: `"All you need is thought" <${process.env.GMAIL_USER}>`,
    to: stored,
    subject: 'Conferma la cancellazione dei tuoi dati / Confirm the deletion of your data',
    html: `
      <p>Abbiamo ricevuto la richiesta di cancellare i dati associati a questo indirizzo.</p>
      <p><a href="${link}">Conferma la cancellazione / Confirm the deletion</a></p>
      <p>Se non l'hai chiesta tu, ignora questa email: non cancelliamo nulla.<br>
      <em>If you did not ask for this, ignore this email: nothing will be deleted.</em></p>`,
  });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function requestForm(email) {
  return `
    <p>Inserisci il tuo indirizzo: ti mandiamo un link per confermare la cancellazione.<br>
    <em>Enter your address: we will email you a link to confirm the deletion.</em></p>
    <form method="post" action="/api/unsubscribe">
      <input type="email" name="email" required maxlength="254" aria-label="Email" value="${escapeHtml(email)}">
      <button type="submit" class="button">Inviami il link</button>
    </form>`;
}

function send(res, status, title, body) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  return res.status(status).send(`<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 600px; margin: 50px auto; padding: 20px; text-align: center; background-color: #f8f9fa; }
    .container { background-color: white; padding: 40px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
    h1 { color: #2e2e38; margin-bottom: 20px; }
    p { color: #666; line-height: 1.6; }
    input { padding: 12px; width: 100%; box-sizing: border-box; border: 1px solid #ccc; border-radius: 4px; font-size: 16px; }
    .button { display: inline-block; margin-top: 20px; padding: 12px 24px; background-color: #d4af37; color: #2e2e38; text-decoration: none; border: 0; border-radius: 4px; font-weight: bold; font-size: 16px; cursor: pointer; }
    .home { display: block; margin-top: 24px; color: #2e2e38; }
  </style>
</head>
<body>
  <div class="container">
    <h1>${title}</h1>
    ${body}
    <a href="/" class="home">Torna alla home</a>
  </div>
</body>
</html>`);
}
