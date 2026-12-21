import React, { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { fetchAuthSession } from "aws-amplify/auth";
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

function AdminSession({ signOut }) {
  const [status, setStatus] = useState("checking");
  useEffect(() => {
    let active = true;
    async function verify() {
      const isAdmin = session =>
        session.tokens?.idToken?.payload["cognito:groups"]?.includes("StoreAdmins");
      let session = await fetchAuthSession();
      if (!active) return;
      // Refresh tokens issued before the owner joined StoreAdmins.
      if (!isAdmin(session)) session = await fetchAuthSession({ forceRefresh: true });
      if (active) setStatus(isAdmin(session) ? "ready" : "denied");
    }
    verify().catch(() => { if (active) setStatus("offline"); });
    return () => { active = false; };
  }, []);
  if (status === "ready") return <AdminPage signOut={signOut} />;
  if (status === "checking") return <p>店主の権限を確認しています…</p>;
  return <main>
    <p>{status === "offline" ? "通信状態を確認してください。" : "このアカウントには店主の権限がありません。"}</p>
    <button onClick={() => window.location.reload()}>再確認</button>
    <button onClick={signOut}>ログアウト</button>
  </main>;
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
                {({ signOut }) => <AdminSession signOut={signOut} />}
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
