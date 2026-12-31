# Kế hoạch triển khai yêu cầu đổi: Giặt gấp (Express Laundry)

- **Nguồn yêu cầu**: `docs/change-request.md` (Người yêu cầu: cô Ba, chủ tiệm)
- **Mốc mã nguồn trước khi triển khai**: commit `cca7f82` (`fix: apply laundry discount from five kilograms`, xây dựng trên mốc gốc `e4b4927`)
- **Trạng thái**: Đã được người dùng phê duyệt và triển khai (đối chiếu khớp với `docs/change-request.md`).

---

## 1. Các file dự kiến thay đổi

| File | Loại thao tác | Mục đích thay đổi |
|---|---|---|
| `src/pricing.js` | Tạo mới | Module tính giá dùng chung (ESM thuần) cho cả backend Node (`server.js`) và frontend React (`src/App.jsx`), đảm bảo công thức tính tiền đồng nhất tuyệt đối. |
| `src/dates.js` | Tạo mới | Module xử lý ngày nội bộ (ESM thuần) cho `received_date` và `pickup_date` theo giờ địa phương, hỗ trợ kiểm thử cố định thời gian (deterministic) không bị lệch ngày do timezone. |
| `server.js` | Sửa | (1) Thêm cột `express` vào schema khởi tạo và chạy migration idempotent cho DB cũ; (2) Nhận & kiểm tra trường `express` trong `POST /api/orders`; (3) Tính tiền qua `calculateOrderTotal` từ `src/pricing.js`; (4) Tính `pickup_date` trong ngày nếu `express = true`, sau 2 ngày nếu `false` qua `src/dates.js`; (5) Trả `express` (boolean) trong `toJson`. Giữ nguyên mọi API path, tên trường cũ, `PORT`, `DB_PATH`, và `npm start`. |
| `src/App.jsx` | Sửa | (1) Thêm trạng thái `express: false` vào form; (2) Thêm checkbox **Giặt gấp**; (3) Tính `preview` bằng `calculateOrderTotal` dùng chung từ `./pricing.js`; (4) Gửi `express` trong body `POST /api/orders`; (5) Hiển thị nhãn **GẤP** trong thẻ danh sách khi `o.express === true`. |
| `src/style.css` | Sửa | Bổ sung style tối thiểu cho checkbox **Giặt gấp** (`.express-toggle`) và nhãn **GẤP** (`.badge-express`), giữ nguyên bố cục và phong cách ứng dụng hiện có. |
| `test/express.test.js` | Tạo mới | Bộ integration + migration test đầy đủ bằng `node:test` và `node:assert/strict` (dùng `PORT` và `DB_PATH` tạm riêng, không đụng `shop.db` thật). |

*(Không sửa đổi `test/orders.test.js` đã có để đảm bảo không phá vỡ hoặc ép pass test cũ.)*

---

## 2. Thiết kế checkbox Giặt gấp

- Trong `<form>` nhập phiếu của `src/App.jsx`:
  - State mặc định của form: `{ customer: '', phone: '', service: 'wash', weight: '', express: false }`.
  - Thêm checkbox kèm nhãn rõ ràng:
    ```jsx
    <label className="express-toggle">
      <input
        type="checkbox"
        checked={f.express}
        onChange={(e) => setF({...f, express: e.target.checked})}
      />
      Giặt gấp (+30%, hẹn trong ngày)
    </label>
    ```
  - Khi tích chọn: `f.express` chuyển thành `true`, **Tạm tính** cập nhật ngay lập tức tăng thêm 30% (sau giảm giá nếu đủ 5 kg).
  - Khi bỏ chọn: `f.express` trở về `false`, **Tạm tính** quay lại đúng giá thường.
  - Sau khi bấm `Lưu phiếu` thành công: form reset về trạng thái mặc định gồm `express: false`.

---

## 3. Tính giá

Giữ nguyên đơn giá gốc:

| Dịch vụ (`service`) | Tên hiển thị | Đơn giá |
|---|---|---:|
| `wash` | Giặt | 15.000đ/kg |
| `wash_dry` | Giặt sấy | 20.000đ/kg |
| `wash_iron` | Giặt ủi | 30.000đ/kg |

Thứ tự tính bắt buộc (đúng theo `docs/change-request.md`):

1. Tính giá gốc: `base = unitPrice × weight`.
2. Nếu `weight >= 5`: giảm 10% → `afterDiscount = base - base × 0.1` (`base × 0.9`).
3. Nếu `express === true`: cộng thêm 30% **sau khi đã giảm giá** → `final = afterDiscount + afterDiscount × 0.3` (`afterDiscount × 1.3`).
4. Làm tròn về số nguyên theo quy tắc hiện có: `Math.round(final)`.

Đối chiếu ví dụ bắt buộc:

- **Ví dụ A** — 3 kg giặt sấy gấp: `3 × 20.000 = 60.000` (không giảm vì `< 5` kg) → `60.000 × 1,3 = 78.000đ`.
- **Ví dụ B** — 5 kg giặt sấy gấp: `5 × 20.000 = 100.000` → giảm 10% còn `90.000` → cộng 30% thành `90.000 × 1,3 = 117.000đ`.
- **Đơn thường 5 kg giặt sấy**: `100.000 × 0,9 = 90.000đ` (không đổi).
- **Đơn thường 3 kg giặt sấy**: `60.000đ` (không đổi).

---

## 4. Đồng bộ preview và backend

- Nguyên nhân gốc của Bug #7 là logic tính tiền bị sao chép làm hai bản riêng giữa `server.js` và `src/App.jsx`.
- Để triệt tiêu nguy cơ lệch công thức, tách hàm thuần `calculateOrderTotal(service, weight, express = false)` ra `src/pricing.js` (ES module chuẩn, không phụ thuộc DOM hay Node API):
  - `server.js` import `{ calculateOrderTotal } from './src/pricing.js'` và gọi khi xử lý `POST /api/orders`.
  - `src/App.jsx` import `{ calculateOrderTotal } from './pricing.js'` và gọi trực tiếp để tính `preview`.
- Nhờ dùng chung một hàm duy nhất, số **Tạm tính** trên màn hình luôn bằng chính xác tuyệt đối tổng tiền (`total`) mà API lưu vào SQLite và trả về.

---

## 5. Thay đổi database

- Bảng `orders` bổ sung thêm đúng 1 cột:
  - Tên cột: `express`
  - Kiểu dữ liệu: `INTEGER NOT NULL DEFAULT 0`
  - Quy ước lưu trữ SQLite: `0` = phiếu thường (`false`), `1` = phiếu gấp (`true`).
- Câu lệnh `CREATE TABLE IF NOT EXISTS orders (...)` cho database tạo mới cũng định nghĩa sẵn cột `express INTEGER NOT NULL DEFAULT 0`.
- Không thay đổi bất kỳ cột hiện hữu nào (`id`, `customer`, `phone`, `service`, `weight`, `total`, `status`, `received_date`, `pickup_date`, `delivered_date`).
- Giữ nguyên biến môi trường `DB_PATH` và đường dẫn mặc định `shop.db`.

---

## 6. Migration dữ liệu cũ

- **Sao lưu trước migration (bắt buộc)**:
  - Trước khi chạy code mới trên `laundry-shop/shop.db`, copy nguyên trạng `shop.db` sang thư mục ngoài Git repo: `LESSON14/backups/shop-before-session14.db`.
  - Xác nhận file backup tồn tại, dung lượng > 0, mở đọc được bằng SQLite, có đầy đủ các bản ghi cũ (bao gồm phiếu `#4 Chị Hạnh`), và tính mã băm **SHA-256** lưu vào `docs/evidence/database-backup.md`.
- **Chiến lược migration an toàn & idempotent ngay khi khởi động `server.js`**:
  1. Chạy `CREATE TABLE IF NOT EXISTS orders (...)` (không ảnh hưởng bảng đã tồn tại).
  2. Kiểm tra schema thực tế bằng `PRAGMA table_info(orders)`.
  3. Nếu chưa có cột tên `express`, thực thi duy nhất một câu lệnh:
     ```sql
     ALTER TABLE orders ADD COLUMN express INTEGER NOT NULL DEFAULT 0
     ```
  4. Nếu cột `express` đã tồn tại, bỏ qua không chạy lại `ALTER TABLE` (đảm bảo **idempotent**, khởi động lại server nhiều lần không báo lỗi).
- **Bảo toàn toàn bộ bản ghi cũ**:
  - Tuyệt đối không `DROP TABLE`, không tạo lại database, không `DELETE` hay `UPDATE` bất kỳ bản ghi cũ nào.
  - Toàn bộ phiếu đã lưu trước đó tự động mang giá trị `express = 0` (trả ra API là `express: false`), giữ nguyên `id`, `customer`, `phone`, `service`, `weight`, `total`, `status`, `received_date`, `pickup_date`, `delivered_date`.
  - Phiếu `#4 Chị Hạnh` giữ nguyên nguyên trạng (`total = 100000`, `express = false`).

---

## 7. Ngày hẹn trả

- Dùng đúng hàm `day(n)` đang có tại `server.js:18-22` (tính theo ngày địa phương dạng `YYYY-MM-DD`).
- Khi tạo phiếu mới (`POST /api/orders`):
  - `received_date = day(0)`
  - Nếu `express === true`: `pickup_date = day(0)` (hẹn trả **trong ngày**).
  - Nếu `express === false`: `pickup_date = day(2)` (hẹn trả **sau 2 ngày** như cũ).
- Frontend hiển thị trực tiếp `o.receivedDate` và `o.pickupDate` từ API (qua `vnDate`), không tự tính ngày riêng nên không xảy ra sai lệch giữa frontend và backend.
- Ngày hẹn trả của tất cả phiếu cũ không bị thay đổi.

---

## 8. Hiển thị nhãn GẤP và tương thích API

- **API (`POST /api/orders`, `GET /api/orders`, `POST /api/orders/:id/status`)**:
  - Giữ nguyên mọi đường dẫn API, status code, và tên trường JSON cũ (`id`, `customer`, `phone`, `service`, `weight`, `total`, `status`, `receivedDate`, `pickupDate`, `deliveredDate`).
  - `POST /api/orders` nhận thêm `express`:
    - Bỏ trống (`undefined`) hoặc `null` → coi là `false` (tương thích 100% client cũ không gửi `express`).
    - `true` → phiếu gấp; `false` → phiếu thường.
    - Nếu truyền kiểu khác không phải boolean (ví dụ chuỗi/số) → trả `400 { error: 'Trường giặt gấp không hợp lệ' }` để tránh lỗi ép kiểu ngầm (ví dụ `Boolean("false") === true`).
  - Mọi response trả về đối tượng phiếu (qua `toJson`) đều có thêm trường `"express": true | false` (kiểu boolean).
- **Giao diện danh sách phiếu (`src/App.jsx`, `src/style.css`)**:
  - Khi `o.express` là `true`, hiển thị nhãn `<span className="badge-express">GẤP</span>` nổi bật (nền đỏ/chữ trắng in đậm, bo góc gọn) ngay trên dòng tiêu đề thẻ phiếu để thợ dễ nhận diện làm trước.
  - Phiếu thường (`o.express === false`) không hiển thị nhãn `GẤP`, giữ nguyên bố cục thẻ như cũ.
  - Reload trang (`F5`) nạp lại dữ liệu từ SQLite qua `GET /api/orders`, đảm bảo nhãn `GẤP`, giá tiền và ngày hẹn vẫn hiển thị chính xác.

---

## 9. Kế hoạch kiểm thử (Test)

Tạo `test/express.test.js` dùng `node:test` và `node:assert/strict` (mỗi test suite chạy server riêng với `PORT` và `DB_PATH` tạm):

1. Đơn thường dưới 5 kg (`wash_dry` 3 kg → `60000`, `express: false`).
2. Đơn thường đúng 5 kg (`wash_dry` 5 kg → `90000`, `express: false`).
3. Đơn thường trên 5 kg (`wash_dry` 7 kg → `126000`, `express: false`).
4. Đơn giặt gấp 3 kg giặt sấy → `78000`, `express: true`.
5. Đơn giặt gấp 5 kg giặt sấy → `117000` (giảm 10% trước rồi mới cộng 30%), `express: true`.
6. Đơn giặt gấp cho các dịch vụ khác (`wash` 5 kg gấp = `87750`, `wash_iron` 5 kg gấp = `175500`) và kiểm tra tính nhất quán giữa `calculateOrderTotal` (dùng bởi preview frontend) với kết quả trả về từ `POST /api/orders`.
7. Truyền `express: false` tường minh → giá thường, `express: false`, `pickupDate = receivedDate + 2 ngày`.
8. Bỏ trống `express` (client cũ) → giá thường, `express: false`, `pickupDate = receivedDate + 2 ngày`.
9. Truyền `express` sai kiểu (ví dụ `"true"` hoặc `123`) → trả HTTP `400`.
10. Kiểm tra response của `POST /api/orders`, `GET /api/orders`, `POST /api/orders/:id/status` đều có trường `express` kiểu boolean.
11. Kiểm tra ngày hẹn trả: phiếu gấp `pickupDate === receivedDate`; phiếu thường `pickupDate === receivedDate + 2 ngày`.
12. **Migration test trên DB schema cũ (không có cột `express`)**:
    - Tạo file SQLite tạm theo đúng schema 10 cột cũ (không có cột `express`), chèn sẵn các bản ghi cũ (bao gồm phiếu chị Hạnh 5 kg `total = 100000`).
    - Khởi động server mới trỏ `DB_PATH` vào file DB cũ đó.
    - Kiểm tra `PRAGMA table_info(orders)` có thêm cột `express` (`INTEGER`, `notnull = 1`, `dflt_value = '0'`).
    - Khởi động lại server lần thứ 2 trên cùng file DB để chứng minh migration **idempotent** (không lỗi).
    - Gọi `GET /api/orders` và truy vấn SQLite xác nhận: toàn bộ phiếu cũ đọc ra có `express: false`, không mất bản ghi, không đổi `id`, `total`, `status`, `receivedDate`, `pickupDate`, `deliveredDate`.
13. **Browser E2E test trên ứng dụng thật**:
    - Tích/bỏ tích checkbox Giặt gấp kiểm tra preview cập nhật tức thì (`60.000 đ` ↔ `78.000 đ` cho 3 kg; `90.000 đ` ↔ `117.000 đ` cho 5 kg).
    - Tạo phiếu gấp 3 kg và 5 kg, đối chiếu số tạm tính = số lưu, ngày hẹn = hôm nay, thẻ hiện nhãn **GẤP**.
    - Reload trang kiểm tra trạng thái, nhãn **GẤP**, giá, ngày hẹn và toàn bộ phiếu cũ không bị mất.
    - Chụp ảnh bằng chứng thực tế lưu vào `docs/evidence/`.

Lưu toàn bộ bằng chứng text vào:
- `docs/evidence/express-tests.txt`
- `docs/evidence/express-build.txt`
- `docs/evidence/migration-check.txt`

---

## 10. Kiểm tra dữ liệu cũ (trước & sau migration trên `shop.db`)

- **Trước khi chạy bản code mới trên `shop.db`**:
  - Xuất bảng snapshot toàn bộ bản ghi hiện có trong `laundry-shop/shop.db` (tổng số phiếu, `id`, `customer`, `phone`, `service`, `weight`, `total`, `status`, `received_date`, `pickup_date`, `delivered_date`) và schema từ `PRAGMA table_info(orders)`.
  - Hiện tại `shop.db` đang có 6 bản ghi (`#1 Anh Dũng`, `#2 Chị Mai`, `#3 Bác Tâm`, `#4 Chị Hạnh` 100.000đ, `#5 Khách thử Bug 7` 100.000đ, `#6 Khách sau sửa Bug 7` 90.000đ).
- **Sau khi chạy server mới (migration tự động)**:
  - Chạy lại `PRAGMA table_info(orders)` xác nhận cột `express` đã được thêm đúng kiểu `INTEGER NOT NULL DEFAULT 0`.
  - Đối chiếu từng dòng của cả 6 bản ghi cũ giữa snapshot trước và sau migration (cả trong SQLite lẫn qua `GET /api/orders`):
    - Số lượng phiếu cũ không đổi (6 phiếu).
    - Mọi `id`, `customer`, `phone`, `service`, `weight`, `total`, `status`, `received_date`, `pickup_date`, `delivered_date` khớp 100%.
    - Mọi phiếu cũ có `express = 0` (`false`).
  - Nếu có bất kỳ sai khác nào ngoài việc thêm cột `express = 0`, lập tức dừng để điều tra.
  - Lưu biên bản đối chiếu vào `docs/evidence/legacy-data-verification.md`.

---

## 11. Kế hoạch Rollback (quay lại bản trước nếu cần)

Nếu sau khi triển khai phát hiện lỗi nghiêm trọng cần quay về phiên bản ngay trước tính năng Giặt gấp (commit `cca7f82`):

1. **Dừng server hiện tại** (`Ctrl+C` hoặc kết thúc tiến trình `node server.js`).
2. **Khôi phục mã nguồn**:
   - Xem log lấy commit trước tính năng: `git log --oneline`.
   - Hoàn tác commit tính năng an toàn (không xoá lịch sử): `git revert <commit-sha-express>` (hoặc tạm thời `git checkout cca7f82` để kiểm tra).
3. **Khôi phục cơ sở dữ liệu `shop.db` từ bản sao lưu**:
   - Sao chép đè bản backup chưa có migration từ ngoài repo:
     ```powershell
     Copy-Item -LiteralPath 'D:\ADV-k24 [AI Driven Software Development]\LESSON14\backups\shop-before-session14.db' -Destination 'D:\ADV-k24 [AI Driven Software Development]\LESSON14\laundry-shop\shop.db' -Force
     ```
   - Kiểm tra lại mã băm SHA-256 khớp với `docs/evidence/database-backup.md` và xác nhận số lượng phiếu gốc.
4. **Build và khởi chạy lại**:
   ```bash
   npm run build
   npm start
   ```
5. Kiểm tra `GET /api/orders` và giao diện tại `http://localhost:4310` xác nhận hệ thống trở về đúng trạng thái trước nâng cấp.

---

## Tự rà soát kế hoạch (Self-Review)

- [x] Đủ 11 mục theo yêu cầu mục 14.
- [x] Giữ nguyên hoàn toàn API path, tên trường JSON cũ, `PORT`, `DB_PATH`, `npm start`.
- [x] Giảm giá 10% áp dụng trước, phụ thu gấp +30% áp dụng sau giảm giá (`3 kg wash_dry = 78.000`, `5 kg wash_dry = 117.000`).
- [x] Dùng chung `src/pricing.js` giữa frontend và backend để preview luôn khớp 100% với server.
- [x] Có bước backup `shop.db` ra ngoài Git repo kèm SHA-256 trước khi migration.
- [x] Migration SQLite dùng `PRAGMA table_info(orders)` + `ALTER TABLE ... ADD COLUMN express INTEGER NOT NULL DEFAULT 0`, idempotent, không xoá/sửa bất kỳ bản ghi cũ nào (kể cả phiếu `#4 Chị Hạnh`).
- [x] Có kế hoạch kiểm thử đầy đủ cả unit/integration, migration DB cũ, dữ liệu thật và browser E2E.
- [x] Có quy trình rollback rõ ràng, không phá lịch sử Git.
