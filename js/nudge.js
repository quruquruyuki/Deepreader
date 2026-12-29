// 買い物アプリ（Amazon・楽天）を開いたときの、1日1回のお知らせ。通知を押すと、読みかけの本の続きが開く
// きっかけは iPad のショートカット（オートメーション）が関数 deepbook-nudge を呼ぶこと。回数の管理と文面は関数の側
const FN = 'deepbook-nudge', PUB = 'BN_aO41_FHoafusq8YvoOLTkemdwn8VImt1dgYfJiH-0C6xnIgw24OlAJr08IU4B331TYofTQPvulxrFLMj25dU';   // 公開鍵（ほかの自作アプリと共通）
const bytes = s => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export function nudge({ $, dlg, api, toast }) {
  const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const reg = () => navigator.serviceWorker.ready, cur = async () => (await reg()).pushManager.getSubscription();
  async function open() {
    if (!can()) return dlg('買い物の前のお知らせ', '<p>ホーム画面に追加したDeepreaderから開くと、通知を使えます。</p>');
    dlg('買い物の前のお知らせ', '<p class="sub">今の設定を調べています…</p>'); let st;
    try { const s = await cur(); st = await api({ action: 'state', endpoint: s?.endpoint }, FN); if (Notification.permission !== 'granted') st.on = false; } catch (e) { if ($('dTitle').textContent === '買い物の前のお知らせ') $('dBody').innerHTML = '<p>設定を読めませんでした。電波のある所で、もう一度開いてください。</p>'; return; }
    if ($('dlg').open && $('dTitle').textContent === '買い物の前のお知らせ') draw(st);
  }
  function draw(st) {
    dlg('買い物の前のお知らせ', `<p>Amazonか楽天のアプリを開くと、1日1回だけ通知が出ます。押すと、読みかけの本の続きが開きます。</p>
    <label class="sw"><span>この端末に通知を出す</span><input type="checkbox" id="ngOn" ${st.on ? 'checked' : ''}></label>
    ${st.on ? `<div class="acts"><button id="ngTest">試しに1回出す</button></div><p class="sub">試した分は、1日1回に数えません。</p>
    <h3>ショートカットを作る（この端末で1回だけ）</h3><div class="acts"><button class="primary" id="ngCopy">アドレスをコピー</button></div>
    <ol class="ng"><li>「ショートカット」アプリの「オートメーション」で、プラスを押す</li><li>「App」を選び、Amazonと楽天市場を選ぶ</li><li>「開いている」と「すぐに実行」を選んで、「次へ」</li><li>「新規の空のオートメーション」を選ぶ</li><li>「URLの内容を取得」を探して入れる</li><li>URLの所に、コピーしたアドレスを貼り付けて、完了を押す</li></ol><p class="sub">アドレスには合言葉が入っているので、人には見せないでください。</p>` : ''}`);
    $('ngOn').onchange = async e => {
      const want = e.target.checked; e.target.disabled = true;
      try {
        if (want) {
          if (await Notification.requestPermission() !== 'granted') throw new Error('通知が許可されていません。端末の設定の「通知」→「Deepreader」で許可してください');
          const s = await cur() || await (await reg()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(PUB) }); st = await api({ action: 'sub', sub: s.toJSON() }, FN);
        } else { const s = await cur(); if (s) { st = await api({ action: 'unsub', endpoint: s.endpoint }, FN); await s.unsubscribe(); } st.on = false; }
      } catch (x) { toast(x.message, 1); }
      if ($('ngOn')) draw(st);
    };
    if (!st.on) return;
    $('ngTest').onclick = async e => { e.target.disabled = true; try { await api({ action: 'test', endpoint: (await cur())?.endpoint }, FN); toast('送りました。数秒で届きます'); } catch (x) { toast(x.message, 1); } finally { e.target.disabled = false; } };
    $('ngCopy').onclick = () => navigator.clipboard.writeText(st.url).then(() => toast('コピーしました'), () => toast('コピーできませんでした', 1));
  }
  return { open };
}
