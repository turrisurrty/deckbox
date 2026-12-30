# DeckBox

Desktop Python deck: Tauri v2 + React/TypeScript, Python via Pyodide (WebAssembly), Supabase backend.

## 1. Supabase
1. Create a project at supabase.com.
2. SQL editor: run `supabase/migrations/0001_deckbox.sql` once.
3. Authentication: enable Email sign-in. Email confirmation is recommended.
4. Realtime settings: turn off "Allow public access" (DeckBox uses a private presence channel).
5. Copy `.env.example` to `.env` and fill in the project URL and anon/publishable key.
   Never put the `service_role` / secret key in this app.

## 2. Build the Windows installer
On Windows, install Node.js 22, Rust (rustup, MSVC toolchain), Microsoft C++ Build Tools
("Desktop development with C++") and WebView2 (preinstalled on Windows 11). Then:

    npm ci
    npm run tauri dev       # run locally
    npm run tauri build     # installer

Output: `src-tauri\target\release\bundle\nsis\DeckBox_1.0.0_x64-setup.exe`

No local toolchain: push this folder to a GitHub repository, add the repository secrets
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, run Actions > "Build Windows installer",
and download the artifact. The installer is unsigned, so SmartScreen will warn.

If you use a custom Supabase domain or self-hosting, change `connect-src` in `src-tauri/tauri.conf.json`.

## 3. Create the owner
Sign up in the app, edit the email in `supabase/set_owner.sql`, run it in the SQL editor.
The app has no button or API that grants the owner role. To move ownership, first set the old
owner's role to `user` in the SQL editor.

## Roles
| | User | Admin | Owner |
|---|---|---|---|
| Run and save own code | yes | yes | yes |
| View and delete others' snippets | | yes (not delete the owner's) | yes |
| Block/remove users, end sessions | | plain users | everyone but self |
| Grant/revoke admin | | | yes |
| Live user count and activity feed | | | yes |

## Security notes
- Permissions are enforced by Postgres (RLS, column grants, security-definer RPCs), not by the UI.
- Python runs in a throwaway Web Worker with an in-memory filesystem, an empty `js` namespace,
  network/storage APIs removed and JavaScript evaluation disabled. 15 s time limit.
  No pip packages, `input()` or networking. This hardening has not been audited.
- Moderation reaches a running client within about 10 seconds.
- Owner powers work only in the newest owner sign-in. Software cannot stop someone from
  giving away a password, so use a strong unique one.
- The run log is reported by the client: a modified client could run code without logging it.
  Saved snippets, moderation and account events are logged by the database itself.
- A blocked or removed person could register again with another email. Disable public
  sign-ups in Supabase if you need a closed group.
- Tell your users their code is recorded (the sign-in screen does), and prune `activity_log`
  periodically.
