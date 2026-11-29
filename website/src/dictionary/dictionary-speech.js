import {useEffect, useRef} from 'react';
import {stripGrammarTags} from './search-text.js';

export function useDictionarySpeech(enabled, onError) {
  const current = useRef(null);

  useEffect(() => () => {
    if (current.current) {
      current.current = null;
      window.speechSynthesis?.cancel();
    }
  }, [enabled]);

  return (text, mode = 'normal') => {
    const synthesis = window.speechSynthesis;
    if (!enabled || !text) return;
    if (!synthesis || typeof SpeechSynthesisUtterance === 'undefined') {
      onError('这台设备未提供网页法语朗读。');
      return;
    }
    const spoken = stripGrammarTags(text).replace(/\([es]\)/g, '');
    const session = {};
    current.current = session;
    synthesis.cancel();
    const voice = synthesis.getVoices().find(option => /^fr(?:-|$)/i.test(option.lang));

    function say(rate, repeat = false) {
      const utterance = new SpeechSynthesisUtterance(spoken);
      utterance.lang = 'fr-FR';
      if (voice) utterance.voice = voice;
      utterance.rate = rate;
      utterance.onend = () => {
        if (current.current !== session) return;
        if (repeat) say(1);
        else current.current = null;
      };
      utterance.onerror = event => {
        if (current.current !== session) return;
        current.current = null;
        if (!['interrupted', 'canceled'].includes(event.error)) {
          onError('朗读未完成，请检查设备的法语语音设置。');
        }
      };
      synthesis.speak(utterance);
    }

    try {
      say(mode === 'normal' ? 1 : 0.65, mode === 'repeat');
    } catch {
      current.current = null;
      onError('朗读未完成，请检查设备的法语语音设置。');
    }
  };
}
