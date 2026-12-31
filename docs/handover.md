# Tài liệu bàn giao: Giặt Là Cô Ba

Người bàn giao: Đỗ Hoàng Anh (Lớp HN-KS24-CNTT2, thực thi cùng Antigravity) | Ngày: 2026-12-31

## App làm gì

Ứng dụng web quản lý phiếu giặt cho tiệm **Giặt Là Cô Ba**, phục vụ nhân viên quầy thực hiện nghiệp vụ hằng ngày:

1. **Chức năng chính**:
   - Tạo phiếu giặt mới (tên khách, số điện thoại 10 số bắt đầu bằng `0`, chọn 1 trong 3 loại dịch vụ, nhập số kg trong `(0, 100]`, tuỳ chọn **Giặt gấp**), hiển thị **Tạm tính** theo thời gian thực đồng bộ tuyệt đối với máy chủ.
   - Xem danh sách phiếu giặt (mới nhất lên đầu), đánh dấu nhãn **GẤP** nổi bật cho phiếu giặt gấp, tìm kiếm theo tên khách hoặc số điện thoại, lọc theo 5 trạng thái phiếu.
   - Chuyển trạng thái phiếu theo quy trình xử lý của tiệm và huỷ phiếu khi còn ở trạng thái `Mới nhận`.
   - Xem thống kê nhanh số phiếu đã trả và tổng doanh thu trong ngày hiện tại.
2. **Cách Frontend React hoạt động** (`src/main.jsx`, `src/App.jsx`, `src/pricing.js`, `src/style.css`, `index.html`):
   - Single-page React 19 app (`createRoot` gắn vào `#root`), build bằng Vite 7 thành file tĩnh trong thư mục `dist/`.
   - Khi khởi chạy hoặc khi bộ lọc `q` / `status` thay đổi (`useEffect(load, [q, status])`), React gọi đồng thời `GET /api/orders?q=...&status=...` và `GET /api/report`.
   - Form nhập phiếu giữ state `f` (`customer`, `phone`, `service`, `weight`, `express`), gọi trực tiếp hàm dùng chung `calculateOrderTotal(f.service, f.weight, f.express)` từ `src/pricing.js` để hiển thị **Tạm tính**.
   - Khi bấm `Lưu phiếu`, React gửi `POST /api/orders` (JSON kèm `express` boolean); khi bấm chuyển trạng thái / `Huỷ`, gửi `POST /api/orders/:id/status` (riêng `cancelled` hỏi xác nhận `window.confirm`), sau đó gọi lại `load()`.
   - Ở chế độ dev (`npm run dev`, cổng `4311`), Vite proxy `/api` sang `http://localhost:4310` (`vite.config.js:4`).
3. **Cách Node HTTP server xử lý request** (`server.js`, `src/pricing.js`, `src/dates.js`):
   - Dùng `node:http` (`createServer`), không dùng framework backend ngoài.
   - Phân tuyến thủ công theo `url.pathname` và `req.method`:
     - Nhánh `/api/...` đọc JSON body qua `body(req)`, truy vấn SQLite đồng bộ bằng prepared statements có tham số `?`, trả JSON UTF-8 qua `send(res, code, data)`.
     - Đường dẫn `/api/*` không khớp trả `404 {"error":"Không tìm thấy"}`.
     - Đường dẫn còn lại phục vụ tệp tĩnh từ `dist/` (`/` → `dist/index.html`), chặn `..` bằng `403`, trả `404` chữ thuần `"Chưa có giao diện. Chạy npm run build trước."` nếu chưa build.
4. **SQLite lưu dữ liệu ở đâu** (`server.js:4, 10, 12`):
   - Dùng SQLite tích hợp của Node.js (`DatabaseSync` từ `node:sqlite`, yêu cầu Node.js `>= 22.13.0`).
   - Đường dẫn tệp DB cấu hình qua biến môi trường `DB_PATH`; mặc định là `./shop.db` ở thư mục gốc dự án.
   - Lần chạy đầu nếu bảng `orders` trống (`COUNT(*) == 0`), server tự chèn 4 phiếu mẫu (Anh Dũng, Chị Mai, Bác Tâm, Chị Hạnh).
   - Khi khởi động trên DB cũ chưa có cột `express`, server tự kiểm tra `PRAGMA table_info(orders)` và chạy migration idempotent `ALTER TABLE orders ADD COLUMN express INTEGER NOT NULL DEFAULT 0`.
5. **Bảng và các trường dữ liệu quan trọng** (`orders`):
   - `id` (`INTEGER PRIMARY KEY AUTOINCREMENT`): mã phiếu tự tăng.
   - `customer` (`TEXT`): tên khách hàng.
   - `phone` (`TEXT`): số điện thoại (`^0\d{9}$`).
   - `service` (`TEXT`): `wash`, `wash_dry`, `wash_iron`.
   - `weight` (`REAL`): khối lượng kg (`0 < weight <= 100`).
   - `total` (`INTEGER`): tổng tiền VNĐ (làm tròn nguyên).
   - `status` (`TEXT`): `received`, `washing`, `ready`, `delivered`, `cancelled`.
   - `received_date` (`TEXT`): ngày nhận `YYYY-MM-DD` (giờ địa phương).
   - `pickup_date` (`TEXT`): ngày hẹn trả `YYYY-MM-DD`.
   - `delivered_date` (`TEXT`): ngày thực trả `YYYY-MM-DD` (chỉ có giá trị khi `status = 'delivered'`).
   - `express` (`INTEGER NOT NULL DEFAULT 0`): cờ giặt gấp (`0` = thường, `1` = gấp; trả JSON kiểu boolean `true`/`false`).
6. **Quy trình tạo một phiếu giặt**:
   - Client gửi `POST /api/orders` với `{ customer, phone, service, weight, express? }`.
   - Server kiểm tra tên khách không rỗng, SĐT đúng 10 số bắt đầu bằng `0`, dịch vụ hợp lệ, `weight` trong `(0, 100]`, và `express` là boolean hoặc bỏ trống/`null` (ngược lại trả `400`).
   - Server tính `total = calculateOrderTotal(service, weight, express)`, tạo mốc thời gian duy nhất `now = new Date()`, gán `received_date = formatLocalDate(now, 0)`, `pickup_date = calculatePickupDate(now, express)` (cùng ngày nếu gấp, +2 ngày nếu thường), `status = 'received'`, lưu SQLite và trả `201 Created`.
7. **Quy trình chuyển trạng thái phiếu giặt** (`server.js:100-113`):
   - `POST /api/orders/:id/status` với `{ status }`.
   - Chuyển đổi hợp lệ: `received → washing | cancelled`, `washing → ready`, `ready → delivered` (ghi `delivered_date = day(0)`).
   - Không có phiếu trả `404`; chuyển đổi sai quy trình trả `409 Conflict`.
8. **Cách tính doanh thu** (`server.js:115-121`):
   - `GET /api/report?date=YYYY-MM-DD` (mặc định hôm nay).
   - Đếm số phiếu và cộng `total` các phiếu có `status = 'delivered'` và `delivered_date = date`.
9. **Quy tắc tính giá hiện tại** (`src/pricing.js`, dùng chung frontend & backend):
   - Đơn giá: `wash` (Giặt) = `15.000đ/kg`, `wash_dry` (Giặt sấy) = `20.000đ/kg`, `wash_iron` (Giặt ủi) = `30.000đ/kg`.
   - Nếu `weight >= 5 kg`: giảm `10%`.
   - Nếu `express === true`: cộng thêm `30%` **sau khi** đã áp dụng giảm giá.
   - Làm tròn nguyên bằng `Math.round(...)`.
10. **Các API đang tồn tại**:
    - `GET /api/orders` (query `q`, `status`)
    - `POST /api/orders`
    - `POST /api/orders/:id/status`
    - `GET /api/report` (query `date`)

## Cách chạy và kiểm

- **Yêu cầu môi trường**: Node.js `>= 22.13.0` (đã kiểm chứng trên `v22.17.1`, `npm 11.6.0`). Nếu triển khai trên Linux/Docker mặc định UTC, đặt `TZ=Asia/Ho_Chi_Minh`.
- **Biến môi trường**:
  - `PORT`: cổng HTTP server, mặc định `4310`.
  - `DB_PATH`: đường dẫn tệp SQLite, mặc định `./shop.db`.
- **Cài đặt, build và chạy**:

```bash
npm install
npm run build
npm start
```

Mở trình duyệt tại `http://localhost:4310`.

- **Chạy kiểm thử tự động** (`node:test` + `node:assert/strict`, dùng cổng và SQLite tạm riêng, không đụng `shop.db`):

```bash
npm test
```

Kết quả sau hoàn thiện: **13/13 tests pass** (`docs/evidence/express-tests.txt`).

- **Kiểm tra nhanh API**:

```bash
# Lấy danh sách phiếu
curl http://localhost:4310/api/orders

# Tạo phiếu giặt gấp 5 kg giặt sấy (kỳ vọng total = 117000, pickupDate = receivedDate)
curl -X POST http://localhost:4310/api/orders -H "Content-Type: application/json" -d "{\"customer\":\"Nguyễn Văn A\",\"phone\":\"0901000999\",\"service\":\"wash_dry\",\"weight\":5,\"express\":true}"

# Báo cáo doanh thu hôm nay
curl http://localhost:4310/api/report
```

## Sơ đồ

### Kiến trúc tổng thể (UI — Server — Database)

```mermaid
flowchart LR
    subgraph UI["Frontend React SPA (Browser / dist/)"]
        F["Form nhập phiếu + Checkbox Giặt gấp"]
        P["Tạm tính thời gian thực (src/pricing.js)"]
        L["Danh sách phiếu + Nhãn GẤP + Bộ lọc"]
        R["Banner báo cáo doanh thu ngày"]
        F --> P
    end

    subgraph SRV["Node.js HTTP Server (server.js, PORT=4310)"]
        RT["Router /api/* & Static dist/"]
        VAL["Validate đầu vào (customer, phone, weight, express)"]
        BIZ["Tính giá (src/pricing.js) & Ngày hẹn (src/dates.js)"]
        MIG["Startup Migration (PRAGMA table_info + ALTER TABLE)"]
        RT --> VAL --> BIZ
    end

    subgraph DB["SQLite (node:sqlite DatabaseSync)"]
        TBL[("DB_PATH / shop.db\nBảng orders (+ cột express)")]
    end

    F -->|"POST /api/orders"| RT
    L -->|"GET /api/orders?q=&status=\nPOST /api/orders/:id/status"| RT
    R -->|"GET /api/report"| RT
    RT -->|"JSON Response (kèm express: boolean)"| L
    RT -->|"JSON Report"| R
    BIZ -->|"Prepared statements (?)"| TBL
    MIG -->|"Idempotent schema check"| TBL
    TBL -->|"Rows"| RT
```

### Luồng tương tác giao diện (React UI)

```mermaid
flowchart TD
    M["Mount App / Đổi q hoặc status"] --> LOAD["load(): gọi song song GET /api/orders & GET /api/report"]
    LOAD --> STATE["Cập nhật state list & report -> render thẻ phiếu (hiện GẤP nếu express=true)"]
    INPUT["Nhân viên nhập tên, SĐT, dịch vụ, kg, tick Giặt gấp"] --> CALC["calculateOrderTotal(service, weight, express)"]
    CALC --> PREV["Cập nhật Tạm tính ngay lập tức"]
    INPUT -->|"Bấm Lưu phiếu"| POST["POST /api/orders"]
    POST -->|"201 Created"| OK["Hiện thông báo thành tiền, reset form (express=false), gọi load()"]
    POST -->|"400 Error"| ERR["Hiện thông báo lỗi, giữ nguyên dữ liệu form"]
    STATE -->|"Bấm Chuyển / Huỷ"| MOVE["POST /api/orders/:id/status"] --> LOAD
```

### Lược đồ cơ sở dữ liệu (SQLite)

```mermaid
erDiagram
    ORDERS {
        INTEGER id PK "AUTOINCREMENT"
        TEXT customer "Tên khách hàng"
        TEXT phone "SĐT 10 số bắt đầu bằng 0"
        TEXT service "wash | wash_dry | wash_iron"
        REAL weight "Khối lượng kg (0..100]"
        INTEGER total "Tổng tiền VNĐ (đã làm tròn)"
        TEXT status "received | washing | ready | delivered | cancelled"
        TEXT received_date "YYYY-MM-DD"
        TEXT pickup_date "YYYY-MM-DD (+0 gấp, +2 thường)"
        TEXT delivered_date "YYYY-MM-DD hoặc NULL"
        INTEGER express "NOT NULL DEFAULT 0 (0=thường, 1=gấp)"
    }
```

### Vòng đời phiếu giặt

```mermaid
stateDiagram-v2
    [*] --> received : POST /api/orders (tạo phiếu)
    received --> washing : POST /status (status=washing)
    received --> cancelled : POST /status (status=cancelled)
    washing --> ready : POST /status (status=ready)
    ready --> delivered : POST /status (status=delivered, ghi delivered_date)
    delivered --> [*]
    cancelled --> [*]
```

### Ba điều agent giải thích mà tôi đã tự đối chiếu

| Điều agent giải thích | Nguồn kiểm tra | Kết quả thực tế | Đúng/Sai |
|---|---|---|---|
| Server mặc định chạy cổng `4310` và dữ liệu lưu trong SQLite `shop.db` với 4 phiếu mẫu (gồm phiếu `#4 Chị Hạnh` 5 kg giặt sấy lưu `100.000đ`), không dùng `data.json`. | Chạy `npm start`, kiểm tra log console, mở `http://localhost:4310` trên browser, đọc `shop.db` bằng `node:sqlite` (`PRAGMA table_info(orders)` và `SELECT * FROM orders`). | Log in `Dang chay o http://localhost:4310`; `shop.db` có bảng `orders` 10 cột gốc và 4 phiếu mẫu (`#1 Anh Dũng` 45.000đ `delivered`, `#2 Chị Mai` 60.000đ `ready`, `#3 Bác Tâm` 126.000đ `washing`, `#4 Chị Hạnh` 5 kg `wash_dry` 100.000đ `received`). Không tồn tại `data.json`. | Đúng |
| Ở bản gốc, frontend tạm tính giảm 10% từ 5 kg (`90.000đ` cho 5 kg giặt sấy) nhưng `POST /api/orders` trên server chỉ giảm khi `> 5` kg nên lưu `100.000đ`. | Thao tác trực tiếp trên browser tại `http://localhost:4310`: chọn `Giặt sấy`, nhập `5` kg cho `Khách thử Bug 7` (`0901999888`), quan sát tạm tính và bấm `Lưu phiếu`; đối chiếu `GET /api/orders` và SQLite (`docs/evidence/bug-7-before.png`). | Giao diện hiển thị `Tạm tính: 90.000 đ` trước khi bấm lưu; sau khi lưu, thông báo hiện `Đã lưu phiếu #5, thành tiền 100.000 đ`, thẻ `#5` và SQLite lưu `total = 100000`. | Đúng |
| Doanh thu hôm nay chỉ tính các phiếu `status = 'delivered'` có `delivered_date` là ngày hiện tại; ứng dụng có 5 trạng thái và không còn chức năng xuất CSV. | Kiểm tra giao diện trên browser (banner doanh thu, dropdown trạng thái, danh sách nút) và gọi `GET /api/report`, `GET /api/export`. | Banner hiển thị `Hôm nay đã trả 1 phiếu, thu 45.000 đ` khớp `GET /api/report` (`{"date":"2026-12-31","count":1,"revenue":45000}`). Dropdown lọc có đủ 5 trạng thái; không có nút xuất CSV và `GET /api/export` trả HTTP `404 {"error":"Không tìm thấy"}`. | Đúng |

## README cũ sai ở đâu

1. **Lệnh khởi chạy sai (`npm run server`)**:
   - **README cũ ghi**: `npm run server` (`README.md:8`).
   - **Code thực tế**: `package.json:6-8` chỉ có `start`, `dev`, `build`; không tồn tại script `server`.
   - **Kết quả chạy thực tế**: `npm run server` thoát mã lỗi `1` (`npm error Missing script: "server"`). Lệnh đúng là `npm run build` rồi `npm start`.
2. **Thiếu bước build giao diện React/Vite (`npm run build`)**:
   - **README cũ ghi**: Không đề cập Vite hay `dist/` (`README.md:7-8`).
   - **Code thực tế**: `server.js:124-127` (bản gốc) đọc file tĩnh từ `dist/`; chưa build sẽ trả `404 "Chưa có giao diện. Chạy npm run build trước."`.
   - **Kết quả chạy thực tế**: Cần chạy `npm run build` (`vite build`) tạo `dist/` thì `npm start` mới phục vụ được web.
3. **Sai cổng server (`localhost:3000`)**:
   - **README cũ ghi**: `Mo http://localhost:3000` (`README.md:10`).
   - **Code thực tế**: `server.js:9` đặt `PORT = process.env.PORT || 4310`; `package.json:7` đặt Vite dev ở cổng `4311` proxy sang `4310` (`vite.config.js:4`).
   - **Kết quả chạy thực tế**: `npm start` in `Dang chay o http://localhost:4310`.
4. **Sai nơi lưu trữ dữ liệu (`data.json`)**:
   - **README cũ ghi**: `Luu trong file data.json, muon xoa du lieu thi xoa file nay.` (`README.md:21`).
   - **Code thực tế**: `server.js:4, 10, 12-16` dùng SQLite `node:sqlite` lưu vào `DB_PATH` / `shop.db`.
   - **Kết quả chạy thực tế**: Chạy app sinh tệp SQLite `shop.db`, không tạo `data.json`.
5. **Sai ngưỡng giảm giá 10% (`từ 10 kg`)**:
   - **README cũ ghi**: `Giam 10% cho don tu 10 kg` (`README.md:15`).
   - **Code thực tế**: `src/App.jsx:28` dùng `w >= 5`, `server.js:60` bản gốc dùng `weight > 5` (cả hai đều là mốc 5 kg theo bảng giá quầy trong `docs/bug-ticket.md`).
   - **Kết quả chạy thực tế**: Phiếu `#3 Bác Tâm` 7 kg giặt sấy được giảm 10% còn `126.000đ` dù dưới 10 kg.
6. **Thiếu trạng thái phiếu giặt**:
   - **README cũ ghi**: `dang nhan -> dang giat -> da tra` (3 trạng thái, `README.md:16`).
   - **Code thực tế**: 5 trạng thái (`src/App.jsx:4-5`, `server.js:97-100`): `received`, `washing`, `ready`, `delivered`, `cancelled`.
   - **Kết quả chạy thực tế**: Dropdown và thẻ phiếu hiển thị đầy đủ `Chờ trả` (`#2 Chị Mai`) và nút `Huỷ` (`#4 Chị Hạnh`).
7. **Liệt kê chức năng xuất CSV đã bị gỡ bỏ**:
   - **README cũ ghi**: `Xuat file CSV doanh thu cuoi thang` (`README.md:17`).
   - **Code thực tế**: Route `/api/export` đã bị comment bỏ (`server.js:114-116` bản gốc; commit `e4b4927`: `"giao dien, sua gia, bo csv"`).
   - **Kết quả chạy thực tế**: Không có nút xuất CSV trên UI; `GET /api/export` trả HTTP `404`.
8. **Thiếu mô tả yêu cầu Node, biến môi trường, bảng giá, bộ lọc, báo cáo ngày và API**:
   - **README cũ ghi**: Không ghi yêu cầu `Node.js >= 22.13.0`, không ghi `PORT`/`DB_PATH`, bảng giá 3 dịch vụ, bộ lọc `q`/`status`, `GET /api/report` và quy tắc hẹn trả.
   - **Code thực tế**: Đều đang hiện hữu trong `package.json:11`, `server.js`, `src/App.jsx`.

## Phiếu lỗi #7

- **Cách tái hiện**:
  1. Chạy phiên bản gốc tại `http://localhost:4310` (commit `e4b4927`).
  2. Trên form nhập phiếu: nhập tên `Khách thử Bug 7`, SĐT `0901999888`, chọn dịch vụ **Giặt sấy** (`wash_dry`), nhập số kg là **5**.
  3. Quan sát màn hình hiển thị `Tạm tính: 90.000 đ` (`5 × 20.000 × 90%`).
  4. Bấm `Lưu phiếu`: hệ thống báo `Đã lưu phiếu #5, thành tiền 100.000 đ` và lưu `total = 100000` vào SQLite (ảnh: `docs/evidence/bug-7-before.png`).
- **Nguyên nhân (lời của tôi)**:
  - Công thức tính tiền bị viết trùng lặp ở hai nơi tách biệt (`src/App.jsx` cho tạm tính và `server.js` cho số lưu database), nhưng điều kiện giảm giá 10% bị lệch dấu so sánh: giao diện dùng `w >= 5` (từ 5 kg trở lên được giảm), còn máy chủ dùng `weight > 5` (chỉ trên 5 kg mới giảm), nên đúng 5 kg bị mất khoản giảm 10%.
- **Đã sửa gì**:
  - Thêm bộ integration test dùng `node:test` + `node:assert/strict` (server & SQLite tạm riêng qua `PORT`/`DB_PATH`) tại `test/orders.test.js` và thêm script `"test": "node --test"` trong `package.json` (commit `6a3d249`: `test: reproduce five kilogram discount mismatch`).
  - Sửa tối thiểu 1 dòng tại `server.js:60`: đổi `if (weight > 5)` thành `if (weight >= 5)` (commit `cca7f82`: `fix: apply laundry discount from five kilograms`), không sửa file test.
  - Xác nhận lại trên trình duyệt với đơn 5 kg mới (`#6 Khách sau sửa Bug 7`): tạm tính và số lưu đều khớp `90.000 đ` (ảnh: `docs/evidence/bug-7-after.png`).
- **Test đỏ trước, xanh sau**:
  - **RED** (`docs/evidence/bug-7-red.txt`, commit `6a3d249`):
    - `applies 10% discount for exactly 5 kg wash_dry (expected 90000)` → **FAIL** (`AssertionError: 100000 !== 90000`, `expected: 90000`, `actual: 100000`).
    - `applies 10% discount at 5 kg for wash (67500) and wash_iron (135000)` → **FAIL** (`75000 !== 67500`).
    - `does not apply discount below 5 kg and keeps 10% discount above 5 kg` → **PASS**.
    - Tổng: `# tests 3, # pass 1, # fail 2`, exit code `1`.
  - **GREEN** (`docs/evidence/bug-7-green.txt`, commit `cca7f82`):
    - Toàn bộ **3/3 test PASS** (`# tests 3, # pass 3, # fail 0`, exit code `0`) và `npm run build` thành công (`1,59s`).
- **Phiếu đã lưu sai trước đó (phiếu `#4 Chị Hạnh`)**:
  - Hiện đang lưu `total = 100.000 đ` (giá đúng theo bảng giá là `90.000 đ`, chênh `10.000 đ`).
  - **Quyết định**: **Không tự ý sửa, xoá hay ghi đè** bản ghi lịch sử `#4` (và không sửa doanh thu lịch sử). Bản vá chỉ áp dụng cho phiếu tạo mới. **Cô Ba (chủ tiệm)** là người có quyền quyết định cách xử lý khoản chênh `10.000 đ` với chị Hạnh (giảm trực tiếp lúc trả đồ hoặc hoàn tiền có ghi nhận).

## Yêu cầu đổi: giặt gấp

- **Đã đổi gì** (commit `eb2e3a2`: `feat: support express laundry orders`; hardening sau review độc lập tại commit `8bca440`: `fix: harden pricing guards and expand regression tests`):
  - Tạo `src/pricing.js` (dùng chung cho cả `server.js` và `src/App.jsx`) với `calculateOrderTotal(service, weight, express)`: giảm 10% trước nếu `>= 5 kg`, sau đó cộng thêm `30%` nếu `express = true`, làm tròn `Math.round(...)`. Kiểm chứng khớp: 3 kg giặt sấy gấp = `78.000đ`, 5 kg giặt sấy gấp = `117.000đ`.
  - Tạo `src/dates.js` với `formatLocalDate` và `calculatePickupDate`: phiếu gấp hẹn trả trong ngày (`day(0)`), phiếu thường hẹn sau 2 ngày (`day(2)`), tính trên cùng một mốc `now = new Date()` tránh lệch ngày lúc nửa đêm.
  - Cập nhật `server.js`: thêm cột `express INTEGER NOT NULL DEFAULT 0` kèm migration idempotent (`PRAGMA table_info(orders)` + `ALTER TABLE`), nhận và kiểm tra trường `express` (`true`/`false`, bỏ trống/`null` → `false`, sai kiểu → `400`) ở `POST /api/orders`, trả thêm `express` boolean trong `toJson`. Giữ nguyên toàn bộ API path, trường JSON cũ, `PORT`, `DB_PATH`, `npm start`.
  - Cập nhật `src/App.jsx` & `src/style.css`: thêm checkbox `Giặt gấp (+30%, trả trong ngày)` cập nhật **Tạm tính** tức thì và reset về `false` sau khi lưu; hiển thị nhãn đỏ **GẤP** trên thẻ phiếu gấp (ảnh: `docs/evidence/express-checkbox.png`, `docs/evidence/express-list.png`).
  - Thêm bộ test `test/express.test.js` (không sửa `test/orders.test.js`): nâng tổng lên **13/13 tests pass** (`docs/evidence/express-tests.txt`, `docs/evidence/express-build.txt`).
- **Dữ liệu cũ được giữ bằng cách nào, tôi đã thử ra sao**:
  - **Sao lưu trước migration**: Dùng SQLite `VACUUM INTO` sao lưu nguyên tử `shop.db` ra ngoài Git repo tại `D:\ADV-k24 [AI Driven Software Development]\LESSON14\backups\shop-before-session14.db` (`12.288 bytes`, `PRAGMA integrity_check = ok`, SHA-256 `2CB9C70F57151081C10FB8235F2344E566CF1EB999C81184571376B929C80A0A`, đủ 6 phiếu gồm `#4 Chị Hạnh` — chi tiết tại `docs/evidence/database-backup.md`).
  - **Migration an toàn & idempotent**: Khởi chạy server mới trên `shop.db` cũ tự động chạy `ALTER TABLE orders ADD COLUMN express INTEGER NOT NULL DEFAULT 0` khi cột chưa có, không `DROP TABLE`, không sửa/xoá bất kỳ dòng nào.
  - **Kiểm chứng thực tế**: Đối chiếu tự động từng cột của cả 6 phiếu cũ trước và sau migration (`docs/evidence/migration-check.txt`, `docs/evidence/legacy-data-verification.md`): 6/6 bản ghi khớp 100% về `id`, `customer`, `phone`, `service`, `weight`, `total` (`#4 Chị Hạnh` vẫn `100.000đ`), `status`, các ngày, và đều có `express = 0` (`false`). Ngoài ra `test/express.test.js` đã kiểm chứng khởi động server 2 lần liên tiếp trên cùng DB cũ để xác nhận tính idempotent, và kiểm chứng reload trình duyệt giữ nguyên cả đơn gấp (`#7`, `#8`) lẫn đơn cũ (`#1`–`#6`).
- **Cách quay lại bản trước (Rollback)**:
  1. Dừng server (`Ctrl+C`).
  2. Hoàn tác mã nguồn về mốc trước tính năng Giặt gấp (`cca7f82`) bằng `git revert <sha-post-review> <sha-express>` (không xoá lịch sử).
  3. Khôi phục tệp DB từ backup ngoài repo:
     `Copy-Item -LiteralPath '..\backups\shop-before-session14.db' -Destination '.\shop.db' -Force`
     và xác nhận mã SHA-256 khớp `2CB9C70F57151081C10FB8235F2344E566CF1EB999C81184571376B929C80A0A`.
  4. Chạy `npm run build` và `npm start`.
  - Quy trình rollback này đã được kiểm thử thực tế trên `git worktree` tạm tại `cca7f82` với bản backup DB (`GET /api/orders` trả HTTP `200`, đủ 6 phiếu gốc không có cột `express`, `PRAGMA integrity_check = ok`, `3/3` test pass — chi tiết tại `docs/evidence/rollback-verification.md`).

## Rủi ro và nợ kỹ thuật (chưa làm)

Các phát hiện sau đến từ phiên **Review độc lập** (`docs/evidence/independent-review.md`, hội thoại `a262e32d-e528-4563-a271-20f1a890bd1f`) nhưng thuộc mã nền cũ ngoài phạm vi Bug #7 và yêu cầu Giặt gấp nên được ghi nhận để xử lý ở các ticket riêng (không sửa lan man trong đợt này):

1. **Crash server khi gọi đường dẫn thư mục tĩnh (`GET /assets`) hoặc URL lỗi cú pháp (`Important`)**: `server.js:64-65, 130-139` chỉ kiểm tra `existsSync(full)` rồi gọi `readFileSync(full)` mà không kiểm tra `statSync(full).isFile()` và không bọc `try/catch` ở async handler; gọi `GET /assets` ném `EISDIR` làm dừng server.
2. **Crash server khi `POST /api/orders` nhận `phone` là JSON Array (`Important`)**: `server.js:84` dùng `/^0\d{9}$/.test(b.phone || '')` không kiểm tra `typeof b.phone === 'string'`; mảng `["0901234567"]` vượt qua regex nhưng ném lỗi trong `node:sqlite` `.run()`.
3. **Không giới hạn kích thước request body & đọc UTF-8 theo chunk (`Important`)**: `body(req)` tại `server.js:49-57` không đặt giới hạn `maxBytes` (rủi ro OOM), không bắt `req.on('error')`, và nối `s += c` từ Buffer chunk có nguy cơ cắt giữa ký tự UTF-8 đa byte.
4. **Rủi ro mạng nội bộ & bảo mật HTTP (`Important`)**: `server.listen(PORT)` bind mọi interface (`0.0.0.0`), chưa có cơ chế xác thực, chưa kiểm tra `Content-Type` chống CSRF và thiếu security headers (`X-Content-Type-Options`, `X-Frame-Options`, `CSP`). Nên bind `127.0.0.1` nếu chỉ dùng trên máy quầy cục bộ.
5. **Phụ thuộc múi giờ hệ điều hành (`Minor`)**: `src/dates.js` dùng giờ cục bộ máy chủ — đúng trên máy Windows Việt Nam (UTC+7), nhưng nếu deploy lên Linux/Docker mặc định UTC cần thiết lập `TZ=Asia/Ho_Chi_Minh`.
6. **Xử lý lỗi & validation legacy (`Minor`)**: `body(req)` nuốt lỗi `JSON.parse` thành `{}` (`server.js:54`); `customer`/`weight` chưa kiểm tra kiểu chặt (`server.js:83,86-87`); còn khối comment CSV cũ (`server.js:123-125`).
7. **Chi tiết UX nhỏ ở Frontend (`Minor`)**: `move()` trong `src/App.jsx:43` chưa gửi header `content-type: application/json`; class `.msg` (`src/style.css:8`) dùng màu đỏ cho cả thông báo lưu thành công; `load()` chưa bắt lỗi mạng `.catch()`; danh sách phiếu vẫn sắp xếp `ORDER BY id DESC` (chỉ gắn nhãn `GẤP`, chưa ưu tiên đẩy lên đầu nếu chủ tiệm chưa yêu cầu).
8. **Khoản chênh lệch lịch sử phiếu `#4 Chị Hạnh` (`Nghiệp vụ`)**: Chờ cô Ba quyết định phương án xử lý khoản chênh `10.000đ` cho phiếu cũ đã lưu trước khi vá Bug #7.
