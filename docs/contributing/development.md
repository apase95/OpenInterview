# Chạy và kiểm thử OpenInterview

- Cài Git và Bash trên Linux/macOS hoặc WSL2. Chạy các lệnh từ thư mục gốc của dự án.
- Chạy `git clone https://github.com/apase95/OpenInterview.git` rồi `cd OpenInterview`. Nếu không có quyền ghi, hãy clone bản fork của bạn.
- Xem [quy ước đóng góp](conventions.md) để tạo nhánh và mở PR.

## Khởi động nhanh bằng Docker

- Bật Docker Engine và Compose v2 trở lên. Không cần cài Node.js hay Python trên máy để chạy bốn dịch vụ.
- Tạo tệp riêng nếu chưa có: `test -e .env.docker || cp .env.docker.example .env.docker`.
- Đặt hai mật khẩu khác nhau: `POSTGRES_PASSWORD` cho quản trị viên và `DATABASE_PASSWORD` cho ứng dụng.
- Thay giá trị mẫu của `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `GOOGLE_API_KEY`, `DEEPGRAM_API_KEY`, `ELEVEN_API_KEY`.
- `./scripts/dev.sh start`: dựng image, chạy nền và đợi tối đa 120 giây để các dịch vụ sẵn sàng. Chạy lại sau khi sửa mã.
- `./scripts/dev.sh status`: xem trạng thái và cổng. Mở http://127.0.0.1:3000; đổi cổng bằng `WEB_PORT` và `API_PORT`.
- Kiểm tra API tại http://127.0.0.1:8000/health. Đường dẫn `/ready` kiểm tra thêm truy vấn `SELECT 1` bằng tài khoản ứng dụng, không kiểm tra AI.
- `./scripts/dev.sh logs api`: xem 100 dòng gần nhất rồi theo dõi tiếp. Thay `api` bằng `web`, `worker` hoặc `postgres`. Ctrl+C chỉ dừng xem log.
- `./scripts/dev.sh build` chỉ dựng image; `./scripts/dev.sh restart` dựng lại image và tạo lại container.
- `./scripts/dev.sh stop` gỡ container nhưng giữ `postgres-data`. **`down --volumes` xóa dữ liệu**, không dùng để khắc phục lỗi thông thường.
- Nếu không dùng script, luôn chỉ định tệp, ví dụ `docker compose --env-file .env.docker ps`. Không dùng `.env`, `source` hay `eval` với Compose.

## Dữ liệu và giới hạn của Docker

- Chỉ web và API mở cổng trên máy cục bộ. PostgreSQL 16.11 dùng mạng nội bộ, không mở cổng ra máy chủ.
- Chỉ khi volume trống, `docker/postgres/init.sh` mới tạo cơ sở dữ liệu (CSDL) và tài khoản thường `openinterview`. Script không cập nhật lược đồ ứng dụng.
- Sửa mật khẩu trong tệp không đổi mật khẩu trong volume đã có. Phải đổi trực tiếp trong PostgreSQL rồi cập nhật cấu hình tương ứng.
- Web không nhận khóa dịch vụ; API chỉ nhận ba biến LiveKit trong sáu biến trên. Worker nhận cả sáu, kiểm tra CSDL lúc khởi động rồi chờ, không gọi AI hay xử lý phỏng vấn.

## Chạy trực tiếp trên máy

- Dùng Node.js 24.12.0 và Python 3.12 như CI. Cài web bằng `npm ci`.
- Tạo môi trường Python: `python3.12 -m venv .venv`. Trong mỗi cửa sổ dòng lệnh, chạy `source .venv/bin/activate`.
- Cài thư viện: `python -m pip install -r backend/requirements-test.txt`.
- Chỉ khi cần cấu hình riêng: `test -e .env || cp .env.example .env`. Biến môi trường có sẵn được ưu tiên hơn giá trị trong tệp.
- **Next.js tự đọc `.env`**. Chỉ chạy `npm run dev` hoặc `npm run build && npm run start` khi thư mục và môi trường web không chứa bí mật.
- Nếu có `.env` riêng, dùng `npm run dev:local`. Lệnh này chạy bản sao web cô lập trên cổng 3000; phải khởi động lại sau khi sửa mã.
- API cơ bản: `python -m uvicorn backend.api:app --host 127.0.0.1 --port 8000`. Kiểm tra `/health` không cần khóa.
- Worker: điền sáu biến dịch vụ vào `.env`, chạy `python -m backend.worker --check-config` để kiểm tra ngoại tuyến hoặc `python -m backend.worker` để chạy ở chế độ chờ.
- Chọn một chế độ bên dưới hoặc [đăng nhập Google](google-auth.md). Dừng dịch vụ cũ trên cổng 3000 và 8000 trước khi chuyển chế độ.

## Phòng chuẩn bị

- [Phòng theo tài khoản](../architecture/web-routing.md) cần PostgreSQL và Google OAuth. Không còn luồng `/demo/*` ẩn danh.
- Kiểm thử offline bằng `node --test tests/*.test.mjs` và `bash scripts/dev.sh test`. Không triển khai `tests.routing_browser_stub` lên cloud.

## Thử hội thoại có dùng dịch vụ bên ngoài

- Chỉ chạy trên máy cục bộ, không qua Docker hay proxy. Dừng worker cũ; chỉ dùng một API và một worker.
- Điền sáu biến dịch vụ trong `.env`; đặt `APP_ENV=development`, `LOCAL_VOICE_ENABLED=true` và `LOCAL_VOICE_ORIGINS=http://127.0.0.1:3000`.
- Đặt `LOCAL_VOICE_SECRET` trong `.env` bằng chuỗi ngẫu nhiên riêng, ít nhất 32 ký tự. Nhập trực tiếp trên trang, không đưa vào URL, dòng lệnh hay `localStorage`.
- Tải mô hình phát hiện giọng nói một lần: `python -m livekit.agents download-files`.
- `npm run test:voice` kết nối LiveKit ngay khi chạy. Đợi API, worker và web sẵn sàng rồi mở http://127.0.0.1:3000/local-voice. Hội thoại có thể phát sinh phí.
- **Trước khi xin đồng ý**, giải thích: âm thanh qua LiveKit đến Deepgram, bản chép lời đến Gemini, lời đáp đến ElevenLabs, âm thanh trả về qua LiveKit.
- Chỉ dùng nội dung giả lập, không nhạy cảm. Kiểm tra chính sách lưu dữ liệu của từng dịch vụ; tắt ghi âm tại máy không bảo đảm nhà cung cấp không lưu dữ liệu.
- Mặc định `LOCAL_VOICE_RECORDING=false`: không lưu âm thanh hay bản chép lời trên máy. Để trống ô ghi âm.
- Muốn ghi để gỡ lỗi, đặt `LOCAL_VOICE_RECORDING=true` cho cả API và worker rồi khởi động lại. Cần **đồng ý riêng cho việc ghi âm**, tức là chọn cả hai ô.
- Chỉ nhấn **Start session** và cấp quyền mic sau khi người thử xác nhận đồng ý gửi dữ liệu và đồng ý ghi âm nếu có.
- Nhấn **End** trước khi dừng bằng Ctrl+C. Nếu chưa xác nhận dừng từ xa, nhấn **Retry End**. Không dựa vào việc đóng tab để kết thúc phiên.
- Âm thanh, bản chép lời và nội dung trao đổi với mô hình trong `artifacts/ai/voice-capture-*/` không tự xóa. Sau khi kiểm tra, chỉ xóa đúng thư mục phiên của mình.

## Chọn phép kiểm thử

- Python ngoại tuyến: `./scripts/dev.sh test` hoặc `python -m unittest discover -s tests -p 'test_*.py'`. Thay mẫu bằng một tên tệp như `test_local_voice.py` để chạy riêng.
- Web: `node --test tests/*.test.mjs`. Trong môi trường sạch, chạy `npm run build` trước `npm run typecheck` để tạo kiểu Next.js.
- Khi có `.env` riêng: `python tests/verify_local.py` dựng và kiểm tra web cô lập, dò rò rỉ khóa giả rồi kiểm tra API. Đây không phải kiểm thử toàn bộ luồng.
- Docker: `./scripts/dev.sh verify` chạy `python tests/verify_compose.py` với dữ liệu giả trong dự án riêng. Kiểm tra bốn dịch vụ, quyền, rò rỉ khóa và dữ liệu sau khi khởi động lại, rồi dọn tài nguyên thử.
- Dịch vụ thật, **có thể mất phí**: cài `python -m pip install -r requirements.txt`, điền sáu biến dịch vụ trong `.env` rồi chạy `python -m tests.provider_smoke`.
- Mỗi dịch vụ có 30 giây: liệt kê phòng LiveKit, nhận văn bản từ Gemini, xác thực Deepgram và nhận âm thanh ElevenLabs. Mã thoát 0 khi cả bốn đạt; chưa kiểm tra chất lượng tiếng Việt hay WebRTC.

## Hợp đồng API và dữ liệu giả lập

- `python -m unittest discover -s tests -p test_contracts.py` kiểm tra dữ liệu mẫu, OpenAPI và liên kết tài liệu.
- `python tests/verify_seed.py` dùng PostgreSQL riêng trong Docker để kiểm tra cập nhật lược đồ, nạp dữ liệu nhiều lần, hoàn tác khi lỗi và khởi động lại.
- Xem [hợp đồng API và dữ liệu](../architecture/api-data-contract.md) để tạo lại OpenAPI hoặc nạp dữ liệu thủ công. Chỉ dùng CSDL trống riêng có đuôi `_dev` hoặc `_test` và tài khoản không có quyền quản trị.
