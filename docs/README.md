# OpenInterview · Phạm vi và lộ trình

## Tài liệu theo công việc

- [Chạy web](../README.md) · [Phát triển và kiểm thử](contributing/development.md) · [Google OAuth](contributing/google-auth.md)
- [Kiến trúc](architecture/system-architecture.md) · [API và dữ liệu](architecture/api-data-contract.md)
- [Kiểm thử AI và Voice](ai/verification.md) · [Quy ước đóng góp](contributing/conventions.md)

## MVP dự kiến

- Admin kiêm HR: nhập JD, tạo phòng, gửi link mời, xét duyệt Voice và tự cấp hạn mức.
- Ứng viên: phỏng vấn bằng văn bản mặc định, chọn tiếng Việt hoặc tiếng Anh. Chỉ dùng mic khi được duyệt và đồng ý.
- CV: dùng mẫu mặc định. Chỉ nhận PDF thật khi đã có cơ sở xử lý, quyền truy cập, thời hạn xóa và điều khoản nhà cung cấp phù hợp.
- AI: hỏi theo giai đoạn, tối đa hai câu kỹ thuật. Câu đầu dựa trên CV hoặc JD, câu sau đào sâu câu trả lời.
- Báo cáo: tóm tắt kỹ năng, điểm mạnh, thông tin còn thiếu và dẫn chứng. Không xếp hạng hay kết luận đậu/rớt.

## Việc tiếp theo

- [ ] **Hạ tầng:** dùng Terraform cho Vercel, Render và Supabase. Tách secrets khỏi Git, bảo vệ state và kiểm tra gói miễn phí trước khi tạo tài nguyên.
- [ ] **Triển khai:** cấu hình CI/CD, HTTPS, Google OAuth và kiểm tra `/health`, `/ready` trên môi trường đích.
- [ ] **Phỏng vấn văn bản:** nối Controller với Gemini, quản lý phòng, quyền, hạn mức và lưu lượt trả lời theo công ty.
- [ ] **CV và báo cáo:** thêm truy xuất theo JD, kiểm tra bằng chứng và so sánh với cách đưa toàn bộ CV vào ngữ cảnh.
- [ ] **Voice:** dùng chung Controller với văn bản, triển khai Agent bằng LiveKit CLI, dừng khi hết hạn mức.
