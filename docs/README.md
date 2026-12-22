# OpenInterview · Phạm vi và lộ trình

## Tài liệu theo công việc

- [Chạy web](../README.md) · [Phát triển và kiểm thử](contributing/development.md) · [Google OAuth](contributing/google-auth.md)
- [Kiến trúc](architecture/system-architecture.md) · [API và dữ liệu](architecture/api-data-contract.md)
- [Terraform, GitHub Secrets và phát hành](deployment.md)
- [Kiểm thử AI và Voice](ai/verification.md) · [Quy ước đóng góp](contributing/conventions.md)

## MVP · [Hướng dẫn demo và đánh giá](ai/interviews.md)

- Admin kiêm HR: nhập JD, tạo phòng, gửi link mời, xét duyệt Voice và tự cấp hạn mức.
- Ứng viên: phỏng vấn bằng văn bản mặc định, chọn tiếng Việt hoặc tiếng Anh. Chỉ dùng mic khi được duyệt và đồng ý.
- CV: dùng mẫu mặc định. Chỉ nhận PDF thật khi đã có cơ sở xử lý, quyền truy cập, thời hạn xóa và điều khoản nhà cung cấp phù hợp.
- AI: hỏi theo giai đoạn, tối đa hai câu kỹ thuật. Câu đầu dựa trên CV hoặc JD, câu sau đào sâu câu trả lời.
- Báo cáo: tóm tắt kỹ năng, điểm mạnh, thông tin còn thiếu và dẫn chứng. Không xếp hạng hay kết luận đậu/rớt.

## Việc tiếp theo

- [x] Hạ tầng, đăng nhập Google và quy trình duyệt phát hành.
- [x] Phỏng vấn theo tài khoản, quota, báo cáo có trích dẫn và Voice từng lượt trên trình duyệt.
- [x] Truy xuất CV mẫu và kiểm thử pgvector với embedding giả lập.
- [ ] Đo chất lượng Gemini live và độ trễ Voice trên thiết bị thật. LiveKit Agent vẫn là bản thử nghiệm local.
- [ ] Chỉ xem xét CV thật sau khi có quy trình bảo mật, xóa dữ liệu và đánh giá nhà cung cấp.
