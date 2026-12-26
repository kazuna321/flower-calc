# 星嶼資料庫 — Supabase 設定

This folder contains the version-controlled database schema for 星嶼資料庫.

**Status:** the initial migration has been successfully applied to a disposable local Supabase database in GitHub Actions. The test suite currently defines 91 pgTAP assertions (62 structural checks and 29 role-based behavior checks), including Auth users, identities, MFA-factor schema presence, the favorites-to-Auth foreign key, anonymous-auth favorites, tag cleanup, hidden-blueprint favorite cleanup, and Storage image access. These are local schema/readiness checks, not a cross-project Auth restore drill. Check the latest GitHub Actions run before treating a particular commit as fully verified. The migration has **not** been applied to a production Supabase project.

## What this migration creates

- Blueprint records with **draft**, **public**, and **private** visibility.
- Blueprint images, categories, tags, and many-to-many blueprint/tag links.
- Per-user favorites (including Supabase anonymous-auth users).
- Admin roles, MFA-gated admin authorization, and automatic admin mutation logs.
- A private **catalog-images** Storage bucket for blueprint images, with public-blueprint image access through signed URLs.

The current browser app focuses on the blueprint catalogue and flower hybridization tool. Furniture catalogue and cost-calculation UI are paused. The furniture-related schema and migrations remain in place but are not exposed in the app; no furniture catalogue has been imported. There is intentionally no projects / project_items feature or public furniture catalogue.

## Important security design

- Public visitors can read public blueprints without signing in.
- Favorites require an Auth user. The app should create an anonymous Auth session before the first favorite action.
- Anonymous users have an authenticated JWT and a user ID. Their favorites are therefore protected by auth.uid().
- Admin authorization is stored in public.user_roles, not user-editable user metadata.
- Admin reads and writes require both an assigned admin role and JWT assurance level aal2.
- The user_roles table has no client grants. Assign the first admin manually in the SQL Editor after the admin account has been created.
- The Storage bucket is private. The app creates short-lived signed URLs for images attached to public blueprints; draft/private images are only available to an MFA-authenticated admin.
- Never put a Supabase service-role/secret key in index.html, GitHub Pages, or any browser code.
- Account deletion is performed by the `delete-account` Edge Function. It validates the caller's bearer token, derives the target user ID from that token, refuses self-deletion of any account currently assigned the admin role, and uses the service-role key only inside the Edge Function runtime. The browser cannot submit an arbitrary target user ID.
- Deleting an ordinary account removes only that Auth user; the foreign key on `favorites.user_id` cascades to that user's favorites. Admin accounts must first have admin responsibility safely transferred before deletion.

## Migration workflow

Use Supabase CLI migrations so test and production environments can be kept in sync. This project is strictly limited to free services and a total monthly cost of US$0; do not upgrade plans, enable paid add-ons, or provision billable resources. The repository includes a local CLI configuration and a GitHub Actions workflow that starts a disposable local Supabase stack, applies migrations, and runs structural plus role-based pgTAP checks when Supabase files change on the development branch. Standard GitHub-hosted runners are used; no paid runner or external paid service is configured.

1. Install the Supabase CLI.
2. From the repository root, run `supabase start` if using the local Supabase stack.
3. Apply locally with `supabase db reset`.
4. Run database tests with `supabase test db`. The pgTAP suite checks schema structure and simulates anon, regular authenticated user, admin aal1, and admin aal2 access.
5. Link a Supabase project only after the local migration has been reviewed and tested.
6. Apply migrations to the remote project with `supabase db push --remote`.

Do not make schema edits directly in the remote Table Editor or SQL Editor after adopting migrations. Add a new migration file for each subsequent schema change.

## Backup procedure

See [BACKUP_GUIDE.md](./BACKUP_GUIDE.md) for the free, manual database and Storage image backup steps. The CLI schema dump does not recreate Supabase-managed Auth/Storage schema definitions, while the data dump can include Auth records (including password hashes, MFA factor secrets, and active refresh tokens) and Storage metadata; Storage image binaries are copied separately. Cross-project Auth/MFA restore and the complete disaster-recovery procedure have not yet been tested for this project, so do not treat them as a verified restore guarantee.

## First admin account

1. Create the administrator's account through Supabase Auth.
2. Complete MFA enrollment and verify a TOTP factor.
3. In the Supabase SQL Editor, find the administrator's Auth user UUID.
4. Run the following statement, replacing the placeholder with that UUID:

```sql
insert into public.user_roles (user_id, role)
values ('REPLACE-WITH-ADMIN-AUTH-USER-UUID', 'admin')
on conflict (user_id) do update set role = excluded.role;
```

The browser app must complete an MFA challenge so its access token has aal2 before showing or using admin functions. The database enforces this independently of the UI.

## Anonymous user upgrade and existing accounts

- When a user adds a new email identity to their current anonymous session, link it to that same user so the UUID and favorites remain.
- If the email already belongs to an existing account, do not attempt to link it as if it were new. Supabase replaces the anonymous session when the existing account signs in. The app must first read the anonymous user's own favorites, then sign in, then insert those blueprint IDs under the signed-in account. Define and present a duplicate-favorite rule (keep existing favorites and add missing ones) before implementing that flow.
- Never expose another user's anonymous rows through a broad RLS policy or a client-callable function that accepts an arbitrary source user ID.

## Account deletion

The account panel offers a two-step confirmation before calling the `delete-account` Edge Function. The function accepts only a POST request from the site's configured origin, validates the current access token with Supabase Auth, and obtains the deletion target exclusively from the verified user object. It checks the protected `user_roles` table and blocks deletion of any account currently assigned the admin role. For an ordinary user, Auth deletion cascades to that user's favorites through the existing foreign key. The browser then clears only a pending favorite-merge record belonging to that same user and signs out locally.

The function expects the standard Supabase Edge Function runtime secrets (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`). The service-role secret is read only in the server runtime and must never be copied into repository files, GitHub Pages, or browser configuration. No hosted function has been deployed by this change.

## Data notes

- Furniture records preserve the source subcategory, set name, and acquisition method fields for the planned initial catalogue import. Furniture images are intentionally excluded from the initial import; the nullable `image_path` field is reserved for possible future use.
- Furniture and blueprint-furniture tables are retained as deferred schema only; the current app does not display or edit them.
- A category referenced by a blueprint cannot be deleted until the records are reassigned.
- Deleting a tag removes its blueprint/tag links.
- Changing a blueprint from public to private or draft automatically removes its favorites.
- blueprint_code is stored but is not intended to be searched.
- Initial image uploads are for blueprint images only; furniture images are not uploaded or imported. The optional furniture `image_path` field remains unused for now.
- Blueprint images should be resized and compressed in the browser before upload (recommended maximum long edge: 1600 px; prefer WebP at roughly 80–85% quality when transparency is not needed). The Storage bucket accepts JPEG, PNG, and WebP up to 10 MiB per file as a final safety limit.

## Still required before production

- Review the migration and keep the disposable local Supabase CI tests passing.
- Continue adding edge-case tests as browser integration is implemented.
- Keep the production project on Supabase Free only; use manual CLI database exports and separate image-file copies for backups unless a genuinely free and secure automated destination is verified.
- Confirm Supabase project settings, email/password and anonymous sign-in settings, MFA enrollment, redirect URLs, and rate limits.
- After a free Supabase project is deliberately connected, deploy the `delete-account` Edge Function with `supabase functions deploy delete-account`. The gateway JWT check is explicitly enabled; the function also validates the token itself. Its runtime uses Supabase-provided server-side environment secrets and no secret is committed to Git.
- Complete browser-side signed-URL refresh, image cleanup/retry, and UI error-state handling.
- After a cloud project is configured, run browser-level integration checks for the existing-account favorite merge and the new account-deletion flow.
- Confirm the free-plan limits and a genuinely zero-cost backup destination before deciding how backups will be handled. Do not enable paid backups or upgrades.

Furniture catalogue provenance and image/license exclusions remain documented in [DATA_ATTRIBUTION.md](./DATA_ATTRIBUTION.md). The planned initial catalogue has not been imported. Furniture and cost features are paused while data-source permissions are considered.
