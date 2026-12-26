import { addDays } from '../time.js'

export const OPEN_QUERIES = [
  [{ when: 'today' }, 'Today', 'calendar'],
  [{ when: 'tomorrow' }, 'Tomorrow', 'right'],
  [{ when: 'week' }, 'Next 7 days', 'list'],
  [{}, 'All', 'board'],
  [{ when: 'none' }, 'Without a day', 'clock'],
]
export const CLOSED_QUERIES = [
  [{ state: 'done' }, 'Done', 'check'],
  [{ state: 'wont' }, 'Will not be done', 'close'],
]
export const BIN = { bin: 1 }

export const isSameQuery = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export const isSearch = query => query.text !== undefined

const isOneList = query => query.lists?.length === 1 && Object.keys(query).length === 1

const findKnown = query => [...OPEN_QUERIES, ...CLOSED_QUERIES].find(([known]) => isSameQuery(known, query))
export const findFilter = (query, filters) => filters.find(filter => isSameQuery(filter.query, query))
export const listOf = (query, lists) => (query.lists?.length === 1 ? lists.find(l => l.id === query.lists[0]) : null)

// A choice of the person that has no name of ours: a saved filter, one that is not saved, or a tag.
export const isFilter = query => !isOneList(query) && !isSearch(query) && !query.bin && !findKnown(query)

export const titleOf = (query, { filters, lists }) => {
  if (query.bin) {
    return 'Bin'
  }
  if (isSearch(query)) {
    return 'Search'
  }
  if (isOneList(query)) {
    return listOf(query, lists)?.name || 'List'
  }
  if (query.tags?.length === 1 && Object.keys(query).length === 1) {
    return `#${query.tags[0]}`
  }
  return findKnown(query)?.[1] || findFilter(query, filters)?.name || 'Filter'
}

// A new thing goes to the list and the day that the page shows.
export const draftFor = (query, lists, today) => {
  const DAYS = { today, tomorrow: addDays(today, 1) }
  const day = DAYS[query.when]
  return { list_id: listOf(query, lists)?.id, tags: query.tags, ...(day ? { day } : { later: true }) }
}
