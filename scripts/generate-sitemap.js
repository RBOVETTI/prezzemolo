import { readFile, writeFile } from 'node:fs/promises'
import { publicPaths } from './routes.mjs'

const { articles } = JSON.parse(await readFile('public/articles.json', 'utf8'))
const urls = publicPaths(articles).map(path =>
  '  <url><loc>https://writing.rbovetti.com' + path + '</loc></url>')
// There are no reliable individual revision dates in articles.json.
await writeFile('public/sitemap.xml', [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...urls,
  '</urlset>',
  '',
].join('\n'))
