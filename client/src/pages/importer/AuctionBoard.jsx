import { useState, useEffect } from 'react';
import { auctionAPI, orderAPI } from '../../services/api';
import { StatusBadge } from '../../components/Layout';

const ImporterAuctionBoard = () => {
  const [auctionData, setAuctionData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showStartModal, setShowStartModal] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [showQueueModal, setShowQueueModal] = useState(false);
  const [queueData, setQueueData] = useState(null);
  const [auctionDuration, setAuctionDuration] = useState(120);
  const [minBidPrice, setMinBidPrice] = useState(0);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    loadData();
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await auctionAPI.getAuctionBatches();
      setAuctionData(res.data);
    } catch (err) {
      console.error('加载拍卖数据失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleStartAuction = (batch) => {
    setSelectedBatch(batch);
    setMinBidPrice(Math.round(batch.current_price * 0.9 * 100) / 100);
    setShowStartModal(true);
  };

  const submitStartAuction = async () => {
    try {
      await auctionAPI.startAuction(selectedBatch.id, {
        duration_minutes: auctionDuration,
        min_bid_price: minBidPrice
      });
      setShowStartModal(false);
      loadData();
      alert('拍卖已开启！');
    } catch (err) {
      alert(err.response?.data?.error || '开启拍卖失败');
    }
  };

  const handleEndAuction = async (batchId) => {
    if (!confirm('确定要提前结束拍卖吗？')) return;
    try {
      await auctionAPI.endAuction(batchId);
      loadData();
      alert('拍卖已结束');
    } catch (err) {
      alert(err.response?.data?.error || '结束拍卖失败');
    }
  };

  const handleViewQueue = async (batchId) => {
    try {
      const res = await auctionAPI.getAuctionQueue(batchId);
      setQueueData(res.data);
      setShowQueueModal(true);
    } catch (err) {
      alert(err.response?.data?.error || '获取队列失败');
    }
  };

  const handleSettleAuction = async (batchId) => {
    if (!confirm('确定要结算拍卖吗？结算后将按排序自动配货。')) return;
    try {
      const res = await auctionAPI.settleAuction(batchId);
      alert(`拍卖结算完成！得标 ${res.data.totalWon} 单，落选 ${res.data.totalLost} 单`);
      loadData();
    } catch (err) {
      alert(err.response?.data?.error || '结算失败');
    }
  };

  const handleConfirmWin = async (orderId) => {
    try {
      await auctionAPI.confirmWinOrder(orderId);
      alert('已确认得标订单');
      loadData();
      if (queueData) {
        const res = await auctionAPI.getAuctionQueue(queueData.batch.id);
        setQueueData(res.data);
      }
    } catch (err) {
      alert(err.response?.data?.error || '确认失败');
    }
  };

  const getTimeRemaining = (endTime) => {
    const end = new Date(endTime);
    const diff = end - now;
    if (diff <= 0) return '已结束';
    
    const hours = Math.floor(diff / 3600000);
    const minutes = Math.floor((diff % 3600000) / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    
    if (hours > 0) return `${hours}时${minutes}分${seconds}秒`;
    if (minutes > 0) return `${minutes}分${seconds}秒`;
    return `${seconds}秒`;
  };

  const getAuctionStatusBadge = (status) => {
    const styles = {
      active: 'bg-green-100 text-green-800',
      ended: 'bg-yellow-100 text-yellow-800',
      settled: 'bg-blue-100 text-blue-800',
      inactive: 'bg-gray-100 text-gray-800'
    };
    const labels = {
      active: '竞拍中',
      ended: '已结束待结算',
      settled: '已结算',
      inactive: '未开启'
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status] || styles.inactive}`}>
        {labels[status] || status}
      </span>
    );
  };

  const getHeatBadge = (score) => {
    if (score >= 80) return <span className="px-2 py-1 bg-red-100 text-red-700 rounded-full text-xs font-medium">🔥 火爆</span>;
    if (score >= 50) return <span className="px-2 py-1 bg-orange-100 text-orange-700 rounded-full text-xs font-medium">☀️ 热烈</span>;
    if (score >= 20) return <span className="px-2 py-1 bg-yellow-100 text-yellow-700 rounded-full text-xs font-medium">🌤️ 温和</span>;
    return <span className="px-2 py-1 bg-gray-100 text-gray-600 rounded-full text-xs font-medium">❄️ 冷淡</span>;
  };

  const calculateHeatScore = (batch) => {
    if (!batch.bid_count) return 0;
    const bidCountScore = Math.min(batch.bid_count * 10, 40);
    const stallCountScore = Math.min((batch.bidder_count || 0) * 8, 30);
    const pricePremiumScore = batch.min_bid_price > 0 
      ? Math.max(0, ((batch.current_highest_bid - batch.min_bid_price) / batch.min_bid_price) * 100)
      : 0;
    const quantityDemandScore = batch.total_quantity > 0
      ? Math.min(((batch.reserved_quantity || 0) / batch.total_quantity) * 30, 30)
      : 0;
    return Math.min(100, Math.round(bidCountScore + stallCountScore + pricePremiumScore + quantityDemandScore));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  const activeAuctions = auctionData?.filter(b => b.auction_status === 'active') || [];
  const endedAuctions = auctionData?.filter(b => b.auction_status === 'ended') || [];
  const settledAuctions = auctionData?.filter(b => b.auction_status === 'settled') || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">抢货配货看板</h1>
          <p className="text-gray-500 mt-1">管理限时拍卖，查看竞价队列，按出价和信用排序配货</p>
        </div>
        <button 
          className="btn btn-primary"
          onClick={loadData}
        >
          🔄 刷新数据
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card p-4">
          <p className="text-gray-500 text-sm">竞拍中</p>
          <p className="text-2xl font-bold text-green-600">{activeAuctions.length}</p>
        </div>
        <div className="card p-4">
          <p className="text-gray-500 text-sm">待结算</p>
          <p className="text-2xl font-bold text-yellow-600">{endedAuctions.length}</p>
        </div>
        <div className="card p-4">
          <p className="text-gray-500 text-sm">已结算</p>
          <p className="text-2xl font-bold text-blue-600">{settledAuctions.length}</p>
        </div>
        <div className="card p-4">
          <p className="text-gray-500 text-sm">总拍卖批次</p>
          <p className="text-2xl font-bold text-gray-700">{auctionData?.length || 0}</p>
        </div>
      </div>

      {activeAuctions.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
            <span className="w-3 h-3 bg-green-500 rounded-full animate-pulse"></span>
            进行中的拍卖
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {activeAuctions.map(batch => {
              const heatScore = calculateHeatScore(batch);
              return (
                <div key={batch.id} className="card p-5 hover:shadow-lg transition-shadow">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-2xl">{batch.category === '车厘子' ? '🍒' : batch.category === '榴莲' ? '🥭' : '🍎'}</span>
                        <h3 className="font-bold text-lg">{batch.category}</h3>
                        {getAuctionStatusBadge(batch.auction_status)}
                      </div>
                      <p className="text-sm text-gray-500">{batch.origin} · {batch.importer_name}</p>
                    </div>
                    {getHeatBadge(heatScore)}
                  </div>

                  <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
                    <div className="bg-gray-50 rounded-lg p-3">
                      <p className="text-gray-500">起拍价</p>
                      <p className="font-bold text-primary-600">¥{batch.min_bid_price}/箱</p>
                    </div>
                    <div className="bg-gray-50 rounded-lg p-3">
                      <p className="text-gray-500">当前最高</p>
                      <p className="font-bold text-red-600">¥{batch.current_highest_bid || batch.min_bid_price}/箱</p>
                    </div>
                    <div className="bg-gray-50 rounded-lg p-3">
                      <p className="text-gray-500">总数量</p>
                      <p className="font-semibold">{batch.total_quantity} 箱</p>
                    </div>
                    <div className="bg-gray-50 rounded-lg p-3">
                      <p className="text-gray-500">已预订</p>
                      <p className="font-semibold">{batch.reserved_quantity || 0} 箱</p>
                    </div>
                  </div>

                  <div className="bg-red-50 rounded-lg p-3 mb-4">
                    <p className="text-xs text-gray-500 mb-1">⏰ 剩余时间</p>
                    <p className="text-xl font-bold text-red-600 font-mono">
                      {getTimeRemaining(batch.auction_end_time)}
                    </p>
                  </div>

                  <div className="flex gap-2 text-xs text-gray-500 mb-4">
                    <span>👥 {batch.bidder_count || 0} 家档口</span>
                    <span>📋 {batch.bid_count || 0} 次出价</span>
                    <span>🔥 热度 {heatScore}</span>
                  </div>

                  <div className="flex gap-2">
                    <button 
                      className="flex-1 btn btn-outline text-sm"
                      onClick={() => handleViewQueue(batch.id)}
                    >
                      查看竞价队列
                    </button>
                    <button 
                      className="flex-1 btn btn-danger text-sm"
                      onClick={() => handleEndAuction(batch.id)}
                    >
                      提前结束
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {endedAuctions.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-gray-900">⏳ 待结算拍卖</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {endedAuctions.map(batch => (
              <div key={batch.id} className="card p-5 border-l-4 border-yellow-400">
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-2xl">{batch.category === '车厘子' ? '🍒' : batch.category === '榴莲' ? '🥭' : '🍎'}</span>
                      <h3 className="font-bold">{batch.category}</h3>
                      {getAuctionStatusBadge(batch.auction_status)}
                    </div>
                    <p className="text-sm text-gray-500">{batch.origin}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 mb-4 text-sm">
                  <div className="bg-gray-50 rounded-lg p-2 text-center">
                    <p className="text-gray-500 text-xs">出价次数</p>
                    <p className="font-bold">{batch.bid_count || 0}</p>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-2 text-center">
                    <p className="text-gray-500 text-xs">最高出价</p>
                    <p className="font-bold text-red-600">¥{batch.current_highest_bid || 0}</p>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-2 text-center">
                    <p className="text-gray-500 text-xs">参与档口</p>
                    <p className="font-bold">{batch.bidder_count || 0}</p>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button 
                    className="flex-1 btn btn-outline text-sm"
                    onClick={() => handleViewQueue(batch.id)}
                  >
                    查看排序队列
                  </button>
                  <button 
                    className="flex-1 btn btn-primary text-sm"
                    onClick={() => handleSettleAuction(batch.id)}
                  >
                    一键结算配货
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-900">📦 可开启拍卖的批次</h2>
        <div className="card overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">批次</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">数量</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">当前售价</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">状态</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {auctionData?.filter(b => b.auction_status === 'inactive' && b.status !== 'expired' && b.status !== 'sold_out').map(batch => (
                <tr key={batch.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <div className="font-medium">{batch.category}</div>
                    <div className="text-sm text-gray-500">{batch.origin}</div>
                  </td>
                  <td className="px-4 py-3">{batch.total_quantity} 箱</td>
                  <td className="px-4 py-3 font-semibold text-primary-600">¥{batch.current_price}/箱</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={batch.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button 
                      className="btn btn-primary text-xs px-3 py-1"
                      onClick={() => handleStartAuction(batch)}
                    >
                      开启拍卖
                    </button>
                  </td>
                </tr>
              ))}
              {auctionData?.filter(b => b.auction_status === 'inactive' && b.status !== 'expired' && b.status !== 'sold_out').length === 0 && (
                <tr>
                  <td colSpan="5" className="px-4 py-8 text-center text-gray-400">
                    暂无可开启拍卖的批次
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {settledAuctions.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-gray-900">✅ 已结算拍卖</h2>
          <div className="card overflow-hidden">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">批次</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">数量</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">最高价</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">出价数</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {settledAuctions.map(batch => (
                  <tr key={batch.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div className="font-medium">{batch.category}</div>
                      <div className="text-sm text-gray-500">{batch.origin}</div>
                    </td>
                    <td className="px-4 py-3">{batch.total_quantity} 箱</td>
                    <td className="px-4 py-3 font-semibold text-red-600">¥{batch.current_highest_bid || 0}/箱</td>
                    <td className="px-4 py-3">{batch.bid_count || 0} 次</td>
                    <td className="px-4 py-3">
                      {getAuctionStatusBadge(batch.auction_status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showStartModal && selectedBatch && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="card p-6 w-full max-w-md">
            <h2 className="text-xl font-bold text-gray-900 mb-4">开启限时拍卖</h2>
            <div className="bg-gray-50 rounded-lg p-4 mb-4">
              <p className="font-semibold">{selectedBatch.category} - {selectedBatch.origin}</p>
              <p className="text-sm text-gray-500">总数量: {selectedBatch.total_quantity} 箱 | 当前售价: ¥{selectedBatch.current_price}/箱</p>
            </div>
            <div className="space-y-4">
              <div>
                <label className="label">拍卖时长（分钟）</label>
                <select className="input" value={auctionDuration} onChange={e => setAuctionDuration(parseInt(e.target.value))}>
                  <option value="30">30分钟</option>
                  <option value="60">1小时</option>
                  <option value="120">2小时</option>
                  <option value="180">3小时</option>
                  <option value="360">6小时</option>
                  <option value="720">12小时</option>
                  <option value="1440">24小时</option>
                </select>
              </div>
              <div>
                <label className="label">起拍价（元/箱）</label>
                <input 
                  type="number" 
                  className="input" 
                  min="0" 
                  step="0.01"
                  value={minBidPrice} 
                  onChange={e => setMinBidPrice(parseFloat(e.target.value) || 0)} 
                />
                <p className="text-xs text-gray-500 mt-1">建议不低于成本价 ¥{selectedBatch.cost_price}</p>
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button className="flex-1 btn btn-secondary" onClick={() => setShowStartModal(false)}>取消</button>
              <button className="flex-1 btn btn-primary" onClick={submitStartAuction}>确认开启</button>
            </div>
          </div>
        </div>
      )}

      {showQueueModal && queueData && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="card p-6 w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold text-gray-900">竞价队列</h2>
              <button className="text-gray-400 hover:text-gray-600" onClick={() => setShowQueueModal(false)}>✕</button>
            </div>
            
            <div className="bg-blue-50 rounded-lg p-4 mb-4">
              <h3 className="font-semibold mb-2">{queueData.batch.category} - {queueData.batch.origin}</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div>
                  <p className="text-gray-500">起拍价</p>
                  <p className="font-bold">¥{queueData.batch.min_bid_price}/箱</p>
                </div>
                <div>
                  <p className="text-gray-500">最高价</p>
                  <p className="font-bold text-red-600">¥{queueData.stats.highestBid}/箱</p>
                </div>
                <div>
                  <p className="text-gray-500">总出价次数</p>
                  <p className="font-bold">{queueData.stats.totalBids}</p>
                </div>
                <div>
                  <p className="text-gray-500">参与档口</p>
                  <p className="font-bold">{queueData.stats.uniqueStalls} 家</p>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-blue-200">
                <p className="text-sm">
                  <span className="text-gray-500">竞价热度: </span>
                  <span className="font-bold text-orange-600">{queueData.stats.heatScore} 分</span>
                  <span className="ml-2 text-gray-500">| 配货将按出价(70%)+信用分(30%)综合排序</span>
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">排名</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">档口</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">信用分</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">出价</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">数量</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">总价</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">综合分</th>
                    <th className="px-3 py-2 text-left text-xs font-medium text-gray-500">状态</th>
                    <th className="px-3 py-2 text-right text-xs font-medium text-gray-500">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {queueData.queue.map((bid, index) => (
                    <tr key={bid.id} className={`${bid.status === 'won' ? 'bg-green-50' : bid.status === 'lost' ? 'bg-red-50' : ''}`}>
                      <td className="px-3 py-2">
                        <span className={`w-6 h-6 inline-flex items-center justify-center rounded-full text-sm font-bold ${
                          index === 0 ? 'bg-yellow-400 text-white' : 
                          index === 1 ? 'bg-gray-300 text-white' : 
                          index === 2 ? 'bg-amber-600 text-white' : 
                          'bg-gray-100 text-gray-600'
                        }`}>
                          {bid.auction_rank || index + 1}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-medium">{bid.stall_name}</p>
                        <p className="text-xs text-gray-500">{bid.contact}</p>
                      </td>
                      <td className="px-3 py-2">
                        <span className={`font-bold ${
                          bid.credit_rating >= 90 ? 'text-green-600' :
                          bid.credit_rating >= 75 ? 'text-blue-600' :
                          bid.credit_rating >= 60 ? 'text-yellow-600' : 'text-red-600'
                        }`}>
                          {bid.credit_rating}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-bold text-primary-600">¥{bid.bid_price}/箱</td>
                      <td className="px-3 py-2">{bid.quantity} 箱</td>
                      <td className="px-3 py-2 font-semibold">¥{bid.total_amount?.toLocaleString()}</td>
                      <td className="px-3 py-2">
                        <span className="font-mono font-bold text-purple-600">{bid.auction_score?.toFixed(1)}</span>
                      </td>
                      <td className="px-3 py-2">
                        {bid.status === 'bidding' && <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded text-xs">竞价中</span>}
                        {bid.status === 'won' && <span className="px-2 py-1 bg-green-100 text-green-700 rounded text-xs">✓ 已得标</span>}
                        {bid.status === 'lost' && <span className="px-2 py-1 bg-red-100 text-red-700 rounded text-xs">✗ 未得标</span>}
                        {bid.status === 'confirmed' && <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded text-xs">✓ 已确认</span>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {bid.status === 'won' && (
                          <button 
                            className="btn btn-primary text-xs px-2 py-1"
                            onClick={() => handleConfirmWin(bid.id)}
                          >
                            确认配货
                          </button>
                        )}
                        {bid.rejection_reason && (
                          <p className="text-xs text-red-500">{bid.rejection_reason}</p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {queueData.batch.auction_status === 'ended' && (
              <div className="mt-4 pt-4 border-t">
                <button 
                  className="w-full btn btn-primary"
                  onClick={() => handleSettleAuction(queueData.batch.id)}
                >
                  一键结算 - 按排序自动配货
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ImporterAuctionBoard;
