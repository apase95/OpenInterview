# Quy ước đóng góp

## Tạo nhánh và gửi thay đổi

- Nếu dùng fork, để `origin` trỏ đến fork và chạy một lần `git remote add upstream https://github.com/apase95/OpenInterview.git`.
- Lưu công việc đang làm, kiểm tra `git status` rồi chuyển sang `dev` bằng `git switch dev`.
- Cập nhật bằng `git pull --ff-only origin dev` hoặc `git pull --ff-only upstream dev` nếu dùng fork. Nếu lịch sử phân kỳ, trao đổi với người bảo trì, không ép ghi đè.
- Mỗi việc dùng một nhánh mới từ `dev`: `git switch -c feat/short-name` hoặc `git switch -c fix/short-name`.
- Kiểm tra `git diff`, chỉ `git add` các tệp cần thiết rồi xem `git diff --cached`. Viết thông điệp commit ngắn theo mẫu `feat: ...` hoặc `fix: ...`.
- Chạy `git push -u origin feat/short-name` với tên nhánh thực tế. Mở PR vào `dev` của kho chính, nêu thay đổi, lệnh đã chạy, kết quả và phần chưa kiểm tra. Đính kèm ảnh nếu sửa giao diện.

## Điều kiện hợp nhất

- Không đẩy trực tiếp vào `dev` hay `main`. Chỉ mở PR vào `main` để phát hành. Sau khi merge vào `main`, [workflow production](../deployment.md) chờ chủ dự án duyệt trước khi thay đổi hạ tầng.
- Cập nhật nhánh theo nhánh đích, xử lý xung đột và giải quyết mọi trao đổi. Kiểm tra `Web checks`, `Python checks`, `Docker checks` và `Terraform checks` trên phiên bản mới nhất.
- Cần một người khác có quyền ghi phê duyệt. Commit mới làm mất phê duyệt cũ; hãy yêu cầu xem lại. Quyền ngoại lệ của quản trị viên chỉ áp dụng cho phê duyệt, không bỏ qua PR hay CI.
- Chỉ dùng **Squash and merge**. Không xóa `dev` hoặc `main`; bắt đầu việc tiếp theo từ `dev` đã cập nhật, không dùng lại nhánh cũ.

## Mã nguồn và kiểm thử

- Đọc mã liên quan, giữ thay đổi nhỏ và theo cách đặt tên sẵn có. Ưu tiên dùng lại mã hoặc thư viện chuẩn trước khi thêm phụ thuộc.
- `app/` dùng Next.js, TypeScript và Tailwind v4. Ưu tiên Server Components, chỉ dùng mã phía trình duyệt khi cần. Viết đầy đủ tên lớp Tailwind để công cụ nhận diện.
- Giữ giao diện tiếng Anh, hội thoại phỏng vấn tiếng Việt. Ưu tiên máy tính để bàn; không mô tả bản minh họa như tính năng thật. Kiểm tra quyền sử dụng ảnh trước khi phát hành.
- `backend/` chứa API FastAPI, cấu hình máy chủ và worker. Không đổi dịch vụ hay mô hình ngoài yêu cầu.
- Khi thêm mã hoặc thư viện, kiểm tra danh sách tệp được phép trong `.dockerignore` và các lệnh `COPY` của Dockerfile. Không đưa tệp riêng vào image.
- Chạy [kiểm thử liên quan](development.md). Nếu chỉ sửa tài liệu, kiểm tra liên kết, tiêu đề đích, ảnh, khối mã và chạy `git diff --check`. Kết quả trên máy không thay thế CI.

## Bảo mật và quyền riêng tư

- Kiểm tra dữ liệu đầu vào, trả lỗi an toàn và báo rõ lỗi có thể gây mất dữ liệu. Chỉ dùng dữ liệu giả lập khi kiểm thử.
- Không commit tệp cấu hình riêng, khóa, dữ liệu cá nhân, CV, bản ghi âm hoặc bản chép lời riêng tư. Không để bí mật trong `NEXT_PUBLIC_*`, mã web, log hay ảnh chụp.
- Che dữ liệu nhạy cảm trước khi chia sẻ log. Không chia sẻ đầu ra `docker compose config` hoặc `docker inspect` có chứa bí mật.
- Trước khi thu thập dữ liệu, thông báo rõ mục đích, có sự đồng ý hoặc căn cứ pháp lý khác và giới hạn quyền truy cập. CV cần lưu riêng, kiểm tra, cách ly và quét trước khi công bố.
- Con người quyết định tuyển dụng. Không tự động chấp nhận hay loại ứng viên dựa trên kết quả AI.
