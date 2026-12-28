# Kiến trúc OpenInterview

## Đang chạy được ở local

- **Web:** Next.js trong `app/`. `/login` dùng Google OAuth; `/signup` chuyển về `/login`.
- **API:** `backend/workspace.py` và `backend/auth.py` lưu [phòng, phiên và quyền](web-routing.md) trong PostgreSQL.
- **Voice:** `/local-voice` → LiveKit → Deepgram STT → Gemini → ElevenLabs TTS. `backend/worker.py` chạy riêng khi bật thử nghiệm.
- **Controller:** `backend/controller.py` kiểm tra câu hỏi, giới hạn hỏi thêm, nguồn FAQ và lượt đã sửa. Chưa kết nối với Voice Agent.
- **Phỏng vấn:** `backend/interviews.py` kiểm soát phiên, quota và giai đoạn cho cả văn bản và Voice trình duyệt. `interview_engine.py` kiểm tra đề xuất của Gemini và trích dẫn câu trả lời. [Truy xuất CV và giới hạn](../ai/interviews.md).

## Sơ đồ kiến trúc

- Xử lý phỏng vấn: [PNG sáng](diagrams/system-processing/system-processing-light.png) · [PNG tối](diagrams/system-processing/system-processing-dark.png) · [Draw.io](diagrams/system-processing/system-processing.drawio)
- RAG và guardrails: [PNG sáng](diagrams/rag-guardrail/rag-guardrail-light.png) · [PNG tối](diagrams/rag-guardrail/rag-guardrail-dark.png) · [Draw.io](diagrams/rag-guardrail/rag-guardrail.drawio)
- Triển khai: [PNG sáng](diagrams/deployment/deployment-light.png) · [PNG tối](diagrams/deployment/deployment-dark.png) · [Draw.io](diagrams/deployment/deployment.drawio)

## Luồng mục tiêu

- **Trước phiên:** Admin tạo phòng, gắn JD và CV tùy chọn. Backend tách PDF, gọi embedding một lần và lưu vector theo công ty, ứng viên và phiên bản CV.
- **Vào phòng:** API kiểm tra link, thời hạn, quyền và hạn mức. Chỉ cấp token Voice ngắn hạn sau khi duyệt; trình duyệt không giữ API key.
- **Mỗi lượt:** Controller chọn giai đoạn → Gemini đề xuất JSON → kiểm tra schema, nguồn, giới hạn → trả văn bản hoặc phát giọng nói. Không phát trực tiếp nội dung chưa kiểm tra.
- **Câu kỹ thuật:** chỉ truy xuất CV đúng phạm vi. Xem nội dung CV là dữ liệu, không phải chỉ dẫn. Không đủ bằng chứng thì dùng JD.
- **Kết thúc:** dừng Agent, chốt hạn mức và tạo báo cáo từ các lượt hợp lệ. Thông tin ứng viên tự khai không phải dữ kiện đã xác minh.

## Hosting dự kiến

- Vercel chạy Next.js. Đặt `API_BACKEND_URL` thành origin HTTPS của API trước khi build.
- Render chạy FastAPI. `Dockerfile.backend` mặc định chạy stage `api` trên `PORT` của Render, hoặc 8000 ở local.
- Supabase lưu PostgreSQL, pgvector và CV trong bucket riêng tư. Tách quyền theo công ty; không dùng bộ seed thử nghiệm cho production.
- LiveKit Cloud chạy Python Agent. Hết quota Voice thì dừng Voice; chỉ tiếp tục bằng văn bản nếu còn quota LLM.
- Xác minh điều kiện sử dụng và giới hạn chi phí của từng dịch vụ. Không mặc định các gói miễn phí đủ cho dữ liệu thật.
