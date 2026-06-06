import express from "express";
import { get, run, all } from "../database.js";
import { authMiddleware, requireRole } from "../middleware/auth.js";

const router = express.Router();

const generatePickupCode = () => {
  const date = new Date();
  const prefix = `TK${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const random = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}${random}`;
};

router.get("/orders-available", authMiddleware, requireRole("stall"), async (req, res) => {
  try {
    const orders = await all(
      `
      SELECT o.*, 
             b.category, b.origin, b.cost_price,
             i.name as importer_name, i.id as importer_id,
             u.name as stall_name
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users i ON b.importer_id = i.id
      JOIN users u ON o.stall_id = u.id
      WHERE o.stall_id = ? 
        AND o.status = 'confirmed' 
        AND o.pickup_order_id IS NULL
      ORDER BY o.created_at DESC
    `,
      [req.user.id],
    );
    res.json(orders);
  } catch (err) {
    console.error("获取可提货订单失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.get("/", authMiddleware, async (req, res) => {
  try {
    const { status } = req.query;
    let sql = `
      SELECT po.*,
             s.name as stall_name,
             i.name as importer_name,
             COUNT(pi.id) as item_count
      FROM pickup_orders po
      JOIN users s ON po.stall_id = s.id
      JOIN users i ON po.importer_id = i.id
      LEFT JOIN pickup_items pi ON po.id = pi.pickup_order_id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === "stall") {
      sql += " AND po.stall_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === "importer") {
      sql += " AND po.importer_id = ?";
      params.push(req.user.id);
    }

    if (status) {
      sql += " AND po.status = ?";
      params.push(status);
    }

    sql += " GROUP BY po.id ORDER BY po.created_at DESC";

    const pickupOrders = await all(sql, params);
    res.json(pickupOrders);
  } catch (err) {
    console.error("获取提货单列表失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.get("/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    let sql = `
      SELECT po.*,
             s.name as stall_name, s.contact as stall_contact,
             i.name as importer_name, i.contact as importer_contact
      FROM pickup_orders po
      JOIN users s ON po.stall_id = s.id
      JOIN users i ON po.importer_id = i.id
      WHERE po.id = ?
    `;
    const params = [id];

    if (req.user.role === "stall") {
      sql += " AND po.stall_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === "importer") {
      sql += " AND po.importer_id = ?";
      params.push(req.user.id);
    }

    const pickupOrder = await get(sql, params);

    if (!pickupOrder) {
      return res.status(404).json({ error: "提货单不存在或无权限查看" });
    }

    const items = await all(
      `
      SELECT pi.*,
             o.confirmed_at
      FROM pickup_items pi
      LEFT JOIN orders o ON pi.order_id = o.id
      WHERE pi.pickup_order_id = ?
      ORDER BY pi.id ASC
    `,
      [id],
    );

    res.json({ ...pickupOrder, items });
  } catch (err) {
    console.error("获取提货单详情失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.post("/", authMiddleware, requireRole("stall"), async (req, res) => {
  try {
    const { order_ids, scheduled_time, notes } = req.body;

    if (!order_ids || !Array.isArray(order_ids) || order_ids.length === 0) {
      return res.status(400).json({ error: "请选择要提货的订单" });
    }

    if (!scheduled_time) {
      return res.status(400).json({ error: "请选择预约提货时间" });
    }

    const orders = await all(
      `
      SELECT o.*,
             b.category, b.origin, b.cost_price, b.importer_id
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      WHERE o.id IN (${order_ids.map(() => "?").join(",")})
        AND o.stall_id = ?
        AND o.status = 'confirmed'
        AND o.pickup_order_id IS NULL
    `,
      [...order_ids, req.user.id],
    );

    if (orders.length !== order_ids.length) {
      return res.status(400).json({ error: "部分订单不存在或已生成提货单" });
    }

    const importerIds = [...new Set(orders.map((o) => o.importer_id))];
    if (importerIds.length > 1) {
      return res.status(400).json({ error: "一次只能预约同一个进口商的订单" });
    }

    const importerId = importerIds[0];
    const pickupCode = generatePickupCode();

    const totalQuantity = orders.reduce((sum, o) => sum + o.quantity, 0);
    const totalAmount = orders.reduce((sum, o) => sum + o.quantity * o.bid_price, 0);

    const result = await run(
      `
      INSERT INTO pickup_orders (
        stall_id, importer_id, pickup_code, scheduled_time,
        total_quantity, total_amount, notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')
    `,
      [req.user.id, importerId, pickupCode, scheduled_time, totalQuantity, totalAmount, notes],
    );

    const pickupOrderId = result.id;

    for (const order of orders) {
      const subtotal = order.quantity * order.bid_price;
      await run(
        `
        INSERT INTO pickup_items (
          pickup_order_id, order_id, batch_id, category, origin,
          ordered_quantity, unit_price, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [pickupOrderId, order.id, order.batch_id, order.category, order.origin, order.quantity, order.bid_price, subtotal],
      );

      await run(
        `UPDATE orders SET status = 'pickup_scheduled', pickup_order_id = ? WHERE id = ?`,
        [pickupOrderId, order.id],
      );
    }

    const pickupOrder = await get(
      `
      SELECT po.*,
             s.name as stall_name,
             i.name as importer_name
      FROM pickup_orders po
      JOIN users s ON po.stall_id = s.id
      JOIN users i ON po.importer_id = i.id
      WHERE po.id = ?
    `,
      [pickupOrderId],
    );

    res.status(201).json(pickupOrder);
  } catch (err) {
    console.error("创建提货单失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.put("/:id/confirm", authMiddleware, requireRole("importer"), async (req, res) => {
  try {
    const { id } = req.params;

    const pickupOrder = await get(
      `SELECT * FROM pickup_orders WHERE id = ? AND importer_id = ? AND status = 'scheduled'`,
      [id, req.user.id],
    );

    if (!pickupOrder) {
      return res.status(404).json({ error: "提货单不存在或无法确认" });
    }

    await run(
      `UPDATE pickup_orders SET status = 'confirmed' WHERE id = ?`,
      [id],
    );

    const updated = await get(
      `
      SELECT po.*,
             s.name as stall_name,
             i.name as importer_name
      FROM pickup_orders po
      JOIN users s ON po.stall_id = s.id
      JOIN users i ON po.importer_id = i.id
      WHERE po.id = ?
    `,
      [id],
    );

    res.json(updated);
  } catch (err) {
    console.error("确认提货单失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.put("/:id/complete", authMiddleware, requireRole("importer"), async (req, res) => {
  try {
    const { id } = req.params;
    const { items, actual_time, notes } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "请录入实际出库数量" });
    }

    const pickupOrder = await get(
      `SELECT * FROM pickup_orders WHERE id = ? AND importer_id = ? AND status = 'confirmed'`,
      [id, req.user.id],
    );

    if (!pickupOrder) {
      return res.status(404).json({ error: "提货单不存在或无法完成出库" });
    }

    const pickupItems = await all(
      `SELECT * FROM pickup_items WHERE pickup_order_id = ?`,
      [id],
    );

    let actualTotalAmount = 0;
    let actualTotalQuantity = 0;

    for (const item of items) {
      const pickupItem = pickupItems.find((pi) => pi.id === item.id);
      if (!pickupItem) {
        return res.status(400).json({ error: `提货项 ${item.id} 不存在` });
      }

      if (item.actual_quantity < 0) {
        return res.status(400).json({ error: "实际出库数量不能为负数" });
      }

      const actualSubtotal = item.actual_quantity * pickupItem.unit_price;
      actualTotalAmount += actualSubtotal;
      actualTotalQuantity += item.actual_quantity;

      await run(
        `
        UPDATE pickup_items 
        SET actual_quantity = ?, actual_subtotal = ?
        WHERE id = ?
      `,
        [item.actual_quantity, actualSubtotal, item.id],
      );

      await run(
        `
        UPDATE orders 
        SET actual_quantity = ?, status = 'pickup_completed'
        WHERE id = ?
      `,
        [item.actual_quantity, pickupItem.order_id],
      );

      const batch = await get(
        `SELECT remaining_quantity FROM batches WHERE id = ?`,
        [pickupItem.batch_id],
      );

      if (batch) {
        const newRemaining = Math.max(0, batch.remaining_quantity - item.actual_quantity);
        await run(
          `UPDATE batches SET remaining_quantity = ? WHERE id = ?`,
          [newRemaining, pickupItem.batch_id],
        );
      }
    }

    await run(
      `
      UPDATE pickup_orders 
      SET status = 'completed', actual_time = ?, actual_amount = ?, 
          total_quantity = ?, notes = COALESCE(?, notes)
      WHERE id = ?
    `,
      [actual_time || new Date().toISOString(), actualTotalAmount, actualTotalQuantity, notes, id],
    );

    const updated = await get(
      `
      SELECT po.*,
             s.name as stall_name,
             i.name as importer_name
      FROM pickup_orders po
      JOIN users s ON po.stall_id = s.id
      JOIN users i ON po.importer_id = i.id
      WHERE po.id = ?
    `,
      [id],
    );

    const itemsWithDetails = await all(
      `
      SELECT pi.*,
             o.confirmed_at
      FROM pickup_items pi
      LEFT JOIN orders o ON pi.order_id = o.id
      WHERE pi.pickup_order_id = ?
      ORDER BY pi.id ASC
    `,
      [id],
    );

    res.json({ ...updated, items: itemsWithDetails });
  } catch (err) {
    console.error("完成提货出库失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.put("/:id/cancel", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;

    let sql = `SELECT * FROM pickup_orders WHERE id = ? AND status IN ('scheduled', 'confirmed')`;
    const params = [id];

    if (req.user.role === "stall") {
      sql += " AND stall_id = ?";
      params.push(req.user.id);
    } else if (req.user.role === "importer") {
      sql += " AND importer_id = ?";
      params.push(req.user.id);
    }

    const pickupOrder = await get(sql, params);

    if (!pickupOrder) {
      return res.status(404).json({ error: "提货单不存在或无法取消" });
    }

    await run(
      `UPDATE pickup_orders SET status = 'cancelled' WHERE id = ?`,
      [id],
    );

    await run(
      `
      UPDATE orders 
      SET status = 'confirmed', pickup_order_id = NULL 
      WHERE pickup_order_id = ?
    `,
      [id],
    );

    res.json({ message: "提货单已取消" });
  } catch (err) {
    console.error("取消提货单失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

router.get("/stall/payable", authMiddleware, requireRole("stall"), async (req, res) => {
  try {
    const orders = await all(
      `
      SELECT o.*,
             b.category, b.origin, b.cost_price,
             po.pickup_code, po.actual_time as pickup_time,
             i.name as importer_name
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users i ON b.importer_id = i.id
      LEFT JOIN pickup_orders po ON o.pickup_order_id = po.id
      WHERE o.stall_id = ? 
        AND o.status = 'pickup_completed'
        AND o.settlement_id IS NULL
      ORDER BY po.actual_time DESC
    `,
      [req.user.id],
    );

    const result = orders.map((o) => ({
      ...o,
      payable_amount: (o.actual_quantity || o.quantity) * o.bid_price,
      cost_amount: (o.actual_quantity || o.quantity) * o.cost_price,
    }));

    const totalPayable = result.reduce((sum, o) => sum + o.payable_amount, 0);

    res.json({
      orders: result,
      total_payable: totalPayable,
      order_count: result.length,
    });
  } catch (err) {
    console.error("获取应结金额失败:", err);
    res.status(500).json({ error: "服务器内部错误" });
  }
});

export default router;
