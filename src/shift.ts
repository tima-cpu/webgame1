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
type Destination = Desk | 'client';

type Brief = { title: string; route: readonly Destination[]; value: number; arrival: number; patience: number };
const briefs: readonly Brief[] = [
  { title: 'App Icon', route: ['design', 'client'], value: 100, arrival: 0, patience: 23 },
  { title: 'App Release', route: ['design', 'dev', 'qa', 'client'], value: 320, arrival: 0, patience: 37 },
  { title: 'Login Fix', route: ['dev', 'client'], value: 120, arrival: 3.5, patience: 25 },
  { title: 'Checkout Test', route: ['qa', 'client'], value: 120, arrival: 16, patience: 23 },
];
const workTime: Record<Desk, number> = { design: 1.6, dev: 2, qa: 1.5 };
export const orderCount = briefs.length;
export const energyMax = 10;
const queueMax = 3;

export type Client = { id: number; brief: Brief; deadline: number; accepted: boolean };
export type Folder = { client: Client; step: number };
type Job = { folder: Folder; readyAt: number; duration: number };
export type Interaction = 'receive' | 'give' | 'deliver' | 'coffee' | 'wake' | 'none';

export class Shift {
  elapsed = 0;
  phase: 'intro' | 'playing' | 'won' | 'timeout' = 'intro';
  jobs: Partial<Record<Desk, Job>> = {};
  held: Folder | null = null;
  clients: Client[] = [];
  delivered = 0;
  missed = 0;
  departures: number[] = [];
  score = 0;
  releaseDelivered = false;
  energy = energyMax;
  coffeeUntil = 0;
  hasCoffee = false;
  private takeaway = false;
  private dozed = false;
  private sleepSince: number | null = null;
  private nextArrival = 0;
  message = 'Pick a client at the counter to take their brief.';

  get remaining() { return Math.max(0, 45 - this.elapsed); }
  get waitingCount() { return this.clients.filter(client => !client.accepted).length; }
  get brewing() { return this.coffeeUntil > this.elapsed; }
  get developerAsleep() { return this.sleepSince !== null; }

  start() {
    this.elapsed = 0;
    this.phase = 'playing';
    this.jobs = {};
    this.held = null;
    this.clients = [];
    this.departures = [];
    this.delivered = this.missed = this.score = this.nextArrival = this.coffeeUntil = 0;
    this.releaseDelivered = false;
    this.energy = energyMax;
    this.hasCoffee = this.takeaway = this.dozed = false;
    this.sleepSince = null;
    this.message = 'Pick a client at the counter to take their brief.';
    this.admit();
  }

  update(seconds: number) {
    this.departures = [];
    if (this.phase !== 'playing') return;
    const previousElapsed = this.elapsed;
    this.elapsed = Math.min(45, this.elapsed + seconds);
    this.expire();
    if (!this.remaining) {
      this.missed += this.clients.length;
      this.clients = [];
      this.jobs = {};
      this.held = null;
      this.sleepSince = null;
      this.coffeeUntil = 0;
      this.hasCoffee = false;
      this.phase = this.releaseDelivered ? 'won' : 'timeout';
      return;
    }
    const development = this.jobs.dev;
    if (!this.dozed && development && this.elapsed >= development.readyAt - development.duration * .55) {
      this.dozed = true;
      this.sleepSince = development.readyAt - development.duration * .55;
      this.message = 'Development fell asleep. Visit the desk to wake them, or bring coffee.';
    }
    const finished = desks.find(desk => {
      const job = this.jobs[desk];
      return this.ready(desk) && job && job.readyAt > previousElapsed;
    });
    if (finished) this.message = 'Order #' + this.jobs[finished]!.folder.client.id + ' is ready at ' + stations[finished].title + '.';
    if (this.coffeeUntil && this.elapsed >= this.coffeeUntil) {
      this.coffeeUntil = 0;
      if (this.takeaway && this.developerAsleep) {
        this.hasCoffee = true;
        this.message = 'Coffee is ready to carry. Deliver it to Development.';
      } else {
        this.energy = energyMax;
        this.message = 'Coffee ready. Energy restored.';
      }
      this.takeaway = false;
    }
    this.admit();
    this.finishWhenServed();
  }

  static destination(folder: Folder): Destination {
    return folder.client.brief.route[folder.step];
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
    if (station === 'coffee') {
      if (this.hasCoffee) {
        this.hasCoffee = false;
        this.energy = energyMax;
        this.message = 'Drank the coffee. Energy restored.';
        return 'coffee';
      }
      this.takeaway = this.developerAsleep && !this.held;
      if (this.energy === energyMax && !this.takeaway) {
        this.message = 'Your energy is already full.';
        return 'none';
      }
      this.coffeeUntil = this.elapsed + 1.45;
      this.message = this.takeaway ? 'Brewing coffee for Development.' : 'Brewing coffee. Clients are still waiting.';
      return 'coffee';
    }
    if (station === 'dev' && this.developerAsleep) {
      const job = this.jobs.dev!;
      const boosted = this.hasCoffee;
      const frozenAt = this.sleepSince!;
      const remaining = Math.max(.18, job.readyAt - frozenAt);
      job.readyAt = this.elapsed + (boosted ? remaining * .25 : remaining);
      this.sleepSince = null;
      this.hasCoffee = false;
      this.message = boosted ? 'Coffee delivered. Development is working faster.' : 'Development woke up and got back to work.';
      return 'wake';
    }
    if (this.hasCoffee) {
      this.message = 'You are carrying coffee. Take it to Development or drink it at the coffee machine.';
      return 'none';
    }
    if (station === 'client') {
      if (this.held) return this.deliver();
      const client = clientId === undefined
        ? this.clients.find(entry => !entry.accepted)
        : this.clients.find(entry => entry.id === clientId && !entry.accepted);
      if (!client) {
        this.message = clientId ? 'That client is no longer waiting for a pickup.' : 'No new briefs. Return a finished folder here.';
        return 'none';
      }
      client.accepted = true;
      this.held = { client, step: 0 };
      this.spend(1);
      this.message = 'Picked up #' + client.id + ' ' + client.brief.title + '. The folder shows its next step.';
      return 'receive';
    }

    const job = this.jobs[station];
    if (this.held) {
      if (Shift.destination(this.held) !== station) {
        this.message = 'Wrong desk. Check the next step on the folder.';
        return 'none';
      }
      if (job && !this.ready(station)) {
        this.message = stations[station].title + ' is still working. Come back when the folder is ready.';
        return 'none';
      }
      const duration = workTime[station];
      this.jobs[station] = { folder: this.held, readyAt: this.elapsed + duration, duration };
      this.held = job ? { ...job.folder, step: job.folder.step + 1 } : null;
      this.spend(job ? 2 : 1);
      this.message = this.held
        ? 'Swapped folders. Now carrying #' + this.held.client.id + '.'
        : stations[station].title + ' is working. Return when the folder is ready.';
      return 'give';
    }
    if (!job || !this.ready(station)) {
      this.message = job ? 'Still working. Pick up the folder when it says Ready.' : 'This desk is free.';
      return 'none';
    }
    this.held = { ...job.folder, step: job.folder.step + 1 };
    delete this.jobs[station];
    this.spend(1);
    const destination = Shift.destination(this.held);
    this.message = destination === 'client'
      ? 'Return the finished folder to client #' + this.held.client.id + '.'
      : 'This stage is complete. Next: ' + stations[destination].title + '.';
    return 'receive';
  }

  private spend(amount: number) {
    this.energy = Math.max(0, this.energy - amount);
  }

  private admit() {
    while (this.clients.length < queueMax && briefs[this.nextArrival]?.arrival <= this.elapsed) {
      const brief = briefs[this.nextArrival++];
      this.clients.push({ id: this.nextArrival, brief, deadline: this.elapsed + brief.patience, accepted: false });
    }
  }

  private expire() {
    const expired = this.clients.filter(client => client.deadline <= this.elapsed);
    if (!expired.length) return;
    const ids = new Set(expired.map(client => client.id));
    this.departures = expired.map(client => client.id);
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
    this.message = expired.length === 1 ? 'Client #' + expired[0].id + ' left. Their brief expired.' : expired.length + ' clients left.';
  }

  private finishWhenServed() {
    if (!this.clients.length && this.nextArrival === orderCount) this.phase = this.releaseDelivered ? 'won' : 'timeout';
  }

  private deliver(): Interaction {
    if (!this.held || Shift.destination(this.held) !== 'client') {
      this.message = 'This folder still has work left. Check the next step before returning to the client.';
      return 'none';
    }
    const { client } = this.held;
    this.held = null;
    this.clients = this.clients.filter(other => other.id !== client.id);
    this.delivered++;
    this.score += client.brief.value;
    this.releaseDelivered ||= client.brief.title === 'App Release';
    this.spend(1);
    this.message = 'Client #' + client.id + ' received ' + client.brief.title + '.';
    this.finishWhenServed();
    return 'deliver';
  }
}
