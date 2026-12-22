# Triển khai production

- [Website](https://openinterview-three.vercel.app) · [Đăng nhập](https://openinterview-three.vercel.app/login) · [API](https://openinterview-api.onrender.com/health) · [Database](https://openinterview-api.onrender.com/ready)
- [Actions trên main](https://github.com/apase95/OpenInterview/actions/workflows/ci.yml?query=branch%3Amain) → Summary: so sánh SHA Render và SHA đang phục vụ tên miền Vercel. Không dùng trạng thái lần build mới nhất thay cho phiên bản đang chạy.
- Khi push chỉ thay đổi README, docs, script hoặc workflow, giữ bản web nếu không có khác biệt khác so với bản đang chạy. Chạy thủ công với `release=true` để yêu cầu build lại, ví dụ sau khi đổi biến môi trường.
- `TEAM_ACCESS_REQUIRED`: chủ team Vercel kiểm tra [Login Connections](https://vercel.com/account/settings/authentication) và liên kết tài khoản GitHub của tác giả commit. Kiểm tra quyền trong team trước khi phát hành lại. Không đổi tên tác giả hoặc bỏ metadata Git.

- PR và `dev`: chạy web, Python, PostgreSQL, Docker và Terraform với provider giả. Không dùng khóa cloud.
- `main`: sau khi CI đạt, `apase95` duyệt tại **Actions → CI → Review deployments**. Xem kỹ commit và thay đổi `infra/` trước khi duyệt.
- Chỉ `main` được dùng môi trường [production](https://github.com/apase95/OpenInterview/settings/environments). Không gửi khóa qua chat, PR, log hoặc commit vào Git.

## 1. Chuẩn bị tài khoản

- Chỉ dùng tài khoản có hạn mức miễn phí còn trống. Kiểm tra điều kiện phi thương mại của Vercel Hobby. Không tạo nếu hệ thống yêu cầu nâng gói hoặc phát sinh phí.
- [HCP Terraform](https://app.terraform.io/): tạo organization và workspace **CLI-driven** tên `OpenInterview`. Trong **Settings → General**, chọn **Execution Mode → Local**. HCP chỉ lưu và khóa state, GitHub runner chạy Terraform.
- Nếu đã có dự án cùng tên, dừng và import tài nguyên vào đúng workspace trước khi apply. Terraform không tự nhận dự án cũ.

## 2. GitHub → Settings → Environments → production

Thêm **Environment secrets** bằng giao diện hoặc `gh secret set TÊN_KHÓA --env production` rồi nhập giá trị khi được hỏi.

- `TF_API_TOKEN`: [HCP → User settings → Tokens](https://app.terraform.io/app/settings/tokens), cấp quyền tối thiểu cần thiết cho workspace.
- `VERCEL_API_TOKEN`: [Vercel → Tokens](https://vercel.com/account/tokens), chọn đúng tài khoản hoặc team Hobby.
- `RENDER_API_KEY`: [Render → Account Settings](https://dashboard.render.com/u/settings) → API Keys → Create API Key.
- `SUPABASE_ACCESS_TOKEN`: [Supabase → Access Tokens](https://supabase.com/dashboard/account/tokens) → Generate new token. Không dùng `anon` hoặc `service_role`.
- `SUPABASE_DB_PASSWORD`: tự tạo mật khẩu quản trị mới bằng trình quản lý mật khẩu. Lưu bản riêng; không dùng làm mật khẩu ứng dụng.

Thêm **Environment variables**:

- `TF_CLOUD_ORGANIZATION=openinterview-production`, `TF_WORKSPACE=OpenInterview` (tên, không phải ID).
- `VERCEL_TEAM_ID`: Team Settings → General → Team ID (`team_…`).
- `RENDER_OWNER_ID`: ID chủ sở hữu trong URL phần cài đặt tài khoản hoặc workspace (`usr-…` hoặc `tea-…`).
- `SUPABASE_ORGANIZATION_ID`: Organization Settings → General → Organization ID (slug trong URL `/org/...`).
- `FREE_TIERS_CONFIRMED=true`: chỉ đặt sau khi kiểm tra gói và quota. Đây là xác nhận thủ công, không phải giới hạn chi phí từ nhà cung cấp.
- Giữ `RUNTIME_READY=false` cho lần đầu. Duyệt workflow trên `main` để tạo hạ tầng. Render có thể tự build lần đầu; không mời người dùng lúc này.

## 3. Thiết lập runtime sau khi tạo hạ tầng

- Supabase: tắt Data API nếu không dùng; không công khai bảng auth trong schema `public`. Tạo role ứng dụng riêng không có `SUPERUSER`, `CREATEDB` hoặc `CREATEROLE`. Xem [quyền DB và OAuth](contributing/google-auth.md).
- Render: tạo **Environment Group** riêng, liên kết với `openinterview-api`. Không khai báo khóa runtime trong Terraform hoặc trực tiếp ở service vì provider có thể đọc chúng vào state.
- Đặt `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD` theo **Connect** và role ứng dụng; `PGSSLMODE=require`. Chọn kết nối trực tiếp hoặc session pooler có hỗ trợ tùy chọn psycopg. Không dùng transaction pooler.
- Đặt `APP_ENV=production`, `LOCAL_VOICE_ENABLED=false`, `APP_ORIGIN=https://<tên-miền-web>` (không có `/` cuối). Đặt cùng `APP_ORIGIN` ở GitHub **Environment variables**.
- [Google Cloud → Clients](https://console.cloud.google.com/auth/clients): tạo Web client. Đăng ký `https://<tên-miền-web>/auth/google/callback`. Đặt đúng URL đó trong `GOOGLE_OAUTH_REDIRECT_URI`, thêm `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` và `AUTH_SESSION_SECRET` ngẫu nhiên riêng ≥32 byte vào Render.
- Từ máy tin cậy trên đúng commit phát hành, dùng môi trường riêng có các biến trên. Chạy `.venv/bin/python -m backend.auth migrate --confirm-production` rồi `.venv/bin/python -m backend.auth check`. Không chạy `backend.seed` trên production.

## 4. Phát hành và khôi phục

- Đặt `RUNTIME_READY=true`. Chạy **Actions → CI → Run workflow → main**, chọn **Request production deployment**, rồi duyệt. Những lần push tiếp theo vào `main` tự yêu cầu duyệt.
- Workflow từ chối commit cũ hoặc plan có xóa/thay thế tài nguyên. Sau apply: Render đúng SHA → `/health`, `/ready`, `/auth/me` → Vercel production → `/login` và `/api/auth/me`.
- Đăng nhập và đăng xuất Google thủ công. HTTP 401 khi chưa đăng nhập không chứng minh OAuth hoạt động đầy đủ.
- Nếu lỗi, kiểm tra deployment gần nhất ở từng provider. Revert bằng PR rồi phát hành lại. Không tự rollback DB, không chạy `terraform destroy`.
- Trước khi phát hành API mới, chạy các migration còn thiếu (gồm `006_role_trials.sql`, `007_attempt_limits.sql`, `008_profile.sql`, `009_cv_source.sql`) qua `backend.auth migrate` như trên. [pgvector và cấu hình AI tùy chọn](ai/interviews.md). Kiểm tra `/hr` và `/admin` bằng tài khoản đã cấp quyền. Voice trình duyệt không sử dụng khóa LiveKit.
- **LiveKit chưa deploy**: worker hiện chỉ dùng cho thử nghiệm local. Chưa cấp khóa Voice hoặc AI cho CI. Chỉ triển khai sau khi có Agent production kiểm tra quyền, consent và quota.
