# Demo phỏng vấn và đánh giá

## Chạy thử trong 5 phút

1. Đăng nhập Google để tạo tài khoản. Người vận hành cấp riêng quyền `hr` cho một campaign và `admin` theo ID đã xác minh. Không cấp quyền dựa trên đường dẫn hoặc người đăng nhập đầu tiên.
   - Avatar → **Edit profile** cho phép lưu tên hiển thị, chức danh và CV giả lập riêng. Hồ sơ chỉ lưu văn bản đã trích xuất, không lưu PDF. Chọn **Remove CV → Save changes** để xóa. Avatar lấy từ Google khi đăng nhập lại.
   - Trước khi bắt đầu, chọn **JD only** (mặc định), CV hồ sơ hoặc CV phòng nếu có. Không đổi nguồn giữa phiên. Nếu CV hồ sơ bị xóa trước câu kỹ thuật, hệ thống chỉ dùng JD. Vector CV hồ sơ không lưu vào cache phòng.
2. Mở [HR](https://openinterview-three.vercel.app/hr), chọn campaign, vị trí **AI Engineer**, ngôn ngữ **Vietnamese**, nhập email đã đăng nhập. JD mẫu: `Build Python APIs, retrieve evidence with PostgreSQL and evaluate RAG.` Chọn CV mẫu hoặc bỏ trống. Chỉ dùng dữ liệu giả.
3. Tạo phòng và chia sẻ link. Phòng mở ngay trong 7 ngày, gắn với một ID tài khoản. Có thể dùng chính tài khoản HR làm ứng viên để demo.
4. Hoặc chọn **Request trial** trong Candidate. [Admin](https://openinterview-three.vercel.app/admin) → Requests duyệt 1–5 lượt phỏng vấn (mặc định 1), mỗi lượt là một phòng riêng có 1–30 phút (mặc định 5). Thời hạn mở phòng 1–30 ngày, mặc định 7. Đồng hồ bắt đầu khi có câu hỏi đầu tiên, không dừng khi đóng tab, không vượt thời hạn phòng. Server từ chối câu trả lời và Voice quá hạn.
   - Mỗi lượt dùng thử mặc định có tối đa 5 câu do AI tạo và 0 câu trả lời Voice. Phòng do HR tạo mặc định cả hai bằng 0. Tab Rooms cho phép điều chỉnh các giới hạn mà không đặt lại số đã dùng. Không cần bật Gemini để thử bằng văn bản.
5. Mở phòng, đọc thông báo, bắt đầu và trả lời lần lượt: giới thiệu → kinh nghiệm → kỹ thuật → đào sâu → kết thúc. Thử trả lời `Tôi chưa từng dùng Redis` ở câu 3 để xem câu 4 thay đổi. Gửi câu 5 rồi tải lại HR để xem trích dẫn. Kết thúc sớm không tạo báo cáo.

## Cơ chế và giới hạn

- `POST /api/workspace/interviews` tạo phòng; `GET` chỉ trả phòng thuộc campaign có quyền. `GET/POST /api/workspace/quotas` dành cho Admin, không trả CV hay hội thoại. Ứng viên gọi `/api/workspace/interviews/{sessionId}`; `index` phải khớp số lượt đã lưu. Khóa hàng PostgreSQL ngăn ghi đúp khi gửi đồng thời.
- Không có khóa hoặc hết quota: dùng câu hỏi theo quy tắc. Live cần `INTERVIEW_LIVE=true`, `GEMINI_API_KEY` riêng thuộc project **không có thanh toán** và quota phòng. Không đưa khóa vào frontend. `GEMINI_MODEL` mặc định `gemini-2.5-flash`; xác nhận model còn miễn phí trước khi bật. Một lượt AI là một lần thử tạo câu hỏi, không phải một API request. Lỗi provider chuyển về câu hỏi dự phòng, không tự thử lại trong lượt đó.
- CV văn bản hoặc PDF có lớp chữ (≤1 MiB, ≤5 trang). Không lưu file gốc. Chỉ câu 3 cần truy xuất: tối đa 6 đoạn × 600 ký tự, lấy 3 đoạn gần JD. Khi bật live, một batch embedding bổ sung có thể gửi đoạn CV mẫu và JD tới Google. Không có pgvector hoặc dịch vụ lỗi thì xếp theo từ chung. Không có CV thì dùng JD. Câu 4 dựa trên câu trả lời, không gửi transcript đi embedding.
- Cài extension `vector` trong schema `extensions` hoặc `public` trước khi chạy `backend/migrations/005_vectors.sql` trong một transaction bằng chủ bảng sau migration 004. Cấp USAGE trên schema chứa extension và chỉ cấp CREATE tạm thời khi cần. Kiểm tra RLS và thu hồi CREATE sau đó. Không chạy seed trên production.
- Gemini nhận ngôn ngữ, mục tiêu giai đoạn và thuật ngữ lọc được, không nhận nguyên văn câu trả lời. Pydantic, danh sách từ và kiểm tra chủ đề loại đề xuất sai. Cách này ưu tiên an toàn, có thể bỏ sót kỹ năng lạ. Báo cáo trích câu từ transcript, số lượt bắt đầu từ 1; không kết luận năng lực hoặc quyết định tuyển dụng.
- Voice trình duyệt: `/voice` giữ một lượt trước khi đọc câu hỏi và mở mic. Trình duyệt có thể gửi âm thanh tới dịch vụ nhận dạng của hãng. Hủy hoặc lỗi vẫn tính lượt đã giữ. Sửa transcript trước khi gửi, hoặc gõ văn bản. Đây không phải LiveKit Agent thời gian thực.
- Hết hạn phòng không xóa dữ liệu. Chưa có quy trình lưu giữ/xóa theo chính sách, cách ly tenant cấp tổ chức hay phê duyệt CV thật. Chỉ demo với dữ liệu giả; ranh giới hiện tại là campaign và tài khoản.

## Kiểm chứng có thể chạy lại

| Lệnh từ thư mục gốc | Tiêu chí |
|---|---|
| `.venv/bin/python -m unittest tests.test_interview_engine tests.test_interview_rag` | 5 giai đoạn × 2 ngôn ngữ, so sánh có/không CV, chống chỉ dẫn giả, câu sai schema, trích dẫn đúng lượt và fallback khi provider lỗi |
| `.venv/bin/python tests/verify_auth.py` | PostgreSQL + pgvector trong Docker: phân quyền, CSRF, 2 yêu cầu đồng thời chỉ cấp 1 lượt Voice, 5 câu chỉ truy xuất 1 lần, báo cáo và cache vector |
| `node --test tests/*.test.mjs` | Giao diện, từ chối mic, hủy Voice và chuyển sang văn bản |

Các phép thử dùng dữ liệu tổng hợp, embedding và phản hồi Gemini giả lập. Đây là kiểm tra tính đúng của luồng, không phải benchmark chất lượng Gemini, độ chính xác giọng nói hoặc thời gian phản hồi production.
