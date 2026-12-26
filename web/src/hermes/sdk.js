// What Hermes gives to a plugin. `import *` takes the module as a whole: a name that this Hermes does not have is
// then only `undefined`. With `import { name }` the page would not start.
import * as sdk from '@hermes/plugin-sdk'

export const { host, KANBAN_CARD_AREAS, KEYBINDS_AREA, PALETTE_AREA, ROUTES_AREA, SIDEBAR_NAV_AREA } = sdk
