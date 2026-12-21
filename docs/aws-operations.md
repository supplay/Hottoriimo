# ほっとり芋のAWS運用

## 現在の接続とビルド

- フロントは src/amplifyConfig.js 経由で src/aws-exports.js を使う。2026年12月22日にHottoriimoのmainブランチ（Gen 2）とAppSync URL、Cognitoプール、クライアントIDを照合済み。公開APIキーの期限は2027年11月17日13時（日本時間）。
- Node.js 24 系で npm ci、npm test、npm run lint、npm run build の順に実行する。amplify.yml は dist のみを配信する。deploy.ps1 は配信先の AppId と Branch を明示する手動配信用。
- _archive/legacy-aws は過去の接続設定・通知処理・Gen 2定義の控え。amplify-backup、backend、backend-py、.amplify、amplify/#current-cloud-backend と amplify/backend の生成済みファイルには旧環境の情報が残る。現行の配信対象には含まれない。
- 旧環境のAPIキー期限やスタック名を現行の値として使わない。AppSyncのエンドポイント、CognitoユーザープールID、クライアントIDを実際のAWS環境と照合し、APIキーの期限を確認する。

## 現行Gen 2の変更候補

infrastructure/amplify に現行用の定義を分離した。ルートの amplify.yml はバックエンドを自動更新しない。infrastructure を作業ディレクトリとして npm ci と npm run check を実行する。

- 本番は一般登録無効、確認済みアカウント1件を StoreAdmins に登録済み。以下は新規移行時のみ。新しい権限を一括適用すると店主も書き込めなくなる。まず検証環境で現行との差分を確認する。初回は STORE_ADMIN_PHASE=enroll を設定し現行の認証済みユーザー権限を維持してグループを作成する。店主の本人確認と StoreAdmins への追加、再ログインを終えてから、同変数を解除して再デプロイすると更新権限が限定される。データテーブルとユーザープールの置換が含まれる変更は適用しない。
- expire は毎分実行し、3分以上更新されていない店舗の営業を終了して座標を消す。実際の削除は次の実行時になる。DynamoDBへの直接更新はAppSyncの購読に配信されないため、お客様画面でも期限判定と再取得を行う。追加のLambda、EventBridge、DynamoDB利用料が生じうる。
- 本番変更前にテーブルのバックアップと、旧定義に戻せることを確認する。現行テーブルに対するLambdaイベントソースマッピングは確認時点で0件。

## Gen 1を選ぶ場合

1. 現行の Store と Config をバックアップする。旧プロジェクトの設定を使った amplify push は行わない。
2. 分離した作業ディレクトリで専用のGen 1環境を準備する。既存のほっとり芋用Gen 1環境が確認できた場合は対象を指定して pull する。Gen 2のスタックをGen 1の管理対象として扱わない。
3. AppSyncはCognitoを既定、APIキーを追加認証にする。amplify/backend/api/donnatokiimomap/schema.graphql が移行用の定義。旧モデル削除を含むため既存環境に直接上書きしない。
4. Cognitoの一般登録を無効化し、StoreAdmins グループに店主を登録する。再ログイン後、店主のみが作成・更新できること、一般のログイン利用者と公開APIキーでは更新できないことを検証する。
5. Store は KEI-VAN-001 を営業停止・座標なしで用意し、Config は GLOBAL-CONFIG のメニューと予定を移す。認証ユーザーの移行・再登録も別途確認する。
6. 検証用フロントを新しい接続設定でビルドする。実機2台で営業開始、停車、通信断から3分後の非表示、復帰、営業終了、再読込を確認する。旧接続設定と配信物を戻せる状態で切り替える。

## 位置情報と廃止機能

通常の営業終了は isOperating のみを false にする。店主の更新権限では null を書き込めないため、終了済みの座標は次の毎分処理で消す。電源断では更新から3分経過後の毎分処理で消す。
サーバー側は更新時刻と営業フラグを条件付き書き込みで確認する。
期限切れ直後から公開APIでの取得も防ぐには、公開読み取り用のリゾルバーで期限を判定し、元モデルの直接公開を制限する。

旧通知のイベントルール、Lambda、FCM、位置トラッカー、購読情報、ポイントテーブルは所有環境と共有状況を確認する。送信元を停止し、保存データの扱いを決めてから撤去する。
