import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import bank from '../src/grammar-preview/bank.json' with {type:'json'};
import {STORAGE_KEY,loadState,freshState,recordAnswer,summary} from '../src/grammar-preview/state.js';
import {exercises} from '../src/grammar-preview/exercises.js';
import {grammarBackup,readGrammarBackup,restoreGrammarBackup} from '../src/grammar-preview/backup.js';
import {DEFAULT_SPACE_AUDIO,liquidClipPath,liquidEdgeY,spacePalette,spaceTransitionTotal} from '../src/space-transition.js';
test('grammar backups round-trip records and preferences, validate statistics and isolate book restores',()=>{
 let source=recordAnswer(freshState(),exercises[0],exercises[0].correct);source.space='grammar';source.theme='dark';source.translation=false;source.spaceMotion=false;source.spaceAudio={enabled:true,volume:.65};source.topics[exercises[0].topic].read=true;
 const full=readGrammarBackup(grammarBackup(source));assert.deepEqual(full.state.topics,source.topics);assert.deepEqual(full.state.answers,source.answers);assert.equal(full.state.theme,'dark');assert.equal(full.state.spaceMotion,false);assert.deepEqual(full.state.spaceAudio,{enabled:true,volume:.65});assert.equal(full.answered,1);
 const old=structuredClone(source);delete old.spaceAudio;delete old.spaceMotion;assert.deepEqual(readGrammarBackup(old).state.spaceAudio,DEFAULT_SPACE_AUDIO);assert.equal(readGrammarBackup(old).state.spaceMotion,true);
 const legacy=readGrammarBackup(source);assert.equal(legacy.stats.read,1);
 const current={...freshState(),space:'words',theme:'system',translation:true,last:{grammar:'settings',words:'study'}};
 const book=restoreGrammarBackup(current,readGrammarBackup(grammarBackup(source,'book')));assert.equal(book.theme,'system');assert.equal(book.translation,true);assert.equal(book.space,'words');assert.deepEqual(book.last,current.last);assert.deepEqual(book.answers,source.answers);
 const restored=restoreGrammarBackup(current,full);assert.equal(restored.theme,'dark');assert.equal(restored.space,'words');
 for(const mutate of [s=>s.answers[exercises[0].id]=99,s=>s.topics[exercises[0].topic].good=9,s=>s.theme='invalid',s=>s.topics.unknown={},s=>s.spaceAudio.volume=2,s=>s.spaceMotion='invalid']){
  const malformed=structuredClone(source);mutate(malformed);assert.throws(()=>readGrammarBackup(malformed));
 }
 assert.throws(()=>readGrammarBackup({mode:'atelier',version:1}));assert.equal(loadState({getItem:()=>JSON.stringify({...source,theme:'bad'})}).theme,'light');assert.deepEqual(loadState({getItem:()=>JSON.stringify({...freshState(),spaceAudio:undefined})}).spaceAudio,DEFAULT_SPACE_AUDIO);assert.equal(loadState({getItem:()=>JSON.stringify({...freshState(),spaceAudio:{enabled:true,volume:4}})}).spaceAudio.volume,1);assert.equal(loadState({getItem:()=>JSON.stringify({...freshState(),spaceMotion:undefined})}).spaceMotion,true);assert.equal(loadState({getItem:()=>JSON.stringify({...freshState(),spaceMotion:'invalid'})}).spaceMotion,true);
});
test('grammar source retains 36 ordered topics, 69 tables and all three content sections',()=>{
 assert.equal(bank.units.length,12);assert.equal(bank.topics.length,36);assert.equal(new Set(bank.topics.map(t=>t.id)).size,36);
 assert.equal(new Set(bank.topics.map(t=>`${t.unit}:${t.part}`)).size,24);
 assert.equal(bank.topics.flatMap(t=>t.blocks).filter(b=>b.type==='table').length,69);
 for(const t of bank.topics){assert.ok(t.page&&t.fr&&t.zh);assert.deepEqual([...new Set(t.blocks.map(b=>b.section))].sort(),['original','summary','supplement']);}
 for(const q of exercises){assert.ok(bank.topics.some(t=>t.id===q.topic));assert.ok(q.options[q.correct]);assert.ok(q.explanation);}
});
test('space transition uses each original palette, completes in 1.25 seconds and always covers the viewport',()=>{
 assert.deepEqual(spacePalette('words','light'),{background:'#f7f8fc',panel:'#ffffff',soft:'#eef1ff',accent:'#5472db',ink:'#283344',muted:'#8a91a2',rgb:'84,114,219'});
 assert.equal(spacePalette('grammar','light').accent,'#a57736');assert.equal(spacePalette('words','dark').background,'#131d28');assert.equal(spacePalette('grammar','dark').background,'#20241f');assert.equal(spaceTransitionTotal(),1250);
 assert.ok(liquidEdgeY(800,0)>800);assert.ok(liquidEdgeY(800,1)<0);const path=liquidClipPath(390,844,1);assert.match(path,/^M 0 844/);assert.match(path,/L 390 844 Z$/);assert.match(liquidClipPath(390,844,.5),/^M 0 844 L 0 /);
});
test('answer corrections count once and reading status does not imply mastery',()=>{
 let s=freshState(),q=exercises[0];s=recordAnswer(s,q,1);assert.equal(summary(s).bad,1);assert.equal(summary(s).read,0);s=recordAnswer(s,q,q.correct);assert.equal(summary(s).good,1);assert.equal(summary(s).bad,0);assert.equal(recordAnswer(s,q,q.correct),s);
 assert.equal(loadState({getItem:()=>'{broken'}).space,null);
});
test('full exercise bank covers each unit and topic with six distinct bilingual questions and compatible legacy IDs',()=>{
 assert.equal(exercises.length,216);assert.equal(new Set(exercises.map(q=>q.id)).size,216);
 assert.equal(new Set(exercises.map(q=>q.prompt)).size,216);
 for(const t of bank.topics){const questions=exercises.filter(q=>q.topic===t.id);assert.equal(questions.length,6,t.id);for(const question of questions){assert.equal(question.options.length,3);assert.equal(new Set(question.options).size,3);assert.ok(Number.isInteger(question.correct)&&question.correct>=0&&question.correct<3);for(const field of ['prompt','zh','explanation'])assert.ok(question[field]?.trim(),`${question.id}: ${field}`);}}
 for(const unit of bank.units)assert.equal(exercises.filter(q=>bank.topics.find(t=>t.id===q.topic).unit===unit.number).length,18);
 const legacy={ 'pc-1':0,'pc-2':1,'pc-3':2,'time-1':0,'time-2':1,'pqp-1':2,'pqp-2':1,'q-1':0,'q-2':0,'ob-1':1,'ob-2':0,'emotion-1':2 };
 for(const [id,correct] of Object.entries(legacy))assert.equal(exercises.find(q=>q.id===id)?.correct,correct,id);
 const old=freshState();old.answers={'pc-1':0};old.topics[exercises[0].topic]={good:1,bad:0};const restored=loadState({getItem:()=>JSON.stringify(old)});assert.equal(restored.answers['pc-1'],0);assert.equal(summary(restored).good,1);
});
const bundle=await build({entryPoints:['src/grammar-preview/main.jsx'],bundle:true,write:false,platform:'browser',format:'iife',loader:{'.css':'empty'},define:{'import.meta.env.VITE_NATIVE_APP':'"true"'},logLevel:'silent'});
const pause=()=>new Promise(r=>setTimeout(r,100));
function app(saved){const d=new JSDOM('<div id="franlumi-root"></div>',{url:'http://localhost/franlumi-preview.html',runScripts:'dangerously',pretendToBeVisual:true});d.window.structuredClone=structuredClone;d.window.scrollTo=()=>{};d.window.matchMedia=query=>({matches:/prefers-reduced-motion/.test(query),addEventListener(){},removeEventListener(){}});d.window.localStorage.setItem('franmo-atelier:v2:guest','original-production-record');if(saved)d.window.localStorage.setItem(STORAGE_KEY,saved);d.window.eval(bundle.outputFiles[0].text);return d;}
async function waitForElement(d,selector){
 for(let i=0;i<30;i++){const node=d.window.document.querySelector(selector);if(node)return node;await pause();}
 assert.fail(`UI did not render: ${selector}`);
}
const click=async(d,selector)=>{(await waitForElement(d,selector)).click();await pause();};
test('unified avatar settings remove space-specific controls and safely restore both-space backups',async()=>{
 let initial=recordAnswer(freshState(),exercises[0],exercises[0].correct);initial.space='grammar';initial.last.grammar='settings';
 const d=app(JSON.stringify(initial));try{
  await pause();const doc=d.window.document;await click(d,'.gl-avatar');await click(d,'.gl-profile-menu button');assert.equal(d.window.location.hash,'#/settings');await click(d,'.gl-theme-options button:nth-child(2)');assert.ok(doc.querySelector('.gl-theme-dark'));assert.equal(doc.documentElement.dataset.previewTheme,'dark');
  const motionSwitch=doc.querySelector('.gl-motion-setting [role=switch]');assert.equal(motionSwitch.getAttribute('aria-checked'),'true');await click(d,'.gl-motion-setting [role=switch]');assert.equal(motionSwitch.getAttribute('aria-checked'),'false');
  const soundSwitch=doc.querySelector('.gl-sound-setting [role=switch]');assert.equal(soundSwitch.getAttribute('aria-checked'),'false');await click(d,'.gl-sound-setting [role=switch]');assert.equal(soundSwitch.getAttribute('aria-checked'),'true');const volume=doc.querySelector('#gl-space-volume');Object.getOwnPropertyDescriptor(d.window.HTMLInputElement.prototype,'value').set.call(volume,'65');volume.dispatchEvent(new d.window.Event('input',{bubbles:true}));await pause();assert.equal(volume.value,'65');
  assert.equal(doc.querySelector('[aria-label="显示中文翻译"]'),null);assert.equal(doc.querySelector('.gl-segments'),null);assert.equal(doc.querySelectorAll('.gl-bottom-nav button').length,5);assert.ok(!doc.querySelector('.gl-bottom-nav').textContent.includes('设置'));
  let exported;d.window.FranmotestNative={saveText:(filename,text)=>exported={filename,data:JSON.parse(text)}};
  await click(d,'.gl-setting-actions .gl-primary');assert.equal(exported.data.grammar.theme,'dark');assert.equal(exported.data.grammar.answers[exercises[0].id],exercises[0].correct);
  const upload=async data=>{const input=doc.querySelector('[aria-label="导入学习备份文件"]');Object.defineProperty(input,'files',{configurable:true,value:[{name:'grammar.json',size:1024,text:async()=>JSON.stringify(data)}]});input.dispatchEvent(new d.window.Event('change',{bubbles:true}));await pause();};
  const empty=freshState();empty.space='grammar';empty.theme='light';await upload(grammarBackup(empty));assert.ok(doc.querySelector('[aria-modal=true]'));assert.match(doc.querySelector('.gl-restore-summary').textContent,/已答题 0/);
  await click(d,'[aria-label="关闭恢复窗口"]');assert.equal(JSON.parse(d.window.localStorage.getItem(STORAGE_KEY)).topics[exercises[0].topic].good,1);
  await upload(grammarBackup(empty));await click(d,'.gl-restore-dialog .gl-primary');assert.equal(JSON.parse(d.window.localStorage.getItem(STORAGE_KEY)).theme,'light');assert.deepEqual(JSON.parse(d.window.localStorage.getItem(STORAGE_KEY)).answers,{});assert.deepEqual(JSON.parse(d.window.localStorage.getItem(STORAGE_KEY)).spaceAudio,DEFAULT_SPACE_AUDIO);assert.equal(JSON.parse(d.window.localStorage.getItem(STORAGE_KEY)).spaceMotion,true);assert.equal(doc.querySelector('[aria-modal=true]'),null);
  await upload({format:'wrong'});assert.equal(doc.querySelector('[aria-modal=true]'),null);assert.match(doc.querySelector('.gl-toast').textContent,/导入未完成/);
  const tutorial=[...doc.querySelectorAll('button')].find(b=>b.textContent.includes('语法使用教程'));tutorial.click();await pause();assert.match(doc.querySelector('.gl-page-intro h1').textContent,/使用教程/);assert.equal(doc.querySelectorAll('.gl-guide-number').length,10);
  assert.equal(d.window.localStorage.getItem('franmo-atelier:v2:guest'),'original-production-record');
 }finally{d.window.close();}
});
test('shared header folds, closes menus and remembers its state without changing learning records',async()=>{
 const initial=freshState();initial.space='grammar';initial.last.grammar='catalog';initial.topics[bank.topics[0].id]={read:true,good:2,bad:1};
 let d=app(JSON.stringify(initial));try{
  await pause();await click(d,'.gl-book-trigger');assert.ok(d.window.document.querySelector('.gl-book-menu'));
  await click(d,'.gl-header-toggle');let doc=d.window.document;
  assert.ok(doc.querySelector('.gl-top-collapsed'));assert.equal(doc.querySelector('.gl-header-toggle').getAttribute('aria-expanded'),'false');
  assert.equal(doc.querySelector('#gl-space-controls').hidden,true);assert.equal(doc.querySelector('#gl-book-controls').hidden,true);assert.equal(doc.querySelector('.gl-menu-dismiss'),null);
  let saved=d.window.localStorage.getItem(STORAGE_KEY);assert.equal(JSON.parse(saved).headerCollapsed,true);assert.deepEqual(JSON.parse(saved).topics,initial.topics);
  d.window.close();d=app(saved);await pause();doc=d.window.document;assert.ok(doc.querySelector('.gl-top-collapsed'));
  await click(d,'.gl-header-toggle');assert.equal(doc.querySelector('#gl-space-controls').hidden,false);assert.equal(doc.querySelector('.gl-header-toggle').getAttribute('aria-expanded'),'true');
  await click(d,'.gl-space-switch [data-space="words"]');await click(d,'.gl-avatar');assert.ok(doc.querySelector('.gl-profile-menu'));
  await click(d,'.gl-header-toggle');assert.ok(doc.querySelector('.gl-space-words.gl-top-collapsed'));assert.equal(doc.querySelector('.gl-profile-menu'),null);
  saved=JSON.parse(d.window.localStorage.getItem(STORAGE_KEY));assert.equal(saved.space,'words');assert.deepEqual(saved.topics,initial.topics);assert.equal(d.window.localStorage.getItem('franmo-atelier:v2:guest'),'original-production-record');
 }finally{d.window.close();}
});
test('local App preview remembers space, stores bookmarks and scores, preserves existing vocabulary storage',async()=>{
 let d=app();try{await pause();assert.ok(d.window.document.querySelector('.gl-welcome'));await click(d,'.gl-space-grammar');assert.ok(d.window.document.querySelector('.gl-hero'));await click(d,'.gl-hero .gl-primary');assert.ok(d.window.document.querySelector('.gl-reader'));await click(d,'.gl-bookmark');await click(d,'.gl-read-check');await click(d,'.gl-practice-link');await click(d,'.gl-answer-options button');assert.ok(d.window.document.querySelector('.gl-explanation.correct'));const saved=d.window.localStorage.getItem(STORAGE_KEY),s=JSON.parse(saved);assert.equal(s.space,'grammar');assert.equal(summary(s).read,1);assert.equal(summary(s).bookmarks,1);assert.equal(summary(s).good,1);assert.equal(d.window.localStorage.getItem('franmo-atelier:v2:guest'),'original-production-record');d.window.close();d=app(saved);await waitForElement(d,'.gl-exercise');await click(d,'.gl-book-trigger');assert.ok(d.window.document.querySelector('.gl-book-menu'));assert.equal(d.window.franmotestBack(),true);await pause();assert.equal(d.window.document.querySelector('.gl-book-menu'),null);}finally{d.window.close();}
});

test('the third space is a routed lookup page and retains its search when switching spaces', async () => {
  const initial = freshState();
  initial.space = 'grammar';
  const d = app(JSON.stringify(initial));
  try {
    const doc = d.window.document;
    await waitForElement(d, '.gl-space-grammar .gl-hero');
    assert.deepEqual([...doc.querySelectorAll('#gl-space-controls button')].map(button => button.textContent), ['查找', '单词', '语法']);
    await click(d, '#gl-space-controls [data-space="lookup"]');
    const field = await waitForElement(d, '.fl-lookup-page input');
    await waitForElement(d, '.fl-dict-discovery');
    assert.equal(d.window.location.hash, '#/lookup');
    assert.equal(doc.querySelector('.fl-lookup-page h1').textContent, '查找');
    assert.deepEqual([...doc.querySelectorAll('.fl-dict-nav button')].map(button => button.getAttribute('aria-label')),
      ['完整词典', '动词变位专查', '语法阅读 · 点词', '生词本', '查词历史']);
    assert.equal(doc.querySelector('[aria-modal="true"]'), null);
    assert.equal(doc.querySelector('.gl-bottom-nav'), null);
    assert.equal(doc.querySelector('#gl-book-controls').hidden, true);
    assert.equal(JSON.parse(d.window.localStorage.getItem(STORAGE_KEY)).space, 'grammar');
    Object.getOwnPropertyDescriptor(d.window.HTMLInputElement.prototype, 'value').set.call(field, 'choisirons');
    field.dispatchEvent(new d.window.Event('input', {bubbles: true}));
    assert.match((await waitForElement(d, '.fl-lookup-results [role="option"]')).textContent, /choisir/);
    await click(d, '#gl-space-controls [data-space="words"]');
    await waitForElement(d, '.gl-word-host');
    assert.equal(d.window.location.hash, '#/words/home');
    assert.equal(doc.querySelector('.fl-lookup-page').hidden, true);
    await click(d, '#gl-space-controls [data-space="lookup"]');
    assert.equal(doc.querySelector('.fl-lookup-page[hidden]'), null);
    assert.equal(field.value, 'choisirons');
    assert.equal(doc.querySelector('#gl-space-controls [aria-pressed="true"]').dataset.space, 'lookup');
    assert.equal(d.window.localStorage.getItem('franlumi:last-lookup:preview'), 'true');
  } finally {
    d.window.close();
  }
});

test('quick lookup stays on the learning page until a result is expanded and closes on Android Back', async () => {
  const initial = freshState();
  initial.space = 'grammar';
  const d = app(JSON.stringify(initial));
  try {
    const doc = d.window.document;
    await waitForElement(d, '.gl-space-grammar .gl-hero');
    const hash = d.window.location.hash;
    doc.dispatchEvent(new d.window.KeyboardEvent('keydown', {key: 'k', ctrlKey: true, bubbles: true}));
    const field = await waitForElement(d, '.fl-dict-quick-dialog[open] input');
    assert.equal(doc.activeElement, field);
    Object.getOwnPropertyDescriptor(d.window.HTMLInputElement.prototype, 'value').set.call(field, 'choisirons');
    field.dispatchEvent(new d.window.Event('input', {bubbles: true}));
    assert.equal((await waitForElement(d, '.fl-dict-quick-preview h2')).textContent, 'choisir');
    assert.equal(d.window.location.hash, hash);
    assert.equal(doc.querySelector('.fl-lookup-page').hidden, true);
    assert.equal(d.window.franmotestBack(), true);
    await pause();
    assert.equal(doc.querySelector('.fl-dict-quick-dialog'), null);
    assert.equal(d.window.location.hash, hash);
    await click(d, '.gl-quick-lookup');
    assert.equal((await waitForElement(d, '.fl-dict-quick-dialog[open] input')).value, 'choisirons');
    await click(d, '.fl-dict-quick-preview .fl-dict-button.primary');
    assert.equal(d.window.location.hash, '#/lookup');
    assert.match((await waitForElement(d, '.fl-lookup-match')).textContent, /choisirons.*choisir/s);
    const conjugation = await waitForElement(d, '.fl-lookup-entry .fl-dict-conjugation');
    assert.equal(conjugation.querySelectorAll('.fl-dict-tense-card').length, 15);
    const match = conjugation.querySelector('[data-tense="future"] .matched');
    assert.equal(match.textContent, 'nous choisirons');
    assert.equal(match.querySelector('.fl-dict-conj-subject').textContent.trim(), 'nous');
    assert.equal(match.querySelector('.fl-dict-conj-form').textContent, 'choisirons');
    const compound = conjugation.querySelector('[data-tense="compound-past"] li');
    assert.equal(compound.textContent, 'j’ai choisi');
    assert.equal(compound.querySelector('.fl-dict-conj-subject').textContent, 'j’');
    assert.equal(compound.querySelector('.fl-dict-conj-form').textContent, 'ai choisi');
    const imperative = conjugation.querySelector('[data-tense="imperative"] li');
    assert.equal(imperative.textContent, 'choisis');
    assert.equal(imperative.querySelector('.fl-dict-conj-subject'), null);
  } finally {
    d.window.close();
  }
});

test('local glosses open immediately and an explicit retry bypasses a cached dictionary miss', async () => {
  const d = app();
  try {
    const requests = [];
    d.window.fetch = async (address, options) => {
      const url = new URL(address, d.window.location.href);
      assert.equal(url.pathname, '/api/dictionary');
      assert.equal(url.searchParams.get('q'), 'maison');
      assert.equal(url.searchParams.get('source'), 'zh');
      requests.push({retry: url.searchParams.get('retry'), cache: options.cache});
      return requests.length === 1
        ? Response.json({error: '维基词典未收录该词。'}, {status: 404})
        : Response.json({entry: {fr: 'maison', source: 'zh', senseVersion: 2,
          sections: [{pos: '名词', definitions: ['住所。']}]}});
    };
    d.window.location.hash = '/lookup';
    const field = await waitForElement(d, '[aria-label="查法语或中文"]');
    Object.getOwnPropertyDescriptor(d.window.HTMLInputElement.prototype, 'value').set.call(field, 'maison');
    field.dispatchEvent(new d.window.Event('input', {bubbles: true}));
    await click(d, '.fl-dict-result-rail [role="option"]');
    const local = await waitForElement(d, '.fl-dict-local-chinese');
    assert.match(local.textContent, /中文释义/);
    assert.equal(requests.length, 0);
    await click(d, '.fl-dict-online-tools > button');
    assert.equal(requests.length, 1);
    assert.match(d.window.document.querySelector('.fl-dict-online-tools > button').textContent, /重试/);
    await click(d, '.fl-lookup-entry .fl-dict-back.mobile-only > button');
    await click(d, '.fl-dict-result-rail [role="option"]');
    await click(d, '.fl-dict-online-tools > button');
    assert.equal(requests.length, 1);
    await click(d, '.fl-dict-online-tools > button');
    assert.deepEqual(requests, [{retry: null, cache: 'default'}, {retry: '1', cache: 'no-store'}]);
    const sections = [...d.window.document.querySelectorAll('.fl-dict-meaning > section')];
    assert.match(sections[0].textContent, /维基词典/);
    assert.ok(sections[1].classList.contains('fl-dict-local-chinese'));
  } finally {
    d.window.close();
  }
});

test('looking up a past participle scrolls to its highlighted form', async () => {
  const d = app();
  try {
    let target;
    d.window.HTMLElement.prototype.scrollIntoView = function () { target = this; };
    d.window.location.hash = '/lookup';
    const field = await waitForElement(d, '[aria-label="查法语或中文"]');
    Object.getOwnPropertyDescriptor(d.window.HTMLInputElement.prototype, 'value').set.call(field, 'choisies');
    field.dispatchEvent(new d.window.Event('input', {bubbles: true}));
    await click(d, '.fl-dict-result-rail [role="option"]');
    assert.match((await waitForElement(d, '.fl-lookup-match')).textContent, /choisies → choisir.*过去分词/s);
    await click(d, '.fl-lookup-match button.primary');
    const participle = await waitForElement(d, '.fl-dict-conj-participle.matched');
    assert.equal(participle.querySelector('b').textContent, 'choisi');
    assert.equal(target, participle);
  } finally {
    d.window.close();
  }
});

test('practice picker filters questions, resets position, preserves answers and remembers the selected grammar',async()=>{
 let d=app();try{
  await pause();await click(d,'.gl-space-grammar');await click(d,'.gl-bottom-nav button:nth-child(4)');await click(d,'[aria-label="选择练习语法"]');
  let doc=d.window.document;assert.equal(doc.querySelectorAll('.choice-dropdown [role=option]').length,37);
  const choose=async name=>{const option=[...doc.querySelectorAll('.choice-dropdown [role=option]')].find(n=>n.textContent.includes(name));assert.ok(option);option.click();await pause();};
  await choose('疑问句');assert.match(doc.querySelector('.gl-exercise-meta').textContent,/1 \/ 6/);assert.match(doc.querySelector('.gl-practice-info').textContent,/疑问句/);assert.equal(doc.querySelector('.gl-question-translation').hidden,true);await click(d,'.gl-question button');assert.equal(doc.querySelector('.gl-question-translation').hidden,false);await click(d,'.gl-question button');assert.equal(doc.querySelector('.gl-question-translation').hidden,true);await click(d,'.gl-question button');await click(d,'.gl-answer-options button');
  await click(d,'.gl-topic-pagination .gl-primary');assert.match(doc.querySelector('.gl-exercise-meta').textContent,/2 \/ 6/);assert.equal(doc.querySelector('.gl-question-translation').hidden,true);
  assert.match(doc.querySelector('[aria-label="选择练习单元"]').textContent,/U2/);await click(d,'[aria-label="选择练习单元"]');assert.equal(doc.querySelectorAll('.choice-dropdown [role=option]').length,13);await choose('U1');assert.match(doc.querySelector('.gl-exercise-meta').textContent,/1 \/ 18/);
  await click(d,'[aria-label="选择练习语法"]');assert.equal(doc.querySelectorAll('.choice-dropdown [role=option]').length,4);assert.ok(!doc.querySelector('.choice-dropdown').textContent.includes('疑问句'));await choose('复合过去时');assert.match(doc.querySelector('.gl-exercise-meta').textContent,/1 \/ 6/);
  await click(d,'[aria-label="选择练习单元"]');await choose('U2');await click(d,'[aria-label="选择练习语法"]');await choose('疑问句');assert.ok(doc.querySelector('.gl-explanation.correct'));assert.match(doc.querySelector('.gl-exercise-meta').textContent,/1 \/ 6/);
  const saved=d.window.localStorage.getItem(STORAGE_KEY);d.window.close();d=app(saved);const restoredMeta=await waitForElement(d,'.gl-exercise-meta');doc=d.window.document;assert.match(doc.querySelector('[aria-label="选择练习语法"]').textContent,/疑问句/);assert.match(restoredMeta.textContent,/1 \/ 6/);assert.ok(doc.querySelector('.gl-explanation.correct'));
  await click(d,'[aria-label="选择练习语法"]');[...doc.querySelectorAll('[role=option]')].find(n=>n.textContent.includes('全部语法')).click();await pause();assert.match(doc.querySelector('.gl-exercise-meta').textContent,/1 \/ 18/);
  await click(d,'[aria-label="选择练习单元"]');[...doc.querySelectorAll('[role=option]')].find(n=>n.textContent.includes('全部单元')).click();await pause();assert.match(doc.querySelector('.gl-exercise-meta').textContent,/1 \/ 216/);
 }finally{d.window.close();}
});
