# 星嶼資料庫 — Supabase 方案與備份規劃

Research date: 2026-12-26. Supabase quotas and prices can change; re-check the official pricing page before choosing a production plan.

## Current plan comparison relevant to this project

| Item | Free | Pro | Team |
|---|---:|---:|---:|
| Starting price | USD $0/month | USD $25/month | USD $599/month |
| Database included | 500 MB/project | 8 GB/project | 8 GB/project |
| File storage included | 1 GB | 100 GB | 100 GB |
| Egress included | 5 GB uncached + 5 GB cached | 250 GB uncached + 250 GB cached | 250 GB uncached + 250 GB cached |
| Monthly active users | 50,000 | 100,000 | 100,000 |
| Automatic daily database backups | No | Yes, 7 days | Yes, 14 days |
| Paused for inactivity | Can pause after 1 week of low activity | No | No |
| Anonymous sign-ins | Included | Included | Included |
| Basic MFA | Included | Included | Included |

Enterprise daily backups can be retained for up to 30 days. Point-in-Time Recovery is a separate paid add-on, not included in the standard Free or Pro plan.

## 對星嶼資料庫的影響

- Free is suitable for initial development and a small trial. Its 500 MB database and 1 GB file storage should be ample to start. The initial version will store blueprint images only; furniture images are excluded. Blueprint images should be compressed before upload and usage monitored.
- Free does not provide automatic backups and a quiet project may pause after a week. It should not be treated as the final production backup solution.
- Pro is a more practical production starting point if the site becomes regularly used: it avoids inactivity pausing and increases storage substantially. Its built-in daily backups only retain 7 days, however.
- The requested backup policy (daily copies for 30 days, monthly copies, plus separately retained manual backups) is not met by the standard Pro backup retention. Team also provides only 14 days. Enterprise offers 30 days, but is likely excessive for this project.
- The practical approach is to keep Supabase's built-in backups where available and add independent scheduled off-site backups. These must include both the database export and the actual Storage image files.
- Supabase database backups do not include the binary objects stored through the Storage API. A database restore alone therefore cannot restore images that were deleted after the backup.
- Free projects can be manually exported with Supabase CLI. The backup files should be stored outside the Supabase project, with private access and a retention policy.

## Recommended staged approach

1. Use a separate disposable/local Supabase environment while developing and testing migrations.
2. Start with a Free project only for non-critical testing if needed.
3. Before public production use, choose a production plan after estimating compressed image size and monthly image traffic.
4. Implement an independent backup job that exports the database and copies the Storage bucket to a separate private cloud location.
5. Retain daily backups for 30 days, monthly snapshots, and manually triggered snapshots according to the agreed policy.
6. Test restoring both database records and image objects before relying on the backup process.

## Official references

- [Supabase pricing](https://supabase.com/pricing)
- [Database backups](https://supabase.com/docs/guides/platform/backups)
- [Free plan backup FAQ](https://supabase.com/kb/faqs/platform/free-plan-backups)
- [Supabase billing and quotas](https://supabase.com/docs/guides/platform/billing-on-supabase)
- [Storage bandwidth and egress](https://supabase.com/docs/guides/storage/serving/bandwidth)
