import { useState, useEffect } from 'react';
import { settlementAPI, pickupAPI } from '../../services/api';
import { StatusBadge } from '../../components/Layout';
import StatCard from '../../components/StatCard';

const StallSettlements = () => {
  const [tab, setTab] = useState('unsettled');
  const [periods, setPeriods] = useState([]);
  const [selectedPeriod, setSelectedPeriod] = useState('');
  const [settlements, setSettlements] = useState([]);
  const [unsettledData, setUnsettledData] = useState(null);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [selectedSettlement, setSelectedSettlement] = useState(null);
  const [showDetail, setShowDetail] = useState(false);

  useEffect(() => {
    loadPeriods();
  }, []);

  useEffect(() => {
    if (tab === 'unsettled') {
      loadUnsettled();
    } else if (tab === 'list') {
      loadSettlements();
    }
  }, [tab, selectedPeriod, filter]);

  const loadPeriods = async () => {
    try {
      const res = await settlementAPI.getPeriods();
      setPeriods(res.data);
      if (res.data.length > 0) {
        setSelectedPeriod(res.data[0].id);
      }
    } catch (err) {
      console.error('加载结算周期失败:', err);
    }
  };

  const loadUnsettled = async () => {
    try {
      setLoading(true);
      const params = selectedPeriod ? { period_id: selectedPeriod } : {};
      const res = await settlementAPI.getUnsettledOrders(params);
      setUnsettledData(res.data);
    } catch (err) {
      console.error('加载未结算订单失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadSettlements = async () => {
    try {
      setLoading(true);
      const params = {};
      if (selectedPeriod) params.period_id = selectedPeriod;
      if (filter !== 'all') params.status = filter;
      const res = await settlementAPI.getSettlements(params);
      setSettlements(res.data);
    } catch (err) {
      console.error('加载对账单失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id) => {
    try {
      const res = await settlementAPI.getSettlement(id);
      setSelectedSettlement(res.data);
      setShowDetail(true);
    } catch (err) {
      console.error('加载对账单详情失败:', err);
      alert('加载详情失败');
    }
  };

  const handleStallConfirm = async (id) => {
    if (!confirm('确认该对账单？确认后将提交给进口商复核')) return;
    try {
      await settlementAPI.stallConfirm(id);
      loadSettlements();
      alert('已确认对账单');
    } catch (err) {
      alert(err.response?.data?.error || '确认失败');
    }
  };

  const handleDispute = async (id) => {
    const notes = prompt('请输入异议原因:');
    if (notes === null) return;
    try {
      await settlementAPI.disputeSettlement(id, notes);
      loadSettlements();
      alert('已提交异议');
    } catch (err) {
      alert(err.response?.data?.error || '操作失败');
    }
  };

  const filters = [
    { value: 'all', label: '全部' },
    { value: 'pending', label: '待我确认' },
    { value: 'stall_confirmed', label: '待进口商确认' },
    { value: 'importer_confirmed', label: '待最终确认' },
    { value: 'finalized', label: '已结清' },
    { value: 'disputed', label: '有异议' },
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
        <h1 className="text-2xl font-bold text-gray-900">对账中心</h1>
        <p className="text-gray-500 mt-1">查看应结款项，核对并确认对账单</p>
      </div>

      <div className="flex gap-2 border-b border-gray-200">
        <button
          className={`px-4 py-2 font-medium border-b-2 transition-colors ${
            tab === 'unsettled'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
          onClick={() => setTab('unsettled')}
        >
          待结算
        </button>
        <button
          className={`px-4 py-2 font-medium border-b-2 transition-colors ${
            tab === 'list'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
          onClick={() => setTab('list')}
        >
          对账单
        </button>
      </div>

      {tab === 'unsettled' && unsettledData && (
        <div className="space-y-6">
          <div className="flex gap-2 items-center">
            <label className="text-sm text-gray-600">结算周期:</label>
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
            >
              <option value="">全部周期</option>
              {periods.map(p => (
                <option key={p.id} value={p.id}>{p.period_name}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <StatCard
              title="待结订单数"
              value={unsettledData.total_orders || 0}
              icon="📦"
              color="blue"
            />
            <StatCard
              title="待结总数量"
              value={`${unsettledData.total_quantity || 0} 箱`}
              icon="📊"
              color="green"
            />
            <StatCard
              title="应付货款"
              value={`¥${(unsettledData.total_sales || 0).toLocaleString()}`}
              icon="💰"
              color="orange"
            />
            <StatCard
              title="成本金额"
              value={`¥${(unsettledData.total_cost || 0).toLocaleString()}`}
              icon="📋"
              color="gray"
            />
          </div>

          {unsettledData.by_importer?.length > 0 ? (
            unsettledData.by_importer.map(group => (
              <div key={group.importer_id} className="card">
                <div className="p-4 border-b border-gray-100 bg-gray-50">
                  <div className="flex justify-between items-center">
                    <div>
                      <h3 className="font-medium text-gray-900">{group.importer_name}</h3>
                      <p className="text-sm text-gray-500">
                        {group.orders.length} 笔订单 · {group.total_quantity} 箱
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-gray-500">应付金额</p>
                      <p className="text-lg font-bold text-primary-600">¥{group.total_sales?.toLocaleString()}</p>
                    </div>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-2 text-left">商品</th>
                        <th className="px-4 py-2 text-right">数量</th>
                        <th className="px-4 py-2 text-right">成本价</th>
                        <th className="px-4 py-2 text-right">售价</th>
                        <th className="px-4 py-2 text-right">成本</th>
                        <th className="px-4 py-2 text-right">应付</th>
                        <th className="px-4 py-2 text-right">利润</th>
                        <th className="px-4 py-2 text-left">提货时间</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {group.orders.map(order => (
                        <tr key={order.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3">
                            <div className="font-medium">{order.category}</div>
                            <div className="text-xs text-gray-500">{order.origin}</div>
                          </td>
                          <td className="px-4 py-3 text-right">{order.quantity} 箱</td>
                          <td className="px-4 py-3 text-right">¥{order.cost_price}</td>
                          <td className="px-4 py-3 text-right">¥{order.bid_price}</td>
                          <td className="px-4 py-3 text-right">¥{order.cost_amount?.toLocaleString()}</td>
                          <td className="px-4 py-3 text-right font-medium text-primary-600">
                            ¥{order.sales_amount?.toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right text-green-600">
                            ¥{order.profit?.toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-gray-500">
                            {order.pickup_time ? new Date(order.pickup_time).toLocaleDateString('zh-CN') : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          ) : (
            <div className="card text-center py-16 text-gray-400">
              <p className="text-4xl mb-2">✅</p>
              <p>暂无待结算款项</p>
            </div>
          )}
        </div>
      )}

      {tab === 'list' && (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-4 items-center">
            <div className="flex gap-2 items-center">
              <label className="text-sm text-gray-600">结算周期:</label>
              <select
                value={selectedPeriod}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
              >
                <option value="">全部周期</option>
                {periods.map(p => (
                  <option key={p.id} value={p.id}>{p.period_name}</option>
                ))}
              </select>
            </div>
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
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">对账单号</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">进口商</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">结算周期</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">订单数</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">应付货款</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">成本</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">利润</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">状态</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {settlements.map(s => (
                    <tr key={s.id} className="hover:bg-gray-50">
                      <td className="px-5 py-4">
                        <div className="font-medium">{s.settlement_code}</div>
                        <div className="text-sm text-gray-500">{s.created_at?.split('T')[0]}</div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="font-medium">{s.importer_name}</div>
                      </td>
                      <td className="px-5 py-4 text-sm">
                        {s.period_name}
                      </td>
                      <td className="px-5 py-4 text-right">{s.total_orders}</td>
                      <td className="px-5 py-4 text-right font-medium text-primary-600">
                        ¥{s.total_sales_amount?.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-right text-gray-500">
                        ¥{s.total_cost_amount?.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-right font-medium text-green-600">
                        ¥{s.total_profit?.toLocaleString()}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={s.status} />
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex gap-2 justify-end">
                          <button
                            className="btn btn-secondary text-xs px-3 py-1"
                            onClick={() => loadDetail(s.id)}
                          >
                            详情
                          </button>
                          {s.status === 'pending' && (
                            <>
                              <button
                                className="btn btn-success text-xs px-3 py-1"
                                onClick={() => handleStallConfirm(s.id)}
                              >
                                确认
                              </button>
                              <button
                                className="btn btn-danger text-xs px-3 py-1"
                                onClick={() => handleDispute(s.id)}
                              >
                                异议
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {settlements.length === 0 && (
                    <tr>
                      <td colSpan="9" className="px-5 py-16 text-center text-gray-400">
                        <p className="text-4xl mb-2">📋</p>
                        <p>暂无对账单数据</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {showDetail && selectedSettlement && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[85vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-200">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold">对账单详情</h3>
                  <p className="text-sm text-gray-500">{selectedSettlement.settlement_code} · {selectedSettlement.period_name}</p>
                </div>
                <button onClick={() => setShowDetail(false)} className="text-gray-400 hover:text-gray-600 text-2xl">&times;</button>
              </div>
            </div>
            <div className="p-6 space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <p className="text-sm text-gray-500">进口商</p>
                  <p className="font-medium">{selectedSettlement.importer_name}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">状态</p>
                  <StatusBadge status={selectedSettlement.status} />
                </div>
                <div>
                  <p className="text-sm text-gray-500">订单数</p>
                  <p className="font-medium">{selectedSettlement.total_orders} 单</p>
                </div>
                <div>
                  <p className="text-sm text-gray-500">总数量</p>
                  <p className="font-medium">{selectedSettlement.total_quantity} 箱</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 bg-gray-50 p-4 rounded-lg">
                <div className="text-center">
                  <p className="text-sm text-gray-500">应付货款</p>
                  <p className="text-xl font-bold text-primary-600">¥{selectedSettlement.total_sales_amount?.toLocaleString()}</p>
                </div>
                <div className="text-center">
                  <p className="text-sm text-gray-500">进货成本</p>
                  <p className="text-xl font-bold text-gray-700">¥{selectedSettlement.total_cost_amount?.toLocaleString()}</p>
                </div>
                <div className="text-center">
                  <p className="text-sm text-gray-500">利润</p>
                  <p className="text-xl font-bold text-green-600">¥{selectedSettlement.total_profit?.toLocaleString()}</p>
                </div>
              </div>

              <div className="border-t pt-4">
                <h4 className="font-medium mb-3">明细清单</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-3 py-2 text-left">提货日期</th>
                        <th className="px-3 py-2 text-left">商品</th>
                        <th className="px-3 py-2 text-right">数量</th>
                        <th className="px-3 py-2 text-right">成本价</th>
                        <th className="px-3 py-2 text-right">销售价</th>
                        <th className="px-3 py-2 text-right">成本</th>
                        <th className="px-3 py-2 text-right">应付</th>
                        <th className="px-3 py-2 text-right">利润</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {selectedSettlement.items?.map(item => (
                        <tr key={item.id}>
                          <td className="px-3 py-2">{item.pickup_date || '-'}</td>
                          <td className="px-3 py-2">
                            <div className="font-medium">{item.category}</div>
                            <div className="text-xs text-gray-500">{item.origin}</div>
                          </td>
                          <td className="px-3 py-2 text-right">{item.quantity} 箱</td>
                          <td className="px-3 py-2 text-right">¥{item.cost_price}</td>
                          <td className="px-3 py-2 text-right">¥{item.sell_price}</td>
                          <td className="px-3 py-2 text-right">¥{item.subtotal_cost?.toLocaleString()}</td>
                          <td className="px-3 py-2 text-right font-medium text-primary-600">
                            ¥{item.subtotal_sales?.toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-right font-medium text-green-600">
                            ¥{item.profit?.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {selectedSettlement.notes && (
                <div className="bg-yellow-50 p-3 rounded-lg">
                  <p className="text-sm text-yellow-800">备注: {selectedSettlement.notes}</p>
                </div>
              )}

              <div className="flex gap-3 justify-end pt-4 border-t">
                {selectedSettlement.status === 'pending' && (
                  <>
                    <button
                      className="btn btn-danger"
                      onClick={() => {
                        handleDispute(selectedSettlement.id);
                        setShowDetail(false);
                      }}
                    >
                      提出异议
                    </button>
                    <button
                      className="btn btn-success"
                      onClick={() => {
                        handleStallConfirm(selectedSettlement.id);
                        setShowDetail(false);
                      }}
                    >
                      确认对账单
                    </button>
                  </>
                )}
                <button
                  className="btn btn-secondary"
                  onClick={() => setShowDetail(false)}
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StallSettlements;
