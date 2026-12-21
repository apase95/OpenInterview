# OpenInterview

[Mở website](https://openinterview-three.vercel.app) · [Đăng nhập Google](https://openinterview-three.vercel.app/login) · [Phòng của tôi](https://openinterview-three.vercel.app/roles)

- Ứng viên đăng nhập để xem phòng được gán. **No room assigned** nghĩa là tài khoản chưa được mời vào phòng.
- HR và Admin xem dữ liệu theo quyền. Phỏng vấn AI và Voice chưa mở trên production.
- Chỉ sử dụng dữ liệu thử nghiệm, không tải lên CV thật.

## Production

- **Frontend:** Next.js trên Vercel. **Backend:** FastAPI trên Render. **Database:** PostgreSQL trên Supabase.
- [Kiểm tra API](https://openinterview-api.onrender.com/health) · [Kiểm tra kết nối database](https://openinterview-api.onrender.com/ready). Lần truy cập đầu có thể chậm khi Render khởi động lại.
- [GitHub Actions](https://github.com/apase95/OpenInterview/actions/workflows/ci.yml?query=branch%3Amain) → chọn lần chạy trên `main` → **Summary** để đối chiếu commit frontend và backend. Một lần deploy lỗi không nhất thiết làm website ngừng hoạt động.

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
