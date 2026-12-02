import { test, expect, type Page } from '@playwright/test';

function station(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

async function start(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /Start shift/ }).click();
}

async function runDesk(page: Page, name: string) {
  await station(page, name).click();
  await expect(station(page, name)).toContainText('Ready · pick up');
  await station(page, name).click();
}

test('mouse input and both order routes', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await start(page);
  const scene = page.locator('canvas');
  const bounds = await scene.boundingBox();
  expect(bounds).not.toBeNull();
  const clickClient = () => scene.click({position: {x: bounds!.width * .17, y: bounds!.height * .74}});
  await clickClient();
  await expect(page.locator('#folderName')).toHaveText('App Icon');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: Design');
  await runDesk(page, 'Design');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: Client');
  await clickClient();
  await expect(page.locator('#score')).toHaveText('€100');

  await expect(station(page, 'Client Counter')).toContainText('New brief');
  await station(page, 'Client Counter').click();
  await expect(page.locator('#folderName')).toHaveText('App Release');
  await runDesk(page, 'Design');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: Development');
  await station(page, 'Client Counter').click();
  await expect(page.locator('#feedback')).toContainText('still has work left');
  await expect(page.locator('#score')).toHaveText('€100');
  await runDesk(page, 'Development');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: QA');
  await runDesk(page, 'QA');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: Client');
  await station(page, 'Client Counter').click();
  await expect(page.getByRole('heading', { name: 'Release delivered.' })).toBeVisible();
  await expect(page.locator('#score')).toHaveText('€420');
  await page.screenshot({path: 'test-results/results-preview.png'});
  await page.getByRole('button', { name: /Play again/ }).click();
  await expect(page.locator('#score')).toHaveText('€0');
  expect(errors).toEqual([]);
});

test('touch on a narrow phone', async ({browser}) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 730 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    await page.goto('/');
    await page.getByRole('button', { name: /Start shift/ }).tap();
    await station(page, 'Client Counter').tap();
    await expect(page.locator('#folderName')).toHaveText('App Icon');
    await station(page, 'Design').tap();
    await expect(station(page, 'Design')).toContainText('Ready · pick up');
    await station(page, 'Design').tap();
    await expect(page.locator('[aria-current=step]')).toHaveText('Next: Client');
    await expect(station(page, 'Client Counter')).toBeInViewport();
    await page.screenshot({path: 'test-results/mobile-preview.png'});
    expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(375);
  } finally {
    await context.close();
  }
});
