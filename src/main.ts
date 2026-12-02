import Phaser from 'phaser';
import { Shift, desks, stations, type Desk, type Folder, type Interaction, type Station } from './shift';
import './style.css';

const width = 1000;
const height = 563;
const aisle = 380;
const home = new Phaser.Math.Vector2(490, 487);
const shift = new Shift();
const art = ['office', 'work-a', 'work-b', 'rest', 'visitor', 'manager-idle', 'manager-a', 'manager-b'] as const;
const crops: Record<Desk, [number, number]> = { dev: [244, 360], design: [456, 565], qa: [689, 791] };

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const time = element('time');
const score = element('score');
const folderName = element('folderName');
const folderIcon = element('folderIcon');
const folderRoute = element('folderRoute');
const feedback = element('feedback');
const curtain = element('curtain');
const command = element('command');
const start = element<HTMLButtonElement>('start');
const buttons = new Map<Station, HTMLButtonElement>();
let lastFolder: Folder | null = null;
let lastPhase: Shift['phase'] = 'intro';

function timeLabel(seconds: number) {
  return '00:' + Math.ceil(seconds).toString().padStart(2, '0');
}

function stationStatus(station: Station) {
  if (station === 'intake') return shift.nextBrief ? 'New brief' : 'No orders';
  if (station === 'delivery') return 'Client counter';
  if (!shift.jobs[station]) return 'Available';
  if (!shift.ready(station)) return 'Working';
  return 'Ready · pick up';
}

function renderInterface() {
  const remaining = timeLabel(shift.remaining);
  if (time.textContent !== remaining) time.textContent = remaining;
  time.classList.toggle('urgent', shift.remaining <= 10);
  const cash = '€' + shift.score;
  if (score.textContent !== cash) score.textContent = cash;
  if (feedback.textContent !== shift.message) feedback.textContent = shift.message;
  for (const [station, button] of buttons) {
    const status = stationStatus(station);
    const label = button.querySelector('small')!;
    if (label.textContent !== status) label.textContent = status;
    button.dataset.state = status;
  }

  if (lastFolder !== shift.held) {
    lastFolder = shift.held;
    folderName.textContent = lastFolder?.brief.title ?? 'No folder';
    folderIcon.textContent = lastFolder ? stations[Shift.destination(lastFolder)].icon : '▤';
    folderRoute.replaceChildren();
    lastFolder?.brief.route.forEach((station, index) => {
      const item = document.createElement('li');
      const current = index === lastFolder!.step;
      item.dataset.status = current ? 'next' : index < lastFolder!.step ? 'done' : 'pending';
      if (current) item.setAttribute('aria-current', 'step');
      item.textContent = (current ? 'Next: ' : index < lastFolder!.step ? '✓ ' : '') +
        (station === 'delivery' ? 'Client' : stations[station].title);
      folderRoute.append(item);
    });
  }

  if (lastPhase === shift.phase) return;
  lastPhase = shift.phase;
  curtain.hidden = shift.phase === 'playing';
  command.inert = shift.phase !== 'playing';
  if (shift.phase === 'playing') {
    buttons.get('intake')?.focus({ preventScroll: true });
    return;
  }
  element('examples').hidden = true;
  element('eyebrow').textContent = shift.delivered + ' / 2 ORDERS DELIVERED';
  element('headline').textContent = shift.phase === 'won' ? 'Release delivered.' : 'Time ran out.';
  const current = shift.held;
  const unfinishedDesk = desks.find(desk => shift.jobs[desk]);
  const next = unfinishedDesk ? stations[unfinishedDesk].title : null;
  const unfinished = current
    ? current.brief.title + ' still needed ' + (Shift.destination(current) === 'delivery' ? 'delivery to the client' : stations[Shift.destination(current)].title) + '.'
    : next ? next + ' still had a folder.' : 'A brief was still at the client counter.';
  element('description').textContent = shift.phase === 'won'
    ? 'You earned €' + shift.score + ' with ' + Math.ceil(shift.remaining) + ' seconds to spare.'
    : unfinished + ' You earned €' + shift.score + '.';
  start.textContent = 'Play again →';
  start.focus({ preventScroll: true });
}

class Office extends Phaser.Scene {
  private manager!: Phaser.GameObjects.Sprite;
  private visitor!: Phaser.GameObjects.Image;
  private folder!: Phaser.GameObjects.Container;
  private folderSymbol!: Phaser.GameObjects.Text;
  private selected: Station | null = null;
  private path: Phaser.Math.Vector2[] = [];
  private badges = new Map<Station, Phaser.GameObjects.Text>();
  private actors = new Map<Desk, Phaser.GameObjects.Image>();
  private progress = new Map<Desk, Phaser.GameObjects.Rectangle>();
  private arrivalEffect: Phaser.GameObjects.Text | null = null;

  preload() {
    for (const key of art) this.load.image(key, './art/' + key + '.png');
  }

  create() {
    this.add.image(0, 0, 'office').setOrigin(0).setDisplaySize(width, height);
    for (const desk of desks) {
      const [left, right] = crops[desk];
      for (const frame of ['work-a', 'work-b', 'rest']) {
        const texture = this.textures.get(frame);
        const bitmap = texture.getSourceImage();
        const x = Math.round(bitmap.width * left / width);
        const end = Math.round(bitmap.width * right / width);
        texture.add(desk, 0, x, 0, end - x, bitmap.height);
      }
      this.actors.set(desk, this.add.image(left, 107, 'rest', desk).setOrigin(0)
        .setDisplaySize(right - left, height * .24).setVisible(false).setDepth(1));
      this.progress.set(desk, this.add.rectangle(stations[desk].x - 35, 285, 70, 4, 0xa2b1ff)
        .setOrigin(0, 0.5).setDepth(4).setVisible(false));
    }
    this.visitor = this.add.image(88, 410, 'visitor').setOrigin(0, 1)
      .setDisplaySize(122, 102).setDepth(1).setVisible(false);
    this.anims.create({ key: 'run', frames: [{ key: 'manager-a' }, { key: 'manager-b' }], frameRate: 10, repeat: -1 });
    this.manager = this.add.sprite(home.x, home.y, 'manager-idle').setOrigin(.5, .94)
      .setScale(.36).setDepth(5);
    this.folderSymbol = this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#162468' }).setOrigin(.5);
    this.folder = this.add.container(0, 0, [this.add.rectangle(0, 0, 24, 28, 0xd9e1ff).setStrokeStyle(3, 0x383faa), this.folderSymbol])
      .setDepth(6).setVisible(false);

    for (const [id, settings] of Object.entries(stations) as [Station, typeof stations[Station]][]) {
      const zone = this.add.zone(settings.left, settings.top, settings.width, settings.height).setOrigin(0).setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => this.go(id));
      const counter = id === 'delivery' || id === 'intake';
      const center = settings.left + settings.width * .5;
      this.add.text(center, counter ? 474 : 263, settings.icon + ' ' + settings.title, {
        fontFamily: 'monospace', fontStyle: 'bold', fontSize: counter ? '17px' : '16px',
        color: id === 'delivery' ? '#ffe4a0' : '#f5f4ff', backgroundColor: '#111834',
        padding: { x: 7, y: 4 }
      }).setOrigin(.5).setDepth(4);
      this.badges.set(id, this.add.text(center, counter ? 325 : 111, '', {
        fontFamily: 'monospace', fontStyle: 'bold', align: 'center', fontSize: '14px',
        padding: { x: 7, y: 5 }, backgroundColor: '#1b2860'
      }).setOrigin(.5).setDepth(4).setVisible(false));

      const button = document.createElement('button');
      button.type = 'button';
      button.innerHTML = '<span aria-hidden="true"></span><strong></strong><small></small>';
      button.querySelector('span')!.textContent = settings.icon;
      button.querySelector('strong')!.textContent = settings.title;
      button.setAttribute('aria-label', settings.title);
      button.addEventListener('click', () => this.go(id));
      element('controls').append(button);
      buttons.set(id, button);
    }
    start.disabled = false;
    start.addEventListener('click', () => {
      shift.start();
      this.selected = null;
      this.path = [];
      this.arrivalEffect?.destroy();
      this.arrivalEffect = null;
      this.manager.setPosition(home.x, home.y).setFlipX(false);
      renderInterface();
    });
    renderInterface();
  }

  private go(id: Station) {
    if (shift.phase !== 'playing') return;
    this.selected = id;
    const dest = stations[id];
    if (Phaser.Math.Distance.Between(this.manager.x, this.manager.y, dest.x, dest.y) < 3) {
      this.path = [];
      this.arrive();
      return;
    }
    const route = [new Phaser.Math.Vector2(this.manager.x, aisle), new Phaser.Math.Vector2(dest.x, aisle), new Phaser.Math.Vector2(dest.x, dest.y)];
    let previous = new Phaser.Math.Vector2(this.manager.x, this.manager.y);
    this.path = route.filter(point => {
      const different = point.distance(previous) > 2;
      if (different) previous = point;
      return different;
    });
  }

  private arrive() {
    if (!this.selected) return;
    const station = this.selected;
    this.selected = null;
    const previousCash = shift.score;
    const action = shift.interact(station);
    if (action !== 'none') this.animateHandoff(station, action, shift.score - previousCash);
  }

  private animateHandoff(station: Station, action: Interaction, payout: number) {
    const counter = station === 'delivery' || station === 'intake';
    const settings = stations[station];
    const deskX = counter ? settings.left + settings.width * .54 : settings.x;
    const deskY = counter ? 420 : 238;
    const managerY = this.manager.y - 44;
    const receive = action === 'receive';
    const paper = this.add.text(receive ? deskX : this.manager.x, receive ? deskY : managerY, payout ? '+' + payout + ' €' : '▤', {
      fontFamily: 'monospace', fontStyle: 'bold', fontSize: '25px', color: payout ? '#ffd777' : '#dce4ff',
      stroke: '#151838', strokeThickness: 5,
    }).setOrigin(.5).setDepth(9);
    this.arrivalEffect?.destroy();
    this.arrivalEffect = paper;
    this.tweens.add({
      targets: paper, x: receive ? this.manager.x : deskX, y: receive ? managerY : deskY - (payout ? 35 : 0),
      alpha: .2, duration: payout ? 520 : 270, ease: 'Quad.easeOut',
      onComplete: () => { if (this.arrivalEffect === paper) this.arrivalEffect = null; paper.destroy(); },
    });
  }

  private move(seconds: number) {
    let budget = 630 * seconds;
    while (this.path.length) {
      const point = this.path[0];
      const dx = point.x - this.manager.x;
      const dy = point.y - this.manager.y;
      const distance = Math.hypot(dx, dy);
      if (Math.abs(dx) > 2) this.manager.setFlipX(dx < 0);
      if (distance <= budget) {
        this.manager.setPosition(point.x, point.y);
        this.path.shift();
        budget -= distance;
      } else {
        this.manager.setPosition(this.manager.x + dx * budget / distance, this.manager.y + dy * budget / distance);
        break;
      }
    }
    if (!this.path.length) {
      this.arrive();
      if (this.manager.anims.isPlaying) this.manager.stop().setTexture('manager-idle');
    } else {
      this.manager.play('run', true);
    }
  }

  update(_time: number, delta: number) {
    if (!this.manager) return;
    const seconds = delta / 1000;
    shift.update(seconds);
    if (shift.phase === 'playing') this.move(seconds);
    else if (this.manager.anims.isPlaying) this.manager.stop().setTexture('manager-idle');

    this.visitor.setVisible(shift.phase === 'playing' && shift.orderAvailable);
    const carried = shift.held;
    this.folder.setVisible(Boolean(carried));
    if (carried) {
      this.folder.setPosition(this.manager.x + (this.manager.flipX ? -21 : 21), this.manager.y - 43);
      this.folderSymbol.setText(stations[Shift.destination(carried)].icon);
    }

    const intake = this.badges.get('intake')!;
    intake.setVisible(Boolean(shift.nextBrief)).setText(shift.nextBrief ? 'NEW · ' + shift.nextBrief.title : '');
    desks.forEach((desk, index) => {
      const job = shift.jobs[desk];
      const ready = shift.ready(desk);
      const actor = this.actors.get(desk)!;
      const busy = Boolean(job && !ready);
      const pause = Math.floor((shift.elapsed + index*.43) * 1.15) % 3 === 1;
      const animation = Math.floor(shift.elapsed * (desk === 'design' ? 3.2 : 4.8)) % 2 ? 'work-a' : 'work-b';
      actor.setVisible(shift.phase === 'playing' && (busy || pause));
      if (actor.visible && actor.texture.key !== (busy ? animation : 'rest')) actor.setTexture(busy ? animation : 'rest', desk);
      const bar = this.progress.get(desk)!;
      bar.setVisible(busy);
      if (job && busy) bar.setScale(Phaser.Math.Clamp(1 - (job.readyAt - shift.elapsed) / job.duration, 0, 1), 1);
      const badge = this.badges.get(desk)!;
      badge.setVisible(Boolean(job));
      if (job) badge.setText((ready ? 'READY · ' : 'WORKING · ') + job.folder.brief.title)
        .setColor(ready ? '#ffe4a0' : '#e5ebff');
    });
    renderInterface();
  }
}

start.disabled = true;
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'canvas',
  width, height,
  scene: Office,
  pixelArt: true,
  backgroundColor: '#101735',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
});
