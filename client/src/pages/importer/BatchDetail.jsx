import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { batchAPI, orderAPI } from '../../services/api';
import { StatusBadge } from '../../components/Layout';

const ImporterBatchDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [batch, setBatch] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('info');

  useEffect(() => {
    loadData();
  }, [id]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [batchRes, ordersRes] = await Promise.all([
        batchAPI.getBatch(id),
        orderAPI.getOrders({ batch_id: id })
      ]);
      setBatch(batchRes.data);
      setOrders(ordersRes.data);
    } catch (err) {
      console.error('加载数据失败:', err);
      if (err.response?.status === 404) {
        navigate('/importer/batches');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmOrder = async (orderId) => {
    try {
      await orderAPI.confirmOrder(orderId);
      loadData();
    } catch (err) {
      alert(err.response?.data?.error || '确认失败');
    }
  };

  const handleRejectOrder = async (orderId, reason) => {
    try {
      await orderAPI.rejectOrder(orderId, reason);
      loadData();
    } catch (err) {
      alert(err.response?.data?.error || '拒绝失败');
    }
  };

  const handleDeliverOrder = async (orderId) => {
    try {
      await orderAPI.deliverOrder(orderId);
      loadData();
    } catch (err) {
      alert(err.response?.data?.error || '操作失败');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (!batch) return null;

  const available = batch.total_quantity - (batch.sold_quantity || 0);
  const progress = batch.total_quantity > 0 ? ((batch.sold_quantity || 0) / batch.total_quantity * 100) : 0;
  const profitData = batch.profitData || {};

  return (
    <div className="space-y-6">
      <button 
        className="text-gray-500 hover:text-gray-700 flex items-center gap-1"
        onClick={() => navigate('/importer/batches')}
      >
        ← 返回批次列表
      </button>

      <div className="card p-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <span className="text-5xl">{batch.category === '榴莲' ? '🥭' : batch.category === '山竹' ? '🍇' : '🍎'}</span>
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-gray-900">{batch.category}</h1>
                <StatusBadge status={batch.status} />
                {!batch.is_on_sale && <span className="status-badge bg-gray-100 text-gray-600">已下架</span>}
              </div>
              <p className="text-gray-500 mt-1">{batch.origin} · {batch.importer_name}</p>
              <p className="text-sm text-gray-400 mt-1">批次号: #{batch.id} · 到岸 {batch.arrival_date}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-3xl font-bold text-primary-600">¥{batch.current_price}</p>
            <p className="text-sm text-gray-500">成本 ¥{batch.cost_price}/箱</p>
            <p className="text-sm text-green-600">毛利 ¥{(batch.current_price - batch.cost_price).toFixed(2)}/箱</p>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-6 border-t border-gray-100">
          <div>
            <p className="text-sm text-gray-500">总数量</p>
            <p className="text-xl font-semibold">{batch.total_quantity} 箱</p>
          </div>
          <div>
            <p className="text-sm text-gray-500">已售出</p>
            <p className="text-xl font-semibold text-green-600">{batch.sold_quantity || 0} 箱</p>
          </div>
          <div>
            <p className="text-sm text-gray-500">库存</p>
            <p className="text-xl font-semibold text-blue-600">{available} 箱</p>
          </div>
          <div>
            <p className="text-sm text-gray-500">保鲜期</p>
            <p className={`text-xl font-semibold ${batch.remaining_shelf_life <= 3 ? 'text-red-600' : 'text-gray-900'}`}>
              剩 {batch.remaining_shelf_life} 天
            </p>
          </div>
        </div>

        <div className="mt-4">
          <div className="flex justify-between text-sm mb-1">
            <span className="text-gray-500">销售进度</span>
            <span className="font-medium">{progress.toFixed(1)}%</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-3">
            <div 
              className={`h-3 rounded-full transition-all ${
                batch.status === 'clearance' ? 'bg-orange-500' : 'bg-primary-500'
              }`}
              style={{ width: `${progress}%` }}
            ></div>
          </div>
        </div>
      </div>

      {profitData && profitData.totalSold > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="card p-5">
            <p className="text-sm text-gray-500">累计销售额</p>
            <p className="text-2xl font-bold text-green-600 mt-1">¥{profitData.totalRevenue?.toLocaleString() || 0}</p>
          </div>
          <div className="card p-5">
            <p className="text-sm text-gray-500">累计毛利</p>
            <p className="text-2xl font-bold text-primary-600 mt-1">¥{profitData.totalProfit?.toLocaleString() || 0}</p>
          </div>
          <div className="card p-5">
            <p className="text-sm text-gray-500">损耗金额</p>
            <p className="text-2xl font-bold text-red-600 mt-1">¥{profitData.totalLossAmount?.toLocaleString() || 0}</p>
          </div>
        </div>
      )}

      <div className="card">
        <div className="border-b border-gray-100 px-5">
          <div className="flex gap-6">
            {['info', 'orders', 'transactions', 'losses'].map(tab => (
              <button
                key={tab}
                className={`py-4 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab
                    ? 'border-primary-600 text-primary-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
                onClick={() => setActiveTab(tab)}
              >
                {tab === 'info' && '基本信息'}
                {tab === 'orders' && `订单 (${orders.length})`}
                {tab === 'transactions' && '交易记录'}
                {tab === 'losses' && '损耗记录'}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5">
          {activeTab === 'info' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500">产地</p>
                <p className="font-medium">{batch.origin}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">到岸日期</p>
                <p className="font-medium">{batch.arrival_date}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">总保鲜期</p>
                <p className="font-medium">{batch.shelf_life_days} 天</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">剩余保鲜期</p>
                <p className="font-medium">{batch.remaining_shelf_life} 天</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">动销率</p>
                <p className="font-medium">{profitData.turnoverRate || 0}%</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">损耗率</p>
                <p className="font-medium text-red-600">{profitData.lossRate || 0}%</p>
              </div>
            </div>
          )}

          {activeTab === 'orders' && (
            <div className="space-y-3">
              {orders.length === 0 ? (
                <p className="text-center text-gray-400 py-8">暂无订单</p>
              ) : (
                orders.map(order => (
                  <div key={order.id} className="border border-gray-100 rounded-lg p-4">
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{order.stall_name}</span>
                          <StatusBadge status={order.status} />
                        </div>
                        <p className="text-sm text-gray-500">信用分: {order.credit_rating}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-primary-600">¥{order.bid_price}/箱</p>
                        <p className="text-sm text-gray-500">× {order.quantity} 箱 = ¥{order.bid_price * order.quantity}</p>
                      </div>
                    </div>
                    <div className="text-sm text-gray-400 mb-3">{order.created_at}</div>
                    {order.status === 'pending' && (
                      <div className="flex gap-2">
                        <button className="flex-1 btn btn-success text-sm" onClick={() => handleConfirmOrder(order.id)}>确认配货</button>
                        <button className="flex-1 btn btn-danger text-sm" onClick={() => handleRejectOrder(order.id, '价格未达标')}>拒绝</button>
                      </div>
                    )}
                    {order.status === 'confirmed' && (
                      <button className="w-full btn btn-primary text-sm" onClick={() => handleDeliverOrder(order.id)}>标记已发货</button>
                    )}
                    {order.rejection_reason && (
                      <p className="text-sm text-red-500">拒绝原因: {order.rejection_reason}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'transactions' && (
            <div className="space-y-3">
              {!profitData.transactions || profitData.transactions.length === 0 ? (
                <p className="text-center text-gray-400 py-8">暂无交易记录</p>
              ) : (
                profitData.transactions.map(t => (
                  <div key={t.id} className="flex justify-between items-center p-3 bg-green-50 rounded-lg">
                    <div>
                      <p className="font-medium">{t.stall_name}</p>
                      <p className="text-sm text-gray-500">{t.created_at?.split('T')[0]}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium">¥{t.sell_price}/箱 × {t.quantity}</p>
                      <p className="text-sm text-green-600">毛利 +¥{t.profit?.toFixed(2)}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'losses' && (
            <div className="space-y-3">
              {!profitData.losses || profitData.losses.length === 0 ? (
                <p className="text-center text-gray-400 py-8">暂无损耗记录</p>
              ) : (
                profitData.losses.map(l => (
                  <div key={l.id} className="flex justify-between items-center p-3 bg-red-50 rounded-lg">
                    <div>
                      <p className="font-medium">{l.reason}</p>
                      <p className="text-sm text-gray-500">{l.created_at?.split('T')[0]}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium text-red-600">{l.quantity} 箱</p>
                      <p className="text-sm text-red-600">损失 ¥{l.loss_amount?.toFixed(2)}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ImporterBatchDetail;
