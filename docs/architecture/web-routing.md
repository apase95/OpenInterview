# Điều hướng và quyền truy cập

- `/login`: Google OAuth. `/signup` chuyển về `/login`. `return_to` chỉ nhận đường dẫn nội bộ hợp lệ.
- `/roles` → `/rooms/{id}` → `/sessions/{id}/interview`: phòng gắn với tài khoản. Phòng do HR tạo hỗ trợ [phỏng vấn và báo cáo](../ai/interviews.md); phòng chuẩn bị cũ không tự chuyển thành phỏng vấn.
- `/hr`: cần quyền theo chiến dịch. `/admin`: cần quyền quản trị riêng, không mặc nhiên đọc nội dung HR.
- `/local-voice`: chỉ thử trên máy phát triển. Không dùng API demo ẩn danh.

## Phân quyền

- `proxy.ts` kiểm tra phiên qua `/auth/me`. FastAPI kiểm tra lại tài khoản, quyền, thời hạn và trạng thái thu hồi cho từng request.
- Next.js chuyển `/api/auth/*` và `/api/workspace/*` đến backend. Lệnh thay đổi trạng thái cần đúng Origin và CSRF token.
- [Migration xác thực](../contributing/google-auth.md) gồm `002_auth.sql`, `003_web_access.sql`, `004_interviews.sql`, `006_role_trials.sql`, `007_attempt_limits.sql` và `008_profile.sql`. Không tự cấp quyền theo email.
- Candidate luôn có sẵn. Admin cấp hoặc thu hồi HR theo ID tài khoản và campaign qua `POST /workspace/admin/hr`. Không có API tự cấp Admin. Campaign `trial-*` dành riêng cho phòng dùng thử.
- `POST /workspace/trials/{role}` đăng ký dùng thử; Admin duyệt hoặc từ chối qua `/workspace/admin/trials/{id}/{approve|decline}`. Mỗi lượt được duyệt tạo một phòng riêng, không chia sẻ thời gian hoặc lịch sử.
- Mỗi phòng chỉ tạo một phiên. Khi gán nhầm, thu hồi phòng và tạo phòng mới. Kết thúc nhiều lần không tạo thêm phiên.
