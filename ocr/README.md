# 文字認識のデータ

- `det.onnx`（行を見つける）、`r30.onnx`（文字を読む）、`chars.json`：国立国会図書館「NDLOCR-Lite」（https://github.com/ndl-lab/ndlocr-lite 、CC BY 4.0）の学習ずみモデル。**改変点**：重みを16ビットで保存（計算は元と同じ32ビット）。長い行用の2つは、途中を飛ばす・くり返す誤りが多かったので使わず、行を19字くらいに切って r30 だけで読む
- 行を見つける `det.onnx` は DINOv3 を蒸留したモデルを使っているため、DINOv3 License（`LICENSE-DINOv3.md`）にも従う
- `ort.wasm`：ONNX Runtime Web（MIT）
- 使うのは `js/ocr-core.js`（NDLOCR-Lite の処理をブラウザ用に組み直したもの）。モデルを差し替えたら `js/ocr-worker.js` の CACHE の番号を上げる
