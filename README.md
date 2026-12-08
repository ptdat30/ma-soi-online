# Ma Sói Đêm Trăng — Quản Trò Tự Động (Multiplayer)

Ứng dụng web chơi Ma Sói theo thời gian thực (Socket.IO), dùng bộ **17 lá bài** trong thư mục `NhanVat/`, hỗ trợ cả **điện thoại** lẫn **máy tính**.

## Tính năng chính
- **2 chế độ chơi**:
  - **Im Lặng Chơi Online**: Chat chữ trong game (Chat Làng, Bầy Sói, Hồn Ma); người bị *Người Phù Phép* chọn sẽ bị khóa chat trong ngày.
  - **Quản Trò Thực Tế**: Nói chuyện trực tiếp hoặc qua Discord/Voice; máy tự đọc lời Quản Trò tiếng Việt và chỉ bật thao tác cho vai đang thức dậy ban đêm.
- **Setup nhanh theo số người (4–24 người)** với 3 phong cách (`Cân Bằng Chuẩn`, `Đấu Trí Sâu`, `Hỗn Loạn / Tâm Lý`) và tính điểm cân bằng tự động theo lá bài.
- **Setup theo sở thích**: Tự do tăng/giảm 17 nhân vật, sắp xếp thứ tự ghế ngồi (cho *Sói Đầu Đàn* giết 2 người kề nhau), mời bạn bè bằng **Link** hoặc **Mã QR**.

---

## Cách Deploy lên mạng (miễn phí, chơi mọi lúc trên điện thoại & máy tính)

> Lưu ý: Game dùng **WebSocket (Socket.IO)** và giữ trạng thái phòng chơi liên tục trên RAM, nên hãy deploy lên **Render**, **Railway**, hoặc **Fly.io** (không dùng Vercel/Netlify vì serverless không giữ WebSocket lâu dài).

### Cách 1: Deploy miễn phí lên Render (Khuyên dùng, 3 phút)
Dự án đã có sẵn file `render.yaml`:
1. Đưa toàn bộ thư mục `MaSoi` lên một repo GitHub (đã có sẵn `.gitignore`).
2. Đăng nhập [render.com](https://render.com) -> **New +** -> **Blueprint** (hoặc **Web Service**).
3. Chọn repo GitHub của bạn -> Render tự nhận cấu hình từ `render.yaml`:
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npm start`
4. Bấm **Deploy**. Sau ~2 phút bạn sẽ có link `https://<ten-app>.onrender.com` để cả nhóm mở trên điện thoại 4G/WiFi hoặc máy tính chơi chung!

*(Mẹo: Bản Free của Render sẽ ngủ sau 15 phút không có người dùng, khi mở lại lần đầu đợi khoảng 30 giây để server thức dậy.)*

### Cách 2: Deploy bằng Railway hoặc Docker (Fly.io / VPS)
Dự án đã có sẵn `Dockerfile` tối ưu multi-stage:
- Trên **Railway**: Kết nối repo GitHub -> Railway tự nhận `Dockerfile` hoặc `npm run build` + `npm start`.
- Trên **Fly.io** hoặc VPS có Docker:
  ```bash
  docker build -t masoi-online .
  docker run -d -p 3001:3001 --name masoi masoi-online
  ```

### Cách 3: Chạy trên máy tính & chơi tức thì qua Internet (Cloudflare Quick Tunnel)
Nếu bạn không muốn đưa code lên GitHub:
1. Build và bật server trên máy bạn:
   ```powershell
   npm run build
   npm start
   ```
2. Mở một cửa sổ terminal khác và dùng `cloudflared` (miễn phí, không cần tài khoản):
   ```powershell
   cloudflared tunnel --url http://localhost:3001
   ```
3. Gửi link `https://...trycloudflare.com` cho bạn bè là điện thoại ở bất kỳ đâu cũng vào chơi ngay được!
