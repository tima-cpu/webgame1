import { runVersion, type MoveRecord } from './shift';
import type { summarize } from './results';

type Summary = ReturnType<typeof summarize>;
type Row = { alias:string; score:number; level:number; delivered:number; profile:string };
type BoardResponse = { week:string; top:Row[]; rank:number|null; error?:string };
const sharedLeaderboard = import.meta.env.MODE !== 'github-pages';

export function resultsScreen() {
  const get = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T;
  const form = get<HTMLFormElement>('rankForm');
  const email = form.elements.namedItem('email') as HTMLInputElement;
  const consent = form.elements.namedItem('consent') as HTMLInputElement;
  const post = form.querySelector('button')!;
  const boardStatus = get('boardStatus');
  const entries = get('leaderboard');
  const share = get<HTMLButtonElement>('share');
  const shareText = get<HTMLTextAreaElement>('shareText');
  const shareStatus = get('shareStatus');
  let session: {id:string;summary:Summary;moves:MoveRecord[]} | null = null;
  let boardGeneration = 0;

  async function loadBoard(formData?:FormData) {
    const generation = ++boardGeneration;
    boardStatus.textContent = formData ? 'Posting score…' : 'Loading this week’s scores…';
    try {
      const current = session;
      const response = await fetch('/api/leaderboard',formData && current ? {
        method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({ version:runVersion,id:current.id,finish:current.summary.duration,moves:current.moves,
          alias:formData.get('alias'),email:formData.get('email'),consent:consent.checked }),
      } : undefined);
      const data:BoardResponse = await response.json();
      if (generation!==boardGeneration) return false;
      if (!response.ok) throw new Error(data.error || 'Leaderboard unavailable.');
      entries.replaceChildren();
      for (const [index,row] of data.top.entries()) {
        const item = document.createElement('li');
        const title = document.createElement('strong');
        const details = document.createElement('small');
        title.textContent = (index+1) + '. ' + row.alias;
        details.textContent = 'Lv ' + row.level + ' · €' + row.score + ' · ' + row.profile;
        item.append(title,details);
        entries.append(item);
      }
      boardStatus.textContent = data.rank ? 'Your place this week: #' + data.rank :
        data.top.length ? 'Week of ' + data.week : 'Be the first to post this week.';
      return true;
    } catch (error) {
      if (generation===boardGeneration) boardStatus.textContent = error instanceof Error ? error.message : 'Leaderboard unavailable.';
      return false;
    }
  }

  email.addEventListener('input',()=>{
    const visible = Boolean(email.value.trim());
    get('consentLabel').hidden = !visible;
    consent.required = visible;
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (!session) return;
    const current = session;
    post.disabled = true;
    const saved = await loadBoard(new FormData(form));
    if (session!==current) return;
    if (saved) form.hidden = true;
    else post.disabled = false;
  });
  share.addEventListener('click',async ()=>{
    if (!session) return;
    const {summary} = session;
    const text='I reached level ' + summary.level + ' with €' + summary.score + ' in Deadline Rush by Xmethod. My style: ' + summary.profile.name + '. ' + location.href;
    shareText.hidden = shareStatus.hidden = true;
    if (navigator.share) {
      try { await navigator.share({title:'Deadline Rush',text}); return; }
      catch (error) { if (error instanceof DOMException && error.name==='AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      shareStatus.textContent = 'Result copied.';
    } catch {
      shareText.value = text;
      shareText.hidden = false;
      shareText.select();
      shareStatus.textContent = 'Copy your result below.';
    }
    shareStatus.hidden = false;
  });

  return {
    hide() {
      session=null;
      boardGeneration++;
      get('results').hidden=true;
      share.hidden=true;
    },
    show(summary:Summary,moves:MoveRecord[]) {
      session={id:crypto.randomUUID(),summary,moves:[...moves]};
      get('examples').hidden=true;
      get('results').hidden=false;
      share.hidden=false;
      shareText.hidden=shareStatus.hidden=true;
      form.reset();
      get('consentLabel').hidden=true;
      consent.required=false;
      post.disabled=false;
      form.hidden=!sharedLeaderboard || summary.delivered===0;
      get('eyebrow').textContent = 'SHIFT COMPLETE';
      get('headline').textContent = summary.profile.name;
      get('description').textContent = '€' + summary.score + ' · Level ' + summary.level;
      get('profileReason').textContent = summary.profile.reason;
      get('resultTip').textContent = summary.tip;
      const metrics = get('metrics');
      metrics.replaceChildren();
      for (const [label,value] of [
        ['Delivered',summary.delivered],['Missed',summary.missed],['On time',summary.onTime + '%'],
        ['Ready-to-pickup',summary.pickup===null ? '—' : summary.pickup + 's'],['Coffee breaks',summary.coffee],
      ]) {
        const item = document.createElement('div');
        const stat = document.createElement('strong');
        const name = document.createElement('span');
        stat.textContent = String(value); name.textContent = String(label);
        item.append(stat,name); metrics.append(item);
      }
      entries.replaceChildren();
      if (sharedLeaderboard) void loadBoard();
      else boardStatus.textContent = 'Shared scores are unavailable in this demo.';
    },
  };
}
