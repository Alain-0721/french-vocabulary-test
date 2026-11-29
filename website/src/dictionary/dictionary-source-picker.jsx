import React from 'react';
import {ONLINE_DICTIONARIES, onlineSourceLabel} from './online.js';

export function DictionarySourcePicker({value, onChange, label = '联网词典'}) {
  return (
    <div className="fl-dict-source-picker" role="group" aria-label={label}>
      {Object.entries(ONLINE_DICTIONARIES).map(([source, {short}]) => (
        <button key={source} type="button" aria-label={onlineSourceLabel(source)} aria-pressed={value === source}
          title={onlineSourceLabel(source)} onClick={() => onChange(source)}>{short}</button>
      ))}
    </div>
  );
}
