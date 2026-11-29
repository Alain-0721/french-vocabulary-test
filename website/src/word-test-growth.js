// Durable evidence for objective tests; the last 50 full sessions are display history only.
const validTime=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const day=at=>new Date(Date.parse(at)+8*3600000).toISOString().slice(0,10);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const own=(value,key)=>Object.hasOwn(value,key)?value[key]:undefined;
const compare=(a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.sequence-b.sequence;

export function addTestGrowth(ledger,session){
 const base=ledger||{version:1,sessions:[],words:{}};
 if(!session.completedAt||base.sessions.includes(session.id))return base;
 const sessions=[...base.sessions,session.id],words={...base.words};
 if(session.source==='study')for(const question of session.questions){
  const before=own(words,question.wordId)||{rounds:0,recent:[],correctDays:{}};
  const vote=session.answers[question.wordId]===question.correct?'good':'bad';
  const row={roundId:session.id,at:session.completedAt,vote,sequence:sessions.length};
  const correctDays={...before.correctDays},date=day(row.at);
  if(vote==='good'&&(!correctDays[date]||Date.parse(row.at)>Date.parse(correctDays[date])))correctDays[date]=row.at;
  Object.defineProperty(words,question.wordId,{value:{rounds:before.rounds+1,recent:[...before.recent,row].sort(compare).slice(-5),correctDays},enumerable:true,writable:true,configurable:true});
 }
 return {version:1,sessions,words};
}

export function testGrowthLedger(tests={}){
 let ledger=tests.growthLedger||{version:1,sessions:[],words:{}};
 // Only migrate rounds still present: totals cannot recover lost outcomes or dates.
 for(const session of [...(tests.history||[])].reverse().sort((a,b)=>Date.parse(a.completedAt)-Date.parse(b.completedAt)))ledger=addTestGrowth(ledger,session);
 return ledger;
}

export function restoreTestGrowth(raw,tests,book){
 if(raw===undefined)return testGrowthLedger({...tests,growthLedger:undefined});
 const fail=()=>{throw Error('单词检测长期统计无效。');};
 if(!object(raw)||raw.version!==1||!Array.isArray(raw.sessions)||raw.sessions.length>tests.serial||!object(raw.words))fail();
 const sequence=new Map();
 raw.sessions.forEach((id,index)=>{if(typeof id!=='string'||!id||id.length>200||sequence.has(id))fail();sequence.set(id,index+1);});
 const ids=new Set(book.bank.map(e=>e.id));
 for(const [wordId,entry] of Object.entries(raw.words)){
  const counts=tests.stats?.study?.[wordId];
  if(!ids.has(wordId)||!object(entry)||!Number.isSafeInteger(entry.rounds)||entry.rounds<1||entry.rounds>raw.sessions.length||!counts||entry.rounds>counts.good+counts.bad||!Array.isArray(entry.recent)||entry.recent.length!==Math.min(5,entry.rounds)||!object(entry.correctDays))fail();
  const rounds=new Set();let previous=null;
  for(const row of entry.recent){
   if(!object(row)||!sequence.has(row.roundId)||rounds.has(row.roundId)||row.sequence!==sequence.get(row.roundId)||!validTime(row.at)||!['good','bad'].includes(row.vote)||previous&&compare(previous,row)>0)fail();
   rounds.add(row.roundId);previous=row;
   if(row.vote==='good'&&(!entry.correctDays[day(row.at)]||Date.parse(entry.correctDays[day(row.at)])<Date.parse(row.at)))fail();
  }
  if(Object.keys(entry.correctDays).length>Math.min(entry.rounds,counts.good))fail();
  for(const [date,at] of Object.entries(entry.correctDays))if(!validTime(at)||date!==day(at))fail();
  for(const kind of ['good','bad'])if(entry.recent.filter(r=>r.vote===kind).length>counts[kind])fail();
 }
 // Older clients preserve unknown fields but do not update this ledger. Import
 // their still-retained sessions before checking consistency; never infer lost ones.
 const merged=testGrowthLedger({...tests,growthLedger:raw});
 if(merged!==raw)return restoreTestGrowth(merged,tests,book);
 const retained=new Map();
 for(const session of tests.history){
  if(!sequence.has(session.id))fail();
  if(session.source!=='study')continue;
  for(const q of session.questions){
   const entry=own(raw.words,q.wordId),vote=session.answers[q.wordId]===q.correct?'good':'bad';
   if(!entry)fail();
   const rows=retained.get(q.wordId)||[];rows.push({roundId:session.id,at:session.completedAt,vote,sequence:sequence.get(session.id)});retained.set(q.wordId,rows);
   const recorded=entry.recent.find(row=>row.roundId===session.id);
   if(recorded&&(recorded.at!==session.completedAt||recorded.vote!==vote))fail();
   if(vote==='good'&&(!entry.correctDays[day(session.completedAt)]||Date.parse(entry.correctDays[day(session.completedAt)])<Date.parse(session.completedAt)))fail();
  }
 }
 for(const [wordId,rows] of retained){
  const entry=own(raw.words,wordId),all=new Map([...rows,...entry.recent].map(row=>[row.roundId,row]));
  const recent=[...all.values()].sort(compare).slice(-5);
  if(entry.rounds<rows.length||recent.length!==entry.recent.length||recent.some((row,index)=>['roundId','at','vote','sequence'].some(key=>row[key]!==entry.recent[index][key])))fail();
 }
 return structuredClone(raw);
}
