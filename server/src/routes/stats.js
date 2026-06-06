import express from "express";
import { all, get } from "../database.js";
import { authMiddleware, requireRole } from "../middleware/auth.js";
import { checkAndUpdateBatchStatus } from "../utils/batchStatus.js";

const router = express.Router();

router.get("/overview", authMiddleware, async (req, res) => {
  try {
    await checkAndUpdateBatchStatus();

    let importerCondition = "";
    let params = [];

    if (req.user.role === "importer") {
      importerCondition = "WHERE b.importer_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === "stall") {
      importerCondition = "WHERE 1=1";
    }

    const totalBatches = await get(
      `
      SELECT COUNT(*) as count FROM batches b ${importerCondition}
    `,
      params,
    );

    const onSaleBatches = await get(
      `
      SELECT COUNT(*) as count FROM batches b 
      ${importerCondition ? importerCondition + " AND" : "WHERE"} 
      b.status IN ('selling', 'clearance') AND b.is_on_sale = 1
    `,
      params,
    );

    const totalQuantity = await get(
      `
      SELECT COALESCE(SUM(total_quantity), 0) as total FROM batches b ${importerCondition}
    `,
      params,
    );

    const totalSold = await get(
      `
      SELECT COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as total
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id
      ${importerCondition}
    `,
      params,
    );

    const totalRevenue = await get(
      `
      SELECT COALESCE(SUM(t.sell_price * t.quantity), 0) as total
      FROM transactions t
      JOIN batches b ON t.batch_id = b.id
      ${importerCondition}
    `,
      params,
    );

    const totalProfit = await get(
      `
      SELECT COALESCE(SUM(t.profit), 0) as total
      FROM transactions t
      JOIN batches b ON t.batch_id = b.id
      ${importerCondition}
    `,
      params,
    );

    const pendingOrders = await get(
      `
      SELECT COUNT(*) as count FROM orders o
      JOIN batches b ON o.batch_id = b.id
      WHERE o.status = 'pending'
      ${req.user.role === "importer" ? " AND b.importer_id = ?" : ""}
      ${req.user.role === "stall" ? " AND o.stall_id = ?" : ""}
    `,
      req.user.role === "importer"
        ? [req.user.id]
        : req.user.role === "stall"
          ? [req.user.id]
          : [],
    );

    const clearanceBatches = await get(
      `
      SELECT COUNT(*) as count FROM batches b
      ${importerCondition ? importerCondition + " AND" : "WHERE"}
      b.status = 'clearance' AND b.is_on_sale = 1
    `,
      params,
    );

    const expiredBatches = await get(
      `
      SELECT COUNT(*) as count FROM batches b
      ${importerCondition ? importerCondition + " AND" : "WHERE"}
      b.status = 'expired'
    `,
      params,
    );

    res.json({
      totalBatches: totalBatches.count,
      onSaleBatches: onSaleBatches.count,
      totalQuantity: totalQuantity.total,
      totalSold: totalSold.total,
      totalRevenue: totalRevenue.total,
      totalProfit: totalProfit.total,
      pendingOrders: pendingOrders.count,
      clearanceBatches: clearanceBatches.count,
      expiredBatches: expiredBatches.count,
      turnoverRate:
        totalQuantity.total > 0
          ? ((totalSold.total / totalQuantity.total) * 100).toFixed(2)
          : "0.00",
    });
  } catch (err) {
    console.error("获取概览数据失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.get("/categories", authMiddleware, async (req, res) => {
  try {
    await checkAndUpdateBatchStatus();

    let importerCondition = "";
    let params = [];

    if (req.user.role === "importer") {
      importerCondition = "WHERE b.importer_id = ?";
      params.push(req.user.id);
    }

    const categoryStats = await all(
      `
      SELECT 
        b.category,
        COUNT(*) as batch_count,
        SUM(b.total_quantity) as total_quantity,
        COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity,
        COALESCE(SUM(t.profit), 0) as total_profit,
        COALESCE(SUM(l.loss_amount), 0) as total_loss
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id
      LEFT JOIN transactions t ON b.id = t.batch_id
      LEFT JOIN losses l ON b.id = l.batch_id
      ${importerCondition}
      GROUP BY b.category
      ORDER BY sold_quantity DESC
    `,
      params,
    );

    const result = categoryStats.map((s) => ({
      ...s,
      turnoverRate:
        s.total_quantity > 0
          ? ((s.sold_quantity / s.total_quantity) * 100).toFixed(2)
          : "0.00",
      lossRate:
        s.total_quantity > 0
          ? ((s.total_loss / (s.total_quantity * 100)) * 100).toFixed(2)
          : "0.00",
    }));

    res.json(result);
  } catch (err) {
    console.error("获取品类统计失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.get(
  "/batches/profit",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      const profitRanking = await all(
        `
      SELECT 
        b.id,
        b.category,
        b.origin,
        b.arrival_date,
        b.total_quantity,
        COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity,
        COALESCE(SUM(t.profit), 0) as total_profit,
        COALESCE(SUM(l.loss_amount), 0) as total_loss
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id
      LEFT JOIN transactions t ON b.id = t.batch_id
      LEFT JOIN losses l ON b.id = l.batch_id
      WHERE b.importer_id = ?
      GROUP BY b.id
      HAVING total_profit > 0 OR total_loss > 0
      ORDER BY total_profit DESC
      LIMIT 20
    `,
        [req.user.id],
      );

      const result = profitRanking.map((s) => ({
        ...s,
        netProfit: s.total_profit - s.total_loss,
        turnoverRate:
          s.total_quantity > 0
            ? ((s.sold_quantity / s.total_quantity) * 100).toFixed(2)
            : "0.00",
      }));

      res.json(result);
    } catch (err) {
      console.error("获取毛利排行失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.get(
  "/batches/loss",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      const lossRanking = await all(
        `
      SELECT 
        b.id,
        b.category,
        b.origin,
        b.arrival_date,
        b.total_quantity,
        COALESCE(SUM(l.quantity), 0) as loss_quantity,
        COALESCE(SUM(l.loss_amount), 0) as total_loss
      FROM batches b
      LEFT JOIN losses l ON b.id = l.batch_id
      WHERE b.importer_id = ?
      GROUP BY b.id
      HAVING loss_quantity > 0
      ORDER BY total_loss DESC
      LIMIT 20
    `,
        [req.user.id],
      );

      const result = lossRanking.map((s) => ({
        ...s,
        lossRate:
          s.total_quantity > 0
            ? ((s.loss_quantity / s.total_quantity) * 100).toFixed(2)
            : "0.00",
      }));

      res.json(result);
    } catch (err) {
      console.error("获取损耗统计失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.get(
  "/dashboard/importer",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      await checkAndUpdateBatchStatus();

      const recentBatches = await all(
        `
      SELECT b.*, 
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE b.importer_id = ?
      GROUP BY b.id
      ORDER BY b.created_at DESC
      LIMIT 5
    `,
        [req.user.id],
      );

      const pendingOrders = await all(
        `
      SELECT o.*, b.category, b.origin, u.name as stall_name, u.credit_rating
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON o.stall_id = u.id
      WHERE o.status = 'pending' AND b.importer_id = ?
      ORDER BY o.created_at DESC
      LIMIT 10
    `,
        [req.user.id],
      );

      const clearanceAlert = await all(
        `
      SELECT b.*, 
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE b.importer_id = ? AND b.status = 'clearance' AND b.is_on_sale = 1
      GROUP BY b.id
      ORDER BY b.remaining_shelf_life ASC
    `,
        [req.user.id],
      );

      res.json({
        recentBatches,
        pendingOrders,
        clearanceAlert,
      });
    } catch (err) {
      console.error("获取进口商看板数据失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.get(
  "/dashboard/stall",
  authMiddleware,
  requireRole("stall"),
  async (req, res) => {
    try {
      await checkAndUpdateBatchStatus();

      const onSaleBatches = await all(`
      SELECT b.*, u.name as importer_name,
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      JOIN users u ON b.importer_id = u.id
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE b.status IN ('selling', 'clearance') AND b.is_on_sale = 1 AND (b.is_auction_mode = 0 OR b.auction_status != 'active')
      GROUP BY b.id
      ORDER BY b.status = 'clearance' DESC, b.created_at DESC
      LIMIT 10
    `);

      const myOrders = await all(
        `
      SELECT o.*, b.category, b.origin, u.name as importer_name
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON b.importer_id = u.id
      WHERE o.stall_id = ?
      ORDER BY o.created_at DESC
      LIMIT 10
    `,
        [req.user.id],
      );

      res.json({
        onSaleBatches,
        myOrders,
      });
    } catch (err) {
      console.error("获取档口看板数据失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.get(
  "/auction/heat",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      const auctionBatches = await all(
        `
      SELECT 
        b.id,
        b.category,
        b.origin,
        b.total_quantity,
        b.min_bid_price,
        b.auction_start_time,
        b.auction_end_time,
        b.auction_status,
        COUNT(DISTINCT o.stall_id) as bidder_count,
        COUNT(o.id) as bid_count,
        COALESCE(SUM(o.quantity), 0) as total_bid_quantity,
        COALESCE(MAX(o.bid_price), 0) as highest_bid,
        COALESCE(AVG(o.bid_price), 0) as avg_bid
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id AND o.is_auction_bid = 1
      WHERE b.importer_id = ? AND b.is_auction_mode = 1
      GROUP BY b.id
      ORDER BY b.created_at DESC
    `,
        [req.user.id],
      );

      const result = auctionBatches.map((batch) => {
        const bidCountScore = Math.min(batch.bid_count * 10, 40);
        const stallCountScore = Math.min(batch.bidder_count * 8, 30);
        const pricePremiumScore =
          batch.min_bid_price > 0
            ? Math.max(
                0,
                ((batch.highest_bid - batch.min_bid_price) /
                  batch.min_bid_price) *
                  100,
              )
            : 0;
        const quantityDemandScore =
          batch.total_quantity > 0
            ? Math.min(
                (batch.total_bid_quantity / batch.total_quantity) * 30,
                30,
              )
            : 0;

        const heatScore = Math.min(
          100,
          Math.round(
            bidCountScore +
              stallCountScore +
              pricePremiumScore +
              quantityDemandScore,
          ),
        );

        let heatLevel = "cold";
        if (heatScore >= 80) heatLevel = "hot";
        else if (heatScore >= 50) heatLevel = "warm";
        else if (heatScore >= 20) heatLevel = "cool";

        return {
          ...batch,
          heatScore,
          heatLevel,
          pricePremium:
            batch.min_bid_price > 0
              ? (
                  ((batch.highest_bid - batch.min_bid_price) /
                    batch.min_bid_price) *
                  100
                ).toFixed(2)
              : "0.00",
        };
      });

      res.json(result);
    } catch (err) {
      console.error("获取竞价热度统计失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.get(
  "/auction/fulfillment",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      const settledAuctions = await all(
        `
      SELECT 
        b.id,
        b.category,
        b.origin,
        b.total_quantity,
        b.auction_start_time,
        b.auction_end_time,
        COUNT(CASE WHEN o.status IN ('won', 'confirmed') THEN o.id END) as won_orders,
        COUNT(CASE WHEN o.status = 'lost' THEN o.id END) as lost_orders,
        COUNT(o.id) as total_bids,
        COALESCE(SUM(CASE WHEN o.status IN ('won', 'confirmed') THEN o.quantity ELSE 0 END), 0) as sold_quantity,
        COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity * o.bid_price ELSE 0 END), 0) as total_revenue,
        COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN (o.bid_price - b.cost_price) * o.quantity ELSE 0 END), 0) as total_profit,
        COALESCE(MAX(o.bid_price), 0) as highest_bid,
        COALESCE(AVG(o.bid_price), 0) as avg_bid
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id AND o.is_auction_bid = 1
      WHERE b.importer_id = ? AND b.is_auction_mode = 1 AND b.auction_status = 'settled'
      GROUP BY b.id
      ORDER BY b.auction_end_time DESC
    `,
        [req.user.id],
      );

      const result = settledAuctions.map((batch) => {
        const fulfillmentRate =
          batch.total_quantity > 0
            ? ((batch.sold_quantity / batch.total_quantity) * 100).toFixed(2)
            : "0.00";

        const winRate =
          batch.total_bids > 0
            ? ((batch.won_orders / batch.total_bids) * 100).toFixed(2)
            : "0.00";

        return {
          ...batch,
          fulfillmentRate,
          winRate,
          unsoldQuantity: batch.total_quantity - batch.sold_quantity,
        };
      });

      const summary = {
        totalAuctions: result.length,
        totalSoldQuantity: result.reduce((sum, r) => sum + r.sold_quantity, 0),
        totalRevenue: result.reduce((sum, r) => sum + r.total_revenue, 0),
        totalProfit: result.reduce((sum, r) => sum + r.total_profit, 0),
        avgFulfillmentRate:
          result.length > 0
            ? (
                result.reduce(
                  (sum, r) => sum + parseFloat(r.fulfillmentRate),
                  0,
                ) / result.length
              ).toFixed(2)
            : "0.00",
        avgWinRate:
          result.length > 0
            ? (
                result.reduce((sum, r) => sum + parseFloat(r.winRate), 0) /
                result.length
              ).toFixed(2)
            : "0.00",
      };

      res.json({
        list: result,
        summary,
      });
    } catch (err) {
      console.error("获取配货成交率统计失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.get(
  "/auction/dashboard",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      const activeAuctions = await all(
        `
      SELECT b.*, u.name as importer_name,
             COALESCE(SUM(CASE WHEN o.status IN ('bidding', 'won') THEN o.quantity ELSE 0 END), 0) as reserved_quantity,
             COUNT(DISTINCT o.stall_id) as bidder_count,
             COUNT(o.id) as bid_count,
             COALESCE(MAX(o.bid_price), 0) as current_highest_bid
      FROM batches b
      JOIN users u ON b.importer_id = u.id
      LEFT JOIN orders o ON b.id = o.batch_id AND o.is_auction_bid = 1
      WHERE b.importer_id = ? AND b.is_auction_mode = 1 AND b.auction_status = 'active'
      GROUP BY b.id
      ORDER BY b.created_at DESC
    `,
        [req.user.id],
      );

      const endedAuctions = await all(
        `
      SELECT b.*, u.name as importer_name,
             COALESCE(SUM(CASE WHEN o.status IN ('bidding', 'won') THEN o.quantity ELSE 0 END), 0) as reserved_quantity,
             COUNT(DISTINCT o.stall_id) as bidder_count,
             COUNT(o.id) as bid_count,
             COALESCE(MAX(o.bid_price), 0) as current_highest_bid
      FROM batches b
      JOIN users u ON b.importer_id = u.id
      LEFT JOIN orders o ON b.id = o.batch_id AND o.is_auction_bid = 1
      WHERE b.importer_id = ? AND b.is_auction_mode = 1 AND b.auction_status = 'ended'
      GROUP BY b.id
      ORDER BY b.auction_end_time DESC
    `,
        [req.user.id],
      );

      const stats = await get(
        `
      SELECT 
        COUNT(*) as total_auctions,
        COUNT(CASE WHEN auction_status = 'active' THEN 1 END) as active_auctions,
        COUNT(CASE WHEN auction_status = 'ended' THEN 1 END) as ended_auctions,
        COUNT(CASE WHEN auction_status = 'settled' THEN 1 END) as settled_auctions
      FROM batches 
      WHERE importer_id = ? AND is_auction_mode = 1
    `,
        [req.user.id],
      );

      res.json({
        activeAuctions,
        endedAuctions,
        stats,
      });
    } catch (err) {
      console.error("获取拍卖看板数据失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.get(
  "/stalls/settlement",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      const { period_id } = req.query;

      let periodCondition = "";
      const params = [req.user.id];

      if (period_id) {
        const period = await get(
          `SELECT * FROM settlement_periods WHERE id = ?`,
          [period_id],
        );
        if (period) {
          periodCondition = ` AND DATE(po.actual_time) BETWEEN ? AND ?`;
          params.push(period.start_date, period.end_date);
        }
      }

      const stallStats = await all(
        `
      SELECT 
        u.id as stall_id,
        u.name as stall_name,
        u.credit_rating,
        COUNT(DISTINCT CASE WHEN o.status IN ('pickup_completed', 'settled') THEN o.id END) as period_orders,
        COALESCE(SUM(CASE WHEN o.status IN ('pickup_completed', 'settled') THEN COALESCE(o.actual_quantity, o.quantity) ELSE 0 END), 0) as period_quantity,
        COALESCE(SUM(CASE WHEN o.status IN ('pickup_completed', 'settled') THEN COALESCE(o.actual_quantity, o.quantity) * o.bid_price ELSE 0 END), 0) as period_sales,
        COALESCE(SUM(CASE WHEN o.status IN ('pickup_completed', 'settled') THEN COALESCE(o.actual_quantity, o.quantity) * b.cost_price ELSE 0 END), 0) as period_cost,
        COALESCE(SUM(CASE WHEN o.status IN ('pickup_completed', 'settled') THEN COALESCE(o.actual_quantity, o.quantity) * (o.bid_price - b.cost_price) ELSE 0 END), 0) as period_profit,
        COUNT(DISTINCT CASE WHEN s.status = 'finalized' THEN s.id END) as settled_count,
        COALESCE(SUM(CASE WHEN s.status = 'finalized' THEN s.total_sales_amount ELSE 0 END), 0) as settled_amount,
        COUNT(DISTINCT CASE WHEN s.status IN ('pending', 'stall_confirmed', 'importer_confirmed') THEN s.id END) as pending_count,
        COALESCE(SUM(CASE WHEN s.status IN ('pending', 'stall_confirmed', 'importer_confirmed') THEN s.total_sales_amount ELSE 0 END), 0) as pending_amount,
        COALESCE(SUM(CASE WHEN o.status = 'pickup_completed' AND o.settlement_id IS NULL THEN COALESCE(o.actual_quantity, o.quantity) * o.bid_price ELSE 0 END), 0) as unsettled_amount
      FROM users u
      LEFT JOIN orders o ON o.stall_id = u.id
      LEFT JOIN batches b ON o.batch_id = b.id
      LEFT JOIN pickup_orders po ON o.pickup_order_id = po.id
      LEFT JOIN settlements s ON s.stall_id = u.id AND s.importer_id = ?
      WHERE u.role = 'stall' AND b.importer_id = ?
        ${periodCondition}
      GROUP BY u.id, u.name, u.credit_rating
      ORDER BY period_sales DESC
    `,
        [req.user.id, ...params],
      );

      const summary = {
        total_stalls: stallStats.length,
        total_period_sales: stallStats.reduce(
          (sum, s) => sum + s.period_sales,
          0,
        ),
        total_period_profit: stallStats.reduce(
          (sum, s) => sum + s.period_profit,
          0,
        ),
        total_settled_amount: stallStats.reduce(
          (sum, s) => sum + s.settled_amount,
          0,
        ),
        total_pending_amount: stallStats.reduce(
          (sum, s) => sum + s.pending_amount,
          0,
        ),
        total_unsettled_amount: stallStats.reduce(
          (sum, s) => sum + s.unsettled_amount,
          0,
        ),
      };

      res.json({ list: stallStats, summary });
    } catch (err) {
      console.error("获取档口结算统计失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.get("/settlement/overview", authMiddleware, async (req, res) => {
  try {
    let importerCondition = "";
    let stallCondition = "";
    const params = [];

    if (req.user.role === "importer") {
      importerCondition = "WHERE s.importer_id = ?";
      stallCondition = "AND b.importer_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === "stall") {
      importerCondition = "WHERE s.stall_id = ?";
      stallCondition = "AND o.stall_id = ?";
      params.push(req.user.id);
    }

    const settlementStats = await get(
      `
      SELECT 
        COUNT(CASE WHEN s.status = 'pending' THEN 1 END) as pending_count,
        COUNT(CASE WHEN s.status = 'stall_confirmed' THEN 1 END) as stall_confirmed_count,
        COUNT(CASE WHEN s.status = 'importer_confirmed' THEN 1 END) as importer_confirmed_count,
        COUNT(CASE WHEN s.status = 'finalized' THEN 1 END) as finalized_count,
        COUNT(CASE WHEN s.status = 'disputed' THEN 1 END) as disputed_count,
        COALESCE(SUM(CASE WHEN s.status = 'finalized' THEN s.total_sales_amount ELSE 0 END), 0) as total_settled,
        COALESCE(SUM(CASE WHEN s.status IN ('pending', 'stall_confirmed', 'importer_confirmed') THEN s.total_sales_amount ELSE 0 END), 0) as total_pending
      FROM settlements s
      ${importerCondition}
    `,
      params,
    );

    const pickupStats = await get(
      `
      SELECT 
        COUNT(CASE WHEN po.status = 'scheduled' THEN 1 END) as scheduled_count,
        COUNT(CASE WHEN po.status = 'confirmed' THEN 1 END) as confirmed_count,
        COUNT(CASE WHEN po.status = 'completed' THEN 1 END) as completed_count,
        COALESCE(SUM(CASE WHEN po.status = 'completed' THEN po.actual_amount ELSE 0 END), 0) as total_pickup_amount
      FROM pickup_orders po
      ${importerCondition}
    `,
      params,
    );

    const unsettledAmount = await get(
      `
      SELECT 
        COALESCE(SUM(COALESCE(o.actual_quantity, o.quantity) * o.bid_price), 0) as total
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      LEFT JOIN pickup_orders po ON o.pickup_order_id = po.id
      WHERE o.status = 'pickup_completed' AND o.settlement_id IS NULL
        ${stallCondition}
    `,
      params,
    );

    res.json({
      settlement: settlementStats,
      pickup: pickupStats,
      unsettled_amount: unsettledAmount?.total || 0,
    });
  } catch (err) {
    console.error("获取结算概览失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

export default router;
