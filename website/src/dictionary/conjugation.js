import {canonical, stripReflexive} from './search-text.js';

export const TENSE_LABELS = {
  present: '直陈式现在时', imperfect: '未完成过去时', 'compound-past': '复合过去时',
  future: '简单将来时', conditional: '条件式现在时', subjunctive: '虚拟式现在时',
  imperative: '命令式', 'simple-past': '简单过去时', pluperfect: '愈过去时',
  'future-perfect': '先将来时', 'conditional-past': '条件式过去时', 'subjunctive-past': '虚拟式过去时',
  'near-future': '最近将来时', 'recent-past': '最近过去时', ongoing: '现在进行时',
};

const VOWEL_START_RE = /^[aeiouyhàâäéèêëîïôöùûüœæ]/i;
const ASPIRATED_H = /^h(?:a[iï]|â|ach|al[eè]t|andicap|ant|arc[eè]l|asard|auss|ériss|eurt|iss|url)/i;
const elides = word => VOWEL_START_RE.test(word) && !ASPIRATED_H.test(word);
const REFLEXIVE_PRONOUNS = ['me', 'te', 'se', 'nous', 'vous', 'se'];
function withReflexive(i, word) {
  const p = REFLEXIVE_PRONOUNS[i];
  return (p === 'me' || p === 'te' || p === 'se') && elides(word) ? p[0] + '’' + word : p + ' ' + word;
}
function withDe(word) { return elides(word) ? 'd’' + word : 'de ' + word; }

export function conjugationPrefix(person, form, tense) {
  if (!form || tense === 'imperative') return '';
  const subject = person === 'je' && elides(form) ? 'j’' : person + ' ';
  if (!['subjunctive', 'subjunctive-past'].includes(tense)) return subject;
  return elides(person) ? 'qu’' + subject : 'que ' + subject;
}

export function formatConjugation(person, form, tense) {
  return conjugationPrefix(person, form, tense) + (form || '');
}

export function expandForms(form) {
  const text = String(form ?? '').trim();
  if (!text) return [];
  if (!/[(/]/.test(text)) return [text];
  return text.split(/\s*\/\s*/u).flatMap(variant => {
    let forms = [''];
    let cursor = 0;
    for (const match of variant.matchAll(/\(([es])\)/g)) {
      forms = forms.flatMap(base => [base + variant.slice(cursor, match.index), base + variant.slice(cursor, match.index) + match[1]]);
      cursor = match.index + match[0].length;
    }
    return forms.map(base => (base + variant.slice(cursor)).trim()).filter(Boolean);
  });
}

const withoutClitic = form => form.replace(/^(?:me |te |se |nous |vous |[mts]['’])/iu, '');
const expandCompound = (aux, pp, i, agreement) =>
  aux + ' ' + pp + (agreement ? (i === 4 ? '(e)(s)' : i >= 3 ? '(e)s' : '(e)') : '');
const REGULAR_AUX_RULES = {
  arriver: 'etre', entrer: 'etre', rester: 'etre', tomber: 'etre', retomber: 'etre', deceder: 'etre',
  monter: 'etre-dual', remonter: 'etre-dual', descendre: 'etre-dual', redescendre: 'etre-dual', rentrer: 'etre-dual', retourner: 'etre-dual',
  passer: 'avoir-dual', repasser: 'avoir-dual',
};
const AUX_FORMS = {
  avoir: {present: ['ai','as','a','avons','avez','ont'], imperfect: ['avais','avais','avait','avions','aviez','avaient'], future: ['aurai','auras','aura','aurons','aurez','auront'], conditional: ['aurais','aurais','aurait','aurions','auriez','auraient'], subjunctive: ['aie','aies','ait','ayons','ayez','aient']},
  'être': {present: ['suis','es','est','sommes','êtes','sont'], imperfect: ['étais','étais','était','étions','étiez','étaient'], future: ['serai','seras','sera','serons','serez','seront'], conditional: ['serais','serais','serait','serions','seriez','seraient'], subjunctive: ['sois','sois','soit','soyons','soyez','soient']},
};
const AUX_NOTES = {
  etre: '复合时态用 être，过去分词与主语性数配合。',
  'etre-dual': '表示不及物位移时用 être；带直接宾语时用 avoir。',
  'avoir-dual': '常用 avoir（j’ai passé un bon week-end）；表示“经过、顺路去”时用 être（je suis passé(e) chez toi）。',
};

// Generate complete 15-tense regular conjugation (-er / -ir / -re + spelling shifts + être/pronominal support)
export function buildRegularConjugation(infinitive, zh, grp, opts = {}) {
  const pronominal = Boolean(opts.pronominal);
  const cleanInf = stripReflexive(infinitive.trim());
  const cInf = canonical(cleanInf);
  const isRe = grp === 're' || cleanInf.endsWith('re');
  const isIr = !isRe && (grp === 'ir' || (cleanInf.endsWith('ir') && !cleanInf.endsWith('oir')));
  const stem = cleanInf.slice(0, -2);
  let pres, impf, subj, simp, futStem, pp, impTu;

  if (isRe) {
    pres = [stem + 's', stem + 's', stem.endsWith('d') || stem.endsWith('t') ? stem : stem + 't', stem + 'ons', stem + 'ez', stem + 'ent'];
    impf = [stem + 'ais', stem + 'ais', stem + 'ait', stem + 'ions', stem + 'iez', stem + 'aient'];
    subj = [stem + 'e', stem + 'es', stem + 'e', stem + 'ions', stem + 'iez', stem + 'ent'];
    simp = [stem + 'is', stem + 'is', stem + 'it', stem + 'îmes', stem + 'îtes', stem + 'irent'];
    futStem = cleanInf.slice(0, -1); // attendr-
    pp = stem + 'u';
    impTu = pres[1];
  } else if (isIr) {
    pres = [stem + 'is', stem + 'is', stem + 'it', stem + 'issons', stem + 'issez', stem + 'issent'];
    impf = [stem + 'issais', stem + 'issais', stem + 'issait', stem + 'issions', stem + 'issiez', stem + 'issaient'];
    subj = [stem + 'isse', stem + 'isses', stem + 'isse', stem + 'issions', stem + 'issiez', stem + 'issent'];
    simp = [stem + 'is', stem + 'is', stem + 'it', stem + 'îmes', stem + 'îtes', stem + 'irent'];
    futStem = cleanInf;
    pp = stem + 'i';
    impTu = pres[1];
  } else {
    const isGer = stem.endsWith('g');
    const isCer = stem.endsWith('c');
    const isYer = stem.endsWith('y');
    const eMute = stem.match(/^(.*)e([bcdfgjklmnpqrstvz])$/);
    const eAcute = stem.match(/^(.*)é([bcdfghjklmnpqrstvz]+)$/);
    let strong = stem;
    let futBase = cleanInf;
    if (isYer) {
      strong = stem.slice(0, -1) + 'i';
      futBase = strong + 'er';
    } else if (/(?:appel|jet)$/.test(stem)) {
      strong = stem + stem.slice(-1);
      futBase = strong + 'er';
    } else if (eMute) {
      strong = eMute[1] + 'è' + eMute[2];
      futBase = strong + 'er';
    } else if (eAcute) {
      strong = eAcute[1] + 'è' + eAcute[2]; // future keeps é
    }
    const altStem = isGer ? stem + 'e' : isCer ? stem.slice(0, -1) + 'ç' : stem;
    pres = [strong + 'e', strong + 'es', strong + 'e', altStem + 'ons', stem + 'ez', strong + 'ent'];
    impf = [altStem + 'ais', altStem + 'ais', altStem + 'ait', stem + 'ions', stem + 'iez', altStem + 'aient'];
    subj = [strong + 'e', strong + 'es', strong + 'e', stem + 'ions', stem + 'iez', strong + 'ent'];
    simp = [altStem + 'ai', altStem + 'as', altStem + 'a', altStem + 'âmes', altStem + 'âtes', stem + 'èrent'];
    futStem = futBase;
    pp = stem + 'é';
    impTu = pres[1].replace(/s$/, '');
  }

  const auxRule = pronominal ? 'etre' : (REGULAR_AUX_RULES[cInf] || 'avoir');
  const aux = auxRule.startsWith('etre') ? 'être' : 'avoir';
  const P = (i, w) => (pronominal ? withReflexive(i, w) : w);
  const simple = arr => arr.map((w, i) => P(i, w));
  const compound = t => AUX_FORMS[aux][t].map((a, i) => P(i, expandCompound(a, pp, i, aux === 'être' && opts.agreement !== false)));
  const infAt = i => (pronominal ? withReflexive(i, cleanInf) : cleanInf);

  const fut = simple(['ai', 'as', 'a', 'ons', 'ez', 'ont'].map(e => futStem + e));
  const cond = simple(['ais', 'ais', 'ait', 'ions', 'iez', 'aient'].map(e => futStem + e));
  const comp = compound('present');
  const plup = compound('imperfect');
  const fperf = compound('future');
  const cperf = compound('conditional');
  const sperf = compound('subjunctive');
  const nearF = ['vais', 'vas', 'va', 'allons', 'allez', 'vont'].map((a, i) => a + ' ' + infAt(i));
  const recP = ['viens', 'viens', 'vient', 'venons', 'venez', 'viennent'].map((a, i) => a + ' ' + withDe(infAt(i)));
  const ong = ['suis', 'es', 'est', 'sommes', 'êtes', 'sont'].map((a, i) => a + ' en train ' + withDe(infAt(i)));
  const imperative = pronominal
    ? [null, impTu + '-toi', null, pres[3] + '-nous', pres[4] + '-vous', null]
    : [null, impTu, null, pres[3], pres[4], null];
  const groupLabel = isRe ? '第三组规则 -re 动词' : isIr ? '第二组规则 -ir 动词' : '第一组规则 -er 动词';
  const id = pronominal ? (elides(cleanInf) ? 's’' + cleanInf : 'se ' + cleanInf) : cleanInf;
  const note =
    groupLabel + '。' +
    (AUX_NOTES[auxRule] || '') +
    (pronominal ? '代词式动词：复合时态用 être；过去分词的配合取决于自反代词的句法作用。' : '');
  return {
    id,
    zh: zh || groupLabel,
    ipa: opts.ipa || '',
    fam: isRe ? 'regular-re' : isIr ? 'regular-ir' : 'regular-er',
    pp,
    aux,
    fs: futStem,
    fw: [id],
    note,
    generated: true,
    f: {
      present: simple(pres), imperfect: simple(impf), future: fut, conditional: cond, subjunctive: simple(subj), 'simple-past': simple(simp),
      imperative,
      'compound-past': comp, pluperfect: plup, 'future-perfect': fperf, 'conditional-past': cperf,
      'subjunctive-past': sperf, 'near-future': nearF, 'recent-past': recP, ongoing: ong,
    }
  };
}

export function makePronominalModel(id, zh, base, agreement = true) {
  const clear = stripReflexive(id);
  const comp = {
    'compound-past': 'present', pluperfect: 'imperfect', 'future-perfect': 'future',
    'conditional-past': 'conditional', 'subjunctive-past': 'subjunctive',
  };
  const f = {};
  for (const [tense, cells] of Object.entries(base.f)) {
    f[tense] = cells.map((cell, i) => {
      if (!cell) return null;
      const inf = withReflexive(i, clear);
      if (comp[tense]) return withReflexive(i, expandCompound(AUX_FORMS['être'][comp[tense]][i], base.pp, i, agreement));
      if (tense === 'imperative') return cell + '-' + ({1:'toi', 3:'nous', 4:'vous'})[i];
      if (tense === 'near-future') return cell.split(' ')[0] + ' ' + inf;
      if (tense === 'recent-past') return cell.split(' ')[0] + ' ' + withDe(inf);
      if (tense === 'ongoing') return cell.split(' ')[0] + ' en train ' + withDe(inf);
      return cell.split(/\s*\/\s*/u).map(form => withReflexive(i, form)).join(' / ');
    });
  }
  return {
    ...base, id, zh, f, aux: 'être', fw: [id], ipa: '', generated: true,
    note: agreement
      ? '代词式用法。此处展示自反代词作直接宾语时的过去分词配合。'
      : '代词式用法。自反代词作间接宾语时，过去分词不与它配合。',
  };
}

const invariantParticiples = new Set(['être', 'plaire', 'déplaire', 'complaire', 'se complaire', 'pleuvoir', 'falloir', 'nuire', 'suffire']);
const subjectPerson = {je: 0, "j'": 0, tu: 1, il: 2, elle: 2, on: 2, nous: 3, vous: 4, ils: 5, elles: 5};
const leadingSubject = /^(?:(que |qu'))?(j'|(?:je|tu|il|elle|on|nous|vous|ils|elles) )(.+)$/u;
const invertedSubject = /^(.+?)-(?:t-(?=il$|elle$|on$))?(je|tu|il|elle|on|nous|vous|ils|elles)$/u;

export function conjugationQuery(exact) {
  const lead = leadingSubject.exec(exact);
  if (lead) return {form: lead[3], person: subjectPerson[lead[2].trimEnd()], subjunctive: Boolean(lead[1])};
  const inversion = invertedSubject.exec(exact);
  return inversion ? {form: inversion[1], person: subjectPerson[inversion[2]], inversion: true} : null;
}

export function eachConjugatedForm(model, register) {
  if (model.pp && !/^(?:se |s['’])/i.test(model.id)) {
    const pp = model.pp;
    const variants = invariantParticiples.has(model.id) ? [pp] : [
      pp, pp.endsWith('s') ? pp : pp + 's',
      /[st]$/u.test(pp) ? pp + 'e' : pp.endsWith('û') ? pp.slice(0, -1) + 'ue' : pp + 'e',
    ];
    if (pp === 'absous' || pp === 'dissous') variants[2] = pp.slice(0, -1) + 'te';
    if (variants[2]) variants.push(variants[2] + 's');
    for (const form of new Set(variants)) register(form, {kind: 'participle', surface: form, personIdx: -1});
  }
  const reflexive = stripReflexive(model.id) !== model.id;
  for (const [tense, forms] of Object.entries(model.f)) {
    forms.forEach((cell, personIdx) => {
      for (const form of expandForms(cell)) {
        const hit = {tense, personIdx, surface: form, kind: 'form'};
        register(form, hit);
        if (reflexive) {
          const bare = withoutClitic(form);
          if (bare !== form) register(bare, {...hit, withoutClitic: true});
        }
      }
    });
  }
}
