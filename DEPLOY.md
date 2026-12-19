# Hướng dẫn Deploy Public Kotoba (Web + Backend Spring Boot + MySQL + WebSocket/FaceTime)

Ứng dụng Kotoba đóng gói **Frontend tĩnh (`static/`) + Backend Spring Boot 4.2 (Java 17) + WebSocket Realtime (`/ws/realtime`)** thành **1 Docker container duy nhất** kết nối tới **MySQL 8.4**.

> [!IMPORTANT]
> **Bắt buộc HTTPS cho FaceTime / Camera / Micro / Chia sẻ màn hình:** Trình duyệt chỉ cấp quyền `getUserMedia` / `getDisplayMedia` trên `https://` (hoặc `localhost`). Cả 3 phương án dưới đây đều cấp **HTTPS + WSS (`wss://.../ws/realtime`) tự động**.

---

## Chọn phương án deploy phù hợp

| Phương án | Điểm mạnh | MySQL đi kèm | Thời gian setup |
| :--- | :--- | :--- | :--- |
| **Cách 1: Railway (Khuyên dùng — Nhanh nhất)** | Deploy **Web + Backend + MySQL trong 1 project**, không bị sleep như Render Free, hỗ trợ WebSocket mượt | Railway Managed MySQL (1 click) | ~3 phút |
| **Cách 2: Render + Managed MySQL (Aiven / TiDB)** | Có gói miễn phí cho Web Service + Aiven/TiDB MySQL Free | Aiven Free MySQL hoặc TiDB Cloud | ~5 phút |
| **Cách 3: VPS Linux + Docker Compose (Chủ động nhất)** | Full quyền, không giới hạn sleep/RAM, tự cấp HTTPS bằng Caddy, **chạy được cả TURN server (Coturn)** cho FaceTime qua 4G | MySQL 8.4 container riêng có backup tự động | ~5 phút |

---

## Cách 1: Deploy lên Railway (All-in-One: Web + Backend + MySQL)

Repo đã có sẵn `Dockerfile` và `railway.json` (tự check `/api/health`).

1. **Push code lên GitHub** (đảm bảo thư mục repo gốc chứa `Dockerfile` hoặc đặt **Root Directory** = `it_jp_interview_server`).
2. Vào [railway.com](https://railway.com) → **New Project** → **Deploy from GitHub Repo** → chọn repo của bạn.
3. Trong cùng Project đó, bấm **+ New → Database → Add MySQL** (Railway tạo sẵn MySQL 8 nội bộ siêu nhanh).
4. Bấm vào Service **Web/Backend** → tab **Variables** → dán các biến sau:

```env
SPRING_PROFILES_ACTIVE=render
COOKIE_SECURE=true
SERVER_FORWARD_HEADERS_STRATEGY=framework
DB_POOL_MAX=8

DB_URL=jdbc:mysql://${{MySQL.MYSQLHOST}}:${{MySQL.MYSQLPORT}}/${{MySQL.MYSQLDATABASE}}?useSSL=false&allowPublicKeyRetrieval=true&useUnicode=true&characterEncoding=UTF-8&serverTimezone=Asia/Tokyo
DB_USERNAME=${{MySQL.MYSQLUSER}}
DB_PASSWORD=${{MySQL.MYSQLPASSWORD}}

CARTO_MAP_API_KEY=cb1_5sag_1_f47d6d96d75743d44e126ba7
RTC_STUN_URLS=stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302,stun:stun2.l.google.com:19302
```

5. *(Tùy chọn)* Thêm `AI_API_KEY`, `OPENAI_API_KEY`, `CLOUDINARY_*`, và `RTC_TURN_*` (xem mục 4 bên dưới để gọi FaceTime qua 4G không bị chặn NAT).
6. Vào tab **Settings → Networking → Generate Domain** để lấy link public `https://ten-web.up.railway.app`.
7. Mở `https://ten-web.up.railway.app/api/health` — thấy `{"status":"UP","db":"UP",...}` là thành công!

---

## Cách 2: Deploy lên Render + MySQL Managed (Aiven / TiDB Cloud)

Repo đã cấu hình sẵn `render.yaml` (`region: singapore`, `healthCheckPath: /api/health`).

### Bước 1: Tạo MySQL Public miễn phí
- **Aiven for MySQL** (https://aiven.io — gói Free) hoặc **TiDB Cloud Serverless** (tương thích MySQL 8, gói Free):
  - Tạo database tên `itjp_interview`.
  - Lấy thông tin: `HOST`, `PORT`, `USER`, `PASSWORD`.
  - Ghép thành `DB_URL`:
    ```text
    jdbc:mysql://<HOST>:<PORT>/itjp_interview?sslMode=REQUIRED&useUnicode=true&characterEncoding=UTF-8&serverTimezone=Asia/Tokyo
    ```

### Bước 2: Deploy Web + Backend trên Render
1. Vào [dashboard.render.com](https://dashboard.render.com) → **New → Blueprint** → chọn repo GitHub (nếu repo chứa thư mục ngoài, đặt Root Directory = `it_jp_interview_server`).
2. Render tự đọc `render.yaml` và hỏi nhập các biến bí mật:
   - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` (từ Bước 1)
   - `AI_API_KEY`, `OPENAI_API_KEY`, `CLOUDINARY_*` (tùy chọn)
   - `RTC_TURN_URL`, `RTC_TURN_USERNAME`, `RTC_TURN_CREDENTIAL` (tùy chọn, khuyên dùng cho FaceTime qua 4G)
3. Bấm **Apply** → chờ Docker build (~2–3 phút) → kiểm tra `https://<service>.onrender.com/api/health`.

> [!NOTE]
> Render Free sẽ sleep sau 15 phút không có truy cập (khiến WebSocket ngắt khi không có ai mở web). Nếu muốn chạy 24/7 ổn định cho phòng học & FaceTime, dùng **Railway**, **Render Starter**, hoặc **VPS (Cách 3)**.

---

## Cách 3: Deploy lên VPS Linux (Ubuntu 22.04/24.04) — Web + Backend + MySQL 8.4 + Auto-HTTPS + Coturn TURN

Phù hợp nhất khi có nhiều người dùng thật (DigitalOcean, Vultr, Hetzner, Viettel/VNPT VPS từ 2GB RAM).

### Bước 1: Chuẩn bị VPS & Domain
1. Trỏ bản ghi DNS **A** của domain (ví dụ `kotoba.yourdomain.com`) về IP công khai của VPS.
2. Mở tường lửa trên VPS:
   ```bash
   sudo ufw allow 22/tcp
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw allow 443/udp
   # Chỉ cần mở thêm 3 dòng dưới nếu bật Coturn TURN cho FaceTime qua 4G:
   sudo ufw allow 3478/tcp
   sudo ufw allow 3478/udp
   sudo ufw allow 49160:49200/udp
   sudo ufw enable
   ```
3. Cài Docker Engine + Docker Compose plugin:
   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo usermod -aG docker $USER
   ```

### Bước 2: Cấu hình `.env` & Deploy 1 lệnh
```bash
git clone <YOUR_GITHUB_REPO_URL> kotoba
cd kotoba/it_jp_interview_server   # nếu repo có thư mục con này
cp .env.example .env
nano .env
```

Điền tối thiểu:
- `DOMAIN=kotoba.yourdomain.com`
- `DB_PASSWORD=<chuỗi ngẫu nhiên dài, tạo bằng: openssl rand -base64 32>`
- `DB_ROOT_PASSWORD=<chuỗi ngẫu nhiên khác>`
- `AI_API_KEY` / `OPENAI_API_KEY` / `CLOUDINARY_*` (nếu dùng AI & upload cộng đồng)

Chạy script deploy tự động:
```bash
chmod +x deploy/deploy-vps.sh deploy/backup-mysql.sh
./deploy/deploy-vps.sh
```

Script sẽ tự động:
1. Khởi chạy **MySQL 8.4** (cấu hình UTF8MB4 chuẩn tiếng Nhật & Việt, không lộ cổng `3306` ra ngoài internet).
2. Build và khởi chạy **Backend Spring Boot** (bật sẵn profile `render` để lưu phiên đăng nhập bền vững vào MySQL).
3. Khởi chạy **Caddy 2** tự động xin chứng chỉ SSL Let's Encrypt cho `https://<DOMAIN>` và proxy WebSocket `wss://<DOMAIN>/ws/realtime`.
4. Kiểm tra `/api/health` xác nhận App + MySQL đều `UP`.

### Bước 3: Lên lịch tự động Backup MySQL hằng ngày (3h sáng)
```bash
(crontab -l 2>/dev/null; echo "0 3 * * * $(pwd)/deploy/backup-mysql.sh >> /var/log/kotoba-backup.log 2>&1") | crontab -
```

---

## 4. Bật TURN Server cho FaceTime hoạt động 100% qua mạng 4G & Firewall công ty

Mặc định WebRTC dùng Google STUN miễn phí (hoạt động tốt ở Wi-Fi gia đình/LAN). Để gọi FaceTime mượt qua **4G/5G CGNAT** hoặc **mạng công ty Nhật**, chọn 1 trong 2 cách:

- **Cách nhanh (không cần VPS — dùng được cho cả Railway/Render):** Tạo tài khoản miễn phí tại **Metered.ca Open Relay** hoặc **Cloudflare Calls TURN**, lấy thông tin rồi dán vào env:
  ```env
  RTC_TURN_URL=turn:global.relay.metered.ca:443?transport=tcp
  RTC_TURN_USERNAME=<username>
  RTC_TURN_CREDENTIAL=<credential>
  ```
- **Cách tự host trên VPS (miễn phí 100%):** Trong `.env` trên VPS, thêm:
  ```env
  ENABLE_LOCAL_TURN=true
  RTC_TURN_URL=turn:kotoba.yourdomain.com:3478
  RTC_TURN_USERNAME=kotoba
  RTC_TURN_CREDENTIAL=<mật khẩu TURN mạnh>
  ```
  Sau đó chạy lại `./deploy/deploy-vps.sh` (tự động bật container `coturn`).

---

## 5. Checklist kiểm tra sau khi deploy public

1. `GET https://<DOMAIN>/api/health` → trả về HTTP `200` với `{"status":"UP","db":"UP"}`.
2. Đăng ký / đăng nhập tài khoản → F5 tải lại trang vẫn giữ phiên đăng nhập (chứng tỏ MySQL `SPRING_SESSION` + cookie `__Host-KOTOBA_SESSION` hoạt động đúng).
3. Vào **Gọi Kaiwa Realtime** → góc trên hiện `🟢 Realtime WebSocket đã kết nối` (`wss://` thành công).
4. Thử mở 2 thiết bị khác mạng (Wi-Fi + 4G) gọi 1-1 → vào **⚙ Thiết bị** xem RTT / Loss / loại kết nối (`P2P STUN` hoặc `TURN Relay`).
