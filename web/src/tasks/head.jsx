import { useApp } from '../app/context.js'
import { Button, Choice } from '../ui/button.jsx'
import { Icon } from '../ui/icon.jsx'
import { Input } from '../ui/input.jsx'
import { Menu } from '../ui/menu.jsx'
import { NavigationField } from './navigation.jsx'
import { findFilter, isSearch, titleOf } from './queries.js'

export function Head({ list, isBoard, onBoard }) {
  const { narrow, query, setOpen, start } = useApp()
  const editFilter = () => {
    const isNoFilter = isSearch(query) || query.bin
    const filter = findFilter(query, start.filters) || { query: isNoFilter ? {} : query }
    setOpen({ is: 'edit', table: 'filter', ...filter })
  }
  return (
    <div className="top">
      {narrow ? <NavigationField /> : <h2>{titleOf(query, start)}</h2>}
      <span className="gap" />
      <Search />
      {isSearch(query) && <ClosedChoice />}
      <Button icon="filter" label="Filter" onClick={editFilter} />
      {list && <ListMenu isBoard={isBoard} list={list} onBoard={onBoard} />}
    </div>
  )
}

function Search() {
  const { query, setQuery } = useApp()
  const state = query.state === 'all' ? 'all' : undefined
  return (
    <label className="search">
      <Icon name="search" size={16} />
      <Input
        aria-label="Search"
        onChange={event => setQuery({ text: event.target.value, state })}
        placeholder="Search"
        type="search"
        value={query.text || ''}
      />
    </label>
  )
}

function ClosedChoice() {
  const { query, setQuery } = useApp()
  return (
    <Choice
      label="Also closed tasks"
      onChange={state => setQuery({ ...query, state: state || undefined })}
      options={[
        ['', 'Open'],
        ['all', 'All'],
      ]}
      small
      value={query.state || ''}
    />
  )
}

function ListMenu({ isBoard, list, onBoard }) {
  const { hasModel, setOpen } = useApp()
  const edit = form => setOpen({ is: 'edit', ...form })
  const items = [
    { text: isBoard ? 'As a list' : 'As a board', icon: 'board', do: onBoard },
    { text: 'New section', icon: 'plus', do: () => edit({ table: 'section', list_id: list.id }) },
    hasModel && {
      text: 'Let an agent sort this list',
      icon: 'agent',
      do: () => setOpen({ is: 'assign', list }),
    },
    { text: 'Change the list', icon: 'edit', do: () => edit({ table: 'list', ...list }) },
  ]
  return <Menu items={items} label="More for this list" />
}
