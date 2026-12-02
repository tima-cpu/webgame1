import Phaser from 'phaser';
import { Shift, desks, energyMax, orderCount, stations, type Desk, type Folder, type Interaction, type Station } from './shift';
import { makeStatusTextures, makeStatusBubble } from './status-art';
import './style.css';

const width = 1000;
const height = 563;
const aisle = 380;
const home = new Phaser.Math.Vector2(490, 487);
const shift = new Shift();
const art = ['office', 'work-a', 'work-b', 'rest', 'dev-sleep', 'customers', 'manager-idle', 'manager-carry-idle', 'manager-run'] as const;
const crops: Record<Desk, [number, number]> = { dev: [244, 360], design: [456, 565], qa: [689, 791] };
const bubbleX: Record<Desk, number> = { dev: 310, design: 516, qa: 746 };

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const time = element('time');
const score = element('score');
const energy = element('energy');
const queue = element('queue');
const folderName = element('folderName');
const folderIcon = element('folderIcon');
const folderRoute = element('folderRoute');
const feedback = element('feedback');
const curtain = element('curtain');
const command = element('command');
const heldPanel = element('heldPanel');
const start = element<HTMLButtonElement>('start');
const buttons = new Map<Station, HTMLButtonElement>();
const queueCards = new Map<number, HTMLButtonElement>();
const clientColors = ['#9ec2ff', '#e3b2ff', '#ffe29a', '#a8e8d4'];
const roleLabels = { design:'DESIGN',dev:'DEV',qa:'QA',client:'CLIENT' } as const;
let lastFolder: Folder | null = null;
let lastPhase: Shift['phase'] = 'intro';

function timeLabel(seconds: number) {
  return '00:' + Math.ceil(seconds).toString().padStart(2, '0');
}

function stationStatus(station: Station) {
  if (station === 'client') return shift.waitingCount ? shift.waitingCount + ' new' : 'Return folders here';
  if (station === 'coffee') return shift.brewing ? 'Brewing…' : shift.hasCoffee ? 'Drink coffee' : shift.developerAsleep && !shift.held ? 'Brew for Dev' : shift.energy === energyMax ? 'Energy full' : 'Restore energy';
  if (!shift.jobs[station]) return 'Available';
  if (station === 'dev' && shift.developerAsleep) return 'Asleep · wake up';
  if (!shift.ready(station)) return 'Working';
  return 'Ready · pick up';
}

function renderInterface() {
  const remaining = timeLabel(shift.remaining);
  if (time.textContent !== remaining) time.textContent = remaining;
  time.classList.toggle('urgent', shift.remaining <= 10);
  const cash = '€' + shift.score;
  if (score.textContent !== cash) score.textContent = cash;
  const charge = shift.energy + '/' + energyMax;
  if (energy.textContent !== charge) energy.textContent = charge;
  energy.classList.toggle('urgent', shift.energy <= 2);
  if (feedback.textContent !== shift.message) feedback.textContent = shift.message;
  heldPanel.hidden = shift.phase !== 'playing' || !(shift.held || shift.hasCoffee);
  for (const [station, button] of buttons) {
    const status = stationStatus(station);
    const label = button.querySelector('small')!;
    if (label.textContent !== status) label.textContent = status;
    button.dataset.state = status;
  }

  if (lastFolder !== shift.held) {
    lastFolder = shift.held;
    folderName.textContent = lastFolder ? '#' + lastFolder.client.id + ' ' + lastFolder.client.brief.title : 'No folder';
    folderIcon.style.color = lastFolder ? clientColors[lastFolder.client.id - 1] : '';
    folderIcon.textContent = lastFolder ? stations[Shift.destination(lastFolder)].icon : '▤';
    folderRoute.replaceChildren();
    lastFolder?.client.brief.route.forEach((station, index) => {
      const item = document.createElement('li');
      const current = index === lastFolder!.step;
      item.dataset.status = current ? 'next' : index < lastFolder!.step ? 'done' : 'pending';
      if (current) item.setAttribute('aria-current', 'step');
      item.textContent = (current ? 'Next: ' : index < lastFolder!.step ? '✓ ' : '') +
        (station === 'client' ? 'Client' : stations[station].title);
      folderRoute.append(item);
    });
  }
  if (shift.hasCoffee) {
    if (folderName.textContent !== 'Coffee for Development') {
      folderName.textContent = 'Coffee for Development';
      folderIcon.textContent = '☕';
    }
  } else if (!shift.held && folderName.textContent !== 'No folder') {
    folderName.textContent = 'No folder';
    folderIcon.textContent = '▤';
  }

  if (lastPhase === shift.phase) return;
  lastPhase = shift.phase;
  curtain.hidden = shift.phase === 'playing';
  command.inert = shift.phase !== 'playing';
  if (shift.phase === 'playing') {
    element('canvas').focus({ preventScroll: true });
    return;
  }
  element('examples').hidden = true;
  element('eyebrow').textContent = shift.delivered + ' / ' + orderCount + ' ORDERS DELIVERED';
  element('headline').textContent = shift.phase === 'won' ? 'Release delivered.' : 'Release missed.';
  element('description').textContent = 'You earned €' + shift.score + '. Orders missed: ' + shift.missed + '.';
  start.textContent = 'Play again →';
  start.focus({ preventScroll: true });
}

class Office extends Phaser.Scene {
  private manager!: Phaser.GameObjects.Sprite;
  private visitors: { avatar: Phaser.GameObjects.Sprite; hit: Phaser.GameObjects.Zone; marker: ReturnType<typeof makeStatusBubble>; patience: Phaser.GameObjects.Rectangle; queueX: number }[] = [];
  private folder!: Phaser.GameObjects.Container;
  private folderSymbol!: Phaser.GameObjects.Text;
  private notePaper!: Phaser.GameObjects.Rectangle;
  private coffeeIcon!: Phaser.GameObjects.Image;
  private steam: Phaser.GameObjects.Rectangle[] = [];
  private selected: Station | null = null;
  private selectedClient?: number;
  private path: Phaser.Math.Vector2[] = [];
  private badges = new Map<Station, Phaser.GameObjects.Text>();
  private deskStatus = new Map<Desk, ReturnType<typeof makeStatusBubble>>();
  private actors = new Map<Desk, Phaser.GameObjects.Image>();
  private progress = new Map<Desk, Phaser.GameObjects.Rectangle>();
  private arrivalEffect: Phaser.GameObjects.Image | Phaser.GameObjects.Text | null = null;
  private floatingNote: Phaser.GameObjects.Text | null = null;

  preload() {
    for (const key of art) {
      if (key === 'customers') this.load.spritesheet(key, './art/customers.png', { frameWidth: 112, frameHeight: 160 });
      else if (key === 'manager-run') this.load.spritesheet(key, './art/manager-run.png', { frameWidth: 144, frameHeight: 176 });
      else this.load.image(key, './art/' + key + '.png');
    }
  }

  create() {
    this.add.image(0, 0, 'office').setOrigin(0).setDisplaySize(width, height);
    makeStatusTextures(this);
    for (const desk of desks) {
      const [left, right] = crops[desk];
      for (const frame of desk === 'dev' ? ['work-a', 'work-b', 'rest', 'dev-sleep'] : ['work-a', 'work-b', 'rest']) {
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
      this.deskStatus.set(desk,makeStatusBubble(this,bubbleX[desk],96));
    }
    for (let i=0;i<orderCount;i++) {
      this.anims.create({ key: 'customer-'+i, frames: this.anims.generateFrameNumbers('customers',{ frames:[i,i+4] }), frameRate:2+i*.38, repeat:-1, yoyo:true, repeatDelay:250+i*210 });
      const avatar = this.add.sprite(60, 499, 'customers',i).setOrigin(.5, 1)
        .setScale(.89).setDepth(2).setVisible(false);
      const hit = this.add.zone(0,0,101,181).setOrigin(.5,1).setDepth(7)
        .setInteractive({ useHandCursor:true }).setVisible(false);
      hit.on('pointerdown', () => this.go('client',i+1));
      const marker = makeStatusBubble(this,0,0,105);
      marker.bubble.setDepth(5).setVisible(false);
      marker.icon.setPosition(-32,-1);
      marker.number.setPosition(-16,-1).setFontSize(12);
      const patience = this.add.rectangle(0, 0, 44, 5, 0x9ec2ff).setOrigin(0,.5).setDepth(5).setVisible(false);
      this.visitors.push({ avatar, hit, marker, patience, queueX:0 });
    }
    for (const [key, frames] of [['run', [0,1,2,3]], ['run-carry', [4,5,6,7]]] as const) {
      this.anims.create({ key, frames: this.anims.generateFrameNumbers('manager-run', { frames: [...frames] }), frameRate: 11, repeat: -1 });
    }
    this.manager = this.add.sprite(home.x, home.y, 'manager-idle').setOrigin(.5, .94)
      .setScale(.45).setDepth(5);
    this.folderSymbol = this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#162468' }).setOrigin(.5);
    this.notePaper = this.add.rectangle(0, 0, 25, 30, 0xd9e1ff).setStrokeStyle(3, 0x383faa);
    this.coffeeIcon = this.add.image(0,-1,'status-coffee').setScale(1.3);
    this.steam = Array.from({length:3}, () => this.add.rectangle(0,0,5,5,0xdbe5ff).setDepth(5).setVisible(false));
    this.folder = this.add.container(0, 0, [this.notePaper, this.folderSymbol, this.coffeeIcon])
      .setDepth(6).setVisible(false);

    for (const [id, settings] of Object.entries(stations) as [Station, typeof stations[Station]][]) {
      const zone = this.add.zone(settings.left, settings.top, settings.width, settings.height).setOrigin(0).setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => this.go(id));
      const counter = id === 'client' || id === 'coffee';
      const center = settings.left + settings.width * .5;
      const signX = id === 'client' ? 78 : center;
      const signY = id === 'client' ? 392 : counter ? 474 : 263;
      const sign = this.add.text(counter ? signX : signX+10, signY, id === 'client' ? 'RECEPTION' : settings.title, {
        fontFamily: 'monospace', fontStyle: 'bold', fontSize: counter ? '17px' : '16px',
        color: counter ? '#ffe4a0' : '#f5f4ff', backgroundColor: '#111834',
        padding: { x: 7, y: 4 }
      }).setOrigin(.5).setDepth(4);
      if (!counter) this.add.image(sign.x-sign.width/2-9,signY,'status-'+id).setDepth(4);
      if (id === 'coffee') this.badges.set(id, this.add.text(center,325,'', {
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
      this.selectedClient = undefined;
      this.path = [];
      this.arrivalEffect?.destroy();
      this.arrivalEffect = null;
      this.floatingNote?.destroy();
      this.floatingNote = null;
      this.manager.setPosition(home.x, home.y).setFlipX(false);
      renderInterface();
    });
    renderInterface();
  }

  private go(id: Station, clientId?: number) {
    if (shift.phase !== 'playing' || shift.brewing) return;
    this.selected = id;
    this.selectedClient = clientId;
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
    const carriedCoffee = shift.hasCoffee;
    const action = shift.interact(station,this.selectedClient);
    if (action === 'wake') this.animateWake(carriedCoffee);
    else if (action !== 'none') this.animateHandoff(station, action, shift.score - previousCash);
    else {
      const y = station === 'client' || station === 'coffee' ? 294 : 70;
      this.showNotice(stations[station].x,y,shift.message);
    }
  }

  private showNotice(x: number, y: number, message: string) {
    this.floatingNote?.destroy();
    const note = this.add.text(Phaser.Math.Clamp(x,125,875),y,message,{
      fontFamily:'monospace', fontStyle:'bold', fontSize:'15px', align:'center', color:'#fff6e2',
      backgroundColor:'#172249', padding:{x:8,y:5},wordWrap:{width:232},
    }).setOrigin(.5,1).setDepth(14);
    this.floatingNote = note;
    this.tweens.add({ targets:note, y:y-26, alpha:0, delay:1240,duration:410,
      onComplete:()=>{ if (this.floatingNote===note) this.floatingNote=null; note.destroy(); } });
  }

  private animateWake(withCoffee: boolean) {
    const x = bubbleX.dev;
    const effect = this.add.image(x,166,withCoffee ? 'status-coffee' : 'status-working').setScale(1.25).setDepth(11);
    this.tweens.add({ targets:effect, y:123, scale:1.75, alpha:0, duration:490,
      onComplete:()=>effect.destroy() });
  }

  private animateHandoff(station: Station, action: Interaction, payout: number) {
    const counter = station === 'client' || station === 'coffee';
    const settings = stations[station];
    const deskX = counter ? settings.left + settings.width * .54 : settings.x;
    const deskY = counter ? 420 : 238;
    const managerY = this.manager.y - 131;
    const receive = action === 'receive';
    const paper = action === 'coffee' ? this.add.image(deskX,deskY,'status-coffee') : this.add.text(receive ? deskX : this.manager.x, receive ? deskY : managerY, payout ? '+' + payout + ' €' : '▤', {
      fontFamily: 'monospace', fontStyle: 'bold', fontSize: '25px', color: payout ? '#ffd777' : '#dce4ff',
      stroke: '#151838', strokeThickness: 5,
    }).setOrigin(.5).setDepth(9);
    this.arrivalEffect?.destroy();
    this.arrivalEffect = paper;
    this.tweens.add({
      targets: paper, x: receive ? this.manager.x : deskX, y: receive ? managerY : deskY - (payout || action==='coffee' ? 35 : 0),
      alpha: .2, duration: payout ? 520 : 270, ease: 'Quad.easeOut',
      onComplete: () => { if (this.arrivalEffect === paper) this.arrivalEffect = null; paper.destroy(); },
    });
  }

  private move(seconds: number) {
    let budget = (shift.energy === 0 ? 380 : 630) * seconds;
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
    }
  }

  private renderManager() {
    const carried = shift.held;
    const carrying = Boolean(carried || shift.hasCoffee);
    const moving = shift.phase === 'playing' && this.path.length > 0;
    if (moving) {
      this.manager.setScale(.74).setOrigin(.5,.91).play(carrying ? 'run-carry' : 'run',true);
    } else {
      this.manager.stop();
      if (carrying) this.manager.setTexture('manager-carry-idle').setScale(.74).setOrigin(.5,.91);
      else this.manager.setTexture('manager-idle').setScale(.45).setOrigin(.5,.94);
    }
    this.folder.setVisible(carrying);
    if (carrying) {
      const bounce = moving ? Math.round(Math.sin(shift.elapsed*34)*2) : 0;
      this.folder.setPosition(this.manager.x + (this.manager.flipX ? -10 : 10), this.manager.y - 133 + bounce);
      this.notePaper.setVisible(Boolean(carried));
      this.folderSymbol.setVisible(Boolean(carried)).setText(carried ? '#' + carried.client.id : '');
      this.coffeeIcon.setVisible(shift.hasCoffee);
      if (carried) this.notePaper.setFillStyle(Number('0x'+clientColors[carried.client.id-1].slice(1)));
    }
  }

  update(_time: number, delta: number) {
    if (!this.manager) return;
    const seconds = delta / 1000;
    shift.update(seconds);
    if (shift.phase === 'playing') this.move(seconds);
    if (shift.departures.length) {
      const first = this.visitors[shift.departures[0]-1].avatar;
      this.showNotice(first.x,first.y-182,shift.departures.length===1 ? 'Client #' + shift.departures[0] + ' left' : shift.departures.length + ' clients left');
    }

    this.renderClients();
    this.renderManager();

    this.badges.get('coffee')!.setVisible(shift.brewing)
      .setText('BREWING' + '.'.repeat(1+Math.floor(shift.elapsed*5)%3));
    this.steam.forEach((puff,index)=>{
      puff.setVisible(shift.brewing);
      if (shift.brewing) {
        const lift = (shift.elapsed*2 + index/3)%1;
        puff.setPosition(832 + Math.round(Math.sin(lift*5+index)*5),345-Math.round(lift*24))
          .setAlpha(1-lift);
      }
    });
    desks.forEach((desk, index) => {
      const job = shift.jobs[desk];
      const ready = shift.ready(desk);
      const actor = this.actors.get(desk)!;
      const sleeping = desk === 'dev' && shift.developerAsleep;
      const busy = Boolean(job && !ready && !sleeping);
      const pause = Math.floor((shift.elapsed + index*.43) * 1.15) % 3 === 1;
      const animation = Math.floor(shift.elapsed * (desk === 'design' ? 3.2 : 4.8)) % 2 ? 'work-a' : 'work-b';
      const pose = sleeping ? 'dev-sleep' : busy ? animation : 'rest';
      actor.setVisible(shift.phase === 'playing' && (sleeping || busy || pause));
      if (actor.visible && actor.texture.key !== pose) actor.setTexture(pose,desk);
      const bar = this.progress.get(desk)!;
      bar.setVisible(busy || sleeping);
      if (job && !ready) bar.setScale(shift.progress(desk),1);
      const { icon, number } = this.deskStatus.get(desk)!;
      const status = sleeping ? 'sleep' : ready ? 'ready' : busy ? 'working' : 'idle';
      if (icon.texture.key !== 'status-' + status) icon.setTexture('status-' + status);
      icon.setX(job ? -15 : 0);
      icon.setY(sleeping ? -1 + Math.round(Math.sin(shift.elapsed*5)*3) : -1);
      const orderNumber = job ? '#' + job.folder.client.id : '';
      if (number.text !== orderNumber) number.setText(orderNumber);
    });
    renderInterface();
  }

  private renderClients() {
    this.visitors.forEach((sprite,index) => {
      const slot = shift.clients.findIndex(client => client.id===index+1);
      const client = shift.clients[slot];
      if (!client) {
        if (sprite.avatar.visible) {
          this.tweens.killTweensOf(sprite.avatar);
          sprite.avatar.setVisible(false).stop();
          sprite.hit.setVisible(false);
          sprite.marker.bubble.setVisible(false);
          sprite.patience.setVisible(false);
        }
        return;
      }
      const x = 131+slot*106;
      const y = 494+slot*11;
      if (!sprite.avatar.visible) {
        sprite.avatar.setPosition(x-20,y-5).setAlpha(.2).setVisible(true).play('customer-'+index);
        this.tweens.add({ targets:sprite.avatar, x,y,alpha:1,duration:280,ease:'Quad.easeOut' });
        sprite.queueX = x;
      } else if (sprite.queueX!==x) {
        this.tweens.killTweensOf(sprite.avatar);
        this.tweens.add({ targets:sprite.avatar, x,y,alpha:1,duration:230,ease:'Quad.easeOut' });
        sprite.queueX = x;
      }
      sprite.hit.setPosition(sprite.avatar.x,sprite.avatar.y).setVisible(true);
      sprite.marker.bubble.setPosition(sprite.avatar.x,sprite.avatar.y-169).setVisible(true);
      const requestIcon = client.brief.route[0];
      const label = '#'+ client.id + ' ' + roleLabels[requestIcon];
      if (sprite.marker.number.text !== label) sprite.marker.number.setText(label);
      if (sprite.marker.icon.texture.key !== 'status-' + requestIcon) sprite.marker.icon.setTexture('status-' + requestIcon);
      sprite.patience.setPosition(sprite.avatar.x-22,sprite.avatar.y-137).setVisible(true)
        .setScale(Phaser.Math.Clamp((client.deadline-shift.elapsed)/client.brief.patience,0,1),1)
        .setFillStyle(client.deadline-shift.elapsed < 5 ? 0xff9a80 : Number('0x'+clientColors[index].slice(1)));
    });
    for (const [id,card] of queueCards) {
      if (!shift.clients.some(client => client.id===id)) {
        card.remove();
        queueCards.delete(id);
      }
    }
    for (const client of shift.clients) {
      let card = queueCards.get(client.id);
      if (!card) {
        card = document.createElement('button');
        card.type = 'button';
        card.innerHTML = '<strong></strong><small></small><progress></progress>';
        card.style.setProperty('--client-color',clientColors[client.id-1]);
        card.querySelector('strong')!.textContent = '#' + client.id + ' ' + client.brief.title + ' · ' + roleLabels[client.brief.route[0]];
        card.addEventListener('click',() => this.go('client',client.id));
        queueCards.set(client.id,card);
        queue.append(card);
      }
      card.dataset.state = client.accepted ? 'active' : 'waiting';
      const status = card.querySelector('small')!;
      const left = Math.max(0,Math.ceil(client.deadline-shift.elapsed));
      const text = (client.accepted ? 'In progress · ' : 'Waiting · ') + left + 's';
      if (status.textContent!==text) status.textContent = text;
      const meter = card.querySelector('progress')!;
      meter.setAttribute('aria-label','Client #' + client.id + ' patience');
      meter.max = client.brief.patience;
      meter.value = Math.max(0, client.deadline-shift.elapsed);
    }
  }
}

start.disabled = true;
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'canvas',
  width, height,
  scene: Office,
  antialias: true,
  roundPixels: true,
  backgroundColor: '#101735',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
});
