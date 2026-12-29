// 買い物アプリ（Amazon・楽天）を開いたときに、1日1回だけ「読みませんか」と出す。Kindle・楽天Kobo・Deepreaderから選ぶ画面は、iPadのショートカット（オートメーション）が出す
// （Webの通知にはボタンを付けられないため）。その日の1回目かどうかは、関数 deepbook-nudge が答える。前の、通知で知らせるやり方も残してある
const FN = 'deepbook-nudge', PUB = 'BN_aO41_FHoafusq8YvoOLTkemdwn8VImt1dgYfJiH-0C6xnIgw24OlAJr08IU4B331TYofTQPvulxrFLMj25dU';   // 公開鍵（ほかの自作アプリと共通）
const bytes = s => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export function nudge({ $, dlg, api, toast }) {
  const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const reg = () => navigator.serviceWorker.ready, cur = async () => (await reg()).pushManager.getSubscription();
  const T = '買い物の前に、本を選ぶ', APP = 'webapp://https://quruquruyuki.github.io/Deepreader/';   // webapp:// = ショートカットから、ホーム画面のWebアプリとして開く
  async function open() {
    dlg(T, '<p class="sub">今の設定を調べています…</p>'); let st;
    try { const s = can() ? await cur() : null; st = await api({ action: 'state', endpoint: s?.endpoint }, FN); if (!can() || Notification.permission !== 'granted') st.on = false; } catch (e) { if ($('dTitle').textContent === T) $('dBody').innerHTML = '<p>設定を読めませんでした。電波のある所で、もう一度開いてください。</p>'; return; }
    if ($('dlg').open && $('dTitle').textContent === T) draw(st);
  }
  function draw(st, old) {
    dlg(T, `<p>Amazonか楽天のアプリを開くと、1日1回だけ「Kindle・楽天Kobo・Deepreader・買い物を続ける」から選ぶ画面が出ます。</p>
    <h3>ショートカットを作る（この端末で1回だけ）</h3><p class="sub">「ショートカット」アプリで作ります。貼り付ける文字は、下のボタンでコピーできます。</p>
    <h4>1. きっかけを作る</h4><ol class="ng"><li>「オートメーション」でプラスを押す（前に作ったものがあれば、先に消す）</li><li>「App」を選び、Amazonと楽天市場を選ぶ</li><li>「開いている」と「すぐに実行」を選んで、「次へ」</li><li>「新規の空のオートメーション」を選ぶ</li></ol>
    <h4>2. 今日の1回目かを調べる</h4><ol class="ng"><li>「URLの内容を取得」を入れ、URLの所にアドレスを貼る<div class="acts"><button class="primary" data-c="url">アドレスをコピー</button></div></li><li>「テキスト」を入れ、中に変数「URLの内容」を入れる</li><li>「if文」を入れ、「テキスト」「次を含む」と選び、文字の所に「おわり」と入れる</li><li>「このショートカットを停止」を、「if文」と「その他の場合」の間へ動かす</li></ol>
    <h4>3. 選ぶ画面を作る</h4><ol class="ng"><li>一番下に「メニューから選択」を入れる（「if文の終了」より下）</li><li>プロンプトに「買い物の前に、少し読みませんか？」と入れる</li><li>項目を4つにする：Kindle、楽天Kobo、Deepreader、買い物を続ける</li></ol>
    <h4>4. それぞれで開くものを入れる</h4><ol class="ng"><li>「Kindle」の下に「Appを開く」を入れて、Kindleを選ぶ</li><li>「楽天Kobo」の下に「Appを開く」を入れて、楽天Koboを選ぶ</li><li>「Deepreader」の下に「URLを開く」を入れて、これを貼る<div class="acts"><button data-c="app">Deepreaderの分をコピー</button></div></li><li>「買い物を続ける」の下は、空のままで完了を押す</li></ol>
    <h3>試す</h3><p class="sub">下を押してから、Amazonを開いてください。今日もう出ていても、もう1回だけ出ます。</p><div class="acts"><button id="ngRe">今日の分をやり直す</button></div><p class="sub">アドレスには合言葉が入っているので、人には見せないでください。</p>
    ${can() ? `<details class="how" ${old ? 'open' : ''}><summary>前の、通知で知らせるやり方</summary><p class="sub">選ぶ画面を作ったら、オフにして大丈夫です。通知はボタンを付けられないので、押すとDeepreaderが開きます。</p><label class="sw"><span>この端末に通知を出す</span><input type="checkbox" id="ngOn" ${st.on ? 'checked' : ''}></label>${st.on ? '<div class="acts"><button id="ngTest">試しに1回出す</button><button data-c="push">通知用のアドレスをコピー</button></div>' : ''}</details>` : ''}`);
    const txt = { url: st.url + '&ask=1', app: APP, push: st.url };
    $('dBody').onclick = e => { const k = e.target.dataset.c; if (k) navigator.clipboard.writeText(txt[k]).then(() => toast('コピーしました'), () => toast('コピーできませんでした', 1)); };
    $('ngRe').onclick = async e => { e.target.disabled = true; try { await api({ action: 'reset' }, FN); toast('Amazonか楽天を開くと、もう1回出ます'); } catch (x) { toast(x.message, 1); } e.target.disabled = false; };
    if (!$('ngOn')) return;
    $('ngOn').onchange = async e => {
      const want = e.target.checked; e.target.disabled = true;
      try {
        if (want) {
          if (await Notification.requestPermission() !== 'granted') throw new Error('通知が許可されていません。端末の設定の「通知」→「Deepreader」で許可してください');
          const s = await cur() || await (await reg()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(PUB) }); st = await api({ action: 'sub', sub: s.toJSON() }, FN);
        } else { const s = await cur(); if (s) { st = await api({ action: 'unsub', endpoint: s.endpoint }, FN); await s.unsubscribe(); } st.on = false; }
      } catch (x) { toast(x.message, 1); }
      if ($('ngOn')) { const y = $('dBody').scrollTop; draw(st, true); $('dBody').scrollTop = y; }
    };
    if (!st.on) return;
    $('ngTest').onclick = async e => { e.target.disabled = true; try { await api({ action: 'test', endpoint: (await cur())?.endpoint }, FN); toast('送りました。数秒で届きます'); } catch (x) { toast(x.message, 1); } finally { e.target.disabled = false; } };
  }
  return { open };
}
