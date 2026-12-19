const REVEAL_KEY = 'pesadrama-account'

/**
 * Cloud sync is private: everyone else uses the app without an account, on one device.
 * The sign-in form is revealed by opening the site with #account or by tapping the version
 * in Settings five times. This only hides the form; access is enforced by the server.
 */
export function isAccountRevealed() {
  if (window.location.hash === '#account') revealAccount()
  return localStorage.getItem(REVEAL_KEY) === '1'
}

export const revealAccount = () => localStorage.setItem(REVEAL_KEY, '1')
