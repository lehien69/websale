# Test cases

## Checkout

1. Giỏ hàng trống: nút `Chọn sản phẩm để tạo đơn` bị disable.
2. Thêm sản phẩm vào giỏ: nút đổi thành `Tạo đơn và gửi PosApp` và có thể bấm.
3. Bấm tạo đơn: nút tạm disable, hiện `Đang tạo đơn...`.
4. Tạo đơn thành công: giỏ hàng trống lại, nút bị disable, danh sách đơn hàng và báo cáo tự cập nhật.
5. PosApp trả lỗi: đơn vẫn hiện trong danh sách đơn hàng, thông báo lỗi không bị kẹt ở `Đang tạo đơn...`.
6. Request tạo đơn quá lâu: sau 30 giây UI báo timeout và mở lại nút nếu giỏ vẫn còn hàng.

## Required fields

1. Họ tên, Điện thoại, Phương thức thanh toán có dấu `*`.
2. Tên sản phẩm, Giá bán, Giá vốn có dấu `*`.

## Realtime data

1. Lưu sản phẩm xong: danh sách hàng hóa và màn bán hàng tự cập nhật.
2. Tạo đơn xong: danh sách đơn hàng và báo cáo tự cập nhật.
3. Gửi lại PosApp xong: trạng thái đơn và báo cáo tự cập nhật.
4. Tab đang mở: dữ liệu tự đồng bộ định kỳ mà không cần nút tải lại.

## Giai đoạn 3

1. Sidebar hiển thị theo thứ tự: Bán hàng, Đơn hàng, Hàng hóa, Báo cáo.
2. Sidebar không còn chữ `Danh sách đơn hàng`.
3. Trong màn Hàng hóa, bấm `Đồng bộ từ PosApp`.
4. Sau khi sync thành công, danh sách hàng hóa tăng/cập nhật và các sản phẩm đồng bộ có nguồn `PosApp`.
5. Sản phẩm PosApp có thể thêm vào giỏ và tạo đơn như sản phẩm local.
