/* This file is licensed under AGPL-3.0 */
const filterElement = document.getElementById('search-files');
const escapedRegex = /[-\/\\^$*+?.()|[\]{}]/g;
const escapeRegex = (e) => e.replace(escapedRegex, '\\$&');
const MIN_SCORE = -1500;

// One-time search index: built after parseEntryObjects() populates data-* attributes.
// Avoids re-querying the DOM on every keystroke.
let searchIndex = [];

function buildSearchIndex() {
  searchIndex = Array.from(document.querySelectorAll('.entry')).map(el => ({
    el,
    name: el.dataset.name,
    japaneseName: el.dataset.japaneseName ?? null,
    englishName: el.dataset.englishName ?? null,
    anilistId: el.dataset.anilistId != null ? parseInt(el.dataset.anilistId, 10) : null,
    tmdbId: el.dataset.tmdbId ?? null,
    // Cache children so CSS order can be set without re-querying the DOM.
    // .entry uses display:contents so its children are the actual CSS Grid items.
    children: Array.from(el.children),
  }));
}

function __score(haystack, query) {
  let result = fuzzysort.single(__normalizeString(query), __normalizeString(haystack));
  return result?.score == null ? MIN_SCORE : result.score;
}

function __normalizeString(s) {
  return s ? s.normalize('NFKD').replace(/[\u0300-\u036f]/g, "") : s;
}

const changeModifiedToRelative = () => {
  document.querySelectorAll('.file-modified').forEach(node => {
    let lastModified = node.parentElement.dataset.lastModified;
    if(/^[0-9]+$/.test(lastModified)) {
      const seconds = parseInt(lastModified, 10);
      node.textContent = formatRelative(seconds);
    } else{
      const date = Date.parse(lastModified);
      node.parentElement.dataset.lastModified = date;
      node.textContent = formatRelative(date / 1000);
    }
  });
}

const localizeHoverOverDates = () => {
  const formatter = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'long',
    timeStyle: 'long',
  });
  document.querySelectorAll('.file-modified').forEach(node => {
    const dt = new Date(node.getAttribute('title'));
    if(!isNaN(dt.getTime())) {
      node.setAttribute('title', formatter.format(dt));
    }
  });
}

const changeDisplayNames = (value) => {
  let keys = {'romaji':'data-name', 'native':'data-japanese-name', 'english':'data-english-name'};
  let key = keys[value];
  document.querySelectorAll('.entry > .file-name').forEach(el => {
    let parent = el.parentElement;
    el.textContent = parent.getAttribute(key) ?? parent.dataset.name;
  });

  let el = document.querySelector('.entry-info > .title');
  if (el !== null) {
    // entryData should be defined here
    el.textContent = getPreferredNameForEntry(entryData);
  }

  document.querySelectorAll('.relation.file-name').forEach(el => {
    el.textContent = el.getAttribute(key) ?? el.dataset.name;
  });
}

const parseEntryObjects = () => {
  document.querySelectorAll('.entry[data-extra]').forEach(el => {
    const obj = JSON.parse(el.dataset.extra);
    for (const attr in obj) {
      if (obj[attr] === null) {
        continue;
      }
      el.setAttribute(`data-${attr.replaceAll('_', '-')}`, obj[attr]);
    }
    delete el.dataset.extra;
  });
};

async function bookmarkEntry(e) {
  let button = e.target.parentElement;
  if(button.dataset.bookmarked === undefined) return;
  let isBookmarked = button.dataset.bookmarked === 'true';
  let method = isBookmarked ? 'DELETE' : 'PUT';
  let resp = await fetch(`/entry/${button.dataset.id}/bookmark`, { method });
  const img = button.querySelector('img');
  if(!resp.ok || !img) return;

  if(button.dataset.cleanup === '1') {
    const entryNode = button.parentElement;
    const table = entryNode?.parentElement;
    if(table) {
      table.removeChild(entryNode);
    }
    return;
  }
  button.dataset.bookmarked = (!isBookmarked).toString();
  // Swap the icon and text
  if(isBookmarked) {
    img.setAttribute('src', '/static/bookmark.svg');
    img.title = 'Add this to your bookmarks';
    img.alt = 'Add bookmark icon';
  }
  else {
    img.setAttribute('src', '/static/bookmarked.svg');
    img.title = 'Remove this from your bookmarks';
    img.alt = 'Bookmarked icon';
  }
}

const processBookmarkButtons = () => {
  document.querySelectorAll('a.bookmark[data-id]').forEach(el => {
    el.addEventListener('click', bookmarkEntry);
  });
}

class TableSorter {
  constructor(parent) {
    this.parent = parent;
    this.parent?.querySelectorAll('.table-header[data-sort-by]').forEach(el => {
      el.addEventListener('click', e => this.sortBy(e, el.dataset.sortBy))
    });
    if(this.parent) {
      let isAscending = initialSortOrder.value === 'ascending';
      this.innerSortBy(`data-${initialSortBy.value}`, isAscending);
      const headers = Array.from(this.parent.querySelectorAll('.table-headers > .table-header'));
      headers.forEach(node => node.classList.remove('sorting-ascending', 'sorting-descending'));
      let element = headers.find(e => e.dataset.sortBy === initialSortBy.value);
      if(element != null) {
        element.classList.add(isAscending ? 'sorting-ascending' : 'sorting-descending');
      }
    }
  }

  innerSortBy(attribute, ascending) {
    let entries = [...this.parent.querySelectorAll('.entry')];
    if (entries.length === 0) {
      return;
    }
    let parent = entries[0].parentElement;
    entries.sort((a, b) => {
      if (attribute === 'data-name') {
        let firstName = a.textContent;
        let secondName = b.textContent;
        return ascending ? firstName.localeCompare(secondName) : secondName.localeCompare(firstName);
      } else {
        // The last two remaining sort options are either e.g. file.size or entry.last_modified
        // Both of these are numbers so they're simple to compare
        let first = parseInt(a.getAttribute(attribute), 10);
        let second = parseInt(b.getAttribute(attribute), 10);
        return ascending ? first - second : second - first;
      }
    });

    entries.forEach(obj => parent.appendChild(obj));
  }

  sortBy(event, attribute) {
    // Check if the element has an descending class tag
    // If it does, then when we're clicking on it we actually want to sort ascending
    let descending = !event.target.classList.contains('sorting-descending');

    // Make sure to toggle everything else off...
    this.parent.querySelectorAll('.table-headers > .table-header').forEach(node => node.classList.remove('sorting-ascending', 'sorting-descending'));

    // Sort the elements by what we requested
    this.innerSortBy(`data-${attribute}`, !descending);

    // Add the element class list depending on the operation we did
    let className = descending ? 'sorting-descending' : 'sorting-ascending';
    event.target.classList.add(className);
  }
}

function resetSearchFilter() {
  if (filterElement.value.length === 0) {
    filterElement.focus();
  }

  // Clear CSS order and visibility set during search. DOM order (e.g. from TableSorter)
  // is preserved because we never physically moved any nodes.
  searchIndex.forEach(({ el, children }) => {
    el.classList.remove('hidden');
    children.forEach(child => { child.style.order = ''; });
  });

  filterElement.value = "";
  document.dispatchEvent(new CustomEvent('entries-filtered'));
}

function __scoreByName(item, query) {
  let total = __score(item.name, query);
  // For pure numeric queries (e.g. "26"), also try episode notation (e.g. "e26")
  // so that "S01E26" style filenames match consistently with "- 26 " style
  if (/^\d+$/.test(query)) {
    total = Math.max(total, __score(item.name, `e${query}`));
  }
  if (item.japaneseName !== null) {
    total = Math.max(total, __score(item.japaneseName, query));
  }
  if (item.englishName !== null) {
    total = Math.max(total, __score(item.englishName, query));
  }
  return total;
}

function filterEntries(query) {
  if (!query) {
    resetSearchFilter();
    return;
  }

  if (searchIndex.length === 0) return;

  const anilistId = getAnilistId(query);
  const tmdb = getTmdbId(query);
  let mapped;

  if (anilistId !== null) {
    mapped = searchIndex.map(item => ({
      item,
      score: item.anilistId !== null && item.anilistId === anilistId ? 0 : MIN_SCORE,
    }));
  } else if (tmdb !== null) {
    const tmdbId = `${tmdb.type}:${tmdb.id}`;
    mapped = searchIndex.map(item => ({
      item,
      score: item.tmdbId !== null && item.tmdbId === tmdbId ? 0 : MIN_SCORE,
    }));
  } else {
    mapped = searchIndex.map(item => ({
      item,
      score: __scoreByName(item, query),
    }));
  }

  // Score and sort entirely in memory — no DOM reads.
  mapped.sort((a, b) => b.score - a.score);

  // Apply visibility and CSS order without physically moving DOM nodes.
  // Since .entry uses display:contents, we set order on its children (the actual
  // CSS Grid items). The .table-headers row keeps its default order:0 and always
  // appears first because it precedes all entries in source order.
  let visibleRank = 0;
  for (const { item, score } of mapped) {
    const hidden = score <= MIN_SCORE;
    item.el.classList.toggle('hidden', hidden);
    if (!hidden) {
      const rank = visibleRank++;
      for (const child of item.children) {
        child.style.order = rank;
      }
    }
  }

  document.dispatchEvent(new CustomEvent('entries-filtered'));
}

parseEntryObjects();
buildSearchIndex();
changeModifiedToRelative();
localizeHoverOverDates();
processBookmarkButtons();
{
  let pref = localStorage.getItem('preferred_name') ?? 'romaji';
  if (pref != 'romaji') changeDisplayNames(pref);
}
settings.addEventListener('preferred-name', (e) => changeDisplayNames(e.detail));

let sorters = Array.from(document.querySelectorAll('.files')).map(el => new TableSorter(el));
document.getElementById('clear-search-filter')?.addEventListener('click', resetSearchFilter);
filterElement?.addEventListener('input', debounced(e => filterEntries(e.target.value)))
