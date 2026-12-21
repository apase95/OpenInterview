# OpenInterview

- Phỏng vấn sơ bộ bằng AI. Người tuyển dụng xem bằng chứng và quyết định.
- Hiện có đăng nhập Google, phòng chuẩn bị theo tài khoản, trang HR/Admin và thử nghiệm Voice tiếng Việt riêng biệt.
- Chưa tích hợp AI vào phiên ứng viên. Không dùng dữ liệu thật để thử nghiệm.

## Chạy local

- Cần Node.js 24 và Python 3.12. Chạy từ thư mục gốc:

```sh
npm ci
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-test.txt
npm run dev:local
```

- Mở [trang chủ](http://127.0.0.1:3000/). Lệnh trên chỉ chạy web, không cần khóa AI.
- Để vào phòng: [cấu hình PostgreSQL và Google OAuth](docs/contributing/google-auth.md), dừng web rồi chạy `npm run test:auth`. Tài khoản mới chưa được gán phòng.
- Kiểm thử offline: `bash scripts/dev.sh test` và `node --test tests/*.test.mjs`.

## Tài liệu

- [Chạy local, Docker và kiểm thử](docs/contributing/development.md)
- [Kiến trúc hiện tại và ba sơ đồ đề xuất](docs/architecture/system-architecture.md)
- [Phạm vi MVP và lộ trình](docs/README.md)
- [Triển khai, cấu hình secrets và phê duyệt](docs/deployment.md)
