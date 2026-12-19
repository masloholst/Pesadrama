import { AuthFailure, type SyncBackend } from './types'

/** One-button entry: signs in, or creates the account when there is none yet. */
export async function signInOrCreate(backend: Pick<SyncBackend, 'signIn' | 'signUp'>, email: string, password: string): Promise<'signedIn' | 'confirm'> {
  try {
    await backend.signIn(email, password)
    return 'signedIn'
  } catch (failure) {
    if (!(failure instanceof AuthFailure) || failure.reason !== 'wrongPassword') throw failure
    try {
      return await backend.signUp(email, password)
    } catch (signUpFailure) {
      // The account exists or cannot be created, so the password was simply wrong.
      if (signUpFailure instanceof AuthFailure && ['accountExists', 'registrationClosed'].includes(signUpFailure.reason)) throw failure
      throw signUpFailure
    }
  }
}
