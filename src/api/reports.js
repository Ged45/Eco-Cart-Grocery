import { reportsApi } from "./client";

function readToken() {
  try {
    return JSON.parse(localStorage.getItem("ecocart.session"))?.accessToken ?? null;
  } catch {
    return null;
  }
}

function requireToken() {
  const token = readToken();
  if (!token) throw new Error("Admin sign-in is required.");
  return token;
}

function clean(filters = {}) {
  const out = {};
  [
    "startDate",
    "endDate",
    "status",
    "productId",
    "categoryId",
    "userId",
    "page",
    "limit",
  ].forEach((key) => {
    if (filters[key]) out[key] = filters[key];
  });
  return out;
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function getReportSummary(filters = {}) {
  return reportsApi.summary(requireToken(), clean(filters));
}

export function getSalesByProduct(filters = {}) {
  return reportsApi.salesByProduct(requireToken(), clean(filters));
}

export function getSalesByCategory(filters = {}) {
  return reportsApi.salesByCategory(requireToken(), clean(filters));
}

export function getDetailedOrders(filters = {}) {
  return reportsApi.orders(requireToken(), clean(filters));
}

export function getPaymentReport(filters = {}) {
  return reportsApi.payments(requireToken(), clean(filters));
}

export async function downloadPdf(filters = {}) {
  const blob = await reportsApi.downloadPdf(requireToken(), clean(filters));
  download(blob, `eco-cart-sales-report-${new Date().toISOString().split("T")[0]}.pdf`);
}

export async function downloadExcel(filters = {}) {
  const blob = await reportsApi.downloadExcel(requireToken(), clean(filters));
  download(blob, `eco-cart-sales-report-${new Date().toISOString().split("T")[0]}.xlsx`);
}
