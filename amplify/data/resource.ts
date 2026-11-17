import { type ClientSchema, a, defineData } from "@aws-amplify/backend";

const schema = a.schema({
  // 店舗位置情報（リアルタイム更新）
  Store: a
    .model({
      id: a.id().required(),
      name: a.string(),
      lat: a.float(),
      lng: a.float(),
      isOperating: a.boolean(),
      catchCopy: a.string(),
      lastUpdated: a.datetime(),
    })
    .authorization((allow) => [
      allow.publicApiKey().to(["read"]),
      allow.authenticated().to(["read", "create", "update"]),
    ]),

  // メニュー・スケジュール設定
  Config: a
    .model({
      id: a.id().required(),
      menuJson: a.string(),
      scheduleJson: a.string(),
      dummy: a.string(),
    })
    .authorization((allow) => [
      allow.publicApiKey().to(["read"]),
      allow.authenticated().to(["read", "create", "update"]),
    ]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: "apiKey",
    apiKeyAuthorizationMode: {
      expiresInDays: 365,
    },
  },
});
