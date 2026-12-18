// Draft: have a lawyer review it before promoting the app to the public.
// When it changes materially, update POLICY_VERSION in sync/types.ts.
export const PRIVACY_POLICY = [
  { title: 'Without an account', text: 'Your entries stay in this browser on this device. They are not sent to us, so we cannot see or restore them.' },
  { title: 'With an account', text: 'If you create an account, we store your email address, the date you agreed to this policy, and your journal: weight, food, drink, sleep and note entries, tags and settings. We use them only to sign you in, sync your devices and keep your journal available. Some of this may be considered health data.' },
  { title: 'Where it is stored', text: 'Account data is stored by our database provider, Supabase, on servers in the United States. The site is hosted on GitHub Pages. These providers may process technical data such as IP addresses.' },
  { title: 'Who can see it', text: 'Other users cannot see your entries. Data is encrypted in transit but not end-to-end encrypted, so the app operator technically has access to the database. We do not sell your data, show ads, or use analytics or trackers.' },
  { title: 'Your choices', text: 'You can export your journal in Settings at any time. “Delete account” permanently deletes your account and cloud journal, and withdraws your consent. Other devices where you were signed in may keep their local copy until you clear it there.' },
  { title: 'Age', text: 'Accounts are only for people aged 18 or older.' },
  { title: 'Not medical advice', text: 'PesaDrama is a personal journal, not a medical tool or a source of medical advice.' },
  { title: 'Contact', text: 'Questions about privacy: github.com/masloholst/Pesadrama/issues. This page is public, so please do not post personal or health information there.' },
]
