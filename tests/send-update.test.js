import { describe, expect, it, vi } from 'vitest'

const sendMail = vi.fn()
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail }) } }))

process.env.GOOGLE_SHEETS_CREDENTIALS = '{}'
process.env.ADMIN_PASSWORD = 'test-only'
process.env.NEXT_PUBLIC_SITE_URL = 'https://writing.rbovetti.com'

const { default: handler } = await import('../api/send-update.js')
const { createAdminSessionCookie } = await import('../api/admin-auth.js')

describe('send-update', () => {
  it('signs the delete-my-data link of each recipient', async () => {
    const res = { setHeader() {}, status() { return this }, json() { return this }, end() { return this } }
    await handler({
      method: 'POST',
      headers: { cookie: createAdminSessionCookie().split(';')[0] },
      body: { articleTitle: 'T', pdfUrl: 'https://writing.rbovetti.com/articles/a.pdf', message: 'm', leads: [{ name: 'Ada', email: 'ada@example.org' }] },
    }, res)
    expect(sendMail.mock.calls[0][0].html).toMatch(/unsubscribe\?email=ada%40example\.org&amp;token=[\w-]{40,}"/)
  })
})
