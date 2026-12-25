# 星嶼資料庫 — 免費方案與備份規劃

Research date: 2026-12-26. 本專案的費用上限是 **每月 NT$0 / US$0**。不得升級 Supabase 付費方案、啟用付費附加功能、增加付費資源，或關閉任何會防止額外扣款的費用保護設定。若免費額度不足，必須先停止相關功能並向管理員說明，不可自動產生費用。

## 唯一允許使用的雲端方案：Supabase Free

依 Supabase 官方方案說明，目前 Free 方案包含：

| 項目 | Free 方案額度／限制 |
|---|---:|
| 月費 | US$0 |
| 可啟用的 Free 專案 | 最多 2 個 |
| 資料庫 | 每專案 500 MB |
| Storage | 1 GB |
| Egress | 5 GB；另有 5 GB cached egress |
| 每月活躍使用者（MAU） | 50,000 |
| Anonymous Sign-ins | 包含 |
| Basic MFA | 包含 |
| 自動每日資料庫備份 | 不包含 |
| 長時間低活動 | 專案可能在 1 週後暫停 |

本專案只建立一個正式 Supabase Free 專案；CI 測試使用 GitHub Actions 中的一次性本機 Supabase，不建立額外雲端專案。

**禁止項目：**
- 不升級 Pro、Team、Enterprise。
- 不啟用 Point-in-Time Recovery（PITR）或其他付費 add-on。
- 不購買額外資料庫容量、Storage、頻寬、運算資源或自訂網域。
- 不啟用會產生費用的第三方服務。
- 不關閉費用上限或其他帳單保護設定。
- 不把付費方案列為未來預設升級方向。

官方 Free 方案額度可能變動；任何設定前都必須重新核對官方文件，並維持 US$0 的限制。

## 免費方案對專案的影響

- 初期只保存藍圖圖片，家具圖片不匯入；圖片上傳前先壓縮，以控制 1 GB Storage 使用量。
- 500 MB 資料庫容量足以作為小型初期版本的起點，但必須定期監控使用量。
- Free 專案可能因一週低活動而暫停；這是免費方案限制，不能以付費升級解決。
- Free 不提供自動每日資料庫備份。Supabase 官方建議使用 Supabase CLI 手動匯出資料。
- 資料庫匯出不包含 Storage API 儲存的圖片實體檔案；圖片必須另外備份。
- 不宣稱免費方案能提供完整自動化的 30 天異地備份。若找不到可靠、真正免費且容量足夠的儲存位置，先採管理員手動備份，並清楚提示備份日期與缺漏。

## 零費用備份策略（分階段）

### 第一階段：可立即採用的手動備份

1. 管理員需要備份時，使用 Supabase CLI 匯出資料庫。
2. 另外下載 Storage bucket 中的藍圖圖片，不能只備份資料庫 metadata。
3. 將備份檔保存到管理員自行控制的本機位置；建議另存一份到已有的外接硬碟或既有免費雲端空間，但不得為此開通付費服務。
4. 備份檔不得放入公開 GitHub repository，也不得放入網站可公開存取的目錄。
5. 在管理介面記錄備份時間、資料庫匯出是否成功、圖片備份是否完成。
6. 還原前先備份目前資料，並先在本機測試還原流程。

### 第二階段：評估免費自動化（尚未承諾啟用）

可評估使用 GitHub Actions 標準 runner（本 repository 為公開 repository）執行排程匯出。GitHub 官方說明標準 runner 在公開 repository 可免費使用；但備份檔儲存仍有容量與保留期限限制，不能把 Actions artifacts 當作唯一永久備份位置。

在找到安全、足夠、無需付費的異地儲存位置前，不會啟用自動上傳備份。不得將 Supabase service-role key、資料庫密碼或備份內容提交到 repository。若需要 secrets，只能使用 GitHub Actions encrypted secrets，且必須先確認目的地不會產生費用。

### 還原要求

- 只有管理員可執行還原，並需二次確認。
- 還原前先備份目前資料。
- 完整還原包含資料庫與 Storage 圖片。
- 單類別還原必須維護藍圖、家具、分類、Tag、收藏與圖片間的關聯。
- 還原功能未完成前，不提供看似可用的按鈕或假成功訊息。

## 官方參考

- [Supabase pricing](https://supabase.com/pricing)
- [Supabase Free plan backups FAQ](https://supabase.com/kb/faqs/platform/free-plan-backups)
- [Supabase database backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase billing and quotas](https://supabase.com/docs/guides/platform/billing-on-supabase)
- [GitHub Actions billing and usage](https://docs.github.com/en/actions/concepts/billing-and-usage)
