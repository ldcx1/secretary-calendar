"""The simple tables: folders, lists, sections, places, filters."""

from . import clock
from .clock import Wrong
from .fields import COLORS, id_of_new, line, number, one_of
from .settings import IN_GOOGLE
from .tables import NAME_BEFORE_VERSION_3
from .task_filter import clean_query

# How much fits in. More than this is a mistake or an attack, and it would make the page slow.
MOST = {
    "item": 50_000,
    "habit": 300,
    "list": 300,
    "folder": 100,
    "section": 1000,
    "place": 60,
    "stay": 500,
    "filter": 200,
}


def ids_by_name(lists):
    """{name in small letters: id}. Backups and agents can know the default list by another name than the person, and a
    list that has this name comes first."""
    return {NAME_BEFORE_VERSION_3.lower(): "inbox", **{row["name"].lower(): row["id"] for row in lists}}


class ListsPart:
    def room_for(self, table, more=1):
        with self.store.open() as db:
            present = db.execute(f'SELECT count(*) FROM "{table}"').fetchone()[0]
        if present + more > MOST[table]:
            raise Wrong(f"this calendar holds {MOST[table]} of these at most")

    def put_simple(self, table, data, who):
        """Change the row with the id in `data`. Without an id, make a new one."""
        key = data.get("id") or id_of_new(data)
        old = self._simple_row(table, key) if data.get("id") else self.store.get(table, key)
        if not old:
            self.room_for(table)
        row = old or {"id": key, "ord": len(self.store.all(table))}
        row = {**row, **_shared_fields(table, data, old), **self._own_fields(table, data, old)}
        with self.store.change(who, f"{table.capitalize()}: {row['name']}") as change:
            change.put(table, row)
        return self.store.get(table, row["id"])

    def drop_simple(self, table, key, who):
        row = self._simple_row(table, key)
        if table == "list" and key == "inbox":
            raise Wrong(f"the list {row['name']} stays. You can give it another name")
        with self.store.change(who, f"Remove {table}: {row['name']}") as change:
            change.drop(table, key)
            if table == "list":
                _put_tasks_into_the_bin(change, key)
            if table == "place":
                self.drop_stays_at(key, who)
            if table == "folder":
                for one in change.all("list", "folder_id = ?", (key,)):
                    change.put("list", {"id": one["id"], "folder_id": None})
            if table == "section":
                for item in change.all("item", "section_id = ?", (key,)):
                    change.put("item", {"id": item["id"], "section_id": None})

    def _simple_row(self, table, key):
        row = self.store.get(table, key)
        if not row:
            raise Wrong("this is not there any more")
        return row

    def _own_fields(self, table, data, old):
        """The fields that only this table has."""
        if table == "list":
            return self._list_fields(data, old)
        if table == "section" and not old:
            if not self.store.get("list", data.get("list_id")):
                raise Wrong("this list does not exist")
            return {"list_id": data["list_id"]}
        if table == "filter" and ("query" in data or not old):
            return {"query": clean_query(data.get("query") or {})}
        return {}

    def _list_fields(self, data, old):
        if old:
            usual = {"agent": old["agent"] or "propose", "archived": old["archived"], "google": old["google"] or "all"}
        else:
            usual = {"agent": "propose", "archived": False, "google": self.settings()["google"]["new"]}
        wanted = {**usual, **data}
        fields = {
            "agent": one_of(wanted["agent"], ("propose", "write"), "agent"),
            "archived": int(bool(wanted["archived"])),
            "google": one_of(wanted["google"], IN_GOOGLE, "google"),
        }
        if "folder_id" in data:
            folder = self.store.get("folder", data["folder_id"])
            fields["folder_id"] = folder["id"] if folder else None
        return fields


def _shared_fields(table, data, old):
    fields = {}
    if "name" in data or not old:
        fields["name"] = line(data.get("name"), 80)
        if not fields["name"]:
            raise Wrong("a name is missing")
    has_color = table in ("list", "place")
    if has_color and ("color" in data or not old):
        fields["color"] = one_of(data.get("color", "blue"), COLORS, "color")
    if "ord" in data:
        fields["ord"] = number(data["ord"], -100000, 100000, "ord")
    return fields


def _put_tasks_into_the_bin(change, list_id):
    """Their list goes away, so they wait in the bin as tasks of the default list, also the ones that are there."""
    now = clock.stamp()
    for item in change.all("item", "list_id = ?", (list_id,)):
        deleted_at = item["deleted_at"] or now
        change.put("item", {"id": item["id"], "deleted_at": deleted_at, "list_id": "inbox", "section_id": None})
