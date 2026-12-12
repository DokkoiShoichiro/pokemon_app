# 対戦ラボ

ポケモンチャンピオンズのシングル対戦（Lv.50）向けの非公式ツールです。育成個体の管理、ダメージ計算、実測値からの相手候補の逆算ができます。ダメージ計算では、攻撃側・防御側それぞれに登録済み個体を呼び出すか、ポケモンと育成内容をその場で入力できます。

## 起動

Node.js 22.12以降を使用してください。

```sh
npm ci
npm run dev
npm test
npm run build
```

ゲストにはサンプル個体が2件あります。ゲストの編集は利用中のブラウザに保存されます。アカウント側の個体一覧はログインすると表示されます。

メガシンカできるポケモンを選ぶと「メガ」ボタンが出ます。複数のメガフォルムがある場合はフォルムごとのボタンが出ます。選択中のボタンをもう一度押すと通常状態に戻ります。計算には切り替え後のタイプ、実数値、特性、メガストーンを使います。育成登録でメガを選んで保存すると、通常フォームと対応するメガストーンが同じ個体に保存されます。

ダメージ計算でポケモンを直接選んだ場合は、技が参照する能力の性格補正を「＋・なし・−」で指定します。登録済み個体の補正は保存済みの性格から反映します。「対戦条件」では天候、フィールド、能力ランク、急所、壁を設定できます。「詳細条件」では現在HP、状態異常、条件付き特性、その他のランクを指定できます。

ダメージと被弾後の残りHPは入力に合わせて更新されます。HPバーは左側に残りHPを表示し、斜線はダメージ乱数によって増減する部分を示します。

登録済み個体を選んだときも実数値と能力ポイントを確認できます。「能力ポイントを一時変更」で配分を試し、「登録した配分に戻す」で元に戻せます。変更はダメージ計算のみに適用されます。

## 被ダメージの逆算

1. 自分の育成個体と相手のフォルムを選び、相手が覚える攻撃技から使われた技を選びます。
2. 判明している特性や持ち物を指定します。不明の場合は対応する候補を比較します。天候、急所、やけど、壁、能力ランクや条件付き特性を必要に応じて指定します。
3. 攻撃前後のHPまたはHPの減少量を入力します。攻撃前HPを省略した場合は満タンとして計算します。攻撃でひんしになった場合は、攻撃前HPも入力してください。
4. 一致した候補を、持ち物名とダメージ計算にかかる倍率、攻撃または特攻の配分で表示します。火力補正がない持ち物は「持ち物なし（×1）」と同じ扱いです。たつじんのおびは抜群のとき、タイプ強化アイテムは技のタイプが一致するときに比較します。行を開くと、性格補正・特性ごとの配分と、その配分で観測ダメージが出る確率を確認できます。

単発技への1回の被弾が対象です。連続技、固定ダメージ、別の能力値を使う攻撃、性別や行動順などの追加情報を必要とする一部の特性・技は対象外です。別の能力への配分は特定できません。メガシンカはボタンで観測時の状態に切り替えてください。その他の戦闘中の変化は観測時のフォルムを指定してください。レギュレーションごとの出場条件は判定しません。

## Googleログインと同期

1. Supabaseプロジェクトを作成し、[育成個体テーブルのマイグレーション](supabase/migrations/20261209000000_builds.sql)を適用します。
2. Google Cloudで OAuth ウェブアプリを設定します。Google側に登録するリダイレクトURIは Supabase の Google プロバイダー画面に記載されたコールバックURLです。
3. Supabase AuthでGoogleプロバイダーを有効にし、Google OAuthのクライアントIDとシークレットを設定します。AuthのURL設定では本番のWebアプリURLを Site URL に設定し、ログインを試す開発URLも Redirect URLs に登録します。
4. [.env.example](.env.example) を参考に `VITE_SUPABASE_URL` と `VITE_SUPABASE_PUBLISHABLE_KEY` を設定してください。GoogleのシークレットやSupabaseのサービスロールキーをフロントエンド環境変数に入れないでください。
5. スマホとPCで同じGoogleアカウントにログインし、片方で保存した個体が別端末で再読み込みすると表示されることを確認します。別アカウントでは別の個体一覧が表示されます。

個体へのアクセスは Supabase の行レベルセキュリティで所有者に限定しています。保存と削除はバージョンを照合し、別端末で変更済みなら競合を表示します。

## GitHub Pagesへの配信

1. リポジトリの **Settings → Pages → Build and deployment** で、Source に **GitHub Actions** を選びます。非公開リポジトリでPagesを利用するには対応プランが必要です。個人リポジトリのPagesサイトは一般に公開されます。
2. 同期を有効にする場合は **Settings → Secrets and variables → Actions → Variables** に `VITE_SUPABASE_URL` と `VITE_SUPABASE_PUBLISHABLE_KEY` を登録します。Supabase Authの Site URL と Redirect URLs には `https://dokkoishoichiro.github.io/pokemon_app/` のように、リポジトリ名と末尾のスラッシュを含めた公開URLを設定します。
3. `main` に変更を反映すると [Pagesワークフロー](.github/workflows/pages.yml) がテストと配信を実行します。変数を後から設定した場合は Actions の **Deploy GitHub Pages → Run workflow** で再ビルドできます。実際の公開URLはデプロイ結果で確認できます。

PagesはWeb画面と計算用ファイルを配信します。ログインと育成個体の保存はSupabaseが担当します。同期用の変数がない状態でも、ブラウザ内の計算とゲスト保存を利用できます。

公開先の `app.html` からもアプリを開けます。GitHub Actionsは配信のたびに最新ビルドをこのURLに配置します。リポジトリに置いたビルド済みの `app.html` は、開発用HTMLが直接配信された場合に計算とゲスト保存を開けるようにするための復旧用です。

## データ

計算エンジンは [@smogon/calc 0.12.0](https://www.npmjs.com/package/@smogon/calc/v/0.12.0)（Championsルール）に固定しています。特性候補に [Pokémon Showdownの図鑑データ](https://github.com/smogon/pokemon-showdown/blob/59d1ddf8aa3d01bb54ad3a5a0721b8543f5ceeb4/data/pokedex.ts)、日本語名に [PokéAPIの名称データ](https://github.com/PokeAPI/pokeapi/tree/master/data/v2/csv) を使用しています。[ライセンス表記](public/third-party-notices.txt)

通常計算と逆算の技一覧は、Champions用の習得技データと計算エンジンの技データの両方にある攻撃技を収録しています。メガシンカなどの戦闘中に変化するフォルムでは、変化前に覚える攻撃技を使います。[Championsの習得技データ](https://github.com/smogon/pokemon-showdown/blob/59d1ddf8aa3d01bb54ad3a5a0721b8543f5ceeb4/data/mods/champions/learnsets.ts)

計算ライブラリの図鑑に未収録だったChampionsの32種・フォルムは、Showdownの図鑑とChampions向けの収録データを使って追加しています。[Championsの収録データ](https://github.com/smogon/pokemon-showdown/blob/59d1ddf8aa3d01bb54ad3a5a0721b8543f5ceeb4/data/mods/champions/formats-data.ts)
