import nodemailer from 'nodemailer';
import { google } from 'googleapis';
import catalogue from '../public/articles.json' with { type: 'json' };
import { allow, clientIp, HOUR, MINUTE } from './_rate-limit.js';
import { unsubscribeUrl } from './_unsubscribe-token.js';

// Configurazione CORS per Vercel
export const config = {
  api: {
    bodyParser: true,
  },
};

// Tutto ciò che finisce in una email viene dal catalogo o passa da questi controlli:
// il form è pubblico e le email partono dalla casella del proprietario del sito.
const protectedDocuments = new Map(
  catalogue.articles.flatMap(article => (article.options || [])
    .filter(option => option.type === 'protected-download')
    .map(option => [option.file, article])),
);

const EMAIL = /^[^\s@,;<>()"]+@[^\s@,;<>()"]+\.[^\s@,;<>()"]+$/;
// Solo lettere e punteggiatura da nome; niente punto seguito da un dominio.
const NAME = /^[\p{L}\p{M}' ’.-]{2,60}$/u;
const DOMAIN = /\.\p{L}{2,}|www\./iu;

// Ogni richiesta accettata spedisce due email dalla casella del proprietario.
const PER_VISITOR = { max: 10, window: 10 * MINUTE };
const PER_ADDRESS_HOUR = 5;
const EVERYONE_HOUR = 40;
const EVERYONE_DAY = 150;

function findDocument(pdfUrl) {
  try {
    const file = decodeURIComponent(new URL(pdfUrl).pathname);
    const article = protectedDocuments.get(file);
    return article && { article, file };
  } catch {
    return undefined;
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default async function handler(req, res) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!allow(`lead-ip:${clientIp(req)}`, PER_VISITOR.max, PER_VISITOR.window)) {
    return tooMany(res, req.body?.pdfUrl);
  }

  try {
    const body = req.body || {};
    const text = value => (typeof value === 'string' ? value.trim() : '');
    const name = text(body.name);
    const email = text(body.email);
    const company = text(body.company).slice(0, 100);
    const role = text(body.role).slice(0, 100);
    const gdprConsent = body.gdprConsent === true;

    // Validazione dati
    if (!name || !email || !body.pdfUrl || !gdprConsent) {
      return res.status(400).json({ error: 'Dati mancanti' });
    }

    // Validazione email
    if (email.length > 254 || !EMAIL.test(email)) {
      return res.status(400).json({ error: 'Email non valida' });
    }

    // Titolo, lingua e link arrivano dal catalogo, mai dal browser
    const requested = findDocument(body.pdfUrl);
    if (!requested) {
      return res.status(400).json({ error: 'Documento non disponibile' });
    }

    if (!NAME.test(name) || DOMAIN.test(name)) {
      return res.status(400).json({
        error: requested.article.language === 'en' ? 'Invalid name' : 'Nome non valido',
      });
    }

    // Il controllo in memoria copre le richieste simultanee, quello sul foglio le altre istanze
    if (!allow(`lead-email:${email.toLowerCase()}`, PER_ADDRESS_HOUR, HOUR)
        || await isOverLimit(email)) {
      return tooMany(res, body.pdfUrl);
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://writing.rbovetti.com';
    const articleTitle = requested.article.title;
    const language = requested.article.language;
    const downloadUrl = new URL(requested.file, siteUrl).href;

    // 1. Salva su Google Sheets
    await saveToGoogleSheets({ name, email, company, role, articleTitle, timestamp: new Date().toISOString() });

    // 2. Invia email all'utente
    await sendEmailToUser({ name, email, articleTitle, pdfUrl: downloadUrl, language });

    // 3. Invia notifica a te (opzionale)
    await sendNotificationToOwner({ name, email, company, role, articleTitle });

    return res.status(200).json({
      success: true,
      message: 'Lead salvato con successo',
      downloadUrl
    });

  } catch (error) {
    console.error('Errore submit-lead:', error);
    return res.status(500).json({ error: 'Errore del server' });
  }
}

function tooMany(res, pdfUrl) {
  const english = findDocument(pdfUrl)?.article.language === 'en';
  return res.status(429).json({
    error: english
      ? 'Too many requests. Please try again later.'
      : 'Troppe richieste. Riprova più tardi.',
  });
}

function sheetsClient() {
  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(process.env.GOOGLE_SHEETS_CREDENTIALS),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return google.sheets({ version: 'v4', auth });
}

// Conta sul foglio le richieste recenti (colonna A: data, colonna C: email)
async function isOverLimit(email) {
  const response = await sheetsClient().spreadsheets.values.get({
    spreadsheetId: process.env.GOOGLE_SHEETS_ID,
    range: 'Leads!A:F',
  });
  const now = Date.now();
  const rows = response.data.values || [];
  // L'intestazione e le righe svuotate non hanno una data valida e non contano
  const within = ms => rows.filter(row => now - Date.parse(row[0]) < ms);
  const lastHour = within(HOUR);
  const address = email.toLowerCase();

  return lastHour.filter(row => row[2]?.toLowerCase() === address).length >= PER_ADDRESS_HOUR
    || lastHour.length >= EVERYONE_HOUR
    || within(24 * HOUR).length >= EVERYONE_DAY;
}

// Funzione per salvare su Google Sheets
async function saveToGoogleSheets(data) {
  try {
    await sheetsClient().spreadsheets.values.append({
      spreadsheetId: process.env.GOOGLE_SHEETS_ID,
      range: 'Leads!A:F',
      // RAW: il testo del form non deve mai diventare una formula
      valueInputOption: 'RAW',
      resource: {
        values: [[
          data.timestamp,
          data.name,
          data.email,
          data.company || '',
          data.role || '',
          data.articleTitle
        ]],
      },
    });
  } catch (error) {
    console.error('Errore Google Sheets:', error);
    throw error;
  }
}

// Funzione per inviare email all'utente
async function sendEmailToUser({ name, email, articleTitle, pdfUrl, language }) {
  const t = language === 'en'
    ? {
        subject: 'Your document',
        hello: 'Hello',
        intro: 'Thank you for your interest. Here is the document you requested:',
        button: 'Download the PDF',
        fallback: 'If the download does not start automatically, you can use the link above.',
        closing: 'Enjoy the read!',
        reason: 'You received this email because you requested a document download.',
        unsubscribe: 'Delete my data',
      }
    : {
        subject: 'Il tuo documento',
        hello: 'Ciao',
        intro: 'Grazie per il tuo interesse. Ecco il documento che hai richiesto:',
        button: 'Scarica il PDF',
        fallback: 'Se il download non parte automaticamente, puoi usare il link qui sopra.',
        closing: 'Buona lettura!',
        reason: 'Hai ricevuto questa email perché hai richiesto il download di un documento.',
        unsubscribe: 'Cancella i miei dati',
      };

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });

  const mailOptions = {
    from: `"All you need is thought" <${process.env.GMAIL_USER}>`,
    to: email,
    subject: `${t.subject}: ${articleTitle}`,
    html: `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #2e2e38; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background-color: #2e2e38; color: #d4af37; padding: 30px; text-align: center; }
          .content { padding: 30px; background-color: #f8f9fa; }
          .button { display: inline-block; padding: 15px 30px; background-color: #d4af37; color: #2e2e38; text-decoration: none; border-radius: 5px; font-weight: bold; margin: 20px 0; }
          .footer { text-align: center; padding: 20px; font-size: 12px; color: #666; }
          .footer a { color: #d4af37; text-decoration: none; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>All you need is thought</h1>
          </div>
          <div class="content">
            <h2>${t.hello} ${escapeHtml(name)}!</h2>
            <p>${t.intro}</p>
            <h3>${escapeHtml(articleTitle)}</h3>
            <p style="text-align: center;">
              <a href="${escapeHtml(pdfUrl)}" class="button">${t.button}</a>
            </p>
            <p>${t.fallback}</p>
            <p>${t.closing}</p>
          </div>
          <div class="footer">
            <p>${t.reason}</p>
            <p><a href="${process.env.NEXT_PUBLIC_SITE_URL.trim()}/privacy-policy">Privacy Policy</a> | <a href="${escapeHtml(unsubscribeUrl(process.env.NEXT_PUBLIC_SITE_URL.trim(), email))}">${t.unsubscribe}</a></p>
          </div>
        </div>
      </body>
      </html>
    `,
  };

  await transporter.sendMail(mailOptions);
}

// Funzione per notifica al proprietario
async function sendNotificationToOwner({ name, email, company, role, articleTitle }) {
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });

  const mailOptions = {
    from: process.env.GMAIL_USER,
    to: process.env.GMAIL_USER,
    subject: `Nuovo lead: ${name} - ${articleTitle}`,
    html: `
      <h2>Nuovo lead generato</h2>
      <p><strong>Nome:</strong> ${escapeHtml(name)}</p>
      <p><strong>Email:</strong> ${escapeHtml(email)}</p>
      <p><strong>Azienda:</strong> ${escapeHtml(company || 'N/A')}</p>
      <p><strong>Ruolo:</strong> ${escapeHtml(role || 'N/A')}</p>
      <p><strong>Documento:</strong> ${escapeHtml(articleTitle)}</p>
      <p><strong>Data:</strong> ${new Date().toLocaleString('it-IT')}</p>
    `,
  };

  await transporter.sendMail(mailOptions);
}
