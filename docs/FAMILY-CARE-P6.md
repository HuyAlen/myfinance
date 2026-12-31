# Family Care P6 — Chi phí của con

Tab "Chi phí" trên `/family-care`, gắn giao dịch chi tiêu thật với các bé.

## Nguyên tắc

- Giao dịch tài chính là nguồn dữ liệu duy nhất. P6 không có sổ cái riêng và không ghi vào giao dịch, ví, ngân sách, tiết kiệm hay mục tiêu.
- Document `family_care_documents.doc = 'expenses'` chỉ lưu: liên kết theo id giao dịch và không gian tài chính, cách phân bổ, ánh xạ danh mục, quỹ đã gắn, hồ sơ y tế được thanh toán.
- Số tiền hiển thị luôn đọc qua service tài chính sẵn có, nên RLS của tài chính quyết định ai thấy gì. Family Care vẫn là dữ liệu riêng của từng tài khoản.

## Quy tắc tính

- Chỉ giao dịch `isRealExpenseTransaction` được liên kết: không gồm thu, chuyển tiền, tiết kiệm, đầu tư.
- Mỗi giao dịch có tối đa một liên kết trong một không gian tài chính. Tổng đếm "phần dành cho con" một lần.
- Phần của từng bé cộng phần chung luôn bằng phần dành cho con. Đồng lẻ được chia theo số dư lớn nhất, chia đều theo thứ tự id.
- Giao dịch đổi số tiền, bị xóa hoặc không còn là chi tiêu: không tính vào tổng, hiện ở "Cần đối soát".
- Hoàn tiền: liên kết với giao dịch thu có thật. Tổng chi giữ nguyên như trang Giao dịch, số hoàn và số ròng hiển thị riêng.
- Tiền tệ: giao dịch MyFinance là VND, nên không có quy đổi.
- Kỳ trước của một kỳ đang chạy là cùng số ngày đầu kỳ.

## Y tế, ngân sách, quỹ

- `cost` trên hồ sơ tiêm, khám, thuốc là số ghi tay hoặc dự kiến, không bao giờ cộng vào chi phí.
- Một hóa đơn có thể thanh toán nhiều hồ sơ. Một hồ sơ thuộc tối đa một hóa đơn.
- Ngân sách là ngân sách danh mục sẵn có, tính bằng `calculateBudgetSpending`. Có thể gồm khoản không dành cho con và giao diện ghi rõ.
- Quỹ và mục tiêu chỉ đọc, không cộng gộp số dư.
- KPI Kế hoạch năm được tạo trong Kế hoạch năm (nguồn mục tiêu, tiết kiệm hoặc danh mục chi). P6 chỉ hiển thị KPI đang theo dõi.

## Migration

Chạy `frontend/supabase/family-care-p6.sql` trong Supabase SQL Editor, sau P5. Script chỉ nới check constraint tên document. Câu truy vấn xác nhận nằm cuối file, kỳ vọng `true, true, true, true, false`.

Rollback: trước khi có dữ liệu `expenses`, chạy lại constraint của `family-care-p5.sql`. Sau khi đã có dữ liệu, phải xóa các dòng `expenses` trước, tức là mất liên kết và phân bổ (không mất giao dịch), nên chỉ rollback mã ứng dụng là đủ: bản cũ bỏ qua document này.

Lưu ý: bản ứng dụng cũ vẫn đọc được hồ sơ sức khỏe có trường `cost`.
