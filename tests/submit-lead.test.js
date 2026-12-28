import { beforeEach, describe, expect, it, vi } from 'vitest'

const sendMail = vi.fn()
const append = vi.fn()
const get = vi.fn()
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }))
vi.mock('googleapis', () => ({
  google: {
    auth: { GoogleAuth: class {} },
    sheets: () => ({ spreadsheets: { values: { append, get } } }),
  },
}))

let handler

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

async function post(overrides = {}, ip = '203.0.113.1') {
  const res = {
    statusCode: 200,
    body: undefined,
    setHeader() {},
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
    end() { return this },
  }
  await handler({ method: 'POST', headers: { 'x-forwarded-for': ip }, body: { ...valid, ...overrides } }, res)
  return res
}

const userMail = () => sendMail.mock.calls[0][0]
const ownerMail = () => sendMail.mock.calls[1][0]

const lead = (email, minutesAgo) =>
  [new Date(Date.now() - minutesAgo * 60_000).toISOString(), 'Ada', email, '', '', 'T']
const stored = rows => get.mockResolvedValue({ data: { values: [['Timestamp', 'Nome', 'Email'], ...rows] } })
const many = (count, minutesAgo) => Array.from({ length: count }, (_, i) => lead(`u${i}@example.org`, minutesAgo))

beforeEach(async () => {
  vi.resetModules()
  sendMail.mockReset()
  append.mockReset()
  get.mockReset()
  stored([])
  handler = (await import('../api/submit-lead.js')).default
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

describe('submit-lead: limits', () => {
  const refused = async (overrides) => {
    const res = await post(overrides)
    expect(res.statusCode).toBe(429)
    expect(sendMail).not.toHaveBeenCalled()
    expect(append).not.toHaveBeenCalled()
  }

  it('stops after five documents an hour to the same address, whatever its case', async () => {
    stored(Array.from({ length: 5 }, () => lead('ADA@example.org', 5)))
    await refused()
  })

  it('stops after forty requests an hour from everyone together', async () => {
    stored(many(40, 5))
    await refused()
  })

  it('stops after a hundred and fifty requests a day', async () => {
    stored(many(150, 600))
    await refused()
  })

  it('forgets old requests', async () => {
    stored([...many(150, 60 * 25), ...Array.from({ length: 5 }, () => lead(valid.email, 61))])
    expect((await post()).statusCode).toBe(200)
  })

  it('stops a visitor who sends many requests in a row, with different addresses', async () => {
    for (let i = 0; i < 10; i++) expect((await post({ email: `a${i}@example.org` })).statusCode).toBe(200)
    expect((await post({ email: 'a10@example.org' })).statusCode).toBe(429)
    expect((await post({ email: 'a11@example.org' }, '198.51.100.7')).statusCode).toBe(200)
  })

  it('holds the per-address limit when requests arrive together', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => post({}, `198.51.100.${i}`)))
    expect(results.filter(r => r.statusCode === 200)).toHaveLength(5)
  })

  it('signs the delete-my-data link in the email', async () => {
    await post()
    const [, token] = userMail().html.match(/unsubscribe\?email=ada%40example\.org&amp;token=([\w-]+)"/)
    const { isValidToken } = await import('../api/_unsubscribe-token.js')
    expect(isValidToken(valid.email, token)).toBe(true)
  })
})
