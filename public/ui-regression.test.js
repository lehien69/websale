const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const indexHtml = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const shopHtml = fs.readFileSync(path.join(__dirname, "shop.html"), "utf8");
const appJs = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
const shopJs = fs.readFileSync(path.join(__dirname, "shop.js"), "utf8");
const stylesCss = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
const serverJs = fs.readFileSync(path.join(__dirname, "..", "src", "server.js"), "utf8");
const storeJs = fs.readFileSync(path.join(__dirname, "..", "src", "store.js"), "utf8");

test("checkout button is disabled until the cart has products", () => {
  assert.match(indexHtml, /id="submitOrderButton"[^>]*disabled/);
  assert.match(appJs, /button\.disabled = !hasItems \|\| isSubmittingOrder/);
});

test("required checkout and product fields show a visible asterisk", () => {
  const requiredLabels = [
    "Họ tên",
    "Điện thoại",
    "Phương thức thanh toán",
    "Tên sản phẩm",
    "Giá bán",
    "Giá vốn",
  ];

  for (const label of requiredLabels) {
    assert.match(indexHtml, new RegExp(`${label} <span class="required">\\*</span>`));
  }
});

test("checkout cannot remain stuck in submitting state", () => {
  assert.match(appJs, /try \{/);
  assert.match(appJs, /catch \(error\)/);
  assert.match(appJs, /finally \{/);
  assert.match(appJs, /isSubmittingOrder = false/);
  assert.match(appJs, /AbortController/);
});

test("checkout stores the form before async work", () => {
  assert.match(appJs, /const form = event\.currentTarget/);
  assert.match(appJs, /new FormData\(form\)/);
  assert.match(appJs, /form\.reset\(\)/);
  assert.doesNotMatch(appJs, /event\.currentTarget\.reset\(\)/);
});

test("data refresh failures do not block the UI flow", () => {
  assert.match(appJs, /Promise\.allSettled/);
  assert.doesNotMatch(appJs, /Promise\.all\(\[loadProducts\(\), loadOrders\(\), loadReport\(\)\]\)/);
});

test("sidebar keeps orders directly below sales", () => {
  assert.match(
    indexHtml,
    /data-view="sell"[\s\S]*?<span class="nav-label">Bán hàng<\/span><\/button>\s*<button type="button" data-view="orders"[\s\S]*?<span class="nav-label">Đơn hàng<\/span><\/button>/,
  );
  assert.doesNotMatch(indexHtml, /Danh sách đơn hàng<\/button>/);
});

test("products can be synced from PosApp", () => {
  assert.match(indexHtml, /id="syncPosAppProducts"/);
  assert.match(appJs, /\/api\/products\/sync-posapp/);
  assert.match(appJs, /source-pill/);
  assert.match(appJs, /deactivated/);
  assert.match(storeJs, /syncedPosProductIds/);
  assert.match(storeJs, /active: false/);
  assert.match(storeJs, /data\.products = data\.products\.map/);
});

test("admin sidebar can collapse to icon-only mode", () => {
  assert.match(indexHtml, /id="sidebarToggle"/);
  assert.match(indexHtml, /class="nav-icon"/);
  assert.match(indexHtml, /class="nav-label"/);
  assert.match(appJs, /applySidebarState/);
  assert.match(appJs, /sidebarCollapsed/);
  assert.match(appJs, /closest\("\[data-view\]"\)/);
  assert.match(appJs, /closest\("\[data-add\]"\)/);
  assert.match(appJs, /applySidebarState\(false\)/);
  assert.match(stylesCss, /sidebar-collapsed/);
});

test("product management supports create flow, unit names, category choices, and pagination", () => {
  assert.match(indexHtml, /id="newProductButton"[^>]*>Thêm hàng hóa<\/button>/);
  assert.match(indexHtml, /id="product-detail" class="view" data-view-panel="product-detail"/);
  assert.match(indexHtml, /id="cancelProductEdit"/);
  assert.match(indexHtml, /name="unitName"/);
  assert.match(indexHtml, /id="categoryOptions"/);
  assert.match(indexHtml, /id="unitOptions"/);
  assert.match(indexHtml, /id="productPageInfo"/);
  assert.match(indexHtml, /<th>Nhóm hàng<\/th>/);
  assert.match(appJs, /const productsPerPage = 20/);
  assert.match(appJs, /function startNewProduct/);
  assert.match(appJs, /showView\("product-detail"\)/);
  assert.match(appJs, /updateProductControls/);
  assert.match(storeJs, /unitName/);
});

test("admin and customer sales screens can filter products by category", () => {
  assert.match(indexHtml, /id="sellCategoryFilter"/);
  assert.match(shopHtml, /id="shopCategoryFilter"/);
  assert.match(appJs, /selectedSellCategory/);
  assert.match(appJs, /filteredSellProducts/);
  assert.match(shopJs, /selectedShopCategory/);
  assert.match(shopJs, /renderShopCategoryFilter/);
});

test("customer product list is grouped by category", () => {
  assert.match(shopHtml, /class="shop-product-groups"/);
  assert.match(shopJs, /shop-product-group/);
  assert.match(shopJs, /shop-product-group-title/);
  assert.match(shopJs, /new Map\(\)/);
  assert.match(stylesCss, /shop-product-groups/);
});

test("PosApp product sync preserves product groups", () => {
  assert.match(serverJs, /product\.category_name/);
  assert.match(serverJs, /product\.group_name/);
  assert.match(serverJs, /product\.category\?\.name/);
});

test("customer storefront is available at /shop", () => {
  assert.match(serverJs, /app\.get\("\/shop"/);
  assert.match(shopHtml, /id="shopProductGrid"/);
  assert.match(shopHtml, /id="shopCheckoutForm"/);
  assert.match(shopHtml, /id="orderSuccessDialog"/);
});

test("customer checkout requires delivery information", () => {
  for (const label of ["Họ tên", "Điện thoại", "Địa chỉ nhận hàng", "Phương thức thanh toán"]) {
    assert.match(shopHtml, new RegExp(`${label} <span class="required">\\*</span>`));
  }
});

test("customer orders are submitted with customer source", () => {
  assert.match(shopJs, /source: "customer"/);
  assert.match(shopJs, /fetch\("\/api\/checkout"/);
  assert.match(serverJs, /req\.body\?\.source === "customer" \? "customer" : "admin"/);
  assert.match(appJs, /Khách đặt web/);
});

test("storefront settings can be edited from the admin dashboard", () => {
  assert.match(indexHtml, /data-settings-toggle[\s\S]*?<span class="nav-label">Cài đặt<\/span><\/button>/);
  assert.match(indexHtml, /data-view="storefront-settings"[\s\S]*?<span class="nav-label">Cửa hàng trực tuyến<\/span><\/button>/);
  assert.match(indexHtml, /id="storefrontSettingsForm"/);
  assert.match(indexHtml, /id="bannerImageFile" type="file" accept="image\/\*"/);
  assert.match(serverJs, /\/api\/shop-settings/);
  assert.match(serverJs, /express\.json\(\{ limit: "8mb" \}\)/);
  assert.match(storeJs, /updateShopSettings/);
  assert.match(shopJs, /loadShopSettings/);
  assert.match(appJs, /readAsDataURL/);
});

test("payment methods are configurable for the customer storefront", () => {
  assert.match(indexHtml, /data-view="payment-settings"[\s\S]*?<span class="nav-label">Phương thức thanh toán<\/span><\/button>/);
  assert.match(indexHtml, /id="paymentSettingsForm"/);
  assert.match(indexHtml, /paymentCashEnabled/);
  assert.match(indexHtml, /paymentCodEnabled/);
  assert.match(indexHtml, /paymentTransferEnabled/);
  assert.match(indexHtml, /transferBankName/);
  assert.match(storeJs, /paymentMethods/);
  assert.match(appJs, /paymentSettingsFromForm/);
  assert.match(appJs, /savePaymentSettings/);
  assert.match(appJs, /shopSettingsUpdatedAt/);
  assert.match(shopJs, /shopSettingsUpdatedAt/);
  assert.match(shopJs, /setInterval/);
});

test("customer transfer checkout can show bank info and upload a proof image", () => {
  assert.match(shopHtml, /id="shopCheckoutView"/);
  assert.match(shopHtml, /id="confirmCheckoutButton"/);
  assert.match(shopHtml, /id="shopPaymentCards"/);
  assert.match(shopHtml, /id="bankTransferBox"/);
  assert.match(shopHtml, /id="paymentProofFile" type="file" accept="image\/\*"/);
  assert.match(shopHtml, /id="mobileCartButton"/);
  assert.match(shopJs, /renderPaymentMethods/);
  assert.match(shopJs, /selectedPaymentMethod/);
  assert.match(shopJs, /data-payment-method/);
  assert.match(shopJs, /paymentIcon/);
  assert.match(shopJs, /selectedPaymentMethod = ""/);
  assert.match(shopJs, /paymentProofImage/);
  assert.match(shopJs, /readAsDataURL/);
  assert.match(shopJs, /showShopStep/);
  assert.match(shopJs, /hasRequiredInfo/);
  assert.match(serverJs, /proofImage/);
  assert.match(appJs, /Xem ảnh chuyển khoản/);
  assert.match(storeJs, /input\.transferBankName/);
  assert.match(stylesCss, /order: -1/);
  assert.match(stylesCss, /mobile-cart-button/);
  assert.match(stylesCss, /payment-card/);
  assert.match(stylesCss, /payment-card-icon/);
});

test("customer checkout rejects disabled payment methods", () => {
  assert.match(serverJs, /Phương thức thanh toán này hiện chưa được hỗ trợ/);
  assert.match(serverJs, /enabledPaymentMethods\[payment\.method\]\?\.enabled/);
});

test("customer storefront does not expose the admin entry link", () => {
  assert.doesNotMatch(shopHtml, /admin-link/);
  assert.doesNotMatch(shopHtml, />Quản trị<\/a>/);
});

test("customer search lives in the product toolbar instead of the hero card", () => {
  const heroSection = shopHtml.match(/<section class="shop-hero">[\s\S]*?<\/section>/)?.[0] || "";
  assert.match(shopHtml, /class="shop-toolbar"[\s\S]*id="shopSearch"/);
  assert.doesNotMatch(heroSection, /id="shopSearch"/);
});

test("phone inputs strip non-numeric characters", () => {
  assert.match(indexHtml, /data-phone-input/);
  assert.match(shopHtml, /data-phone-input/);
  assert.match(appJs, /replace\(\/\\D\/g, ""\)/);
  assert.match(shopJs, /replace\(\/\\D\/g, ""\)/);
  assert.match(serverJs, /replace\(\/\\D\/g, ""\)/);
});
