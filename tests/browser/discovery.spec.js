import { test, expect } from '@playwright/test'
import { scenes } from '../../public/scenes/catalog.js'

const site = 'https://elsewhere.tylerpeek.com/'
const urls = scenes.map(({ id }) => site + 'view.html?scene=' + id)

test('the sitemap lists only published scenes and the gallery', async ({ request }) => {
  const response = await request.get('/sitemap.xml')
  expect(response.ok()).toBe(true)
  const locations = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  expect(locations.sort()).toEqual([site, ...urls].sort())
})

test('published cards work without the gallery script', async ({ page }) => {
  await page.route('**/gallery.js', (route) => route.abort())
  await page.goto('/')
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', site)
  const links = page.locator('.gallery a')
  await expect(links).toHaveCount(scenes.length)
  for (const group of ['cameras', 'ambient']) {
    const titles = scenes
      .filter((scene) => Boolean(scene.camera) === (group === 'cameras'))
      .map((scene) => scene.title)
      .sort()
    await expect(page.locator('#' + group + ' .gallery a')).toHaveText(titles)
  }
  for (const { id, title } of scenes) {
    const link = page.getByRole('link', { name: title, exact: true })
    await expect(link).toHaveAttribute('href', 'view.html?scene=' + id)
    await expect(link.locator('img')).toHaveAttribute('src', 'stills/' + id + '.jpg')
  }
})

test('canonical scene URLs omit search filters', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const { id, title, description } of scenes) {
    const path = 'view.html?scene=' + id
    await page.goto('/' + path + '&q=test&source=gallery')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
    await expect(page).toHaveTitle(title + ' · Elsewhere')
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', site + path)
    await expect(page.locator('meta[name=description]')).toHaveAttribute('content', description)
  }
})

test('the homepage footer links to projects, GitHub and Ko-fi', async ({ page }) => {
  await page.goto('/')
  const footer = page.getByRole('contentinfo')
  await expect(footer.getByRole('link', { name: 'Other projects' })).toHaveAttribute(
    'href',
    'https://tylerpeek.com/projects/',
  )
  await expect(footer.getByRole('link', { name: 'GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/tpeek/elsewhere',
  )
  const coffee = footer.getByRole('link', { name: 'Buy me a coffee' })
  await expect(coffee).toHaveText('☕')
  await expect(coffee).toHaveAttribute('title', 'Buy me a coffee')
  await expect(coffee).toHaveAttribute('href', 'https://ko-fi.com/tpeek')
})
