// Starts the open-call search again for one day, when the owner presses Replace in Flow.
// Secrets: ROUTINE_FIRE_URL and ROUTINE_FIRE_TOKEN (the API trigger of the scheduled search), OWNER_ID.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return reply(405, { error: 'POST only' })

  const user = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
    headers: { Authorization: request.headers.get('Authorization') ?? '', apikey: Deno.env.get('SUPABASE_ANON_KEY') ?? '' },
  })
  const { id } = user.ok ? await user.json() : { id: null }
  if (!id || id !== Deno.env.get('OWNER_ID')) return reply(403, { error: 'Only the owner can do this' })

  const { date } = await request.json().catch(() => ({}))
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return reply(400, { error: 'A date is needed' })

  const fired = await fetch(Deno.env.get('ROUTINE_FIRE_URL') ?? '', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${Deno.env.get('ROUTINE_FIRE_TOKEN') ?? ''}`,
      'anthropic-beta': 'experimental-cc-routine-2026-04-01',
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text: `replace ${date}` }),
  }).catch(() => null)
  if (!fired?.ok) return reply(502, { error: `The search did not start (${fired?.status ?? 'no answer'})` })
  return reply(200, { ok: true })
})
