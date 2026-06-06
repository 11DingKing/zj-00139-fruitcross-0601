import express from "express";
import { get, run, all } from "../database.js";
import { authMiddleware, requireRole } from "../middleware/auth.js";
import { checkAndUpdateBatchStatus } from "../utils/batchStatus.js";

const router = express.Router();

router.get("/", authMiddleware, async (req, res) => {
  try {
    const { status, batch_id } = req.query;
    let sql = `
      SELECT o.*, 
             b.category, b.origin, b.current_price as batch_price,
             u.name as stall_name, u.credit_rating,
             i.name as importer_name
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON o.stall_id = u.id
      JOIN users i ON b.importer_id = i.id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === "stall") {
      sql += " AND o.stall_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === "importer") {
      sql += " AND b.importer_id = ?";
      params.push(req.user.id);
    }

    if (status) {
      sql += " AND o.status = ?";
      params.push(status);
    }

    if (batch_id) {
      sql += " AND o.batch_id = ?";
      params.push(batch_id);
    }

    sql += " ORDER BY o.created_at DESC";

    const orders = await all(sql, params);
    res.json(orders);
  } catch (err) {
    console.error("获取订单列表失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.get("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;

    let sql = `
      SELECT o.*, 
             b.category, b.origin, b.current_price as batch_price, b.cost_price,
             u.name as stall_name, u.credit_rating,
             i.name as importer_name
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON o.stall_id = u.id
      JOIN users i ON b.importer_id = i.id
      WHERE o.id = ?
    `;
    const params = [id];

    if (req.user.role === "stall") {
      sql += " AND o.stall_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === "importer") {
      sql += " AND b.importer_id = ?";
      params.push(req.user.id);
    }

    const order = await get(sql, params);

    if (!order) {
      return res.status(404).json({ error: "订单不存在或无权限查看" });
    }

    res.json(order);
  } catch (err) {
    console.error("获取订单详情失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.post("/", authMiddleware, requireRole("stall"), async (req, res) => {
  try {
    const { batch_id, quantity, bid_price } = req.body;

    if (!batch_id || !quantity || !bid_price) {
      return res.status(400).json({ error: "缺少必要信息" });
    }

    if (quantity <= 0 || bid_price <= 0) {
      return res.status(400).json({ error: "数量和出价必须大于0" });
    }

    await checkAndUpdateBatchStatus();

    const batch = await get(
      `
      SELECT b.*, 
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE b.id = ? AND b.is_on_sale = 1 AND b.status IN ('selling', 'clearance')
      GROUP BY b.id
    `,
      [batch_id],
    );

    if (!batch) {
      return res.status(404).json({ error: "批次不存在或已下架" });
    }

    const available = batch.total_quantity - batch.sold_quantity;

    if (available <= 0) {
      return res.status(400).json({ error: "该批次已售罄", available: 0 });
    }

    if (quantity > available) {
      return res
        .status(400)
        .json({ error: `库存不足，当前可售数量为 ${available} 箱`, available });
    }

    const result = await run(
      `
      INSERT INTO orders (batch_id, stall_id, quantity, bid_price, status)
      VALUES (?, ?, ?, ?, 'pending')
    `,
      [batch_id, req.user.id, quantity, bid_price],
    );

    const order = await get(
      `
      SELECT o.*, 
             b.category, b.origin, b.current_price as batch_price,
             u.name as stall_name, u.credit_rating,
             i.name as importer_name
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON o.stall_id = u.id
      JOIN users i ON b.importer_id = i.id
      WHERE o.id = ?
    `,
      [result.id],
    );

    res.status(201).json(order);
  } catch (err) {
    console.error("创建订单失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.put(
  "/:id/confirm",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      const { id } = req.params;

      const order = await get(
        `
      SELECT o.*, b.*, u.credit_rating
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON o.stall_id = u.id
      WHERE o.id = ? AND b.importer_id = ? AND o.status = 'pending'
    `,
        [id, req.user.id],
      );

      if (!order) {
        return res.status(404).json({ error: "订单不存在或无法确认" });
      }

      await checkAndUpdateBatchStatus();

      const profit = (order.bid_price - order.cost_price) * order.quantity;

      const updateResult = await run(
        `
      UPDATE orders 
      SET status = 'confirmed', confirmed_at = CURRENT_TIMESTAMP 
      WHERE id = ? AND status = 'pending'
      AND (
        SELECT COALESCE(SUM(CASE WHEN status = 'confirmed' THEN quantity ELSE 0 END), 0)
        FROM orders WHERE batch_id = ?
      ) + ? <= (
        SELECT total_quantity FROM batches WHERE id = ?
      )
    `,
        [id, order.batch_id, order.quantity, order.batch_id],
      );

      if (updateResult.changes === 0) {
        const soldQty = await get(
          `
        SELECT COALESCE(SUM(CASE WHEN status = 'confirmed' THEN quantity ELSE 0 END), 0) as total
        FROM orders WHERE batch_id = ?
      `,
          [order.batch_id],
        );
        const available = order.total_quantity - (soldQty.total || 0);
        await run(
          `UPDATE orders SET status = 'rejected', rejection_reason = ? WHERE id = ?`,
          ["库存不足", id],
        );
        await run(`DELETE FROM transactions WHERE order_id = ?`, [id]);
        return res
          .status(400)
          .json({ error: `库存不足，当前可售数量为 ${available} 箱` });
      }

      await run(
        `
      INSERT INTO transactions (batch_id, order_id, cost_price, sell_price, quantity, profit)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
        [
          order.batch_id,
          id,
          order.cost_price,
          order.bid_price,
          order.quantity,
          profit,
        ],
      );

      await checkAndUpdateBatchStatus();

      const updated = await get(
        `
      SELECT o.*, 
             b.category, b.origin, b.current_price as batch_price,
             u.name as stall_name, u.credit_rating,
             i.name as importer_name
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON o.stall_id = u.id
      JOIN users i ON b.importer_id = i.id
      WHERE o.id = ?
    `,
        [id],
      );

      res.json(updated);
    } catch (err) {
      console.error("确认订单失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.put(
  "/:id/reject",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { rejection_reason } = req.body;

      const result = await run(
        `
      UPDATE orders 
      SET status = 'rejected', rejection_reason = ?
      WHERE id = ? AND status = 'pending'
      AND batch_id IN (SELECT id FROM batches WHERE importer_id = ?)
    `,
        [rejection_reason || "价格未达标", id, req.user.id],
      );

      if (result.changes === 0) {
        return res.status(404).json({ error: "订单不存在或无法拒绝" });
      }

      await run(`DELETE FROM transactions WHERE order_id = ?`, [id]);

      const updated = await get(
        `
      SELECT o.*, 
             b.category, b.origin, b.current_price as batch_price,
             u.name as stall_name, u.credit_rating,
             i.name as importer_name
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON o.stall_id = u.id
      JOIN users i ON b.importer_id = i.id
      WHERE o.id = ?
    `,
        [id],
      );

      res.json(updated);
    } catch (err) {
      console.error("拒绝订单失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.put(
  "/:id/deliver",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      const { id } = req.params;

      const result = await run(
        `
      UPDATE orders 
      SET status = 'delivered'
      WHERE id = ? AND status = 'confirmed'
      AND batch_id IN (SELECT id FROM batches WHERE importer_id = ?)
    `,
        [id, req.user.id],
      );

      if (result.changes === 0) {
        return res.status(404).json({ error: "订单不存在或无法标记发货" });
      }

      const updated = await get(
        `
      SELECT o.*, 
             b.category, b.origin, b.current_price as batch_price,
             u.name as stall_name, u.credit_rating,
             i.name as importer_name
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON o.stall_id = u.id
      JOIN users i ON b.importer_id = i.id
      WHERE o.id = ?
    `,
        [id],
      );

      res.json(updated);
    } catch (err) {
      console.error("标记发货失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

router.get(
  "/importer/stalls",
  authMiddleware,
  requireRole("importer"),
  async (req, res) => {
    try {
      const stalls = await all(
        `
      SELECT DISTINCT u.*,
             COUNT(o.id) as total_orders,
             COALESCE(SUM(CASE WHEN o.status = 'pickup_completed' AND o.settlement_id IS NULL THEN COALESCE(o.actual_quantity, o.quantity) * o.bid_price ELSE 0 END), 0) as unsettled_amount
      FROM users u
      LEFT JOIN orders o ON o.stall_id = u.id
      LEFT JOIN batches b ON o.batch_id = b.id
      WHERE u.role = 'stall' AND b.importer_id = ?
      GROUP BY u.id, u.name, u.contact, u.credit_rating
      ORDER BY unsettled_amount DESC
    `,
        [req.user.id],
      );
      res.json(stalls);
    } catch (err) {
      console.error("获取档口列表失败:", err);
      res.status(500).json({ error: "服务器内部错误" });
    }
  },
);

export default router;
