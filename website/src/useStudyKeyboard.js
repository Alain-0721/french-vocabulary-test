import {useEffect, useState} from 'react';

const HINT_DISMISSED_KEY = 'franlumi:kbd-hint-hidden:v1';

export function useKeyboardHintVisible() {
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem(HINT_DISMISSED_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(HINT_DISMISSED_KEY, '1');
    } catch {}
  };
  return [visible, dismiss];
}

export function useStudyKeyboard({
  enabled,
  ids,
  opened,
  votes,
  onFlip,
  onVote,
  onPrevGroup,
  onNextGroup,
  onToggleManual,
  scopeKey,
}) {
  const [focusedIndex, setFocusedIndex] = useState(-1);

  useEffect(() => {
    setFocusedIndex(-1);
  }, [scopeKey]);

  useEffect(() => {
    if (!enabled || !ids?.length) return;

    const handleKeyDown = event => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        document.querySelector('[aria-modal="true"], .choice-dropdown, .dp-switch-menu, .gl-book-menu, .ac-popover')
      ) {
        return;
      }
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) {
        return;
      }
      const inInteractiveControl = target?.closest?.('button, a, summary');

      const scrollRowIntoView = idx => {
        requestAnimationFrame(() => {
          const rows = document.querySelectorAll('.dp-quiz .study-word-row');
          rows[idx]?.scrollIntoView?.({block: 'nearest', behavior: 'smooth'});
        });
      };

      if (event.key === 'j' || event.key === 'J' || (!inInteractiveControl && event.key === 'ArrowDown')) {
        event.preventDefault();
        setFocusedIndex(prev => {
          const next = prev < 0 ? 0 : (prev + 1) % ids.length;
          scrollRowIntoView(next);
          return next;
        });
        return;
      }

      if (event.key === 'k' || event.key === 'K' || (!inInteractiveControl && event.key === 'ArrowUp')) {
        event.preventDefault();
        setFocusedIndex(prev => {
          const next = prev <= 0 ? ids.length - 1 : prev - 1;
          scrollRowIntoView(next);
          return next;
        });
        return;
      }

      if (!inInteractiveControl && (event.key === ' ' || event.key === 'Enter')) {
        const idx = focusedIndex >= 0 && focusedIndex < ids.length ? focusedIndex : 0;
        event.preventDefault();
        if (focusedIndex < 0) setFocusedIndex(0);
        onFlip(ids[idx]);
        return;
      }

      if (event.key === '1' || event.key === '2') {
        event.preventDefault();
        const idx = focusedIndex >= 0 && focusedIndex < ids.length ? focusedIndex : 0;
        const wordId = ids[idx];
        if (focusedIndex < 0) setFocusedIndex(0);
        if (!opened?.[wordId]) {
          onFlip(wordId);
          return;
        }
        onVote(wordId, event.key === '1' ? 'good' : 'bad');
        for (let step = 1; step <= ids.length; step++) {
          const candidate = (idx + step) % ids.length;
          if (candidate !== idx && !votes?.[ids[candidate]]) {
            setFocusedIndex(candidate);
            scrollRowIntoView(candidate);
            break;
          }
        }
        return;
      }

      if (event.key === 'm' || event.key === 'M') {
        const idx = focusedIndex >= 0 && focusedIndex < ids.length ? focusedIndex : 0;
        const rows = document.querySelectorAll('.dp-quiz .study-word-row');
        const btn = rows[idx]?.querySelector?.('.study-mnemonic-toggle');
        if (btn) {
          event.preventDefault();
          if (focusedIndex < 0) setFocusedIndex(idx);
          btn.click();
        }
        return;
      }

      if ((event.key === 'b' || event.key === 'B') && onToggleManual) {
        event.preventDefault();
        const idx = focusedIndex >= 0 && focusedIndex < ids.length ? focusedIndex : 0;
        if (focusedIndex < 0) setFocusedIndex(idx);
        onToggleManual(ids[idx]);
        return;
      }

      if (event.key === '[' && onPrevGroup) {
        event.preventDefault();
        onPrevGroup();
        return;
      }

      if (event.key === ']' && onNextGroup) {
        event.preventDefault();
        onNextGroup();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, ids, opened, votes, focusedIndex, onFlip, onVote, onPrevGroup, onNextGroup, onToggleManual]);

  return [focusedIndex, setFocusedIndex];
}
