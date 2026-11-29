import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWordTest,answerWordTest,recordWordTest,restoreWordTests} from '../src/word-test.js';
import {growthCandidates,growthReviewEvents,growthSeries,collectGrowth} from '../src/learning-growth.js';
import {fullBackup,readBackup} from '../src/preview-backup.js';
import * as Study from '../src/preview-study.js';

const book={id:'test-book',name:'Fixture',edition:'2026',level:'B1',bank:[
 {id:'a',fr:'un',zh:'一',unite:1,partie:1,group:'Numbers'},
 {id:'b',fr:'deux',zh:'二',unite:1,partie:1,group:'Numbers'}
]};
function session(wordId='a',source='study',at='2026-11-01T08:00:00Z',good=true){
 let q=createWordTest(book,[wordId],{source,kind:'choice'});const x=q.questions[0];
 q=answerWordTest(q,good?x.correct:(x.correct+1)%x.options.length);return {...q,startedAt:at,completedAt:at};
}
test('three study rounds still qualify after 500 unrelated rounds; old replay is idempotent',()=>{
 const first=session();let tests=recordWordTest({},first);
 tests=recordWordTest(tests,session('a','study','2026-11-02T08:00:00Z'));
 for(let i=0;i<500;i++)tests=recordWordTest(tests,session('b',i%2?'daily':'mistakes','2026-11-03T08:00:00Z'));
 tests=recordWordTest(tests,session('a','study','2026-11-04T08:00:00Z'));
 assert.equal(tests.history.length,50);assert.equal(tests.history.filter(q=>q.source==='study').length,1);
 assert.equal(tests.growthLedger.words.a.rounds,3);
 assert.deepEqual(growthCandidates({attempts:[]},{wordTests:tests}),[{wordId:'a',source:'study'}]);
 assert.equal(recordWordTest(tests,first),tests);
 assert.deepEqual(restoreWordTests(tests,book),tests);
});
test('correct review days and first achievement survive history trimming and full backup',()=>{
 const main=Study.create(book.bank,book.level);let own={growth:collectGrowth(main,{},'2026-11-01T00:00:00Z')};
 for(let i=1;i<=3;i++)own.wordTests=recordWordTest(own.wordTests,session('a','study',`2026-11-0${i}T08:00:00Z`));
 own.growth=collectGrowth(main,own,'2026-11-03T08:00:00Z');
 for(const at of ['2026-11-04T08:00:00Z','2026-11-04T09:00:00Z','2026-11-05T08:00:00Z'])own.wordTests=recordWordTest(own.wordTests,session('a','study',at));
 const before=growthSeries(own.growth.events,{days:7,today:'2026-11-06',startedAt:own.growth.startedAt,reviews:growthReviewEvents(main,own)});
 for(let i=0;i<500;i++)own.wordTests=recordWordTest(own.wordTests,session('b','daily','2026-11-06T08:00:00Z'));
 const raw=fullBackup([book],{[book.id]:main},Study.DEFAULT_SETTINGS,book.id,{[book.id]:own},'light');
 const restored=readBackup(raw,[book],{}).secondary[book.id];
 const after=growthSeries(restored.growth.events,{days:7,today:'2026-11-06',startedAt:restored.growth.startedAt,reviews:growthReviewEvents(main,restored)});
 assert.deepEqual(after,before);assert.equal(after.totalCount,1);assert.equal(after.totalReviewCount,1);
 assert.equal(after.points.reduce((n,p)=>n+(p.reviewCount||0),0),2);assert.equal(restored.wordTests.growthLedger.words.a.rounds,6);
 assert.equal(collectGrowth(main,restored,'2026-11-06T09:00:00Z'),restored.growth);
});
test('recent five outcomes combine objective tests and self ratings without reviving old good answers',()=>{
 let tests={};for(let i=1;i<=7;i++)tests=recordWordTest(tests,session('a','study',`2026-11-0${i}T08:00:00Z`,i<=5));
 const main={attempts:[{id:'self-1',votes:{a:'good'},votesAt:{a:'2026-11-08T08:00:00Z'}}]};
 assert.equal(tests.growthLedger.words.a.recent.length,5);assert.deepEqual(growthCandidates(main,{wordTests:tests}),[]);
 main.attempts.push({id:'self-2',votes:{a:'good'},votesAt:{a:'2026-11-09T08:00:00Z'}},{id:'self-3',votes:{a:'good'},votesAt:{a:'2026-11-10T08:00:00Z'}});
 assert.deepEqual(growthCandidates(main,{wordTests:tests}),[]);
 main.attempts.push({id:'self-4',votes:{a:'good'},votesAt:{a:'2026-11-11T08:00:00Z'}});
 assert.deepEqual(growthCandidates(main,{wordTests:tests}),[{wordId:'a',source:'study'}]);
});
test('legacy migration uses retained evidence, preserving totals without inventing missing outcomes',()=>{
 let tests={};for(let i=0;i<3;i++)tests=recordWordTest(tests,session('a','study',`2026-11-0${i+1}T08:00:00Z`));
 delete tests.growthLedger;tests.history=tests.history.slice(0,1);
 const migrated=restoreWordTests(tests,book);
 assert.equal(migrated.stats.study.a.good,3);assert.equal(migrated.growthLedger.words.a.rounds,1);
 assert.equal(Object.keys(migrated.growthLedger.words.a.correctDays).length,1);
 assert.deepEqual(growthCandidates({attempts:[]},{wordTests:migrated}),[]);
 const completeLegacy={...tests,history:[session('a','study','2026-11-03T08:00:00Z'),session('a','study','2026-11-02T08:00:00Z'),session()]};
 assert.deepEqual(growthCandidates({attempts:[]},{wordTests:restoreWordTests(completeLegacy,book)}),[{wordId:'a',source:'study'}]);
});
test('restore rejects foreign IDs, duplicate sessions, invalid times and contradictory durable outcomes',()=>{
 let tests={};for(let i=0;i<7;i++)tests=recordWordTest(tests,session('a','study',`2026-11-0${i+1}T08:00:00Z`));
 for(const corrupt of [
  t=>t.growthLedger.words.foreign=t.growthLedger.words.a,
  t=>t.growthLedger.sessions.push(t.growthLedger.sessions[0]),
  t=>t.growthLedger.words.a.rounds=1,
  t=>t.growthLedger.words.a.recent[0].at='invalid',
  t=>t.growthLedger.words.a.recent[0].vote='bad',
  t=>delete t.growthLedger.words.a.correctDays['2026-11-07'],
  t=>t.growthLedger.words.a.correctDays['2026-11-01']='2026-11-02T08:00:00Z',
  t=>t.growthLedger.words.a.recent[0].sequence=99
 ]){const copy=structuredClone(tests);corrupt(copy);assert.throws(()=>restoreWordTests(copy,book));}
 assert.deepEqual(restoreWordTests(tests,book),tests);
});
test('an older client can append sessions without dropping or double-counting durable evidence',()=>{
 let tests=recordWordTest({},session());
 const second=session('a','study','2026-11-02T08:00:00Z');
 tests={...tests,serial:2,stats:{study:{a:{good:2,bad:0}}},history:[second,...tests.history]};
 const restored=restoreWordTests(tests,book);
 assert.equal(restored.growthLedger.words.a.rounds,2);assert.deepEqual(restoreWordTests(restored,book),restored);
 const third=recordWordTest(restored,session('a','study','2026-11-03T08:00:00Z'));
 assert.equal(third.growthLedger.words.a.rounds,3);assert.deepEqual(growthCandidates({attempts:[]},{wordTests:third}),[{wordId:'a',source:'study'}]);
});
