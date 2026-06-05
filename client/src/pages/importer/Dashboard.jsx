import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { statsAPI } from '../../services/api';
import StatCard from '../../components/StatCard';
import BatchCard from '../../components/BatchCard';
import { StatusBadge } from '../../components/Layout';

const ImporterDashboard = () => {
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
        statsAPI.getImporterDashboard()
      ]);
      setOverview(overviewRes.data);
      setDashboard(dashboardRes.data);
    } catch (err) {
      console.error('加载数据失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmOrder = async (orderId) => {
    try {
      const { orderAPI } = await import('../../services/api');
      await orderAPI.confirmOrder(orderId);
      loadData();
    } catch (err) {
      alert(err.response?.data?.error || '确认失败');
    }
  };

  const handleRejectOrder = async (orderId) => {
    try {
      const { orderAPI } = await import('../../services/api');
      await orderAPI.rejectOrder(orderId);
      loadData();
    } catch (err) {
      alert(err.response?.data?.error || '拒绝失败');
    }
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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">工作台</h1>
          <p className="text-gray-500 mt-1">查看您的跨境水果分销业务概览</p>
        </div>
        <button 
          className="btn btn-primary"
          onClick={() => navigate('/importer/batches', { state: { showCreate: true } })}
        >
          + 登记新批次
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard title="在售批次" value={overview?.onSaleBatches || 0} icon="📦" />
        <StatCard title="待处理订单" value={overview?.pendingOrders || 0} icon="📋" subtitle="点击订单管理查看" />
        <StatCard title="总销售额" value={`¥${(overview?.totalRevenue || 0).toLocaleString()}`} icon="💰" />
        <StatCard title="总毛利" value={`¥${(overview?.totalProfit || 0).toLocaleString()}`} icon="📈" trend={overview?.turnoverRate + '%'} trendUp subtitle="库存周转" />
      </div>

      {dashboard?.clearanceAlert && dashboard.clearanceAlert.length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
          <div className="flex items-center gap-2 text-orange-800 font-medium mb-2">
            <span>🔥</span>
            <span>临期预警 - {dashboard.clearanceAlert.length} 批水果即将过期，已自动降价促销</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {dashboard.clearanceAlert.slice(0, 3).map(batch => (
              <div key={batch.id} className="bg-white rounded-lg p-3 cursor-pointer hover:shadow-sm"
                   onClick={() => navigate(`/importer/batches/${batch.id}`)}>
                <div className="flex justify-between items-center">
                  <span className="font-medium">{batch.category}</span>
                  <StatusBadge status={batch.status} />
                </div>
                <p className="text-sm text-gray-500 mt-1">
                  剩 {batch.total_quantity - (batch.sold_quantity || 0)} 箱 · 保鲜期 {batch.remaining_shelf_life} 天
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">最近批次</h2>
            <button 
              className="text-sm text-primary-600 hover:underline"
              onClick={() => navigate('/importer/batches')}
            >
              查看全部 →
            </button>
          </div>
          <div className="space-y-3">
            {dashboard?.recentBatches?.map(batch => (
              <BatchCard 
                key={batch.id} 
                batch={batch} 
                onClick={() => navigate(`/importer/batches/${batch.id}`)}
              />
            ))}
            {(!dashboard?.recentBatches || dashboard.recentBatches.length === 0) && (
              <p className="text-center text-gray-400 py-8">暂无批次数据</p>
            )}
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">待确认订单</h2>
            <button 
              className="text-sm text-primary-600 hover:underline"
              onClick={() => navigate('/importer/orders?status=pending')}
            >
              查看全部 →
            </button>
          </div>
          <div className="space-y-3">
            {dashboard?.pendingOrders?.map(order => (
              <div key={order.id} className="border border-gray-100 rounded-lg p-4 hover:bg-gray-50">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{order.category}</span>
                      <StatusBadge status={order.status} />
                    </div>
                    <p className="text-sm text-gray-500">{order.stall_name}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-primary-600">¥{order.bid_price}/箱</p>
                    <p className="text-sm text-gray-500">× {order.quantity} 箱</p>
                  </div>
                </div>
                <div className="flex justify-between items-center text-sm mb-3">
                  <span className="text-gray-500">信用分: {order.credit_rating}</span>
                  <span className="text-gray-400">{order.created_at?.split('T')[0]}</span>
                </div>
                <div className="flex gap-2">
                  <button 
                    className="flex-1 btn btn-success text-sm"
                    onClick={() => handleConfirmOrder(order.id)}
                  >
                    确认配货
                  </button>
                  <button 
                    className="flex-1 btn btn-danger text-sm"
                    onClick={() => handleRejectOrder(order.id)}
                  >
                    拒绝
                  </button>
                </div>
              </div>
            ))}
            {(!dashboard?.pendingOrders || dashboard.pendingOrders.length === 0) && (
              <p className="text-center text-gray-400 py-8">暂无待确认订单</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImporterDashboard;
