import { Shift, homePosition, runVersion, stations, tickMs, type Station } from '../src/shift.ts';
import { summarize } from '../src/results.ts';

export type Entry = { id:string; week:string; alias:string; score:number; level:number; delivered:number; missed:number; duration:number; profile:string; created:string };
export type PublicEntry = Pick<Entry,'alias' | 'score' | 'level' | 'delivered' | 'missed' | 'profile'>;
export type Board = { top: PublicEntry[]; rank: number | null };
export type Store = { save(entry:Entry,email:string|null):Promise<void>; read(week:string,id?:string):Promise<Board> };

export function weekStart(date = new Date()) {
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - ((date.getUTCDay()+6)%7));
  return monday.toISOString().slice(0,10);
}

function asRecord(value: unknown): Record<string,unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid result.');
  return value as Record<string,unknown>;
}

const maxDuration = 1_800_000;
function isTime(value:unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value>=0 && value<=maxDuration && value%tickMs===0;
}

export function replay(value: unknown, finish: unknown) {
  if (!Array.isArray(value) || value.length>1600 || !isTime(finish)) throw new Error('Invalid shift history.');
  const shift = new Shift();
  let position = homePosition;
  let lastTime = 0;
  let previousSpeed = shift.speed;
  shift.start();
  for (const raw of value) {
    const {at,station,client} = asRecord(raw);
    if (!isTime(at) || at<lastTime || at>finish || typeof station !== 'string' || !Object.hasOwn(stations,station)) throw new Error('Invalid action.');
    if (client!==undefined && (typeof client!=='number' || !Number.isSafeInteger(client) || client<1 || station!=='client')) throw new Error('Invalid client.');
    const stop = stations[station as Station];
    shift.advanceTo(at);
    const minMs = Math.hypot(position.x-stop.x,position.y-stop.y)*1000/Math.max(previousSpeed,shift.speed);
    if (shift.phase!=='playing' || at-lastTime+120<minMs || shift.brewing) throw new Error('The shift history could not be verified.');
    shift.interact(station as Station,client as number | undefined);
    position = stop;
    lastTime = at;
    previousSpeed = shift.speed;
  }
  shift.advanceTo(finish);
  if (shift.clock!==finish || shift.delivered<1) throw new Error('Deliver at least one order to join the leaderboard.');
  return summarize(shift);
}

export const insertSql = 'INSERT INTO runs (id,week,alias,score,level,delivered,missed,duration,profile,created,email) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING';
const rankOrder = 'level DESC, score DESC, delivered DESC, missed ASC, duration ASC, created ASC, id ASC';
export const leaderboardSql = 'SELECT alias, score, level, delivered, missed, profile FROM runs WHERE week=? ORDER BY ' + rankOrder + ' LIMIT 10';
export const rankSql = 'SELECT rank FROM (SELECT id, row_number() OVER (ORDER BY ' + rankOrder + ') AS rank FROM runs WHERE week=?) WHERE id=?';
export const entryParams = (row:Entry,email:string|null) => [row.id,row.week,row.alias,row.score,row.level,row.delivered,row.missed,row.duration,row.profile,row.created,email];

export async function leaderboard(method:string, input:unknown, store:Store) {
  const week = weekStart();
  if (method==='GET') return { status:200, body:{ week,...await store.read(week) } };
  if (method!=='POST') return { status:405, body:{ error:'Method not allowed.' } };
  let entry:Entry, email:string|null;
  try {
    const data = asRecord(input);
    if (data.version!==runVersion) throw new Error('Refresh the game before posting this shift.');
    if (typeof data.id!=='string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(data.id)) throw new Error('Invalid result ID.');
    const alias = typeof data.alias==='string' ? data.alias.trim().replace(/\s+/g,' ') : '';
    if (!/^[\p{L}\p{M}\p{N} ._-]{2,24}$/u.test(alias)) throw new Error('Use 2–24 letters, numbers, spaces or . _ - in your nickname.');
    email = data.email === undefined || data.email === '' ? null : typeof data.email==='string' ? data.email.trim() : null;
    if (email && (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || data.consent!==true)) throw new Error('Enter a valid email address and confirm contact permission.');
    const result = replay(data.moves,data.finish);
    entry = { id:data.id,week,alias,score:result.score,level:result.level,delivered:result.delivered,missed:result.missed,duration:result.duration,profile:result.profile.name,created:new Date().toISOString() };
  } catch (error) {
    return { status:400,body:{error:error instanceof Error ? error.message : 'Invalid result.'} };
  }
  await store.save(entry,email);
  return { status:200,body:{week,...await store.read(week,entry.id)} };
}
