# Biên bản kiểm chứng dữ liệu cũ trước và sau migration

- **Thời điểm đối chiếu**: `2026-12-31`
- **Bản trước migration (backup)**: `D:\ADV-k24 [AI Driven Software Development]\LESSON14\backups\shop-before-session14.db`
- **Bản sau migration (live DB)**: `D:\ADV-k24 [AI Driven Software Development]\LESSON14\laundry-shop\shop.db`
- **Log đối chiếu thô**: `docs/evidence/migration-check.txt`

## 1. Thay đổi schema (`PRAGMA table_info(orders)`)

- **Trước migration**: 10 cột (`id`, `customer`, `phone`, `service`, `weight`, `total`, `status`, `received_date`, `pickup_date`, `delivered_date`).
- **Sau migration**: 11 cột — bổ sung duy nhất cột `cid=10`, `name="express"`, `type="INTEGER"`, `notnull=1`, `dflt_value="0"`.
- **`PRAGMA integrity_check` sau migration**: `[{"integrity_check":"ok"}]`.
- **Tính idempotent**: Đã kiểm chứng khởi động lại server nhiều lần trên DB đã migrate (trong `test/express.test.js` và kiểm tra trực tiếp) — không báo lỗi, không nhân đôi cột.

## 2. Đối chiếu toàn bộ 6 bản ghi trước và sau migration

| ID | Khách hàng | SĐT | Dịch vụ | Số kg | Total (Trước → Sau) | Trạng thái (Trước → Sau) | Ngày nhận → Hẹn trả → Ngày trả | `express` sau migration | Kết quả |
|---:|---|---|---|---:|---|---|---|---|---|
| 1 | Anh Dũng | 0901000111 | `wash` | 3 | 45.000 → 45.000 | `delivered` → `delivered` | `2026-12-29` → `2026-12-31` → `2026-12-31` | `0` (`false`) | Khớp 100% |
| 2 | Chị Mai | 0901000222 | `wash_iron` | 2 | 60.000 → 60.000 | `ready` → `ready` | `2026-12-29` → `2026-12-31` → `null` | `0` (`false`) | Khớp 100% |
| 3 | Bác Tâm | 0901000333 | `wash_dry` | 7 | 126.000 → 126.000 | `washing` → `washing` | `2026-12-30` → `2027-01-01` → `null` | `0` (`false`) | Khớp 100% |
| 4 | Chị Hạnh | 0901000444 | `wash_dry` | 5 | 100.000 → 100.000 | `received` → `received` | `2026-12-31` → `2027-01-02` → `null` | `0` (`false`) | Khớp 100% |
| 5 | Khách thử Bug 7 | 0901999888 | `wash_dry` | 5 | 100.000 → 100.000 | `received` → `received` | `2026-12-31` → `2027-01-02` → `null` | `0` (`false`) | Khớp 100% |
| 6 | Khách sau sửa Bug 7 | 0901999777 | `wash_dry` | 5 | 90.000 → 90.000 | `received` → `received` | `2026-12-31` → `2027-01-02` → `null` | `0` (`false`) | Khớp 100% |

## 3. Kết luận

- Tổng số bản ghi trước migration: **6**. Sau migration: **6** (không mất bản ghi).
- Không có bất kỳ thay đổi nào về `id`, `customer`, `phone`, `service`, `weight`, `total`, `status`, `received_date`, `pickup_date`, `delivered_date`.
- Toàn bộ 6 phiếu cũ đều được đọc với `express = false` (`0` trong SQLite), không phiếu cũ nào bị coi là giặt gấp.
- Phiếu `#4 Chị Hạnh` vẫn giữ nguyên `total = 100.000 đ` theo quyết định bảo toàn dữ liệu lịch sử.
