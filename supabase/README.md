# 星嶼資料庫 — Supabase 設定

This folder contains the version-controlled database schema for 星嶼資料庫.

**Status:** the initial migration has been successfully applied to a disposable local Supabase database in GitHub Actions. The expanded suite passed all 72 pgTAP assertions (53 structural checks, 16 role-based behavior checks, and 3 security-function checks), including anonymous-auth favorites and Storage image access. The migration has **not** been applied to a production Supabase project.

## What this migration creates

- Blueprint records with **draft**, **public**, and **private** visibility.
- Blueprint images, categories, tags, and many-to-many blueprint/tag links.
- Shared furniture records and blueprint furniture quantities.
- Furniture categories aligned with the source catalogue's ten top-level groups: seating, tables & cabinets, bedroom & bathroom, lighting, appliances, decorative objects, wall and flooring, plants, outdoor, and other. The older storage category is merged into tables & cabinets.
- Per-user favorites (including Supabase anonymous-auth users).
- Admin roles, MFA-gated admin authorization, and automatic admin mutation logs.
- A private **catalog-images** Storage bucket for blueprint images, with public-blueprint image access through signed URLs.

There is intentionally no projects / project_items feature and no public furniture catalogue.

## Important security design

- Public visitors can read public blueprints without signing in.
- Favorites require an Auth user. The app should create an anonymous Auth session before the first favorite action.
- Anonymous users have an authenticated JWT and a user ID. Their favorites are therefore protected by auth.uid().
- Admin authorization is stored in public.user_roles, not user-editable user metadata.
- Admin reads and writes require both an assigned admin role and JWT assurance level aal2.
- The user_roles table has no client grants. Assign the first admin manually in the SQL Editor after the admin account has been created.
- The Storage bucket is private. The app creates short-lived signed URLs for images attached to public blueprints; draft/private images are only available to an MFA-authenticated admin.
- Never put a Supabase service-role/secret key in index.html, GitHub Pages, or any browser code.

## Migration workflow

Use Supabase CLI migrations so test and production environments can be kept in sync. This project is strictly limited to free services and a total monthly cost of US$0; do not upgrade plans, enable paid add-ons, or provision billable resources. The repository includes a local CLI configuration and a GitHub Actions workflow that starts a disposable local Supabase stack, applies migrations, and runs structural plus role-based pgTAP checks when Supabase files change on the development branch. Standard GitHub-hosted runners are used; no paid runner or external paid service is configured.

1. Install the Supabase CLI.
2. From the repository root, run `supabase start` if using the local Supabase stack.
3. Apply locally with `supabase db reset`.
4. Run database tests with `supabase test db`. The pgTAP suite checks schema structure and simulates anon, regular authenticated user, admin aal1, and admin aal2 access.
5. Link a Supabase project only after the local migration has been reviewed and tested.
6. Apply migrations to the remote project with `supabase db push --remote`.

Do not make schema edits directly in the remote Table Editor or SQL Editor after adopting migrations. Add a new migration file for each subsequent schema change.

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

## Data notes

- Furniture records preserve the source subcategory, set name, and acquisition method fields for the planned initial catalogue import. Furniture images are intentionally excluded from the initial import; the nullable `image_path` field is reserved for possible future use.
- furniture.unit_price = NULL means price not yet known; 0 means free.
- Currency values are kept separate: coins, footprints, and other.
- Blueprint costs always join the current furniture price, so editing a furniture price updates future cost calculations without storing price history.
- A furniture record referenced by a blueprint cannot be deleted because of the foreign key; set is_active = false instead.
- A category referenced by a blueprint or furniture record cannot be deleted until the records are reassigned.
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
- Complete browser-side signed-URL refresh, image cleanup/retry, and UI error-state handling.
- Implement the safe existing-account favorite merge described above.
- Confirm the free-plan limits and a genuinely zero-cost backup destination before deciding how backups will be handled. Do not enable paid backups or upgrades.

## Furniture catalogue CSV import

The admin furniture screen accepts a CSV file with these columns:

`name,category,subcategory,set_name,acquisition_method,buy_price,currency`

- `name` and `category` are required. Use the source catalogue's top-level group in `category` (Seating, Tables & cabinets, Bedroom & bathroom, Lighting, Appliances, Decorative Objects, Wall and Flooring, Plants, Outdoor, Other). The admin preview maps these source labels to the corresponding Traditional Chinese category; `subcategory` preserves the source's more specific item type.
- Blank `buy_price` means unknown; `0` means free. Negative or non-numeric prices are rejected.
- `currency` accepts `coins`, `footprints`, or `other`; unrecognized or blank values are treated as `other`.
- Existing names are matched case-insensitively and skipped by default. Duplicate names within the same file are also skipped. The import never overwrites an existing furniture record.
- The preview reports rows that are ready and rows that must be skipped or corrected. Only ready rows are sent to the database, in batches of 50. If a batch fails, that batch is reported as failed and other batches can still succeed.
- Furniture codes are generated by the database trigger; do not include codes or IDs in the CSV.
- The importer does not upload furniture images. The `image_path` field remains empty for the initial catalogue.

Download the CSV template from the admin furniture screen. Review the category mapping and preview carefully before confirming import. The importer only runs after an authenticated admin has passed MFA.

Furniture catalogue provenance and image/license exclusions are documented in [DATA_ATTRIBUTION.md](./DATA_ATTRIBUTION.md). The 1,106-row initial catalogue has not yet been created or imported: the upstream `planet_wiki` repository currently has no detected license, its JSON contains 1,132 mixed records, and it does not include buying prices. Do not bulk-copy that dataset unless permission or suitable licensing is confirmed.
