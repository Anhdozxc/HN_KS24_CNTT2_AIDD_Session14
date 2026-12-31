# Bằng chứng sao lưu cơ sở dữ liệu trước migration (Session 14)

- **Thời điểm sao lưu**: `2026-12-31 08:03:40 +07:00`
- **Cơ sở dữ liệu nguồn**: `D:\ADV-k24 [AI Driven Software Development]\LESSON14\laundry-shop\shop.db`
- **Tệp sao lưu (nằm ngoài Git repository)**: `D:\ADV-k24 [AI Driven Software Development]\LESSON14\backups\shop-before-session14.db`
- **Phương pháp sao lưu**: SQLite `VACUUM INTO ?` thông qua `node:sqlite` (`DatabaseSync`) — sao lưu nguyên tử, nhất quán toàn bộ giao dịch (không copy nóng gây thiếu dữ liệu journal/WAL).
- **Dung lượng tệp sao lưu**: `12.288 bytes` (> 0).
- **Mã băm SHA-256 (tệp backup)**:
  `2CB9C70F57151081C10FB8235F2344E566CF1EB999C81184571376B929C80A0A`
- **Mã băm SHA-256 (tệp `shop.db` trước migration)**:
  `1D17C1F669186B860E2A1801BCACD0D07A5587BDBF644B168979EFF95103888D`
- **Kiểm tra toàn vẹn (`PRAGMA integrity_check`)**: `[{"integrity_check":"ok"}]`
- **Schema bảng `orders` trong backup (10 cột gốc, chưa có `express`)**:
  `id`, `customer`, `phone`, `service`, `weight`, `total`, `status`, `received_date`, `pickup_date`, `delivered_date`.
- **Tổng số phiếu trong backup**: `6` phiếu (đã xác nhận còn nguyên phiếu `#4 Chị Hạnh` với `wash_dry`, `5 kg`, `total = 100000`, `status = received`).

| ID | Khách hàng | SĐT | Dịch vụ | Số kg | Tổng tiền | Trạng thái | Ngày nhận | Hẹn trả | Ngày trả |
|---:|---|---|---|---:|---:|---|---|---|---|
| 1 | Anh Dũng | 0901000111 | `wash` | 3 | 45.000 | `delivered` | 2026-12-29 | 2026-12-31 | 2026-12-31 |
| 2 | Chị Mai | 0901000222 | `wash_iron` | 2 | 60.000 | `ready` | 2026-12-29 | 2026-12-31 | `null` |
| 3 | Bác Tâm | 0901000333 | `wash_dry` | 7 | 126.000 | `washing` | 2026-12-30 | 2027-01-01 | `null` |
| 4 | Chị Hạnh | 0901000444 | `wash_dry` | 5 | 100.000 | `received` | 2026-12-31 | 2027-01-02 | `null` |
| 5 | Khách thử Bug 7 | 0901999888 | `wash_dry` | 5 | 100.000 | `received` | 2026-12-31 | 2027-01-02 | `null` |
| 6 | Khách sau sửa Bug 7 | 0901999777 | `wash_dry` | 5 | 90.000 | `received` | 2026-12-31 | 2027-01-02 | `null` |

> Lưu ý: Tệp `.db` backup được lưu ngoài thư mục Git và không đưa lên GitHub.
