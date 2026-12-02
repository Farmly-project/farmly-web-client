# 🌿 Farmly Web Client (`farmly-web-client`)

Giao diện ứng dụng web thương mại điện tử nông sản sạch và cổng quản trị vận hành nội bộ **Farmly**, được xây dựng bằng **React, TypeScript, Vite** và **Tailwind CSS**.

---

### ✨ Tính năng Nổi bật

- **Cổng mua sắm & Truy xuất nguồn gốc minh bạch (Storefront):**
  - Duyệt danh mục nông sản VietGAP, săn ưu đãi **Flash Sale** và đăng ký **Gói nông sản định kỳ**.
  - **Trang truy xuất QR công khai:** Khách hàng quét mã QR trên bao bì để xem trực tiếp ngày thu hoạch, hạn sử dụng, tiêu chuẩn lô hàng và toàn bộ nhật ký canh tác tại nông trại.
  - **Thanh toán VietQR liền mạch:** Tích hợp mã QR PayOS kèm cơ chế tự động kiểm tra trạng thái thanh toán (_Polling_) mỗi 3 giây và cập nhật đơn hàng tức thì.
- **Hệ thống Dashboard phân quyền theo vai trò (Role-Based Access Control):**
  - **Không gian Khách hàng:** Quản lý đơn hàng, theo dõi lịch giao gói định kỳ, gửi khiếu nại kèm minh chứng hình ảnh/video và đánh giá sản phẩm.
  - **Không gian Vận hành (Admin / Sales / Farm Staff):** Giao diện quản trị trực quan với Sidebar cố định, bảng dữ liệu tối ưu thao tác nhanh cho quản lý lô hàng FEFO, duyệt đơn, xử lý khiếu nại và thống kê doanh thu.
- **Thiết kế Responsive đa thiết bị:** Tương thích mượt mà từ màn hình Desktop đến điện thoại di động (`375px` – `1440px`).

---

### 🛠️ Công nghệ sử dụng

- **Core:** React 19, TypeScript, Vite
- **Styling & Icons:** Tailwind CSS, Lucide React
- **Routing & HTTP Client:** React Router DOM, Axios (Interceptors tự động đính kèm Token & xử lý hết hạn phiên)

---

### 📸 Hình ảnh Giao diện Thực tế

|         Trang chủ & Danh mục Sản phẩm          |           Truy xuất Nguồn gốc QR theo Lô           |
| :--------------------------------------------: | :------------------------------------------------: |
| ![Trang chủ Farmly](docs/screenshots/home.png) | ![Gói định kỳ](docs/screenshots/subscriptions.png) |

|          Thanh toán VietQR (PayOS)           |            Dashboard Quản lý Lô hàng FEFO             |
| :------------------------------------------: | :---------------------------------------------------: |
| ![Thanh toán](docs/screenshots/checkout.png) | ![Dashboard Quản trị](docs/screenshots/dashboard.png) |

---

### 💻 Hướng dẫn Cài đặt & Chạy Local

**1. Clone repository và cài đặt thư viện:**

```bash
git clone [https://github.com/Farmly-project/farmly-web-client.git](https://github.com/Farmly-project/farmly-web-client.git)
cd farmly-web-client
npm install
```

**2. Cấu hình biến môi trường:**
Tạo file `.env` ở thư mục gốc và trỏ tới địa chỉ Backend API:

```env
VITE_API_BASE_URL=http://localhost:5000/api
```

**3. Khởi chạy ứng dụng:**

```bash
# Chạy môi trường development (hỗ trợ mở qua mạng LAN bằng --host)
npm run dev

# Build bản production
npm run build
```
