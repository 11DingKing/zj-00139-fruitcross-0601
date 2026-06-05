import { run, get, all } from '../database.js';

export const calculateAuctionScore = (bidPrice, minBidPrice, creditRating) => {
  const priceScore = ((bidPrice - minBidPrice) / minBidPrice) * 100;
  const creditScore = (creditRating / 100) * 50;
  return priceScore + creditScore;
};

export const updateCreditRating = async (userId, changeAmount, reason, orderId = null) => {
  const user = await get('SELECT credit_rating FROM users WHERE id = ?', [userId]);
  if (!user) throw new Error('用户不存在');

  const newRating = Math.max(0, Math.min(100, user.credit_rating + changeAmount));

  await run('UPDATE users SET credit_rating = ? WHERE id = ?', [newRating, userId]);

  await run(
    'INSERT INTO credit_records (user_id, order_id, change_amount, reason, new_rating) VALUES (?, ?, ?, ?, ?)',
    [userId, orderId, changeAmount, reason, newRating]
  );

  return { oldRating: user.credit_rating, newRating, changeAmount };
};

export const getCreditHistory = async (userId) => {
  return await all(
    `SELECT cr.*, 
            o.batch_id, b.category,
            CASE 
              WHEN cr.change_amount > 0 THEN '+' || cr.change_amount
              ELSE cr.change_amount
            END as change_display
     FROM credit_records cr
     LEFT JOIN orders o ON cr.order_id = o.id
     LEFT JOIN batches b ON o.batch_id = b.id
     WHERE cr.user_id = ?
     ORDER BY cr.created_at DESC
     LIMIT 50`,
    [userId]
  );
};

export const getCreditStats = async (userId) => {
  const user = await get('SELECT credit_rating FROM users WHERE id = ?', [userId]);
  if (!user) throw new Error('用户不存在');

  const records = await getCreditHistory(userId);
  
  const last30Days = records.filter(r => {
    const date = new Date(r.created_at);
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    return date >= thirtyDaysAgo;
  });

  const totalChange = last30Days.reduce((sum, r) => sum + r.change_amount, 0);

  return {
    currentRating: user.credit_rating,
    recentChange: totalChange,
    historyCount: records.length,
    level: getCreditLevel(user.credit_rating)
  };
};

const getCreditLevel = (rating) => {
  if (rating >= 95) return { level: 'S', label: '极佳', color: 'text-purple-600' };
  if (rating >= 85) return { level: 'A', label: '优秀', color: 'text-green-600' };
  if (rating >= 75) return { level: 'B', label: '良好', color: 'text-blue-600' };
  if (rating >= 60) return { level: 'C', label: '一般', color: 'text-yellow-600' };
  return { level: 'D', label: '待提升', color: 'text-red-600' };
};

export const applyOrderCompletionBonus = async (orderId) => {
  const order = await get(
    `SELECT o.*, u.credit_rating 
     FROM orders o 
     JOIN users u ON o.stall_id = u.id 
     WHERE o.id = ?`,
    [orderId]
  );
  
  if (!order) throw new Error('订单不存在');

  let bonus = 2;
  if (order.bid_price > 0) {
    const premiumRatio = (order.bid_price - (order.cost_price || 0)) / (order.cost_price || 1);
    if (premiumRatio > 0.3) bonus += 1;
    if (premiumRatio > 0.5) bonus += 1;
  }

  return await updateCreditRating(order.stall_id, bonus, '订单履约完成', orderId);
};

export const applyOrderRejectionPenalty = async (orderId) => {
  const order = await get(
    `SELECT o.*, u.credit_rating 
     FROM orders o 
     JOIN users u ON o.stall_id = u.id 
     WHERE o.id = ?`,
    [orderId]
  );
  
  if (!order) throw new Error('订单不存在');

  return await updateCreditRating(order.stall_id, -3, '订单拒绝未履约', orderId);
};

export const applyAuctionWinNoTakePenalty = async (orderId) => {
  const order = await get(
    `SELECT o.*, u.credit_rating 
     FROM orders o 
     JOIN users u ON o.stall_id = u.id 
     WHERE o.id = ?`,
    [orderId]
  );
  
  if (!order) throw new Error('订单不存在');

  return await updateCreditRating(order.stall_id, -5, '得标后未确认', orderId);
};
