# Giấy phép bên thứ ba / Third-party licenses

Mã nguồn VoxMotion dùng giấy phép [MIT](LICENSE). Ứng dụng có dùng các thư viện dưới đây.
VoxMotion's own code is MIT licensed. The app uses the libraries below.

Quy tắc: chỉ dùng thư viện và tài nguyên có giấy phép cho phép phân phối công khai; tránh GPL/AGPL.
`npm run licenses:check` kiểm tra tự động (chạy trong CI).

## Bộ dựng video / Video engine (từ bản 0.1, batch B1.1)

### Remotion

`remotion`, `@remotion/renderer`, `@remotion/compositor-*` (và `@remotion/bundler` lúc build) dùng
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

| Thư viện / Library                                                         | Giấy phép / License | Dùng cho / Used for         |
| -------------------------------------------------------------------------- | ------------------- | --------------------------- |
| [Electron](https://github.com/electron/electron)                           | MIT                 | Khung ứng dụng desktop      |
| [React](https://github.com/facebook/react), React DOM, scheduler           | MIT                 | Giao diện                   |
| [i18next](https://github.com/i18next/i18next)                              | MIT                 | Đa ngôn ngữ                 |
| [react-i18next](https://github.com/i18next/react-i18next)                  | MIT                 | Đa ngôn ngữ cho React       |
| [zod](https://github.com/colinhacks/zod)                                   | MIT                 | Kiểm tra cấu trúc dự án     |
| html-parse-stringify                                                       | MIT                 | Phụ thuộc của react-i18next |
| [Be Vietnam Pro](https://github.com/bettergui/BeVietnamPro) (@fontsource)  | SIL OFL 1.1         | Phông chữ giao diện         |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) (@fontsource) | SIL OFL 1.1         | Phông chữ số (mã thời gian) |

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

Ngoài hai phông chữ giao diện ở trên, bản phát hành không kèm hình ảnh, âm thanh hay phông chữ nào
cho video. Kho tài nguyên trống; người dùng tự nhập gói của mình. Hình minh họa trong giao diện được
vẽ bằng mã (SVG) trong dự án. Apart from the two UI fonts, the release ships with an empty asset
library; UI illustrations are drawn in code.
