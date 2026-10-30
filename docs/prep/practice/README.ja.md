# Software Factory リハーサル教材

英文の1ページ相当の仕様8題、独立したブラックボックス受け入れテスト8本、日本語の解説、および2題だけのTypeScript参照実装です。Factoryやエージェントの構築・実行機能は含みません。

[公式トラック説明](https://jigjoy.ai/tracks/software-factory)（2026-10-30確認）が示す「Markdown仕様から、小さなTypeScript CLIまたはHTTP APIを作り、受け入れテストを通す」という形式に合わせたオリジナル教材です。公式問題・公式テストの複製ではなく、本番の非公開テストの内容を予測するものでもありません。「1ページ」は各題約238〜330語の簡潔なMarkdownを意味し、印刷時のページ数は設定に依存します。

## 問題一覧

CLIとAPIは、それぞれ番号順に難しくなります。仕様だけで実装できるよう、起動・エラー・順序・境界条件を各問題に含めました。

| 番号 | 種別・難度 | 英文仕様 | 主な練習内容 | 日本語メモ | 参照実装 |
|---|---|---|---|---|---|
| 01 | CLI・初級 | [Number Stats](specs/01-number-stats.md) | 入力検証、終了コード、JSON整形 | [メモ](notes/01-number-stats.ja.md) | なし |
| 02 | CLI・中級 | [Sales Report](specs/02-sales-report.md) | JSONL、ファイルI/O、集計、エラー行番号 | [メモ](notes/02-sales-report.ja.md) | あり |
| 03 | CLI・上級 | [Config Merge](specs/03-config-merge.md) | 浅いマージ、特殊キー、出力保全 | [メモ](notes/03-config-merge.ja.md) | なし |
| 04 | CLI・難問 | [Stock Ledger](specs/04-stock-ledger.md) | 永続化、冪等性、失敗時の不変性 | [メモ](notes/04-stock-ledger.ja.md) | なし |
| 05 | API・初級 | [Temperature Converter](specs/05-temperature-api.md) | 検証、HTTPステータス、浮動小数点 | [メモ](notes/05-temperature-api.ja.md) | なし |
| 06 | API・中級 | [Task Pages](specs/06-task-pages-api.md) | ページング、カーソル、ID採番 | [メモ](notes/06-task-pages-api.ja.md) | なし |
| 07 | API・上級 | [Versioned KV](specs/07-versioned-kv-api.md) | バージョン比較、更新競合 | [メモ](notes/07-versioned-kv-api.ja.md) | なし |
| 08 | API・難問 | [Seat Booking](specs/08-seat-booking-api.md) | 冪等キー、取消、同時リクエスト | [メモ](notes/08-seat-booking-api.ja.md) | あり |

## まず参照実装で動作を確認する

Node.js 22以上とnpmを用意し、このREADMEのあるフォルダで実行します。

```bash
npm ci
npm run verify:references
```

TypeScriptを`dist/`へコンパイルし、02と08の受け入れテストを別プロセスで実行します。テスト自体はNode標準の`node:test`・`assert`・`fetch`だけを使います。外部テストフレームワークは不要です。npm依存は参照実装のコンパイル用のTypeScriptとNode型定義だけです。

作成時の実行結果は[検証記録](results/verification.ja.md)と`results/verified-*.tap`に保存しています。再実行は`results/latest-*.tap`と`results/latest-summary.json`を更新するので、作成時の記録を上書きしません。

## 自分の実装を採点する

候補プロジェクトの依存インストール・ビルドを先に済ませます。`SUT_COMMAND`は実行ファイルと固定引数の**JSON配列**です。シェルのコマンド文字列ではありません。以下はPOSIXシェルの例です。候補のエントリーファイルには絶対パスを指定してください（CLIテストは一時作業ディレクトリからも起動します）。

```bash
# 01の候補。テストが stats などの引数とstdinを追加します。
SUT_COMMAND='["node","/absolute/path/to/candidate/dist/main.js"]' npm run test:01

# 06の候補。サーバーはテスト側が起動・停止するため、先に起動しません。
SUT_COMMAND='["node","/absolute/path/to/candidate/dist/server.js"]' npm run test:06
```

`test:01`〜`test:08`から該当の1本を選びます。同じことを`node --test tests/06-task-pages-api.test.mjs`のように直接実行できます。受け入れテストだけなら`npm ci`も不要です。通常の起動ディレクトリを変える場合は`SUT_CWD=/absolute/project`を併用できますが、CLIの相対パス試験では専用の一時ディレクトリが優先されます。

全問題で`<program>`はこのコマンド配列を指します。候補のファイル名・ビルド手順は自由で、候補が指定された公開インターフェースを提供すれば採点できます。起動プロセスは直接CLI/APIを実行するものを指定してください。npmなどのラッパーがstdoutに出すバナーも契約違反になります。

## 本番に近い練習手順

1. 問題を1つ選び、`specs/`の対応するMarkdown **1ファイルだけ**を別の作業場所へコピーし、実装担当または手持ちのfactoryに渡します。01/05から始め、04/08へ進めます。
2. `tests/`、`notes/`、`references/`、`dist/`、`results/`は実装担当から見えない場所に置きます。同じフォルダへアクセスできる状態は「未見テスト」の練習にはなりません。
3. 任意の制限時間を決め、仕様だけから実装・自前テスト・ビルドを完了させます。人間の介入回数、経過時間、費用を自分で記録します。
4. 候補のコミットを固定してから、別の評価用作業場所で該当の受け入れテストを実行します。CLIの出力やAPIの応答を採点し、候補コードを読み込むことはありません。
5. 初回結果を保存した後、必要なら失敗ログを実装側に返して修正します。初回と修正後の結果を分けて記録します。参照解答02/08は最後に読みます。
6. 次は別の未読仕様へ進みます。本教材をすべて見た後は、同じ問題の点数を「未見仕様への対応力」とは扱わず、新しい仕様と独立したテストを用意します。

## 採点の前提と範囲

- CLIは毎回新しい子プロセスを起動し、stdin・stdout・stderr・終了コードを検査します。ファイル試験は一時ディレクトリを使い、終了時に削除します。04の保存形式は解析しません。
- APIは各トップレベルテストで新しいプロセスを起動します。仕様どおり`PORT=0`を渡し、`{"port":実ポート}`という起動通知を受け取ってから、127.0.0.1へ実際のHTTPリクエストを送ります。`/health`も必ず確認します。各テストの中では状態を継続して検査し、終了時にサーバーを停止します。
- CLI実行、API起動、各HTTPリクエストの制限時間はそれぞれ5秒です。これは教材の実行上の制約であり、公式イベントの性能要件ではありません。極端に遅い環境では`tests/helpers.mjs`の時間だけ調整し、変更を記録してください。
- JSONのオブジェクトキー順に意味がない箇所では、パース後に比較します。CLIの改行・pretty指定、03のファイルキー順など、仕様が明記した表現は文字列でも比較します。
- テストは仕様から期待値を直接記述し、参照実装の関数・型・状態をimportしません。共通ヘルパーはプロセス・通信管理と汎用アサーションのみです。
- 公開サンプル以外の境界例も含めますが、全入力を網羅する証明ではありません。03/04の原子的公開の連続監視、異常終了時の耐久性、大容量・負荷試験は行いません。問題ごとの対象外条件も仕様内にあります。
- 02/08は参照実装に対して実行済みです。他の6題はテスト構文の確認までで、実装に対する合格を実証したとは扱いません。

## フォルダ構成

```text
specs/        英文仕様8題（単独で実装可能）
notes/        問題ごとの日本語インターフェース解説
tests/       8本の受け入れテストと共通通信ヘルパー
references/   02・08だけのTypeScript参照実装
dist/         ビルド生成物（02・08だけ）
scripts/      参照実装の検証コマンド
results/      作成時の実行記録と再実行ログ
package.json / package-lock.json / tsconfig.json
```

この教材のコード・テスト・文章は[MIT License](LICENSE)で再利用できます。リンク先の公式サイトの内容はこのライセンスの対象外です。
