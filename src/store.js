const fs = require("node:fs/promises");
const path = require("node:path");

const dataDir = path.join(__dirname, "..", "data");
const storePath = path.join(dataDir, "store.json");

const defaultImage =
  "https://images.unsplash.com/photo-1556742502-ec7c0e9f34b1?auto=format&fit=crop&w=900&q=80";

const defaultData = {
  settings: {
    shopName: "Online POS",
    storefrontDomain: "http://localhost:3000/shop",
    bannerImage:
      "https://images.unsplash.com/photo-1556742502-ec7c0e9f34b1?auto=format&fit=crop&w=1600&q=80",
    heroEyebrow: "Đặt hàng online",
    heroTitle: "Chọn món yêu thích, cửa hàng sẽ xác nhận ngay.",
    heroSubtitle: "Giỏ hàng được cập nhật realtime, đơn sau khi đặt sẽ gửi trực tiếp về hệ thống bán hàng.",
    paymentMethods: {
      cash: { enabled: true, label: "Tiền mặt" },
      cod: { enabled: true, label: "COD" },
      transfer: {
        enabled: true,
        label: "Chuyển khoản",
        bankName: "",
        accountNumber: "",
        accountName: "",
        transferNote: "Vui lòng chuyển khoản theo tổng tiền đơn hàng và tải ảnh xác nhận thanh toán.",
      },
    },
  },
  products: [
    {
      id: "prod-croissant",
      name: "Croissant bơ tươi",
      category: "Bánh ngọt",
      price: 39000,
      cost: 22000,
      stock: 50,
      image: "https://images.unsplash.com/photo-1623334044303-241021148842?auto=format&fit=crop&w=900&q=80",
      posProductId: process.env.POSAPP_DEFAULT_PRODUCT_ID || "1145727",
      unitName: "cái",
      active: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: "prod-tea",
      name: "Trà trái cây nhiệt đới",
      category: "Đồ uống",
      price: 55000,
      cost: 26000,
      stock: 40,
      image: "https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=900&q=80",
      posProductId: process.env.POSAPP_DEFAULT_PRODUCT_ID || "1145727",
      unitName: "ly",
      active: true,
      createdAt: new Date().toISOString(),
    },
  ],
  orders: [],
};

async function ensureStore() {
  await fs.mkdir(dataDir, { recursive: true });
  try {
    await fs.access(storePath);
  } catch {
    await writeStore(defaultData);
  }
}

async function readStore() {
  await ensureStore();
  const content = await fs.readFile(storePath, "utf8");
  const data = JSON.parse(content);
  return {
    ...defaultData,
    ...data,
    settings: {
      ...defaultData.settings,
      ...(data.settings || {}),
      paymentMethods: {
        ...defaultData.settings.paymentMethods,
        ...(data.settings?.paymentMethods || {}),
        transfer: {
          ...defaultData.settings.paymentMethods.transfer,
          ...(data.settings?.paymentMethods?.transfer || {}),
        },
      },
    },
  };
}

async function writeStore(data) {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(storePath, JSON.stringify(data, null, 2));
}

function normalizeProduct(input, existing = {}) {
  const now = new Date().toISOString();
  const id = existing.id || input.id || `prod-${Date.now()}`;

  return {
    id,
    name: String(input.name || existing.name || "").trim(),
    category: String(input.category || existing.category || "Sản phẩm").trim(),
    price: Number(input.price ?? existing.price ?? 0),
    cost: Number(input.cost ?? existing.cost ?? 0),
    stock: Number(input.stock ?? existing.stock ?? 0),
    image: String(input.image || existing.image || defaultImage).trim(),
    posProductId: String(input.posProductId || existing.posProductId || process.env.POSAPP_DEFAULT_PRODUCT_ID || "").trim(),
    unitId: Number(input.unitId ?? existing.unitId ?? process.env.POSAPP_DEFAULT_UNIT_ID ?? 0),
    unitName: String(input.unitName || existing.unitName || process.env.POSAPP_DEFAULT_UNIT_NAME || "").trim(),
    source: String(input.source || existing.source || "local").trim(),
    syncedAt: input.syncedAt || existing.syncedAt,
    active: input.active ?? existing.active ?? true,
    createdAt: existing.createdAt || now,
    updatedAt: now,
  };
}

async function listProducts({ includeInactive = false } = {}) {
  const data = await readStore();
  return data.products.filter((product) => includeInactive || product.active);
}

async function createProduct(input) {
  const data = await readStore();
  const product = normalizeProduct(input);
  if (!product.name || product.price < 0 || product.cost < 0) {
    const error = new Error("Tên sản phẩm, giá bán và giá vốn không hợp lệ.");
    error.statusCode = 400;
    throw error;
  }
  data.products.unshift(product);
  await writeStore(data);
  return product;
}

async function updateProduct(id, input) {
  const data = await readStore();
  const index = data.products.findIndex((product) => product.id === id);
  if (index === -1) {
    const error = new Error("Không tìm thấy sản phẩm.");
    error.statusCode = 404;
    throw error;
  }
  data.products[index] = normalizeProduct(input, data.products[index]);
  await writeStore(data);
  return data.products[index];
}

async function upsertProductsFromPosApp(inputs) {
  const data = await readStore();
  const now = new Date().toISOString();
  const syncedPosProductIds = new Set(inputs.map((input) => String(input.posProductId)));
  let created = 0;
  let updated = 0;
  let deactivated = 0;

  data.products = data.products.map((product) => {
    const isPosAppProduct = product.source === "posapp" || String(product.id || "").startsWith("pos-");
    if (!isPosAppProduct) return product;

    const posProductId = String(product.posProductId || "");
    if (product.active && (!posProductId || !syncedPosProductIds.has(posProductId))) {
      deactivated += 1;
    }

    return {
      ...product,
      active: false,
      syncedAt: now,
      updatedAt: now,
    };
  });

  for (const input of inputs) {
    const existingIndex = data.products.findIndex(
      (product) => product.posProductId && String(product.posProductId) === String(input.posProductId),
    );

    if (existingIndex === -1) {
      data.products.unshift(
        normalizeProduct({
          ...input,
          id: `pos-${input.posProductId}`,
          cost: input.cost ?? 0,
          source: "posapp",
          syncedAt: now,
          active: true,
        }),
      );
      created += 1;
      continue;
    }

    const existing = data.products[existingIndex];
    data.products[existingIndex] = normalizeProduct(
      {
        ...input,
        cost: existing.cost,
        source: existing.source || "posapp",
        syncedAt: now,
        active: true,
      },
      existing,
    );
    updated += 1;
  }

  await writeStore(data);
  return { created, updated, deactivated, total: inputs.length };
}

async function addOrder(order) {
  const data = await readStore();
  data.orders.unshift(order);
  await writeStore(data);
  return order;
}

async function updateOrder(id, input) {
  const data = await readStore();
  const index = data.orders.findIndex((order) => order.id === id);
  if (index === -1) return null;
  data.orders[index] = { ...data.orders[index], ...input };
  await writeStore(data);
  return data.orders[index];
}

async function listOrders() {
  const data = await readStore();
  return data.orders;
}

function normalizeShopSettings(input = {}, existing = {}) {
  const paymentMethods = input.paymentMethods || {};
  const existingPaymentMethods = existing.paymentMethods || {};
  const defaults = defaultData.settings.paymentMethods;

  return {
    shopName: String(input.shopName || existing.shopName || defaultData.settings.shopName).trim(),
    storefrontDomain: String(
      input.storefrontDomain || existing.storefrontDomain || defaultData.settings.storefrontDomain,
    ).trim(),
    bannerImage: String(input.bannerImage || existing.bannerImage || defaultData.settings.bannerImage).trim(),
    heroEyebrow: String(input.heroEyebrow || existing.heroEyebrow || defaultData.settings.heroEyebrow).trim(),
    heroTitle: String(input.heroTitle || existing.heroTitle || defaultData.settings.heroTitle).trim(),
    heroSubtitle: String(input.heroSubtitle || existing.heroSubtitle || defaultData.settings.heroSubtitle).trim(),
    paymentMethods: {
      cash: {
        enabled: Boolean(paymentMethods.cash?.enabled ?? existingPaymentMethods.cash?.enabled ?? defaults.cash.enabled),
        label: "Tiền mặt",
      },
      cod: {
        enabled: Boolean(paymentMethods.cod?.enabled ?? existingPaymentMethods.cod?.enabled ?? defaults.cod.enabled),
        label: "COD",
      },
      transfer: {
        enabled: Boolean(
          paymentMethods.transfer?.enabled ?? existingPaymentMethods.transfer?.enabled ?? defaults.transfer.enabled,
        ),
        label: "Chuyển khoản",
        bankName: String(
          paymentMethods.transfer?.bankName ??
            input.transferBankName ??
            existingPaymentMethods.transfer?.bankName ??
            defaults.transfer.bankName,
        ).trim(),
        accountNumber: String(
          paymentMethods.transfer?.accountNumber ??
            input.transferAccountNumber ??
            existingPaymentMethods.transfer?.accountNumber ??
            defaults.transfer.accountNumber,
        ).trim(),
        accountName: String(
          paymentMethods.transfer?.accountName ??
            input.transferAccountName ??
            existingPaymentMethods.transfer?.accountName ??
            defaults.transfer.accountName,
        ).trim(),
        transferNote: String(
          paymentMethods.transfer?.transferNote ??
            input.transferNote ??
            existingPaymentMethods.transfer?.transferNote ??
            defaults.transfer.transferNote,
        ).trim(),
      },
    },
    updatedAt: new Date().toISOString(),
  };
}

async function getShopSettings() {
  const data = await readStore();
  return normalizeShopSettings({}, data.settings);
}

async function updateShopSettings(input) {
  const data = await readStore();
  const settings = normalizeShopSettings(input, data.settings);
  if (!settings.shopName || !settings.storefrontDomain || !settings.heroTitle) {
    const error = new Error("Tên shop, tên miền và tiêu đề banner không được để trống.");
    error.statusCode = 400;
    throw error;
  }
  if (!Object.values(settings.paymentMethods).some((method) => method.enabled)) {
    const error = new Error("Cần bật ít nhất một phương thức thanh toán.");
    error.statusCode = 400;
    throw error;
  }
  data.settings = settings;
  await writeStore(data);
  return settings;
}

module.exports = {
  addOrder,
  createProduct,
  getShopSettings,
  listOrders,
  listProducts,
  updateOrder,
  updateProduct,
  updateShopSettings,
  upsertProductsFromPosApp,
};
