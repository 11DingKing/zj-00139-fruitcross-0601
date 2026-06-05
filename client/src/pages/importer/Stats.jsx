import { useState, useEffect } from 'react';
import { statsAPI } from '../../services/api';
import StatCard from '../../components/StatCard';
import { StatusBadge } from '../../components/Layout';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

const COLORS = ['#22c55e', '#eab308', '#f97316', '#ef4444', '#8b5cf6', '#3b82f6'];

const ImporterStats = () => {
  const [overview, setOverview] = useState(null);
  const [categories, setCategories] = useState([]);
  const [profitRanking, setProfitRanking] = useState([]);
  const [lossRanking, setLossRanking] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [overviewRes, categoriesRes, profitRes, lossRes] = await Promise.all([
        statsAPI.getOverview(),
        statsAPI.getCategories(),
        statsAPI.getProfitRanking(),
        statsAPI.getLossRanking()
      ]);
      setOverview(overviewRes.data);
      setCategories(categoriesRes.data);
      setProfitRanking(profitRes.data);
      setLossRanking(lossRes.data);
    } catch (err) {
      console.error('加载统计数据失败:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  const pieData = categories.map(c => ({
    name: c.category,
    value: c.total_quantity
  }));

  const barData = categories.map(c => ({
    name: c.category,
    进货量: c.total_quantity,
    动销量: c.sold_quantity
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">数据统计</h1>
        <p className="text-gray-500 mt-1">查看您的业务数据统计和分析</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard title="总批次" value={overview?.totalBatches || 0} icon="📦" />
        <StatCard title="在售批次" value={overview?.onSaleBatches || 0} icon="🏪" />
        <StatCard title="临期促销" value={overview?.clearanceBatches || 0} icon="🔥" subtitle={`过期 ${overview?.expiredBatches || 0} 批`} />
        <StatCard title="库存周转率" value={overview?.turnoverRate + '%'} icon="📈" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">各品类进货量/动销量</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="name" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Bar dataKey="进货量" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="动销量" fill="#22c55e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">品类占比</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {categories.map((cat, idx) => (
          <div key={cat.category} className="card p-5">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: COLORS[idx % COLORS.length] + '20' }}>
                <span style={{ color: COLORS[idx % COLORS.length] }}>
                  {cat.category === '榴莲' ? '🥭' : cat.category === '山竹' ? '🍇' : '🍎'}
                </span>
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">{cat.category}</h3>
                <p className="text-xs text-gray-500">{cat.batch_count} 个批次</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-gray-500">进货量</p>
                <p className="font-semibold">{cat.total_quantity} 箱</p>
              </div>
              <div>
                <p className="text-gray-500">动销量</p>
                <p className="font-semibold text-green-600">{cat.sold_quantity} 箱</p>
              </div>
              <div>
                <p className="text-gray-500">动销率</p>
                <p className="font-semibold text-primary-600">{cat.turnoverRate}%</p>
              </div>
              <div>
                <p className="text-gray-500">毛利</p>
                <p className="font-semibold text-green-600">¥{cat.total_profit?.toLocaleString() || 0}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">🏆 毛利排行</h2>
          <div className="space-y-3">
            {profitRanking.slice(0, 8).map((batch, idx) => (
              <div key={batch.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
                <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${
                  idx === 0 ? 'bg-yellow-100 text-yellow-700' :
                  idx === 1 ? 'bg-gray-100 text-gray-700' :
                  idx === 2 ? 'bg-orange-100 text-orange-700' :
                  'bg-gray-50 text-gray-500'
                }`}>
                  {idx + 1}
                </span>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{batch.category}</span>
                    <span className="text-xs text-gray-400">{batch.origin}</span>
                  </div>
                  <div className="text-xs text-gray-500">动销率 {batch.turnoverRate}%</div>
                </div>
                <div className="text-right">
                  <p className={`font-semibold ${batch.netProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {batch.netProfit >= 0 ? '+' : ''}¥{batch.netProfit?.toLocaleString() || 0}
                  </p>
                </div>
              </div>
            ))}
            {profitRanking.length === 0 && (
              <p className="text-center text-gray-400 py-8">暂无数据</p>
            )}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">📉 损耗排行</h2>
          <div className="space-y-3">
            {lossRanking.slice(0, 8).map((batch, idx) => (
              <div key={batch.id} className="flex items-center gap-3 p-3 bg-red-50 rounded-lg">
                <span className="w-8 h-8 rounded-full bg-red-100 text-red-700 flex items-center justify-center text-sm font-bold">
                  {idx + 1}
                </span>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{batch.category}</span>
                    <span className="text-xs text-gray-400">{batch.origin}</span>
                  </div>
                  <div className="text-xs text-gray-500">
                    损耗 {batch.loss_quantity} 箱 · 损耗率 {batch.lossRate}%
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-red-600">
                    -¥{batch.total_loss?.toLocaleString() || 0}
                  </p>
                </div>
              </div>
            ))}
            {lossRanking.length === 0 && (
              <p className="text-center text-gray-400 py-8">暂无损耗数据</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImporterStats;
