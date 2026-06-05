import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { orderAPI } from '../../services/api';
import { StatusBadge } from '../../components/Layout';

const ImporterOrders = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const status = searchParams.get('status');
    if (status) {
      setFilter(status);
    }
  }, [searchParams]);

  useEffect(() => {
    loadOrders();
  }, [filter]);

  const loadOrders = async () => {
    try {
      setLoading(true);
      const params = filter !== 'all' ? { status: filter } : {};
      const res = await orderAPI.getOrders(params);
      setOrders(res.data);
    } catch (err) {
      console.error('加载订单失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmOrder = async (orderId) => {
    try {
      await orderAPI.confirmOrder(orderId);
      loadOrders();
    } catch (err) {
      alert(err.response?.data?.error || '确认失败');
    }
  };

  const handleRejectOrder = async (orderId, reason) => {
    try {
      await orderAPI.rejectOrder(orderId, reason);
      loadOrders();
    } catch (err) {
      alert(err.response?.data?.error || '拒绝失败');
    }
  };

  const handleDeliverOrder = async (orderId) => {
    try {
      await orderAPI.deliverOrder(orderId);
      loadOrders();
    } catch (err) {
      alert(err.response?.data?.error || '操作失败');
    }
  };

  const filters = [
    { value: 'all', label: '全部' },
    { value: 'pending', label: '待确认' },
    { value: 'confirmed', label: '已确认' },
    { value: 'delivered', label: '已发货' },
    { value: 'rejected', label: '已拒绝' },
  ];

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
        <h1 className="text-2xl font-bold text-gray-900">订单管理</h1>
        <p className="text-gray-500 mt-1">处理档口的订货请求，确认配货或拒绝订单</p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2">
        {filters.map(f => (
          <button
            key={f.value}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              filter === f.value
                ? 'bg-primary-600 text-white'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">订单信息</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">档口</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">出价</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">状态</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">时间</th>
                <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {orders.map(order => (
                <tr key={order.id} className="hover:bg-gray-50">
                  <td className="px-5 py-4">
                    <div className="font-medium">{order.category}</div>
                    <div className="text-sm text-gray-500">{order.origin} · {order.quantity} 箱</div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="font-medium">{order.stall_name}</div>
                    <div className="text-sm text-gray-500">信用分: {order.credit_rating}</div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="font-semibold text-primary-600">¥{order.bid_price}/箱</div>
                    <div className="text-sm text-gray-500">总价 ¥{(order.bid_price * order.quantity).toLocaleString()}</div>
                  </td>
                  <td className="px-5 py-4">
                    <StatusBadge status={order.status} />
                  </td>
                  <td className="px-5 py-4 text-sm text-gray-500">
                    {order.created_at?.split('T')[0]}
                  </td>
                  <td className="px-5 py-4 text-right">
                    {order.status === 'pending' && (
                      <div className="flex gap-2 justify-end">
                        <button 
                          className="btn btn-success text-xs px-3 py-1"
                          onClick={() => handleConfirmOrder(order.id)}
                        >
                          确认
                        </button>
                        <button 
                          className="btn btn-danger text-xs px-3 py-1"
                          onClick={() => handleRejectOrder(order.id, '价格未达标')}
                        >
                          拒绝
                        </button>
                      </div>
                    )}
                    {order.status === 'confirmed' && (
                      <button 
                        className="btn btn-primary text-xs px-3 py-1"
                        onClick={() => handleDeliverOrder(order.id)}
                      >
                        标记发货
                      </button>
                    )}
                    {order.rejection_reason && (
                      <p className="text-xs text-red-500">{order.rejection_reason}</p>
                    )}
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td colSpan="6" className="px-5 py-16 text-center text-gray-400">
                    <p className="text-4xl mb-2">📋</p>
                    <p>暂无订单数据</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default ImporterOrders;
