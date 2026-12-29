# Kotoba — Japanese for Everyone

Nền tảng web học tiếng Nhật chuyên ngành IT, ôn luyện JLPT và hỗ trợ công việc thực tế tại Nhật Bản.  
Backend xây dựng bằng **Java 17 + Spring Boot 4.2.0** kết hợp **MySQL** và **WebSocket**; Frontend sử dụng **HTML/CSS/JavaScript thuần** tổ chức theo từng module chức năng, giao tiếp với máy chủ qua REST API và WebSocket realtime.

---

## Mục lục

- [Tính năng nổi bật](#tính-năng-nổi-bật)
- [Công nghệ sử dụng](#công-nghệ-sử-dụng)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Chạy dự án ở Local](#chạy-dự-án-ở-local)
- [Cấu hình biến môi trường](#cấu-hình-biến-môi-trường)
- [Triển khai Production](#triển-khai-production)
- [Nhóm API chính](#nhóm-api-chính)
- [Kiểm thử & Đóng gói](#kiểm-thử--đóng-gói)

---

## Cấu trúc mã nguồn Java

Backend được tổ chức theo tính năng để các thành phần liên quan nằm gần nhau, thay vì gom tất cả controller, service, entity và repository vào các thư mục dùng chung:

```text
com.example.it_jp_interview_server/
├── account/       # Tài khoản, hồ sơ, xác thực
├── ai/            # Gia sư, hội thoại và tích hợp AI
├── analytics/     # Sự kiện phân tích
├── career/        # Phỏng vấn, mail và Nippo
├── community/     # Bài viết, bình luận và chia sẻ
├── gamification/  # Điểm thưởng, streak, bảng xếp hạng
├── jlpt/          # Đề thi và nội dung JLPT
├── kaiwa/         # Hội thoại và realtime
├── kanji/         # Tra cứu và luyện Kanji
├── shared/        # Thành phần dùng chung và dữ liệu bảo vệ
├── study/         # Phòng học
├── translation/   # Bài luyện dịch và dịch vụ tiếng Nhật
├── vocabulary/    # Từ điển, sổ từ và flashcard
└── config/        # Cấu hình toàn ứng dụng
```

Trong mỗi feature package, các lớp được chia tiếp theo vai trò: `api`, `domain`, `persistence` và `service`. Ví dụ, API, entity, repository và nghiệp vụ từ vựng đều nằm trong `vocabulary/`. Package gốc chứa lớp khởi động Spring Boot để component, entity và repository scanning bao phủ các module con.

## Tính năng nổi bật

### 1. Từ vựng, Flashcard & Quizlet-Anki Studio
- **Quản lý sổ từ cá nhân**: Tạo/sửa tên sổ từ, thêm/chỉnh sửa từng thẻ từ vựng (từ gốc, Hiragana, nghĩa Việt, âm Hán Việt, câu ví dụ), tự tạo ví dụ bằng AI (Cohere) hoặc tra cứu trực tiếp qua **Jisho API**.
- **Nhập dữ liệu hàng loạt**: Hỗ trợ import từ file **CSV, TSV, TXT, PDF** (trích xuất văn bản bằng Apache PDFBox; có tùy chọn AI tự nhận diện cột khi file không đúng thứ tự chuẩn).
- **Flashcard tương tác**: Hỗ trợ vuốt/kéo thẻ kiểu Quizlet (**Thuộc / Chưa thuộc**), phóng to toàn màn hình, điều khiển bàn phím, hiển thị âm Hán Việt nổi bật và lưu tiến trình học để tiếp tục ở phiên sau.
- **Học & Luyện thi (Anki SM-2)**:
  - **Học thích ứng (Learn)**: Chọn chế độ trắc nghiệm hoặc tự gõ nghĩa, so khớp gần nghĩa thông minh, tùy chỉnh số lượng câu và giới hạn thời gian mỗi câu.
  - **Nghe chép chính tả & Điền từ**: Nghe câu ví dụ, ẩn từ cần ôn để người học tự gõ lại.
  - **Kanji → Hiragana**: Luyện gõ cách đọc chuẩn bằng Hiragana hoặc trắc nghiệm.
  - **Kiểm tra trộn đề (Test)** & **Minigame** (*Thiên Thạch Hán Tự*, *Trảm Ma Ngữ Vượng*, *Phản xạ nhanh*, *Ghép thẻ siêu tốc*).

### 2. Học Kanji Tương Tác
- Bộ lọc theo cấp độ **JLPT N5 → N1**, tìm kiếm bằng bàn phím hoặc **vẽ nét bằng chuột / cảm ứng**.
- Hai chế độ hiển thị: **Dạng lưới** (đánh dấu màu xanh cho chữ đã thuộc) và **Flashcard trượt trái/phải**.
- Xem chi tiết từng chữ Kanji: thứ tự nét viết động, âm On, âm Kun, âm Hán Việt và các từ vựng ghép liên quan kèm nghĩa tiếng Việt.
- Tạo bài **kiểm tra Kanji** theo danh sách chữ tùy chọn hoặc ngẫu nhiên từ các chữ đã học, tùy chỉnh số câu và thời gian.

### 3. Ngữ pháp JLPT N5–N1
- Tích hợp sẵn **156 mẫu N2** và **180 mẫu N1** (các cấp độ N5, N4, N3 đang tiếp tục được bổ sung).
- Phân trang 10 mẫu/trang, tìm kiếm nhanh theo **tiếng Nhật hoặc Romaji**, kèm chip gợi ý theo từng cấp độ.
- Xem chi tiết ngay trong trang (inline) với 4 mục:
  1. Cấu trúc ngữ pháp
  2. Hoàn cảnh sử dụng
  3. Câu ví dụ kèm phát âm & dịch nghĩa
  4. Các mẫu dễ gây nhầm lẫn (có nút nhảy nhanh sang mẫu liên quan)

### 4. Thi thử JLPT (Mock Exam)
- Luyện đề theo cấu trúc JLPT các cấp độ và từng kỹ năng: **Từ vựng (GOI), Ngữ pháp, Đọc hiểu, Nghe hiểu**.
- Hỗ trợ highlight nội dung, ghi chú, nộp bài và xem đáp án kèm giải thích chi tiết.

### 5. Luyện dịch đoạn văn (Translation)
- Tạo bài luyện dịch theo cấp độ JLPT và thể loại (**Đoản văn, Trung văn, Trường văn, Bài báo**) với hạn mức miễn phí mỗi ngày hoặc mở thêm bằng xu.
- Tự động gắn **Furigana** (dùng **Kuromoji IPADIC**) với nút bật/tắt linh hoạt, lưu lịch sử bài dịch theo ngày.
- AI chấm điểm, sửa lỗi chi tiết và phân tích cấu trúc ngữ pháp/từ vựng theo cấp độ.

### 6. Phỏng vấn IT & Gia sư AI
- **Luyện phỏng vấn IT**: Ngân hàng câu hỏi theo nhóm kỹ năng (Phát triển phần mềm, Cloud, Hạ tầng, Helpdesk, Quản lý dự án, Văn hóa làm việc tại Nhật), theo dõi % hoàn thành bộ câu hỏi. AI nhận xét câu trả lời và hỗ trợ soạn câu trả lời mẫu để người dùng chỉnh sửa, lưu lại.
- **Gia sư AI (Box chat nổi)**: Xuất hiện xuyên suốt các màn hình học tập, giới hạn lượt hỏi miễn phí mỗi ngày và hỗ trợ dùng xu khi vượt hạn mức.

### 7. Phòng học chung & Kaiwa FaceTime Realtime
- **Phòng học chung**: Đồng bộ trạng thái thành viên realtime qua WebSocket (`/ws/realtime`), bản đồ tàu Shinkansen chạy theo đồng hồ đếm ngược (Leaflet + Carto) và tự dọn phòng khi không còn người tham gia.
- **Kaiwa FaceTime**: Ghép cặp ngẫu nhiên luyện nói tiếng Nhật (màn hình tìm trận đếm giây) hoặc tạo/tham gia phòng nhiều người (chủ phòng duyệt yêu cầu vào phòng và quản lý thành viên), truyền âm thanh/video qua **WebRTC** (hỗ trợ STUN/TURN và chế độ P2P/SFU).

### 8. Công việc chuẩn Nhật (Mail & Nippo)
- **Soạn Mail chuẩn Nhật**: Mẫu email công việc, chào hỏi, kính ngữ (Keigo) và hỗ trợ AI tinh chỉnh văn phong.
- **Lịch viết Nippo (Báo cáo ngày)**: Tự động sinh báo cáo ngày bằng tiếng Nhật (kèm bản tóm tắt tiếng Việt) theo bộ quy tắc riêng của từng người phụ trách trong thư mục `nippo_rule/` (`katsumata`, `shiho`, `itoga`, `izokami`, `kubota`), tự động tính tỷ lệ đạt mục tiêu và tùy chọn kế hoạch ngày tiếp theo.

### 9. Cộng đồng, Tài khoản & Gamification
- **Cộng đồng**: Chia sẻ sổ từ công khai (thống kê lượt dùng, xem danh sách sổ từ theo tác giả), diễn đàn bài viết/bình luận, thích/theo dõi, thông báo realtime khi có người lưu sổ từ, upload ảnh/tài liệu lên **Cloudinary**.
- **Tài khoản & Bảo mật**: Đăng ký/đăng nhập thường (mật khẩu mã hóa BCrypt) hoặc đăng nhập bằng **Google (OAuth)**, upload ảnh đại diện lên Cloudinary, bảo vệ CSRF bằng `X-CSRF-TOKEN` và session cookie `HttpOnly` / `SameSite=Strict`.
- **Gamification**: Tích lũy **XP**, **Streak điểm danh**, **Xu thưởng**, hệ thống **Rank** theo chủ đề Nhật Bản, **Sổ sưu tập thẻ nhân vật Anime** và **Bảng xếp hạng Top 10** cập nhật realtime.


