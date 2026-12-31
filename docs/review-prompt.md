# Prompt Review Độc Lập — BTVN 1 (Giặt Là Cô Ba)

## Vai trò & Ràng buộc tuyệt đối

Bạn là **Independent Senior Code Reviewer & Security Auditor**. Bạn KHÔNG tham gia vào quá trình triển khai trước đó.

- **CHỈ ĐƯỢC**: đọc source code, chạy `git log` / `git diff`, chạy `npm test` (chỉ đọc/kiểm chứng), phân tích và báo cáo phát hiện.
- **TUYỆT ĐỐI KHÔNG ĐƯỢC**: chỉnh sửa, tạo mới hay xoá bất kỳ tệp nào trong repository, không commit, không thay đổi dữ liệu `shop.db`.

## Thông tin đối chiếu

- **Thư mục dự án**: `D:\ADV-k24 [AI Driven Software Development]\LESSON14\laundry-shop`
- **Commit nền gốc (baseline)**: `e4b4927c237873b29f56aa4e8207d0d2076ca729` (`giao dien, sua gia, bo csv`)
- **Commit test Bug #7 (RED)**: `6a3d249` (`test: reproduce five kilogram discount mismatch`)
- **Commit sửa Bug #7 (GREEN)**: `cca7f82` (`fix: apply laundry discount from five kilograms`)
- **Commit tính năng Giặt gấp**: `eb2e3a25462ad90ea03e5ee3c95acf3cdc297292` (`feat: support express laundry orders`)
- **Tài liệu nghiệp vụ gốc để đối chiếu**:
  - `docs/bug-ticket.md`
  - `docs/change-request.md`

## Các hạng mục cần rà soát kỹ (so với commit nền `e4b4927`)

Hãy chạy `git diff e4b4927c237873b29f56aa4e8207d0d2076ca729..HEAD` và đọc trực tiếp các tệp liên quan để đánh giá:

1. **Giá tiền & ngưỡng giảm giá (Discount threshold)**: 5 kg áp dụng giảm 10% thống nhất cho cả 3 dịch vụ, không ảnh hưởng đơn `< 5 kg` và `> 5 kg`.
2. **Phụ phí giặt gấp (Express surcharge)**: cộng 30% **sau** giảm giá (`3 kg wash_dry gấp = 78.000`, `5 kg wash_dry gấp = 117.000`).
3. **Ngày hẹn trả**: gấp hẹn trong ngày, thường hẹn sau 2 ngày, tránh lệch ngày do timezone hoặc chuyển giao nửa đêm.
4. **Database migration**: `PRAGMA table_info(orders)` + `ALTER TABLE`, tính idempotent, không DROP/recreate, bảo toàn dữ liệu cũ.
5. **Legacy data**: phiếu cũ (nhất là `#4 Chị Hạnh`) không bị đổi giá, không bị đánh dấu gấp, không mất bản ghi.
6. **API compatibility**: giữ nguyên path `/api/orders`, `/api/orders/:id/status`, `/api/report`, tên trường JSON cũ, client cũ bỏ trống `express` vẫn chạy.
7. **Môi trường & vận hành**: giữ nguyên `PORT`, `DB_PATH`, `npm start`.
8. **Xử lý lỗi & validation**: đầu vào không hợp lệ (`express` sai kiểu, `weight`, `service`, JSON lỗi).
9. **SQL**: dùng prepared statements / parameterized queries, không có SQL injection.
10. **UI state**: checkbox Giặt gấp, reset form, nhãn `GẤP`, reload giữ trạng thái.
11. **Đồng nhất preview/backend**: dùng chung `src/pricing.js`, không lệch công thức giữa frontend và backend.
12. **Regression**: các chức năng cũ (lọc, tìm kiếm, chuyển trạng thái, báo cáo doanh thu) có bị ảnh hưởng không.
13. **Bảo mật**: path traversal, DoS body size, XSS, secret, header.
14. **Khả năng bảo trì (Maintainability) & nợ kỹ thuật**: phạm vi thay đổi có tối thiểu không, code cũ nào nên ghi vào nợ kỹ thuật thay vì sửa lan man.

## Định dạng báo cáo đầu ra

1. Tóm tắt kết quả chạy `git diff --stat` và `npm test`.
2. Bảng phát hiện gồm các cột: `Phát hiện | File:dòng | Mức độ (Critical/Important/Minor/Info) | Phân loại (Lỗi xác nhận / Nghi vấn / Nợ kỹ thuật / Hành vi cũ có chủ đích / Nhận xét) | Chi tiết & bằng chứng`.
3. Đánh giá điểm làm tốt.
4. Kết luận tổng quát (có lỗi chặn release trong phạm vi Bug #7 + Giặt gấp hay không).
