# Giấy phép bên thứ ba / Third-party licenses

Mã nguồn VoxMotion dùng giấy phép [MIT](LICENSE). Ứng dụng có dùng các thư viện dưới đây.
VoxMotion's own code is MIT licensed. The app uses the libraries below.

Quy tắc: chỉ dùng thư viện và tài nguyên có giấy phép cho phép phân phối công khai; tránh GPL/AGPL.
`npm run licenses:check` kiểm tra tự động (chạy trong CI).

## Bộ dựng video / Video engine (từ bản 0.1, batch B1.1)

### Remotion

`remotion`, `@remotion/player`, `@remotion/renderer`, `@remotion/compositor-*` (và `@remotion/bundler` lúc build) dùng
[Remotion License](https://www.remotion.dev/license), **không** phải MIT: miễn phí cho cá nhân, tổ chức
phi lợi nhuận và công ty tối đa 3 người; công ty lớn hơn phải mua giấy phép công ty của Remotion.
VoxMotion không gửi `licenseKey` khi dựng, nên Remotion không gửi dữ liệu sử dụng lên mạng.

Remotion is **not** MIT licensed: free for individuals, non-profits and companies of up to 3 people;
larger companies need a Remotion company license. VoxMotion renders without a `licenseKey`, so no
usage telemetry is sent.

### FFmpeg (trong `@remotion/compositor-*`) — GPL, đã quyết định giữ

Bản FFmpeg 7.1 do Remotion đóng gói được build với `--enable-gpl` (libx264, libx265) và
`--enable-libfdk-aac`, nên các chương trình/thư viện FFmpeg này chịu **GPL-2.0-or-later**; FDK AAC có
điều khoản riêng của Fraunhofer. Chúng chạy như chương trình riêng, nằm cạnh ứng dụng
(`app.asar.unpacked/node_modules/@remotion/compositor-*`); mã VoxMotion (MIT) không liên kết trực tiếp.

**Quyết định (2026-11-27):** chủ dự án chọn giữ bản FFmpeg này, là ngoại lệ có chủ đích với quy tắc
"tránh GPL" ở SPEC mục 2. Nghĩa vụ GPL được thực hiện bằng cách kèm trong bản cài thư mục
`resources/licenses/` gồm: toàn văn GPL-2.0 (`GPL-2.0.txt`), thông báo và nơi lấy mã nguồn
(`FFMPEG-NOTICE.txt`, cam kết cung cấp mã nguồn tương ứng khi được yêu cầu) và bản sao tệp này.
Lưu ý: điều khoản FDK AAC nên được người có chuyên môn pháp lý xem lại trước khi phát hành rộng rãi.

**Decision (2026-11-27):** the project owner chose to keep Remotion's GPL FFmpeg build as a deliberate
exception to the "avoid GPL" rule in SPEC 2. GPL obligations are met by shipping `resources/licenses/`
with the full GPL-2.0 text, a source-code notice and offer (`FFMPEG-NOTICE.txt`) and this file. The
FDK AAC terms should get a legal review before wide release.

### Chrome Headless Shell

Trình duyệt dựng khung hình, tải lúc build (`npm run prepare:render`) và đóng gói vào
`resources/render-runtime`. Chromium: BSD-3-Clause kèm giấy phép bên thứ ba; toàn văn nằm trong
`render-runtime/browser/LICENSE.headless_shell`.

## Đóng gói trong ứng dụng / Shipped with the app

| Thư viện / Library                                                                           | Giấy phép / License | Dùng cho / Used for               |
| -------------------------------------------------------------------------------------------- | ------------------- | --------------------------------- |
| [Electron](https://github.com/electron/electron)                                             | MIT                 | Khung ứng dụng desktop            |
| [React](https://github.com/facebook/react), React DOM, scheduler                             | MIT                 | Giao diện                         |
| [i18next](https://github.com/i18next/i18next)                                                | MIT                 | Đa ngôn ngữ                       |
| [react-i18next](https://github.com/i18next/react-i18next)                                    | MIT                 | Đa ngôn ngữ cho React             |
| [zod](https://github.com/colinhacks/zod)                                                     | MIT                 | Kiểm tra cấu trúc dự án           |
| html-parse-stringify                                                                         | MIT                 | Phụ thuộc của react-i18next       |
| [Be Vietnam Pro](https://github.com/bettergui/BeVietnamPro) (@fontsource)                    | SIL OFL 1.1         | Phông chữ giao diện               |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) (@fontsource)                   | SIL OFL 1.1         | Phông chữ số (mã thời gian)       |
| [yauzl](https://github.com/thejoshwolfe/yauzl), [yazl](https://github.com/thejoshwolfe/yazl) | MIT                 | Đọc và ghi gói ZIP                |
| [Saxes](https://github.com/lddubeau/saxes)                                                   | ISC                 | Kiểm tra cấu trúc SVG nhập vào    |
| [@ohah/heic](https://github.com/ohah/heic), [pngjs](https://github.com/pngjs/pngjs)          | MIT                 | Giải mã HEIC và ghi ảnh xem trước |

## Chỉ dùng khi phát triển / Development only (not shipped)

| Công cụ / Tool                                       | Giấy phép / License |
| ---------------------------------------------------- | ------------------- |
| TypeScript                                           | Apache-2.0          |
| Vite, electron-vite, @vitejs/plugin-react            | MIT                 |
| electron-builder                                     | MIT                 |
| Vitest, jsdom, Testing Library                       | MIT                 |
| Playwright                                           | Apache-2.0          |
| ESLint, typescript-eslint, eslint-plugin-react-hooks | MIT                 |
| Prettier                                             | MIT                 |

## Tài nguyên / Assets

Kho tài nguyên video trống khi cài mới. Hình minh họa trong giao diện được vẽ bằng mã (SVG), trừ
ảnh xem trước Paper Engine ghi bên dưới. The app ships with an empty video asset library.

### Apollo 17 photograph

The Paper Engine preview uses a resized copy of NASA's Apollo 17 photograph
[The Earth seen from Apollo 17](https://commons.wikimedia.org/wiki/File:The_Earth_seen_from_Apollo_17.jpg)
(AS17-148-22727), credited to NASA and in the public domain in the United States.

## Mô hình nhận diện tải tùy chọn / Optional recognition models

- CLIP ONNX của [Xenova](https://huggingface.co/Xenova/clip-vit-base-patch32), MIT.
- [YAMNet ONNX](https://huggingface.co/rostrumstudios/yamnet) của Google, Apache-2.0 cho model và CC BY-SA 4.0 cho bảng nhãn AudioSet tải nguyên bản.
- [U²-Net-P](https://github.com/xuebinqin/U-2-Net), Apache-2.0; bản ONNX của [rembg](https://github.com/danielgatis/rembg).
