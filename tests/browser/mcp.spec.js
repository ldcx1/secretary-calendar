// The way in for an AI, with the client of the MCP project (modelcontextprotocol.io) and not with one of our own.
// It speaks the version of 2026 ("pin"), the older ones ("legacy", what it does when nobody says more), or looks first.
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { expect, test, TODAY } from './fixtures.js'
import { clockOf, PLUGIN, PYTHON } from './server.js'

const MODES = { pin: { pin: '2026-07-28' }, legacy: 'legacy', auto: 'auto' }
const VERSION = { pin: '2026-07-28', legacy: '2025-11-25', auto: '2026-07-28' }
const WALK = {
  title: 'A walk',
  changes: [{ do: 'add', item: { title: 'Walk', start: `${TODAY}T21:00`, minutes: 30 } }],
}

const overStdio = (server, right) =>
  new StdioClientTransport({
    command: PYTHON,
    args: ['-m', 'core.mcp', '--data', server.folder, '--name', 'Desktop', '--right', right],
    cwd: PLUGIN,
    env: clockOf(server.options),
  })

const overHttp = async (server, right) => {
  const { key } = await server.api('POST', '/keys', { name: 'Desktop', right })
  const headers = { Authorization: `Bearer ${key}` }
  return new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`), { requestInit: { headers } })
}

const connect = async (transport, mode) => {
  const client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode: MODES[mode] } })
  await client.connect(await transport)
  return client
}

const ask = async (client, name, args) => {
  const { content, isError } = await client.callTool({ name, arguments: args })
  return { isError: !!isError, ...JSON.parse(content[0].text) }
}

test.describe('an AI over MCP', () => {
  for (const [way, transport] of Object.entries({ stdio: overStdio, http: overHttp })) {
    for (const mode of Object.keys(MODES)) {
      test(`${way}, ${mode}: it reads the week and proposes a walk`, async ({ server }) => {
        const client = await connect(transport(server, 'propose'), mode)
        expect(client.getNegotiatedProtocolVersion()).toBe(VERSION[mode])
        expect(client.getInstructions()).toContain('never orders for you')
        const { tools } = await client.listTools()
        expect(tools.map(tool => tool.name)).toEqual([
          'calendar_show',
          'calendar_tasks',
          'calendar_task',
          'calendar_plan',
          'calendar_change',
          'calendar_proposals',
        ])

        const { days } = await ask(client, 'calendar_show', { from: '2026-12-21', to: '2026-12-27' })
        expect(Object.keys(days)).toHaveLength(7)
        const { isError, state } = await ask(client, 'calendar_change', WALK)
        expect(isError).toBe(false)
        expect(state).toContain('waits for a yes')
        expect(await server.blocks('Walk')).toEqual([])
        const { proposals } = await server.api('GET', '/proposals')
        expect(proposals[0]).toMatchObject({ title: 'A walk', by: way === 'http' ? 'key:Desktop' : 'agent:Desktop' })
        const mine = await ask(client, 'calendar_proposals', {})
        expect(mine.proposals).toMatchObject([{ id: proposals[0].id, state: 'open' }])
        await client.close()
      })
    }

    test(`${way}: with "read" it cannot propose`, async ({ server }) => {
      const client = await connect(transport(server, 'read'), 'pin')
      expect((await client.listTools()).tools).toHaveLength(3)
      const { isError, error } = await ask(client, 'calendar_change', WALK)
      expect(isError).toBe(true)
      expect(error).toContain('needs the right "propose"')
      expect((await server.api('GET', '/proposals')).proposals).toEqual([])
      await client.close()
    })
  }

  test('http: a wrong key does not come in', async ({ server }) => {
    const headers = { Authorization: 'Bearer cal_wrong' }
    const transport = new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`), { requestInit: { headers } })
    await expect(connect(transport, 'pin')).rejects.toThrow()
  })
})
