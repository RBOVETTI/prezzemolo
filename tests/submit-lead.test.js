import { beforeEach, describe, expect, it, vi } from 'vitest'

const sendMail = vi.fn()
const append = vi.fn()
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }))
vi.mock('googleapis', () => ({
  google: {
    auth: { GoogleAuth: class {} },
    sheets: () => ({ spreadsheets: { values: { append } } }),
  },
}))

const { default: handler } = await import('../api/submit-lead.js')

process.env.GOOGLE_SHEETS_CREDENTIALS = '{}'
process.env.NEXT_PUBLIC_SITE_URL = 'https://writing.rbovetti.com'

const valid = {
  name: 'Ada Lovelace',
  email: 'ada@example.org',
  company: 'Engines',
  role: 'Analyst',
  gdprConsent: true,
  articleTitle: 'Agenti AI - 2026',
  language: 'it',
  pdfUrl: 'https://writing.rbovetti.com/articles/AGENTI2026.pdf',
}

async function post(overrides = {}) {
  const res = {
    statusCode: 200,
    body: undefined,
    setHeader() {},
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
    end() { return this },
  }
  await handler({ method: 'POST', body: { ...valid, ...overrides } }, res)
  return res
}

const userMail = () => sendMail.mock.calls[0][0]
const ownerMail = () => sendMail.mock.calls[1][0]

beforeEach(() => {
  sendMail.mockReset()
  append.mockReset()
})

describe('submit-lead', () => {
  it('sends the requested protected document', async () => {
    const res = await post()
    expect(res.statusCode).toBe(200)
    expect(res.body.downloadUrl).toBe(valid.pdfUrl)
    expect(userMail().to).toBe(valid.email)
    expect(userMail().html).toContain(`href="${valid.pdfUrl}"`)
    expect(append).toHaveBeenCalledTimes(1)
  })

  it.each([
    'https://evil.example/malware.exe',
    'https://writing.rbovetti.com/articles/CONCRETHICA.pdf',
    'javascript:alert(1)',
    'not a url',
  ])('refuses a link that is not a protected document: %s', async pdfUrl => {
    const res = await post({ pdfUrl })
    expect(res.statusCode).toBe(400)
    expect(sendMail).not.toHaveBeenCalled()
    expect(append).not.toHaveBeenCalled()
  })

  it('never puts a foreign host in the email', async () => {
    const res = await post({ pdfUrl: 'https://evil.example/articles/AGENTI2026.pdf' })
    expect(res.body.downloadUrl).toBe(valid.pdfUrl)
    expect(userMail().html).not.toContain('evil.example')
  })

  it('takes title and language from the catalogue, not from the browser', async () => {
    await post({ articleTitle: 'Your account is locked', language: 'en' })
    expect(userMail().subject).toBe('Il tuo documento: Agenti AI - 2026')
    expect(userMail().html).not.toContain('locked')
  })

  it.each([
    'Visit https://evil.example now',
    'www.evil.example',
    'claim at evil.com',
    '<a href=x>click</a>',
    '=IMPORTXML("https://evil.example")',
    'x'.repeat(200),
    ['Ada'],
  ])('refuses a name that could carry a link, markup or formula: %s', async name => {
    const res = await post({ name })
    expect(res.statusCode).toBe(400)
    expect(sendMail).not.toHaveBeenCalled()
    expect(append).not.toHaveBeenCalled()
  })

  it.each(['Maria-Chiara D’Angelo', "Nicolò De' Rossi", 'J. R. R. Tolkien', '李雷'])(
    'accepts a real name: %s', async name => {
      expect((await post({ name })).statusCode).toBe(200)
    })

  it.each(['a@b.it,c@d.it', 'foo,bar@example.org', 'Ada <ada@example.org>'])(
    'refuses more than a plain address: %s', async email => {
      expect((await post({ email })).statusCode).toBe(400)
      expect(sendMail).not.toHaveBeenCalled()
    })

  it('escapes free text in the owner notification', async () => {
    await post({ company: '<img src=x>', role: '"><a href=https://evil.example>x</a>' })
    expect(ownerMail().html).not.toContain('<img')
    expect(ownerMail().html).not.toContain('<a href=https://evil')
  })

  it('stores the form fields as plain text, never as formulas', async () => {
    await post({ company: '=1+1' })
    expect(append.mock.calls[0][0].valueInputOption).toBe('RAW')
  })

  it('does not leak internal error messages', async () => {
    sendMail.mockRejectedValue(new Error('smtp password rejected'))
    const res = await post()
    expect(res.statusCode).toBe(500)
    expect(JSON.stringify(res.body)).not.toContain('smtp')
  })
})
