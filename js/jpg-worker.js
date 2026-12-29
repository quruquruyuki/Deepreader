// ページの画像をJPEGにする。画面を止めないように、別の場所（ワーカー）でやる
onmessage = async ({ data: { id, bmp, q } }) => {
  try { const c = new OffscreenCanvas(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0); bmp.close(); const b = await c.convertToBlob({ type: 'image/jpeg', quality: q }); postMessage({ id, url: new FileReaderSync().readAsDataURL(b) }); }
  catch (e) { postMessage({ id, err: String(e?.message ?? e) }); }
};
