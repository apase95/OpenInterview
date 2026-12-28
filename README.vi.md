# OpenInterview

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/images/logo.svg">
    <img src="public/images/logo-light.svg" width="360" alt="OpenInterview">
  </picture>
</p>

[English](README.md) · **Tiếng Việt**

[Demo trực tiếp](https://openinterview-three.vercel.app) · [Đăng nhập](https://openinterview-three.vercel.app/login) · [Tài liệu](docs/README.md)

## Giới thiệu

**OpenInterview** giúp HR tổ chức phỏng vấn thử bằng tiếng Việt hoặc tiếng Anh. Mỗi phiên có năm câu hỏi. HR xem lại các trích dẫn từ câu trả lời thay vì nhận điểm số hay quyết định tuyển dụng tự động.

## Demo trực tiếp

1. [Đăng nhập Google](https://openinterview-three.vercel.app/login) và mở [Phòng của tôi](https://openinterview-three.vercel.app/roles). **No room assigned** nghĩa là tài khoản chưa được mời vào phòng.
2. [HR](https://openinterview-three.vercel.app/hr) có quyền trên campaign tạo phòng, nhập JD, chọn CV mẫu nếu cần và mời tài khoản đã đăng nhập.
3. Ứng viên chọn nguồn ngữ cảnh trước khi bắt đầu và trả lời đủ năm câu. Sau đó HR có thể mở báo cáo và xem lượt trả lời gốc.

## Tính năng chính

| Nhu cầu | Cách thực hiện |
| --- | --- |
| Tổ chức một phiên phỏng vấn | HR tạo phòng, chọn ngôn ngữ, đặt thời lượng và gán ứng viên. |
| Điều chỉnh câu hỏi theo ngữ cảnh | Câu 3 dùng JD hoặc CV đã chọn; câu 4 hỏi nối dựa trên câu trả lời trước. Câu 1, 2 và 5 dùng mẫu cố định. |
| Thử phỏng vấn bằng giọng nói | [Admin](https://openinterview-three.vercel.app/admin) cấp quota Voice theo phòng. Ứng viên có thể sửa bản chép lời trước khi gửi hoặc quay lại gõ văn bản. |
| Kiểm tra dẫn chứng trong báo cáo | HR mở trích dẫn để đối chiếu với câu trả lời gốc. Kết thúc sớm không tạo báo cáo. |

## Kiến trúc

### Xử lý phỏng vấn

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/architecture/diagrams/system-processing/system-processing-dark.png">
    <img src="docs/architecture/diagrams/system-processing/system-processing-light.png" width="1200" alt="Luồng từ tạo phòng và cấp quota đến phỏng vấn năm câu và báo cáo cho HR">
  </picture>
</p>

### RAG và guardrails

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/architecture/diagrams/rag-guardrail/rag-guardrail-dark.png">
    <img src="docs/architecture/diagrams/rag-guardrail/rag-guardrail-light.png" width="1200" alt="Luồng lọc CV, truy xuất ngữ cảnh cho câu 3 và kiểm tra câu hỏi trước khi hiển thị">
  </picture>
</p>

| Giai đoạn | Cách hoạt động |
| --- | --- |
| Chuẩn bị CV | Trích văn bản từ CV mẫu, lọc tín hiệu chỉ dẫn rồi chia thành các đoạn. Không lưu PDF gốc. |
| Truy xuất cho câu 3 | Xếp hạng theo từ khóa mặc định; có thể dùng pgvector khi bật. Không có đoạn phù hợp thì dùng JD. |
| Tạo câu hỏi | Chỉ câu 3 và 4 có thể gọi Gemini. Đề xuất không hợp lệ, hết quota hoặc lỗi dịch vụ thì dùng câu hỏi theo quy tắc. |

### Triển khai production

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/architecture/diagrams/deployment/deployment-dark.png">
    <img src="docs/architecture/diagrams/deployment/deployment-light.png" width="1200" alt="Next.js trên Vercel gọi FastAPI trên Render, kết nối PostgreSQL trên Supabase; GitHub Actions và Terraform điều phối phát hành">
  </picture>
</p>

Next.js trên Vercel chuyển tiếp yêu cầu API sang FastAPI trên Render. FastAPI dùng PostgreSQL trên Supabase. GitHub Actions kiểm tra phiên bản và trạng thái API trên Render trước khi phát hành frontend trên Vercel.


## Đánh giá offline

Với cùng JD mẫu `Build and evaluate RAG applications.`, bài kiểm thử thay đổi CV giả lập và quan sát câu kỹ thuật:

| Nguồn ngữ cảnh | Kết quả quan sát |
| --- | --- |
| Chỉ JD, hoặc CV không có dữ liệu phù hợp | Câu hỏi chỉ dựa trên JD. |
| CV có dự án phân loại tài liệu bằng PyTorch | Câu hỏi có thể nhắc đến PyTorch. |
| CV có dự án tìm kiếm bằng FastAPI | Câu hỏi có thể nhắc đến FastAPI. |

[Báo cáo đánh giá](docs/ai/rag-evaluation-results.md) ghi nhận **14/14 ca offline đạt**. Đây là kết quả trên bộ ca regression, không phải benchmark chất lượng Gemini hay truy xuất vector khi chạy live.

## Cài đặt

Yêu cầu **Node.js 24** và **Python 3.12**.

```sh
npm ci
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-test.txt
```

## Chạy nhanh

```sh
npm run dev:local
```

Mở [localhost:3000](http://127.0.0.1:3000/). Lệnh này chỉ chạy web, không cần khóa AI. Để đăng nhập và vào phòng trên máy local, [cấu hình PostgreSQL và Google OAuth](docs/contributing/google-auth.md), dừng web đang chạy rồi dùng `npm run test:auth`.

## Kiểm thử và vận hành

```sh
bash scripts/dev.sh test
node --test tests/*.test.mjs
.venv/bin/python -m tests.test_rag_comparison
```

- [Trạng thái API](https://openinterview-api.onrender.com/health) · [Kết nối database](https://openinterview-api.onrender.com/ready). Render có thể khởi động chậm ở lần truy cập đầu.
- [GitHub Actions](https://github.com/apase95/OpenInterview/actions/workflows/ci.yml?query=branch%3Amain): mở **Summary** của lần chạy trên `main` để đối chiếu commit frontend và backend.

## Tài liệu

- [Hướng dẫn demo và giới hạn](docs/ai/interviews.md)
- [Phát triển local, Docker và kiểm thử](docs/contributing/development.md)
- [Triển khai, cấu hình secrets và phê duyệt](docs/deployment.md)
