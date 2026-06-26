const shopFormatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
});

const shopCart = new Map();
let shopProducts = [];
let shopQuery = "";
let shopSettings = {};
let paymentProofImage = "";
let selectedPaymentMethod = "";
let isShopSubmitting = false;
let shopSettingsTimer;
let shopStep = "browse";
let selectedShopCategory = "";

function shopMoney(value) {
  return shopFormatter.format(Number(value || 0));
}

function onlyDigits(value) {
  return String(value || "").replace(/\D/g, "");
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(reader.result));
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(file);
  });
}

function enabledPaymentOptions() {
  const methods = shopSettings.paymentMethods || {};
  return [
    ["cod", methods.cod],
    ["transfer", methods.transfer],
    ["cash", methods.cash],
  ].filter(([, method]) => method?.enabled);
}

function paymentIcon(value) {
  return {
    cod: "COD",
    transfer: "ATM",
    cash: "VND",
  }[value] || "PAY";
}

function shopCategories() {
  return [...new Set(shopProducts.map((product) => String(product.category || "").trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "vi"),
  );
}

function renderShopCategoryFilter() {
  const categories = shopCategories();
  if (!categories.includes(selectedShopCategory)) selectedShopCategory = "";
  const filter = document.querySelector("#shopCategoryFilter");
  filter.innerHTML = [
    `<option value="">Tất cả nhóm</option>`,
    ...categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`),
  ].join("");
  filter.value = selectedShopCategory;
}

function renderPaymentMethods() {
  const grid = document.querySelector("#shopPaymentCards");
  const options = enabledPaymentOptions();
  if (!options.some(([value]) => value === selectedPaymentMethod)) {
    selectedPaymentMethod = "";
  }
  grid.innerHTML = options
    .map(
      ([value, method]) => `
        <button
          class="payment-card ${selectedPaymentMethod === value ? "active" : ""}"
          type="button"
          data-payment-method="${value}"
          aria-pressed="${selectedPaymentMethod === value}"
        >
          <span class="payment-card-icon">${paymentIcon(value)}</span>
          <strong>${method.label || value}</strong>
        </button>
      `,
    )
    .join("");
  renderTransferInfo();
  updateShopSubmitButton();
}

function renderTransferInfo() {
  const box = document.querySelector("#bankTransferBox");
  const transfer = shopSettings.paymentMethods?.transfer || {};
  const shouldShow = selectedPaymentMethod === "transfer";
  box.hidden = !shouldShow;
  if (!shouldShow) return;

  document.querySelector("#transferBankName").textContent = transfer.bankName || "Liên hệ cửa hàng";
  document.querySelector("#transferAccountNumber").textContent = transfer.accountNumber || "Chưa cấu hình";
  document.querySelector("#transferAccountName").textContent = transfer.accountName || "Chưa cấu hình";
  document.querySelector("#transferNote").textContent =
    transfer.transferNote || "Vui lòng chuyển khoản theo tổng tiền đơn hàng.";
}

function filteredProducts() {
  const keyword = shopQuery.trim().toLowerCase();
  const categoryProducts = selectedShopCategory
    ? shopProducts.filter((product) => product.category === selectedShopCategory)
    : shopProducts;
  if (!keyword) return categoryProducts;
  return categoryProducts.filter((product) =>
    [product.name, product.category].some((value) => String(value || "").toLowerCase().includes(keyword)),
  );
}

function renderShopProducts() {
  const grid = document.querySelector("#shopProductGrid");
  const visibleProducts = filteredProducts();
  document.querySelector("#shopProductCount").textContent = `${visibleProducts.length} sản phẩm`;

  if (!visibleProducts.length) {
    grid.innerHTML = `<p class="empty">Chưa có sản phẩm phù hợp.</p>`;
    return;
  }

  const groups = visibleProducts.reduce((map, product) => {
    const category = product.category || "Sản phẩm khác";
    if (!map.has(category)) map.set(category, []);
    map.get(category).push(product);
    return map;
  }, new Map());

  grid.innerHTML = [...groups.entries()]
    .map(
      ([category, items]) => `
        <section class="shop-product-group">
          <div class="shop-product-group-title">
            <h3>${escapeHtml(category)}</h3>
            <span>${items.length} món</span>
          </div>
          <div class="shop-product-grid">
            ${items
              .map(
                (product) => `
            <article class="shop-product-card">
              <img src="${product.image}" alt="${product.name}" />
              <div>
                <span>${product.category}</span>
                <h3>${product.name}</h3>
                <p>${shopMoney(product.price)}</p>
                <button type="button" data-shop-add="${product.id}">Thêm vào giỏ</button>
              </div>
            </article>
          `,
              )
              .join("")}
          </div>
        </section>
      `,
    )
    .join("");
}

function renderShopCart() {
  const entries = [...shopCart.values()];
  const totalQuantity = entries.reduce((sum, item) => sum + item.quantity, 0);
  const total = entries.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const list = document.querySelector("#shopCartItems");
  const checkoutList = document.querySelector("#checkoutCartItems");
  const mobileCartButton = document.querySelector("#mobileCartButton");
  const confirmButton = document.querySelector("#confirmCheckoutButton");

  document.querySelector("#shopCartBadge").textContent = `${totalQuantity} món`;
  document.querySelector("#checkoutCartBadge").textContent = `${totalQuantity} món`;
  document.querySelector("#shopCartTotal").textContent = shopMoney(total);
  document.querySelector("#checkoutCartTotal").textContent = shopMoney(total);
  confirmButton.disabled = !entries.length;
  mobileCartButton.hidden = !entries.length || shopStep === "checkout";
  mobileCartButton.textContent = entries.length
    ? `Xác nhận mua hàng - ${totalQuantity} món - ${shopMoney(total)}`
    : "Xác nhận mua hàng";
  const rows = entries.length
    ? entries
        .map(
          (item) => `
            <div class="cart-row">
              <div>
                <strong>${item.name}</strong>
                <small>${shopMoney(item.price)} x ${item.quantity}</small>
              </div>
              <div class="quantity">
                <button data-shop-dec="${item.id}" type="button">-</button>
                <span>${item.quantity}</span>
                <button data-shop-inc="${item.id}" type="button">+</button>
              </div>
            </div>
          `,
        )
        .join("")
    : `<p class="empty">Giỏ hàng đang trống.</p>`;
  list.innerHTML = rows;
  checkoutList.innerHTML = rows;

  updateShopSubmitButton();
}

function updateShopSubmitButton() {
  const button = document.querySelector("#shopSubmitOrder");
  const hasItems = shopCart.size > 0;
  const form = document.querySelector("#shopCheckoutForm");
  const fullname = form?.elements.fullname?.value.trim();
  const phone = onlyDigits(form?.elements.phone?.value);
  const address = form?.elements.address?.value.trim();
  const hasRequiredInfo = Boolean(fullname && phone.length >= 8 && address && selectedPaymentMethod);
  button.disabled = !hasItems || !hasRequiredInfo || isShopSubmitting;
  if (isShopSubmitting) {
    button.textContent = "Đang đặt hàng...";
  } else if (!hasRequiredInfo) {
    button.textContent = "Nhập đủ thông tin để đặt hàng";
  } else if (!hasItems) {
    button.textContent = "Chọn sản phẩm để đặt hàng";
  } else {
    button.textContent = "Đặt hàng";
  }
}

function showShopStep(nextStep) {
  shopStep = nextStep === "checkout" ? "checkout" : "browse";
  document.querySelector("#shopBrowseView").classList.toggle("active", shopStep === "browse");
  document.querySelector("#shopCheckoutView").classList.toggle("active", shopStep === "checkout");
  const nextHash = shopStep === "checkout" ? "#checkout" : "";
  if (location.hash !== nextHash) {
    history.replaceState(null, "", `/shop${nextHash}`);
  }
  renderShopCart();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function addShopItem(productId) {
  const product = shopProducts.find((item) => item.id === productId);
  if (!product) return;
  const current = shopCart.get(productId) || { ...product, quantity: 0 };
  current.quantity += 1;
  shopCart.set(productId, current);
  renderShopCart();
}

async function loadShopProducts() {
  const response = await fetch("/api/products");
  const payload = await response.json();
  shopProducts = payload.data || [];
  renderShopCategoryFilter();
  renderShopProducts();
}

function applyShopSettings() {
  document.querySelector("#shopHeaderName").textContent = shopSettings.shopName || "Online POS";
  document.title = `${shopSettings.shopName || "Online POS"} - Đặt hàng trực tuyến`;
  document.querySelector("#shopHeroEyebrow").textContent = shopSettings.heroEyebrow || "Đặt hàng online";
  document.querySelector("#shopHeroTitle").textContent =
    shopSettings.heroTitle || "Chọn món yêu thích, cửa hàng sẽ xác nhận ngay.";
  document.querySelector("#shopHeroSubtitle").textContent =
    shopSettings.heroSubtitle || "Giỏ hàng được cập nhật realtime, đơn sau khi đặt sẽ gửi trực tiếp về hệ thống bán hàng.";

  const hero = document.querySelector(".shop-hero");
  const image = shopSettings.bannerImage || "";
  hero.style.backgroundImage = image
    ? `linear-gradient(90deg, rgba(247, 252, 251, 0.95), rgba(247, 252, 251, 0.78), rgba(247, 252, 251, 0.2)), url("${image}")`
    : "";
  renderPaymentMethods();
}

async function loadShopSettings() {
  const response = await fetch("/api/shop-settings");
  const payload = await response.json();
  shopSettings = payload.data || {};
  applyShopSettings();
}

function showSuccess(order) {
  const dialog = document.querySelector("#orderSuccessDialog");
  document.querySelector("#orderSuccessText").textContent =
    `Mã đơn ${order.id}. Cửa hàng đã ghi nhận đơn và sẽ xử lý theo thông tin bạn cung cấp.`;

  if (typeof dialog.showModal === "function") {
    dialog.showModal();
    return;
  }

  alert(document.querySelector("#orderSuccessText").textContent);
}

async function submitShopOrder(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector("#shopCheckoutMessage");

  if (!shopCart.size) {
    message.textContent = "Vui lòng chọn ít nhất một sản phẩm.";
    return;
  }

  isShopSubmitting = true;
  updateShopSubmitButton();
  message.textContent = "Đang gửi đơn hàng...";

  const formData = new FormData(form);
  const payload = {
    source: "customer",
    customer: {
      fullname: formData.get("fullname"),
      phone: onlyDigits(formData.get("phone")),
      address: formData.get("address"),
      note: formData.get("note"),
    },
    paymentMethod: selectedPaymentMethod,
    paymentProofImage: paymentProofImage,
    items: [...shopCart.values()].map((item) => ({
      productId: item.id,
      quantity: item.quantity,
    })),
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      message.textContent =
        response.status >= 500
          ? "Đơn đã được ghi nhận, cửa hàng sẽ kiểm tra và xác nhận lại."
          : result.error || "Chưa tạo được đơn hàng. Vui lòng kiểm tra thông tin.";
      return;
    }

    shopCart.clear();
    paymentProofImage = "";
    form.reset();
    document.querySelector("#paymentProofMessage").textContent = "";
    renderPaymentMethods();
    showShopStep("browse");
    renderShopCart();
    message.textContent = "";
    showSuccess(result.data);
  } catch (error) {
    message.textContent =
      error.name === "AbortError"
        ? "Đơn đang xử lý lâu hơn bình thường. Vui lòng liên hệ cửa hàng để kiểm tra."
        : "Không gửi được đơn lúc này. Vui lòng thử lại sau.";
    console.error(error);
  } finally {
    clearTimeout(timeoutId);
    isShopSubmitting = false;
    updateShopSubmitButton();
  }
}

document.addEventListener("click", (event) => {
  const addId = event.target.dataset.shopAdd;
  const incId = event.target.dataset.shopInc;
  const decId = event.target.dataset.shopDec;

  if (addId) addShopItem(addId);
  if (incId) addShopItem(incId);
  if (decId) {
    const item = shopCart.get(decId);
    if (!item) return;
    item.quantity -= 1;
    if (item.quantity <= 0) shopCart.delete(decId);
    renderShopCart();
  }
  const paymentMethod = event.target.closest("[data-payment-method]")?.dataset.paymentMethod;
  if (paymentMethod) {
    selectedPaymentMethod = paymentMethod;
    renderPaymentMethods();
  }
});

document.querySelector("#shopSearch").addEventListener("input", (event) => {
  shopQuery = event.target.value;
  renderShopProducts();
});
document.querySelector("#shopCategoryFilter").addEventListener("change", (event) => {
  selectedShopCategory = event.target.value;
  renderShopProducts();
});
document.querySelector("#clearShopSearch").addEventListener("click", () => {
  document.querySelector("#shopSearch").value = "";
  shopQuery = "";
  renderShopProducts();
});
document.querySelector("#mobileCartButton").addEventListener("click", () => {
  showShopStep("checkout");
});
document.querySelector("#confirmCheckoutButton").addEventListener("click", () => showShopStep("checkout"));
document.querySelector("#backToProducts").addEventListener("click", () => showShopStep("browse"));
document.querySelector("#paymentProofFile").addEventListener("change", async (event) => {
  const [file] = event.target.files || [];
  const message = document.querySelector("#paymentProofMessage");
  paymentProofImage = "";
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    message.textContent = "Vui lòng chọn đúng file ảnh.";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    message.textContent = "Ảnh chuyển khoản nên nhỏ hơn 5MB.";
    return;
  }

  try {
    paymentProofImage = await readImageFile(file);
    message.textContent = "Đã tải ảnh chuyển khoản.";
  } catch (error) {
    message.textContent = "Không đọc được ảnh chuyển khoản.";
    console.error(error);
  }
});
document.addEventListener("input", (event) => {
  if (event.target.matches("[data-phone-input]")) {
    event.target.value = onlyDigits(event.target.value);
  }
  if (event.target.closest("#shopCheckoutForm")) {
    updateShopSubmitButton();
  }
});
document.querySelector("#shopCheckoutForm").addEventListener("submit", submitShopOrder);
document.querySelector("#closeSuccessDialog").addEventListener("click", () => {
  document.querySelector("#orderSuccessDialog").close();
});
window.addEventListener("storage", (event) => {
  if (event.key === "shopSettingsUpdatedAt") {
    loadShopSettings();
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    loadShopSettings();
  }
});

renderShopCart();
Promise.allSettled([loadShopSettings(), loadShopProducts()]);
showShopStep(location.hash === "#checkout" ? "checkout" : "browse");
shopSettingsTimer = setInterval(() => {
  if (document.visibilityState === "visible") {
    loadShopSettings();
  }
}, 15000);
