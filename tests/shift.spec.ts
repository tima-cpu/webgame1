import { test, expect, type Page } from '@playwright/test';
import { Shift } from '../src/shift';

function station(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}

const scenePoints: Record<string,[number,number]> = {
  'Client Counter':[67,398], Design:[535,256], Development:[318,256], QA:[760,256], Coffee:[835,425],
};

async function clickScene(page: Page, x: number, y: number, touch=false) {
  const scene = page.locator('canvas');
  const bounds = (await scene.boundingBox())!;
  const options = {position:{x:bounds.width*x/1000,y:bounds.height*y/563}};
  if (touch) await scene.tap(options);
  else await scene.click(options);
}

function clickStation(page:Page,name:string,touch=false) {
  return clickScene(page,...scenePoints[name],touch);
}

async function clickClientOrder(page:Page,label:string) {
  const clients = page.locator('#queue button');
  await expect(clients.filter({hasText:label})).toHaveCount(1);
  const index = (await clients.allTextContents()).findIndex(text=>text.includes(label));
  await clickScene(page,131+index*106,457+index*11);
}

async function start(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /Start shift/ }).click();
}

async function runDesk(page: Page, name: string) {
  await clickStation(page,name);
  await expect(station(page,name)).toHaveText(/Ready · pick up|Asleep · wake up/);
  if ((await station(page,name).textContent())?.includes('Asleep')) await clickStation(page,name);
  await expect(station(page, name)).toContainText('Ready · pick up');
  await clickStation(page,name);
}

test('mouse input and both order routes', async ({page}) => {
  test.setTimeout(50000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await start(page);
  await expect(page.locator('#queue button')).toHaveCount(2);
  const clickClient = () => clickStation(page,'Client Counter');
  await expect(page.locator('#heldPanel')).toBeHidden();
  await clickClient();
  await expect(page.locator('#folderName')).toHaveText('#1 App Icon');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: Design');
  await runDesk(page, 'Design');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: Client');
  await clickClient();
  await expect(page.locator('#score')).toHaveText('€100');

  await expect(page.locator('#energy')).toHaveText('6/10');
  await clickStation(page,'Coffee');
  await expect(station(page, 'Coffee')).toContainText('Brewing');
  await expect(page.locator('#energy')).toHaveText('10/10');
  await expect(page.locator('#queue')).not.toContainText('#1 App Icon');
  await clickClient();
  await expect(page.locator('#folderName')).toHaveText('#2 App Release');
  await runDesk(page, 'Design');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: Development');
  await clickClient();
  await expect(page.locator('#feedback')).toContainText('still has work left');
  await expect(page.locator('#score')).toHaveText('€100');
  await runDesk(page, 'Development');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: QA');
  await runDesk(page, 'QA');
  await expect(page.locator('[aria-current=step]')).toHaveText('Next: Client');
  await clickClient();
  await expect(page.locator('#score')).toHaveText('€420');
  await clickStation(page,'Coffee');
  await expect(page.locator('#energy')).toHaveText('10/10');
  await clickClientOrder(page,'#3 Login Fix');
  await expect(page.locator('#folderName')).toHaveText('#3 Login Fix');
  await runDesk(page, 'Development');
  await clickClient();
  await expect(page.locator('#score')).toHaveText('€540');
  await clickClientOrder(page,'#4 Checkout Test');
  await expect(page.locator('#folderName')).toHaveText('#4 Checkout Test');
  await runDesk(page, 'QA');
  await clickClient();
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
    await clickStation(page,'Client Counter',true);
    await expect(page.locator('#folderName')).toHaveText('#1 App Icon');
    await clickStation(page,'Design',true);
    await expect(station(page, 'Design')).toContainText('Ready · pick up');
    await clickStation(page,'Design',true);
    await expect(page.locator('[aria-current=step]')).toHaveText('Next: Client');
    await expect(page.locator('#controls')).toHaveCSS('clip-path','inset(50%)');
    await expect(page.locator('#heldPanel')).toBeVisible();
    await page.screenshot({path: 'test-results/mobile-preview.png'});
    expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(375);
  } finally {
    await context.close();
  }
});

test('keyboard controls can be revealed without keeping a duplicate toolbar on screen', async ({page}) => {
  await start(page);
  await expect(page.locator('#queue')).toHaveCSS('clip-path','inset(50%)');
  await page.keyboard.press('Tab');
  await expect(page.locator('#queue button').first()).toBeFocused();
  await expect(page.locator('#queue')).toHaveCSS('clip-path','none');
  await page.keyboard.press('Enter');
  await expect(page.locator('#heldPanel')).toBeVisible();
  await expect(page.locator('#folderName')).toHaveText('#1 App Icon');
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
  expect(shift.departures).toEqual([1]);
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
  await clickClientOrder(page,'#3 Login Fix');
  await expect(page.locator('#folderName')).toHaveText('#3 Login Fix');
  await page.screenshot({path:'test-results/carry-overhead.png'});
  await clickStation(page,'Development');
  await expect(station(page,'Development')).toContainText('Working');
  await page.screenshot({path:'test-results/status-working.png'});
  await expect(station(page,'Development')).toContainText('Asleep');
  await page.screenshot({path:'test-results/developer-sleep.png'});
  await clickStation(page,'Coffee');
  await expect(page.locator('#folderName')).toHaveText('Coffee for Development');
  await clickStation(page,'Development');
  await expect(station(page,'Development')).toContainText('Ready · pick up');
  await expect(page.locator('#feedback')).toContainText('Order #3 is ready at Development');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.screenshot({path:'test-results/status-ready.png'});
});
