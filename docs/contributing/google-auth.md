# Đăng nhập Google

- Đăng ký và đăng nhập dùng chung luồng OIDC do máy chủ xử lý. Danh tính dựa trên `issuer` và `sub`, không gộp tài khoản theo email.
- Tài khoản mới có vai trò `candidate`, không tự có quyền vào phòng, tổ chức hay khu vực quản trị. Xem [quyền theo phòng và chiến dịch](../architecture/web-routing.md).

## Cấu hình trên máy

- Làm theo [hướng dẫn phát triển](development.md) để cài web, kích hoạt `.venv`, cài thư viện Python và tạo `.env`. Không cần khóa AI hay worker.
- Trong Google Console, tạo OAuth Client loại **Web application**, chọn **External → Testing**, thêm người thử và dùng các phạm vi `openid email profile`.
- Đăng ký chính xác `http://127.0.0.1:8000/auth/google/callback` và đặt cùng giá trị cho `GOOGLE_OAUTH_REDIRECT_URI` trong `.env`.
- Đặt `APP_ENV=development`, `APP_ORIGIN=http://127.0.0.1:3000`. Dùng nhất quán `127.0.0.1`, không đổi sang `localhost` giữa luồng.
- Điền `GOOGLE_OAUTH_CLIENT_ID` và `GOOGLE_OAUTH_CLIENT_SECRET` của ứng dụng web, không dùng `GOOGLE_API_KEY` của Gemini.
- Tạo `AUTH_SESSION_SECRET` độc lập bằng bộ sinh an toàn (ít nhất 32 byte ngẫu nhiên, chuỗi dài tối thiểu 32 ký tự). Đổi khóa sẽ vô hiệu hóa mọi phiên và yêu cầu đăng nhập đang chờ.
- Tạo cơ sở dữ liệu (CSDL) PostgreSQL và tài khoản không có `SUPERUSER`, `CREATEDB`, `CREATEROLE`. Cấp quyền `CREATE` trên lược đồ `public` khi cập nhật và quyền truy cập bảng khi chạy.
- Trong `.env`, điền `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD`. PostgreSQL của Compose không mở cổng cho ứng dụng trên máy.

## Khởi động và kiểm tra

- Cập nhật lược đồ xác thực: `python -m backend.auth migrate --env-file .env`. Có thể chạy lại; lệnh dừng nếu phát hiện tệp SQL đã áp dụng bị sửa.
- `python -m backend.auth check --env-file .env` kiểm tra cấu hình, kết nối và lược đồ, không liên hệ Google.
- `npm run test:auth` tự chạy bước kiểm tra rồi mở API và web cô lập, không tạo CSDL hay tự cập nhật lược đồ. Chế độ giọng nói bị tắt.
- Mở http://127.0.0.1:3000/login hoặc `/signup`, nhấn **Continue with Google**, kiểm tra chuyển hướng và đăng xuất. Dừng bằng Ctrl+C; chạy lại sau khi sửa giao diện.
- Ngoại tuyến: `node --test tests/auth-ui.test.mjs` và `python -m unittest discover -s tests -p 'test_*auth*.py'`.
- `python tests/verify_auth.py` dùng PostgreSQL riêng trong Docker để kiểm tra lưu trữ, thay thế phiên cũ, hết hạn và đăng xuất. Vẫn cần thử đăng nhập Google thật trên trình duyệt.

## Phiên và bảo mật

- Next.js chuyển `/api/auth/*`, `/api/workspace/*` và `/auth/*` tới `API_BACKEND_URL` (mặc định `http://127.0.0.1:8000`). Cấu hình cùng origin backend khi build và khi chạy.
- `GET /auth/google/start?return_to=/roles&intent=signin` bắt đầu luồng 10 phút. `return_to` chỉ nhận đường dẫn nội bộ trong danh sách cho phép.
- `GET /auth/google/callback` kiểm tra `state`, ràng buộc trình duyệt, `nonce`, PKCE, chữ ký OIDC và email đã xác minh. Mỗi luồng chỉ dùng một lần; phiên mới thay thế phiên cũ.
- `GET /auth/me` trả về `user` và `csrf_token`, hoặc 401 nếu chưa đăng nhập. Hiển thị tên và email dưới dạng văn bản, không chèn HTML hay lỗi thô từ Google.
- `POST /auth/logout` cần cookie, `Origin` đúng bằng `APP_ORIGIN` và `X-CSRF-Token` lấy từ `/auth/me`. Thành công trả 204; sai Origin hoặc mã trả 403; lỗi CSDL trả 503 và giữ cookie để thử lại.
- Phiên mặc định 8 giờ (`AUTH_SESSION_TTL=28800`, cho phép 300–86400 giây), không tự gia hạn. Không lưu token OAuth hay đưa bí mật xác thực vào JavaScript.
- Khi triển khai, dùng HTTPS và cùng tên máy cho web và callback. Cố định URL, không suy ra từ `Host` hay `X-Forwarded-*`. Cookie dùng `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, không đặt `Domain`.
- Dùng proxy cùng origin, giữ nguyên cookie, `Origin` và kiểm tra CSRF. Giới hạn tần suất, không ghi chuỗi truy vấn vào log, tắt HTTP debug và không công khai API giọng nói cục bộ.
- Compose không tự chuyển bí mật xác thực. Chỉ cấp chúng cho API và chạy `migrate`, `check` trong container đó. Khi cập nhật lược đồ sản xuất phải thêm `--confirm-production`.
