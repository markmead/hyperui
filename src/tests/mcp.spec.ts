import { test, expect } from './fixtures'

const rpc = (method: string, params?: unknown) => ({
  data: { jsonrpc: '2.0', id: 1, method, params },
})

test.describe('MCP server', { tag: '@no-browser' }, () => {
  test('lists its tools', async ({ request }) => {
    const response = await request.post('/mcp', rpc('tools/list'))
    const { result } = await response.json()

    expect(result.tools.map((tool: { name: string }) => tool.name)).toEqual([
      'list_categories',
      'search_components',
      'get_component',
    ])
  })

  test('searches and fetches a component', async ({ request }) => {
    const search = await request.post(
      '/mcp',
      rpc('tools/call', { name: 'search_components', arguments: { query: 'pricing' } }),
    )

    expect((await search.json()).result.content[0].text).toContain('marketing/pricing')

    const get = await request.post(
      '/mcp',
      rpc('tools/call', {
        name: 'get_component',
        arguments: { category: 'marketing', slug: 'pricing', variant: 1 },
      }),
    )

    const text = (await get.json()).result.content[0].text

    expect(text).toContain('```html')
    expect(text).toContain('@tailwindcss/browser@4')

    // Page links are canonical, so they end in a slash and skip a redirect.
    expect(text).toContain('(https://hyperui.dev/components/marketing/pricing/)')
  })

  test('lists each category with its canonical link', async ({ request }) => {
    const response = await request.post('/mcp', rpc('tools/call', { name: 'list_categories' }))
    const lines = (await response.json()).result.content[0].text.split('\n')

    expect(lines).toEqual(
      ['application', 'marketing', 'templates'].map((category) =>
        expect.stringMatching(
          new RegExp(
            `^- ${category}: \\d+ groups \\(https://hyperui\\.dev/components/${category}/\\)$`,
          ),
        ),
      ),
    )
  })

  test('finds components from a whole phrase, and by a common synonym', async ({ request }) => {
    const search = async (query: string) => {
      const response = await request.post(
        '/mcp',
        rpc('tools/call', { name: 'search_components', arguments: { query } }),
      )

      return (await response.json()).result.content[0].text as string
    }

    expect(await search('responsive pricing table with a yearly switch')).toContain(
      'marketing/pricing',
    )
    expect((await search('navbar')).split('\n')[0]).toContain('marketing/headers')
  })

  test('answers notifications with 202, bad JSON with 400 and GET with 405', async ({
    request,
  }) => {
    const notification = await request.post('/mcp', {
      data: { jsonrpc: '2.0', method: 'notifications/initialized' },
    })

    expect(notification.status()).toBe(202)
    expect((await request.post('/mcp', { data: '{nope' })).status()).toBe(400)
    expect((await request.get('/mcp')).status()).toBe(405)
  })

  test('returns an error for an unknown tool', async ({ request }) => {
    const response = await request.post('/mcp', rpc('tools/call', { name: 'nope' }))

    expect((await response.json()).error.code).toBe(-32602)
  })

  test('answers batches and unusual requests while counting them', async ({ request }) => {
    const batch = await request.post('/mcp', {
      headers: { 'User-Agent': 'Cursor/1.0' },
      data: [
        { jsonrpc: '2.0', id: 1, method: 'tools/list' },
        { jsonrpc: '2.0', id: 2, method: 'made/up' },
        {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'get_component', arguments: { category: 'x', slug: 'y' } },
        },
        null,
      ],
    })

    expect(batch.status()).toBe(200)

    const replies = await batch.json()

    expect(replies).toHaveLength(3)
    expect(replies[1].error.code).toBe(-32601)
    expect(replies[2].result.isError).toBe(true)
  })

  test('refuses a batch big enough to exhaust the Worker', async ({ request }) => {
    const batch = await request.post('/mcp', {
      data: Array.from({ length: 11 }, (_, id) => ({ jsonrpc: '2.0', id, method: 'ping' })),
    })

    expect(batch.status()).toBe(400)
    expect((await batch.json()).error.code).toBe(-32600)
  })
})
