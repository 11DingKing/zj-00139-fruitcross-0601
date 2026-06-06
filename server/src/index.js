import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.js";
import batchRoutes from "./routes/batches.js";
import orderRoutes from "./routes/orders.js";
import statsRoutes from "./routes/stats.js";
import auctionRoutes from "./routes/auctions.js";
import pickupRoutes from "./routes/pickup.js";
import settlementRoutes from "./routes/settlements.js";
import { checkAndUpdateBatchStatus } from "./utils/batchStatus.js";
import { checkAndUpdateAuctionStatus } from "./utils/auction.js";

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/batches", batchRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/stats", statsRoutes);
app.use("/api/auctions", auctionRoutes);
app.use("/api/pickup", pickupRoutes);
app.use("/api/settlements", settlementRoutes);

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "果通跨境水果分销平台API运行正常" });
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: "服务器内部错误" });
});

setInterval(async () => {
  try {
    await checkAndUpdateBatchStatus();
    await checkAndUpdateAuctionStatus();
  } catch (err) {
    console.error("定时更新批次状态失败:", err);
  }
}, 60000);

app.listen(PORT, async () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
  console.log("正在初始化批次状态...");
  try {
    await checkAndUpdateBatchStatus();
    await checkAndUpdateAuctionStatus();
    console.log("批次状态初始化完成");
  } catch (err) {
    console.error("初始化批次状态失败:", err);
  }
});
