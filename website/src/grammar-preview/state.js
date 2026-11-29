import {grammarMeta} from './grammar-meta.js';
import {freshTense, normalizeTense} from './tense-state.js';
import {DEFAULT_SPACE_AUDIO, normalizeSpaceAudioSettings} from '../space-transition.js';

export const STORAGE_KEY = 'franlumi:local-design:v1';

export const freshState = () => ({
  version: 1,
  space: null,
  last: {grammar: 'home', words: 'home'},
  current: grammarMeta.topics[0].id,
  practiceUnit: 0,
  practiceTopic: null,
  practiceMode: 'book',
  recordsMode: 'book',
  topics: {},
  answers: {},
  sessions: [],
  font: 'normal',
  translation: true,
  headerCollapsed: false,
  theme: 'light',
  spaceMotion: true,
  spaceAudio: {...DEFAULT_SPACE_AUDIO},
  tense: freshTense(),
});

export function loadState(storage) {
  try {
    const s = JSON.parse(storage.getItem(STORAGE_KEY));
    if (s?.version !== 1 || !['grammar', 'words', null].includes(s.space)) return freshState();
    const valid = new Set(grammarMeta.topics.map(t => t.id));
    return {
      ...freshState(),
      ...s,
      font: ['normal', 'comfortable', 'large'].includes(s.font) ? s.font : 'normal',
      headerCollapsed: s.headerCollapsed === true,
      theme: ['light', 'dark', 'system'].includes(s.theme) ? s.theme : 'light',
      spaceMotion: s.spaceMotion !== false,
      spaceAudio: normalizeSpaceAudioSettings(s.spaceAudio),
      current: valid.has(s.current) ? s.current : grammarMeta.topics[0].id,
      tense: normalizeTense(s.tense),
      topics: Object.fromEntries(Object.entries(s.topics || {}).filter(([id]) => valid.has(id))),
      answers: s.answers || {},
      sessions: Array.isArray(s.sessions) ? s.sessions : [],
    };
  } catch {
    return freshState();
  }
}

export function summary(state) {
  const records = Object.values(state.topics);
  return {
    read: records.filter(r => r.read).length,
    bookmarks: records.filter(r => r.bookmarked).length,
    review: records.filter(r => r.level === 'review').length,
    good: records.reduce((s, r) => s + (r.good || 0), 0),
    bad: records.reduce((s, r) => s + (r.bad || 0), 0),
  };
}

export const topicCategory = t =>
  /temps|passé|conditionnel|futur|gérondif/i.test(t.fr)
    ? '时态与动词'
    : /pronom|indéfini/i.test(t.fr)
      ? '代词与限定词'
      : /cause|but|concession|condition|antériorité|indicateurs/i.test(t.fr)
        ? '连接与表达'
        : '句式与结构';

export function recordAnswer(state, question, option) {
  const correct = option === question.correct;
  const id = question.topic;
  const previous = state.answers[question.id];
  const record = {...state.topics[id]};
  if (previous !== undefined && previous === option) return state;
  let good = record.good || 0;
  let bad = record.bad || 0;
  if (previous !== undefined) {
    if (previous === question.correct) good--;
    else bad--;
  }
  if (correct) good++;
  else bad++;
  return {
    ...state,
    topics: {...state.topics, [id]: {...record, good, bad}},
    answers: {...state.answers, [question.id]: option},
  };
}
