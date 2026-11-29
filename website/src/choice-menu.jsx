import React, {Fragment, useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Check, ChevronDown, Search, X} from 'lucide-react';
import {canonical} from './dictionary/search-text.js';
import './choice-menu.css';

function positionDropdown(trigger, popup, list, searchable) {
  const anchor = trigger.getBoundingClientRect();
  const viewport = window.visualViewport;
  const {width, height, offsetLeft, offsetTop} = viewport || {
    width: window.innerWidth, height: window.innerHeight, offsetLeft: 0, offsetTop: 0,
  };
  const edge = 12;
  const viewportTop = offsetTop + edge;
  const viewportBottom = offsetTop + height - edge;
  const belowStart = Math.max(viewportTop, anchor.bottom + 7);
  const aboveEnd = Math.min(viewportBottom, anchor.top - 7);
  const below = viewportBottom - belowStart;
  const above = aboveEnd - viewportTop;
  const popupWidth = Math.min(Math.max(anchor.width, searchable ? 230 : 180), width - edge * 2);
  const left = Math.max(offsetLeft + edge, Math.min(anchor.left, offsetLeft + width - popupWidth - edge));
  const heightLimit = 336;
  const naturalHeight = Math.min(heightLimit, (popup.offsetHeight - list.clientHeight) + list.scrollHeight);

  if (Math.max(above, below) < Math.min(naturalHeight, searchable ? 132 : 82)) {
    return {left, width: popupWidth, bottom: window.innerHeight - viewportBottom,
      maxHeight: Math.max(0, Math.min(heightLimit, viewportBottom - viewportTop))};
  }
  const opensBelow = below >= naturalHeight || below >= above;
  return {
    left, width: popupWidth,
    ...(opensBelow ? {top: belowStart} : {bottom: window.innerHeight - aboveEnd}),
    maxHeight: Math.max(0, Math.min(heightLimit, opensBelow ? below : above)),
  };
}

function revealOption(list, option, alignTop = false) {
  if (!option) return;
  const row = option.getBoundingClientRect();
  const top = row.top - list.getBoundingClientRect().top - list.clientTop;
  if (alignTop || top < 0) list.scrollTop += top;
  else if (top + row.height > list.clientHeight) list.scrollTop += top + row.height - list.clientHeight;
}

function focusOption(list, option, alignTop = false) {
  option?.focus({preventScroll: true});
  revealOption(list, option, alignTop);
}

function optionGroups(options) {
  const groups = [];
  for (const option of options) {
    const label = option.group || '';
    if (groups.at(-1)?.label !== label) groups.push({label, options: []});
    groups.at(-1).options.push(option);
  }
  return groups;
}

export function ChoiceMenu({
  label, value, options, onChange, presentation = 'dialog',
  searchable = presentation === 'dialog' && options.length > 6,
  focusSearchOnOpen = presentation === 'dialog',
  disabled = false, searchPlaceholder = '搜索选项…', className = '', popupClassName = '',
}) {
  const id = useId();
  const trigger = useRef(null);
  const popup = useRef(null);
  const list = useRef(null);
  const search = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState(null);
  const dropdown = presentation === 'dropdown';
  const selected = options.find(option => option.value === value);
  const ready = open && (!dropdown || position !== null);
  const needle = open && searchable ? canonical(query) : '';
  const filtered = needle ? options.filter(option =>
    canonical([option.label, option.description, option.group].filter(Boolean).join(' ')).includes(needle),
  ) : options;
  const tabStop = filtered.find(option => option.value === value) || filtered[0];

  function closeMenu(restoreFocus = false) {
    if (restoreFocus) trigger.current?.focus({preventScroll: true});
    setOpen(false);
  }

  function openMenu() {
    document.dispatchEvent(new CustomEvent('choice-menu-open', {detail: id}));
    setQuery('');
    setPosition(null);
    setOpen(true);
  }

  useLayoutEffect(() => {
    if (!open || !dropdown) return;
    function place(event) {
      if (!trigger.current || !popup.current || !list.current) return;
      if (event?.target instanceof Node && popup.current.contains(event.target)) return;
      setPosition(positionDropdown(trigger.current, popup.current, list.current, searchable));
    }
    const viewport = window.visualViewport;
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [open, dropdown, searchable]);

  useLayoutEffect(() => {
    if (!ready) return;
    const picked = list.current.querySelector('[aria-selected=true]');
    if (focusSearchOnOpen && search.current) {
      search.current.focus({preventScroll: true});
      revealOption(list.current, picked, true);
    } else {
      focusOption(list.current, picked || list.current.querySelector('[role=option]'), true);
    }
  }, [ready, focusSearchOnOpen]);

  useEffect(() => {
    if (!ready) return;
    const originalOverflow = document.body.style.overflow;
    if (!dropdown) document.body.style.overflow = 'hidden';
    const contains = node => trigger.current?.contains(node) || popup.current?.contains(node);
    const dismissOutside = event => { if (!contains(event.target)) closeMenu(); };
    const dismissOnNavigation = () => closeMenu();
    const dismissOtherMenu = event => { if (event.detail !== id) closeMenu(); };

    function keys(event) {
      if (!list.current || !popup.current) return;
      if (dropdown && !contains(event.target) && !contains(document.activeElement)) return;
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        return;
      }
      const active = document.activeElement;
      const options = [...list.current.querySelectorAll('[role=option]')];
      const index = options.indexOf(active);
      const inSearch = active === search.current;

      if (event.key === 'Tab') {
        if (!dropdown) {
          const fields = [...popup.current.querySelectorAll('input,button')];
          if (event.shiftKey && active === fields[0] || !event.shiftKey && active === fields.at(-1)) {
            event.preventDefault();
            (event.shiftKey ? fields.at(-1) : fields[0])?.focus({preventScroll: true});
          }
        } else if (popup.current.contains(active)) {
          if (search.current && event.shiftKey && index >= 0) {
            event.preventDefault();
            search.current.focus({preventScroll: true});
          } else if (inSearch && !event.shiftKey && options.length) {
            event.preventDefault();
            focusOption(list.current, options.find(option => option.getAttribute('aria-selected') === 'true') || options[0]);
          } else {
            // The popup may live in a portal. Continue tab order from its trigger.
            closeMenu(true);
          }
        }
        return;
      }
      if (inSearch && event.key === 'Enter') {
        event.preventDefault();
        options[0]?.click();
        return;
      }
      if (!options.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      if (inSearch && ['Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 :
        index < 0 ? (event.key === 'ArrowUp' ? options.length - 1 : 0) :
          Math.max(0, Math.min(options.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
      focusOption(list.current, options[next]);
    }

    if (dropdown) {
      document.addEventListener('pointerdown', dismissOutside, true);
      document.addEventListener('focusin', dismissOutside);
    }
    document.addEventListener('keydown', keys);
    document.addEventListener('choice-menu-open', dismissOtherMenu);
    window.addEventListener('hashchange', dismissOnNavigation);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', keys);
      document.removeEventListener('choice-menu-open', dismissOtherMenu);
      window.removeEventListener('hashchange', dismissOnNavigation);
      if (!dropdown) document.body.style.overflow = originalOverflow;
    };
  }, [ready, dropdown, id]);

  function renderOption(option) {
    const checked = option.value === value;
    return (
      <button key={option.value} className="choice-option" type="button" role="option"
        aria-selected={checked} tabIndex={dropdown && option !== tabStop ? -1 : 0}
        onClick={() => { closeMenu(true); onChange(option.value); }}>
        <span>
          <strong lang={option.lang}>{option.label}</strong>
          {option.description && <small>{option.description}</small>}
        </span>
        {checked && <Check size={16} aria-hidden="true" />}
      </button>
    );
  }

  const searchBox = searchable && (
    <div className="choice-search">
      <Search size={16} aria-hidden="true" />
      <input ref={search} type="search" aria-label={`搜索${label}`} placeholder={searchPlaceholder}
        value={query} onChange={event => { list.current.scrollTop = 0; setQuery(event.target.value); }} />
    </div>
  );
  const listbox = open && (
    <div ref={list} id={dropdown ? id : undefined} className="choice-options" role="listbox" aria-label={label}>
      {optionGroups(filtered).map((group, index) => group.label ? (
        <div key={index} role="group" aria-label={group.label}>
          <div className="choice-group-label" aria-hidden="true">{group.label}</div>
          {group.options.map(renderOption)}
        </div>
      ) : <Fragment key={index}>{group.options.map(renderOption)}</Fragment>)}
    </div>
  );
  const empty = !filtered.length && <p className="choice-empty" role="status">没有找到匹配选项</p>;
  const popupClasses = popupClassName ? `choice-popup ${popupClassName}` : 'choice-popup';

  return (
    <div className={`choice-menu${dropdown ? ' choice-menu-inline' : ''}${className ? ' ' + className : ''}`}>
      <button ref={trigger} type="button" className="choice-trigger" disabled={disabled || !options.length}
        aria-label={label} aria-describedby={selected ? id + '-value' : undefined}
        aria-haspopup={dropdown ? 'listbox' : 'dialog'} aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => { if (open) closeMenu(true); else openMenu(); }}
        onKeyDown={event => {
          if (!open && dropdown && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
            event.preventDefault();
            openMenu();
          }
        }}>
        <span id={id + '-value'} lang={selected?.lang}>{selected?.label || label}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (dropdown ? createPortal(
        <div ref={popup} className={`${popupClasses} choice-dropdown`} style={position || {visibility: 'hidden'}}>
          {searchBox}{listbox}{empty}
        </div>, trigger.current?.closest('[aria-modal=true]') || document.body,
      ) : createPortal(
        <div className="choice-backdrop" onClick={event => { if (event.target === event.currentTarget) closeMenu(true); }}>
          <section ref={popup} id={id} className={`${popupClasses} choice-dialog`} role="dialog" aria-modal="true" aria-labelledby={id + '-title'}>
            <header>
              <h2 id={id + '-title'}>{label}</h2>
              <button type="button" aria-label="关闭选择菜单" onClick={() => closeMenu(true)}><X size={19} /></button>
            </header>
            {searchBox}{listbox}{empty}
          </section>
        </div>, document.body,
      ))}
    </div>
  );
}
