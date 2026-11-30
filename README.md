# VoxMotion

**Làm video giấy cắt (paper cut-out) kiểu "explainer" cho mọi chủ đề — ngay trên máy tính của bạn.**
_Make paper cut-out explainer videos on any topic, right on your computer._

VoxMotion là ứng dụng desktop mã nguồn mở cho Windows và macOS. Bạn nhập chủ đề, tài liệu, dữ kiện
và hình ảnh; AI giúp viết kịch bản; bạn sửa và duyệt; ứng dụng gắn hình, tạo giọng đọc, tự dựng bản
đầu để bạn chỉnh trên timeline rồi xuất video. Không cần biết lập trình.

![Kho tài nguyên trong giao diện tối](tests/e2e/library.spec.ts-snapshots/library-dark.png)

## Làm video với VoxMotion

Nhập dữ kiện và nguồn, duyệt kịch bản theo cảnh, chọn tài nguyên, tạo giọng, chỉnh timeline rồi chạy kiểm lỗi trước khi xuất. Kho có tìm kiếm, sóng âm và duyệt gói nhập. Mỗi dự án có thể xuất nhiều khổ qua hàng đợi.

| Tác vụ                       | Nhà cung cấp                                        |
| ---------------------------- | --------------------------------------------------- |
| Viết kịch bản và tác vụ hình | Claude, OpenAI, Gemini, endpoint tương thích OpenAI |
| Giọng nói                    | ElevenLabs, OpenAI, Google Cloud, máy chủ TTS local |

Khả năng đọc hình, trả mốc thời gian và giá phụ thuộc model đã chọn. Dựng video với tài nguyên đã có chạy trên máy. Các nhà cung cấp đám mây cần mạng.

## Cài đặt

Tải bộ cài phù hợp với chip và hệ điều hành từ mục Releases khi có bản phát hành. Xem [hướng dẫn mở lần đầu](docs/install/README.md). Kho mới bắt đầu trống. Trình thiết lập cho phép chọn ngôn ngữ, nhập khóa sau, nhập gói tài nguyên và mở dự án đầu tiên.

Mã VoxMotion dùng MIT. Bộ dựng dùng [giấy phép riêng của Remotion](https://www.remotion.dev/license). Xem [điều khoản thành phần đóng gói](LICENSES.md) trước khi phân phối.

### Căn giọng cục bộ

Khi nhập bản thu hoặc nhà cung cấp thiếu mốc từng từ, VoxMotion dùng `whisper-cli` để
căn lời đọc. Trên macOS, cài bằng `brew install whisper.cpp`. Trên Windows, thêm
`whisper-cli.exe` vào PATH hoặc đặt `VOXMOTION_WHISPER_BIN` thành đường dẫn đầy đủ đến
trình chạy. Hướng dẫn biên dịch trình chạy có trong [whisper.cpp](https://github.com/ggml-org/whisper.cpp#building).

Lần căn đầu, app tải model đa ngôn ngữ khoảng 148 MB kèm tiến trình. Audio được xử lý trên máy.

## Chạy từ mã nguồn (nhà phát triển)

Cần: [Node.js](https://nodejs.org) 22 trở lên (khuyên dùng 24 LTS), [Git](https://git-scm.com).

```bash
git clone <địa-chỉ-kho>
cd VoxMotion
npm install
npm run dev
```

Lần chạy đầu, Electron (~100 MB) sẽ được tải về tự động. `npm run prepare:render` tải thêm
Chrome Headless Shell (~140 MB) dùng để dựng video; bản cài đặt kèm sẵn nên người dùng không cần mạng
khi dựng (vì vậy bản cài khá lớn, khoảng 800 MB).

| Lệnh              | Việc làm                                                    |
| ----------------- | ----------------------------------------------------------- |
| `npm run dev`     | Mở ứng dụng ở chế độ phát triển (tự tải lại khi sửa mã)     |
| `npm test`        | Chạy kiểm thử đơn vị (Vitest)                               |
| `npm run e2e`     | Build rồi chạy kiểm thử đầu-cuối trên Electron (Playwright) |
| `npm run check`   | Kiểm tra kiểu, lint, định dạng, kiểm thử, giấy phép         |
| `npm run build`   | Build mã phát hành vào `out/`                               |
| `npm run package` | Tạo thư mục ứng dụng chạy được trong `release/`             |
| `npm run dist`    | Tạo bộ cài (.dmg trên macOS, .exe trên Windows)             |

Ở chế độ phát triển có thêm trang **Thư viện giao diện** trên thanh bên, trưng bày mọi thành phần
giao diện ở cả chế độ sáng và tối. Trang này không có trong bản phát hành.

## Cấu trúc mã

```
src/
  main/        Tiến trình chính của Electron (cửa sổ, lưu cài đặt)
  preload/     Cầu nối an toàn giữa giao diện và tiến trình chính
  renderer/    Điểm vào của giao diện
  core/        Kiểu dữ liệu và quy tắc dùng chung
  providers/   Lớp nhà cung cấp AI (LLM, giọng đọc, hình ảnh)
  render/      Dựng video (Remotion + FFmpeg)
  timeline/    Mô hình timeline
  library/     Kho tài nguyên
  audio/       Xử lý âm thanh
  ui/          Hệ thống thiết kế, thành phần giao diện, màn hình, ngôn ngữ
  logging/     Nhật ký (tự che khóa API)
tests/e2e/     Kiểm thử đầu-cuối
```

## Giấy phép

Mã nguồn: [MIT](LICENSE). Thư viện bên thứ ba: xem [LICENSES.md](LICENSES.md).

**Lưu ý Remotion:** VoxMotion sẽ dùng Remotion để dựng video. Remotion miễn phí cho cá nhân và nhóm
tối đa 3 người; công ty lớn hơn cần mua giấy phép của Remotion. Chi tiết trong
[LICENSES.md](LICENSES.md).

## Đóng góp

Xem [CONTRIBUTING.md](CONTRIBUTING.md).

---

## English

VoxMotion is an open-source desktop app (Windows + macOS) for making paper cut-out explainer videos
on any topic. AI helps with the script; you review and approve it; the app attaches assets, creates
the voice-over, builds a first cut and lets you refine it on a timeline before exporting.

Version 0.1 includes the asset library, scene editor, voice generation, timeline, pre-export checks and export queue. A fresh installation starts with an empty library. The first-launch guide lets you postpone adding provider keys. Run from source with Node.js 22 or later using `npm install` and `npm run dev`.

Unsigned installers are being tested. See the [illustrated installation guide](docs/install/README.md) and [release progress](PROGRESS.md). VoxMotion code uses MIT. Remotion and the media binaries have their own [license terms](LICENSES.md).
