export const stations = {
  intake: { title: 'Take Orders', icon: '↑', x: 340, y: 458, left: 56, top: 320, width: 246, height: 190 },
  design: { title: 'Design', icon: '◇', x: 536, y: 330, left: 453, top: 123, width: 187, height: 170 },
  dev: { title: 'Development', icon: '</>', x: 322, y: 330, left: 232, top: 123, width: 189, height: 170 },
  qa: { title: 'QA', icon: '✓', x: 756, y: 330, left: 676, top: 123, width: 181, height: 170 },
  delivery: { title: 'Deliver to Client', icon: '✉', x: 720, y: 458, left: 744, top: 320, width: 245, height: 190 },
} as const;

export type Station = keyof typeof stations;
export type Desk = 'design' | 'dev' | 'qa';
export const desks = ['design', 'dev', 'qa'] as const;
type Destination = Desk | 'delivery';

const briefs = [
  { title: 'App Icon', route: ['design', 'delivery'], value: 100 },
  { title: 'App Release', route: ['design', 'dev', 'qa', 'delivery'], value: 320 },
] as const;
const workTime: Record<Desk, number> = { design: 1.6, dev: 2, qa: 1.5 };

export type Folder = { brief: (typeof briefs)[number]; step: number };
type Job = { folder: Folder; readyAt: number; duration: number };
export type Interaction = 'receive' | 'give' | 'deliver' | 'none';

export class Shift {
  elapsed = 0;
  phase: 'intro' | 'playing' | 'won' | 'timeout' = 'intro';
  jobs: Partial<Record<Desk, Job>> = {};
  held: Folder | null = null;
  delivered = 0;
  score = 0;
  orderAvailable = false;
  nextOrderAt = 0;
  message = 'Take the first brief from the client counter.';

  get remaining() { return Math.max(0, 45 - this.elapsed); }
  get nextBrief() { return this.orderAvailable ? briefs[this.delivered] : undefined; }

  start() {
    this.elapsed = 0;
    this.phase = 'playing';
    this.jobs = {};
    this.held = null;
    this.delivered = this.score = 0;
    this.orderAvailable = true;
    this.nextOrderAt = 0;
    this.message = 'Take the first brief from the client counter.';
  }

  update(seconds: number) {
    if (this.phase !== 'playing') return;
    this.elapsed = Math.min(45, this.elapsed + seconds);
    if (!this.remaining) {
      this.phase = 'timeout';
      return;
    }
    if (this.nextOrderAt && this.elapsed >= this.nextOrderAt) {
      this.orderAvailable = true;
      this.nextOrderAt = 0;
      this.message = 'App Release is waiting. Check its route before handing it off.';
    }
  }

  static destination(folder: Folder): Destination {
    return folder.brief.route[folder.step];
  }

  ready(desk: Desk) {
    const job = this.jobs[desk];
    return Boolean(job && this.elapsed >= job.readyAt);
  }

  interact(station: Station): Interaction {
    if (this.phase !== 'playing') return 'none';
    if (station === 'intake') {
      if (!this.orderAvailable || this.held) {
        this.message = this.held ? 'You are already carrying a folder.' : 'No new orders at the counter.';
        return 'none';
      }
      this.held = { brief: briefs[this.delivered], step: 0 };
      this.orderAvailable = false;
      this.message = 'Brief collected. The folder shows where it goes next.';
      return 'receive';
    }
    if (station === 'delivery') {
      if (!this.held || Shift.destination(this.held) !== 'delivery') {
        this.message = this.held ? 'This folder still has work left. Check the next step.' : 'Bring a completed folder to this counter.';
        return 'none';
      }
      this.score += this.held.brief.value;
      this.delivered++;
      this.held = null;
      this.message = this.delivered === 1 ? 'App Icon delivered. The next brief has more steps.' : 'App Release delivered!';
      if (this.delivered === 2) this.phase = 'won';
      else this.nextOrderAt = this.elapsed + 0.6;
      return 'deliver';
    }

    const job = this.jobs[station];
    if (this.held) {
      if (Shift.destination(this.held) !== station) {
        this.message = 'Wrong desk. Match the next step on the folder with the desk name.';
        return 'none';
      }
      this.jobs[station] = { folder: this.held, readyAt: this.elapsed + workTime[station], duration: workTime[station] };
      this.held = null;
      this.message = stations[station].title + ' is working. Return when the folder is ready.';
      return 'give';
    }
    if (!job || !this.ready(station)) {
      this.message = job ? 'Still working. Pick up the folder when it says Ready.' : 'This desk is free.';
      return 'none';
    }
    const next = job.folder.step + 1;
    this.held = { ...job.folder, step: next };
    delete this.jobs[station];
    const destination = Shift.destination(this.held);
    this.message = destination === 'delivery' ? 'All work is complete. Deliver the folder to the client.' : 'This stage is complete. The folder still needs ' + stations[destination].title + '.';
    return 'receive';
  }
}
