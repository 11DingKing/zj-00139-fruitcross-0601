import { useState, useEffect } from 'react';
import { pickupAPI } from '../../services/api';
import { StatusBadge } from '../../components/Layout';

const StallPickup = () => {
  const [tab, setTab] = useState('orders');
  const [availableOrders, setAvailableOrders] = useState([]);
  const [pickupOrders, setPickupOrders] = useState([]);
  const [payableData, setPayableData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [selectedOrders, setSelectedOrders] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [scheduledTime, setScheduledTime] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showDetail, setShowDetail] = useState(false);

  useEffect(() => {
    if (tab === 'orders') {
      loadAvailableOrders();
    } else if (tab === 'pickup') {
      loadPickupOrders();
    } else if (tab === 'payable') {
      loadPayable();
    }
  }, [tab, filter]);

  const loadAvailableOrders = async () => {
    try {
      setLoading(true);
      const res = await pickupAPI.getAvailableOrders();
      setAvailableOrders(res.data);
    } catch (err) {
      console.error('加载可提货订单失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadPickupOrders = async () => {
    try {
      setLoading(true);
      const params = filter !== 'all' ? { status: filter } : {};
      const res = await pickupAPI.getPickupOrders(params);
      setPickupOrders(res.data);
    } catch (err) {
      console.error('加载提货单失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadPayable = async () => {
    try {
      setLoading(true);
      const res = await pickupAPI.getStallPayable();
      setPayableData(res.data);
    } catch (err) {
      console.error('加载应结金额失败:', err);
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
    }
  };

  const toggleOrderSelect = (orderId) => {
    setSelectedOrders(prev => {
      if (prev.includes(orderId)) {
        return prev.filter(id => id !== orderId);
      }
      return [...prev, orderId];
    });
  };

  const selectAllByImporter = (importerId) => {
    const orders = availableOrders.filter(o => o.importer_id === importerId);
    const orderIds = orders.map(o => o.id);
    const allSelected = orderIds.every(id => selectedOrders.includes(id));
    
    if (allSelected) {
      setSelectedOrders(prev => prev.filter(id => !orderIds.includes(id)));
    } else {
      setSelectedOrders(prev => [...new Set([...prev, ...orderIds])]);
    }
  };

  const handleCreatePickup = async () => {
    if (selectedOrders.length === 0) {
      alert('请选择要提货的订单');
      return;
    }
    if (!scheduledTime) {
      alert('请选择预约提货时间');
      return;
    }

    try {
      await pickupAPI.createPickupOrder({
        order_ids: selectedOrders,
        scheduled_time: scheduledTime,
        notes: notes
      });
      setShowCreate(false);
      setSelectedOrders([]);
      setScheduledTime('');
      setNotes('');
      loadAvailableOrders();
      alert('提货预约已提交，请等待进口商确认');
    } catch (err) {
      alert(err.response?.data?.error || '预约失败');
    }
  };

  const handleCancel = async (id) => {
    if (!confirm('确定要取消该提货预约吗？')) return;
    try {
      await pickupAPI.cancelPickupOrder(id);
      loadPickupOrders();
      alert('提货预约已取消');
    } catch (err) {
      alert(err.response?.data?.error || '取消失败');
    }
  };

  const groupedOrders = availableOrders.reduce((acc, order) => {
    if (!acc[order.importer_id]) {
      acc[order.importer_id] = {
        importer_id: order.importer_id,
        importer_name: order.importer_name,
        orders: []
      };
    }
    acc[order.importer_id].orders.push(order);
    return acc;
  }, {});

  const filters = [
    { value: 'all', label: '全部' },
    { value: 'scheduled', label: '待确认' },
    { value: 'confirmed', label: '待出库' },
    { value: 'completed', label: '已完成' },
    { value: 'cancelled', label: '已取消' },
  ];

  const getMinDateTime = () => {
    const now = new Date();
    now.setMinutes(now.getMinutes() + 30);
    return now.toISOString().slice(0, 16);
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
        <h1 className="text-2xl font-bold text-gray-900">提货预约</h1>
        <p className="text-gray-500 mt-1">预约提货时间，查看提货单和应结金额</p>
      </div>

      <div className="flex gap-2 border-b border-gray-200">
        <button
          className={`px-4 py-2 font-medium border-b-2 transition-colors ${
            tab === 'orders'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
          onClick={() => setTab('orders')}
        >
          待提货订单
        </button>
        <button
          className={`px-4 py-2 font-medium border-b-2 transition-colors ${
            tab === 'pickup'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
          onClick={() => setTab('pickup')}
        >
          我的提货单
        </button>
        <button
          className={`px-4 py-2 font-medium border-b-2 transition-colors ${
            tab === 'payable'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
          onClick={() => setTab('payable')}
        >
          应结金额
        </button>
      </div>

      {tab === 'orders' && (
        <div className="space-y-6">
          {Object.values(groupedOrders).length > 0 && (
            <div className="flex justify-between items-center">
              <p className="text-sm text-gray-500">
                选择同一个进口商的订单合并提货
              </p>
              <button
                className="btn btn-primary"
                onClick={() => setShowCreate(true)}
                disabled={selectedOrders.length === 0}
              >
                批量预约提货 ({selectedOrders.length})
              </button>
            </div>
          )}

          {Object.values(groupedOrders).map(group => (
            <div key={group.importer_id} className="card">
              <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
                <div>
                  <h3 className="font-medium text-gray-900">{group.importer_name}</h3>
                  <p className="text-sm text-gray-500">{group.orders.length} 个订单待提货</p>
                </div>
                <button
                  className="btn btn-secondary text-sm"
                  onClick={() => selectAllByImporter(group.importer_id)}
                >
                  {group.orders.every(o => selectedOrders.includes(o.id)) ? '取消全选' : '全选'}
                </button>
              </div>
              <div className="divide-y divide-gray-100">
                {group.orders.map(order => (
                  <div
                    key={order.id}
                    className={`p-4 flex items-center gap-4 hover:bg-gray-50 cursor-pointer ${
                      selectedOrders.includes(order.id) ? 'bg-primary-50' : ''
                    }`}
                    onClick={() => toggleOrderSelect(order.id)}
                  >
                    <input
                      type="checkbox"
                      checked={selectedOrders.includes(order.id)}
                      onChange={() => toggleOrderSelect(order.id)}
                      className="w-5 h-5 text-primary-600 rounded"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-3">
                        <span className="font-medium">{order.category}</span>
                        <span className="text-sm text-gray-500">{order.origin}</span>
                        <StatusBadge status={order.status} />
                      </div>
                      <div className="text-sm text-gray-500 mt-1">
                        {order.quantity} 箱 × ¥{order.bid_price}/箱 = 
                        <span className="font-medium text-primary-600 ml-1">
                          ¥{(order.quantity * order.bid_price).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    <div className="text-right text-sm text-gray-500">
                      {order.confirmed_at?.split('T')[0]}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {Object.values(groupedOrders).length === 0 && (
            <div className="card text-center py-16 text-gray-400">
              <p className="text-4xl mb-2">📦</p>
              <p>暂无待提货的订单</p>
            </div>
          )}
        </div>
      )}

      {tab === 'pickup' && (
        <div className="space-y-6">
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
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">进口商</th>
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
                        <div className="font-medium">{order.importer_name}</div>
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
                          {(order.status === 'scheduled' || order.status === 'confirmed') && (
                            <button
                              className="btn btn-danger text-xs px-3 py-1"
                              onClick={() => handleCancel(order.id)}
                            >
                              取消
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {pickupOrders.length === 0 && (
                    <tr>
                      <td colSpan="6" className="px-5 py-16 text-center text-gray-400">
                        <p className="text-4xl mb-2">📋</p>
                        <p>暂无提货单</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'payable' && payableData && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="card">
              <p className="text-sm text-gray-500">待结订单数</p>
              <p className="text-2xl font-bold text-gray-900">{payableData.order_count}</p>
            </div>
            <div className="card">
              <p className="text-sm text-gray-500">待结总金额</p>
              <p className="text-2xl font-bold text-primary-600">¥{payableData.total_payable?.toLocaleString()}</p>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">商品</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">进口商</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">数量</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">单价</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">应结金额</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">提货时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {payableData.orders?.map(order => (
                    <tr key={order.id} className="hover:bg-gray-50">
                      <td className="px-5 py-4">
                        <div className="font-medium">{order.category}</div>
                        <div className="text-sm text-gray-500">{order.origin}</div>
                      </td>
                      <td className="px-5 py-4">{order.importer_name}</td>
                      <td className="px-5 py-4 text-right">{order.actual_quantity || order.quantity} 箱</td>
                      <td className="px-5 py-4 text-right">¥{order.bid_price}</td>
                      <td className="px-5 py-4 text-right font-medium text-primary-600">
                        ¥{order.payable_amount?.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-sm text-gray-500">
                        {order.pickup_time ? new Date(order.pickup_time).toLocaleDateString('zh-CN') : '-'}
                      </td>
                    </tr>
                  ))}
                  {payableData.orders?.length === 0 && (
                    <tr>
                      <td colSpan="6" className="px-5 py-16 text-center text-gray-400">
                        <p className="text-4xl mb-2">💰</p>
                        <p>暂无待结款项</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full">
            <div className="p-6 border-b border-gray-200">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold">预约提货</h3>
                  <p className="text-sm text-gray-500">已选择 {selectedOrders.length} 个订单</p>
                </div>
                <button onClick={() => setShowCreate(false)} className="text-gray-400 hover:text-gray-600 text-2xl">&times;</button>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  预约提货时间
                </label>
                <input
                  type="datetime-local"
                  min={getMinDateTime()}
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  备注（可选）
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="如有特殊要求请备注"
                  rows={3}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                />
              </div>
              <div className="flex gap-3 justify-end pt-4">
                <button
                  className="btn btn-secondary"
                  onClick={() => setShowCreate(false)}
                >
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  onClick={handleCreatePickup}
                >
                  提交预约
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
                  <p className="text-sm text-gray-500">进口商</p>
                  <p className="font-medium">{selectedOrder.importer_name}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">联系方式</p>
                  <p className="font-medium">{selectedOrder.importer_contact}</p>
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StallPickup;
