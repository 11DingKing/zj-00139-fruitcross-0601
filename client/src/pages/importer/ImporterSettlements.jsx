import { useState, useEffect } from 'react';
import { settlementAPI, statsAPI } from '../../services/api';
import { StatusBadge } from '../../components/Layout';
import StatCard from '../../components/StatCard';

const ImporterSettlements = () => {
  const [tab, setTab] = useState('overview');
  const [periods, setPeriods] = useState([]);
  const [selectedPeriod, setSelectedPeriod] = useState('');
  const [settlements, setSettlements] = useState([]);
  const [stallsSummary, setStallsSummary] = useState(null);
  const [settlementOverview, setSettlementOverview] = useState(null);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [selectedSettlement, setSelectedSettlement] = useState(null);
  const [showDetail, setShowDetail] = useState(false);
  const [showGenerate, setShowGenerate] = useState(false);
  const [generateStallId, setGenerateStallId] = useState('');

  useEffect(() => {
    loadPeriods();
    loadOverview();
  }, []);

  useEffect(() => {
    if (tab === 'list') {
      loadSettlements();
    } else if (tab === 'stalls') {
      loadStallsSummary();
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

  const loadOverview = async () => {
    try {
      const res = await statsAPI.getSettlementOverview();
      setSettlementOverview(res.data);
    } catch (err) {
      console.error('加载结算概览失败:', err);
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

  const loadStallsSummary = async () => {
    try {
      setLoading(true);
      const params = selectedPeriod ? { period_id: selectedPeriod } : {};
      const res = await statsAPI.getStallsSettlement(params);
      setStallsSummary(res.data);
    } catch (err) {
      console.error('加载档口结算汇总失败:', err);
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

  const handleGenerate = async () => {
    if (!generateStallId) {
      alert('请选择档口');
      return;
    }
    try {
      const res = await settlementAPI.generateSettlement({
        period_id: selectedPeriod,
        stall_id: generateStallId
      });
      setShowGenerate(false);
      setGenerateStallId('');
      loadSettlements();
      alert('对账单已生成');
    } catch (err) {
      alert(err.response?.data?.error || '生成失败');
    }
  };

  const handleImporterConfirm = async (id) => {
    if (!confirm('确认该对账单？确认后将提交最终确认')) return;
    try {
      await settlementAPI.importerConfirm(id);
      loadSettlements();
      alert('已确认对账单');
    } catch (err) {
      alert(err.response?.data?.error || '确认失败');
    }
  };

  const handleFinalize = async (id) => {
    if (!confirm('最终确认该对账单？确认后将无法修改')) return;
    try {
      await settlementAPI.finalizeSettlement(id);
      loadSettlements();
      alert('对账单已最终确认');
    } catch (err) {
      alert(err.response?.data?.error || '操作失败');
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
    { value: 'pending', label: '待档口确认' },
    { value: 'stall_confirmed', label: '待我确认' },
    { value: 'importer_confirmed', label: '待最终确认' },
    { value: 'finalized', label: '已结清' },
    { value: 'disputed', label: '有异议' },
  ];

  if (loading && tab !== 'overview') {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">对账结算</h1>
        <p className="text-gray-500 mt-1">生成对账单，与档口核对并完成结算</p>
      </div>

      <div className="flex gap-2 border-b border-gray-200">
        <button
          className={`px-4 py-2 font-medium border-b-2 transition-colors ${
            tab === 'overview'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
          onClick={() => setTab('overview')}
        >
          结算概览
        </button>
        <button
          className={`px-4 py-2 font-medium border-b-2 transition-colors ${
            tab === 'list'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
          onClick={() => setTab('list')}
        >
          对账单管理
        </button>
        <button
          className={`px-4 py-2 font-medium border-b-2 transition-colors ${
            tab === 'stalls'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
          onClick={() => setTab('stalls')}
        >
          档口结算统计
        </button>
      </div>

      {tab === 'overview' && settlementOverview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="待确认对账单"
              value={settlementOverview.settlement?.pending_count || 0}
              icon="📋"
              color="yellow"
            />
            <StatCard
              title="已结清金额"
              value={`¥${(settlementOverview.settlement?.total_settled || 0).toLocaleString()}`}
              icon="✅"
              color="green"
            />
            <StatCard
              title="待结算金额"
              value={`¥${(settlementOverview.settlement?.total_pending || 0).toLocaleString()}`}
              icon="⏳"
              color="blue"
            />
            <StatCard
              title="未生成账单金额"
              value={`¥${(settlementOverview.unsettled_amount || 0).toLocaleString()}`}
              icon="📝"
              color="orange"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="card">
              <h3 className="font-medium text-gray-900 mb-4">提货单统计</h3>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-500">待确认预约</span>
                  <span className="font-medium">{settlementOverview.pickup?.scheduled_count || 0} 单</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">待出库</span>
                  <span className="font-medium">{settlementOverview.pickup?.confirmed_count || 0} 单</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">已完成提货</span>
                  <span className="font-medium">{settlementOverview.pickup?.completed_count || 0} 单</span>
                </div>
                <div className="flex justify-between border-t pt-3">
                  <span className="text-gray-500">累计提货金额</span>
                  <span className="font-bold text-primary-600">¥{(settlementOverview.pickup?.total_pickup_amount || 0).toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="card">
              <h3 className="font-medium text-gray-900 mb-4">对账单状态</h3>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-gray-500">待档口确认</span>
                  <span className="font-medium">{settlementOverview.settlement?.pending_count || 0} 单</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">档口已确认</span>
                  <span className="font-medium">{settlementOverview.settlement?.stall_confirmed_count || 0} 单</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">进口商已确认</span>
                  <span className="font-medium">{settlementOverview.settlement?.importer_confirmed_count || 0} 单</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">有异议</span>
                  <span className="font-medium text-red-600">{settlementOverview.settlement?.disputed_count || 0} 单</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'list' && (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-4 items-center justify-between">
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
            <div className="flex gap-2">
              <button
                className="btn btn-primary"
                onClick={() => setShowGenerate(true)}
              >
                + 生成对账单
              </button>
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
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">档口</th>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">结算周期</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">订单数</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">销售金额</th>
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
                        <div className="font-medium">{s.stall_name}</div>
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
                          {s.status === 'stall_confirmed' && (
                            <button
                              className="btn btn-success text-xs px-3 py-1"
                              onClick={() => handleImporterConfirm(s.id)}
                            >
                              确认
                            </button>
                          )}
                          {s.status === 'importer_confirmed' && (
                            <button
                              className="btn btn-primary text-xs px-3 py-1"
                              onClick={() => handleFinalize(s.id)}
                            >
                              最终确认
                            </button>
                          )}
                          {(s.status === 'pending' || s.status === 'stall_confirmed') && (
                            <button
                              className="btn btn-danger text-xs px-3 py-1"
                              onClick={() => handleDispute(s.id)}
                            >
                              异议
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {settlements.length === 0 && (
                    <tr>
                      <td colSpan="9" className="px-5 py-16 text-center text-gray-400">
                        <p className="text-4xl mb-2">💰</p>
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

      {tab === 'stalls' && stallsSummary && (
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

          <div className="card bg-primary-50">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div>
                <p className="text-sm text-primary-600">合作档口数</p>
                <p className="text-xl font-bold text-primary-700">{stallsSummary.summary?.total_stalls || 0}</p>
              </div>
              <div>
                <p className="text-sm text-primary-600">周期成交额</p>
                <p className="text-xl font-bold text-primary-700">¥{(stallsSummary.summary?.total_period_sales || 0).toLocaleString()}</p>
              </div>
              <div>
                <p className="text-sm text-primary-600">周期利润</p>
                <p className="text-xl font-bold text-green-600">¥{(stallsSummary.summary?.total_period_profit || 0).toLocaleString()}</p>
              </div>
              <div>
                <p className="text-sm text-primary-600">已结算回款</p>
                <p className="text-xl font-bold text-blue-600">¥{(stallsSummary.summary?.total_settled_amount || 0).toLocaleString()}</p>
              </div>
              <div>
                <p className="text-sm text-primary-600">待结算</p>
                <p className="text-xl font-bold text-orange-600">¥{(stallsSummary.summary?.total_unsettled_amount || 0).toLocaleString()}</p>
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">档口</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">信用分</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">成交单数</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">成交量</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">成交额</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">利润</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">已结算</th>
                    <th className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase">待结算</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {stallsSummary.list?.map(stall => (
                    <tr key={stall.stall_id} className="hover:bg-gray-50">
                      <td className="px-5 py-4">
                        <div className="font-medium">{stall.stall_name}</div>
                      </td>
                      <td className="px-5 py-4 text-right">{stall.credit_rating}</td>
                      <td className="px-5 py-4 text-right">{stall.period_orders}</td>
                      <td className="px-5 py-4 text-right">{stall.period_quantity} 箱</td>
                      <td className="px-5 py-4 text-right font-medium text-primary-600">
                        ¥{stall.period_sales?.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-right font-medium text-green-600">
                        ¥{stall.period_profit?.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {stall.settled_count > 0 && (
                          <div>
                            <div>{stall.settled_count} 单</div>
                            <div className="text-sm text-green-600">¥{stall.settled_amount?.toLocaleString()}</div>
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {stall.unsettled_amount > 0 && (
                          <span className="text-orange-600 font-medium">
                            ¥{stall.unsettled_amount?.toLocaleString()}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {stallsSummary.list?.length === 0 && (
                    <tr>
                      <td colSpan="8" className="px-5 py-16 text-center text-gray-400">
                        <p className="text-4xl mb-2">📊</p>
                        <p>暂无统计数据</p>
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
                  <p className="text-sm text-gray-500">档口</p>
                  <p className="font-medium">{selectedSettlement.stall_name}</p>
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
                  <p className="text-sm text-gray-500">销售总额</p>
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
                        <th className="px-3 py-2 text-right">销售额</th>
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
                          <td className="px-3 py-2 text-right">¥{item.subtotal_sales?.toLocaleString()}</td>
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
                {selectedSettlement.status === 'stall_confirmed' && (
                  <button
                    className="btn btn-success"
                    onClick={() => {
                      handleImporterConfirm(selectedSettlement.id);
                      setShowDetail(false);
                    }}
                  >
                    确认对账单
                  </button>
                )}
                {selectedSettlement.status === 'importer_confirmed' && (
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      handleFinalize(selectedSettlement.id);
                      setShowDetail(false);
                    }}
                  >
                    最终确认
                  </button>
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

      {showGenerate && stallsSummary && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full">
            <div className="p-6 border-b border-gray-200">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold">生成对账单</h3>
                  <p className="text-sm text-gray-500">选择档口和结算周期</p>
                </div>
                <button onClick={() => setShowGenerate(false)} className="text-gray-400 hover:text-gray-600 text-2xl">&times;</button>
              </div>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  结算周期
                </label>
                <select
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                >
                  {periods.map(p => (
                    <option key={p.id} value={p.id}>{p.period_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  选择档口
                </label>
                <select
                  value={generateStallId}
                  onChange={(e) => setGenerateStallId(e.target.value)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg"
                >
                  <option value="">请选择档口</option>
                  {stallsSummary.list?.filter(s => s.unsettled_amount > 0).map(stall => (
                    <option key={stall.stall_id} value={stall.stall_id}>
                      {stall.stall_name} (待结算 ¥{stall.unsettled_amount?.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-3 justify-end pt-4">
                <button
                  className="btn btn-secondary"
                  onClick={() => setShowGenerate(false)}
                >
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  onClick={handleGenerate}
                >
                  生成对账单
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ImporterSettlements;
