import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Browser } from 'playwright';
import { launch, startServer } from './helpers.ts';

let server: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
before(async () => {
  server = await startServer({ APP_MODE: 'demo' }, 3231);
  browser = await launch();
});
after(async () => { await browser?.close(); server?.proc.kill(); });

test('public pages open without signing in, link to each other, and fit a phone screen', async () => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const page = await ctx.newPage();
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(server.url + '/');
  await page.getByRole('heading', { name: 'Practise the pitch before the real one.' }).waitFor();
  await page.getByRole('heading', { name: 'Built for every kind of sales conversation' }).waitFor();
  await page.getByRole('link', { name: 'See the full process' }).click();
  await page.getByRole('heading', { name: 'How PitchReady works' }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/how-it-works');
  for (const [link, heading, path] of [['Pricing', 'Pricing', '/pricing'], ['About us', 'About PitchReady', '/about'], ['Contact us', 'Contact us', '/contact'], ['Terms and conditions', 'Terms and conditions', '/terms'], ['Privacy', 'Privacy notice', '/privacy'], ['Data processing', 'Data processing agreement', '/dpa']] as const) {
    await page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: link }).click();
    await page.getByRole('heading', { level: 1, name: heading }).waitFor();
    assert.equal(new URL(page.url()).pathname, path);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, `${path} fits 375px`);
  }
  assert.ok(await page.getByRole('link', { name: 'Sign in' }).first().isVisible(), 'Sign in stays visible in the header on phones');
  // Header: the site's pages sit behind a Menu button.
  const menu = page.getByRole('button', { name: 'Menu' });
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  await menu.click();
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Pricing' }).click();
  await page.getByRole('heading', { level: 1, name: 'Pricing' }).waitFor();
  await page.getByRole('heading', { name: 'Plans for every size of team' }).waitFor();
  assert.equal(await page.getByRole('navigation', { name: 'Menu' }).count(), 0, 'menu closes after choosing a page');
  await page.getByRole('link', { name: 'Contact us for a price' }).click();
  await page.getByRole('heading', { level: 1, name: 'Contact us' }).waitFor();
  await menu.click();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('navigation', { name: 'Menu' }).count(), 0, 'Escape closes the menu');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('contact form checks its fields, and the demo explains it cannot send', async () => {
  const page = await browser.newPage();
  await page.goto(server.url + '/contact');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('alert').filter({ hasText: 'valid email address' }).waitFor();
  await page.getByLabel('Your name').fill('Alex');
  await page.getByLabel('Email').fill('alex@example.com');
  await page.getByLabel('Message').fill('We would like to try a pilot.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('alert').filter({ hasText: 'demo can’t send messages' }).waitFor();
  await page.close();
});

test('a selected example stays readable until playback resumes', async () => {
  const page = await browser.newPage({ viewport: { width: 375, height: 800 } });
  try {
    await page.goto(server.url + '/');
    const examples = page.getByRole('group', { name: 'Show an example practice' });
    await examples.getByRole('button', { name: 'Doorstep' }).click();
    await examples.getByRole('button', { name: 'Play', exact: true }).waitFor();
    const feedback = page.locator('.lp-feedback');
    assert.equal(await feedback.evaluate(el => getComputedStyle(el).opacity), '1');
    assert.equal(await feedback.evaluate(el => getComputedStyle(el).animationName), 'none');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await examples.getByRole('button', { name: 'Play', exact: true }).click();
    await examples.getByRole('button', { name: 'Pause' }).click();
    assert.equal(await feedback.evaluate(el => getComputedStyle(el).opacity), '1');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await examples.locator('.lp-playback').isVisible(), false);
  } finally { await page.close(); }
});

test('a visitor can practise both doorstep examples and retry without registering', async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 700 } });
  try {
    await page.goto(server.url + '/');
    await page.getByText('Try a doorstep conversation').click();
    await page.getByRole('button', { name: /I’m Sam from/ }).click();
    await page.getByText(/gave them a genuine choice/).waitFor();
    await page.getByRole('button', { name: 'Next doorstep' }).click();
    await page.getByRole('button', { name: /Can I just ask why/ }).click();
    await page.getByText(/without asking them to justify/).waitFor();
    await page.getByRole('button', { name: 'Practise again' }).click();
    await page.getByText(/At the door · 1 of 2/).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally { await page.close(); }
});
