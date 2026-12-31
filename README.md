# Quản lý tiệm giặt — Giặt Là Cô Ba

Ứng dụng web nội bộ hỗ trợ nhân viên quầy của tiệm **Giặt Là Cô Ba** tạo phiếu giặt, theo dõi tiến độ xử lý, nhận đơn giặt gấp và xem báo cáo doanh thu trong ngày.

## Yêu cầu môi trường

- **Node.js**: `>= 22.13.0` (sử dụng module SQLite tích hợp `node:sqlite`, không cần cài SQLite ngoài).
- **npm**: đi kèm Node.js.
- **Múi giờ**: ứng dụng tính ngày nhận và ngày hẹn trả theo giờ địa phương của máy chạy Node. Nếu triển khai trên Linux/Docker mặc định UTC, đặt `TZ=Asia/Ho_Chi_Minh`.

## Cài đặt, Build và Khởi chạy

```bash
npm install
npm run build
npm start
```

Sau khi chạy `npm start`, mở trình duyệt tại:

- Mặc định: `http://localhost:4310`

> Lưu ý: cần chạy `npm run build` để tạo thư mục giao diện tĩnh `dist/` trước khi chạy `npm start`.

### Chế độ phát triển (Frontend Vite)

Chạy đồng thời server API ở cổng `4310` (`npm start`) và Vite dev server ở cổng `4311` (proxy `/api` sang `http://localhost:4310`):

```bash
npm run dev
```

## Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `4310` | Cổng lắng nghe của Node HTTP server |
| `DB_PATH` | `./shop.db` | Đường dẫn tệp cơ sở dữ liệu SQLite |

## Cơ sở dữ liệu SQLite

- Dữ liệu lưu trong tệp SQLite (`DB_PATH`, mặc định `shop.db` tại thư mục gốc dự án — tệp `.db` nằm trong `.gitignore`, không đưa vào Git).
- Bảng duy nhất: `orders` (`id`, `customer`, `phone`, `service`, `weight`, `total`, `status`, `received_date`, `pickup_date`, `delivered_date`, `express`).
- Lần đầu khởi động trên DB trống, ứng dụng tự nạp 4 phiếu mẫu ban đầu.
- Khi khởi động trên DB cũ chưa có cột `express`, server tự động kiểm tra `PRAGMA table_info(orders)` và chạy migration an toàn, idempotent (`ALTER TABLE orders ADD COLUMN express INTEGER NOT NULL DEFAULT 0`), giữ nguyên toàn bộ dữ liệu cũ với `express = false`.

## Chức năng hiện có

- **Tạo phiếu giặt**: nhập tên khách, số điện thoại (10 chữ số, bắt đầu bằng `0`), chọn dịch vụ, nhập số kg (`> 0` và `<= 100`), tuỳ chọn **Giặt gấp**, xem **Tạm tính** cập nhật tức thì khớp tuyệt đối với giá server lưu.
- **Danh sách & tìm kiếm phiếu**: hiển thị phiếu mới nhất lên đầu, gắn nhãn **GẤP** nổi bật cho phiếu giặt gấp, tìm theo tên khách hoặc số điện thoại và lọc theo trạng thái.
- **Chuyển trạng thái phiếu**: cập nhật tiến độ và huỷ phiếu (khi còn ở trạng thái `Mới nhận`).
- **Báo cáo doanh thu ngày**: hiển thị số phiếu đã trả và tổng doanh thu theo ngày hiện tại.

*(Ghi chú: chức năng xuất CSV đã được gỡ bỏ từ bản gốc; tính năng in phiếu chưa được triển khai.)*

## Bảng giá, Giặt gấp và Ngày hẹn trả

| Dịch vụ (`service`) | Tên hiển thị | Đơn giá |
|---|---|---:|
| `wash` | Giặt | 15.000 đ/kg |
| `wash_dry` | Giặt sấy | 20.000 đ/kg |
| `wash_iron` | Giặt ủi | 30.000 đ/kg |

- **Giảm giá khối lượng**: đơn từ **5 kg trở lên** (`weight >= 5`) được giảm **10%**.
- **Giặt gấp (`express = true`)**: cộng thêm **30%** **sau khi** đã áp dụng giảm giá (nếu đủ điều kiện giảm) và làm tròn nguyên (`Math.round`).
  - Ví dụ 3 kg giặt sấy gấp: `3 × 20.000 × 1,3 = 78.000 đ`.
  - Ví dụ 5 kg giặt sấy gấp: `5 × 20.000 × 0,9 × 1,3 = 117.000 đ`.
- **Ngày hẹn trả**:
  - Phiếu thường (`express = false`): hẹn trả **sau 2 ngày** kể từ ngày nhận.
  - Phiếu gấp (`express = true`): hẹn trả **trong ngày**.
- Logic tính giá dùng chung tại `src/pricing.js` cho cả frontend React và backend Node.

## Trạng thái phiếu giặt

Hệ thống có 5 trạng thái:

- `received` (`Mới nhận`) → `washing` (`Đang giặt`) hoặc `cancelled` (`Đã huỷ`)
- `washing` (`Đang giặt`) → `ready` (`Chờ trả`)
- `ready` (`Chờ trả`) → `delivered` (`Đã trả`, ghi nhận `delivered_date` là ngày hiện tại)

Chuyển đổi sai quy trình trả HTTP `409 Conflict`.

## API chính

- `GET /api/orders?q=&status=`: trả danh sách phiếu theo `id DESC` (mỗi phiếu có trường `express` kiểu boolean).
- `POST /api/orders`: tạo phiếu mới. Body JSON:
  ```json
  {
    "customer": "Nguyễn Văn A",
    "phone": "0901000999",
    "service": "wash_dry",
    "weight": 3,
    "express": true
  }
  ```
  Trường `express` là boolean (`true` / `false`), bỏ trống mặc định là `false` (tương thích ngược với client cũ).
- `POST /api/orders/:id/status`: chuyển trạng thái phiếu (`{ "status": "washing" | "ready" | "delivered" | "cancelled" }`).
- `GET /api/report?date=YYYY-MM-DD`: báo cáo số phiếu đã trả (`count`) và tổng doanh thu (`revenue`) theo ngày (mặc định hôm nay).

## Kiểm thử

Chạy toàn bộ unit test, integration test và migration test (sử dụng `node:test`, khởi động server và tệp SQLite tạm riêng — không ảnh hưởng `shop.db`):

```bash
npm test
```

## Sao lưu và khôi phục cơ sở dữ liệu

Khuyến nghị sao lưu nhất quán SQLite bằng `VACUUM INTO` ra thư mục ngoài repository (tránh copy trực tiếp khi DB đang mở ghi):

```bash
node -e "const {DatabaseSync} = require('node:sqlite'); const db = new DatabaseSync('./shop.db'); db.prepare('VACUUM INTO ?').run('../backups/shop-backup.db'); db.close();"
```

Để kiểm tra toàn vẹn tệp sao lưu:

```bash
node -e "const {DatabaseSync} = require('node:sqlite'); const db = new DatabaseSync('../backups/shop-backup.db', {readOnly: true}); console.log(db.prepare('PRAGMA integrity_check').all()); db.close();"
```

## Tài liệu bàn giao & bằng chứng

- Tài liệu bàn giao kỹ thuật: [docs/handover.md](docs/handover.md)
- Nhật ký giao việc: [docs/delegation-log.md](docs/delegation-log.md)
- Kế hoạch tính năng Giặt gấp: [docs/plans/express-laundry.md](docs/plans/express-laundry.md)
- Bằng chứng kiểm thử, migration, review độc lập và ảnh chụp: `docs/evidence/`
