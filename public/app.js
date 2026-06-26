const formatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
});

const cart = new Map();
let products = [];
let shopSettings = {};
let reportPeriod = "day";
let syncTimer;
let isSubmittingOrder = false;
let selectedSellCategory = "";
let productPage = 1;
const productsPerPage = 20;
const viewTitles = {
  sell: "Bán hàng",
  products: "Hàng hóa",
  "product-detail": "Thêm hàng hóa",
  orders: "Đơn hàng",
  reports: "Báo cáo",
  "storefront-settings": "Cửa hàng trực tuyến",
  "payment-settings": "Phương thức thanh toán",
};
const statusLabels = {
  created_locally: "Đã lưu nội bộ",
  submitted_to_posapp: "Đã gửi PosApp",
  posapp_submit_failed: "Gửi PosApp lỗi",
};
const paymentLabels = {
  cash: "Tiền mặt",
  transfer: "Chuyển khoản",
  cod: "COD",
};
const sourceLabels = {
  admin: "Chủ shop",
  customer: "Khách đặt web",
};

function money(value) {
  return formatter.format(Number(value || 0));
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

function uniqueValues(items, key) {
  return [...new Set(items.map((item) => String(item[key] || "").trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "vi"),
  );
}

function updateProductControls() {
  const categories = uniqueValues(products, "category");
  const units = uniqueValues(products, "unitName");
  if (!categories.includes(selectedSellCategory)) selectedSellCategory = "";

  const sellFilter = document.querySelector("#sellCategoryFilter");
  sellFilter.innerHTML = [
    `<option value="">Tất cả nhóm</option>`,
    ...categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`),
  ].join("");
  sellFilter.value = selectedSellCategory;

  document.querySelector("#categoryOptions").innerHTML = categories
    .map((category) => `<option value="${escapeHtml(category)}"></option>`)
    .join("");
  document.querySelector("#unitOptions").innerHTML = units
    .map((unit) => `<option value="${escapeHtml(unit)}"></option>`)
    .join("");
}

function filteredSellProducts() {
  if (!selectedSellCategory) return products;
  return products.filter((product) => product.category === selectedSellCategory);
}

function paymentSettingsFromForm(form) {
  return {
    cash: {
      enabled: form.elements.paymentCashEnabled.checked,
      label: "Tiền mặt",
    },
    cod: {
      enabled: form.elements.paymentCodEnabled.checked,
      label: "COD",
    },
    transfer: {
      enabled: form.elements.paymentTransferEnabled.checked,
      label: "Chuyển khoản",
      bankName: form.elements.transferBankName.value,
      accountNumber: form.elements.transferAccountNumber.value,
      accountName: form.elements.transferAccountName.value,
      transferNote: form.elements.transferNote.value,
    },
  };
}

function renderProducts() {
  const grid = document.querySelector("#productGrid");
  const rows = document.querySelector("#productRows");
  const visibleSellProducts = filteredSellProducts();
  const totalPages = Math.max(1, Math.ceil(products.length / productsPerPage));
  productPage = Math.min(Math.max(productPage, 1), totalPages);
  const pagedProducts = products.slice((productPage - 1) * productsPerPage, productPage * productsPerPage);
  document.querySelector("#productCount").textContent = `${products.length} sản phẩm`;

  grid.innerHTML = visibleSellProducts.length
    ? visibleSellProducts
        .map(
          (product) => `
        <article class="product-card">
          <img src="${product.image}" alt="${product.name}" />
          <div class="product-body">
            <span>${product.category}</span>
            <h3>${product.name}</h3>
            <p>${money(product.price)}</p>
            <button data-add="${product.id}">Thêm vào giỏ</button>
          </div>
        </article>
      `,
        )
        .join("")
    : `<p class="empty">Chưa có sản phẩm trong nhóm này.</p>`;

  rows.innerHTML = pagedProducts
    .map(
      (product) => `
        <tr>
          <td>
            <strong>${product.name}</strong>
          </td>
          <td>${product.category || "-"}</td>
          <td>${money(product.price)}</td>
          <td>${money(product.cost)}</td>
          <td>${product.stock}</td>
          <td>${product.unitName || "-"}</td>
          <td><span class="source-pill ${product.source === "posapp" ? "posapp" : ""}">${product.source === "posapp" ? "PosApp" : "Local"}</span></td>
          <td><button type="button" data-edit="${product.id}">Sửa</button></td>
        </tr>
      `,
    )
    .join("");

  document.querySelector("#productPageInfo").textContent = `Trang ${productPage}/${totalPages}`;
  document.querySelector("#prevProductPage").disabled = productPage <= 1;
  document.querySelector("#nextProductPage").disabled = productPage >= totalPages;
}

function renderCart() {
  const list = document.querySelector("#cartItems");
  const entries = [...cart.values()];
  const totalQuantity = entries.reduce((sum, item) => sum + item.quantity, 0);
  document.querySelector("#cartBadge").textContent = `${totalQuantity} món`;
  list.innerHTML = entries.length
    ? entries
        .map(
          (item) => `
            <div class="cart-row">
              <div>
                <strong>${item.name}</strong>
                <small>${money(item.price)} x ${item.quantity}</small>
              </div>
              <div class="quantity">
                <button data-dec="${item.id}" type="button">-</button>
                <span>${item.quantity}</span>
                <button data-inc="${item.id}" type="button">+</button>
              </div>
            </div>
          `,
        )
        .join("")
    : `<p class="empty">Chưa có sản phẩm nào.</p>`;

  const total = entries.reduce((sum, item) => sum + item.price * item.quantity, 0);
  document.querySelector("#cartTotal").textContent = money(total);
  updateSubmitOrderButton();
}

function updateSubmitOrderButton() {
  const button = document.querySelector("#submitOrderButton");
  if (!button) return;

  const hasItems = cart.size > 0;
  button.disabled = !hasItems || isSubmittingOrder;
  if (isSubmittingOrder) {
    button.textContent = "Đang tạo đơn...";
  } else if (!hasItems) {
    button.textContent = "Chọn sản phẩm để tạo đơn";
  } else {
    button.textContent = "Tạo đơn và gửi PosApp";
  }
}

function applySidebarState(collapsed) {
  document.body.classList.toggle("sidebar-collapsed", collapsed);
  const button = document.querySelector("#sidebarToggle");
  if (!button) return;
  button.setAttribute("aria-pressed", String(collapsed));
  button.setAttribute("aria-label", collapsed ? "Mở rộng menu" : "Thu gọn menu");
  document.querySelector("[data-sidebar-toggle-icon]").textContent = collapsed ? "›" : "‹";
  localStorage.setItem("sidebarCollapsed", collapsed ? "true" : "false");
}

function addToCart(productId) {
  const product = products.find((item) => item.id === productId);
  if (!product) return;
  const current = cart.get(productId) || { ...product, quantity: 0 };
  current.quantity += 1;
  cart.set(productId, current);
  renderCart();
}

async function loadProducts() {
  const response = await fetch("/api/products");
  const payload = await response.json();
  products = payload.data || [];
  updateProductControls();
  renderProducts();
}

async function loadOrders() {
  const response = await fetch("/api/local-orders");
  const payload = await response.json();
  const orders = payload.data || [];
  const container = document.querySelector("#orderList");
  container.innerHTML = orders.length
    ? orders
        .slice(0, 20)
        .map(
          (order) => `
            <article class="order-card">
              <div>
                <strong>${order.id}</strong>
                <span>${order.customer?.fullname || "Khách online"} - ${paymentLabels[order.payment?.method] || order.payment?.label || "Tiền mặt"} - ${statusLabels[order.status] || order.status}</span>
                <span class="order-source">${sourceLabels[order.source || "admin"] || "Chủ shop"}</span>
                ${
                  order.payment?.method === "transfer"
                    ? `<div class="transfer-proof">
                        <span>CK: ${order.payment.transferInfo?.bankName || "Chưa có ngân hàng"} - ${order.payment.transferInfo?.accountNumber || "Chưa có STK"}</span>
                        ${
                          order.payment.proofImage
                            ? `<a href="${order.payment.proofImage}" target="_blank" rel="noreferrer">Xem ảnh chuyển khoản</a>`
                            : `<span>Chưa có ảnh chuyển khoản</span>`
                        }
                      </div>`
                    : ""
                }
              </div>
              <div>
                <strong>${money(order.grandTotal)}</strong>
                <span>Lợi nhuận ${money(order.profit)}</span>
                ${
                  order.status === "posapp_submit_failed"
                    ? `<button type="button" data-retry="${order.id}">Gửi lại PosApp</button>`
                    : ""
                }
              </div>
            </article>
          `,
        )
        .join("")
    : `<p class="empty">Chưa có đơn hàng nào.</p>`;
}

async function retryOrder(orderId) {
  const response = await fetch(`/api/orders/${orderId}/retry-posapp`, { method: "POST" });
  const result = await response.json();
  if (!response.ok) {
    alert(result.error || "Gửi lại PosApp không thành công.");
    return;
  }
  await refreshData();
}

async function checkout(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector("#checkoutMessage");
  if (!cart.size) {
    message.textContent = "Vui lòng thêm ít nhất một sản phẩm vào giỏ hàng.";
    updateSubmitOrderButton();
    return;
  }

  isSubmittingOrder = true;
  updateSubmitOrderButton();
  const formData = new FormData(form);
  const payload = {
    customer: {
      fullname: formData.get("fullname"),
      phone: onlyDigits(formData.get("phone")),
      address: formData.get("address"),
    },
    paymentMethod: formData.get("paymentMethod"),
    items: [...cart.values()].map((item) => ({
      productId: item.id,
      quantity: item.quantity,
    })),
  };

  message.textContent = "Đang tạo đơn...";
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
      message.textContent = `Đơn đã lưu nội bộ nhưng gửi PosApp lỗi: ${result.error || "Không rõ lỗi"}`;
      await refreshData();
      return;
    }

    cart.clear();
    renderCart();
    form.reset();
    message.textContent = `Đã tạo đơn ${result.data.id} và gửi sang PosApp.`;
    await refreshData();
  } catch (error) {
    message.textContent =
      error.name === "AbortError"
        ? "Tạo đơn quá lâu chưa có phản hồi. Vui lòng kiểm tra danh sách đơn hàng hoặc thử lại."
        : "Không thể tạo đơn lúc này. Vui lòng thử lại sau.";
    console.error(error);
  } finally {
    clearTimeout(timeoutId);
    isSubmittingOrder = false;
    updateSubmitOrderButton();
  }
}

async function saveProduct(event) {
  event.preventDefault();
  const message = document.querySelector("#productMessage");
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form).entries());
  const id = data.id;
  delete data.id;

  data.price = Number(data.price || 0);
  data.cost = Number(data.cost || 0);
  data.stock = Number(data.stock || 0);

  const response = await fetch(id ? `/api/products/${id}` : "/api/products", {
    method: id ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) {
    message.textContent = result.error || "Không lưu được sản phẩm.";
    return;
  }

  form.reset();
  productPage = 1;
  message.textContent = `Đã lưu sản phẩm ${result.data.name}.`;
  await refreshData();
  showView("products");
}

function startNewProduct() {
  const form = document.querySelector("#productForm");
  form.reset();
  form.elements.id.value = "";
  document.querySelector("#productDetailTitle").textContent = "Thêm hàng hóa";
  document.querySelector("#productMessage").textContent = "";
  showView("product-detail");
  document.querySelector("#pageTitle").textContent = "Thêm hàng hóa";
  form.elements.name.focus();
}

async function syncPosAppProducts() {
  const button = document.querySelector("#syncPosAppProducts");
  const message = document.querySelector("#syncProductMessage");
  button.disabled = true;
  button.textContent = "Đang đồng bộ...";
  message.textContent = "Đang lấy hàng hóa từ PosApp...";

  try {
    const response = await fetch("/api/products/sync-posapp", { method: "POST" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      message.textContent = result.error || "Không đồng bộ được hàng hóa từ PosApp.";
      return;
    }

    message.textContent = `Đã đồng bộ ${result.data.total} hàng hóa: thêm ${result.data.created}, cập nhật ${result.data.updated}, ẩn ${result.data.deactivated || 0}.`;
    await refreshData();
  } catch (error) {
    message.textContent = "Không thể kết nối PosApp để đồng bộ hàng hóa.";
    console.error(error);
  } finally {
    button.disabled = false;
    button.textContent = "Đồng bộ từ PosApp";
  }
}

function renderShopSettings() {
  const storefrontForm = document.querySelector("#storefrontSettingsForm");
  const paymentForm = document.querySelector("#paymentSettingsForm");
  if (!storefrontForm || !paymentForm) return;

  Object.entries(shopSettings).forEach(([key, value]) => {
    if (storefrontForm.elements[key] && typeof value !== "object") storefrontForm.elements[key].value = value ?? "";
  });
  const paymentMethods = shopSettings.paymentMethods || {};
  paymentForm.elements.paymentCashEnabled.checked = Boolean(paymentMethods.cash?.enabled);
  paymentForm.elements.paymentCodEnabled.checked = Boolean(paymentMethods.cod?.enabled);
  paymentForm.elements.paymentTransferEnabled.checked = Boolean(paymentMethods.transfer?.enabled);
  paymentForm.elements.transferBankName.value = paymentMethods.transfer?.bankName || "";
  paymentForm.elements.transferAccountNumber.value = paymentMethods.transfer?.accountNumber || "";
  paymentForm.elements.transferAccountName.value = paymentMethods.transfer?.accountName || "";
  paymentForm.elements.transferNote.value = paymentMethods.transfer?.transferNote || "";

  const banner = document.querySelector("#settingsBannerPreview");
  const image = shopSettings.bannerImage || "";
  banner.style.backgroundImage = image
    ? `linear-gradient(90deg, rgba(15, 23, 42, 0.78), rgba(15, 23, 42, 0.2)), url("${image}")`
    : "";
  document.querySelector("#settingsPreviewEyebrow").textContent = shopSettings.heroEyebrow || "Đặt hàng online";
  document.querySelector("#settingsPreviewTitle").textContent =
    shopSettings.heroTitle || "Chọn món yêu thích, cửa hàng sẽ xác nhận ngay.";
  document.querySelector("#settingsPreviewSubtitle").textContent =
    shopSettings.heroSubtitle || "Giỏ hàng được cập nhật realtime.";
  const domain = document.querySelector("#settingsPreviewDomain");
  domain.textContent = shopSettings.storefrontDomain || "/shop";
  domain.href = shopSettings.storefrontDomain || "/shop";
}

async function loadShopSettings() {
  const response = await fetch("/api/shop-settings");
  const payload = await response.json();
  shopSettings = payload.data || {};
  renderShopSettings();
}

async function persistShopSettings(data, message) {
  const response = await fetch("/api/shop-settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    message.textContent = result.error || "Không lưu được cài đặt trang khách.";
    return null;
  }

  shopSettings = result.data;
  renderShopSettings();
  localStorage.setItem("shopSettingsUpdatedAt", String(Date.now()));
  return shopSettings;
}

async function saveStorefrontSettings(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector("#storefrontSettingsMessage");
  const saved = await persistShopSettings(
    {
      ...shopSettings,
      ...Object.fromEntries(new FormData(form).entries()),
      paymentMethods: shopSettings.paymentMethods,
    },
    message,
  );
  if (saved) message.textContent = "Đã lưu cửa hàng trực tuyến.";
}

async function savePaymentSettings(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.querySelector("#paymentSettingsMessage");
  const saved = await persistShopSettings(
    {
      ...shopSettings,
      paymentMethods: paymentSettingsFromForm(form),
    },
    message,
  );
  if (saved) message.textContent = "Đã lưu phương thức thanh toán.";
}

function readBannerImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(reader.result));
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(file);
  });
}

function editProduct(productId) {
  const product = products.find((item) => item.id === productId);
  if (!product) return;
  const form = document.querySelector("#productForm");
  form.reset();
  Object.entries(product).forEach(([key, value]) => {
    if (form.elements[key]) form.elements[key].value = value ?? "";
  });
  document.querySelector("#productDetailTitle").textContent = "Sửa hàng hóa";
  document.querySelector("#productMessage").textContent = "";
  showView("product-detail");
  document.querySelector("#pageTitle").textContent = "Sửa hàng hóa";
}

function drawChart(series) {
  const canvas = document.querySelector("#salesChart");
  const ctx = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  const pad = 48;
  const maxValue = Math.max(1, ...series.map((item) => Math.max(item.revenue, item.profit)));
  const barArea = width - pad * 2;
  const step = barArea / Math.max(series.length, 1);
  const barWidth = Math.min(34, step / 3);

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#ddd8cf";
  ctx.beginPath();
  ctx.moveTo(pad, height - pad);
  ctx.lineTo(width - pad, height - pad);
  ctx.stroke();

  series.forEach((item, index) => {
    const x = pad + index * step + step / 2;
    const revenueHeight = ((height - pad * 2) * item.revenue) / maxValue;
    const profitHeight = ((height - pad * 2) * item.profit) / maxValue;

    ctx.fillStyle = "#116149";
    ctx.fillRect(x - barWidth, height - pad - revenueHeight, barWidth, revenueHeight);
    ctx.fillStyle = "#b77c20";
    ctx.fillRect(x + 3, height - pad - profitHeight, barWidth, profitHeight);
    ctx.fillStyle = "#6c6a64";
    ctx.font = "13px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(item.label, x, height - 16);
  });

  ctx.fillStyle = "#116149";
  ctx.fillRect(width - 250, 20, 16, 16);
  ctx.fillStyle = "#171716";
  ctx.fillText("Doanh thu", width - 190, 33);
  ctx.fillStyle = "#b77c20";
  ctx.fillRect(width - 118, 20, 16, 16);
  ctx.fillStyle = "#171716";
  ctx.fillText("Lợi nhuận", width - 56, 33);
}

function showView(viewName) {
  const nextView = viewTitles[viewName] ? viewName : "sell";
  document.querySelectorAll("[data-view-panel]").forEach((panel) => {
    panel.classList.toggle("active", panel.dataset.viewPanel === nextView);
  });
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === nextView);
  });
  const isSettingsView = nextView === "storefront-settings" || nextView === "payment-settings";
  const settingsDropdown = document.querySelector(".nav-dropdown");
  const settingsToggle = document.querySelector("[data-settings-toggle]");
  settingsDropdown.classList.toggle("open", isSettingsView);
  settingsToggle.classList.toggle("active", isSettingsView);
  settingsToggle.setAttribute("aria-expanded", String(settingsDropdown.classList.contains("open")));
  document.querySelector("#pageTitle").textContent = viewTitles[nextView];
  if (nextView === "product-detail" && !document.querySelector("#productForm").elements.id.value) {
    document.querySelector("#productDetailTitle").textContent = "Thêm hàng hóa";
  }
  if (location.hash !== `#${nextView}`) {
    history.replaceState(null, "", `#${nextView}`);
  }
}

async function loadReport() {
  const response = await fetch(`/api/reports/sales?period=${reportPeriod}`);
  const payload = await response.json();
  const report = payload.data || { summary: {}, series: [] };
  document.querySelector("#metricRevenue").textContent = money(report.summary.revenue);
  document.querySelector("#metricOrders").textContent = report.summary.orders || 0;
  document.querySelector("#metricProfit").textContent = money(report.summary.profit);
  drawChart(report.series);
}

async function refreshData({ silent = true } = {}) {
  const status = document.querySelector("#syncStatus");
  if (!silent) status.textContent = "Đang đồng bộ dữ liệu...";
  const results = await Promise.allSettled([loadProducts(), loadOrders(), loadReport(), loadShopSettings()]);
  const failed = results.filter((result) => result.status === "rejected");
  if (failed.length) {
    status.textContent = "Chưa đồng bộ được toàn bộ dữ liệu";
    failed.forEach((result) => console.error(result.reason));
    return;
  }
  status.textContent = `Đã cập nhật ${new Date().toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

document.addEventListener("click", (event) => {
  const addId = event.target.closest("[data-add]")?.dataset.add;
  const incId = event.target.closest("[data-inc]")?.dataset.inc;
  const decId = event.target.closest("[data-dec]")?.dataset.dec;
  const editId = event.target.closest("[data-edit]")?.dataset.edit;
  const retryId = event.target.closest("[data-retry]")?.dataset.retry;
  const period = event.target.closest("[data-period]")?.dataset.period;
  const view = event.target.closest("[data-view]")?.dataset.view;
  const settingsToggle = event.target.closest("[data-settings-toggle]");
  const sidebarToggle = event.target.closest("#sidebarToggle");

  if (sidebarToggle) {
    applySidebarState(!document.body.classList.contains("sidebar-collapsed"));
    return;
  }
  if (settingsToggle) {
    if (document.body.classList.contains("sidebar-collapsed")) {
      applySidebarState(false);
    }
    const dropdown = settingsToggle.closest(".nav-dropdown");
    const shouldOpen = !dropdown.classList.contains("open");
    dropdown.classList.toggle("open", shouldOpen);
    settingsToggle.setAttribute("aria-expanded", String(shouldOpen));
    return;
  }
  if (view) showView(view);
  if (addId) addToCart(addId);
  if (incId) addToCart(incId);
  if (decId) {
    const item = cart.get(decId);
    if (!item) return;
    item.quantity -= 1;
    if (item.quantity <= 0) cart.delete(decId);
    renderCart();
  }
  if (editId) editProduct(editId);
  if (retryId) retryOrder(retryId);
  if (period) {
    reportPeriod = period;
    document.querySelectorAll("[data-period]").forEach((button) => button.classList.toggle("active", button.dataset.period === period));
    loadReport();
  }
});

document.addEventListener("input", (event) => {
  if (event.target.matches("[data-phone-input]")) {
    event.target.value = onlyDigits(event.target.value);
  }
});

document.querySelector("#sellCategoryFilter").addEventListener("change", (event) => {
  selectedSellCategory = event.target.value;
  renderProducts();
});
document.querySelector("#newProductButton").addEventListener("click", startNewProduct);
document.querySelector("#cancelProductEdit").addEventListener("click", () => showView("products"));
document.querySelector("#prevProductPage").addEventListener("click", () => {
  productPage -= 1;
  renderProducts();
});
document.querySelector("#nextProductPage").addEventListener("click", () => {
  productPage += 1;
  renderProducts();
});

document.querySelector("#bannerImageFile").addEventListener("change", async (event) => {
  const [file] = event.target.files || [];
    const message = document.querySelector("#storefrontSettingsMessage");
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    message.textContent = "Vui lòng chọn đúng file ảnh.";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    message.textContent = "Ảnh banner nên nhỏ hơn 5MB.";
    return;
  }

  try {
    const dataUrl = await readBannerImageFile(file);
    const form = document.querySelector("#storefrontSettingsForm");
    form.elements.bannerImage.value = dataUrl;
    shopSettings = {
      ...shopSettings,
      bannerImage: dataUrl,
    };
    renderShopSettings();
    message.textContent = "Đã tải ảnh banner, bấm Lưu cài đặt để áp dụng.";
  } catch (error) {
    message.textContent = "Không đọc được file ảnh vừa chọn.";
    console.error(error);
  }
});

document.querySelector("#checkoutForm").addEventListener("submit", checkout);
document.querySelector("#productForm").addEventListener("submit", saveProduct);
document.querySelector("#syncPosAppProducts").addEventListener("click", syncPosAppProducts);
document.querySelector("#storefrontSettingsForm").addEventListener("submit", saveStorefrontSettings);
document.querySelector("#paymentSettingsForm").addEventListener("submit", savePaymentSettings);

applySidebarState(localStorage.getItem("sidebarCollapsed") === "true");
refreshData({ silent: false });
syncTimer = setInterval(() => {
  if (document.visibilityState === "visible") {
    refreshData();
  }
}, 15000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    refreshData();
  }
});
renderCart();
showView(location.hash.replace("#", "") || "sell");
