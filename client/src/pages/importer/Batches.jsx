import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { batchAPI } from '../../services/api';
import BatchCard from '../../components/BatchCard';

const ImporterBatches = () => {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showPriceModal, setShowPriceModal] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [filter, setFilter] = useState('all');
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (location.state?.showCreate) {
      setShowCreateModal(true);
    }
  }, [location]);

  const [formData, setFormData] = useState({
    category: '榴莲',
    origin: '泰国',
    arrival_date: new Date().toISOString().split('T')[0],
    total_quantity: 100,
    shelf_life_days: 15,
    remaining_shelf_life: 12,
    cost_price: 280,
    current_price: 350
  });

  const [newPrice, setNewPrice] = useState(0);

  useEffect(() => {
    loadBatches();
  }, [filter]);

  const loadBatches = async () => {
    try {
      setLoading(true);
      const params = filter !== 'all' ? { status: filter } : {};
      const res = await batchAPI.getBatches(params);
      setBatches(res.data);
    } catch (err) {
      console.error('加载批次失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await batchAPI.createBatch(formData);
      setShowCreateModal(false);
      loadBatches();
      setFormData({
        category: '榴莲',
        origin: '泰国',
        arrival_date: new Date().toISOString().split('T')[0],
        total_quantity: 100,
        shelf_life_days: 15,
        remaining_shelf_life: 12,
        cost_price: 280,
        current_price: 350
      });
    } catch (err) {
      alert(err.response?.data?.error || '创建失败');
    }
  };

  const handleToggleSale = async (id, is_on_sale) => {
    try {
      await batchAPI.toggleSale(id, is_on_sale);
      loadBatches();
    } catch (err) {
      alert(err.response?.data?.error || '操作失败');
    }
  };

  const handleUpdatePrice = (batch) => {
    setSelectedBatch(batch);
    setNewPrice(batch.current_price);
    setShowPriceModal(true);
  };

  const submitUpdatePrice = async () => {
    try {
      await batchAPI.updatePrice(selectedBatch.id, newPrice);
      setShowPriceModal(false);
      loadBatches();
    } catch (err) {
      alert(err.response?.data?.error || '调价失败');
    }
  };

  const filters = [
    { value: 'all', label: '全部' },
    { value: 'selling', label: '在售' },
    { value: 'clearance', label: '临期促销' },
    { value: 'sold_out', label: '已售罄' },
    { value: 'expired', label: '已过期' },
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">批次管理</h1>
          <p className="text-gray-500 mt-1">管理您的进口水果批次，登记、上架、调价</p>
        </div>
        <button 
          className="btn btn-primary"
          onClick={() => setShowCreateModal(true)}
        >
          + 登记新批次
        </button>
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
          <BatchCard
            key={batch.id}
            batch={batch}
            onClick={() => navigate(`/importer/batches/${batch.id}`)}
            showActions
            onToggleSale={handleToggleSale}
            onUpdatePrice={handleUpdatePrice}
          />
        ))}
        {batches.length === 0 && (
          <div className="col-span-full text-center py-16 text-gray-400">
            <p className="text-4xl mb-2">📦</p>
            <p>暂无批次数据</p>
            <button 
              className="btn btn-primary mt-4"
              onClick={() => setShowCreateModal(true)}
            >
              登记第一批水果
            </button>
          </div>
        )}
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="card p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-gray-900 mb-4">登记新批次</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">品类</label>
                  <select className="input" value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})}>
                    <option value="榴莲">榴莲</option>
                    <option value="山竹">山竹</option>
                    <option value="芒果">芒果</option>
                    <option value="椰子">椰子</option>
                    <option value="菠萝蜜">菠萝蜜</option>
                    <option value="火龙果">火龙果</option>
                  </select>
                </div>
                <div>
                  <label className="label">产地</label>
                  <select className="input" value={formData.origin} onChange={e => setFormData({...formData, origin: e.target.value})}>
                    <option value="泰国">泰国</option>
                    <option value="马来西亚">马来西亚</option>
                    <option value="越南">越南</option>
                    <option value="菲律宾">菲律宾</option>
                    <option value="印尼">印尼</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">到岸日期</label>
                <input type="date" className="input" value={formData.arrival_date} onChange={e => setFormData({...formData, arrival_date: e.target.value})} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">总数量（箱）</label>
                  <input type="number" className="input" min="1" value={formData.total_quantity} onChange={e => setFormData({...formData, total_quantity: parseInt(e.target.value) || 0})} />
                </div>
                <div>
                  <label className="label">总保鲜期（天）</label>
                  <input type="number" className="input" min="1" value={formData.shelf_life_days} onChange={e => setFormData({...formData, shelf_life_days: parseInt(e.target.value) || 0})} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">剩余保鲜期（天）</label>
                  <input type="number" className="input" min="0" value={formData.remaining_shelf_life} onChange={e => setFormData({...formData, remaining_shelf_life: parseInt(e.target.value) || 0})} />
                </div>
                <div></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">到岸成本价（元/箱）</label>
                  <input type="number" className="input" min="0" step="0.01" value={formData.cost_price} onChange={e => setFormData({...formData, cost_price: parseFloat(e.target.value) || 0})} />
                </div>
                <div>
                  <label className="label">销售指导价（元/箱）</label>
                  <input type="number" className="input" min="0" step="0.01" value={formData.current_price} onChange={e => setFormData({...formData, current_price: parseFloat(e.target.value) || 0})} />
                </div>
              </div>
              <div className="flex gap-3 pt-4">
                <button type="button" className="flex-1 btn btn-secondary" onClick={() => setShowCreateModal(false)}>取消</button>
                <button type="submit" className="flex-1 btn btn-primary">登记录入</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPriceModal && selectedBatch && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="card p-6 w-full max-w-md">
            <h2 className="text-xl font-bold text-gray-900 mb-4">调整售价</h2>
            <div className="mb-4">
              <p className="text-gray-600">{selectedBatch.category} - {selectedBatch.origin}</p>
              <p className="text-sm text-gray-500">当前售价: ¥{selectedBatch.current_price}/箱</p>
              <p className="text-sm text-gray-500">成本价: ¥{selectedBatch.cost_price}/箱</p>
            </div>
            <div className="mb-6">
              <label className="label">新售价（元/箱）</label>
              <input type="number" className="input" min="0" step="0.01" value={newPrice} onChange={e => setNewPrice(parseFloat(e.target.value) || 0)} />
              {newPrice < selectedBatch.cost_price && (
                <p className="text-red-500 text-sm mt-1">⚠️ 售价低于成本价</p>
              )}
            </div>
            <div className="flex gap-3">
              <button className="flex-1 btn btn-secondary" onClick={() => setShowPriceModal(false)}>取消</button>
              <button className="flex-1 btn btn-primary" onClick={submitUpdatePrice}>确认调价</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ImporterBatches;
