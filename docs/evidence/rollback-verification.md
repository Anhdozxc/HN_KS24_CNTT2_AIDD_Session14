# Bằng chứng kiểm thử quy trình Rollback (Worktree tạm)

- **Mục tiêu**: Xác minh thực tế khả năng quay lại phiên bản trước tính năng Giặt gấp (`cca7f82`) và khôi phục cơ sở dữ liệu từ bản sao lưu `backups/shop-before-session14.db` mà không làm ảnh hưởng nhánh chính `main`.
- **Thời điểm kiểm thử**: `2026-12-31`

## Các bước đã thực hiện trên môi trường tách biệt

1. Tạo worktree tạm (detached HEAD tại commit `cca7f82`, ngay trước commit `eb2e3a2`):
   `git worktree add --detach %TEMP%\laundry-rollback-wt-... cca7f82`
2. Sao chép bản backup `D:\ADV-k24 [AI Driven Software Development]\LESSON14\backups\shop-before-session14.db` sang `restored-shop.db` trong worktree tạm.
3. Đối chiếu SHA-256 của bản khôi phục:
   `2CB9C70F57151081C10FB8235F2344E566CF1EB999C81184571376B929C80A0A` (khớp 100% với `docs/evidence/database-backup.md`).
4. Khởi chạy `node server.js` của commit `cca7f82` trên cổng tạm với `DB_PATH=restored-shop.db` và gọi `GET /api/orders`:
   - HTTP `200`, số lượng bản ghi: `6`.
   - `Has express key on order #4: false`.
   - Phiếu `#4 Chị Hạnh`: `{"id":4,"customer":"Chị Hạnh","phone":"0901000444","service":"wash_dry","weight":5,"total":100000,"status":"received","receivedDate":"2026-12-31","pickupDate":"2027-01-02","deliveredDate":null}`.
5. Kiểm tra SQLite trực tiếp trên `restored-shop.db`:
   - Schema bảng `orders`: `id, customer, phone, service, weight, total, status, received_date, pickup_date, delivered_date` (đúng 10 cột trước nâng cấp).
   - `PRAGMA integrity_check`: `[{"integrity_check":"ok"}]`.
6. Chạy `node --test` trên worktree tạm: `3/3 pass` (`fail 0`, exit code `0`).
7. Dọn dẹp hoàn toàn worktree tạm bằng `git worktree remove --force`; repository chính và cơ sở dữ liệu sau nâng cấp hoàn toàn không bị ảnh hưởng.
