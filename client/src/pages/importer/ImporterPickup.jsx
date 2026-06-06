import { useState, useEffect } from 'react';
import { pickupAPI } from '../../services/api';
import { StatusBadge } from '../../components/Layout';

const ImporterPickup = () => {
  const [pickupOrders, setPickupOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showDetail, setShowDetail] = useState(false);
  const [showComplete, setShowComplete] = useState(false);
  const [completeItems, setCompleteItems] = useState([]);

  useEffect(() => {
    loadPickupOrders();
  }, [filter]);

  const loadPickupOrders = async () => {
    try {
      setLoading(true);
      const params = filter !== 'all' ? { status: filter } : {};
      const res = await pickupAPI.getPickupOrders(params);
      setPickupOrders(res.data);
    } catch (err) {
      console.error('加载提货单失败:', err);
      alert('加载提货单失败');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id) => {
    try {
      const res = await pickupAPI.getPickupOrder(id);
      setSelectedOrder(res.data);
      setShowDetail(true);
    } catch (err) {
      console.error('加载提货单详情失败:', err);
      alert('加载详情失败');
    }
  };

  const handleConfirm = async (id) => {
    if (!confirm('确认该提货预约？')) return;
    try {
      await pickupAPI.confirmPickupOrder(id);
      loadPickupOrders();
      alert('已确认提货预约');
    } catch (err) {
      alert(err.response?.data?.error || '确认失败');
    }
  };

  const openCompleteModal = (order) => {
    setSelectedOrder(order);
    const items = order.items.map(item => ({
      ...item,
      actual_quantity: item.ordered_quantity
    }));
    setCompleteItems(items);
    setShowComplete(true);
  };

  const handleComplete = async () => {
    const hasError = completeItems.some(item => item.actual_quantity < 0);
    if (hasError) {
      alert('实际出库数量不能为负数');
      return;
    }

    const itemsToSubmit = completeItems.map(item => ({
      id: item.id,
      actual_quantity: item.actual_quantity
    }));

    try {
      await pickupAPI.completePickupOrder(selectedOrder.id, {
        items: itemsToSubmit,
        actual_time: new Date().toISOString()
      });
      setShowComplete(false);
      loadPickupOrders();
      alert('出库完成，订单状态已更新');
    } catch (err) {
      alert(err.response?.data?.error || '出库失败');
    }
  };

  const handleCancel = async (id) => {
    if (!confirm('确定要取消该提货单吗？')) return;
    try {
      await pickupAPI.cancelPickupOrder(id);
      loadPickupOrders();
      alert('提货单已取消');
    } catch (err) {
      alert(err.response?.data?.error || '取消失败');
    }
  };

  const filters = [
    { value: 'all', label: '全部' },
    { value: 'scheduled', label: '待确认' },
    { value: 'confirmed', label: '待出库' },
    { value: 'completed', label: '已完成' },
    { value: 'cancelled', label: '已取消' },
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
        <h1 className="text-2xl font-bold text-gray-900">提货管理</h1>
        <p className="text-gray-500 mt-1">管理档口的提货预约，确认并完成出库</p>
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
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">提货单号</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">档口</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">提货信息</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">金额</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">状态</th>
                <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {pickupOrders.map(order => (
                <tr key={order.id} className="hover:bg-gray-50">
                  <td className="px-5 py-4">
                    <div className="font-medium">{order.pickup_code}</div>
                    <div className="text-sm text-gray-500">{order.created_at?.split('T')[0]}</div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="font-medium">{order.stall_name}</div>
                    <div className="text-sm text-gray-500">{order.item_count} 个品种</div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="text-sm">预约: {new Date(order.scheduled_time).toLocaleString('zh-CN')}</div>
                    {order.actual_time && (
                      <div className="text-sm text-gray-500">实际: {new Date(order.actual_time).toLocaleString('zh-CN')}</div>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    <div className="font-semibold text-primary-600">¥{order.total_amount?.toLocaleString()}</div>
                    {order.actual_amount !== undefined && order.actual_amount !== null && (
                      <div className="text-sm text-gray-500">实结 ¥{order.actual_amount?.toLocaleString()}</div>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    <StatusBadge status={order.status} />
                  </td>
                  <td className="px-5 py-4 text-right">
                    <div className="flex gap-2 justify-end">
                      <button
                        className="btn btn-secondary text-xs px-3 py-1"
                        onClick={() => loadDetail(order.id)}
                      >
                        详情
                      </button>
                      {order.status === 'scheduled' && (
                        <>
                          <button
                            className="btn btn-success text-xs px-3 py-1"
                            onClick={() => handleConfirm(order.id)}
                          >
                            确认
                          </button>
                          <button
                            className="btn btn-danger text-xs px-3 py-1"
                            onClick={() => handleCancel(order.id)}
                          >
                            取消
                          </button>
                        </>
                      )}
                      {order.status === 'confirmed' && (
                        <button
                          className="btn btn-primary text-xs px-3 py-1"
                          onClick={() => openCompleteModal(order)}
                        >
                          出库
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {pickupOrders.length === 0 && (
                <tr>
                  <td colSpan="6" className="px-5 py-16 text-center text-gray-400">
                    <p className="text-4xl mb-2">🚚</p>
                    <p>暂无提货单数据</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showDetail && selectedOrder && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[80vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold">提货单详情</h3>
                  <p className="text-sm text-gray-500">{selectedOrder.pickup_code}</p>
                </div>
                <button onClick={() => setShowDetail(false)} className="text-gray-400 hover:text-gray-600 text-2xl">&times;</button>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-500">档口</p>
                  <p className="font-medium">{selectedOrder.stall_name}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">联系方式</p>
                  <p className="font-medium">{selectedOrder.stall_contact}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">预约时间</p>
                  <p className="font-medium">{new Date(selectedOrder.scheduled_time).toLocaleString('zh-CN')}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">状态</p>
                  <StatusBadge status={selectedOrder.status} />
                </div>
              </div>

              <div className="border-t pt-4">
                <h4 className="font-medium mb-3">提货明细</h4>
                <table className="w-full text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-3 py-2 text-left">商品</th>
                      <th className="px-3 py-2 text-right">订货量</th>
                      <th className="px-3 py-2 text-right">实出量</th>
                      <th className="px-3 py-2 text-right">单价</th>
                      <th className="px-3 py-2 text-right">小计</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {selectedOrder.items?.map(item => (
                      <tr key={item.id}>
                        <td className="px-3 py-2">
                          <div className="font-medium">{item.category}</div>
                          <div className="text-xs text-gray-500">{item.origin}</div>
                        </td>
                        <td className="px-3 py-2 text-right">{item.ordered_quantity} 箱</td>
                        <td className="px-3 py-2 text-right">
                          {item.actual_quantity !== undefined && item.actual_quantity !== null 
                            ? `${item.actual_quantity} 箱` 
                            : '-'}
                        </td>
                        <td className="px-3 py-2 text-right">¥{item.unit_price}</td>
                        <td className="px-3 py-2 text-right">
                          {item.actual_subtotal !== undefined && item.actual_subtotal !== null
                            ? `¥${item.actual_subtotal.toLocaleString()}`
                            : `¥${item.subtotal.toLocaleString()}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50">
                    <tr>
                      <td colSpan="4" className="px-3 py-2 text-right font-medium">合计</td>
                      <td className="px-3 py-2 text-right font-bold text-primary-600">
                        ¥{(selectedOrder.actual_amount !== undefined && selectedOrder.actual_amount !== null
                          ? selectedOrder.actual_amount
                          : selectedOrder.total_amount).toLocaleString()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {selectedOrder.notes && (
                <div className="bg-yellow-50 p-3 rounded-lg">
                  <p className="text-sm text-yellow-800">备注: {selectedOrder.notes}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showComplete && selectedOrder && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[80vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold">完成出库 - {selectedOrder.pickup_code}</h3>
                  <p className="text-sm text-gray-500">档口: {selectedOrder.stall_name}</p>
                </div>
                <button onClick={() => setShowComplete(false)} className="text-gray-400 hover:text-gray-600 text-2xl">&times;</button>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-blue-50 p-3 rounded-lg mb-4">
                <p className="text-sm text-blue-800">💡 请录入实际出库数量，可能与订货量有零头差异</p>
              </div>
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-3 py-2 text-left">商品</th>
                    <th className="px-3 py-2 text-right">订货量</th>
                    <th className="px-3 py-2 text-right">实出量</th>
                    <th className="px-3 py-2 text-right">单价</th>
                    <th className="px-3 py-2 text-right">小计</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {completeItems.map(item => (
                    <tr key={item.id}>
                      <td className="px-3 py-2">
                        <div className="font-medium">{item.category}</div>
                        <div className="text-xs text-gray-500">{item.origin}</div>
                      </td>
                      <td className="px-3 py-2 text-right">{item.ordered_quantity} 箱</td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min="0"
                          value={item.actual_quantity}
                          onChange={(e) => {
                            const val = parseInt(e.target.value) || 0;
                            setCompleteItems(prev => prev.map(i => 
                              i.id === item.id ? { ...i, actual_quantity: val } : i
                            ));
                          }}
                          className="w-20 px-2 py-1 border rounded text-right"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">¥{item.unit_price}</td>
                      <td className="px-3 py-2 text-right font-medium">
                        ¥{(item.actual_quantity * item.unit_price).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-gray-50">
                  <tr>
                    <td colSpan="4" className="px-3 py-2 text-right font-medium">合计</td>
                    <td className="px-3 py-2 text-right font-bold text-primary-600">
                      ¥{completeItems.reduce((sum, item) => sum + item.actual_quantity * item.unit_price, 0).toLocaleString()}
                    </td>
                  </tr>
                </tfoot>
              </table>
              <div className="flex gap-3 justify-end pt-4 border-t">
                <button
                  className="btn btn-secondary"
                  onClick={() => setShowComplete(false)}
                >
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  onClick={handleComplete}
                >
                  确认出库
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ImporterPickup;
