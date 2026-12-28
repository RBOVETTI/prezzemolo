import { beforeEach, describe, expect, it, vi } from 'vitest'

const sendMail = vi.fn()
const get = vi.fn()
const clear = vi.fn()
const update = vi.fn()
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }))
vi.mock('googleapis', () => ({
  google: {
    auth: { GoogleAuth: class {} },
    sheets: () => ({ spreadsheets: { values: { get, clear, update } } }),
  },
}))

process.env.GOOGLE_SHEETS_CREDENTIALS = '{}'
process.env.NEXT_PUBLIC_SITE_URL = 'https://writing.rbovetti.com'

const row = (email, lastRequest) =>
  ['2026-01-01T10:00:00.000Z', 'Ada', email, '', '', 'Agenti AI - 2026', ...(lastRequest ? [lastRequest] : [])]

let handler

async function call(method, params = {}, ip = '203.0.113.1') {
  const res = {
    statusCode: 200,
    body: '',
    setHeader() {},
    status(code) { this.statusCode = code; return this },
    send(body) { this.body = body; return this },
    json(body) { this.body = JSON.stringify(body); return this },
  }
  const req = { method, headers: { 'x-forwarded-for': ip }, query: {}, body: undefined }
  if (method === 'GET') req.query = params
  else req.body = params
  await handler(req, res)
  return res
}

const linkParams = () => {
  const url = sendMail.mock.calls[0][0].html.match(/href="(https:\/\/writing\.rbovetti\.com\/api\/unsubscribe\?[^"]+)"/)[1]
  return Object.fromEntries(new URL(url.replace(/&amp;/g, '&')).searchParams)
}

beforeEach(async () => {
  vi.resetModules()
  for (const fn of [sendMail, get, clear, update]) fn.mockReset()
  get.mockResolvedValue({ data: { values: [row('ada@example.org'), row('bob@example.org'), row('Ada@Example.org')] } })
  handler = (await import('../api/unsubscribe.js')).default
})

describe('unsubscribe', () => {
  it.each(['GET', 'POST'])('does not delete anything when only the address is known (%s)', async method => {
    await call(method, { email: 'ada@example.org' })
    expect(clear).not.toHaveBeenCalled()
  })

  it('does not delete with a made-up token or with the token of another address', async () => {
    await call('POST', { email: 'bob@example.org' })
    const { token } = linkParams()
    await call('GET', { email: 'ada@example.org', token })
    await call('GET', { email: 'ada@example.org', token: 'abc' })
    expect(clear).not.toHaveBeenCalled()
  })

  it('mails a working link to a stored address, which then deletes only its rows', async () => {
    await call('POST', { email: 'ada@example.org' })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0].to).toBe('ada@example.org')
    const res = await call('GET', linkParams())
    expect(res.statusCode).toBe(200)
    expect(res.body).toContain('Dati Cancellati')
    expect(clear.mock.calls.map(c => c[0].range)).toEqual(['Leads!A1:G1', 'Leads!A3:G3'])
  })

  it('answers the same way for an unknown address, without mailing it', async () => {
    const unknown = await call('POST', { email: 'nobody@example.org' })
    expect(sendMail).not.toHaveBeenCalled()
    const known = await call('POST', { email: 'ada@example.org' })
    expect(unknown.body).toBe(known.body)
    expect(unknown.statusCode).toBe(known.statusCode)
  })

  it('sends at most one link per hour to the same address, even from another server instance', async () => {
    get.mockResolvedValue({ data: { values: [row('ada@example.org', new Date().toISOString())] } })
    await call('POST', { email: 'ada@example.org' })
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('records when the link was sent', async () => {
    await call('POST', { email: 'ada@example.org' })
    expect(update.mock.calls[0][0].range).toBe('Leads!G1')
  })

  it('never overwrites something else written in column G', async () => {
    get.mockResolvedValue({ data: { values: [row('ada@example.org', 'richiamare a maggio')] } })
    await call('POST', { email: 'ada@example.org' })
    expect(update).not.toHaveBeenCalled()
    expect(sendMail).toHaveBeenCalledTimes(1)
  })

  it('limits repeated requests from the same visitor', async () => {
    for (let i = 0; i < 5; i++) await call('POST', { email: `x${i}@example.org` })
    expect((await call('POST', { email: 'x9@example.org' })).statusCode).toBe(429)
  })

  it('never writes the address into the page as markup', async () => {
    const res = await call('GET', { email: '"><script>alert(1)</script>' })
    expect(res.body).not.toContain('<script>')
  })

  it('shows a request form when opened without parameters', async () => {
    const res = await call('GET')
    expect(res.statusCode).toBe(200)
    expect(res.body).toContain('<form method="post"')
  })
})
