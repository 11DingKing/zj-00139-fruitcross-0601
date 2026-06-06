import express from "express";
import { get, run, all } from "../database.js";
import { authMiddleware, requireRole } from "../middleware/auth.js";

const router = express.Router();

const generateSettlementCode = () => {
  const date = new Date();
  const prefix = `JS${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;
  const random = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}${random}`;
};

router.get("/periods", authMiddleware, async (req, res) => {
  try {
    const periods = await all(
      `SELECT * FROM settlement_periods ORDER BY start_date DESC`,
    );
    res.json(periods);
  } catch (err) {
    console.error("获取结算周期失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.get("/", authMiddleware, async (req, res) => {
  try {
    const { period_id, status, stall_id } = req.query;
    let sql = `
      SELECT s.*,
             sp.period_name, sp.start_date, sp.end_date,
             st.name as stall_name, st.contact as stall_contact,
             im.name as importer_name
      FROM settlements s
      JOIN settlement_periods sp ON s.period_id = sp.id
      JOIN users st ON s.stall_id = st.id
      JOIN users im ON s.importer_id = im.id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === "stall") {
      sql += " AND s.stall_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === "importer") {
      sql += " AND s.importer_id = ?";
      params.push(req.user.id);
    }

    if (period_id) {
      sql += " AND s.period_id = ?";
      params.push(period_id);
    }

    if (status) {
      sql += " AND s.status = ?";
      params.push(status);
    }

    if (stall_id && req.user.role === "importer") {
      sql += " AND s.stall_id = ?";
      params.push(stall_id);
    }

    sql += " ORDER BY s.created_at DESC";

    const settlements = await all(sql, params);
    res.json(settlements);
  } catch (err) {
    console.error("获取对账单列表失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.get("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    let sql = `
      SELECT s.*,
             sp.period_name, sp.start_date, sp.end_date,
             st.name as stall_name, st.contact as stall_contact,
             im.name as importer_name, im.contact as importer_contact
      FROM settlements s
      JOIN settlement_periods sp ON s.period_id = sp.id
      JOIN users st ON s.stall_id = st.id
      JOIN users im ON s.importer_id = im.id
      WHERE s.id = ?
    `;
    const params = [id];

    if (req.user.role === "stall") {
      sql += " AND s.stall_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === "importer") {
      sql += " AND s.importer_id = ?";
      params.push(req.user.id);
    }

    const settlement = await get(sql, params);

    if (!settlement) {
      return res.status(404).json({ error: "对账单不存在或无权限查看" });
    }

    const items = await all(
      `
      SELECT si.*,
             po.pickup_code
      FROM settlement_items si
      LEFT JOIN orders o ON si.order_id = o.id
      LEFT JOIN pickup_orders po ON o.pickup_order_id = po.id
      WHERE si.settlement_id = ?
      ORDER BY si.pickup_date DESC, si.id ASC
    `,
      [id],
    );

    res.json({ ...settlement, items });
  } catch (err) {
    console.error("获取对账单详情失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.get("/stall/unsettled", authMiddleware, requireRole("stall"), async (req, res) => {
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

    const orders = await all(
      `
      SELECT o.*,
             b.category, b.origin, b.cost_price,
             po.pickup_code, po.actual_time as pickup_time,
             i.name as importer_name, i.id as importer_id
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users i ON b.importer_id = i.id
      LEFT JOIN pickup_orders po ON o.pickup_order_id = po.id
      WHERE o.stall_id = ? 
        AND o.status = 'pickup_completed'
        AND o.settlement_id IS NULL
        ${periodCondition}
      ORDER BY po.actual_time DESC
    `,
      params,
    );

    const result = orders.map((o) => ({
      ...o,
      quantity: o.actual_quantity || o.quantity,
      sales_amount: (o.actual_quantity || o.quantity) * o.bid_price,
      cost_amount: (o.actual_quantity || o.quantity) * o.cost_price,
      profit: (o.actual_quantity || o.quantity) * (o.bid_price - o.cost_price),
    }));

    const byImporter = result.reduce((acc, o) => {
      if (!acc[o.importer_id]) {
        acc[o.importer_id] = {
          importer_id: o.importer_id,
          importer_name: o.importer_name,
          orders: [],
          total_quantity: 0,
          total_sales: 0,
          total_cost: 0,
          total_profit: 0,
        };
      }
      acc[o.importer_id].orders.push(o);
      acc[o.importer_id].total_quantity += o.quantity;
      acc[o.importer_id].total_sales += o.sales_amount;
      acc[o.importer_id].total_cost += o.cost_amount;
      acc[o.importer_id].total_profit += o.profit;
      return acc;
    }, {});

    res.json({
      orders: result,
      by_importer: Object.values(byImporter),
      total_orders: result.length,
      total_quantity: result.reduce((sum, o) => sum + o.quantity, 0),
      total_sales: result.reduce((sum, o) => sum + o.sales_amount, 0),
      total_cost: result.reduce((sum, o) => sum + o.cost_amount, 0),
      total_profit: result.reduce((sum, o) => sum + o.profit, 0),
    });
  } catch (err) {
    console.error("获取未结算订单失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.post("/generate", authMiddleware, requireRole("importer"), async (req, res) => {
  try {
    const { period_id, stall_id } = req.body;

    if (!period_id || !stall_id) {
      return res.status(400).json({ error: "请选择结算周期和档口" });
    }

    const period = await get(
      `SELECT * FROM settlement_periods WHERE id = ?`,
      [period_id],
    );

    if (!period) {
      return res.status(404).json({ error: "结算周期不存在" });
    }

    const existingSettlement = await get(
      `SELECT * FROM settlements WHERE period_id = ? AND stall_id = ? AND importer_id = ?`,
      [period_id, stall_id, req.user.id],
    );

    if (existingSettlement) {
      return res.status(400).json({ error: "该周期该档口的对账单已存在", settlement_id: existingSettlement.id });
    }

    const orders = await all(
      `
      SELECT o.*,
             b.category, b.origin, b.cost_price,
             po.actual_time as pickup_time
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      LEFT JOIN pickup_orders po ON o.pickup_order_id = po.id
      WHERE o.stall_id = ? 
        AND b.importer_id = ?
        AND o.status = 'pickup_completed'
        AND o.settlement_id IS NULL
        AND DATE(po.actual_time) BETWEEN ? AND ?
      ORDER BY po.actual_time ASC
    `,
      [stall_id, req.user.id, period.start_date, period.end_date],
    );

    if (orders.length === 0) {
      return res.status(400).json({ error: "该周期内没有待结算的订单" });
    }

    const settlementCode = generateSettlementCode();

    let totalOrders = 0;
    let totalQuantity = 0;
    let totalSalesAmount = 0;
    let totalCostAmount = 0;
    let totalProfit = 0;

    const settlementResult = await run(
      `
      INSERT INTO settlements (
        period_id, stall_id, importer_id, settlement_code,
        total_orders, total_quantity, total_sales_amount, 
        total_cost_amount, total_profit, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `,
      [
        period_id,
        stall_id,
        req.user.id,
        settlementCode,
        0,
        0,
        0,
        0,
        0,
      ],
    );

    const settlementId = settlementResult.id;

    for (const order of orders) {
      const qty = order.actual_quantity || order.quantity;
      const subtotalSales = qty * order.bid_price;
      const subtotalCost = qty * order.cost_price;
      const profit = subtotalSales - subtotalCost;

      await run(
        `
        INSERT INTO settlement_items (
          settlement_id, order_id, batch_id, category, origin,
          pickup_date, quantity, cost_price, sell_price,
          subtotal_cost, subtotal_sales, profit
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          settlementId,
          order.id,
          order.batch_id,
          order.category,
          order.origin,
          order.pickup_time ? order.pickup_time.split("T")[0] : null,
          qty,
          order.cost_price,
          order.bid_price,
          subtotalCost,
          subtotalSales,
          profit,
        ],
      );

      await run(
        `UPDATE orders SET settlement_id = ?, status = 'settled' WHERE id = ?`,
        [settlementId, order.id],
      );

      totalOrders++;
      totalQuantity += qty;
      totalSalesAmount += subtotalSales;
      totalCostAmount += subtotalCost;
      totalProfit += profit;
    }

    await run(
      `
      UPDATE settlements 
      SET total_orders = ?, total_quantity = ?, total_sales_amount = ?,
          total_cost_amount = ?, total_profit = ?
      WHERE id = ?
    `,
      [totalOrders, totalQuantity, totalSalesAmount, totalCostAmount, totalProfit, settlementId],
    );

    const settlement = await get(
      `
      SELECT s.*,
             sp.period_name, sp.start_date, sp.end_date,
             st.name as stall_name,
             im.name as importer_name
      FROM settlements s
      JOIN settlement_periods sp ON s.period_id = sp.id
      JOIN users st ON s.stall_id = st.id
      JOIN users im ON s.importer_id = im.id
      WHERE s.id = ?
    `,
      [settlementId],
    );

    res.status(201).json(settlement);
  } catch (err) {
    console.error("生成对账单失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.put("/:id/stall-confirm", authMiddleware, requireRole("stall"), async (req, res) => {
  try {
    const { id } = req.params;

    const settlement = await get(
      `SELECT * FROM settlements WHERE id = ? AND stall_id = ? AND status = 'pending'`,
      [id, req.user.id],
    );

    if (!settlement) {
      return res.status(404).json({ error: "对账单不存在或无法确认" });
    }

    await run(
      `UPDATE settlements SET status = 'stall_confirmed', stall_confirmed_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [id],
    );

    const updated = await get(
      `
      SELECT s.*,
             sp.period_name, sp.start_date, sp.end_date,
             st.name as stall_name,
             im.name as importer_name
      FROM settlements s
      JOIN settlement_periods sp ON s.period_id = sp.id
      JOIN users st ON s.stall_id = st.id
      JOIN users im ON s.importer_id = im.id
      WHERE s.id = ?
    `,
      [id],
    );

    res.json(updated);
  } catch (err) {
    console.error("档口确认对账单失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.put("/:id/importer-confirm", authMiddleware, requireRole("importer"), async (req, res) => {
  try {
    const { id } = req.params;

    const settlement = await get(
      `SELECT * FROM settlements WHERE id = ? AND importer_id = ? AND status = 'stall_confirmed'`,
      [id, req.user.id],
    );

    if (!settlement) {
      return res.status(404).json({ error: "对账单不存在或档口尚未确认" });
    }

    await run(
      `
      UPDATE settlements 
      SET status = 'importer_confirmed', importer_confirmed_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `,
      [id],
    );

    const updated = await get(
      `
      SELECT s.*,
             sp.period_name, sp.start_date, sp.end_date,
             st.name as stall_name,
             im.name as importer_name
      FROM settlements s
      JOIN settlement_periods sp ON s.period_id = sp.id
      JOIN users st ON s.stall_id = st.id
      JOIN users im ON s.importer_id = im.id
      WHERE s.id = ?
    `,
      [id],
    );

    res.json(updated);
  } catch (err) {
    console.error("进口商确认对账单失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.put("/:id/finalize", authMiddleware, requireRole("importer"), async (req, res) => {
  try {
    const { id } = req.params;

    const settlement = await get(
      `SELECT * FROM settlements WHERE id = ? AND importer_id = ? AND status = 'importer_confirmed'`,
      [id, req.user.id],
    );

    if (!settlement) {
      return res.status(404).json({ error: "对账单不存在或尚未完成双方确认" });
    }

    await run(
      `UPDATE settlements SET status = 'finalized', finalized_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [id],
    );

    const updated = await get(
      `
      SELECT s.*,
             sp.period_name, sp.start_date, sp.end_date,
             st.name as stall_name,
             im.name as importer_name
      FROM settlements s
      JOIN settlement_periods sp ON s.period_id = sp.id
      JOIN users st ON s.stall_id = st.id
      JOIN users im ON s.importer_id = im.id
      WHERE s.id = ?
    `,
      [id],
    );

    res.json(updated);
  } catch (err) {
    console.error("最终确认对账单失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.put("/:id/dispute", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;

    let sql = `SELECT * FROM settlements WHERE id = ? AND status IN ('pending', 'stall_confirmed')`;
    const params = [id];

    if (req.user.role === "stall") {
      sql += " AND stall_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === "importer") {
      sql += " AND importer_id = ?";
      params.push(req.user.id);
    }

    const settlement = await get(sql, params);

    if (!settlement) {
      return res.status(404).json({ error: "对账单不存在或无法提出异议" });
    }

    await run(
      `UPDATE settlements SET status = 'disputed', notes = ? WHERE id = ?`,
      [notes || "对账单有异议", id],
    );

    res.json({ message: "已提出异议，请联系对方协商解决" });
  } catch (err) {
    console.error("提出对账异议失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.get("/importer/stalls-summary", authMiddleware, requireRole("importer"), async (req, res) => {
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
        COUNT(DISTINCT o.id) as order_count,
        COALESCE(SUM(COALESCE(o.actual_quantity, o.quantity)), 0) as total_quantity,
        COALESCE(SUM(COALESCE(o.actual_quantity, o.quantity) * o.bid_price), 0) as total_sales,
        COALESCE(SUM(COALESCE(o.actual_quantity, o.quantity) * b.cost_price), 0) as total_cost,
        COALESCE(SUM(COALESCE(o.actual_quantity, o.quantity) * (o.bid_price - b.cost_price)), 0) as total_profit
      FROM users u
      LEFT JOIN orders o ON o.stall_id = u.id AND o.status = 'pickup_completed' AND o.settlement_id IS NULL
      LEFT JOIN batches b ON o.batch_id = b.id
      LEFT JOIN pickup_orders po ON o.pickup_order_id = po.id
      WHERE u.role = 'stall' AND b.importer_id = ?
        ${periodCondition}
      GROUP BY u.id, u.name, u.credit_rating
      ORDER BY total_sales DESC
    `,
      params,
    );

    res.json(stallStats);
  } catch (err) {
    console.error("获取档口结算汇总失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

export default router;
