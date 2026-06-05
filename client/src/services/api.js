import axios from "axios";

const api = axios.create({
  baseURL: "/api",
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  },
);

export const authAPI = {
  login: (data) => api.post("/auth/login", data),
  register: (data) => api.post("/auth/register", data),
  getMe: () => api.get("/auth/me"),
};

export const batchAPI = {
  getBatches: (params) => api.get("/batches", { params }),
  getOnSaleBatches: () => api.get("/batches/on-sale"),
  getBatch: (id) => api.get(`/batches/${id}`),
  createBatch: (data) => api.post("/batches", data),
  toggleSale: (id, is_on_sale) =>
    api.put(`/batches/${id}/toggle-sale`, { is_on_sale }),
  updatePrice: (id, current_price) =>
    api.put(`/batches/${id}/price`, { current_price }),
  refreshStatus: () => api.post("/batches/refresh-status"),
};

export const orderAPI = {
  getOrders: (params) => api.get("/orders", { params }),
  getOrder: (id) => api.get(`/orders/${id}`),
  createOrder: (data) => api.post("/orders", data),
  confirmOrder: (id) => api.put(`/orders/${id}/confirm`),
  rejectOrder: (id, rejection_reason) =>
    api.put(`/orders/${id}/reject`, { rejection_reason }),
  deliverOrder: (id) => api.put(`/orders/${id}/deliver`),
};

export const statsAPI = {
  getOverview: () => api.get("/stats/overview"),
  getCategories: () => api.get("/stats/categories"),
  getProfitRanking: () => api.get("/stats/batches/profit"),
  getLossRanking: () => api.get("/stats/batches/loss"),
  getImporterDashboard: () => api.get("/stats/dashboard/importer"),
  getStallDashboard: () => api.get("/stats/dashboard/stall"),
  getAuctionHeat: () => api.get("/stats/auction/heat"),
  getAuctionFulfillment: () => api.get("/stats/auction/fulfillment"),
  getAuctionDashboard: () => api.get("/stats/auction/dashboard"),
};

export const auctionAPI = {
  getAuctionBatches: () => api.get("/auctions/batches"),
  getStallBids: () => api.get("/auctions/stall/bids"),
  startAuction: (batchId, data) =>
    api.post(`/auctions/batches/${batchId}/start`, data),
  endAuction: (batchId) => api.post(`/auctions/batches/${batchId}/end`),
  getAuctionQueue: (batchId) => api.get(`/auctions/batches/${batchId}/queue`),
  settleAuction: (batchId) => api.post(`/auctions/batches/${batchId}/settle`),
  placeBid: (data) => api.post("/auctions/bid", data),
  confirmWinOrder: (orderId) =>
    api.put(`/auctions/orders/${orderId}/confirm-win`),
  getCredit: () => api.get("/auctions/credit"),
  getCreditHistory: () => api.get("/auctions/credit/history"),
  refreshAuctionStatus: () => api.post("/auctions/refresh-status"),
};

export default api;
