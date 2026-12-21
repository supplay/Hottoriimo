import React, { useEffect, useRef, useState } from "react";
import { generateClient } from "aws-amplify/api";
import { MapContainer, TileLayer, Marker, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { getStore } from "../graphql/queries";
import { updateStore, createStore } from "../graphql/mutations";

function MapFollow({ pos }) {
  const map = useMap();
  useEffect(() => {
    if (pos) {
      map.setView(pos, map.getZoom(), { animate: true });
    }
  }, [map, pos]);
  return null;
}

const VAN_ID = "KEI-VAN-001";
const CONFIG_ID = "GLOBAL-CONFIG";
const GET_CONFIG = /* GraphQL */ `
  query GetConfig($id: ID!) {
    getConfig(id: $id) {
      id
      menuJson
      scheduleJson
      dummy
    }
  }
`;

const UPDATE_CONFIG = /* GraphQL */ `
  mutation UpdateConfig($input: UpdateConfigInput!) {
    updateConfig(input: $input) {
      id
      menuJson
      scheduleJson
      dummy
    }
  }
`;

const CREATE_CONFIG = /* GraphQL */ `
  mutation CreateConfig($input: CreateConfigInput!) {
    createConfig(input: $input) {
      id
      menuJson
      scheduleJson
      dummy
    }
  }
`;

const sweetPotatoIcon = L.divIcon({
  html: '<div style="font-size: 35px; filter: drop-shadow(2px 2px 2px rgba(0,0,0,0.3));">🍠</div>',
  className: "empty-class",
  iconSize: [40, 40],
  iconAnchor: [20, 20],
  popupAnchor: [0, -18],
});

function AdminPage({ signOut }) {
  const [editType, setEditType] = useState(null);
  const [isTracking, setIsTracking] = useState(false);
  const [myPos, setMyPos] = useState([33.883, 130.879]);
  const [menuItems, setMenuItems] = useState([]);
  const [scheduleItems, setScheduleItems] = useState([]);
  const [statusMessage, setStatusMessage] = useState(null);
  const [client] = useState(() => generateClient());
  const session = useRef(null);
  const pending = useRef(Promise.resolve());
  const [stopping, setStopping] = useState(false);
  const [stopFailed, setStopFailed] = useState(false);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [gpsStatus, setGpsStatus] = useState("");

  useEffect(() => {
    const manifestTag = document.querySelector('link[rel="manifest"]');
    if (manifestTag) {
      manifestTag.setAttribute("href", "/manifest-admin.json");
    }

    return () => {
      if (manifestTag) {
        manifestTag.setAttribute("href", "/manifest.json");
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadConfig = async () => {
      try {
        const res = await client.graphql({
          query: GET_CONFIG,
          variables: { id: CONFIG_ID },
          authMode: "userPool",
        });

        const conf = res?.data?.getConfig;
        if (!cancelled && conf) {
          setMenuItems(JSON.parse(conf.menuJson || "[]"));
          setScheduleItems(JSON.parse(conf.scheduleJson || "[]"));
        }
      } catch (e) {
        console.error("Config Load Error", e);
      }
    };

    const loadStore = async () => {
      try {
        const res = await client.graphql({
          query: getStore,
          variables: { id: VAN_ID },
          authMode: "userPool",
        });

        const store = res?.data?.getStore;
        if (!cancelled && store && !session.current) {
          if (typeof store.lat === "number" && typeof store.lng === "number") {
            setMyPos([store.lat, store.lng]);
          }
          if (store.isOperating) {
            setRemoteOpen(true);
          }
        }
      } catch (e) {
        console.error("Store Load Error", e);
      }
    };

    loadConfig();
    loadStore();

    return () => {
      cancelled = true;
    };
  }, [client]);

  const saveConfig = async () => {
    // 1. 先にUIを更新（体感速度アップ）
    setStatusMessage("保存中バイ...");

    const input = {
      id: CONFIG_ID,
      menuJson: JSON.stringify(menuItems),
      scheduleJson: JSON.stringify(scheduleItems),
      dummy: `updated-${Date.now()}`,
    };

    try {
      await client.graphql({
        query: UPDATE_CONFIG,
        variables: { input },
        authMode: "userPool",
      });
      setStatusMessage("保存したバイ！");
      setEditType(null);
    } catch {
      try {
        await client.graphql({
          query: CREATE_CONFIG,
          variables: { input },
          authMode: "userPool",
        });
        setStatusMessage("初回保存に成功したバイ！");
        setEditType(null);
      } catch (err) {
        console.error("Config Save Error", err);
        setStatusMessage("保存エラーバイ...");
      }
    } finally {
      setTimeout(() => setStatusMessage(null), 2000);
    }
  };

  const stopTracking = async () => {
    session.current?.dispose();
    session.current = null;
    setStopping(true);
    setGpsStatus("");
    try {
      // 送信中の営業開始が、終了の保存を追い越さないようにする。
      await pending.current;
      for (let attempt = 0; ; attempt++) {
        try {
          await client.graphql({
            query: updateStore,
            variables: { input: { id: VAN_ID, isOperating: false, lat: null, lng: null } },
            authMode: "userPool",
          });
          break;
        } catch (error) {
          if (attempt >= 2) throw error;
          await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
        }
      }
      setRemoteOpen(false);
      setStopFailed(false);
      return true;
    } catch (error) {
      console.error("営業停止保存エラー", error);
      setStopFailed(true);
      return false;
    } finally {
      setIsTracking(false);
      setStopping(false);
    }
  };

  const startTracking = () => {
    if (!navigator.geolocation) return alert("位置情報が使えません");
    if (session.current) return;
    const current = {};
    session.current = current;
    setIsTracking(true);
    setRemoteOpen(false);
    setGpsStatus("位置情報を取得中…");
    let sentAt = 0;
    let busy = false;

    const publish = (pos) => {
      if (session.current !== current || busy || Date.now() - sentAt < 20_000) return;
      if (Date.now() - pos.timestamp > 30_000) return;
      const { latitude: lat, longitude: lng } = pos.coords;
      setMyPos([lat, lng]);
      busy = true;
      sentAt = Date.now();
      const input = { id: VAN_ID, name: "ほっとり芋", lat, lng, isOperating: true };
      const send = query => client.graphql({ query, variables: { input }, authMode: "userPool" });
      pending.current = (async () => {
        try {
          try {
            await send(updateStore);
          } catch (error) {
            if (session.current !== current) return;
            const res = await client.graphql({ query: getStore, variables: { id: VAN_ID }, authMode: "userPool" });
            if (res.data.getStore || session.current !== current) throw error;
            await send(createStore);
          }
          if (session.current === current) setGpsStatus("最終送信 " + new Date().toLocaleTimeString("ja-JP"));
        } catch (error) {
          console.error("位置送信エラー", error);
          if (session.current === current) setGpsStatus("送信できません。再試行中です");
        } finally {
          busy = false;
        }
      })();
    };
    const failure = error => {
      if (session.current !== current) return;
      if (error.code === 1) {
        stopTracking();
        alert("位置情報の権限を許可してください。");
      } else {
        setGpsStatus("位置を再取得中です");
      }
    };
    const options = { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 };
    const watch = navigator.geolocation.watchPosition(publish, failure, options);
    // 停車中も新しい測位結果を取得する。前回座標の再送で期限を延長しない。
    const refresh = () => navigator.geolocation.getCurrentPosition(publish, failure, options);
    const timer = setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    current.dispose = () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  };

  useEffect(() => () => {
    session.current?.dispose();
    session.current = null;
  }, []);

  return (
    <div style={{ position: "relative", height: "100vh", width: "100%" }}>
      {statusMessage && (
        <div
          style={{
            position: "fixed",
            top: 20,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 3000,
            background: "#333",
            color: "#fff",
            padding: "10px 24px",
            borderRadius: 20,
            fontSize: "0.95rem",
            fontWeight: "bold",
            boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
            animation: "fadeIn 0.2s ease",
          }}
        >
          {statusMessage}
        </div>
      )}

      <div
        style={{
          position: "absolute",
          top: 10,
          left: 10,
          zIndex: 1000,
          background: "white",
          padding: 15,
          borderRadius: 10,
          boxShadow: "0 2px 10px rgba(0,0,0,0.15)",
        }}
      >
        <h2 style={{ margin: "0 0 5px 0", fontSize: "18px" }}>店主モード</h2>

        {gpsStatus && <div role="status">{gpsStatus}</div>}
        {stopFailed && <div role="alert">停止を保存できません。再試行してください。</div>}
        {remoteOpen && !stopFailed && <div>営業データあり。この端末では配信停止中です。
          <button disabled={stopping} onClick={stopTracking}>営業終了</button></div>}
        <button disabled={stopping}
          onClick={() => {
            if (isTracking || stopFailed) {
              stopTracking();
            } else {
              startTracking();
            }
          }}
          style={{
            width: "100%",
            background: isTracking ? "#e74c3c" : "#27ae60",
            color: "white",
            padding: 10,
            borderRadius: 8,
            border: "none",
            fontWeight: "bold",
            marginTop: "6px",
          }}
        >
          {stopping ? "停止を保存中…" : stopFailed ? "営業終了を再試行" : isTracking ? "🔴 配信停止" : "✅ 営業開始"}
        </button>

        <button
          disabled={stopping}
          onClick={async () => {
            if ((!isTracking && !stopFailed && !remoteOpen) || await stopTracking()) signOut();
          }}
          style={{
            width: "100%",
            marginTop: "10px",
            padding: 8,
            background: "#666",
            color: "white",
            borderRadius: 5,
            border: "none",
            fontWeight: "bold",
            fontSize: "0.8rem",
          }}
        >
          🚪 ログアウト
        </button>
      </div>

      {editType === "menu" && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.4)",
            zIndex: 2000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: 12,
              padding: 24,
              minWidth: 320,
              maxWidth: 480,
              width: "90%",
              maxHeight: "80vh",
              overflowY: "auto",
            }}
          >
            <h2>📙 メニュー編集</h2>

            <div style={{ margin: "16px 0" }}>
              {menuItems.map((it, idx) => (
                <div
                  key={idx}
                  style={{ display: "flex", gap: 8, marginBottom: 8 }}
                >
                  <input
                    value={it.label}
                    placeholder="品名"
                    onChange={(e) =>
                      setMenuItems(
                        menuItems.map((x, i) =>
                          i === idx ? { ...x, label: e.target.value } : x,
                        ),
                      )
                    }
                    style={{ flex: 2, padding: 8 }}
                  />
                  <input
                    value={it.price}
                    placeholder="価格"
                    onChange={(e) =>
                      setMenuItems(
                        menuItems.map((x, i) =>
                          i === idx ? { ...x, price: e.target.value } : x,
                        ),
                      )
                    }
                    style={{ flex: 1, padding: 8 }}
                  />
                  <button
                    onClick={() =>
                      setMenuItems(menuItems.filter((_, i) => i !== idx))
                    }
                    style={{
                      background: "#e74c3c",
                      color: "#fff",
                      border: "none",
                      borderRadius: 6,
                      padding: "0 10px",
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            <button
              onClick={() => setMenuItems([...menuItems, { label: "", price: "" }])}
              style={{
                width: "100%",
                padding: 10,
                marginBottom: 10,
                background: "#f6f8fa",
                border: "none",
                borderRadius: 8,
              }}
            >
              ＋ 追加
            </button>

            <div style={{ display: "flex", gap: 10 }}>
              <button
                onClick={saveConfig}
                style={{
                  flex: 1,
                  padding: 12,
                  background: "#8DD36F",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  fontWeight: "bold",
                }}
              >
                保存する
              </button>
              <button
                onClick={() => setEditType(null)}
                style={{
                  flex: 1,
                  padding: 12,
                  background: "#e6ecf1",
                  color: "#444",
                  border: "none",
                  borderRadius: 8,
                }}
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {editType === "schedule" && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.4)",
            zIndex: 2000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: 12,
              padding: 24,
              minWidth: 320,
              maxWidth: 480,
              width: "90%",
              maxHeight: "80vh",
              overflowY: "auto",
            }}
          >
            <h2>🗓️ 予定編集</h2>

            <div style={{ margin: "16px 0" }}>
              {scheduleItems.map((it, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    marginBottom: 12,
                    padding: 10,
                    border: "1px solid #eee",
                    borderRadius: 8,
                  }}
                >
                  <input
                    type="date"
                    value={it.date}
                    onChange={(e) =>
                      setScheduleItems(
                        scheduleItems.map((x, i) =>
                          i === idx ? { ...x, date: e.target.value } : x,
                        ),
                      )
                    }
                    style={{ padding: 8 }}
                  />
                  <input
                    value={it.place}
                    placeholder="場所"
                    onChange={(e) =>
                      setScheduleItems(
                        scheduleItems.map((x, i) =>
                          i === idx ? { ...x, place: e.target.value } : x,
                        ),
                      )
                    }
                    style={{ padding: 8 }}
                  />
                  <button
                    onClick={() =>
                      setScheduleItems(scheduleItems.filter((_, i) => i !== idx))
                    }
                    style={{
                      background: "#fee",
                      color: "red",
                      border: "none",
                      borderRadius: 6,
                      padding: 8,
                    }}
                  >
                    この予定を消す
                  </button>
                </div>
              ))}
            </div>

            <button
              onClick={() =>
                setScheduleItems([...scheduleItems, { date: "", place: "" }])
              }
              style={{
                width: "100%",
                padding: 10,
                marginBottom: 10,
                background: "#f6f8fa",
                border: "none",
                borderRadius: 8,
              }}
            >
              ＋ 追加
            </button>

            <div style={{ display: "flex", gap: 10 }}>
              <button
                onClick={saveConfig}
                style={{
                  flex: 1,
                  padding: 12,
                  background: "#8DD36F",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  fontWeight: "bold",
                }}
              >
                保存する
              </button>
              <button
                onClick={() => setEditType(null)}
                style={{
                  flex: 1,
                  padding: 12,
                  background: "#e6ecf1",
                  color: "#444",
                  border: "none",
                  borderRadius: 8,
                }}
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      <div
        style={{
          position: "absolute",
          bottom: 20,
          width: "100%",
          zIndex: 1000,
          display: "flex",
          justifyContent: "center",
          gap: 10,
        }}
      >
        <button
          onClick={() => setEditType("menu")}
          style={{
            padding: "12px 20px",
            background: "#d35400",
            color: "white",
            border: "none",
            borderRadius: "10px",
            fontWeight: "bold",
            fontSize: "1rem",
          }}
        >
          📙 メニュー編集
        </button>

        <button
          onClick={() => setEditType("schedule")}
          style={{
            padding: "12px 20px",
            background: "#2980b9",
            color: "white",
            border: "none",
            borderRadius: "10px",
            fontWeight: "bold",
            fontSize: "1rem",
          }}
        >
          🗓️ 予定編集
        </button>

      </div>

      <MapContainer
        center={myPos}
        zoom={15}
        style={{ height: "100%", width: "100%" }}
        zoomControl={false}
      >
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <MapFollow pos={myPos} />
        <Marker position={myPos} icon={sweetPotatoIcon} />
      </MapContainer>
    </div>
  );
}

export default AdminPage;