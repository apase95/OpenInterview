# OpenInterview

[Mở website](https://openinterview-three.vercel.app) · [Đăng nhập Google](https://openinterview-three.vercel.app/login) · [Phòng của tôi](https://openinterview-three.vercel.app/roles)

- Ứng viên đăng nhập để xem phòng được gán. **No room assigned** nghĩa là tài khoản chưa được mời vào phòng.
- [HR](https://openinterview-three.vercel.app/hr) tạo phòng, nhập JD, chọn CV mẫu và gán tài khoản đã đăng nhập. [Admin](https://openinterview-three.vercel.app/admin) duyệt quota riêng cho từng phòng.
- Phỏng vấn gồm 5 câu bằng tiếng Việt hoặc tiếng Anh. HR xem trích dẫn từ câu trả lời, không có điểm hay quyết định tuyển dụng tự động.
- [Demo và kết quả đánh giá](docs/ai/interviews.md): không cần API key để chạy. Gemini và pgvector là tùy chọn; Voice dùng trình duyệt sau khi được duyệt.
- Chỉ sử dụng dữ liệu thử nghiệm, không tải lên CV thật.

## Production

- **Frontend:** Next.js trên Vercel. **Backend:** FastAPI trên Render. **Database:** PostgreSQL trên Supabase.
- [Kiểm tra API](https://openinterview-api.onrender.com/health) · [Kiểm tra kết nối database](https://openinterview-api.onrender.com/ready). Lần truy cập đầu có thể chậm khi Render khởi động lại.
- [GitHub Actions](https://github.com/apase95/OpenInterview/actions/workflows/ci.yml?query=branch%3Amain) → chọn lần chạy trên `main` → **Summary** để đối chiếu commit frontend và backend. Một lần deploy lỗi không nhất thiết làm website ngừng hoạt động.

## RAG: cùng JD, khác ngữ cảnh

JD mẫu: `Build and evaluate RAG applications.`

| Ngữ cảnh | Câu kỹ thuật mẫu |
|---|---|
| Chỉ JD, hoặc CV không có dữ liệu | How would you approach a problem involving RAG? |
| CV giả lập: xây bộ phân loại tài liệu bằng PyTorch | In a problem involving RAG, what role, if any, could PyTorch play? |
| CV giả lập: xây endpoint tìm kiếm bằng FastAPI | In a problem involving RAG, what role, if any, could FastAPI play? |
| CV giả lập: dùng SQL để gắn nhãn kết quả tìm kiếm | In a problem involving RAG, what role, if any, could SQL play? |

Chạy `.venv/bin/python -m tests.test_rag_comparison`. Đây là kiểm thử offline về khả năng dùng ngữ cảnh, không phải benchmark chất lượng Gemini. Người dùng chọn nguồn trước khi bắt đầu; mặc định chỉ dùng JD.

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
