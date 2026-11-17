import React, { useEffect, useRef, useState } from "react";
import { generateClient } from "aws-amplify/api";
import "@aws-amplify/ui-react/styles.css";

import { getStore } from "../graphql/queries";
import { onUpdateStore } from "../graphql/subscriptions";

import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const AI_GENERATOR_URL = "https://ih62xeb603.execute-api.ap-northeast-1.amazonaws.com/generate";
const VAN_ID = "KEI-VAN-001";

// Googleカレンダー設定（.envに VITE_GOOGLE_CALENDAR_ID と VITE_GOOGLE_API_KEY を設定）
const GCAL_ID = import.meta.env.VITE_GOOGLE_CALENDAR_ID || "";
const GCAL_API_KEY = import.meta.env.VITE_GOOGLE_API_KEY || "";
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

const ON_UPDATE_CONFIG = /* GraphQL */ `
  subscription OnUpdateConfig {
    onUpdateConfig {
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

const userLocationIcon = L.divIcon({
  html: `
    <div style="position: relative; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;">
      <div style="position: absolute; width: 28px; height: 28px; border-radius: 999px; background: rgba(58, 134, 255, 0.24); border: 2px solid rgba(255, 255, 255, 0.95);"></div>
      <div style="position: relative; width: 14px; height: 14px; border-radius: 999px; background: #3a86ff; border: 3px solid #ffffff; box-shadow: 0 4px 10px rgba(0,0,0,0.25);"></div>
    </div>
  `,
  className: "empty-class",
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  popupAnchor: [0, -16],
});



function Modal({ title, content, onClose, color = "#d35400" }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.45)",
        zIndex: 3000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "min(92vw, 440px)",
          maxHeight: "82vh",
          overflowY: "auto",
          background: "#fffaf2",
          borderRadius: "20px",
          padding: "20px",
          boxShadow: "0 12px 30px rgba(0,0,0,0.25)",
          border: `4px solid ${color}`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            fontSize: "1.2rem",
            fontWeight: "bold",
            color,
            marginBottom: "16px",
            textAlign: "center",
          }}
        >
          {title}
        </div>

        <div>{content}</div>

        <div style={{ marginTop: "18px", textAlign: "center" }}>
          <button
            onClick={onClose}
            style={{
              background: color,
              color: "#fff",
              border: "none",
              borderRadius: "10px",
              padding: "10px 28px",
              fontWeight: "bold",
              cursor: "pointer",
            }}
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

function MapAutoPan({ vanPos, userPos }) {
  const map = useMap();
  const hasFittedRef = useRef(false);

  // 初回のみ: 芋マーカーとユーザー位置を両方表示
  useEffect(() => {
    if (hasFittedRef.current) return;
    if (vanPos?.lat && vanPos?.lng && userPos?.lat && userPos?.lng) {
      const bounds = L.latLngBounds(
        [
          [vanPos.lat, vanPos.lng],
          [userPos.lat, userPos.lng],
        ],
      );
      map.fitBounds(bounds.pad(0.35), { animate: true });
      hasFittedRef.current = true;
    } else if (vanPos?.lat && vanPos?.lng) {
      map.setView([vanPos.lat, vanPos.lng], 15, { animate: true });
      hasFittedRef.current = true;
    }
  }, [map, vanPos, userPos]);

  // 以降は常に芋マーカーを中心に追従
  useEffect(() => {
    if (!hasFittedRef.current) return;
    if (vanPos?.lat && vanPos?.lng) {
      map.setView([vanPos.lat, vanPos.lng], map.getZoom(), { animate: true });
    }
  }, [map, vanPos]);

  return null;
}

export default function CustomerPage() {
  const clientRef = useRef(null);
  if (!clientRef.current) {
    clientRef.current = generateClient();
  }
  const client = clientRef.current;

  const [vanPos, setVanPos] = useState(null);
  const [vanHistory, setVanHistory] = useState([]);
  const [userPos, setUserPos] = useState(null);
  const [showMenu, setShowMenu] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [gcalEvents, setGcalEvents] = useState([]);
  const [gcalLoading, setGcalLoading] = useState(false);
  const [weatherPhrase, setWeatherPhrase] = useState("");
  const [config, setConfig] = useState({ menu: [], schedule: [] });

  // iOS Safari (非PWA) のときホーム画面追加バナーを表示
  const isIOSSafari = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
  const showIOSBanner = isIOSSafari && !isStandalone;

  const lastToggleAtRef = useRef(0);
  const isMountedRef = useRef(true);


  useEffect(() => {
    if (vanPos && vanPos.lat && vanPos.lng && vanPos.isOperating) {
      setVanHistory((prev) => {
        const now = Date.now();
        const filtered = prev.filter((h) => now - h.timestamp < 60000);

        if (filtered.length > 0) {
          const last = filtered[filtered.length - 1];
          if (
            Math.abs(last.lat - vanPos.lat) < 0.00001 &&
            Math.abs(last.lng - vanPos.lng) < 0.00001
          ) {
            return filtered;
          }
        }

        return [
          ...filtered,
          { lat: vanPos.lat, lng: vanPos.lng, timestamp: now },
        ];
      });
    }
  }, [vanPos]);

  useEffect(() => {
    isMountedRef.current = true;

    const loadStoreAndConfig = async () => {
      try {
        const [storeRes, configRes] = await Promise.all([
          client.graphql({ query: getStore, variables: { id: VAN_ID }, authMode: "apiKey" }),
          client.graphql({ query: GET_CONFIG, variables: { id: CONFIG_ID }, authMode: "apiKey" }),
        ]);

        const store = storeRes?.data?.getStore;
        if (store?.id === VAN_ID) {
          setVanPos(store.isOperating ? store : null);
        }

        if (configRes?.data?.getConfig) {
          setConfig({
            menu: JSON.parse(configRes.data.getConfig.menuJson || "[]"),
            schedule: JSON.parse(configRes.data.getConfig.scheduleJson || "[]"),
          });
        }
      } catch (e) {
        console.error("公開データの取得エラー:", e);
      }
    };

    loadStoreAndConfig();

    console.log("🔵 店主位置購読を開始");
    const subShopObs = client.graphql({
      query: onUpdateStore,
      authMode: "apiKey",
    });

    const subShop = subShopObs.subscribe({
      next: ({ data }) => {
        console.log("📍 店主位置更新受信:", data);

        if (!isMountedRef.current) return;

        try {
          const updated = data?.onUpdateStore;
          if (!updated) return;

          if (updated.id === VAN_ID && updated.isOperating) {
            setVanPos(updated);
          } else if (updated.id === VAN_ID && !updated.isOperating) {
            setVanPos(null);
          }
        } catch (parseErr) {
          console.error("🔴 店主位置の設定中にエラー:", parseErr);
        }
      },
      error: (err) => {
        console.error("🔴 店主位置の購読エラー:", err);
      },
      complete: () => {
        console.log("✅ 店主位置購読完了");
      },
    });

    console.log("🟢 設定更新購読を開始");
    const subConfigObs = client.graphql({
      query: ON_UPDATE_CONFIG,
      authMode: "apiKey",
    });

    const subConfig = subConfigObs.subscribe({
      next: ({ data }) => {
        console.log("⚙️ 設定更新受信:", data);

        if (!isMountedRef.current) return;

        try {
          if (!data?.onUpdateConfig) return;
          if (data.onUpdateConfig.id === CONFIG_ID) {
            const menu = JSON.parse(data.onUpdateConfig.menuJson || "[]");
            const schedule = JSON.parse(data.onUpdateConfig.scheduleJson || "[]");
            setConfig({ menu, schedule });
          }
        } catch (parseErr) {
          console.error("🔴 設定データ解析エラー:", parseErr);
        }
      },
      error: (err) => {
        console.error("🔴 設定更新購読エラー:", err);
      },
      complete: () => {
        console.log("✅ 設定更新購読完了");
      },
    });

    let watchId;

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setUserPos({ lat, lng });
        },
        (err) => console.error(err),
        { enableHighAccuracy: true },
      );

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        (err) => console.error(err),
        { enableHighAccuracy: true },
      );
    }

    return () => {
      console.log("🟠 CustomerPage クリーンアップ開始");
      isMountedRef.current = false;
      subShop.unsubscribe();
      subConfig.unsubscribe();
      if (watchId) navigator.geolocation.clearWatch(watchId);
      console.log("🟠 CustomerPage クリーンアップ完了");
    };
  }, [client]);

  const buildWeatherMessage = (weather, temp) => {
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const maybe = (p) => Math.random() < p;
    const t = Number(temp);
    const weatherText = weather || "晴れ";

    const basePhrases = {
      rain: [
        "雨やけどほくほく焼き芋あるよ～！傘さして来てね♪",
        "雨の日こそ焼き芋やん！あったかいけん食べてって！",
        "ぬれないようにおいで～！焼き芋待っとるよ！",
        "雨音聞きながら焼き芋…最高やん？",
        "悪天候なんてへっちゃら！焼き芋の力でぽかぽかやよ！",
      ],
      snow: [
        "雪やー！こんな日こそ焼き芋日和やん！",
        "雪の中でも焼き芋焼いとるよ～！来てくれたら嬉しいな♪",
        "寒いけん焼き芋で指先まで温めてっちゃ！",
        "雪見焼き芋…なんか情緒あるよね～",
        "白い雪に甘い香り…絶対来てみて！",
      ],
      cold: [
        `今日${!isNaN(t) ? t : "--"}℃やって！焼き芋でぽかぽかになってっちゃ♪`,
        `${!isNaN(t) ? t : "--"}℃は焼き芋の季節やん！絶対おいで！`,
        `${!isNaN(t) ? t : "--"}℃やけどね、焼き芋握ったら天国やよ！`,
        `寒っ！${!isNaN(t) ? t : "--"}℃！こんな日は焼き芋しかないやん！`,
        `${!isNaN(t) ? t : "--"}℃の空気と焼き芋の温もり…最高やん♪`,
      ],
      hot: [
        `今日${!isNaN(t) ? t : "--"}℃あるって！焼き芋の甘さがしみるよ～！`,
        `${!isNaN(t) ? t : "--"}℃でも焼き芋うまいやん！甘さ引き立つんよね`,
        `暑い日にも焼き芋！${!isNaN(t) ? t : "--"}℃なんて関係なかよ！`,
        `${!isNaN(t) ? t : "--"}℃！でも焼き芋の自然な甘さは別格やん？`,
        `残暑の${!isNaN(t) ? t : "--"}℃…焼き芋で元気チャージしてっちゃ！`,
      ],
      normal: [
        `今日は${weatherText}♪ 甘くてねっとりした焼き芋できとるよ！`,
        `${weatherText}の中で焼き芋焼いとるよ～！いい香りしとるから来てね！`,
        `${weatherText}かあ…焼き芋日和やん！来てみて～！`,
        `今日も焼き芋の季節やよ！${weatherText}やけどほかほか最高やん！`,
        `${weatherText}の日も焼き芋！もう最高しかないやん！`,
        "今日も焼き芋おいしそうに焼けとるよ！食べにおいで♪",
        "焼き芋の甘さと香ばしさ…やっぱりこれが一番やん！",
        "毎日焼いとるけど飽きることないんよね～！来てね！",
      ],
    };

    const addOns = {
      rain: ["足元気をつけてきてね。", "湯気もごちそうやよ。", "体の芯から温まれるよ。"],
      snow: ["手袋したままでも香りでわかるよ。", "白い景色に甘い香り、映えるやん。", "帰り道もぽかぽかやよ。"],
      cold: ["かじかむ前においでね。", "猫舌でもゆっくり楽しめるよ。", "こんな寒さにぴったりやん。"],
      hot: ["塩気のあるおやつと相性ばっちりやよ。", "甘さで元気チャージしてっちゃ！", "暑さに負けんようにね！"],
      normal: ["一本食べたら笑顔になれるよ。", "香りだけでも幸せやん？", "おみやげにも人気やよ♪"],
    };

    const openers = [
      "ねえねえ聞いて！",
      "いらっしゃい！",
      "焼き上がり情報やよ！",
      "通りすがりのあなた、注目！",
      "ほかほか速報だよ～！",
    ];

    const closers = [
      "待っとるよ！",
      "気軽に声かけてね！",
      "今日もええ芋焼けとるよ！",
      "売り切れる前においでね！",
    ];

    let bucket = "normal";
    if (weatherText.includes("雨")) bucket = "rain";
    else if (weatherText.includes("雪")) bucket = "snow";
    else if (!isNaN(t) && t <= 10) bucket = "cold";
    else if (!isNaN(t) && t >= 28) bucket = "hot";

    let msg = pick(basePhrases[bucket]);
    if (maybe(0.6)) msg = `${pick(openers)} ${msg}`;
    if (maybe(0.7)) msg = `${msg} ${pick(addOns[bucket])}`;
    if (maybe(0.65)) msg = `${msg} ${pick(closers)}`;
    return msg;
  };

  const fetchGcalEvents = async () => {
    if (!GCAL_ID || !GCAL_API_KEY) {
      setGcalEvents([]);
      return;
    }
    setGcalLoading(true);
    try {
      const now = new Date().toISOString();
      const future = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString(); // 60日先まで
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(GCAL_ID)}/events?key=${GCAL_API_KEY}&timeMin=${now}&timeMax=${future}&singleEvents=true&orderBy=startTime&maxResults=20`;
      const res = await fetch(url);
      const data = await res.json();
      const events = (data.items || []).map((ev) => ({
        id: ev.id,
        title: ev.summary || "",
        date: ev.start?.date || ev.start?.dateTime?.slice(0, 10) || "",
        time: ev.start?.dateTime
          ? new Date(ev.start.dateTime).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })
          : null,
        place: ev.location || ev.description || "",
      }));
      setGcalEvents(events);
    } catch {
      setGcalEvents([]);
    } finally {
      setGcalLoading(false);
    }
  };

  const fetchWeatherPhrase = async () => {
    setWeatherPhrase("考え中やよ...");

    try {
      // 北九州市（福岡県）の天気
      const weatherRes = await fetch(
        `https://weather.tsukumijima.net/api/forecast/city/400040?cache=${Date.now()}`,
      );
      const wData = await weatherRes.json();
      const telop = wData?.forecasts?.[0]?.telop ?? "晴れ";
      const temp = wData?.forecasts?.[0]?.temperature?.max?.celsius ?? "20";

      // AI生成（Bedrock Claude 3 Haiku）を試みる
      try {
        const aiRes = await fetch(AI_GENERATOR_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ weather: telop, temp }),
        });
        const aiData = await aiRes.json();
        setWeatherPhrase(aiData.message || buildWeatherMessage(telop, temp));
      } catch {
        // Bedrockが失敗したらローカルのフレーズで代替
        setWeatherPhrase(buildWeatherMessage(telop, temp));
      }
    } catch (err) {
      setWeatherPhrase("通信よくなかったみたい。でも焼き芋は熱々やよ！");
    }
  };

  return (
    <div
      style={{
        height: "100vh",
        width: "100%",
        position: "relative",
        backgroundColor: "#fdf5e6",
      }}
    >
      {showIOSBanner && (
        <div
          style={{
            position: "fixed",
            bottom: 80,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 9999998,
            background: "#fff8f0",
            border: "2px solid #ff7e5f",
            borderRadius: 16,
            padding: "10px 16px",
            width: "min(90vw, 340px)",
            boxShadow: "0 4px 16px rgba(0,0,0,0.2)",
            fontSize: "0.82rem",
            color: "#333",
            textAlign: "center",
            lineHeight: 1.6,
          }}
        >
          <span style={{ fontWeight: "bold", color: "#ff7e5f" }}>📱 iPhoneで通知を使うには</span>
          <br />
          下の共有ボタン（□↑）→「ホーム画面に追加」してアプリとして開いてね！
        </div>
      )}

      <div
        style={{
          position: "absolute",
          top: "15px",
          left: "15px",
          zIndex: 1000,
          background: "linear-gradient(135deg, #d35400 0%, #e67e22 100%)",
          padding: "12px 20px",
          borderRadius: "18px",
          boxShadow: "0 6px 15px rgba(0,0,0,0.2)",
          border: "3px solid #fff",
          color: "#fff",
        }}
      >
        <h1
          style={{
            margin: 0,
            fontSize: "1.1rem",
            fontFamily: "'M PLUS Rounded 1c'",
            letterSpacing: "1px",
          }}
        >
          🍠 ほっとり芋 巡り店
        </h1>

        <div
          style={{
            display: "inline-block",
            marginTop: "5px",
            padding: "2px 10px",
            borderRadius: "10px",
            background: vanPos ? "#2ecc71" : "#95a5a6",
            fontSize: "0.75rem",
            fontWeight: "bold",
          }}
        >
          {vanPos ? "● 営業中バイ！" : "● お休み中バイ"}
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          bottom: "30px",
          left: 0,
          width: "100%",
          zIndex: 1000,
          display: "flex",
          justifyContent: "center",
          gap: "12px",
          padding: "0 15px",
        }}
      >
        {[
          {
            label: "おしながき",
            icon: "📙",
            color: "#d35400",
            action: () => setShowMenu(true),
          },
          {
            label: "出店情報",
            icon: "🗓️",
            color: "#2980b9",
            action: () => { setShowCalendar(true); fetchGcalEvents(); },
          },
        ].map((btn, i) => (
          <button
            key={i}
            onClick={btn.action}
            style={{
              flex: 1,
              maxWidth: "110px",
              height: "75px",
              borderRadius: "20px",
              background: "#fff",
              border: `3px solid ${btn.color}`,
              boxShadow: "0 8px 15px rgba(0,0,0,0.15)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <span style={{ fontSize: "1.4rem" }}>{btn.icon}</span>
            <span
              style={{
                fontSize: "0.75rem",
                fontWeight: "900",
                color: btn.color,
              }}
            >
              {btn.label}
            </span>
          </button>
        ))}
      </div>

      <MapContainer
        center={[33.883, 130.879]}
        zoom={15}
        style={{ height: "100%", width: "100%", zIndex: 0 }}
        zoomControl={false}
      >
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />

        <MapAutoPan
          vanPos={vanPos?.isOperating ? { lat: vanPos.lat, lng: vanPos.lng } : null}
          userPos={userPos}
        />

        {userPos && (
          <Marker position={[userPos.lat, userPos.lng]} icon={userLocationIcon}>
            <Popup>
              <div style={{ textAlign: "center", padding: "4px 6px" }}>
                <strong style={{ color: "#1d4ed8" }}>あなたの現在地</strong>
              </div>
            </Popup>
          </Marker>
        )}

        {vanHistory.map((h) => (
          <Marker
            key={h.timestamp}
            position={[h.lat, h.lng]}
            icon={L.divIcon({
              html: '<div style="width:18px;height:18px;border-radius:50%;background:rgba(255,220,40,0.85);border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.18);"></div>',
              className: "empty-class",
              iconSize: [18, 18],
              iconAnchor: [9, 9],
              popupAnchor: [0, -8],
            })}
          />
        ))}

        {vanPos?.isOperating && (
          <Marker
            position={[vanPos.lat, vanPos.lng]}
            icon={sweetPotatoIcon}
            zIndexOffset={1000}
            eventHandlers={{ click: fetchWeatherPhrase }}
          >
            <Popup>
              <div style={{ textAlign: "center", padding: "5px" }}>
                <strong style={{ color: "#9913b7" }}>ほっとり芋 巡り店</strong>
                <br />
                <hr />
                <p
                  style={{
                    margin: "5px 0 0",
                    color: "#d35400",
                    fontWeight: "bold",
                  }}
                >
                  {weatherPhrase || "ほっとり焼けとるよ！"}
                </p>
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>

      {showMenu && (
        <Modal
          title="おしながき"
          color="#d35400"
          onClose={() => setShowMenu(false)}
          content={
            <div>
              {config.menu.length > 0 ? (
                config.menu.map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "12px 0",
                      borderBottom:
                        idx < config.menu.length - 1
                          ? "1px solid #eee"
                          : "none",
                    }}
                  >
                    <span style={{ fontSize: "1.1rem", fontWeight: "600" }}>
                      {item.label}
                    </span>
                    <span
                      style={{
                        fontSize: "1.1rem",
                        color: "#d35400",
                        fontWeight: "bold",
                      }}
                    >
                      ¥{item.price}
                    </span>
                  </div>
                ))
              ) : (
                <p style={{ textAlign: "center", color: "#999" }}>
                  メニュー準備中バイ！
                </p>
              )}
            </div>
          }
        />
      )}

      {showCalendar && (
        <Modal
          title="🗓️ 出店情報"
          color="#2980b9"
          onClose={() => setShowCalendar(false)}
          content={
            <div>
              {gcalLoading ? (
                <p style={{ textAlign: "center", color: "#999", padding: "20px 0" }}>
                  読み込み中...
                </p>
              ) : !GCAL_ID || !GCAL_API_KEY ? (
                <p style={{ textAlign: "center", color: "#bbb", padding: "20px 0", fontSize: "0.9rem" }}>
                  カレンダー設定準備中です
                </p>
              ) : gcalEvents.length > 0 ? (
                gcalEvents.map((ev) => (
                  <div
                    key={ev.id}
                    style={{
                      padding: "12px",
                      marginBottom: "10px",
                      background: "#f0f6ff",
                      borderRadius: "10px",
                      borderLeft: "4px solid #2980b9",
                    }}
                  >
                    <div style={{ fontSize: "0.85rem", color: "#2980b9", fontWeight: "bold", marginBottom: "4px" }}>
                      📅 {ev.date}{ev.time ? ` ${ev.time}〜` : ""}
                    </div>
                    <div style={{ fontSize: "1.05rem", fontWeight: "700", color: "#222", marginBottom: ev.place ? "4px" : 0 }}>
                      {ev.title}
                    </div>
                    {ev.place && (
                      <div style={{ fontSize: "0.9rem", color: "#555" }}>
                        📍 {ev.place}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p style={{ textAlign: "center", color: "#999", padding: "20px 0" }}>
                  出店予定はまだないよ！
                </p>
              )}
            </div>
          }
        />
      )}

    </div>
  );
}