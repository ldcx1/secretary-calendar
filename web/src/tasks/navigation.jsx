import { useApp } from '../app/context.js'
import { Icon } from '../ui/icon.jsx'
import { Menu } from '../ui/menu.jsx'
import { BIN, CLOSED_QUERIES, findFilter, isFilter, isSameQuery, isSearch, OPEN_QUERIES, titleOf } from './queries.js'

const useCurrent = query => (isSameQuery(query, useApp().query) ? 'true' : undefined)

function QueryButton({ query, name, icon, count }) {
  const { setQuery } = useApp()
  return (
    <button aria-current={useCurrent(query)} className="nav" onClick={() => setQuery(query)} type="button">
      {icon}
      <span>{name}</span>
      {count ? <small>{count}</small> : null}
    </button>
  )
}

const KnownQueries = ({ queries }) =>
  queries.map(([query, name, icon]) => (
    <QueryButton icon={<Icon name={icon} size={16} />} key={name} name={name} query={query} />
  ))

const ListButtons = ({ lists }) =>
  lists.map(({ id, color, name, open }) => (
    <QueryButton count={open} icon={<i className={`dot c-${color}`} />} key={id} name={name} query={{ lists: [id] }} />
  ))

function TagButton({ tag }) {
  const { setQuery } = useApp()
  const query = { tags: [tag] }
  return (
    <button aria-current={useCurrent(query)} className="chip" onClick={() => setQuery(query)} type="button">
      #{tag}
    </button>
  )
}

export function Navigation() {
  const { setOpen, start } = useApp()
  const { filters, folders, tags } = start
  const lists = start.lists.filter(list => !list.archived)
  const closedLists = start.lists.filter(list => list.archived)
  const listsOf = folder => lists.filter(list => list.folder_id === folder)
  const edit = form => setOpen({ is: 'edit', ...form })
  const additions = [
    { text: 'New list', do: () => edit({ table: 'list' }) },
    { text: 'New folder', do: () => edit({ table: 'folder' }) },
  ]
  return (
    <nav aria-label="Lists" className="lists">
      <KnownQueries queries={OPEN_QUERIES} />
      <h3>
        Lists <Menu icon="plus" items={additions} label="New list or folder" />
      </h3>
      <ListButtons lists={listsOf(null)} />
      {folders.map(folder => (
        <div key={folder.id}>
          <button className="folder" onClick={() => edit({ table: 'folder', ...folder })} type="button">
            {folder.name}
          </button>
          <ListButtons lists={listsOf(folder.id)} />
        </div>
      ))}
      {filters.length > 0 && <h3>Filters</h3>}
      {filters.map(({ id, name, query }) => (
        <QueryButton icon={<Icon name="filter" size={16} />} key={id} name={name} query={query} />
      ))}
      {tags.length > 0 && <h3>Tags</h3>}
      <div className="tags">
        {tags.map(tag => (
          <TagButton key={tag} tag={tag} />
        ))}
      </div>
      <h3>Closed</h3>
      <KnownQueries queries={CLOSED_QUERIES} />
      <ListButtons lists={closedLists} />
      <QueryButton icon={<Icon name="trash" size={16} />} name="Bin" query={BIN} />
    </nav>
  )
}

const Choices = ({ label, choices }) => {
  const options = choices.map(([query, name], index) => (
    <option key={index} value={JSON.stringify(query)}>
      {name}
    </option>
  ))
  return label ? <optgroup label={label}>{options}</optgroup> : options
}

export function NavigationField() {
  const { query, setQuery, start } = useApp()
  const choicesOf = lists => lists.map(({ id, name }) => [{ lists: [id] }, name])
  const lists = choicesOf(start.lists.filter(list => !list.archived))
  const closedLists = choicesOf(start.lists.filter(list => list.archived))
  const filters = start.filters.map(filter => [filter.query, filter.name])
  const tags = start.tags.map(tag => [{ tags: [tag] }, `#${tag}`])
  const isUnsaved = isFilter(query) && !findFilter(query, start.filters)
  return (
    <select
      aria-label="List"
      onChange={event => setQuery(JSON.parse(event.target.value))}
      value={JSON.stringify(isSearch(query) ? {} : query)}
    >
      {isUnsaved && <Choices choices={[[query, titleOf(query, start)]]} />}
      <Choices choices={OPEN_QUERIES} />
      <Choices choices={lists} label="Lists" />
      {filters.length > 0 && <Choices choices={filters} label="Filters" />}
      {tags.length > 0 && <Choices choices={tags} label="Tags" />}
      <Choices choices={[...CLOSED_QUERIES, ...closedLists, [BIN, 'Bin']]} label="Closed" />
    </select>
  )
}
