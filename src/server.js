require("dotenv").config();

const express = require("express");
const path = require("path");
const { ZodError } = require("zod");
const { createPosAppClient } = require("./posappClient");
const store = require("./store");

const app = express();
const port = Number(process.env.PORT || 3000);
const posapp = createPosAppClient();

app.use(express.json({ limit: "8mb" }));
app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/shop", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "shop.html"));
});

function getPeriodKey(date, period) {
  const value = new Date(date);
  if (period === "month") {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}`;
  }

  if (period === "week") {
    const copy = new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
    const day = copy.getUTCDay() || 7;
    copy.setUTCDate(copy.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(copy.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((copy - yearStart) / 86_400_000 + 1) / 7);
    return `${copy.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
  }

  return value.toISOString().slice(0, 10);
}

function buildReport(orders, period = "day") {
  const completedOrders = orders.filter((order) => order.status !== "posapp_submit_failed");
  const summary = completedOrders.reduce(
    (acc, order) => {
      acc.revenue += Number(order.grandTotal || 0);
      acc.profit += Number(order.profit || 0);
      acc.orders += 1;
      return acc;
    },
    { revenue: 0, profit: 0, orders: 0 },
  );

  const buckets = new Map();
  completedOrders.forEach((order) => {
    const key = getPeriodKey(order.createdAt, period);
    const current = buckets.get(key) || { label: key, revenue: 0, profit: 0, orders: 0 };
    current.revenue += Number(order.grandTotal || 0);
    current.profit += Number(order.profit || 0);
    current.orders += 1;
    buckets.set(key, current);
  });

  return {
    summary,
    series: [...buckets.values()].sort((a, b) => a.label.localeCompare(b.label)),
  };
}

function buildPosAppOrderPayload(order) {
  const defaultUnitId = Number(process.env.POSAPP_DEFAULT_UNIT_ID || 0);
  const defaultUnitName = process.env.POSAPP_DEFAULT_UNIT_NAME || "cai";
  const paymentMethod = order.payment?.method || "cash";
  const isCod = paymentMethod === "cod";
  const paymentType = paymentMethod === "transfer" ? "CASHLESS" : "CASH";
  const paidTotal = isCod ? 0 : order.grandTotal;

  return {
    order_id: order.id,
    order_code: order.id,
    payment_type: paymentType,
    customer: {
      name: order.customer.fullname || "Khách online",
      phone_number: order.customer.phone,
    },
    grand_total: order.grandTotal,
    paid_total: paidTotal,
    delivery_info: {
      receiver_name: order.customer.fullname || "Khách online",
      receiver_tel: order.customer.phone,
      receiver_address: order.customer.address,
      shipcod_flg: isCod ? 1 : 0,
      note: isCod ? "Thu tien khi giao hang" : undefined,
    },
    note: `Đơn tạo từ website bán hàng riêng - thanh toán: ${order.payment?.label || "Tiền mặt"}`,
    items: order.items.map((item) => ({
      product_id: item.posProductId || process.env.POSAPP_DEFAULT_PRODUCT_ID,
      product_name: item.name,
      price: item.price,
      quantity: item.quantity,
      unit_id: Number(item.unitId || defaultUnitId),
      unit_name: item.unitName || defaultUnitName,
    })),
  };
}

function normalizePosAppProducts(posProducts) {
  return posProducts
    .flatMap((product) => {
      const variants = Array.isArray(product.variants) ? product.variants : [];
      const category =
        product.category_name ||
        product.categoryName ||
        product.group_name ||
        product.groupName ||
        product.category?.name ||
        product.group?.name ||
        product.product_category?.name ||
        product.product_group?.name ||
        "PosApp";
      return variants.map((variant) => {
        const primaryUnit = Array.isArray(variant.units)
          ? variant.units.find((unit) => unit.is_primary) || variant.units[0]
          : null;
        const price = Number(primaryUnit?.price ?? variant.price ?? 0);

        return {
          name: variant.name || product.name,
          category,
          price,
          cost: 0,
          stock: 0,
          image:
            product.photos?.[0] ||
            "https://images.unsplash.com/photo-1556742502-ec7c0e9f34b1?auto=format&fit=crop&w=900&q=80",
          posProductId: String(variant.id || product.id),
          unitId: Number(primaryUnit?.id || process.env.POSAPP_DEFAULT_UNIT_ID || 0),
          unitName: primaryUnit?.name || process.env.POSAPP_DEFAULT_UNIT_NAME || "",
          active: Boolean(product.available && variant.available),
          source: "posapp",
        };
      });
    })
    .filter((product) => product.active && product.posProductId);
}

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", posappConfigured: posapp.isConfigured() });
});

app.get("/api/products", (req, res) => {
  store
    .listProducts({ includeInactive: req.query.includeInactive === "true" })
    .then((products) => res.json({ data: products }))
    .catch((error) => res.status(500).json({ error: error.message }));
});

app.get("/api/shop-settings", (req, res) => {
  store
    .getShopSettings()
    .then((settings) => res.json({ data: settings }))
    .catch((error) => res.status(500).json({ error: error.message }));
});

app.put("/api/shop-settings", async (req, res, next) => {
  try {
    const settings = await store.updateShopSettings(req.body);
    res.json({ data: settings });
  } catch (error) {
    next(error);
  }
});

app.post("/api/products", async (req, res, next) => {
  try {
    const product = await store.createProduct(req.body);
    res.status(201).json({ data: product });
  } catch (error) {
    next(error);
  }
});

app.put("/api/products/:id", async (req, res, next) => {
  try {
    const product = await store.updateProduct(req.params.id, req.body);
    res.json({ data: product });
  } catch (error) {
    next(error);
  }
});

app.post("/api/products/sync-posapp", async (req, res, next) => {
  try {
    const posProducts = await posapp.listProducts();
    const normalizedProducts = normalizePosAppProducts(posProducts);
    const result = await store.upsertProductsFromPosApp(normalizedProducts);
    res.json({
      data: result,
      message: `Đã đồng bộ ${result.total} hàng hóa từ PosApp.`,
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/checkout", async (req, res, next) => {
  const { customer = {}, items = [] } = req.body || {};
  const source = req.body?.source === "customer" ? "customer" : "admin";
  const paymentMethods = {
    cash: { method: "cash", label: "Tiền mặt" },
    transfer: { method: "transfer", label: "Chuyển khoản" },
    cod: { method: "cod", label: "COD" },
  };
  const payment = paymentMethods[req.body?.paymentMethod] || paymentMethods.cash;
  const shopSettings = await store.getShopSettings();
  const enabledPaymentMethods = shopSettings.paymentMethods || {};
  if (source === "customer" && !enabledPaymentMethods[payment.method]?.enabled) {
    return res.status(400).json({ error: "Phương thức thanh toán này hiện chưa được hỗ trợ." });
  }
  const products = await store.listProducts();
  const defaultUnitId = Number(process.env.POSAPP_DEFAULT_UNIT_ID || 0);
  const defaultUnitName = process.env.POSAPP_DEFAULT_UNIT_NAME || "cai";
  const normalizedItems = items
    .map((item) => {
      const product = products.find((entry) => entry.id === item.productId);
      const quantity = Number(item.quantity || 0);
      if (!product || quantity <= 0) return null;
      return {
        productId: product.id,
        posProductId: product.posProductId,
        name: product.name,
        quantity,
        price: product.price,
        cost: product.cost,
        total: product.price * quantity,
        profit: (product.price - product.cost) * quantity,
        unitId: Number(product.unitId || defaultUnitId),
        unitName: product.unitName || defaultUnitName,
      };
    })
    .filter(Boolean);

  if (!normalizedItems.length) {
    return res.status(400).json({ error: "Giỏ hàng đang trống." });
  }

  const normalizedCustomer = {
    fullname: String(customer.fullname || "").trim(),
    phone: String(customer.phone || "").replace(/\D/g, "").trim(),
    address: String(customer.address || "").trim(),
    note: String(customer.note || "").trim(),
  };

  if (!normalizedCustomer.fullname || !normalizedCustomer.phone) {
    return res.status(400).json({ error: "Vui lòng nhập họ tên và số điện thoại." });
  }

  if (!/^\d{8,15}$/.test(normalizedCustomer.phone)) {
    return res.status(400).json({ error: "Số điện thoại chỉ được nhập chữ số, từ 8 đến 15 số." });
  }

  if (source === "customer" && !normalizedCustomer.address) {
    return res.status(400).json({ error: "Vui lòng nhập địa chỉ nhận hàng." });
  }

  const orderId = `WEB-${Date.now()}`;
  const order = {
    id: orderId,
    source,
    customer: normalizedCustomer,
    payment: {
      ...payment,
      transferInfo:
        payment.method === "transfer"
          ? {
              bankName: enabledPaymentMethods.transfer?.bankName || "",
              accountNumber: enabledPaymentMethods.transfer?.accountNumber || "",
              accountName: enabledPaymentMethods.transfer?.accountName || "",
              transferNote: enabledPaymentMethods.transfer?.transferNote || "",
            }
          : null,
      proofImage:
        payment.method === "transfer" && typeof req.body?.paymentProofImage === "string"
          ? req.body.paymentProofImage.slice(0, 6_500_000)
          : "",
    },
    items: normalizedItems,
    grandTotal: normalizedItems.reduce((sum, item) => sum + item.total, 0),
    profit: normalizedItems.reduce((sum, item) => sum + item.profit, 0),
    status: "created_locally",
    createdAt: new Date().toISOString(),
  };

  await store.addOrder(order);

  try {
    const posappResponse = await posapp.submitOrder(buildPosAppOrderPayload(order));
    order.status = "submitted_to_posapp";
    order.posappResponse = posappResponse;
    await store.updateOrder(order.id, {
      status: order.status,
      posappResponse,
    });

    res.status(201).json({
      data: order,
      posapp: posappResponse,
      note: "Da tao don local va gui sang PosApp.",
    });
  } catch (error) {
    order.status = "posapp_submit_failed";
    order.posappError = {
      message: error.message,
      details: error.details || null,
    };
    await store.updateOrder(order.id, {
      status: order.status,
      posappError: order.posappError,
    });

    res.status(error.statusCode || 502).json({
      data: order,
      error: error.message,
      details: error.details || null,
    });
  }
});

app.post("/api/orders/:id/retry-posapp", async (req, res, next) => {
  try {
    const orders = await store.listOrders();
    const order = orders.find((entry) => entry.id === req.params.id);
    if (!order) {
      return res.status(404).json({ error: "Không tìm thấy đơn hàng." });
    }

    const posappResponse = await posapp.submitOrder(buildPosAppOrderPayload(order));
    const updatedOrder = await store.updateOrder(order.id, {
      status: "submitted_to_posapp",
      posappResponse,
      posappError: null,
    });

    res.json({
      data: updatedOrder,
      posapp: posappResponse,
      note: "Da gui lai don sang PosApp.",
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/local-orders", (req, res) => {
  store
    .listOrders()
    .then((orders) => res.json({ data: orders }))
    .catch((error) => res.status(500).json({ error: error.message }));
});

app.get("/api/reports/sales", async (req, res, next) => {
  try {
    const period = ["day", "week", "month"].includes(req.query.period) ? req.query.period : "day";
    const orders = await store.listOrders();
    res.json({ data: buildReport(orders, period) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/posapp/orders", async (req, res, next) => {
  try {
    const result = await posapp.listOrders(req.query);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

app.get("/api/posapp/shop", async (req, res, next) => {
  try {
    const result = await posapp.getShopInfo();
    res.json({ data: result });
  } catch (error) {
    next(error);
  }
});

app.use((error, req, res, next) => {
  if (error instanceof ZodError) {
    return res.status(400).json({
      error: "Tham so khong hop le.",
      details: error.issues.map((issue) => issue.message),
    });
  }

  const statusCode = error.statusCode || 500;
  res.status(statusCode).json({
    error: error.message || "Co loi xay ra.",
    details: error.details || null,
  });
});

app.listen(port, () => {
  console.log(`Sales website is running at http://localhost:${port}`);
});
