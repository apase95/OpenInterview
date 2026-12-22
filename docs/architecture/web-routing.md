# Điều hướng và quyền truy cập

- `/login`: Google OAuth. `/signup` chuyển về `/login`. `return_to` chỉ nhận đường dẫn nội bộ hợp lệ.
- `/roles` → `/rooms/{id}` → `/sessions/{id}/interview`: phòng gắn với tài khoản. Phòng do HR tạo hỗ trợ [phỏng vấn và báo cáo](../ai/interviews.md); phòng chuẩn bị cũ không tự chuyển thành phỏng vấn.
- `/hr`: cần quyền theo chiến dịch. `/admin`: cần quyền quản trị riêng, không mặc nhiên đọc nội dung HR.
- `/local-voice`: chỉ thử trên máy phát triển. Không dùng API demo ẩn danh.

## Phân quyền

- `proxy.ts` kiểm tra phiên qua `/auth/me`. FastAPI kiểm tra lại tài khoản, quyền, thời hạn và trạng thái thu hồi cho từng request.
- Next.js chuyển `/api/auth/*` và `/api/workspace/*` đến backend. Lệnh thay đổi trạng thái cần đúng Origin và CSRF token.
- [Migration xác thực](../contributing/google-auth.md) gồm `002_auth.sql`, `003_web_access.sql` và `004_interviews.sql`. Không tự cấp quyền theo email.
- Người vận hành gán phòng qua `web_room_previews` và xác nhận quyền trong `web_access_grants` theo ID tài khoản đã xác minh.
- Mỗi phòng chỉ tạo một phiên. Khi gán nhầm, thu hồi phòng và tạo phòng mới. Kết thúc nhiều lần không tạo thêm phiên.
