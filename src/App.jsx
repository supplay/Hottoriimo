import React, { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import AdminSignup from "./pages/AdminSignup.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import CustomerPage from "./pages/CustomerPage.jsx";
import { Authenticator } from "@aws-amplify/ui-react";

/** --------------------------------------------------------------------------
 * コンポーネント
 * ------------------------------------------------------------------------- */
function LaunchSplash() {
  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 99999, background: "#fdf5e6",
      display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      <img src="/splash.png" alt="ほっとり芋" style={{ width: "min(88vw, 420px)", height: "auto", objectFit: "contain" }} />
    </div>
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    // スプラッシュ画面のタイマー
    const timerId = window.setTimeout(() => {
      setShowSplash(false);
    }, 1500);

    return () => {
      window.clearTimeout(timerId);
    };
  }, []);

  return (
    <ErrorBoundary>
      {showSplash && <LaunchSplash />}
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<CustomerPage />} />
          <Route
            path="/kanri_aya"
            element={
              <Authenticator hideSignUp={true}>
                {({ signOut }) => <AdminPage signOut={signOut} />}
              </Authenticator>
            }
          />
          <Route path="/admin/*" element={<Navigate to="/kanri_aya" replace />} />
          <Route path="/kanri_aki" element={<Navigate to="/kanri_aya" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}