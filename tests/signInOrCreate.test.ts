import { expect, it } from 'vitest'
import { signInOrCreate } from '../src/sync/signInOrCreate'
import { AuthFailure, type AuthFailureReason } from '../src/sync/types'

const fail = (reason: AuthFailureReason) => async () => { throw new AuthFailure(reason, reason) }
const ok = async () => undefined

it('signs in, creates a missing account, and reports a wrong password', async () => {
  expect(await signInOrCreate({ signIn: ok, signUp: fail('accountExists') }, 'a', 'b')).toBe('signedIn')
  expect(await signInOrCreate({ signIn: fail('wrongPassword'), signUp: async () => 'confirm' }, 'a', 'b')).toBe('confirm')
  for (const reason of ['accountExists', 'registrationClosed'] as const) {
    await expect(signInOrCreate({ signIn: fail('wrongPassword'), signUp: fail(reason) }, 'a', 'b')).rejects.toMatchObject({ reason: 'wrongPassword' })
  }
  await expect(signInOrCreate({ signIn: fail('notConfirmed'), signUp: async () => 'confirm' }, 'a', 'b')).rejects.toMatchObject({ reason: 'notConfirmed' })
})
