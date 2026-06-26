const { z } = require("zod");

const POSAPP_DATE_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const MAX_QUERY_DAYS = 30;
const MAX_LOOKBACK_DAYS = 93;

const ordersQuerySchema = z.object({
  from_date: z.string().regex(POSAPP_DATE_PATTERN, "from_date must use YYYY-MM-DD HH:mm:ss"),
  to_date: z.string().regex(POSAPP_DATE_PATTERN, "to_date must use YYYY-MM-DD HH:mm:ss"),
  date_type: z.enum(["1", "2"]).optional(),
  payment_status: z.enum(["0", "1", "2", "3"]).optional(),
  shop_id: z.string().optional(),
  e_invoice_issued: z.coerce.boolean().optional(),
  exclude_cancelled: z.coerce.boolean().optional(),
  cursor: z.string().optional(),
  per_page: z.coerce.number().int().min(1).max(100).default(20),
});

function parsePosAppDate(value) {
  return new Date(value.replace(" ", "T") + "+07:00");
}

function validateDateWindow(fromDate, toDate, now = new Date()) {
  const from = parsePosAppDate(fromDate);
  const to = parsePosAppDate(toDate);

  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new Error("Khoang thoi gian khong hop le.");
  }

  if (from > to) {
    throw new Error("from_date phai nho hon hoac bang to_date.");
  }

  const queryDays = (to - from) / 86_400_000;
  if (queryDays > MAX_QUERY_DAYS) {
    throw new Error("Moi lan query PosApp toi da 30 ngay.");
  }

  const lookbackDays = (now - from) / 86_400_000;
  if (lookbackDays > MAX_LOOKBACK_DAYS) {
    throw new Error("PosApp chi cho lay du lieu toi da khoang 3 thang gan nhat.");
  }
}

function createPosAppClient({
  baseUrl = process.env.POSAPP_BASE_URL || "https://retail-api.posapp.vn",
  orderBaseUrl = process.env.POSAPP_ORDER_BASE_URL || "https://dev-api-order.posapp.vn",
  apiKey = process.env.POSAPP_API_KEY,
  shopId = process.env.POSAPP_SHOP_ID,
  authHeader = process.env.POSAPP_AUTH_HEADER || "X-Api-Key",
  fetchImpl = fetch,
} = {}) {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
  const normalizedOrderBaseUrl = orderBaseUrl.replace(/\/+$/, "");
  const hasApiKey = Boolean(apiKey && !apiKey.startsWith("replace-with-"));

  function ensureApiKey() {
    if (!hasApiKey) {
      const error = new Error("Chưa cấu hình POSAPP_API_KEY trong file .env.");
      error.statusCode = 500;
      throw error;
    }
  }

  async function requestJson(url, options = {}) {
    const response = await fetchImpl(url, options);
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const rawMessage = payload?.error_description || payload?.error?.message || payload?.error;
      const message =
        typeof rawMessage === "string"
          ? rawMessage
          : rawMessage
            ? JSON.stringify(rawMessage)
            : `PosApp tra loi loi HTTP ${response.status}`;
      const error = new Error(message);
      error.statusCode = response.status;
      error.details = payload;
      throw error;
    }

    return payload;
  }

  async function listOrders(rawQuery) {
    ensureApiKey();

    const query = ordersQuerySchema.parse({
      ...rawQuery,
      shop_id: rawQuery.shop_id || shopId,
    });
    validateDateWindow(query.from_date, query.to_date);

    const url = new URL("/api/public/orders/", normalizedBaseUrl + "/");
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== "") {
        url.searchParams.set(key, String(value));
      }
    });

    return requestJson(url, {
      headers: {
        Accept: "application/json",
        [authHeader]: apiKey,
      },
    });
  }

  async function getShopInfo() {
    ensureApiKey();
    const url = new URL("/v1/shop/info", normalizedOrderBaseUrl + "/");
    return requestJson(url, {
      headers: {
        Accept: "application/json",
        "X-API-Key": apiKey,
      },
    });
  }

  async function listProducts() {
    ensureApiKey();
    const url = new URL("/v1/shop/products", normalizedOrderBaseUrl + "/");
    return requestJson(url, {
      headers: {
        Accept: "application/json",
        "X-API-Key": apiKey,
      },
    });
  }

  async function submitOrder(order) {
    ensureApiKey();
    const url = new URL("/v1/partner/orders", normalizedOrderBaseUrl + "/");
    return requestJson(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-API-Key": apiKey,
      },
      body: JSON.stringify(order),
    });
  }

  return {
    listOrders,
    getShopInfo,
    listProducts,
    submitOrder,
    isConfigured: () => hasApiKey,
  };
}

module.exports = {
  createPosAppClient,
  ordersQuerySchema,
  validateDateWindow,
};
