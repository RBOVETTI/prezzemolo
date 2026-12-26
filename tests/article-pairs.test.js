import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const { articles } = JSON.parse(readFileSync('public/articles.json', 'utf8'))
const byId = new Map(articles.map(a => [a.id, a]))

describe('articles.json', () => {
  it('links translations both ways, with the same slug', () => {
    for (const a of articles.filter(a => a.linkedArticleId)) {
      const other = byId.get(a.linkedArticleId)
      expect(other?.linkedArticleId, `article ${a.id}`).toBe(a.id)
      expect(other.slug).toBe(a.slug)
      expect(other.language).not.toBe(a.language)
    }
  })

  it('only offers files that exist', () => {
    for (const a of articles) {
      for (const file of [a.coverImage, ...(a.options ?? []).map(o => o.file)].filter(Boolean)) {
        expect(existsSync(`public${file}`), `article ${a.id}: ${file}`).toBe(true)
      }
    }
  })
})
