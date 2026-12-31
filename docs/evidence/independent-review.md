# Báo cáo Review Độc Lập & Quyết định xử lý — BTVN 1 (Giặt Là Cô Ba)

- **Hội thoại review độc lập**: `a262e32d-e528-4563-a271-20f1a890bd1f` (hội thoại mới tách biệt hoàn toàn, chỉ đọc — không chỉnh sửa mã nguồn hay dữ liệu)
- **Thời điểm review**: `2026-12-31`
- **Phạm vi đối chiếu**: `e4b4927c237873b29f56aa4e8207d0d2076ca729` (baseline) → `eb2e3a25462ad90ea03e5ee3c95acf3cdc297292` (HEAD lúc review)

---

## Phần A — Báo cáo nguyên văn từ Independent Code Reviewer

> **Phạm vi kiểm tra**: So sánh từ commit nền `e4b4927c237873b29f56aa4e8207d0d2076ca729` đến `HEAD` (`eb2e3a25462ad90ea03e5ee3c95acf3cdc297292`), đối chiếu với `docs/bug-ticket.md`, `docs/change-request.md` và toàn bộ 14 hạng mục trong `docs/review-prompt.md`.
> **Cam kết chỉ đọc**: Không chỉnh sửa/tạo/xoá bất kỳ tệp nào trong repository; không mở hay tác động vào tệp `shop.db` đang tồn tại; mọi kiểm chứng bổ sung chỉ chạy trên dữ liệu trong bộ nhớ (`:memory:`) hoặc DB tạm của `npm test`.

### 1. Tóm tắt kết quả `git log`, `git diff --stat` và `npm test`

- Lịch sử commit:
  - `eb2e3a2` `feat: support express laundry orders` (6 files changed, 440 insertions(+), 28 deletions(-))
  - `cca7f82` `fix: apply laundry discount from five kilograms` (1 file changed, 1 insertion(+), 1 deletion(-))
  - `6a3d249` `test: reproduce five kilogram discount mismatch` (2 files changed, 154 insertions(+), 1 deletion(-))
  - `e4b4927` `giao dien, sua gia, bo csv` *(baseline)*
- `git diff --stat e4b4927c237873b29f56aa4e8207d0d2076ca729..HEAD`: `8 files changed, 594 insertions(+), 29 deletions(-)`.
- `npm test` (Node `v22.17.1`): `tests 11, suites 5, pass 11, fail 0`.
- Kiểm chứng số học độc lập bằng `BigInt` trên **6.000 tổ hợp** (`0.1..100.0` kg bước `0.1` × 3 dịch vụ × thường/gấp): **0 sai lệch**.

### 2. Bảng phát hiện chi tiết

| Phát hiện | File:dòng | Mức độ | Phân loại | Chi tiết & bằng chứng |
|---|---|---|---|---|
| 1. Crash server (DoS 1 request) khi gọi đường dẫn thư mục tĩnh (`GET /assets`) hoặc URL lỗi cú pháp do thiếu `try/catch` và `isFile()` | `server.js:64-65, 130-139` | Important | Nợ kỹ thuật | `existsSync(full)` không kiểm tra `statSync(full).isFile()`; gọi `GET /assets` ném `EISDIR`, thiếu `try/catch` ở handler async làm crash server. |
| 2. Crash server (DoS) qua `POST /api/orders` khi `phone` là JSON Array do thiếu kiểm tra `typeof b.phone === 'string'` | `server.js:64, 84, 95-96` | Important | Nợ kỹ thuật | `RegExp.test(["0901234567"])` vượt qua validation nhưng `node:sqlite` `.run(["0901234567"])` ném `Error: Unknown named parameter '0'`. |
| 3. Không giới hạn kích thước request body + thiếu `req.on('error')` + ghép chuỗi Buffer chunk không an toàn UTF-8 | `server.js:49-57` | Important | Nợ kỹ thuật | `body(req)` tích luỹ `s += c` không có `maxBytes`, có nguy cơ OOM và cắt ký tự UTF-8 đa byte. |
| 4. Bind `0.0.0.0`, không có xác thực, không kiểm tra `Content-Type`/CSRF và thiếu security headers | `server.js:38-41, 138, 142` | Important | Nợ kỹ thuật | `server.listen(PORT)` mở toàn bộ mạng LAN không auth; thiếu `X-Content-Type-Options`, `X-Frame-Options`, `CSP`. Không phát hiện XSS hay secret hard-code. |
| 5. `calculateOrderTotal` trả về `NaN` với khoá prototype (`toString`/`constructor`) hoặc `weight = Infinity` | `src/pricing.js:12-16` | Minor | Nghi vấn | `SERVICE_PRICES['toString']` trả về hàm nên `calculateOrderTotal('toString', 5)` ra `NaN`; `weight = Infinity` ra `NaN`. Backend đã chặn qua whitelist & `w <= 100`, nhưng guard trực tiếp trong hàm dùng chung sẽ an toàn hơn. |
| 6. Ô nhập số kg trên UI chưa có `min`/`max` nên preview vẫn hiển thị tiền khi `weight > 100` trước khi server trả `400` | `src/App.jsx:25, 58` | Minor | Nhận xét | Không gây lưu sai (server chặn `w <= 100`). |
| 7. Chính sách chấp nhận `express: null` coi như `false` chưa có test tường minh cùng các giá trị sai khác (`0`, `1`, `'false'`) | `server.js:88-91`, `test/express.test.js:176-209` | Minor | Nghi vấn | `express: null` hợp lý theo nghĩa "bỏ trống", nên bổ sung test tường minh cho `null`, `0`, `1`, `'false'`. |
| 8. Ngày cục bộ phụ thuộc biến môi trường `TZ` của máy chạy Node | `src/dates.js:4-16` | Minor | Nghi vấn | Đúng trên Windows giờ Việt Nam (UTC+7); nếu chạy Linux/Docker cần đặt `TZ=Asia/Ho_Chi_Minh`. |
| 9. Độ phủ test tự động thiếu kịch bản regression cho `/api/report`, lọc `?q=&status=`, và chu trình trạng thái đầy đủ | `test/express.test.js`, `test/orders.test.js` | Minor | Nhận xét | Nên bổ sung test regression cho tính năng cũ để tăng tự tin chống hồi quy. |
| 10. Lỗi JSON hỏng bị nuốt âm thầm thành `{}`; validation `customer`/`weight` còn lỏng | `server.js:54, 83, 86-87` | Minor | Nợ kỹ thuật | Hành vi có sẵn từ baseline. |
| 11. `move()` thiếu header JSON; `.msg` dùng màu đỏ cả khi thành công; `load()` không bắt lỗi mạng | `src/App.jsx:18-22, 43`, `src/style.css:8` | Minor | Nợ kỹ thuật | Hành vi có sẵn từ baseline. |
| 12. Seed `#4 Chị Hạnh` giữ nguyên `total = 100000` và `express = 0` | `server.js:35` | Info | Hành vi cũ có chủ đích | Khớp yêu cầu `docs/bug-ticket.md` và `docs/change-request.md` mục 6. |
| 13. Không tự động đẩy đơn `GẤP` lên đầu danh sách | `server.js:69`, `src/App.jsx:74-85` | Info | Nhận xét | Đúng phạm vi `docs/change-request.md` (hiển thị chữ `GẤP`), tránh đổi hành vi sắp xếp ngoài yêu cầu. |
| 14. `README.md` cũ lỗi thời & còn comment CSV thừa trong `server.js` | `README.md:1-25`, `server.js:123-125` | Info | Nợ kỹ thuật | `README.md` thuộc bước bàn giao sẽ cập nhật; comment CSV ghi nhận nợ kỹ thuật. |
| 15. Lưu ý không chạm trực tiếp `shop.db` trong phiên review & cần chạy `npm run build` trên môi trường mới | `.gitignore:2-3`, `server.js:133-136` | Info | Nhận xét | Đã có biên bản đối chiếu `shop.db` riêng tại `docs/evidence/migration-check.txt` và `legacy-data-verification.md`. |

### 3. Kết luận từ Independent Reviewer

- **Không có lỗi chặn release (0 lỗi xác nhận)** trong phạm vi Bug #7 + Giặt gấp. Đạt toàn bộ 14 hạng mục trọng yếu về giá, giảm giá, phụ phí gấp, ngày hẹn, migration, dữ liệu cũ, API compatibility, SQL an toàn, UI và build.

---

## Phần B — Bảng phân loại & Quyết định xử lý sau review

| Phát hiện | File:dòng | Mức độ | Đã kiểm chứng | Quyết định |
|---|---|---|---|---|
| 1–4. Hardening `server.js` có sẵn từ baseline (`GET /assets` EISDIR, `phone` dạng mảng, giới hạn body, bind `0.0.0.0`/auth/CSRF/headers) | `server.js:38-65, 84, 130-142` | Important | Đã kiểm chứng bằng đọc code & mô phỏng `node:sqlite` | **Chưa sửa — Ghi vào mục Rủi ro & Nợ kỹ thuật** trong `docs/handover.md`. Lý do: toàn bộ thuộc mã legacy có sẵn từ baseline, nằm ngoài phạm vi Bug #7 và Giặt gấp (tuân thủ nguyên tắc không sửa lan man ngoài ticket). |
| 5. `calculateOrderTotal` trả về `NaN` với khoá prototype (`toString`) hoặc `Infinity` | `src/pricing.js:12-16` | Minor | Đã kiểm chứng thực tế (`calculateOrderTotal('toString', 5)` → `NaN`) | **Sửa ngay** (thuộc mã mới tạo trong đợt này): dùng `Object.hasOwn(SERVICE_PRICES, service)` và `Number.isFinite(numericWeight)` + thêm regression test. |
| 6. Input số kg trên UI chưa có `min`/`max` | `src/App.jsx:58` | Minor | Đã kiểm chứng | **Không sửa HTML5 `min`/`max`**, ghi nhận nhận xét. Lý do: tránh HTML5 native validation chặn form trước khi hiển thị thông báo lỗi tiếng Việt từ server khi kiểm thử giá trị biên (`weight > 100`). |
| 7 & 9. Mở rộng test regression cho `express: null`/`0`/`1`/`'false'`, `/api/report`, bộ lọc `?q=&status=`, vòng đời trạng thái | `test/express.test.js` | Minor | Đã kiểm chứng | **Sửa ngay (bổ sung test)** trong `test/express.test.js` mà không sửa `test/orders.test.js`, giúp khoá chặt regression cả chức năng cũ và mới. |
| 8. Phụ thuộc múi giờ `TZ` khi deploy trên Linux/Docker | `src/dates.js:4-16` | Minor | Đã kiểm chứng | **Không sửa code — Ghi lưu ý vận hành** vào `README.md` và mục Rủi ro trong `docs/handover.md` (đặt `TZ=Asia/Ho_Chi_Minh` khi chạy trên container UTC). |
| 10–11. Nuốt lỗi JSON hỏng, validation `customer`, header `move()`, màu `.msg`, `load()` catch | `server.js:54, 83`, `src/App.jsx:18-43` | Minor | Đã kiểm chứng | **Chưa sửa — Ghi vào Nợ kỹ thuật** trong `docs/handover.md` (hành vi legacy ngoài phạm vi). |
| 12–13. Giữ nguyên phiếu `#4 Chị Hạnh` (`100000`, `express=false`) và thứ tự `ORDER BY id DESC` | `server.js:35, 69` | Info | Đã kiểm chứng | **Giữ nguyên có chủ đích** theo đúng `docs/bug-ticket.md` và `docs/change-request.md`. |
| 14. `README.md` cũ lỗi thời | `README.md:1-25` | Info | Đã kiểm chứng | **Cập nhật `README.md`** chính xác theo bước bàn giao; comment CSV giữ nguyên / ghi vào Nợ kỹ thuật. |
