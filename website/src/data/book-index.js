const indexCache = new WeakMap();

export function getBookIndex(book) {
  if (!book?.bank) return null;
  let cached = indexCache.get(book.bank);
  if (cached) return cached;

  const byId = new Map();
  const partsMap = new Map();

  for (const entry of book.bank) {
    byId.set(entry.id, entry);
    const partKey = `U${Number(entry.unite)}P${Number(entry.partie)}`;
    let part = partsMap.get(partKey);
    if (!part) {
      part = {
        key: partKey,
        unit: Number(entry.unite),
        partie: Number(entry.partie),
        entries: [],
        pages: new Set(),
        groupsMap: new Map(),
      };
      partsMap.set(partKey, part);
    }
    part.entries.push(entry);
    if (entry.book_page) part.pages.add(entry.book_page);
    if (!part.groupsMap.has(entry.group)) {
      part.groupsMap.set(entry.group, {
        label: entry.group,
        ids: [],
        firstEntry: entry,
      });
    }
    part.groupsMap.get(entry.group).ids.push(entry.id);
  }

  const parts = [...partsMap.values()]
    .sort((a, b) => a.unit - b.unit || a.partie - b.partie)
    .map(p => {
      const sortedPages = [...p.pages].sort((a, b) => Number(a) - Number(b));
      const groups = [...p.groupsMap.values()];
      return {
        key: p.key,
        unit: p.unit,
        partie: p.partie,
        count: p.entries.length,
        entries: p.entries,
        pageLabel: sortedPages.length ? `课本第 ${sortedPages.join('–')} 页` : '',
        groups,
        themes: groups.map(g => g.label),
      };
    });

  const partByKey = new Map(parts.map(p => [p.key, p]));
  const allThemes = [...new Set(parts.flatMap(p => p.themes))];

  cached = {
    byId,
    parts,
    partByKey,
    allThemes,
    unitCount: new Set(parts.map(p => p.unit)).size,
  };
  indexCache.set(book.bank, cached);
  return cached;
}

export function fastPageFor(book, partKey) {
  if (!book?.bank) return '';
  return getBookIndex(book)?.partByKey.get(partKey)?.pageLabel || '';
}
