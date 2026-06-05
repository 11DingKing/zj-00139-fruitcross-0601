import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { batchAPI, orderAPI } from '../../services/api';
import BatchCard from '../../components/BatchCard';

const StallMarket = () => {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [orderQuantity, setOrderQuantity] = useState(1);
  const [orderPrice, setOrderPrice] = useState(0);
  const [filter, setFilter] = useState('all');
  const location = useLocation();

  useEffect(() => {
    if (location.state?.orderBatchId) {
      const batchId = location.state.orderBatchId;
      loadBatches().then(() => {
        const batch = batches.find(b => b.id === batchId);
        if (batch) {
          handleOrder(batch);
        }
      });
    } else {
      loadBatches();
    }
  }, [location]);

  useEffect(() => {
    loadBatches();
  }, [filter]);

  const loadBatches = async () => {
    try {
      setLoading(true);
      const res = await batchAPI.getOnSaleBatches();
      let data = res.data;
      
      if (filter === 'clearance') {
        data = data.filter(b => b.status === 'clearance');
      } else if (filter === 'selling') {
        data = data.filter(b => b.status === 'selling');
      }
      
      setBatches(data);
      return data;
    } catch (err) {
      console.error('加载在售批次失败:', err);
      return [];
    } finally {
      setLoading(false);
    }
  };

  const handleOrder = (batch) => {
    const available = batch.total_quantity - (batch.sold_quantity || 0);
    setSelectedBatch(batch);
    setOrderQuantity(Math.min(10, available));
    setOrderPrice(batch.current_price);
    setShowOrderModal(true);
  };

  const submitOrder = async () => {
    if (!selectedBatch) return;
    
    try {
      await orderAPI.createOrder({
        batch_id: selectedBatch.id,
        quantity: orderQuantity,
        bid_price: orderPrice
      });
      setShowOrderModal(false);
      loadBatches();
      alert('订单提交成功，等待进口商确认');
    } catch (err) {
      alert(err.response?.data?.error || '下单失败');
    }
  };

  const filters = [
    { value: 'all', label: '全部' },
    { value: 'selling', label: '正常在售' },
    { value: 'clearance', label: '临期促销' },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  const available = selectedBatch ? selectedBatch.total_quantity - (selectedBatch.sold_quantity || 0) : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">水果市场</h1>
        <p className="text-gray-500 mt-1">浏览在售水果，下单采购</p>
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

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {batches.map(batch => (
          <div key={batch.id} className="relative">
            <BatchCard
              batch={batch}
              onClick={() => handleOrder(batch)}
            />
            <button
              className="absolute bottom-5 right-5 btn btn-primary text-sm"
              onClick={(e) => { e.stopPropagation(); handleOrder(batch); }}
            >
              立即下单
            </button>
          </div>
        ))}
        {batches.length === 0 && (
          <div className="col-span-full text-center py-16 text-gray-400">
            <p className="text-4xl mb-2">🏪</p>
            <p>暂无在售水果</p>
          </div>
        )}
      </div>

      {showOrderModal && selectedBatch && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="card p-6 w-full max-w-md">
            <h2 className="text-xl font-bold text-gray-900 mb-4">提交订单</h2>
            
            <div className="bg-gray-50 rounded-lg p-4 mb-4">
              <div className="flex items-center gap-3 mb-2">
                <span className="text-3xl">{selectedBatch.category === '榴莲' ? '🥭' : selectedBatch.category === '山竹' ? '🍇' : '🍎'}</span>
                <div>
                  <p className="font-semibold">{selectedBatch.category}</p>
                  <p className="text-sm text-gray-500">{selectedBatch.origin} · {selectedBatch.importer_name}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-3 text-sm">
                <div>
                  <p className="text-gray-500">当前售价</p>
                  <p className="font-semibold text-primary-600">¥{selectedBatch.current_price}/箱</p>
                </div>
                <div>
                  <p className="text-gray-500">可售数量</p>
                  <p className="font-semibold">{available} 箱</p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="label">采购数量（箱）</label>
                <input
                  type="number"
                  className="input"
                  min="1"
                  max={available}
                  value={orderQuantity}
                  onChange={(e) => setOrderQuantity(Math.min(available, Math.max(1, parseInt(e.target.value) || 1)))}
                />
              </div>
              <div>
                <label className="label">您的出价（元/箱）</label>
                <input
                  type="number"
                  className="input"
                  min="0"
                  step="0.01"
                  value={orderPrice}
                  onChange={(e) => setOrderPrice(parseFloat(e.target.value) || 0)}
                />
                {orderPrice < selectedBatch.cost_price && (
                  <p className="text-orange-500 text-xs mt-1">
                    💡 建议出价不低于成本价 ¥{selectedBatch.cost_price}，更容易被确认
                  </p>
                )}
              </div>
            </div>

            <div className="bg-green-50 rounded-lg p-4 mt-4">
              <div className="flex justify-between items-center">
                <span className="text-gray-600">订单总价</span>
                <span className="text-2xl font-bold text-primary-600">
                  ¥{(orderPrice * orderQuantity).toLocaleString()}
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-1">
                预计毛利: ¥{((orderPrice - selectedBatch.cost_price) * orderQuantity).toLocaleString()}（按成本价估算）
              </p>
            </div>

            <div className="flex gap-3 mt-6">
              <button className="flex-1 btn btn-secondary" onClick={() => setShowOrderModal(false)}>取消</button>
              <button className="flex-1 btn btn-primary" onClick={submitOrder}>提交订单</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StallMarket;
