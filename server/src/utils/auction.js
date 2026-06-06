import { run, get, all } from "../database.js";
import {
  calculateAuctionScore,
  applyOrderCompletionBonus,
} from "./creditScore.js";
import { checkAndUpdateBatchStatus } from "./batchStatus.js";

export const checkAndUpdateAuctionStatus = async () => {
  const now = new Date();

  const batches = await all(`
    SELECT * FROM batches 
    WHERE is_auction_mode = 1 AND auction_status IN ('active', 'ended')
  `);

  const updates = [];

  for (const batch of batches) {
    const startTime = batch.auction_start_time
      ? new Date(batch.auction_start_time)
      : null;
    const endTime = batch.auction_end_time
      ? new Date(batch.auction_end_time)
      : null;

    let newStatus = batch.auction_status;

    if (batch.auction_status === "active" && endTime && now >= endTime) {
      newStatus = "ended";
    }

    if (newStatus !== batch.auction_status) {
      await run("UPDATE batches SET auction_status = ? WHERE id = ?", [
        newStatus,
        batch.id,
      ]);
      updates.push({
        batchId: batch.id,
        oldStatus: batch.auction_status,
        newStatus,
      });
    }
  }

  return { updated: updates.length, details: updates };
};

export const startAuction = async (
  batchId,
  importerId,
  durationMinutes,
  minBidPrice = null,
) => {
  const batch = await get(
    "SELECT * FROM batches WHERE id = ? AND importer_id = ?",
    [batchId, importerId],
  );

  if (!batch) throw new Error("批次不存在或无权限");
  if (batch.is_auction_mode === 1 && batch.auction_status === "active") {
    throw new Error("该批次已在拍卖中");
  }
  if (batch.status !== "selling" && batch.status !== "clearance") {
    throw new Error("只能对在售批次开启拍卖");
  }

  const startTime = new Date();
  const endTime = new Date(startTime.getTime() + durationMinutes * 60000);
  const actualMinBid =
    minBidPrice || Math.round(batch.current_price * 0.9 * 100) / 100;

  await run(
    `UPDATE batches SET 
      is_auction_mode = 1, 
      auction_start_time = ?, 
      auction_end_time = ?, 
      auction_status = 'active',
      min_bid_price = ?
     WHERE id = ?`,
    [startTime.toISOString(), endTime.toISOString(), actualMinBid, batchId],
  );

  await run(
    `UPDATE orders SET status = 'bidding' 
     WHERE batch_id = ? AND status = 'pending' AND is_auction_bid = 0`,
    [batchId],
  );

  return await get("SELECT * FROM batches WHERE id = ?", [batchId]);
};

export const endAuction = async (batchId, importerId) => {
  const batch = await get(
    "SELECT * FROM batches WHERE id = ? AND importer_id = ?",
    [batchId, importerId],
  );

  if (!batch) throw new Error("批次不存在或无权限");
  if (batch.auction_status !== "active") throw new Error("拍卖未进行中");

  await run(
    `UPDATE batches SET 
      auction_end_time = ?, 
      auction_status = 'ended'
     WHERE id = ?`,
    [new Date().toISOString(), batchId],
  );

  return await getAuctionQueue(batchId, importerId);
};

export const placeBid = async (batchId, stallId, quantity, bidPrice) => {
  await checkAndUpdateAuctionStatus();

  const batch = await get(
    `SELECT b.*, 
            COALESCE(SUM(CASE WHEN o.status IN ('bidding', 'won') THEN o.quantity ELSE 0 END), 0) as reserved_quantity
     FROM batches b
     LEFT JOIN orders o ON b.id = o.batch_id
     WHERE b.id = ? AND b.is_auction_mode = 1 AND b.auction_status = 'active'
     GROUP BY b.id`,
    [batchId],
  );

  if (!batch) throw new Error("拍卖不存在或已结束");
  if (bidPrice < batch.min_bid_price) {
    throw new Error(`出价不能低于起拍价 ¥${batch.min_bid_price}`);
  }

  const available = batch.total_quantity - (batch.reserved_quantity || 0);
  if (quantity > available) {
    throw new Error(`可拍数量不足，剩余可拍 ${available} 箱`);
  }

  const user = await get("SELECT credit_rating FROM users WHERE id = ?", [
    stallId,
  ]);
  if (!user) throw new Error("用户不存在");

  const auctionScore = calculateAuctionScore(
    bidPrice,
    batch.min_bid_price,
    user.credit_rating,
  );

  const result = await run(
    `INSERT INTO orders (batch_id, stall_id, quantity, bid_price, status, is_auction_bid, auction_score)
     VALUES (?, ?, ?, ?, 'bidding', 1, ?)`,
    [batchId, stallId, quantity, bidPrice, auctionScore],
  );

  await recalculateAuctionRanks(batchId);

  return await getOrderWithDetails(result.id);
};

const recalculateAuctionRanks = async (batchId) => {
  const bids = await all(
    `SELECT o.*, u.credit_rating
     FROM orders o
     JOIN users u ON o.stall_id = u.id
     WHERE o.batch_id = ? AND o.status IN ('bidding', 'won', 'lost')
     ORDER BY o.auction_score DESC, o.created_at ASC`,
    [batchId],
  );

  for (let i = 0; i < bids.length; i++) {
    await run("UPDATE orders SET auction_rank = ? WHERE id = ?", [
      i + 1,
      bids[i].id,
    ]);
  }

  return bids.length;
};

export const getAuctionQueue = async (batchId, importerId) => {
  const batch = await get(
    "SELECT * FROM batches WHERE id = ? AND importer_id = ?",
    [batchId, importerId],
  );

  if (!batch) throw new Error("批次不存在或无权限");

  const queue = await all(
    `SELECT o.*, 
            u.name as stall_name, 
            u.credit_rating,
            u.contact,
            (o.bid_price * o.quantity) as total_amount
     FROM orders o
     JOIN users u ON o.stall_id = u.id
     WHERE o.batch_id = ? AND o.status IN ('bidding', 'won', 'lost')
     ORDER BY o.auction_rank ASC, o.created_at ASC`,
    [batchId],
  );

  const totalBidQuantity = queue.reduce((sum, o) => sum + o.quantity, 0);
  const totalBidAmount = queue.reduce((sum, o) => sum + o.total_amount, 0);
  const uniqueStalls = new Set(queue.map((o) => o.stall_id)).size;

  return {
    batch,
    queue,
    stats: {
      totalBids: queue.length,
      totalBidQuantity,
      totalBidAmount,
      uniqueStalls,
      highestBid:
        queue.length > 0 ? Math.max(...queue.map((o) => o.bid_price)) : 0,
      avgBid: queue.length > 0 ? totalBidAmount / totalBidQuantity : 0,
      heatScore: calculateHeatScore(queue, batch),
    },
  };
};

const calculateHeatScore = (queue, batch) => {
  if (queue.length === 0) return 0;

  const bidCountScore = Math.min(queue.length * 10, 40);
  const stallCountScore = Math.min(
    new Set(queue.map((o) => o.stall_id)).size * 8,
    30,
  );
  const pricePremiumScore = Math.max(
    0,
    ((Math.max(...queue.map((o) => o.bid_price)) - batch.min_bid_price) /
      batch.min_bid_price) *
      100,
  );
  const quantityDemandScore = Math.min(
    (queue.reduce((s, o) => s + o.quantity, 0) / batch.total_quantity) * 30,
    30,
  );

  return Math.min(
    100,
    Math.round(
      bidCountScore + stallCountScore + pricePremiumScore + quantityDemandScore,
    ),
  );
};

export const settleAuction = async (
  batchId,
  importerId,
  autoSettle = false,
) => {
  const auctionData = await getAuctionQueue(batchId, importerId);

  if (auctionData.batch.auction_status !== "ended" && !autoSettle) {
    throw new Error("拍卖未结束，无法结算");
  }

  const confirmedQtyResult = await get(
    `SELECT COALESCE(SUM(CASE WHEN status = 'confirmed' THEN quantity ELSE 0 END), 0) as total
     FROM orders WHERE batch_id = ?`,
    [batchId],
  );
  const confirmedQty = confirmedQtyResult.total || 0;
  let remainingStock = auctionData.batch.total_quantity - confirmedQty;
  if (remainingStock < 0) remainingStock = 0;

  const results = [];

  for (const bid of auctionData.queue) {
    if (bid.status !== "bidding") continue;

    if (remainingStock >= bid.quantity) {
      const updateResult = await run(
        `UPDATE orders SET status = 'won' WHERE id = ? AND status = 'bidding'`,
        [bid.id],
      );
      if (updateResult.changes > 0) {
        remainingStock -= bid.quantity;
        results.push({
          orderId: bid.id,
          stallName: bid.stall_name,
          status: "won",
          quantity: bid.quantity,
        });
      }
    } else if (remainingStock > 0) {
      const updateResult = await run(
        `UPDATE orders SET quantity = ?, status = 'won' WHERE id = ? AND status = 'bidding'`,
        [remainingStock, bid.id],
      );
      if (updateResult.changes > 0) {
        results.push({
          orderId: bid.id,
          stallName: bid.stall_name,
          status: "partial",
          originalQuantity: bid.quantity,
          fulfilledQuantity: remainingStock,
        });
        remainingStock = 0;
      }
    } else {
      await run(
        `UPDATE orders SET status = 'lost', rejection_reason = '未竞得' WHERE id = ? AND status = 'bidding'`,
        [bid.id],
      );
      await run(`DELETE FROM transactions WHERE order_id = ?`, [bid.id]);
      results.push({
        orderId: bid.id,
        stallName: bid.stall_name,
        status: "lost",
      });
    }
  }

  await run(
    'UPDATE batches SET auction_status = "settled", remaining_quantity = ? WHERE id = ?',
    [remainingStock, batchId],
  );

  await checkAndUpdateBatchStatus();

  return {
    success: true,
    totalWon: results.filter(
      (r) => r.status === "won" || r.status === "partial",
    ).length,
    totalLost: results.filter((r) => r.status === "lost").length,
    remainingStock,
    results,
  };
};

export const confirmAuctionOrder = async (orderId, importerId) => {
  const order = await get(
    `SELECT o.*, b.*, u.credit_rating
     FROM orders o
     JOIN batches b ON o.batch_id = b.id
     JOIN users u ON o.stall_id = u.id
     WHERE o.id = ? AND b.importer_id = ? AND o.status = 'won'`,
    [orderId, importerId],
  );

  if (!order) throw new Error("订单不存在或无法确认");

  await checkAndUpdateBatchStatus();

  const profit = (order.bid_price - order.cost_price) * order.quantity;

  const updateResult = await run(
    `UPDATE orders 
     SET status = 'confirmed', confirmed_at = CURRENT_TIMESTAMP 
     WHERE id = ? AND status = 'won'
     AND (
       SELECT COALESCE(SUM(CASE WHEN status = 'confirmed' THEN quantity ELSE 0 END), 0)
       FROM orders WHERE batch_id = ?
     ) + ? <= (
       SELECT total_quantity FROM batches WHERE id = ?
     )`,
    [orderId, order.batch_id, order.quantity, order.batch_id],
  );

  if (updateResult.changes === 0) {
    const soldQty = await get(
      `SELECT COALESCE(SUM(CASE WHEN status = 'confirmed' THEN quantity ELSE 0 END), 0) as total
       FROM orders WHERE batch_id = ?`,
      [order.batch_id],
    );
    const available = order.total_quantity - (soldQty.total || 0);
    await run(
      `UPDATE orders SET status = 'lost', rejection_reason = ? WHERE id = ?`,
      ["库存不足", orderId],
    );
    await run(`DELETE FROM transactions WHERE order_id = ?`, [orderId]);
    throw new Error(`库存不足，当前可售数量为 ${available} 箱`);
  }

  await run(
    `INSERT INTO transactions (batch_id, order_id, cost_price, sell_price, quantity, profit)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      order.batch_id,
      orderId,
      order.cost_price,
      order.bid_price,
      order.quantity,
      profit,
    ],
  );

  await applyOrderCompletionBonus(orderId);
  await checkAndUpdateBatchStatus();

  return await getOrderWithDetails(orderId);
};

const getOrderWithDetails = async (orderId) => {
  return await get(
    `SELECT o.*, 
            b.category, b.origin, b.current_price as batch_price, b.cost_price,
            u.name as stall_name, u.credit_rating,
            i.name as importer_name
     FROM orders o
     JOIN batches b ON o.batch_id = b.id
     JOIN users u ON o.stall_id = u.id
     JOIN users i ON b.importer_id = i.id
     WHERE o.id = ?`,
    [orderId],
  );
};

export const getAuctionBatches = async (role, userId) => {
  await checkAndUpdateAuctionStatus();

  let sql = `
    SELECT b.*, u.name as importer_name,
           COALESCE(SUM(CASE WHEN o.status IN ('bidding', 'won') THEN o.quantity ELSE 0 END), 0) as reserved_quantity,
           COUNT(DISTINCT o.stall_id) as bidder_count,
           COUNT(o.id) as bid_count,
           COALESCE(MAX(o.bid_price), 0) as current_highest_bid
    FROM batches b
    JOIN users u ON b.importer_id = u.id
    LEFT JOIN orders o ON b.id = o.batch_id AND o.is_auction_bid = 1
    WHERE b.is_auction_mode = 1
  `;

  const params = [];

  if (role === "importer") {
    sql += " AND b.importer_id = ?";
    params.push(userId);
  }

  if (role === "stall") {
    sql +=
      " AND b.auction_status IN ('active', 'ended') AND b.status IN ('selling', 'clearance')";
  }

  sql +=
    ' GROUP BY b.id ORDER BY b.auction_status = "active" DESC, b.created_at DESC';

  return await all(sql, params);
};

export const getStallAuctionBids = async (stallId) => {
  await checkAndUpdateAuctionStatus();

  return await all(
    `SELECT o.*, b.category, b.origin, b.auction_status, b.auction_end_time,
            u.name as importer_name, b.min_bid_price
     FROM orders o
     JOIN batches b ON o.batch_id = b.id
     JOIN users u ON b.importer_id = u.id
     WHERE o.stall_id = ? AND o.is_auction_bid = 1
     ORDER BY o.created_at DESC`,
    [stallId],
  );
};
