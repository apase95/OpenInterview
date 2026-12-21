# API và dữ liệu

## API hiện có

- `GET /health`: kiểm tra tiến trình. `GET /ready`: kiểm tra kết nối PostgreSQL, không kiểm tra nhà cung cấp AI.
- `/workspace/*`: [phòng và phiên theo tài khoản](web-routing.md), dữ liệu HR và Admin theo quyền.
- `/auth/*`: đăng nhập Google qua Next.js cùng origin. Xem [cấu hình OAuth](../contributing/google-auth.md).
- `/local/voice/sessions`: tạo và kết thúc phiên thử nghiệm. Không dùng làm API cấp quyền công khai.

## Hợp đồng v1

- [OpenAPI v1](../contracts/openapi-v1.json) mô tả thiết kế, **không phải danh sách route đã triển khai**. Các route `/v1/*` chưa hoạt động.
- Sửa [model Pydantic](../../backend/contracts.py), sau đó chạy `.venv/bin/python -m backend.contracts`. Không sửa JSON sinh ra bằng tay.
- [Fixture v1](../../fixtures/synthetic/v1.json) chứa dữ liệu giả. Các bản ghi đồng ý, phê duyệt và quyền trong fixture không có giá trị sử dụng thật.
- V1 chỉ mô tả metadata CV. Trước khi đưa CV vào AI cần cập nhật hợp đồng, quyền xử lý và chính sách lưu trữ.

## PostgreSQL

- `001_contract_v1.sql`: dữ liệu thử nghiệm cho công ty, chiến dịch, phòng, phiên, lượt trả lời và báo cáo. `002_auth.sql` và `003_web_access.sql`: tài khoản, phiên đăng nhập, quyền và phòng chuẩn bị.
- Không tự migrate hoặc seed khi khởi động. Chỉ chạy lệnh dưới đây với database riêng, trống, tên kết thúc bằng `_dev` hoặc `_test`.
- Đặt `APP_ENV=development` hoặc `test` và các biến `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD` trong môi trường. `backend.seed` không đọc `.env`.

```sh
.venv/bin/python -m backend.seed migrate --confirm-synthetic
.venv/bin/python -m backend.seed seed --confirm-synthetic
```

- Không sửa snapshot đã duyệt hoặc liên kết phòng đã công bố. Đính chính bằng lượt mới, không ghi đè bằng chứng gốc.
- Khóa ngoại và kiểm tra dữ liệu không thay thế kiểm tra quyền. Chưa có quy trình xóa dữ liệu thật hoặc migration production.
