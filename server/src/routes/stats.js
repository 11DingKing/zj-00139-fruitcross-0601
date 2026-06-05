import express from 'express';
import { all, get } from '../database.js';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { checkAndUpdateBatchStatus } from '../utils/batchStatus.js';

const router = express.Router();

router.get('/overview', authMiddleware, async (req, res) => {
  try {
    await checkAndUpdateBatchStatus();

    let importerCondition = '';
    let params = [];

    if (req.user.role === 'importer') {
      importerCondition = 'WHERE b.importer_id = ?';
      params.push(req.user.id);
    } else if (req.user.role === 'stall') {
      importerCondition = 'WHERE 1=1';
    }

    const totalBatches = await get(`
      SELECT COUNT(*) as count FROM batches b ${importerCondition}
    `, params);

    const onSaleBatches = await get(`
      SELECT COUNT(*) as count FROM batches b 
      ${importerCondition ? importerCondition + ' AND' : 'WHERE'} 
      b.status IN ('selling', 'clearance') AND b.is_on_sale = 1
    `, params);

    const totalQuantity = await get(`
      SELECT COALESCE(SUM(total_quantity), 0) as total FROM batches b ${importerCondition}
    `, params);

    const totalSold = await get(`
      SELECT COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as total
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id
      ${importerCondition}
    `, params);

    const totalRevenue = await get(`
      SELECT COALESCE(SUM(t.sell_price * t.quantity), 0) as total
      FROM transactions t
      JOIN batches b ON t.batch_id = b.id
      ${importerCondition}
    `, params);

    const totalProfit = await get(`
      SELECT COALESCE(SUM(t.profit), 0) as total
      FROM transactions t
      JOIN batches b ON t.batch_id = b.id
      ${importerCondition}
    `, params);

    const pendingOrders = await get(`
      SELECT COUNT(*) as count FROM orders o
      JOIN batches b ON o.batch_id = b.id
      WHERE o.status = 'pending'
      ${req.user.role === 'importer' ? ' AND b.importer_id = ?' : ''}
      ${req.user.role === 'stall' ? ' AND o.stall_id = ?' : ''}
    `, req.user.role === 'importer' ? [req.user.id] : req.user.role === 'stall' ? [req.user.id] : []);

    const clearanceBatches = await get(`
      SELECT COUNT(*) as count FROM batches b
      ${importerCondition ? importerCondition + ' AND' : 'WHERE'}
      b.status = 'clearance' AND b.is_on_sale = 1
    `, params);

    const expiredBatches = await get(`
      SELECT COUNT(*) as count FROM batches b
      ${importerCondition ? importerCondition + ' AND' : 'WHERE'}
      b.status = 'expired'
    `, params);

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
      turnoverRate: totalQuantity.total > 0 ? ((totalSold.total / totalQuantity.total) * 100).toFixed(2) : '0.00'
    });
  } catch (err) {
    console.error('获取概览数据失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/categories', authMiddleware, async (req, res) => {
  try {
    await checkAndUpdateBatchStatus();

    let importerCondition = '';
    let params = [];

    if (req.user.role === 'importer') {
      importerCondition = 'WHERE b.importer_id = ?';
      params.push(req.user.id);
    }

    const categoryStats = await all(`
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
    `, params);

    const result = categoryStats.map(s => ({
      ...s,
      turnoverRate: s.total_quantity > 0 ? ((s.sold_quantity / s.total_quantity) * 100).toFixed(2) : '0.00',
      lossRate: s.total_quantity > 0 ? ((s.total_loss / (s.total_quantity * 100)) * 100).toFixed(2) : '0.00'
    }));

    res.json(result);
  } catch (err) {
    console.error('获取品类统计失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/batches/profit', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    const profitRanking = await all(`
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
    `, [req.user.id]);

    const result = profitRanking.map(s => ({
      ...s,
      netProfit: s.total_profit - s.total_loss,
      turnoverRate: s.total_quantity > 0 ? ((s.sold_quantity / s.total_quantity) * 100).toFixed(2) : '0.00'
    }));

    res.json(result);
  } catch (err) {
    console.error('获取毛利排行失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/batches/loss', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    const lossRanking = await all(`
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
    `, [req.user.id]);

    const result = lossRanking.map(s => ({
      ...s,
      lossRate: s.total_quantity > 0 ? ((s.loss_quantity / s.total_quantity) * 100).toFixed(2) : '0.00'
    }));

    res.json(result);
  } catch (err) {
    console.error('获取损耗统计失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/dashboard/importer', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    await checkAndUpdateBatchStatus();

    const recentBatches = await all(`
      SELECT b.*, 
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE b.importer_id = ?
      GROUP BY b.id
      ORDER BY b.created_at DESC
      LIMIT 5
    `, [req.user.id]);

    const pendingOrders = await all(`
      SELECT o.*, b.category, b.origin, u.name as stall_name, u.credit_rating
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON o.stall_id = u.id
      WHERE o.status = 'pending' AND b.importer_id = ?
      ORDER BY o.created_at DESC
      LIMIT 10
    `, [req.user.id]);

    const clearanceAlert = await all(`
      SELECT b.*, 
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE b.importer_id = ? AND b.status = 'clearance' AND b.is_on_sale = 1
      GROUP BY b.id
      ORDER BY b.remaining_shelf_life ASC
    `, [req.user.id]);

    res.json({
      recentBatches,
      pendingOrders,
      clearanceAlert
    });
  } catch (err) {
    console.error('获取进口商看板数据失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/dashboard/stall', authMiddleware, requireRole('stall'), async (req, res) => {
  try {
    await checkAndUpdateBatchStatus();

    const onSaleBatches = await all(`
      SELECT b.*, u.name as importer_name,
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      JOIN users u ON b.importer_id = u.id
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE b.status IN ('selling', 'clearance') AND b.is_on_sale = 1
      GROUP BY b.id
      ORDER BY b.status = 'clearance' DESC, b.created_at DESC
      LIMIT 10
    `);

    const myOrders = await all(`
      SELECT o.*, b.category, b.origin, u.name as importer_name
      FROM orders o
      JOIN batches b ON o.batch_id = b.id
      JOIN users u ON b.importer_id = u.id
      WHERE o.stall_id = ?
      ORDER BY o.created_at DESC
      LIMIT 10
    `, [req.user.id]);

    res.json({
      onSaleBatches,
      myOrders
    });
  } catch (err) {
    console.error('获取档口看板数据失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

export default router;
