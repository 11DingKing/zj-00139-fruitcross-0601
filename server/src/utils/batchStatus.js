import { run, all, get } from '../database.js';

export const checkAndUpdateBatchStatus = async () => {
  try {
    const batches = await all(`
      SELECT b.*, 
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE b.status IN ('selling', 'clearance')
      GROUP BY b.id
    `);

    for (const batch of batches) {
      const soldQty = batch.sold_quantity || 0;
      const actualRemaining = batch.total_quantity - soldQty;
      const originalRemaining = batch.remaining_quantity;
      
      if (actualRemaining !== originalRemaining) {
        await run(`UPDATE batches SET remaining_quantity = ? WHERE id = ?`,
          [actualRemaining, batch.id]);
      }

      let newStatus = batch.status;
      let newPrice = batch.current_price;

      if (actualRemaining <= 0) {
        newStatus = 'sold_out';
      } else if (batch.remaining_shelf_life <= 0) {
        newStatus = 'expired';
        await run(`
          INSERT OR IGNORE INTO losses (batch_id, quantity, reason, loss_amount)
          VALUES (?, ?, '过期损耗', ?)
        `, [batch.id, actualRemaining, actualRemaining * batch.cost_price]);
      } else if (batch.remaining_shelf_life <= 3 && batch.status !== 'clearance') {
        newStatus = 'clearance';
        newPrice = Math.round(batch.current_price * 0.8 * 100) / 100;
      }

      if (newStatus !== batch.status || newPrice !== batch.current_price) {
        await run(`UPDATE batches SET status = ?, current_price = ? WHERE id = ?`,
          [newStatus, newPrice, batch.id]);
      }
    }

    return { updated: batches.length };
  } catch (err) {
    console.error('更新批次状态失败:', err);
    throw err;
  }
};

export const calculateBatchProfit = async (batchId) => {
  const batch = await get('SELECT * FROM batches WHERE id = ?', [batchId]);
  if (!batch) return null;

  const transactions = await all(`
    SELECT t.*, u.name as stall_name
    FROM transactions t
    JOIN users u ON t.order_id IN (SELECT id FROM orders WHERE stall_id = u.id)
    WHERE t.batch_id = ?
  `, [batchId]);

  const losses = await all('SELECT * FROM losses WHERE batch_id = ?', [batchId]);

  const totalSold = transactions.reduce((sum, t) => sum + t.quantity, 0);
  const totalRevenue = transactions.reduce((sum, t) => sum + t.sell_price * t.quantity, 0);
  const totalCost = transactions.reduce((sum, t) => sum + t.cost_price * t.quantity, 0);
  const totalProfit = transactions.reduce((sum, t) => sum + t.profit, 0);
  const totalLossQty = losses.reduce((sum, l) => sum + l.quantity, 0);
  const totalLossAmount = losses.reduce((sum, l) => sum + l.loss_amount, 0);

  const lossRate = batch.total_quantity > 0 
    ? (totalLossQty / batch.total_quantity * 100).toFixed(2) 
    : '0.00';

  const turnoverRate = batch.total_quantity > 0
    ? (totalSold / batch.total_quantity * 100).toFixed(2)
    : '0.00';

  return {
    batch,
    totalSold,
    totalRevenue,
    totalCost,
    totalProfit,
    totalLossQty,
    totalLossAmount,
    lossRate,
    turnoverRate,
    transactions,
    losses
  };
};
