import { useState, useEffect } from 'react';
import { auctionAPI } from '../../services/api';

const StallAuctionMarket = () => {
  const [auctions, setAuctions] = useState([]);
  const [myBids, setMyBids] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showBidModal, setShowBidModal] = useState(false);
  const [selectedAuction, setSelectedAuction] = useState(null);
  const [bidQuantity, setBidQuantity] = useState(1);
  const [bidPrice, setBidPrice] = useState(0);
  const [now, setNow] = useState(new Date());
  const [activeTab, setActiveTab] = useState('active');

  useEffect(() => {
    loadData();
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [auctionsRes, bidsRes] = await Promise.all([
        auctionAPI.getAuctionBatches(),
        auctionAPI.getStallBids()
      ]);
      setAuctions(auctionsRes.data);
      setMyBids(bidsRes.data);
    } catch (err) {
      console.error('加载数据失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleBid = (auction) => {
    const available = auction.total_quantity - (auction.reserved_quantity || 0);
    setSelectedAuction(auction);
    setBidQuantity(Math.min(10, available));
    setBidPrice(Math.max(auction.min_bid_price, auction.current_highest_bid || auction.min_bid_price));
    setShowBidModal(true);
  };

  const submitBid = async () => {
    if (!selectedAuction) return;
    
    try {
      await auctionAPI.placeBid({
        batch_id: selectedAuction.id,
        quantity: bidQuantity,
        bid_price: bidPrice
      });
      setShowBidModal(false);
      loadData();
      alert('出价成功！');
    } catch (err) {
      alert(err.response?.data?.error || '出价失败');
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

  const getMyBidForAuction = (batchId) => {
    return myBids.find(b => b.batch_id === batchId && b.status !== 'lost');
  };

  const getBidStatusBadge = (status) => {
    const styles = {
      bidding: 'bg-blue-100 text-blue-700',
      won: 'bg-green-100 text-green-700',
      lost: 'bg-red-100 text-red-700',
      confirmed: 'bg-purple-100 text-purple-700'
    };
    const labels = {
      bidding: '竞价中',
      won: '🎉 已得标',
      lost: '未得标',
      confirmed: '已确认'
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status] || 'bg-gray-100 text-gray-700'}`}>
        {labels[status] || status}
      </span>
    );
  };

  const getAuctionStatusBadge = (status) => {
    const styles = {
      active: 'bg-green-100 text-green-800',
      ended: 'bg-yellow-100 text-yellow-800',
      settled: 'bg-blue-100 text-blue-800'
    };
    const labels = {
      active: '🔥 竞拍中',
      ended: '⏳ 已结束',
      settled: '✅ 已结算'
    };
    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status] || 'bg-gray-100 text-gray-800'}`}>
        {labels[status] || status}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  const activeAuctions = auctions.filter(a => a.auction_status === 'active');
  const endedAuctions = auctions.filter(a => a.auction_status === 'ended' || a.auction_status === 'settled');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">限时抢货</h1>
        <p className="text-gray-500 mt-1">参与限时拍卖，出价抢货，信用分越高越有优势</p>
      </div>

      <div className="flex gap-2 border-b">
        <button
          className={`px-4 py-2 font-medium ${activeTab === 'active' ? 'text-primary-600 border-b-2 border-primary-600' : 'text-gray-500'}`}
          onClick={() => setActiveTab('active')}
        >
          进行中 ({activeAuctions.length})
        </button>
        <button
          className={`px-4 py-2 font-medium ${activeTab === 'ended' ? 'text-primary-600 border-b-2 border-primary-600' : 'text-gray-500'}`}
          onClick={() => setActiveTab('ended')}
        >
          已结束 ({endedAuctions.length})
        </button>
        <button
          className={`px-4 py-2 font-medium ${activeTab === 'mybids' ? 'text-primary-600 border-b-2 border-primary-600' : 'text-gray-500'}`}
          onClick={() => setActiveTab('mybids')}
        >
          我的出价 ({myBids.length})
        </button>
      </div>

      {activeTab === 'active' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeAuctions.map(auction => {
            const myBid = getMyBidForAuction(auction.id);
            const available = auction.total_quantity - (auction.reserved_quantity || 0);
            return (
              <div key={auction.id} className="card p-5 hover:shadow-lg transition-shadow relative overflow-hidden">
                <div className="absolute top-0 right-0 bg-gradient-to-l from-primary-600 to-primary-500 text-white px-3 py-1 text-xs font-medium">
                  {getAuctionStatusBadge(auction.auction_status)}
                </div>

                <div className="mb-4">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-3xl">{auction.category === '车厘子' ? '🍒' : auction.category === '榴莲' ? '🥭' : '🍎'}</span>
                    <h3 className="font-bold text-lg">{auction.category}</h3>
                  </div>
                  <p className="text-sm text-gray-500">{auction.origin} · {auction.importer_name}</p>
                </div>

                <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
                  <div className="bg-gray-50 rounded-lg p-3">
                    <p className="text-gray-500 text-xs">起拍价</p>
                    <p className="font-bold text-primary-600">¥{auction.min_bid_price}/箱</p>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-3">
                    <p className="text-gray-500 text-xs">当前最高</p>
                    <p className="font-bold text-red-600">¥{auction.current_highest_bid || auction.min_bid_price}/箱</p>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-3">
                    <p className="text-gray-500 text-xs">总数量</p>
                    <p className="font-semibold">{auction.total_quantity} 箱</p>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-3">
                    <p className="text-gray-500 text-xs">剩余可拍</p>
                    <p className="font-semibold">{available} 箱</p>
                  </div>
                </div>

                <div className="bg-red-50 rounded-lg p-3 mb-4">
                  <p className="text-xs text-gray-500 mb-1">⏰ 距结束</p>
                  <p className="text-xl font-bold text-red-600 font-mono">
                    {getTimeRemaining(auction.auction_end_time)}
                  </p>
                </div>

                <div className="flex gap-3 text-xs text-gray-500 mb-4">
                  <span>👥 {auction.bidder_count || 0} 人参与</span>
                  <span>📋 {auction.bid_count || 0} 次出价</span>
                </div>

                {myBid && (
                  <div className="bg-blue-50 rounded-lg p-3 mb-4">
                    <p className="text-xs text-gray-500">我的出价</p>
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-blue-600">¥{myBid.bid_price}/箱 × {myBid.quantity}箱</span>
                      {getBidStatusBadge(myBid.status)}
                    </div>
                  </div>
                )}

                {available > 0 && (
                  <button 
                    className="w-full btn btn-primary"
                    onClick={() => handleBid(auction)}
                  >
                    {myBid ? '💰 再次出价' : '💰 立即出价抢货'}
                  </button>
                )}

                {available <= 0 && (
                  <div className="text-center py-2 text-gray-400">
                    已被抢订完毕
                  </div>
                )}
              </div>
            );
          })}
          {activeAuctions.length === 0 && (
            <div className="col-span-full text-center py-16 text-gray-400">
              <p className="text-4xl mb-2">⏰</p>
              <p>暂无进行中的拍卖</p>
              <p className="text-sm">请稍后再来看看</p>
            </div>
          )}
        </div>
      )}

      {activeTab === 'ended' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {endedAuctions.map(auction => {
            const myBid = getMyBidForAuction(auction.id);
            return (
              <div key={auction.id} className="card p-5 opacity-80">
                <div className="flex justify-between items-start mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{auction.category === '车厘子' ? '🍒' : auction.category === '榴莲' ? '🥭' : '🍎'}</span>
                    <div>
                      <h3 className="font-bold">{auction.category}</h3>
                      <p className="text-xs text-gray-500">{auction.origin}</p>
                    </div>
                  </div>
                  {getAuctionStatusBadge(auction.auction_status)}
                </div>

                <div className="grid grid-cols-2 gap-2 text-sm mb-3">
                  <div>
                    <p className="text-gray-500 text-xs">起拍价</p>
                    <p className="font-semibold">¥{auction.min_bid_price}/箱</p>
                  </div>
                  <div>
                    <p className="text-gray-500 text-xs">成交价</p>
                    <p className="font-bold text-red-600">¥{auction.current_highest_bid || 0}/箱</p>
                  </div>
                </div>

                <div className="flex gap-2 text-xs text-gray-500 mb-3">
                  <span>{auction.bid_count || 0} 次出价</span>
                  <span>{auction.bidder_count || 0} 人参与</span>
                </div>

                {myBid && (
                  <div className={`rounded-lg p-3 ${myBid.status === 'won' || myBid.status === 'confirmed' ? 'bg-green-50' : 'bg-gray-50'}`}>
                    <p className="text-xs text-gray-500">我的出价结果</p>
                    <div className="flex justify-between items-center mt-1">
                      <span className="font-medium">¥{myBid.bid_price}/箱 × {myBid.quantity}箱</span>
                      {getBidStatusBadge(myBid.status)}
                    </div>
                    {myBid.rejection_reason && (
                      <p className="text-xs text-red-500 mt-1">{myBid.rejection_reason}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {endedAuctions.length === 0 && (
            <div className="col-span-full text-center py-16 text-gray-400">
              <p className="text-4xl mb-2">📭</p>
              <p>暂无已结束的拍卖</p>
            </div>
          )}
        </div>
      )}

      {activeTab === 'mybids' && (
        <div className="card overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">商品</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">我的出价</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">数量</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">总价</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">拍卖状态</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">结果</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {myBids.map(bid => (
                <tr key={bid.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <div className="font-medium">{bid.category}</div>
                    <div className="text-xs text-gray-500">{bid.origin} · {bid.importer_name}</div>
                  </td>
                  <td className="px-4 py-3 font-semibold text-primary-600">¥{bid.bid_price}/箱</td>
                  <td className="px-4 py-3">{bid.quantity} 箱</td>
                  <td className="px-4 py-3 font-medium">¥{(bid.bid_price * bid.quantity).toLocaleString()}</td>
                  <td className="px-4 py-3">
                    {getAuctionStatusBadge(bid.auction_status)}
                  </td>
                  <td className="px-4 py-3">
                    {getBidStatusBadge(bid.status)}
                    {bid.rejection_reason && (
                      <p className="text-xs text-red-500 mt-1">{bid.rejection_reason}</p>
                    )}
                  </td>
                </tr>
              ))}
              {myBids.length === 0 && (
                <tr>
                  <td colSpan="6" className="px-4 py-12 text-center text-gray-400">
                    <p className="text-4xl mb-2">📝</p>
                    <p>暂无出价记录</p>
                    <p className="text-sm">去「进行中」看看有没有感兴趣的商品</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {showBidModal && selectedAuction && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="card p-6 w-full max-w-md">
            <h2 className="text-xl font-bold text-gray-900 mb-4">出价抢货</h2>
            
            <div className="bg-gray-50 rounded-lg p-4 mb-4">
              <div className="flex items-center gap-3 mb-2">
                <span className="text-3xl">{selectedAuction.category === '车厘子' ? '🍒' : selectedAuction.category === '榴莲' ? '🥭' : '🍎'}</span>
                <div>
                  <p className="font-semibold">{selectedAuction.category}</p>
                  <p className="text-sm text-gray-500">{selectedAuction.origin} · {selectedAuction.importer_name}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-3 text-sm">
                <div>
                  <p className="text-gray-500">起拍价</p>
                  <p className="font-semibold text-primary-600">¥{selectedAuction.min_bid_price}/箱</p>
                </div>
                <div>
                  <p className="text-gray-500">当前最高</p>
                  <p className="font-semibold text-red-600">¥{selectedAuction.current_highest_bid || selectedAuction.min_bid_price}/箱</p>
                </div>
                <div>
                  <p className="text-gray-500">剩余可拍</p>
                  <p className="font-semibold">{selectedAuction.total_quantity - (selectedAuction.reserved_quantity || 0)} 箱</p>
                </div>
                <div>
                  <p className="text-gray-500">距结束</p>
                  <p className="font-semibold text-red-600">{getTimeRemaining(selectedAuction.auction_end_time)}</p>
                </div>
              </div>
            </div>

            <div className="bg-yellow-50 rounded-lg p-3 mb-4 text-sm">
              <p className="text-yellow-800">💡 出价越高、信用分越高，越容易得标！</p>
              <p className="text-yellow-700 text-xs mt-1">综合评分 = 出价溢价(70%) + 信用分(30%)</p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="label">抢货数量（箱）</label>
                <input
                  type="number"
                  className="input"
                  min="1"
                  max={selectedAuction.total_quantity - (selectedAuction.reserved_quantity || 0)}
                  value={bidQuantity}
                  onChange={(e) => setBidQuantity(Math.min(
                    selectedAuction.total_quantity - (selectedAuction.reserved_quantity || 0),
                    Math.max(1, parseInt(e.target.value) || 1)
                  ))}
                />
              </div>
              <div>
                <label className="label">我的出价（元/箱）</label>
                <input
                  type="number"
                  className="input"
                  min={selectedAuction.min_bid_price}
                  step="0.01"
                  value={bidPrice}
                  onChange={(e) => setBidPrice(parseFloat(e.target.value) || 0)}
                />
                {bidPrice < selectedAuction.min_bid_price && (
                  <p className="text-red-500 text-xs mt-1">⚠️ 出价不能低于起拍价 ¥{selectedAuction.min_bid_price}</p>
                )}
                {bidPrice > 0 && bidPrice >= selectedAuction.min_bid_price && (
                  <p className="text-green-600 text-xs mt-1">
                    💰 超出起拍价 {((bidPrice - selectedAuction.min_bid_price) / selectedAuction.min_bid_price * 100).toFixed(1)}%
                  </p>
                )}
              </div>
            </div>

            <div className="bg-green-50 rounded-lg p-4 mt-4">
              <div className="flex justify-between items-center">
                <span className="text-gray-600">订单总价</span>
                <span className="text-2xl font-bold text-primary-600">
                  ¥{(bidPrice * bidQuantity).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button className="flex-1 btn btn-secondary" onClick={() => setShowBidModal(false)}>取消</button>
              <button 
                className="flex-1 btn btn-primary" 
                onClick={submitBid}
                disabled={bidPrice < selectedAuction.min_bid_price}
              >
                确认出价
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StallAuctionMarket;
