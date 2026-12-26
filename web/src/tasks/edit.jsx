import { EditDialog } from './edit-dialog.jsx'
import { FilterForm } from './filter-form.jsx'
import { ListForm } from './list-form.jsx'

const FORMS = { list: ListForm, folder: FolderForm, section: SectionForm, filter: FilterForm }

export function Edit({ table, ...row }) {
  const Form = FORMS[table]
  return <Form {...row} />
}

function FolderForm({ id, name }) {
  return <EditDialog id={id} name={name} table="folder" />
}

function SectionForm({ id, name, list_id }) {
  return <EditDialog id={id} name={name} table="section" values={{ list_id }} />
}
