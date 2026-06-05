import { useState, useEffect } from 'react';
import { auctionAPI } from '../../services/api';

const StallCredit = () => {
  const [creditStats, setCreditStats] = useState(null);
  const [creditHistory, setCreditHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [statsRes, historyRes] = await Promise.all([
        auctionAPI.getCredit(),
        auctionAPI.getCreditHistory()
      ]);
      setCreditStats(statsRes.data);
      setCreditHistory(historyRes.data);
    } catch (err) {
      console.error('加载信用数据失败:', err);
    } finally {
      setLoading(false);
    }
  };

  const getLevelColor = (level) => {
    const colors = {
      'S': 'from-purple-500 to-purple-700',
      'A': 'from-green-500 to-green-700',
      'B': 'from-blue-500 to-blue-700',
      'C': 'from-yellow-500 to-yellow-700',
      'D': 'from-red-500 to-red-700'
    };
    return colors[level] || colors['C'];
  };

  const getLevelBg = (level) => {
    const colors = {
      'S': 'bg-purple-100 text-purple-800',
      'A': 'bg-green-100 text-green-800',
      'B': 'bg-blue-100 text-blue-800',
      'C': 'bg-yellow-100 text-yellow-800',
      'D': 'bg-red-100 text-red-800'
    };
    return colors[level] || colors['C'];
  };

  const getCreditScoreColor = (score) => {
    if (score >= 90) return 'text-green-600';
    if (score >= 75) return 'text-blue-600';
    if (score >= 60) return 'text-yellow-600';
    return 'text-red-600';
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
        <h1 className="text-2xl font-bold text-gray-900">我的信用分</h1>
        <p className="text-gray-500 mt-1">信用分影响拍卖排序，越高越容易得标</p>
      </div>

      {creditStats && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className={`card p-6 bg-gradient-to-br ${getLevelColor(creditStats.level.level)} text-white`}>
            <div className="flex justify-between items-start">
              <div>
                <p className="text-white/80 text-sm">当前信用等级</p>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-5xl font-bold">{creditStats.level.level}</span>
                  <span className="text-white/80">{creditStats.level.label}</span>
                </div>
              </div>
              <div className="text-right">
                <p className="text-white/80 text-sm">信用分</p>
                <p className="text-3xl font-bold mt-1">{creditStats.currentRating}</p>
              </div>
            </div>
            <div className="mt-6 pt-6 border-t border-white/20">
              <div className="flex justify-between items-center text-sm">
                <span className="text-white/80">近30天变动</span>
                <span className={`font-bold ${creditStats.recentChange >= 0 ? 'text-green-200' : 'text-red-200'}`}>
                  {creditStats.recentChange >= 0 ? '+' : ''}{creditStats.recentChange} 分
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 space-y-4">
            <div className="card p-6">
              <h3 className="font-semibold text-gray-900 mb-4">信用分权益</h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-gray-50 rounded-lg p-4">
                  <div className="text-2xl mb-2">🎯</div>
                  <p className="font-medium text-gray-900">拍卖加权</p>
                  <p className="text-sm text-gray-500">信用分占综合评分30%</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-4">
                  <div className="text-2xl mb-2">⚡</div>
                  <p className="font-medium text-gray-900">优先得标</p>
                  <p className="text-sm text-gray-500">同分情况下信用高优先</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-4">
                  <div className="text-2xl mb-2">🎁</div>
                  <p className="font-medium text-gray-900">履约奖励</p>
                  <p className="text-sm text-gray-500">完成订单可获信用分加成</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-4">
                  <div className="text-2xl mb-2">⚠️</div>
                  <p className="font-medium text-gray-900">违约扣减</p>
                  <p className="text-sm text-gray-500">失约将扣除信用分</p>
                </div>
              </div>
            </div>

            <div className="card p-6">
              <h3 className="font-semibold text-gray-900 mb-4">评分规则</h3>
              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-3">
                  <span className="text-green-500 mt-0.5">✓</span>
                  <div>
                    <p className="font-medium text-gray-900">完成订单</p>
                    <p className="text-gray-500">每完成一笔订单 +2分，高溢价订单额外 +1~2分</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <span className="text-red-500 mt-0.5">✗</span>
                  <div>
                    <p className="font-medium text-gray-900">订单被拒</p>
                    <p className="text-gray-500">订单确认后未履约 -3分</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <span className="text-red-500 mt-0.5">✗</span>
                  <div>
                    <p className="font-medium text-gray-900">得标不取</p>
                    <p className="text-gray-500">拍卖得标后不确认 -5分</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100">
          <h3 className="font-semibold text-gray-900">信用分变动记录</h3>
        </div>
        <div className="divide-y divide-gray-100">
          {creditHistory.map((record, index) => (
            <div key={record.id || index} className="px-6 py-4 hover:bg-gray-50">
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-medium text-gray-900">{record.reason}</p>
                  {record.category && (
                    <p className="text-sm text-gray-500 mt-1">
                      {record.category} - 订单 #{record.order_id}
                    </p>
                  )}
                  <p className="text-xs text-gray-400 mt-1">
                    {new Date(record.created_at).toLocaleString('zh-CN')}
                  </p>
                </div>
                <div className="text-right">
                  <span className={`font-bold text-lg ${record.change_amount > 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {record.change_display}
                  </span>
                  <p className="text-sm text-gray-500 mt-1">
                    当前: <span className={`font-semibold ${getCreditScoreColor(record.new_rating)}`}>{record.new_rating}</span>
                  </p>
                </div>
              </div>
            </div>
          ))}
          {creditHistory.length === 0 && (
            <div className="px-6 py-12 text-center text-gray-400">
              <p className="text-4xl mb-2">📊</p>
              <p>暂无信用变动记录</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default StallCredit;
