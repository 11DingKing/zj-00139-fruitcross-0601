import express from 'express';
import { get, run, all } from '../database.js';
import { authMiddleware, requireRole } from '../middleware/auth.js';
import { checkAndUpdateBatchStatus, calculateBatchProfit } from '../utils/batchStatus.js';

const router = express.Router();

router.get('/', authMiddleware, async (req, res) => {
  try {
    await checkAndUpdateBatchStatus();
    
    const { status, category, on_sale } = req.query;
    let sql = `
      SELECT b.*, u.name as importer_name,
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      JOIN users u ON b.importer_id = u.id
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE 1=1
    `;
    const params = [];

    if (req.user.role === 'importer') {
      sql += ' AND b.importer_id = ?';
      params.push(req.user.id);
    }

    if (status) {
      sql += ' AND b.status = ?';
      params.push(status);
    }

    if (category) {
      sql += ' AND b.category = ?';
      params.push(category);
    }

    if (on_sale === 'true') {
      sql += ' AND b.is_on_sale = 1';
    }

    if (req.user.role === 'stall') {
      sql += ' AND b.status IN (\'selling\', \'clearance\') AND b.is_on_sale = 1';
    }

    sql += ' GROUP BY b.id ORDER BY b.created_at DESC';

    const batches = await all(sql, params);
    res.json(batches);
  } catch (err) {
    console.error('获取批次列表失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/on-sale', authMiddleware, async (req, res) => {
  try {
    await checkAndUpdateBatchStatus();
    
    const batches = await all(`
      SELECT b.*, u.name as importer_name,
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      JOIN users u ON b.importer_id = u.id
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE b.status IN ('selling', 'clearance') AND b.is_on_sale = 1
      GROUP BY b.id
      ORDER BY b.status = 'clearance' DESC, b.created_at DESC
    `);
    res.json(batches);
  } catch (err) {
    console.error('获取在售批次失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/:id', authMiddleware, async (req, res) => {
  try {
    await checkAndUpdateBatchStatus();
    
    const { id } = req.params;
    
    let sql = `
      SELECT b.*, u.name as importer_name,
             COALESCE(SUM(CASE WHEN o.status = 'confirmed' THEN o.quantity ELSE 0 END), 0) as sold_quantity
      FROM batches b
      JOIN users u ON b.importer_id = u.id
      LEFT JOIN orders o ON b.id = o.batch_id
      WHERE b.id = ?
    `;
    const params = [id];

    if (req.user.role === 'importer') {
      sql += ' AND b.importer_id = ?';
      params.push(req.user.id);
    }

    sql += ' GROUP BY b.id';

    const batch = await get(sql, params);

    if (!batch) {
      return res.status(404).json({ error: '批次不存在或无权限查看' });
    }

    const profitData = await calculateBatchProfit(id);
    
    res.json({ ...batch, profitData });
  } catch (err) {
    console.error('获取批次详情失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.post('/', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    const { category, origin, arrival_date, total_quantity, shelf_life_days, remaining_shelf_life, cost_price, current_price } = req.body;

    if (!category || !origin || !arrival_date || !total_quantity || !shelf_life_days || remaining_shelf_life === undefined || !cost_price || !current_price) {
      return res.status(400).json({ error: '缺少必要信息' });
    }

    if (remaining_shelf_life > shelf_life_days) {
      return res.status(400).json({ error: '剩余保鲜期不能大于总保鲜期' });
    }

    let status = 'selling';
    let actualPrice = current_price;

    if (remaining_shelf_life <= 3) {
      status = 'clearance';
      actualPrice = Math.round(current_price * 0.8 * 100) / 100;
    } else if (remaining_shelf_life <= 0) {
      status = 'expired';
    }

    const result = await run(`
      INSERT INTO batches (importer_id, category, origin, arrival_date, total_quantity, remaining_quantity, 
                          shelf_life_days, remaining_shelf_life, cost_price, current_price, status, is_on_sale)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [req.user.id, category, origin, arrival_date, total_quantity, total_quantity,
        shelf_life_days, remaining_shelf_life, cost_price, actualPrice, status, 1]);

    const batch = await get('SELECT * FROM batches WHERE id = ?', [result.id]);
    res.status(201).json(batch);
  } catch (err) {
    console.error('创建批次失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.put('/:id/toggle-sale', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    const { id } = req.params;
    const { is_on_sale } = req.body;

    const batch = await get('SELECT * FROM batches WHERE id = ? AND importer_id = ?', [id, req.user.id]);

    if (!batch) {
      return res.status(404).json({ error: '批次不存在或无权限操作' });
    }

    await run('UPDATE batches SET is_on_sale = ? WHERE id = ?', [is_on_sale ? 1 : 0, id]);

    const updated = await get('SELECT * FROM batches WHERE id = ?', [id]);
    res.json(updated);
  } catch (err) {
    console.error('更新批次状态失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.put('/:id/price', authMiddleware, requireRole('importer'), async (req, res) => {
  try {
    const { id } = req.params;
    const { current_price } = req.body;

    if (!current_price || current_price <= 0) {
      return res.status(400).json({ error: '无效的价格' });
    }

    const batch = await get('SELECT * FROM batches WHERE id = ? AND importer_id = ?', [id, req.user.id]);

    if (!batch) {
      return res.status(404).json({ error: '批次不存在或无权限操作' });
    }

    await run('UPDATE batches SET current_price = ? WHERE id = ?', [current_price, id]);

    const updated = await get('SELECT * FROM batches WHERE id = ?', [id]);
    res.json(updated);
  } catch (err) {
    console.error('更新价格失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.post('/refresh-status', authMiddleware, async (req, res) => {
  try {
    const result = await checkAndUpdateBatchStatus();
    res.json(result);
  } catch (err) {
    console.error('刷新状态失败:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

export default router;
