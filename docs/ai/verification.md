# Kiểm thử AI và Voice

## Offline — không gọi nhà cung cấp

- Chạy từ thư mục gốc sau khi [cài đặt](../../README.md).
- `.venv/bin/python -m backend.ai_verify`: kiểm tra quyết định của Controller với [20 tình huống giả lập](../../fixtures/ai/cases.json).
- `.venv/bin/python -m backend.voice_baseline`: in kế hoạch đo âm thanh, không tạo audio.
- `bash scripts/dev.sh test`: chạy bộ kiểm thử Python, gồm kiểm tra consent, ghi âm và lỗi nhà cung cấp.

## Live — có thể tính phí

- Chỉ dùng dữ liệu giả và `.env` riêng. Không chạy các lệnh này trong CI mặc định.
- `.venv/bin/python -m tests.provider_smoke`: kiểm tra truy cập từng dịch vụ.
- `.venv/bin/python -m backend.ai_verify --live`: thử STT, TTS và Gemini qua HTTPS, không kiểm tra streaming qua trình duyệt.
- `.venv/bin/python -m backend.voice_baseline --live`: tạo mẫu âm thanh để đo thời gian.
- `npm run test:voice`: thử hội thoại qua LiveKit. Xem [hướng dẫn local](../contributing/development.md).

## Đọc kết quả

- `artifacts/ai/<run-id>/`: xem `summary.md`, `manifest.json` và `cases.json`. Với lần chạy live, xem thêm `providers.json` và điền `listening-review.md` sau khi nghe.
- Mốc đối chiếu `20261107T130859Z-0d96004c`: 20/20 tình huống offline, 8 yêu cầu live thành công. Chưa đánh giá phát âm, streaming, chất lượng báo cáo hoặc khả năng chống prompt injection tổng quát.
- Khi đổi model, so sánh tên riêng, số và từ phủ định. Không dùng một lần gọi API thành công làm tiêu chí chất lượng.

## Chẩn đoán Voice

- `LOCAL_VOICE_METRICS=true`: bật đo thời gian trên worker. Đây không phải độ trễ từ mic đến loa.
- `LOCAL_VOICE_RECORDING=false` là mặc định. Muốn ghi, bật trên cả API và worker, khởi động lại và xác nhận riêng việc ghi âm trước khi bắt đầu.
- `voice-capture-*/replay.wav`: kênh trái là người dùng, kênh phải là AI. `transcript.json` ghi nội dung tạo ra, không chứng minh người dùng đã nghe hết.
- Giữ riêng audio, transcript và `events.jsonl`. Không commit hoặc gửi kèm lỗi. Chỉ xóa đúng thư mục phiên của mình sau khi worker đã dừng.
