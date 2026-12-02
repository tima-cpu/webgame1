export const stations = {
  client: { title: 'Client Counter', icon: '✉', x: 410, y: 465, left: 40, top: 320, width: 261, height: 200 },
  design: { title: 'Design', icon: '◇', x: 536, y: 330, left: 453, top: 123, width: 187, height: 170 },
  dev: { title: 'Development', icon: '</>', x: 322, y: 330, left: 232, top: 123, width: 189, height: 170 },
  qa: { title: 'QA', icon: '✓', x: 756, y: 330, left: 676, top: 123, width: 181, height: 170 },
  coffee: { title: 'Coffee', icon: '☕', x: 720, y: 458, left: 744, top: 320, width: 245, height: 190 },
} as const;

export type Station = keyof typeof stations;
export type Desk = 'design' | 'dev' | 'qa';
export const desks = ['design', 'dev', 'qa'] as const;

export const energyMax = 8;
export const mistakeLimit = 3;
export const tickMs = 50;
export const runVersion = 2;
export const homePosition = { x: 490, y: 487 };
export const aisleY = 380;

type Destination = Desk | 'client';
type Brief = { title: string; desk: Desk; value: number };
const briefs: readonly Brief[] = [
  { title: 'App Icon', desk: 'design', value: 100 },
  { title: 'Login Fix', desk: 'dev', value: 120 },
  { title: 'Checkout Test', desk: 'qa', value: 120 },
  { title: 'Landing Screen', desk: 'design', value: 130 },
  { title: 'API Fix', desk: 'dev', value: 140 },
  { title: 'Release Test', desk: 'qa', value: 150 },
];
const workTime: Record<Desk, number> = { design: 1.65, dev: 2, qa: 1.5 };

export type Client = { id: number; variant: number; brief: Brief; deadline: number; patience: number; accepted: boolean };
export type Folder = { client: Client; ready: boolean };
type Job = { folder: Folder; readyAt: number; duration: number };
export type Interaction = 'receive' | 'give' | 'deliver' | 'coffee' | 'wake' | 'none';
export type MoveRecord = { at: number; station: Station; client?: number };

export class Shift {
  phase: 'intro' | 'playing' | 'finished' = 'intro';
  clock = 0;
  jobs: Partial<Record<Desk, Job>> = {};
  held: Folder | null = null;
  clients: Client[] = [];
  delivered = 0;
  missed = 0;
  departures: number[] = [];
  score = 0;
  energy = energyMax;
  coffeeUntil = 0;
  hasCoffee = false;
  coffeeCount = 0;
  pickupSeconds = 0;
  pickupCount = 0;
  parallelSeconds = 0;
  private lastNapDelivery = -3;
  private takeaway = false;
  private sleepSince: number | null = null;
  private orderSeq = 0;
  private nextArrival = 0;
  message = 'Pick up the first brief at Reception.';

  get elapsed() { return this.clock / 1000; }
  get level() { return 1 + Math.floor(this.delivered / 3); }
  get waitingCount() { return this.clients.filter(client => !client.accepted).length; }
  get brewing() { return this.coffeeUntil > this.elapsed; }
  get developerAsleep() { return this.sleepSince !== null; }
  get speed() { return this.energy === 0 ? 315 : this.energy <= 2 ? 470 : 630; }

  start() {
    Object.assign(this, new Shift());
    this.phase = 'playing';
    this.admit();
  }

  advanceTo(clock: number) {
    this.departures = [];
    while (this.phase === 'playing' && this.clock + tickMs <= clock) {
      this.clock += tickMs;
      this.advance();
    }
  }

  finish() {
    this.phase = 'finished';
  }

  private advance() {
    const now = this.elapsed;
    this.expire();
    if (this.missed >= mistakeLimit) {
      this.finish();
      return;
    }
    const development = this.jobs.dev;
    if (this.level >= 2 && this.delivered >= this.lastNapDelivery + 3 && development && !this.developerAsleep &&
      now >= development.readyAt - development.duration * .55 && now < development.readyAt) {
      this.lastNapDelivery = this.delivered;
      this.sleepSince = now;
      this.message = 'Development fell asleep. Visit the desk or bring coffee.';
    }
    if (desks.filter(desk => this.jobs[desk] && !this.ready(desk)).length >= 2) this.parallelSeconds += tickMs / 1000;
    for (const desk of desks) {
      const job = this.jobs[desk];
      if (job && this.ready(desk) && job.readyAt > now - tickMs / 1000) {
        this.message = 'Order #' + job.folder.client.id + ' is ready at ' + stations[desk].title + '.';
      }
    }
    if (this.coffeeUntil && now >= this.coffeeUntil) {
      this.coffeeUntil = 0;
      this.coffeeCount++;
      this.energy = energyMax;
      this.hasCoffee = this.takeaway && this.developerAsleep;
      this.takeaway = false;
      this.message = this.hasCoffee ? 'Energy restored. Take the cup to Development.' : 'Coffee ready. Energy restored.';
    }
    this.admit();
  }

  static destination(folder: Folder): Destination {
    return folder.ready ? 'client' : folder.client.brief.desk;
  }

  ready(desk: Desk) {
    const job = this.jobs[desk];
    return Boolean(job && !(desk === 'dev' && this.developerAsleep) && this.elapsed >= job.readyAt);
  }

  progress(desk: Desk) {
    const job = this.jobs[desk];
    if (!job) return 0;
    const clock = desk === 'dev' ? this.sleepSince ?? this.elapsed : this.elapsed;
    return Math.max(0, Math.min(1, 1 - (job.readyAt - clock) / job.duration));
  }

  interact(station: Station, clientId?: number): Interaction {
    if (this.phase !== 'playing' || this.brewing) return 'none';
    if (station === 'coffee') return this.drink();
    if (station === 'dev' && this.developerAsleep) return this.wake();
    if (this.hasCoffee) {
      this.message = 'Coffee goes to Development. Return to the machine to drink it instead.';
      return 'none';
    }
    if (station === 'client') return this.held ? this.deliver() : this.collectBrief(clientId);

    const job = this.jobs[station];
    if (this.held) {
      if (Shift.destination(this.held) !== station || (job && !this.ready(station))) {
        this.message = Shift.destination(this.held) !== station ? 'Check the destination on the folder.' : 'This desk is still working.';
        return 'none';
      }
      const duration = workTime[station];
      this.jobs[station] = { folder: this.held, readyAt: this.elapsed + duration, duration };
      this.held = job ? this.pickup(job) : null;
      this.spend(1);
      this.message = this.held ? 'Swapped folders. Return #' + this.held.client.id + ' to the client.' : stations[station].title + ' is working.';
      return 'give';
    }
    if (!job || !this.ready(station)) {
      this.message = job ? 'Still working.' : 'This desk is free.';
      return 'none';
    }
    this.held = this.pickup(job);
    delete this.jobs[station];
    this.message = 'Return the finished folder to client #' + this.held.client.id + '.';
    return 'receive';
  }

  private drink(): Interaction {
    if (this.hasCoffee) {
      this.hasCoffee = false;
      this.message = 'Drank the cup.';
      return 'coffee';
    }
    this.takeaway = this.developerAsleep && !this.held;
    if (this.energy === energyMax && !this.takeaway) {
      this.message = 'Energy is already full.';
      return 'none';
    }
    this.coffeeUntil = this.elapsed + 1.1;
    this.message = this.takeaway ? 'Brewing a cup for Development.' : 'Brewing coffee.';
    return 'coffee';
  }

  private wake(): Interaction {
    const job = this.jobs.dev!;
    const remaining = Math.max(.18, job.readyAt - this.sleepSince!);
    job.readyAt = this.elapsed + (this.hasCoffee ? remaining * .25 : remaining);
    this.message = this.hasCoffee ? 'Coffee delivered. Development is working faster.' : 'Development woke up.';
    this.sleepSince = null;
    this.hasCoffee = false;
    return 'wake';
  }

  private pickup(job: Job): Folder {
    this.pickupSeconds += this.elapsed - job.readyAt;
    this.pickupCount++;
    this.spend(1);
    return { client: job.folder.client, ready: true };
  }

  private collectBrief(clientId?: number): Interaction {
    const client = this.clients.find(entry => !entry.accepted && (clientId === undefined || entry.id === clientId));
    if (!client) {
      this.message = 'No new brief from that client.';
      return 'none';
    }
    client.accepted = true;
    this.held = { client, ready: false };
    this.spend(1);
    this.message = 'Order #' + client.id + ' goes to ' + stations[client.brief.desk].title + '.';
    return 'receive';
  }

  private spend(amount: number) {
    this.energy = Math.max(0, this.energy - amount);
  }

  private admit() {
    const slots = Math.min(3,this.level);
    if (this.clients.length >= slots || this.elapsed < this.nextArrival) return;
    const brief = briefs[this.orderSeq % briefs.length];
    const patience = Math.max(11,28 - (this.level-1)*2.1);
    const variant = [0,1,2,3].map(offset=>(this.orderSeq+offset)%4)
      .find(index=> !this.clients.some(client=>client.variant===index))!;
    this.clients.push({ id: ++this.orderSeq, variant, brief, deadline: this.elapsed+patience, patience, accepted: false });
    this.nextArrival = this.elapsed + Math.max(3,10 - (this.level-1)*1.1);
  }

  private expire() {
    const expired = this.clients.filter(client => client.deadline <= this.elapsed);
    if (!expired.length) return;
    const ids = new Set(expired.map(client => client.id));
    this.departures.push(...ids);
    this.clients = this.clients.filter(client => !ids.has(client.id));
    if (this.held && ids.has(this.held.client.id)) this.held = null;
    for (const desk of desks) {
      const folder = this.jobs[desk]?.folder;
      if (folder && ids.has(folder.client.id)) {
        delete this.jobs[desk];
        if (desk === 'dev') this.sleepSince = null;
      }
    }
    this.missed += expired.length;
    this.message = expired.length === 1 ? 'Client #' + expired[0].id + ' left.' : expired.length + ' clients left.';
  }

  private deliver(): Interaction {
    if (!this.held?.ready) {
      this.message = 'This order still needs ' + stations[this.held!.client.brief.desk].title + '.';
      return 'none';
    }
    const { client } = this.held;
    const previousLevel = this.level;
    this.held = null;
    this.clients = this.clients.filter(other => other.id !== client.id);
    this.delivered++;
    this.score += client.brief.value + Math.round(40 * Math.max(0,client.deadline-this.elapsed)/client.patience);
    if (previousLevel === 1) this.nextArrival = Math.min(this.nextArrival,this.elapsed+1);
    this.spend(1);
    this.message = 'Client #' + client.id + ' received ' + client.brief.title + '.';
    return 'deliver';
  }
}
