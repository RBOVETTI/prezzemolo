import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { renderPage } from '../dist-ssr/entry-server.js'
import { publicPaths } from './routes.mjs'

const { articles } = JSON.parse(await readFile('dist/articles.json', 'utf8'))
const template = await readFile('dist/index.html', 'utf8')
const paths = publicPaths(articles)
for (const path of paths) {
  const dir = join('dist', path)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'index.html'), renderPage(template, path, articles))
}
console.log('Pagine HTML generate:', paths.length)
