# Deepreader

自炊した本（PDF）を、iPadで読み切るためのリーダー。

- 画面：GitHub Pages（`index.html`、`js/`、`css/`）
- サーバー：Supabase Edge Function `deepbook`（quruquruyuki's Project）。本の検索・追加・Pointsへの追記・表紙は、Booklip の関数 `book-clip` を呼ぶ。`book-clip` の action を変えるときは Deepreader も確かめる
- 関数 `deepbook-text`：ページの画像を文字にする（検索・コピー用、モデルは `ocr_model`）。読み取った文字は端末の中だけ
- `js/ocr*.js`・`ocr/`：本を開いている間に自動で読み取る（設定 auto）。端末の中だけの文字認識（無料、初回だけ約55MB）。詳しくは `ocr/README.md`。読み取った文字は `t:本:ページ`、行の場所は `l:本:ページ` に保存
- `js/reader.js`＝ページ移動・見開き・拡大・線、`js/menu.js`＝メニュー一式（本ごとの設定は book.v、画面の設定は localStorage `db_rs`）
- 保存：PDFは端末の中だけ（IndexedDB）。読んだ所・線・記録は `dp_items`（1件1行のJSON、新しいほうが勝つ）。設定の「キャッシュを消す」は、読み取った文字（blobs の t: と l:）だけを消す。OCR本体（Cache `ocr-model-1`）は消さない・番号も上げない（受け取り直しになるため。Yukiの希望）
- 名前：最初は Deepbook だった。関数名 `deepbook`、設定の app 名、端末内の保存名（IndexedDB `deepbook`、localStorage `db_`）は、記録を守るため元のまま
- シークレット：ALLOWED_EMAIL / ANTHROPIC_API_KEY / NOTION_API_KEY
- モデル：`app_settings`（app = deepbook）の `guide_model`（目次）/ `read_model`（線の文字）/ `note_model`（ノート）
- 本棚：`img/shelf-*.jpg`（自作の木目。1段の高さは css の `--rh`）。フォルダは `dp_items` の kind = folder、本は `book.folder` にフォルダのidを持つ（1段だけ、入れ子なし）
- 音読：`js/along.js`。音声の無音と句読点を突き合わせて時刻を割り出す（音の大きさは blobs の y: に保存）
- 耳で聞く：`js/ear.js`（文字の掃除・分割・作る・再生）、`js/mp3-worker.js`、関数 `deepbook-voice`（Google Cloud TTS：自然な声＝Chirp 3 HD 月100万字、軽い声＝WaveNet 月400万字まで無料。鍵は GOOGLE_TTS_KEY、文字数は表 dp_tts_usage で数える）、置き場は Storage `deepbook-audio`（非公開）、記録は kind = audio。端末の中は blobs の a:（MP3）と w:（作りかけ）
- 耳と目の続き：耳で聞いた所は book.page（と earAt）に入り、iPadで開くとそのページから（開いている途中に届いたら聞く、1回の分につき1度だけ。端末ごとの既読は localStorage `db_earSeen`）。逆に本で読み進めた所（book.pageA＝見ていた最初のページ）が聞いた所より先なら、音声はそのページの頭から流す
- わからない所をAIに聞く：`js/ask.js`。読む画面で段落を長押し（設定 hold）→ 行（文字入りPDFは文字の場所、画像だけのPDFは端末の中の文字認識の行。段落の終わりは行の e）から段落を取り、関数 `deepbook` の action `explain` へ。答えは1行ずつのJSONで少しずつ返る。文字がないページは、押した所に赤い丸をつけた画像を送る。モデルは `explain_model`（なければ claude-sonnet-5-6）
- 音声の先回り：`js/ahead.js` が本の文字を約15分ずつに区切って関数 `deepbook-ahead` に預け（表 dp_voice_jobs）、cron（5分ごと `dp_voice_tick`）が、まだ聞いていない分が2時間より少ない本の続きを作る。オン・オフは dp_items の kind = ahead（id は `av-本のid`）。預かった文字は音声ができたら消す。無料枠を超える分は作らない
- 読了にした本・削除した本は、続きの用意を止めて、音声もクラウドから消す（`endAudio`）。1本ずつは設定の「クラウドの中を見る・消す」から。同じ画面の「本の記録」で、本ごとの記録を中身ごと消せる（`wipeBooks` / `S.wipe`。消した印だけの行が残る）
- 全アプリ共通の動き `/motion/` を読み込む（読む画面は `data-m-off`）
- ファイルを足したら `sw.js` の FILES と V（版）も直す

## 予告編と答え合わせ（js/trailer.js・関数 deepbook-trailer）
- 本の情報の「予告編を作る」で始まる（スイッチ pre がオンなら追加したときに自動）。先に約62ページ（はじめに・途中から均等に30ページ・おわりに）だけをAIに見せて、1分ほどで5枚を作る（約8円）。残りのページは答え合わせ用で、半分読んだころ（スイッチ rest）か、答え合わせを開いたときに見る。どのページまで進んだかは look / ln / rn / full
- 読む画面では読み取りずみのページだけ、本棚では足りない文字を読みながら進む（その間は画面を消さない）
- 答え合わせ5枚は「読み終えた」を押したときに作る。予想の当たり外れ・問いへの答え・種明かし・線を引いた所・明日からやること
- AIには要点の番号で答えさせ、ページは番号から引く。データは `dp_items` の kind `trailer`（本の文字そのものは残さず、要点だけ）。本を削除すると消える
- 使うAIは app_settings の `deepbook.trailer_note_model`（はじめは Haiku）と `deepbook.trailer_model`（Sonnet）で変えられる
- 3枚目の「この本で分かること」は、答えのページが本にあるものだけ。選んだものが読む目的（`book.question`）になり、本を開くと本文の上に4秒だけ出る（設定で切れる）。答え合わせの2枚目で答える

## 開くのを待たせない決まり
- ページめくりが最優先。裏の重い作業は js/calm.js の hush() を待ってから始める（指が触れている間と、その後0.9秒は始めない）。画像への変換は js/jpg-worker.js。新しい裏の作業を足すときも必ず hush() を通す
- 「はやく作る」（関数 deepbook-trailer-scan）：iPadの中の文字読み取りを待たず、ページの画像を10枚ずつ、同時に3つまでAIに見せて要点を拾う。ほかの本を読んでいる間も進む。アプリが裏にある間は止まり、戻ると続きから。文字が入っているページは文字を渡す（安い）。見本の画像はブランチ scan-sample（動作確認用・自作の文章）
- 自動で動くもの（guide / isbn / auto / greet / mark）は app.js の `AUTO` に料金つきで並べ、設定と読書画面の設定の両方から同じ画面 `autoDlg` を開く。自動で動く機能を足すときは、必ずここにスイッチと料金を足す。設定の中の一覧 `flow()` も直す
- 線の文は、まずiPadの中で読み、だめなときだけAI（スイッチ mark）
- 自動で作るのは目次だけ（action toc）。「問い」と「先に読む章」（action ask）は、予告編の「この本で分かること」と重なるのでやめた。前に作った問いは guide.questions に残るが、画面には出さない
- 奥付から書名が分かったら、本棚の上に閉じるまで残す（cfg named）
- 本を開いたら、まず本文を出す。予告編・案内・表紙で止めない。目次と問いは、読み始めて12秒後に裏で作る
- 余白と縦横の判定は何ページも描くので、本文を出した後（`settle`）か、本棚を出している間（`prep`）にやる
- 起動時に続きを開くときは本棚を作らない。アプリの部品は、しまってある分をすぐ使う（sw.js）

## 買い物の前のお知らせ（js/nudge.js・関数 deepbook-nudge）
- 今のやり方：ショートカットが `?k=合言葉&ask=1` を呼び、「おわり」なら止まる。その日の1回目（「よむ」）だけ、Kindle・楽天Kobo・Deepreader・買い物を続ける、から選ぶメニューを出す。Webの通知にはボタンを付けられないため。Deepreaderは `webapp://https://…` で開く。下は前の、通知のやり方
- iPadのショートカット（Amazon・楽天を開いたとき）が `deepbook-nudge?k=合言葉` を呼ぶと、その日の1回目だけ通知を送る。押すと読みかけの本の続き（`?b=本のid`）が開く。AIは使わない
- 1日1回は `dp_config` の `nudge_day` で見る。宛先は `dp_push_subs`。通知の鍵はほかの自作アプリと共通
- 表紙：端末の中（`c:本`）が元の大きさ、記録の `cover`（`cv-本`、横280pxのJPEG）がクラウドの小さい控え。`coverOf` / `setCover` / `sendCovers`
- 記録に新しい種類（kind）を足すときは、先にDBの `dp_items_kind_check` に足す。足りないと、その端末の同期が全部止まる
- Book Listに登録：`js/booklist.js`。項目の選択肢とThoughtsの質問はNotionから読む（1日1回）。読み書きはBooklipの関数 `book-clip`。書きかけは本の `note`（v:2）に残り、登録すると消える
- ペン：行に沿えば線、行と直角に払うとページめくり（横書きは余白から払ったときだけ）、端を押してもめくる（reader.js `sweep`）。ボタンは click が来なくても app.js が代わりに押す。引いた直後は `#cpd` の小さな知らせだけ、線を押すと `#mkb`
- 音読の合わせ方（v56〜）：声の部分ごとの始まり `cuts`（なければ `joins` が完全な無音から割り出す）で区切り、`alignBy` が区切りごとに合わせる。全体を一度に合わせると、速さのばらつきで十数秒ずれた。色は緑（線は黄色）
