import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defineConfig, type Connect, type Plugin } from 'vite';
import { leaderboard, insertSql, leaderboardSql, rankSql, entryParams, type PublicEntry, type Store } from './server/leaderboard.ts';

function localLeaderboard(): Plugin {
  const install = ({middlewares}: {middlewares:Connect.Server}) => {
    const name = process.env.LEADERBOARD_DB ?? resolve('.data','leaderboard.sqlite');
    if (name!==':memory:') mkdirSync(resolve(name,'..'),{recursive:true});
    const db = new DatabaseSync(name);
    db.exec(readFileSync(new URL('./migrations/0001_leaderboard.sql',import.meta.url),'utf8'));
    const store: Store = {
      async save(entry,email) { db.prepare(insertSql).run(...entryParams(entry,email)); },
      async read(week,id) {
        const top = db.prepare(leaderboardSql).all(week) as unknown as PublicEntry[];
        const rank = id ? db.prepare(rankSql).get(week,id)?.rank as number | undefined : undefined;
        return {top,rank:rank??null};
      },
    };
    middlewares.use('/api/leaderboard',async(req,res)=>{
      res.setHeader('content-type','application/json; charset=utf-8');
      res.setHeader('cache-control','no-store');
      try {
        let data;
        if (req.method==='POST') {
          let body = '';
          for await (const chunk of req) {
            body += chunk;
            if (body.length>192000) {
              res.statusCode=413;
              res.end(JSON.stringify({error:'Result is too large.'}));
              return;
            }
          }
          try { data=JSON.parse(body); }
          catch { res.statusCode=400; res.end(JSON.stringify({error:'Invalid JSON.'})); return; }
        }
        const result = await leaderboard(req.method??'',data,store);
        res.statusCode=result.status;
        res.end(JSON.stringify(result.body));
      } catch {
        res.statusCode=503;
        res.end(JSON.stringify({error:'Leaderboard is unavailable. Try again shortly.'}));
      }
    });
  };
  return {name:'local-leaderboard',configureServer:install,configurePreviewServer:install};
}

export default defineConfig({plugins:[localLeaderboard()]});
