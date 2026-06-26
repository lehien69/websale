# Website ban hang tich hop PosApp

Project Node.js gom:

- Frontend ban hang: danh sach san pham, gio hang, tao don.
- Quan tri san pham local: tao/sua san pham rieng cua website, khong day san pham ve PosApp trong giai doan 1.
- Backend Express: API san pham local, checkout, proxy lay don tu PosApp.
- PosApp client: goi `GET /api/public/orders/`, validate format ngay, gioi han 30 ngay/query va khoang 3 thang gan nhat.
- Submit order sang PosApp theo docs moi: `POST /v1/partner/orders`.
- Báo cáo nhỏ: doanh thu, số đơn, lợi nhuận theo ngày/tuần/tháng, có biểu đồ.

## Chay project

```bash
npm install
cp .env.example .env
npm start
```

Mo web tai:

```text
http://localhost:3000
```

## Cau hinh PosApp

Sửa file `.env`:

```env
POSAPP_BASE_URL=https://retail-api.posapp.vn
POSAPP_ORDER_BASE_URL=https://dev-api-order.posapp.vn
POSAPP_API_KEY=key-that-cua-ban
POSAPP_SHOP_ID=shop-id-cua-ban
POSAPP_DEFAULT_PRODUCT_ID=pos-product-id-dai-dien
POSAPP_DEFAULT_UNIT_ID=pos-unit-id-dai-dien
POSAPP_DEFAULT_UNIT_NAME=cai
POSAPP_AUTH_HEADER=X-Api-Key
```

Docs khong ghi `shop_id` trong query, nhung API thuc te co the yeu cau. Neu key PosApp co dang `2|...`, thu dung phan truoc dau `|` lam `POSAPP_SHOP_ID`.

Trong giai doan 1, san pham cua web khong duoc day sang PosApp. Khi submit don, moi item can co `product_id` theo PosApp. Vi vay co 2 cach:

- Điền `POS product id` riêng khi tạo/sửa sản phẩm.
- Hoac de trong, backend se dung `POSAPP_DEFAULT_PRODUCT_ID` va `POSAPP_DEFAULT_UNIT_ID` lam san pham/don vi dai dien tren PosApp.

Docs PosApp hien co dang hoi lech nhau: endpoint parameter co `X-Api-Key`, con security scheme dung `PosApp-Token`. Backend nay cho phep chon header qua `.env`. Neu PosApp cua ban yeu cau header `PosApp-Token` thay vi `X-Api-Key`, doi:

```env
POSAPP_AUTH_HEADER=PosApp-Token
```

Base URL theo docs:

```env
# API lay danh sach don theo docs cu
POSAPP_BASE_URL=https://retail-api.posapp.vn

# API submit order theo docs moi
POSAPP_ORDER_BASE_URL=https://dev-api-order.posapp.vn

# Prod cua API submit order
POSAPP_ORDER_BASE_URL=https://api-order.posapp.vn
```

Header cho API submit order la:

```text
X-API-Key
```

Endpoint submit order:

```text
POST /v1/partner/orders
```

Endpoint catalog/shop trong docs moi:

```text
GET /v1/shop/info
GET /v1/shop/products
```

Docs cu:

```env
POSAPP_BASE_URL=https://payment.posapp.vn
```

## API noi bo

```text
GET  /api/health
GET  /api/products        # san pham local cua website
POST /api/products
PUT  /api/products/:id
POST /api/checkout        # tao local va submit sang PosApp /v1/partner/orders
POST /api/orders/:id/retry-posapp
GET  /api/local-orders
GET  /api/reports/sales?period=day|week|month
GET  /api/posapp/orders
GET  /api/posapp/shop
```

Checkout se gui payload PosApp gom `order_id`, `grand_total`, `paid_total`, `payment_type`, `customer`, `delivery_info`, va `items`. Mapping thanh toan: tien mat -> `CASH`, chuyen khoan -> `CASHLESS`, COD -> `CASH` voi `paid_total=0` va `delivery_info.shipcod_flg=1`.
