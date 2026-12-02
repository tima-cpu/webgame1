import { test, expect, type Page } from '@playwright/test';
import { Shift, energyMax, mistakeLimit, runVersion, stations } from '../src/shift';
import { summarize } from '../src/results';
import { patienceMood } from '../src/patience';

const spots = { client:[67,398], design:[535,256], dev:[318,256], qa:[760,256], coffee:[835,425] } as const;

async function scene(page:Page, station:keyof typeof spots, touch=false) {
  const view=page.locator('canvas');
  const box=(await view.boundingBox())!;
  const [x,y]=spots[station];
  const options={position:{x:box.width*x/1000,y:box.height*y/563}};
  if (touch) await view.tap(options);
  else await view.click(options);
}

function button(page:Page, station:keyof typeof stations) {
  return page.getByRole('button',{name:stations[station].title, exact:true});
}

async function start(page:Page) {
  await page.goto('/');
  await page.getByRole('button',{name:/Start shift/}).click();
}

async function complete(page:Page,desk:'design'|'dev'|'qa',id:number) {
  await expect(page.locator('#queue button')).toHaveCount(1);
  await scene(page,'client');
  await expect(page.locator('#folderRoute')).toHaveText('To: '+stations[desk].title);
  await scene(page,desk);
  await expect(button(page,desk)).toContainText('Ready · pick up');
  if (id===1) await page.screenshot({path:'test-results/office-preview.png'});
  await scene(page,desk);
  await expect(page.locator('#folderRoute')).toHaveText('To: Client #'+id);
  await scene(page,'client');
  await expect(page.locator('#feedback')).toContainText('Client #'+id+' received');
}

test('score is shared across browser contexts and validated by server replay',async ({page,request,browser})=>{
  test.setTimeout(40000);
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await start(page);
  await expect(page.locator('#queue button')).toHaveCount(1);
  await expect(page.locator('#queue button')).toContainText('😊 Happy');
  await expect(page.locator('#queue progress')).toHaveCount(0);
  await expect(page.locator('#energySegments .filled')).toHaveCount(8);
  await expect(page.locator('#heldPanel')).toBeHidden();
  await complete(page,'design',1);
  await complete(page,'dev',2);
  await expect(page.locator('#energy')).toHaveText('0/8');
  await expect(page.locator('#energySegments .filled')).toHaveCount(0);
  await expect(page.locator('.energy-meter')).toHaveClass(/low/);
  await scene(page,'coffee');
  await expect(button(page,'coffee')).toContainText('Brewing');
  await expect(page.locator('#energy')).toHaveText('8/8');
  await expect(page.locator('#energySegments .filled')).toHaveCount(8);
  await complete(page,'qa',3);
  await expect(page.locator('#time')).toHaveText('LV 2');
  const fieldBefore = await page.locator('#office').boundingBox();
  await page.getByRole('button',{name:'End shift'}).click();
  await expect(page.getByRole('heading',{name:'Deadline Guardian'})).toBeVisible();
  expect(await page.locator('#office').boundingBox()).toEqual(fieldBefore);
  await expect(page.locator('#metrics')).toContainText('100%');
  await page.getByLabel('Nickname').fill('Browser Test');
  await page.getByLabel('Email',{exact:false}).first().fill('example@example.com');
  await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:'Post score'}).click();
  await expect(page.locator('#boardStatus')).toContainText('Your place this week');
  await expect(page.locator('#leaderboard')).toContainText('Browser Test');
  await expect(page.getByRole('button',{name:'Share result'})).toBeVisible();
  await page.screenshot({path:'test-results/results-preview.png'});
  const another=await browser.newContext();
  try {
    const publicResponse=await another.request.get(page.url()+'api/leaderboard');
    expect(await publicResponse.text()).toContain('Browser Test');
    expect(await publicResponse.text()).not.toContain('example@example.com');
  } finally { await another.close(); }
  const rejected=await request.post('/api/leaderboard',{data:{
    version:runVersion,id:'abac1234-0000-0000-0000-000000000001',alias:'Fake',score:9000,finish:0,moves:[],
  }});
  expect(rejected.status()).toBe(400);
  await page.getByRole('button',{name:/Play again/}).click();
  await expect(page.locator('#time')).toHaveText('LV 1');
  expect(errors).toEqual([]);
});

test('touch shows only the current destination at 375px',async({browser})=>{
  const context=await browser.newContext({viewport:{width:375,height:730},hasTouch:true,isMobile:true});
  try {
    const page=await context.newPage();
    await page.goto('/');
    await page.getByRole('button',{name:/Start shift/}).tap();
    await scene(page,'client',true);
    await expect(page.locator('#folderRoute')).toHaveText('To: Design');
    await expect(page.locator('#controls')).toHaveCSS('clip-path','inset(50%)');
    expect(await page.locator('body').evaluate(body=>body.scrollWidth)).toBeLessThanOrEqual(375);
    await page.screenshot({path:'test-results/mobile-preview.png'});
    const fieldBefore = await page.locator('#office').boundingBox();
    await page.getByRole('button',{name:'End shift'}).tap();
    await expect(page.getByRole('heading',{name:'Finding your rhythm'})).toBeVisible();
    expect(await page.locator('#office').boundingBox()).toEqual(fieldBefore);
    await page.screenshot({path:'test-results/mobile-results.png'});
  } finally { await context.close(); }
});

test('patience turns from happy to angry as the deadline approaches',()=>{
  expect([28,20,13,5].map(remaining=>patienceMood(remaining,28).emoji)).toEqual(['😊','🙂','😐','😠']);
  expect(patienceMood(-1,28).label).toBe('Angry');
});

test('progression starts one at a time and the third missed customer ends the shift',()=>{
  const shift=new Shift();
  shift.start();
  expect(shift.clients.map(client=>client.id)).toEqual([1]);
  shift.advanceTo(15_000);
  expect(shift.clients.map(client=>client.id)).toEqual([1]);
  shift.advanceTo(28_000);
  expect(shift.departures).toEqual([1]);
  expect(shift.phase).toBe('playing');
  shift.advanceTo(200_000);
  expect(shift.phase).toBe('finished');
  expect(shift.missed).toBe(mistakeLimit);
  expect(shift.clock).toBeGreaterThan(45_000);
});

test('coffee resumes a later sleeping desk and refills the manager',()=>{
  const shift=new Shift();
  shift.start();
  shift.delivered=3;
  shift.energy=2;
  shift.advanceTo(10_000);
  expect(shift.clients).toHaveLength(2);
  expect(shift.interact('client',2)).toBe('receive');
  expect(shift.interact('dev')).toBe('give');
  shift.advanceTo(11_100);
  expect(shift.developerAsleep).toBe(true);
  const progress=shift.progress('dev');
  shift.advanceTo(12_000);
  expect(shift.progress('dev')).toBe(progress);
  expect(shift.interact('coffee')).toBe('coffee');
  shift.advanceTo(13_200);
  expect(shift.energy).toBe(energyMax);
  expect(shift.hasCoffee).toBe(true);
  expect(shift.interact('dev')).toBe('wake');
  shift.advanceTo(13_600);
  expect(shift.ready('dev')).toBe(true);
  expect(summarize(shift).coffee).toBe(1);
});
