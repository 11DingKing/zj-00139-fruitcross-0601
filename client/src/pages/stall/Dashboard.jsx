import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { statsAPI } from '../../services/api';
import StatCard from '../../components/StatCard';
import BatchCard from '../../components/BatchCard';
import { StatusBadge } from '../../components/Layout';

const StallDashboard = () => {
  const [overview, setOverview] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [overviewRes, dashboardRes] = await Promise.all([
        statsAPI.getOverview(),
        statsAPI.getStallDashboard()
      ]);
      setOverview(overviewRes.data);
      setDashboard(dashboardRes.data);
    } catch (err) {
      console.error('加载数据失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleOrder = (batchId) => {
    navigate('/stall/market', { state: { orderBatchId: batchId } });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">工作台</h1>
        <p className="text-gray-500 mt-1">查看在售水果和您的订单状态</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard title="在售批次" value={overview?.onSaleBatches || 0} icon="🏪" />
        <StatCard title="促销中" value={overview?.clearanceBatches || 0} icon="🔥" />
        <StatCard title="待确认订单" value={overview?.pendingOrders || 0} icon="⏳" />
        <StatCard title="在售总量" value={(overview?.totalQuantity || 0).toLocaleString() + ' 箱'} icon="📦" />
      </div>

      {dashboard?.onSaleBatches?.filter(b => b.status === 'clearance').length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-orange-800 font-medium mb-2">
            <span>🔥</span>
            <span>限时促销 - 临近保鲜期水果，价格优惠！</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {dashboard.onSaleBatches.filter(b => b.status === 'clearance').slice(0, 3).map(batch => (
              <div key={batch.id} className="bg-white rounded-lg p-3 cursor-pointer hover:shadow-sm"
                   onClick={() => handleOrder(batch.id)}>
                <div className="flex justify-between items-center">
                  <span className="font-medium">{batch.category}</span>
                  <StatusBadge status={batch.status} />
                </div>
                <div className="flex justify-between items-center mt-1">
                  <p className="text-sm text-gray-500">
                    剩 {batch.total_quantity - (batch.sold_quantity || 0)} 箱 · 保鲜期 {batch.remaining_shelf_life} 天
                  </p>
                  <p className="text-lg font-bold text-primary-600">¥{batch.current_price}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">在售水果</h2>
            <button 
              className="text-sm text-primary-600 hover:underline"
              onClick={() => navigate('/stall/market')}
            >
              查看全部 →
            </button>
          </div>
          <div className="space-y-3">
            {dashboard?.onSaleBatches?.slice(0, 4).map(batch => (
              <BatchCard 
                key={batch.id} 
                batch={batch} 
                onClick={() => handleOrder(batch.id)}
              />
            ))}
            {(!dashboard?.onSaleBatches || dashboard.onSaleBatches.length === 0) && (
              <p className="text-center text-gray-400 py-8">暂无在售水果</p>
            )}
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">我的订单</h2>
            <button 
              className="text-sm text-primary-600 hover:underline"
              onClick={() => navigate('/stall/orders')}
            >
              查看全部 →
            </button>
          </div>
          <div className="space-y-3">
            {dashboard?.myOrders?.map(order => (
              <div key={order.id} className="border border-gray-100 rounded-lg p-4">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{order.category}</span>
                      <StatusBadge status={order.status} />
                    </div>
                    <p className="text-sm text-gray-500">{order.importer_name}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-primary-600">¥{order.bid_price}/箱</p>
                    <p className="text-sm text-gray-500">× {order.quantity} 箱</p>
                  </div>
                </div>
                <div className="text-sm text-gray-400">{order.created_at?.split('T')[0]}</div>
                {order.rejection_reason && (
                  <p className="text-sm text-red-500 mt-2">拒绝原因: {order.rejection_reason}</p>
                )}
              </div>
            ))}
            {(!dashboard?.myOrders || dashboard.myOrders.length === 0) && (
              <p className="text-center text-gray-400 py-8">暂无订单</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StallDashboard;
