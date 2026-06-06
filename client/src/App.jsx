import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import Login from "./pages/Login.jsx";
import Register from "./pages/Register.jsx";
import ImporterDashboard from "./pages/importer/Dashboard.jsx";
import ImporterBatches from "./pages/importer/Batches.jsx";
import ImporterBatchDetail from "./pages/importer/BatchDetail.jsx";
import ImporterOrders from "./pages/importer/Orders.jsx";
import ImporterStats from "./pages/importer/Stats.jsx";
import ImporterAuctionBoard from "./pages/importer/AuctionBoard.jsx";
import ImporterPickup from "./pages/importer/ImporterPickup.jsx";
import ImporterSettlements from "./pages/importer/ImporterSettlements.jsx";
import StallDashboard from "./pages/stall/Dashboard.jsx";
import StallMarket from "./pages/stall/Market.jsx";
import StallAuctionMarket from "./pages/stall/AuctionMarket.jsx";
import StallOrders from "./pages/stall/Orders.jsx";
import StallCredit from "./pages/stall/Credit.jsx";
import StallPickup from "./pages/stall/StallPickup.jsx";
import StallSettlements from "./pages/stall/StallSettlements.jsx";
import Layout from "./components/Layout.jsx";

const ProtectedRoute = ({ children, role }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (role && user.role !== role) {
    return (
      <Navigate
        to={user.role === "importer" ? "/importer" : "/stall"}
        replace
      />
    );
  }

  return children;
};

const App = () => {
  const { user } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={
          user ? (
            <Navigate
              to={user.role === "importer" ? "/importer" : "/stall"}
              replace
            />
          ) : (
            <Login />
          )
        }
      />
      <Route
        path="/register"
        element={
          user ? (
            <Navigate
              to={user.role === "importer" ? "/importer" : "/stall"}
              replace
            />
          ) : (
            <Register />
          )
        }
      />

      <Route
        path="/importer/*"
        element={
          <ProtectedRoute role="importer">
            <Layout role="importer">
              <Routes>
                <Route index element={<ImporterDashboard />} />
                <Route path="batches" element={<ImporterBatches />} />
                <Route path="batches/:id" element={<ImporterBatchDetail />} />
                <Route path="orders" element={<ImporterOrders />} />
                <Route path="pickup" element={<ImporterPickup />} />
                <Route path="settlements" element={<ImporterSettlements />} />
                <Route path="stats" element={<ImporterStats />} />
                <Route path="auction" element={<ImporterAuctionBoard />} />
              </Routes>
            </Layout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/stall/*"
        element={
          <ProtectedRoute role="stall">
            <Layout role="stall">
              <Routes>
                <Route index element={<StallDashboard />} />
                <Route path="market" element={<StallMarket />} />
                <Route path="auction" element={<StallAuctionMarket />} />
                <Route path="orders" element={<StallOrders />} />
                <Route path="pickup" element={<StallPickup />} />
                <Route path="settlements" element={<StallSettlements />} />
                <Route path="credit" element={<StallCredit />} />
              </Routes>
            </Layout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/"
        element={
          user ? (
            <Navigate
              to={user.role === "importer" ? "/importer" : "/stall"}
              replace
            />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default App;
