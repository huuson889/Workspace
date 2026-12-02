# Supabase sync data contract

Current722: persist the verified Google-linked Supabase account plus a private Drive candidate first, close the popup and show the profile/success. Prepare Drive separately using the same verified Edge; errors stay in Sync and do not sign the account out. Pending credentials recover through Drive access/status after worker restart; no background consent popup. Optional Google photo loads separately with a bounded host-restricted request. Explicit reconnect still verifies Drive before returning. Server validation/deployment sources are unchanged; no SQL/secrets/redeploy needed.

Since720: [Encrypted Drive connection deployment](DRIVE_CONNECTION.md) uses a service-only token vault and Edge Function. After admin confirmation of SQL/secrets/Edge deployment and JWT gate OFF, the source activation flag is ON. Actual Google/hosted acceptance remains pending; the agent did not change the cloud project. This is separate from the learning-data SQL contract below. Successful interactive login still enables Auto+originals714 via existing guarded setup.

Existing707 mode: Google sign-in uses Supabase PKCE, requests identity + private Drive appData + offline access, and saves verified Supabase/Google credentials separately in extension-only KeepitAuth IDB. Drive library data goes directly to Google, not the SQL contract below. Provider refresh tokens, when supplied, remain background-only; a same-project authenticated stateless Edge Function is provided but **not deployed by the agent**. See [Drive refresh deployment](DRIVE_REFRESH.md). It needs the matching Google web-client ID/secret set on the server, never in the extension. Supabase session refresh alone does not refresh Google. Missing deployment/offline grant or revoked access still needs reconnect. Auth does not itself bind/upload the library; Dashboard714 starts guarded Auto+originals setup after successful interactive sign-in. Email/password, remote profile/account mutation remain unavailable. Do not run the SQL below to enable sign-in/Drive: it is a future service contract.

Build666 derives the redirect from `browser.identity.getRedirectURL()` and requires exact equality with `https://${browser.runtime.id}.chromiumapp.org/` plus a valid Chromium ID. A new installation ID no longer needs a source-code edit, but its exact URL must be registered in Supabase Redirect URLs. Foreign host/path/query/fragment/credentials/port redirects are rejected before OAuth opens. Firefox authentication remains blocked pending separate redirect/disclosure review. Do not disable PKCE or callback checks. No real browser sign-in has been accepted solely from mocked tests.

Build667 adds a public manifest.key to pin unpacked Chromium test ID `llccaghalhdccagffjggkjjfghjcphbm`. Allow `https://llccaghalhdccagffjggkjjfghjcphbm.chromiumapp.org/` once for this test line. Existing666 user confirmed Google login and persistence after Dashboard reload; switching IDs creates a separate extension origin, not a data/session migration. Keep the old extension and backups until verified. Store publication later may have another key/ID; align with the store public key and plan that transition.

Build668 keeps the same key/redirect/PKCE exchange and Supabase configuration; no separate website. It opens `windows.create` (520×680) before network, navigates the created tab to authorize, and consumes only that tab’s top-frame callback using webNavigation/tab events. Close/cancel/timeout/logout clean up. Browser-managed identity-flow UI is no longer used. Real browser popup/callback behavior remains to be verified; existing666 user login is not evidence that668 is accepted.

## Compact cloud shape

- Store each page once in `public.pages`, unique by `(user_id, url)`. This avoids repeating URL, hostname, title, and thumbnail for every highlight on that page.
- Store each highlight/note in `public.annotations`, keeping its existing UUID as the row ID and referencing the page with `page_id`.
- Keep tags as `text[]`, review state as `jsonb`, and timestamps as UTC values. Do not upload extension-only presentation state.
- Preserve deletions as `deleted_at` tombstones until the server confirms the change, so offline deletions can sync later.

The SQL setup, including owner-only row-level security policies and query indexes, is in `supabase-schema.sql`.

## Sync batching

1. Upsert changed pages first, in batches of 250, and build a local URL-to-page-ID map.
2. Upsert annotation rows in batches of 250, preserving their UUIDs.
3. Pull changes in stable `(updated_at, id)` order and store the last acknowledged cursor locally.
4. Clear a tombstone or dirty marker only after Supabase confirms the batch. Retry with the same IDs so an interrupted request is safe to repeat.

Use the Supabase publishable/anon key in the client only with authenticated sessions and the supplied RLS policies. Never place a service-role key in the extension.
