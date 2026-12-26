# 星嶼資料庫 — 手動備份操作指南

本指南只提供 **免費、由管理員手動執行** 的備份方式。專案尚未連接正式 Supabase 雲端資料庫，因此目前不能實際執行遠端備份，也沒有自動排程。所有備份都應保存於管理員控制的本機磁碟或既有、確定免費且私有的儲存位置；不得提交到公開 GitHub repository。

## Auth 使用者資料：可匯出，但必須分清楚用途

Supabase 官方文件確認，可以在不同 Supabase 專案間遷移 auth schema 的資料，包括使用者與密碼雜湊。請特別區分「schema 定義」與「資料列」：`schema.sql` 不會重建 Supabase 管理的 auth/storage schema 定義；但官方 Cloud-to-self-hosted 還原流程明確說明，使用 `supabase db dump --data-only` 產生的 `data.sql` 會包含 auth 與 storage schema 的資料列，包括 `auth.users`、密碼雜湊、MFA factor secrets 及有效 refresh tokens。這兩件事並不矛盾。Storage 圖片等實體物件仍須另外複製。這些匯出檔案高度敏感，必須加密並限制存取。跨專案還原的相容性仍須在隔離環境驗證，尤其官方這份完整操作指南的目標是 self-hosted，不能直接當成 Supabase Cloud-to-Cloud 還原保證。參考官方 [Auth 專案遷移說明](https://supabase.com/kb/troubleshooting/migrating-auth-users-between-projects) 與 [平台專案還原指南](https://supabase.com/docs/guides/self-hosting/restore-from-platform)。

### A. 管理用帳號清冊（不是完整還原備份）

在 Dashboard 的 SQL Editor 分別執行以下查詢，將結果匯出為 CSV，保存於私有備份資料夾：

~~~sql
select * from auth.users;
select * from auth.identities;
~~~

這些 CSV 可能包含電子郵件、電話、使用者 metadata、登入識別資料，以及密碼雜湊欄位。它們是高度敏感資料，必須加密保存、限制存取，絕不可放到 GitHub、網站或聊天訊息中。CSV 清冊只作帳號盤點，不應取代完整資料庫備份，也不包含完整 MFA 因子、refresh token、Auth schema 及專案設定。

### B. Auth 資料匯出與跨專案還原（進階；尚未驗證前不要自行還原）

Supabase 官方 KB 說明可透過 PostgreSQL 備份/還原流程遷移 Auth 資料；官方平台還原指南的 CLI 範例亦顯示，`data.sql` 會包含 Auth 資料（包括密碼雜湊、MFA factor secrets 與有效 refresh tokens），而 Auth schema 的定義由目標 Supabase 環境提供。這不代表任意版本間都能直接匯入，也不代表官方保證所有 Supabase Cloud 專案間的完整還原步驟相同。未來若要把它列為本專案可用的備份程序，必須先在另一個隔離、免費且獲授權的測試環境驗證資料匯出、匯入順序、schema 版本、登入、密碼、身份連結及管理員 TOTP MFA。不得在正式資料庫上試做。

即使 Auth 資料成功移轉，新 Supabase 專案通常會使用不同的 signing key；在標準遷移方式下，舊 token 會失效，使用者需要重新登入。Supabase KB 另說明，只有在刻意且安全地沿用相容的舊 shared signing key（例如 legacy JWT secret 或可支援的 shared secret）時，舊 token 才可能繼續有效；新的非對稱 signing key 私鑰無法匯出重用。本專案不把複製舊 signing key 當成預設備份步驟，也不得將 signing key 或 service-role key 放入備份檔或 Git。Auth provider、redirect URL、郵件設定、API keys、Storage 物件與其他專案設定仍須另外設定。管理員 TOTP MFA 的可復原性必須在隔離測試專案中實際驗證，不可只憑使用者資料 CSV 推定已備份。


### C. Supabase「Restore to a New Project」功能的方案限制

Supabase 目前另有 Beta 版「Restore to a New Project」，官方說明它能複製 Auth 使用者資料與密碼雜湊，也會複製部分資料庫設定；但此功能要求來源專案啟用 physical backups，且明確限定付費方案使用者。**本專案要求完全免費，因此不得採用此功能，也不得為了使用它升級方案或啟用任何付費功能。** 此外，它仍不會複製 Storage 圖片實體檔案、Edge Functions、Auth 設定與 API keys，不能當成完整網站複製。官方說明：https://supabase.com/docs/guides/platform/clone-project

### D. MFA 的復原驗證要求

Supabase 官方平台還原指南指出，CLI 的 `data.sql` 可包含 MFA factor secrets 與有效 refresh tokens；因此 TOTP 因子資料有機會隨 Auth 資料一起備份。但這份文件的示範目標是 self-hosted 環境，不能直接視為本專案未來在 Supabase Cloud 新專案上的端到端保證。仍須在隔離環境實際驗證因子狀態、TOTP challenge/verify、session AAL2、管理員 RLS 與圖片存取權限。在演練通過前，管理員 MFA 仍標示為「待驗證」。正式啟用前，管理員應保留可用的第二個驗證器作為備援，並驗證新環境的 TOTP challenge/verify、AAL2 權限與恢復流程。TOTP 本身可免費使用，但這不代表跨專案 MFA 備份已獲保證。官方文件：https://supabase.com/docs/guides/auth/auth-mfa

### E. Auth 還原演練的驗收清單（尚未執行）

在獲得正式專案與測試專案的明確授權後，才可進行以下演練。不得使用真實使用者資料建立測試副本；應使用專門建立的測試帳號、測試身份及測試收藏。演練必須在隔離的新專案或完全本機的獨立 Supabase 環境進行，不能對正式資料庫執行匯入。

1. 記錄來源端 `auth.users`、`auth.identities`、`auth.mfa_factors` 的筆數，以及測試帳號 UUID；不要把密碼雜湊、TOTP secret、refresh token 或完整資料列貼進紀錄。
2. 使用 Supabase 官方備份/還原指引選擇資料匯出/匯入方式。CLI 的 `data.sql` 可包含 Auth 資料列，但 `schema.sql` 不會重建 Supabase 管理的 Auth schema 定義；目標端必須有相容的 Supabase Auth schema。官方沒有一鍵通用的「只遷移 Auth」腳本；在確認目標 Auth schema 版本、匯入順序及權限之前，不執行資料匯入。
3. 匯入後比對三類資料筆數及測試帳號 UUID；確認原本的 `public.favorites.user_id` 與 `public.user_roles.user_id` 仍指向相同 Auth UUID。
4. 使用專用測試帳號驗證電子郵件/密碼登入。若 signing key 不同，預期舊 session/token 失效，必須重新登入；不得為了保留舊 token 而隨意複製或重用 signing key。
5. 若測試管理員 TOTP 因子有遷移，驗證該因子是否仍列為 verified，並實際完成 challenge/verify，確認 session 升級至 `aal2`，再驗證管理員 RLS 與圖片存取權限。
6. 若 MFA 因子無法正常驗證，使用受控的管理員恢復程序重新註冊 TOTP；不可直接修改 `auth.mfa_factors` 內部欄位來繞過驗證。
7. 測試新註冊使用者流程，確認 Auth 相關 trigger/設定與 email redirect 行為正常；再確認既有使用者的收藏不會遺失或串到其他帳號。
8. 記錄成功/失敗結果、CLI/PostgreSQL 版本、Auth schema 版本與剩餘缺口。只有整套演練通過，才可把對應備份方式標記為「已驗證」。

目前 GitHub Actions 的本機測試已增加四項結構檢查：確認 `auth.users`、`auth.identities`、`auth.mfa_factors` 存在，以及收藏表仍有指向 Auth 使用者的外鍵。這只能證明本機 Supabase 測試環境具備必要結構，**不代表已完成 Auth 匯出/匯入或 MFA 復原演練**。

在這個進階流程完成測試之前，本專案的備份狀態仍應標示為「自建資料表與圖片可備份；Auth 帳號清冊可匯出；完整 Auth/MFA 還原尚未驗證」。

## 一、備份前準備

1. 在可信任的電腦安裝 Docker Desktop 與 Supabase CLI。
2. 從 Supabase Dashboard 的 Connect 區域取得資料庫連線字串，並確認連線目標是正確的正式專案。
3. 建立一個本機私有備份資料夾，例如 star-island-backups/2026-12-26/。
4. 確保資料夾不在 Git repository 內；不要把連線字串、資料庫密碼或備份檔傳到公開位置。
5. 登入 CLI：supabase login。此操作只登入 CLI，不會建立新專案或變更方案。

## 二、匯出資料庫

以下命令使用目前 Supabase CLI 文件中的 --remote=<connection string> 形式。請將連線字串替換成 Dashboard 提供的資料庫連線字串；不要把真實字串貼到聊天、GitHub issue 或程式碼。

在備份資料夾內執行：

~~~bash
supabase db dump --remote="REPLACE_WITH_DATABASE_CONNECTION_STRING" -f roles.sql --role-only
supabase db dump --remote="REPLACE_WITH_DATABASE_CONNECTION_STRING" -f schema.sql
supabase db dump --remote="REPLACE_WITH_DATABASE_CONNECTION_STRING" -f data.sql --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"
~~~

三個檔案的用途：
- roles.sql：資料庫角色匯出。
- schema.sql：自建 schema 的資料表、函式、觸發器、RLS 等定義；Supabase 管理的 auth/storage schema 定義不會由此檔案重建。注意，這不代表 Auth/Storage 的資料列也被排除。
- data.sql：資料列備份；依官方 Cloud-to-self-hosted 還原指南，`--data-only` 匯出會包含 Auth 資料列（例如使用者、密碼雜湊、MFA factor secrets、有效 refresh tokens）及 Storage metadata。Storage 圖片實體檔案仍須依下一節另行複製。CLI 文件中提到排除 managed schemas，應與 schema 定義匯出區分；官方還原指南明確指出 data dump 包含 auth/storage 資料列。

**重要安全提醒：** `data.sql` 可能包含密碼雜湊、MFA 秘密與有效 refresh tokens，應視同登入憑證保護。只保存於管理員控制、加密且限制存取的位置；不得上傳 GitHub、雲端公開資料夾或傳送到聊天。還原驗證完成後，依你的保留政策安全刪除不再需要的臨時副本。

請勿將這三個檔案視為已經完成跨專案還原驗證。匯出後檢查三個檔案都存在且不是空檔，記錄執行日期、專案識別碼與 CLI 版本。不要把密碼寫進備份紀錄。官方參考：[平台專案還原指南](https://supabase.com/docs/guides/self-hosting/restore-from-platform)。

## 三、備份藍圖圖片

本專案的私有圖片 bucket 名稱為 catalog-images。使用 CLI 的 Storage copy 功能將整個 bucket 複製到備份資料夾：

~~~bash
supabase storage cp --experimental --remote=REPLACE_WITH_PROJECT_REF -r ss:///catalog-images ./storage/catalog-images
~~~

先確認目的地資料夾存在。若 CLI 版本的參數有變，先執行 supabase storage cp --help，不要自行猜測或改用會刪除遠端檔案的命令。

複製完成後：
1. 執行 supabase storage ls --experimental --remote=REPLACE_WITH_PROJECT_REF -r ss:///catalog-images，檢查遠端物件清單。
2. 對照本機 storage/catalog-images 的檔案數量與大小。
3. 隨機開啟幾張圖片，確認檔案可讀。
4. 若有任何檔案複製失敗，將本次備份標記為「圖片備份未完成」，不可標記成功。

## 四、備份紀錄

每次備份至少記錄：
- 備份日期與時間（含時區）。
- Supabase project ref（不要記錄密碼或連線字串）。
- CLI 版本。
- schema.sql、data.sql、roles.sql 是否成功產生。
- Storage 圖片複製是否完成、檔案數量與總大小。
- Auth 資料雖可由 CLI data dump 匯出，但目標 Auth schema 相容性、跨專案還原與 TOTP MFA 尚未在本專案驗證。
- 執行者與任何錯誤訊息摘要。

建議目錄結構：

~~~text
star-island-backups/
  YYYY-MM-DD/
    roles.sql
    schema.sql
    data.sql
    storage/
      catalog-images/
    backup-notes.txt
~~~

備份含有私人藍圖、使用者收藏及其他可能敏感資料，必須限制存取。不得放進網站公開目錄或公開 repository。

## 五、還原前的安全檢查

目前尚未提供一鍵還原功能。還原必須由管理員在明確選定的目標專案中手動進行，且先建立目標專案當下的另一份備份。

**不要直接把備份 SQL 套用到仍在使用中的正式資料庫。** 不要使用 supabase db reset --remote；該命令會破壞遠端資料庫。

還原到新專案時，必須先依 Supabase 官方還原文件處理預設權限、角色、schema 與 data 的順序，再套用本專案 migration 所建立的必要設定，最後上傳圖片並驗證 object path、圖片 metadata、RLS 與 signed URL。Auth 資料應先確認 data.sql 是否包含預期資料，並在隔離環境驗證匯入；即使 Auth 資料已匯入，仍須重新設定/確認 Auth provider、redirect URL、郵件設定、API keys 與簽章金鑰。若簽章金鑰不同，使用者需重新登入。Storage 實體圖片、Edge Functions 與專案設定也須另行處理。

## 官方操作文件

- Supabase CLI database dump：https://supabase.com/docs/reference/cli/supabase-db-dump
- Supabase CLI Storage copy：https://supabase.com/docs/reference/cli/supabase-storage-cp
- Supabase backup and restore using CLI：https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- Supabase download Storage objects：https://supabase.com/docs/guides/storage/management/download-objects
