import { Authenticator } from "@aws-amplify/ui-react";
import React, { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import AdminSignup from "./pages/AdminSignup.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import CustomerPage from "./pages/CustomerPage.jsx";
import { messaging, onMessage } from "./firebase.js";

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
    // 1. スプラッシュ画面のタイマー
    const timerId = window.setTimeout(() => {
      setShowSplash(false);
    }, 1500);

    // 2. 古い sw.js を登録解除 → Firebase Messaging Service Worker を登録
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => {
          const url = r.active?.scriptURL || r.installing?.scriptURL || "";
          // "/sw.js" のみ削除。"/firebase-messaging-sw.js" は含まれるが削除しない。
          // ※ endsWith を使って厳密一致させる
          if (url.endsWith("/sw.js")) {
            r.unregister();
            console.log("古い sw.js を登録解除したバイ！");
          }
        });
      });
      navigator.serviceWorker
        .register("/firebase-messaging-sw.js")
        .then((reg) => console.log("Firebase SW 登録成功バイ！", reg))
        .catch((err) => console.error("Firebase SW 登録失敗:", err));
    }

    // 3. フォアグラウンド通知ハンドラ
    const unsubscribe = onMessage(messaging, (payload) => {
      console.log("📩 フォアグラウンド通知:", payload);
      const notif = payload.notification || {};
      const data = payload.data || {};
      const title = notif.title || data.title || "ほっとり芋";
      const body = notif.body || data.body || "";
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.ready
          .then((reg) => reg.showNotification(title, { body, icon: "https://dev.d3nlv05moq0vc5.amplifyapp.com/icon-192.png" }))
          .catch(() => {
            if (Notification.permission === "granted") {
              new Notification(title, { body, icon: "https://dev.d3nlv05moq0vc5.amplifyapp.com/icon-192.png" });
            }
          });
      }
    });

    return () => {
      window.clearTimeout(timerId);
      unsubscribe();
    };
  }, []);

  return (
    <ErrorBoundary>
      {showSplash && <LaunchSplash />}
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<CustomerPage />} />
          <Route
            path="/kanri_aki"
            element={
              <Authenticator hideSignUp={true}>
                {({ signOut }) => <AdminPage signOut={signOut} />}
              </Authenticator>
            }
          />
          <Route path="/admin/*" element={<Navigate to="/kanri_aki" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}