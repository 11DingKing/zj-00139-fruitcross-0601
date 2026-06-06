import { useState, useEffect } from "react";
import { statsAPI, settlementAPI } from "../../services/api";
import StatCard from "../../components/StatCard";
import { StatusBadge } from "../../components/Layout";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend,
} from "recharts";

const COLORS = [
  "#22c55e",
  "#eab308",
  "#f97316",
  "#ef4444",
  "#8b5cf6",
  "#3b82f6",
];

const ImporterStats = () => {
  const [overview, setOverview] = useState(null);
  const [categories, setCategories] = useState([]);
  const [profitRanking, setProfitRanking] = useState([]);
  const [lossRanking, setLossRanking] = useState([]);
  const [auctionHeat, setAuctionHeat] = useState([]);
  const [auctionFulfillment, setAuctionFulfillment] = useState(null);
  const [stallSettlement, setStallSettlement] = useState(null);
  const [settlementOverview, setSettlementOverview] = useState(null);
  const [periods, setPeriods] = useState([]);
  const [selectedPeriod, setSelectedPeriod] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("overview");

  useEffect(() => {
    loadData();
    loadPeriods();
  }, []);

  useEffect(() => {
    if (activeTab === "settlement") {
      loadSettlementData();
    }
  }, [activeTab, selectedPeriod]);

  const loadPeriods = async () => {
    try {
      const res = await statsAPI.getSettlementOverview();
      setSettlementOverview(res.data);
      const periodsRes = await settlementAPI.getPeriods();
      setPeriods(periodsRes.data);
      if (periodsRes.data.length > 0) {
        setSelectedPeriod(periodsRes.data[0].id);
      }
    } catch (err) {
      console.error("加载结算周期失败:", err);
    }
  };

  const loadSettlementData = async () => {
    try {
      setLoading(true);
      const params = selectedPeriod ? { period_id: selectedPeriod } : {};
      const res = await statsAPI.getStallsSettlement(params);
      setStallSettlement(res.data);
    } catch (err) {
      console.error("加载档口结算统计失败:", err);
    } finally {
      setLoading(false);
    }
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [
        overviewRes,
        categoriesRes,
        profitRes,
        lossRes,
        heatRes,
        fulfillmentRes,
      ] = await Promise.all([
        statsAPI.getOverview(),
        statsAPI.getCategories(),
        statsAPI.getProfitRanking(),
        statsAPI.getLossRanking(),
        statsAPI.getAuctionHeat(),
        statsAPI.getAuctionFulfillment(),
      ]);
      setOverview(overviewRes.data);
      setCategories(categoriesRes.data);
      setProfitRanking(profitRes.data);
      setLossRanking(lossRes.data);
      setAuctionHeat(heatRes.data);
      setAuctionFulfillment(fulfillmentRes.data);
    } catch (err) {
      console.error("加载统计数据失败:", err);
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

  const pieData = categories.map((c) => ({
    name: c.category,
    value: c.total_quantity,
  }));

  const barData = categories.map((c) => ({
    name: c.category,
    进货量: c.total_quantity,
    动销量: c.sold_quantity,
  }));

  const getHeatLevel = (score) => {
    if (score >= 80) return { label: "火爆", color: "bg-red-100 text-red-700" };
    if (score >= 50)
      return { label: "热烈", color: "bg-orange-100 text-orange-700" };
    if (score >= 20)
      return { label: "温和", color: "bg-yellow-100 text-yellow-700" };
    return { label: "冷淡", color: "bg-gray-100 text-gray-600" };
  };

  const heatChartData = auctionHeat.map((batch) => ({
    name: `${batch.category}-${batch.origin.slice(0, 2)}`,
    热度: batch.heatScore,
    出价次数: batch.bid_count,
    参与档口: batch.bidder_count,
  }));

  const fulfillmentChartData =
    auctionFulfillment?.list?.map((batch) => ({
      name: `${batch.category}-${batch.origin.slice(0, 2)}`,
      配货成交率: parseFloat(batch.fulfillmentRate),
      得标率: parseFloat(batch.winRate),
    })) || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">数据统计</h1>
        <p className="text-gray-500 mt-1">查看您的业务数据统计和分析</p>
      </div>

      <div className="flex gap-2 border-b">
        <button
          className={`px-4 py-2 font-medium ${activeTab === "overview" ? "text-primary-600 border-b-2 border-primary-600" : "text-gray-500"}`}
          onClick={() => setActiveTab("overview")}
        >
          经营概况
        </button>
        <button
          className={`px-4 py-2 font-medium ${activeTab === "auction" ? "text-primary-600 border-b-2 border-primary-600" : "text-gray-500"}`}
          onClick={() => setActiveTab("auction")}
        >
          拍卖统计
        </button>
        <button
          className={`px-4 py-2 font-medium ${activeTab === "settlement" ? "text-primary-600 border-b-2 border-primary-600" : "text-gray-500"}`}
          onClick={() => setActiveTab("settlement")}
        >
          结算统计
        </button>
      </div>

      {activeTab === "overview" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard
              title="总批次"
              value={overview?.totalBatches || 0}
              icon="📦"
            />
            <StatCard
              title="在售批次"
              value={overview?.onSaleBatches || 0}
              icon="🏪"
            />
            <StatCard
              title="临期促销"
              value={overview?.clearanceBatches || 0}
              icon="🔥"
              subtitle={`过期 ${overview?.expiredBatches || 0} 批`}
            />
            <StatCard
              title="库存周转率"
              value={overview?.turnoverRate + "%"}
              icon="📈"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card p-5">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                各品类进货量/动销量
              </h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="name" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Bar
                      dataKey="进货量"
                      fill="#94a3b8"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="动销量"
                      fill="#22c55e"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                品类占比
              </h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={({ name, percent }) =>
                        `${name} ${(percent * 100).toFixed(0)}%`
                      }
                      outerRadius={80}
                      fill="#8884d8"
                      dataKey="value"
                    >
                      {pieData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={COLORS[index % COLORS.length]}
                        />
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
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center"
                    style={{
                      backgroundColor: COLORS[idx % COLORS.length] + "20",
                    }}
                  >
                    <span style={{ color: COLORS[idx % COLORS.length] }}>
                      {cat.category === "榴莲"
                        ? "🥭"
                        : cat.category === "山竹"
                          ? "🍇"
                          : "🍎"}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900">
                      {cat.category}
                    </h3>
                    <p className="text-xs text-gray-500">
                      {cat.batch_count} 个批次
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-gray-500">进货量</p>
                    <p className="font-semibold">{cat.total_quantity} 箱</p>
                  </div>
                  <div>
                    <p className="text-gray-500">动销量</p>
                    <p className="font-semibold text-green-600">
                      {cat.sold_quantity} 箱
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-500">动销率</p>
                    <p className="font-semibold text-primary-600">
                      {cat.turnoverRate}%
                    </p>
                  </div>
                  <div>
                    <p className="text-gray-500">毛利</p>
                    <p className="font-semibold text-green-600">
                      ¥{cat.total_profit?.toLocaleString() || 0}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card p-5">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                🏆 毛利排行
              </h2>
              <div className="space-y-3">
                {profitRanking.slice(0, 8).map((batch, idx) => (
                  <div
                    key={batch.id}
                    className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg"
                  >
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${
                        idx === 0
                          ? "bg-yellow-100 text-yellow-700"
                          : idx === 1
                            ? "bg-gray-100 text-gray-700"
                            : idx === 2
                              ? "bg-orange-100 text-orange-700"
                              : "bg-gray-50 text-gray-500"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{batch.category}</span>
                        <span className="text-xs text-gray-400">
                          {batch.origin}
                        </span>
                      </div>
                      <div className="text-xs text-gray-500">
                        动销率 {batch.turnoverRate}%
                      </div>
                    </div>
                    <div className="text-right">
                      <p
                        className={`font-semibold ${batch.netProfit >= 0 ? "text-green-600" : "text-red-600"}`}
                      >
                        {batch.netProfit >= 0 ? "+" : ""}¥
                        {batch.netProfit?.toLocaleString() || 0}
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
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                📉 损耗排行
              </h2>
              <div className="space-y-3">
                {lossRanking.slice(0, 8).map((batch, idx) => (
                  <div
                    key={batch.id}
                    className="flex items-center gap-3 p-3 bg-red-50 rounded-lg"
                  >
                    <span className="w-8 h-8 rounded-full bg-red-100 text-red-700 flex items-center justify-center text-sm font-bold">
                      {idx + 1}
                    </span>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{batch.category}</span>
                        <span className="text-xs text-gray-400">
                          {batch.origin}
                        </span>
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
        </>
      )}

      {activeTab === "auction" && (
        <>
          {auctionFulfillment?.summary && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard
                title="总拍卖批次"
                value={auctionFulfillment.summary.totalAuctions || 0}
                icon="🔨"
              />
              <StatCard
                title="总成交量"
                value={auctionFulfillment.summary.totalSoldQuantity || 0}
                unit="箱"
                icon="📦"
              />
              <StatCard
                title="平均配货成交率"
                value={auctionFulfillment.summary.avgFulfillmentRate + "%"}
                icon="✅"
              />
              <StatCard
                title="总营收"
                value={
                  "¥" +
                  (
                    auctionFulfillment.summary.totalRevenue || 0
                  ).toLocaleString()
                }
                icon="💰"
              />
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card p-5">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                🔥 各批次竞价热度
              </h2>
              {heatChartData.length > 0 ? (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={heatChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="name" fontSize={12} />
                      <YAxis fontSize={12} />
                      <Tooltip />
                      <Legend />
                      <Bar
                        dataKey="热度"
                        fill="#ef4444"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="出价次数"
                        fill="#f97316"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="参与档口"
                        fill="#eab308"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-72 flex items-center justify-center text-gray-400">
                  暂无拍卖数据
                </div>
              )}
            </div>

            <div className="card p-5">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                📊 配货成交率/得标率
              </h2>
              {fulfillmentChartData.length > 0 ? (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={fulfillmentChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="name" fontSize={12} />
                      <YAxis fontSize={12} domain={[0, 100]} />
                      <Tooltip formatter={(value) => `${value}%`} />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="配货成交率"
                        stroke="#22c55e"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="得标率"
                        stroke="#3b82f6"
                        strokeWidth={2}
                        dot={{ r: 4 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-72 flex items-center justify-center text-gray-400">
                  暂无已结算拍卖数据
                </div>
              )}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-gray-900">竞价热度明细</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      批次
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      起拍价
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      最高价
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      溢价
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      参与档口
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      出价次数
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      状态
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      热度
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {auctionHeat.map((batch) => {
                    const heatLevel = getHeatLevel(batch.heatScore);
                    return (
                      <tr key={batch.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3">
                          <div className="font-medium">{batch.category}</div>
                          <div className="text-xs text-gray-500">
                            {batch.origin}
                          </div>
                        </td>
                        <td className="px-4 py-3">¥{batch.min_bid_price}/箱</td>
                        <td className="px-4 py-3 font-semibold text-red-600">
                          ¥{batch.highest_bid || 0}/箱
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-green-600 font-medium">
                            +{batch.pricePremium}%
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {batch.bidder_count || 0} 家
                        </td>
                        <td className="px-4 py-3">{batch.bid_count || 0} 次</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-1 rounded-full text-xs font-medium ${
                              batch.auction_status === "active"
                                ? "bg-green-100 text-green-700"
                                : batch.auction_status === "ended"
                                  ? "bg-yellow-100 text-yellow-700"
                                  : "bg-blue-100 text-blue-700"
                            }`}
                          >
                            {batch.auction_status === "active"
                              ? "竞拍中"
                              : batch.auction_status === "ended"
                                ? "已结束"
                                : "已结算"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-24 bg-gray-200 rounded-full h-2">
                              <div
                                className={`h-2 rounded-full ${
                                  batch.heatScore >= 80
                                    ? "bg-red-500"
                                    : batch.heatScore >= 50
                                      ? "bg-orange-500"
                                      : batch.heatScore >= 20
                                        ? "bg-yellow-500"
                                        : "bg-gray-400"
                                }`}
                                style={{ width: `${batch.heatScore}%` }}
                              ></div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-medium ${heatLevel.color}`}
                            >
                              {heatLevel.label}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {auctionHeat.length === 0 && (
                    <tr>
                      <td
                        colSpan="8"
                        className="px-4 py-12 text-center text-gray-400"
                      >
                        暂无拍卖数据
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {auctionFulfillment?.list?.length > 0 && (
            <div className="card overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-100">
                <h3 className="font-semibold text-gray-900">配货成交明细</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        批次
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        总数量
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        已售出
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        成交率
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        总出价
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        得标数
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        得标率
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        营收
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        利润
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {auctionFulfillment.list.map((batch) => (
                      <tr key={batch.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3">
                          <div className="font-medium">{batch.category}</div>
                          <div className="text-xs text-gray-500">
                            {batch.origin}
                          </div>
                        </td>
                        <td className="px-4 py-3">{batch.total_quantity} 箱</td>
                        <td className="px-4 py-3 font-medium text-green-600">
                          {batch.sold_quantity} 箱
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-semibold ${parseFloat(batch.fulfillmentRate) >= 80 ? "text-green-600" : parseFloat(batch.fulfillmentRate) >= 50 ? "text-yellow-600" : "text-red-600"}`}
                          >
                            {batch.fulfillmentRate}%
                          </span>
                        </td>
                        <td className="px-4 py-3">{batch.total_bids || 0}</td>
                        <td className="px-4 py-3">{batch.won_orders || 0}</td>
                        <td className="px-4 py-3">
                          <span className="font-semibold text-blue-600">
                            {batch.winRate}%
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium">
                          ¥{batch.total_revenue?.toLocaleString() || 0}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-semibold ${batch.total_profit >= 0 ? "text-green-600" : "text-red-600"}`}
                          >
                            {batch.total_profit >= 0 ? "+" : ""}¥
                            {batch.total_profit?.toLocaleString() || 0}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {activeTab === "settlement" && (
        <>
          {settlementOverview && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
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
                color="orange"
              />
              <StatCard
                title="未对账金额"
                value={`¥${(settlementOverview.unsettled_amount || 0).toLocaleString()}`}
                icon="💰"
                color="red"
              />
            </div>
          )}

          <div className="card p-5">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold text-gray-900">
                📊 各档口周期成交额
              </h2>
              <div className="flex gap-2 items-center">
                <label className="text-sm text-gray-600">结算周期:</label>
                <select
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-sm"
                >
                  <option value="">全部周期</option>
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.period_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {stallSettlement?.summary && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6 p-4 bg-gray-50 rounded-lg">
                <div className="text-center">
                  <p className="text-sm text-gray-500">合作档口</p>
                  <p className="text-xl font-bold text-gray-900">
                    {stallSettlement.summary.total_stalls} 家
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-sm text-gray-500">周期成交额</p>
                  <p className="text-xl font-bold text-primary-600">
                    ¥
                    {stallSettlement.summary.total_period_sales?.toLocaleString()}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-sm text-gray-500">周期利润</p>
                  <p className="text-xl font-bold text-green-600">
                    ¥
                    {stallSettlement.summary.total_period_profit?.toLocaleString()}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-sm text-gray-500">已回款</p>
                  <p className="text-xl font-bold text-blue-600">
                    ¥
                    {stallSettlement.summary.total_settled_amount?.toLocaleString()}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-sm text-gray-500">待回款</p>
                  <p className="text-xl font-bold text-orange-600">
                    ¥
                    {stallSettlement.summary.total_pending_amount?.toLocaleString()}
                  </p>
                </div>
              </div>
            )}

            {stallSettlement?.list?.length > 0 && (
              <div className="h-72 mb-6">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stallSettlement.list.slice(0, 10)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="stall_name" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip
                      formatter={(value) => `¥${value?.toLocaleString() || 0}`}
                    />
                    <Legend />
                    <Bar
                      dataKey="period_sales"
                      name="成交额"
                      fill="#3b82f6"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="period_profit"
                      name="利润"
                      fill="#22c55e"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      档口
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      订单数
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      提货量
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      周期成交额
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      成本
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      利润
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      已回款
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      待回款
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                      未对账
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {stallSettlement?.list?.map((stall, idx) => (
                    <tr key={stall.stall_id} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                              idx === 0
                                ? "bg-yellow-100 text-yellow-700"
                                : idx === 1
                                  ? "bg-gray-100 text-gray-700"
                                  : idx === 2
                                    ? "bg-orange-100 text-orange-700"
                                    : "bg-gray-50 text-gray-500"
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div>
                            <div className="font-medium">
                              {stall.stall_name}
                            </div>
                            <div className="text-xs text-gray-500">
                              信用: {stall.credit_rating}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {stall.period_orders || 0} 单
                      </td>
                      <td className="px-4 py-3 text-right">
                        {stall.period_quantity || 0} 箱
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-primary-600">
                        ¥{stall.period_sales?.toLocaleString() || 0}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-500">
                        ¥{stall.period_cost?.toLocaleString() || 0}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-green-600">
                        ¥{stall.period_profit?.toLocaleString() || 0}
                      </td>
                      <td className="px-4 py-3 text-right text-blue-600">
                        ¥{stall.settled_amount?.toLocaleString() || 0}
                      </td>
                      <td className="px-4 py-3 text-right text-orange-600">
                        ¥{stall.pending_amount?.toLocaleString() || 0}
                      </td>
                      <td className="px-4 py-3 text-right text-red-600">
                        ¥{stall.unsettled_amount?.toLocaleString() || 0}
                      </td>
                    </tr>
                  ))}
                  {!stallSettlement?.list?.length && (
                    <tr>
                      <td
                        colSpan="9"
                        className="px-4 py-12 text-center text-gray-400"
                      >
                        <p className="text-4xl mb-2">📊</p>
                        <p>暂无结算统计数据</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default ImporterStats;
