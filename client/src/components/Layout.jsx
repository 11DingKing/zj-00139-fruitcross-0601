import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const Layout = ({ role, children }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const importerNav = [
    { to: "/importer", label: "首页", icon: "📊" },
    { to: "/importer/batches", label: "批次管理", icon: "📦" },
    { to: "/importer/auction", label: "抢货配货", icon: "🔥" },
    { to: "/importer/orders", label: "订单管理", icon: "📋" },
    { to: "/importer/pickup", label: "提货管理", icon: "🚚" },
    { to: "/importer/settlements", label: "对账结算", icon: "💰" },
    { to: "/importer/stats", label: "数据统计", icon: "📈" },
  ];

  const stallNav = [
    { to: "/stall", label: "首页", icon: "📊" },
    { to: "/stall/market", label: "水果市场", icon: "🏪" },
    { to: "/stall/auction", label: "限时抢货", icon: "🔥" },
    { to: "/stall/orders", label: "我的订单", icon: "📋" },
    { to: "/stall/pickup", label: "提货预约", icon: "🚚" },
    { to: "/stall/settlements", label: "对账中心", icon: "💰" },
    { to: "/stall/credit", label: "信用分", icon: "⭐" },
  ];

  const nav = role === "importer" ? importerNav : stallNav;

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const statusLabels = {
    selling: "在售",
    clearance: "促销",
    expired: "已过期",
    sold_out: "已售罄",
    archived: "已归档",
    pending: "待确认",
    confirmed: "已确认",
    rejected: "已拒绝",
    delivered: "已发货",
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-8">
              <NavLink
                to={role === "importer" ? "/importer" : "/stall"}
                className="flex items-center gap-2"
              >
                <div className="w-10 h-10 bg-primary-600 rounded-xl flex items-center justify-center">
                  <span className="text-xl">🍈</span>
                </div>
                <span className="text-lg font-bold text-gray-900">果通</span>
              </NavLink>

              <nav className="hidden md:flex gap-1">
                {nav.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === `/${role}`}
                    className={({ isActive }) =>
                      `px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? "bg-primary-50 text-primary-700"
                          : "text-gray-600 hover:bg-gray-100"
                      }`
                    }
                  >
                    <span className="mr-2">{item.icon}</span>
                    {item.label}
                  </NavLink>
                ))}
              </nav>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right hidden sm:block">
                <p className="text-sm font-medium text-gray-900">
                  {user?.name}
                </p>
                <p className="text-xs text-gray-500">
                  {user?.role === "importer" ? "进口商" : "市场档口"}
                  {user?.credit_rating !== undefined &&
                    ` · 信用 ${user.credit_rating}`}
                </p>
              </div>
              <button
                onClick={handleLogout}
                className="btn btn-secondary text-sm"
              >
                退出
              </button>
            </div>
          </div>
        </div>
      </header>

      <nav className="md:hidden bg-white border-b border-gray-200 px-4 py-2 overflow-x-auto">
        <div className="flex gap-2">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === `/${role}`}
              className={({ isActive }) =>
                `px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  isActive
                    ? "bg-primary-50 text-primary-700"
                    : "text-gray-600 bg-gray-50"
                }`
              }
            >
              <span className="mr-1">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {children}
      </main>
    </div>
  );
};

export const StatusBadge = ({ status }) => {
  const labels = {
    selling: "在售",
    clearance: "临期促销",
    expired: "已过期",
    sold_out: "已售罄",
    archived: "已归档",
    pending: "待确认",
    confirmed: "已确认",
    rejected: "已拒绝",
    delivered: "已发货",
    bidding: "竞价中",
    won: "已得标",
    lost: "未得标",
    pickup_scheduled: "待提货",
    pickup_completed: "提货完成",
    settled: "已结算",
    scheduled: "待确认",
    completed: "已完成",
    cancelled: "已取消",
    stall_confirmed: "档口已确认",
    importer_confirmed: "进口商已确认",
    finalized: "已结清",
    disputed: "有异议",
    active: "进行中",
    closed: "已结束",
  };

  return (
    <span className={`status-badge status-${status}`}>
      {labels[status] || status}
    </span>
  );
};

export default Layout;
