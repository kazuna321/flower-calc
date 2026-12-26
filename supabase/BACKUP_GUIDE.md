# 星嶼資料庫 — 手動備份操作指南

本指南只提供 **免費、由管理員手動執行** 的備份方式。專案尚未連接正式 Supabase 雲端資料庫，因此目前不能實際執行遠端備份，也沒有自動排程。所有備份都應保存於管理員控制的本機磁碟或既有、確定免費且私有的儲存位置；不得提交到公開 GitHub repository。

## 重要限制：這不是完整帳號災難復原方案

Supabase CLI 的 db dump 會排除 Supabase 管理的 auth、storage 等 schema。因此：
- schema dump + data dump 可保存本專案自建資料表的結構與資料。
- Storage 圖片實體檔案必須另外複製。
- 這些 dump **不包含 Auth 使用者帳號、登入憑證、MFA 因子或登入 session**。
- Storage 的 bucket/object metadata 也屬於管理 schema；bucket 設定由本專案 migration 建立，物件檔案則另行備份。
- 在尚未驗證 Auth 使用者資料的安全匯出與還原流程前，不可宣稱這套流程能完整還原所有使用者帳號與收藏關係。

備份前必須記錄以上缺漏；若需要可完整恢復帳號的災難復原，先停止並另行規劃，不要直接把本指南視為完整還原保證。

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
supabase db dump --remote="REPLACE_WITH_DATABASE_CONNECTION_STRING" -f data.sql --use-copy --data-only
~~~

三個檔案的用途：
- roles.sql：自訂資料庫角色匯出。
- schema.sql：資料表、函式、觸發器、RLS 等自建 schema 內容。
- data.sql：自建資料表的資料列。

Supabase CLI 會排除受管理的 schema；請勿把這三個檔案誤認為包含 Auth 使用者與 Storage metadata 的完整資料庫映像。匯出後檢查三個檔案都存在且不是空檔，記錄執行日期、專案識別碼與 CLI 版本。不要把密碼寫進備份紀錄。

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
- Auth 使用者與 MFA 資料未包含在這套 CLI 備份中。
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

還原到新專案時，必須先依 Supabase 官方還原文件處理預設權限、角色、schema 與 data 的順序，再套用本專案 migration 所建立的必要設定，最後上傳圖片並驗證 object path、圖片 metadata、RLS 與 signed URL。Auth 使用者與 MFA 因子仍需獨立處理；在該部分有經測試的流程前，不能宣稱還原完成。

## 官方操作文件

- Supabase CLI database dump：https://supabase.com/docs/reference/cli/supabase-db-dump
- Supabase CLI Storage copy：https://supabase.com/docs/reference/cli/supabase-storage-cp
- Supabase backup and restore using CLI：https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore
- Supabase download Storage objects：https://supabase.com/docs/guides/storage/management/download-objects
