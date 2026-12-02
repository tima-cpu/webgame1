import { test, expect, type Page } from '@playwright/test';
import { Shift } from '../src/shift';

function station(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

async function start(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /Start shift/ }).click();
}

async function runDesk(page: Page, name: string) {
  await station(page, name).click();
  await expect(station(page,name)).toHaveText(/Ready · pick up|Asleep · wake up/);
  if ((await station(page,name).textContent())?.includes('Asleep')) await station(page,name).click();
  await expect(station(page, name)).toContainText('Ready · pick up');
  await station(page, name).click();
}

test('mouse input and both order routes', async ({page}) => {
  test.setTimeout(50000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await start(page);
  await expect(page.locator('#queue button')).toHaveCount(2);
  const scene = page.locator('canvas');
  const bounds = await scene.boundingBox();
  expect(bounds).not.toBeNull();
  const clickClient = () => scene.click({position: {x: bounds!.width * .09, y: bounds!.height * .71}});
  await clickClient();
  await expect(page.locator('#folderName')).toHaveText('#1 App Icon');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: Design');
  await runDesk(page, 'Design');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: Client');
  await clickClient();
  await expect(page.locator('#score')).toHaveText('€100');

  await expect(page.locator('#energy')).toHaveText('6/10');
  await station(page, 'Coffee').click();
  await expect(station(page, 'Coffee')).toContainText('Brewing');
  await expect(page.locator('#energy')).toHaveText('10/10');
  await expect(page.locator('#queue')).not.toContainText('#1 App Icon');
  await station(page, 'Client Counter').click();
  await expect(page.locator('#folderName')).toHaveText('#2 App Release');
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
  await expect(page.locator('#score')).toHaveText('€420');
  await station(page, 'Coffee').click();
  await expect(page.locator('#energy')).toHaveText('10/10');
  await page.locator('#queue button').filter({ hasText: '#3 Login Fix' }).click();
  await expect(page.locator('#folderName')).toHaveText('#3 Login Fix');
  await runDesk(page, 'Development');
  await station(page, 'Client Counter').click();
  await expect(page.locator('#score')).toHaveText('€540');
  await page.locator('#queue button').filter({ hasText: '#4 Checkout Test' }).click();
  await expect(page.locator('#folderName')).toHaveText('#4 Checkout Test');
  await runDesk(page, 'QA');
  await station(page, 'Client Counter').click();
  await expect(page.getByRole('heading', { name: 'Release delivered.' })).toBeVisible();
  await expect(page.locator('#score')).toHaveText('€660');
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
    await expect(page.locator('#folderName')).toHaveText('#1 App Icon');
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

test('patience and ownership persist while an order is being processed', () => {
  const shift = new Shift();
  shift.start();
  shift.update(4);
  expect(shift.clients.map(client => client.id)).toEqual([1, 2, 3]);
  expect(shift.interact('client', 3)).toBe('receive');
  expect(shift.held?.client.id).toBe(3);
  expect(shift.interact('dev')).toBe('give');
  expect(shift.interact('client', 1)).toBe('receive');
  expect(shift.interact('design')).toBe('give');
  shift.update(18.5);
  expect(shift.interact('coffee')).toBe('coffee');
  shift.update(.6);
  expect(shift.jobs.design).toBeUndefined();
  expect(shift.missed).toBe(1);
  expect(shift.brewing).toBe(true);
  shift.update(1);
  expect(shift.hasCoffee).toBe(true);
  const progress = shift.progress('dev');
  shift.update(.5);
  expect(shift.progress('dev')).toBe(progress);
  expect(shift.interact('dev')).toBe('wake');
  expect(shift.hasCoffee).toBe(false);
  shift.update(.4);
  expect(shift.ready('dev')).toBe(true);
  expect(shift.interact('dev')).toBe('receive');
  expect(shift.interact('client', 2)).toBe('deliver');
  expect(shift.clients.map(client => client.id)).toEqual([2, 4]);
  expect(shift.score).toBe(120);
});

test('customers have visible idle animation and a clickable queue', async ({page}) => {
  await start(page);
  const scene = page.locator('canvas');
  await expect(page.locator('#queue button')).toHaveCount(3);
  const bounds = (await scene.boundingBox())!;
  const clip = {
    x: bounds.x + bounds.width * .106, y: bounds.y + bounds.height * .735,
    width: bounds.width * .047, height: bounds.height * .135,
  };
  const firstFrame = await page.screenshot({clip});
  await expect.poll(async () => (await page.screenshot({clip})).equals(firstFrame)).toBe(false);
  await page.screenshot({path:'test-results/entrance-preview.png'});
  const clientThree = {x:bounds.width * .255,y:bounds.height * .86};
  await scene.click({position:clientThree});
  await expect(page.locator('#folderName')).toHaveText('#3 Login Fix');
  await page.screenshot({path:'test-results/carry-overhead.png'});
  await station(page,'Development').click();
  await expect(station(page,'Development')).toContainText('Working');
  await page.screenshot({path:'test-results/status-working.png'});
  await expect(station(page,'Development')).toContainText('Asleep');
  await page.screenshot({path:'test-results/developer-sleep.png'});
  await station(page,'Coffee').click();
  await expect(page.locator('#folderName')).toHaveText('Coffee for Development');
  await station(page,'Development').click();
  await expect(station(page,'Development')).toContainText('Ready · pick up');
  await expect(page.locator('#feedback')).toContainText('Order #3 is ready at Development');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.screenshot({path:'test-results/status-ready.png'});
});
