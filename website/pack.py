"""Pack the files of the demo. pack.js runs this in the Python of the demo itself, so the compiled code fits to it.

Compiled files start five times faster on a phone than the sources."""

import importlib._bootstrap_external
import io
import pathlib
import types
import zipfile

REPOSITORY = pathlib.Path("/repository")
ZONES = pathlib.Path("/zones")
NOT_ZONES = ("posix/", "right/", "posixrules", "localtime")

# Parts of the library that neither the calendar nor Pyodide can use in a browser.
UNUSED = tuple((REPOSITORY / "website/unused.txt").read_text().split())
ENCODINGS = [
    "__init__",
    "aliases",
    "ascii",
    "charmap",
    "cp1252",
    "cp437",
    "idna",
    "latin_1",
    "punycode",
    "utf_16",
    "utf_16_le",
    "utf_8",
    "utf_8_sig",
]


def library(standard):
    """The library of Pyodide without the unused parts."""
    with zipfile.ZipFile(io.BytesIO(standard)) as all_of_it:
        names = [name for name in all_of_it.namelist() if _is_used(name)]
        return _packed({name: all_of_it.read(name) for name in names})


def _is_used(name):
    if name.startswith("encodings/"):
        return pathlib.PurePath(name).stem in ENCODINGS
    return not name.endswith("/") and not name.startswith(UNUSED)


def calendar():
    """core/, demo.py, and the time zones of this computer."""
    sources = (REPOSITORY / "core").rglob("*.py")
    files = {str(path.relative_to(REPOSITORY)): path.read_bytes() for path in sources}
    files["demo.py"] = (REPOSITORY / "website/demo/demo.py").read_bytes()
    zones = {f"zones/{path.relative_to(ZONES)}": path.read_bytes() for path in ZONES.rglob("*") if _is_zone(path)}
    if not zones:
        raise SystemExit("This computer has no time zones: install the package tzdata")
    return _packed(files | zones)


def _is_zone(path):
    if str(path.relative_to(ZONES)).startswith(NOT_ZONES) or not path.is_file():
        return False
    with path.open("rb") as file:
        return file.read(4) == b"TZif"


def _packed(files):
    """A zip without compression: gzip makes all of it smaller than zip makes each file."""
    packed = io.BytesIO()
    with zipfile.ZipFile(packed, "w") as zipped:
        for name, content in sorted(files.items()):
            if name.endswith(".py"):
                name, content = name + "c", _compiled(content, name)
            zipped.writestr(zipfile.ZipInfo(name), content)
    return packed.getvalue()


def _compiled(source, name):
    code = compile(source, name, "exec", dont_inherit=True, optimize=2)
    return bytes(importlib._bootstrap_external._code_to_timestamp_pyc(_without_lines(code)))


def _without_lines(code):
    """The numbers of the lines are a third of the file, and only the text of an error needs them."""
    inside = (_without_lines(part) if isinstance(part, types.CodeType) else part for part in code.co_consts)
    return code.replace(co_linetable=b"", co_consts=tuple(inside))
