import { leaderboard, insertSql, leaderboardSql, rankSql, entryParams, type PublicEntry, type Store } from '../../server/leaderboard.ts';

type Statement = { bind(...values:(number|string|null)[]):Statement; run():Promise<unknown>; all<T>():Promise<{results:T[]}>; first<T>():Promise<T|null> };
type Context = {request:Request; env:{DB?:{prepare(sql:string):Statement}}};

export async function onRequest({request,env}:Context) {
  const respond = (body:unknown,status:number) => Response.json(body,{status,headers:{'cache-control':'no-store'}});
  const db = env.DB;
  if (!db) return respond({error:'Leaderboard storage is unavailable.'},503);
  const store: Store = {
    async save(entry,email) { await db.prepare(insertSql).bind(...entryParams(entry,email)).run(); },
    async read(week,id) {
      const {results:top} = await db.prepare(leaderboardSql).bind(week).all<PublicEntry>();
      const row = id ? await db.prepare(rankSql).bind(week,id).first<{rank:number}>() : null;
      return {top,rank:row?.rank??null};
    },
  };
  try {
    let data;
    if (request.method==='POST') {
      const text=await request.text();
      if (text.length>192000) return respond({error:'Result is too large.'},413);
      try { data=JSON.parse(text); } catch { return respond({error:'Invalid JSON.'},400); }
    }
    const result=await leaderboard(request.method,data,store);
    return respond(result.body,result.status);
  } catch {
    return respond({error:'Leaderboard is unavailable. Try again shortly.'},503);
  }
}
