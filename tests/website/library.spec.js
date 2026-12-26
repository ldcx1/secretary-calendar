import { expect, test } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { loadPyodide } from '../../website/node_modules/pyodide/pyodide.mjs'
import { OUT } from './site.js'

// The demo has only a part of the Python library. This finds a part that the calendar imports and the demo does not have,
// also when only one function imports it.

const PYODIDE = path.join(import.meta.dirname, '../../website/node_modules/pyodide/')

const MISSING = `
import ast, importlib, pathlib

def names(tree):
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            yield from (alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and not node.level:
            yield node.module

def is_there(name):
    try:
        importlib.import_module(name)
    except ImportError:
        return False
    return True

files = pathlib.Path("/repository/core").rglob("*.py")
wanted = {name for file in files for name in names(ast.parse(file.read_text()))}
sorted(name for name in wanted if not is_there(name))`

const unpacked = name => gunzipSync(readFileSync(path.join(OUT, 'demo', name)))

test('the demo has each part of the library that the calendar uses', async ({}, testInfo) => {
  const library = testInfo.outputPath('library.zip')
  writeFileSync(library, unpacked('library.bin'))
  const python = await loadPyodide({ indexURL: PYODIDE, stdLibURL: library })
  python.unpackArchive(new Uint8Array(unpacked('calendar.bin')), 'zip')
  python.mountNodeFS('/repository', path.join(import.meta.dirname, '../..'))
  expect(python.runPython(MISSING).toJs()).toEqual([])
})
