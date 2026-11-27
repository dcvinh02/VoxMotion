# VoxMotion – Tiến độ

## B1.1 – Dựng video từ dữ liệu mẫu, tích hợp Remotion (2026-11-27) ✅ (một điểm chờ quyết định)

- **Schema dự án** (`src/core/project/`, zod 4): meta, sources, script, timeline (8 track SPEC 3, clip có
  id/track/start/duration/assetRef/transform/effects/keyframes/props/khóa/ẩn), settings (khổ…), assets,
  exports; `schemaVersion` = 1, `migrateProject` với chuỗi migration (đã có 0 → 1), kiểm tra thêm
  timeline (clip vượt thời lượng, trùng id, asset thiếu, đường dẫn asset thoát khỏi thư mục dự án).
- **Dự án mẫu** 10 giây, 3 cảnh, 30 fps: nền giấy có vân, hình giấy cắt (mặt trời, nhà, biểu đồ), chữ trên
  nhãn giấy, chuyển cảnh lau giấy, nhạc nền tạo bằng mã (`src/audio/wav.ts`, CC0, không cần file ngoài).
- **Composition Remotion** (`src/render/composition/`) bundle sẵn lúc build (`scripts/bundle-remotion.mjs`
  → `out/remotion-bundle`); phông Be Vietnam Pro nằm trong bundle.
- **Dựng trong tiến trình nền**: Electron utility process (`src/main/renderWorker.ts`), giao diện chạy
  qua hệ thống chờ B0.2 (trung tâm tác vụ: %, bước, thời gian còn lại, Hủy). Một lần dựng một lúc.
- **Offline**: asset phục vụ qua máy chủ loopback có token; không gửi `licenseKey` nên Remotion không gửi
  telemetry; Chrome Headless Shell tải lúc build (`npm run prepare:render`) và đóng gói vào
  `resources/render-runtime`; FFmpeg/compositor giải nén khỏi asar và truyền `binariesDirectory`.
- **Đĩa & dọn dẹp**: ước lượng dung lượng trước khi dựng (báo `diskFull`); ghi ra file tạm ẩn
  `.video-*.rendering.mp4`, chỉ đổi tên khi xong; mọi file tạm của trình duyệt/FFmpeg nằm trong
  `cache/render-tmp/<id>` và bị xóa sau khi tiến trình nền thật sự kết thúc (kể cả khi Hủy/lỗi).
- **Demo** lưu ở `<dữ liệu>/demo-projects/<ngày>_video-mau-kiem-tra-dung/`: project.json (kèm danh sách
  bản xuất), assets/demo-music.wav, exports/video-<khổ>.mp4, run-log.jsonl.
- Giao diện: Cài đặt → "Dựng thử video mẫu" (chọn khổ, dựng, báo xong + Hiện video). Trung tâm tác vụ
  tự ẩn tác vụ đã xong sau 6 giây (để không che nút).

**Kiểm thử** – unit 376 đạt; E2E 11 đạt; dựng thật (`npm run test:render`) 5/5 đạt; bản đóng gói macOS
(`npm run test:packaged`) 2/2 đạt.

- Dựng 4 khổ 9:16 / 16:9 / 1:1 / 4:5: đúng kích thước, H.264, thời lượng 10 s sai số ≤ 1 khung, âm thanh
  AAC ≥ 44,1 kHz, giải mã ra WAV có tiếng (RMS > 0,01) và dài đúng; không có yêu cầu mạng ra ngoài.
- Hủy giữa chừng: không còn video, không còn file tạm; trên bản đóng gói còn kiểm tra thư mục
  `cache/render-tmp` trống và run-log ghi "render cancelled".
- CI: thêm bước prepare:render, test dựng thật, đóng gói, test bản đóng gói trên Windows và macOS
  (chưa chạy vì repo chưa có remote; Windows chưa được kiểm tra thực tế).

**Lưu ý / chờ quyết định**

- FFmpeg đi kèm Remotion được build GPL (x264/x265) + FDK AAC. **Quyết định 2026-11-27: giữ bản GPL**
  (ngoại lệ có chủ đích với SPEC 2). Bản cài kèm `resources/licenses/` (toàn văn GPL-2.0, thông báo và
  nơi lấy mã nguồn FFmpeg, LICENSES.md). FDK AAC nên được xem lại về pháp lý trước khi phát hành rộng.
- Bản cài macOS khoảng 800 MB (Chrome Headless Shell ~460 MB).
- Bài test dựng thật cần phiên có màn hình (Chrome dùng display link của macOS); trong môi trường chạy
  lệnh không có màn hình của trợ lý, Chrome không tạo khung hình — đã chạy trong Terminal của người dùng.

## B0.3 – Logging và thư mục dữ liệu (2026-11-27) ✅

**Logging** – `src/logging/`

- Sự kiện có cấu trúc: thời gian, mức (gỡ lỗi/thông tin/cảnh báo/lỗi), loại (thao tác, AI, dựng, xuất,
  kho, hệ thống), dự án, nội dung, dữ liệu kèm, thời lượng, chi phí (USD).
- Lưu SQLite qua `node:sqlite` có sẵn trong Node/Electron (không thêm thư viện native) tại
  `logs/voxmotion-log.db`, và file JSON Lines xoay vòng `logs/voxmotion.log` (5 MB × 5 file).
- Che khóa 3 lớp: tên trường bí mật, dạng khóa phổ biến (Anthropic, OpenAI, Google, ElevenLabs, Groq,
  Hugging Face, xAI, AWS, JWT, Bearer, `key=` trong URL…), và khóa đã đăng ký chính xác
  (`registerSecret`, dùng khi có màn nhập khóa). Che lần hai trên chuỗi JSON đã ghép.
- Giao diện tự ghi mọi thao tác: bấm nút/link/radio/công tắc/menu (chỉ ghi tên nút, không ghi nội dung
  ô nhập), chuyển trang, phím tắt, kết quả tác vụ (kèm thời lượng), thông báo đã hiện, lỗi giao diện.
  Main ghi khởi động/thoát, đổi cài đặt, chuyển dữ liệu, xuất/xóa nhật ký, lỗi không bắt được.
- Tab Nhật ký ẩn: bật trong Cài đặt hoặc Ctrl/Cmd+Shift+L (bấm lại để ẩn). Lọc mức/loại/dự án/thời
  gian, tìm có dấu hay không dấu, xem chi tiết + sao chép, xuất `.jsonl`/`.txt`, xóa cũ hơn 7/30 ngày
  hoặc tất cả (hỏi xác nhận, nói rõ không hoàn tác được). Tự làm mới khi có sự kiện mới.

**Thư mục dữ liệu (SPEC 4)**

- Mặc định `Documents/VoxMotion`; vị trí lưu trong `data-location.json` ở thư mục hồ sơ của Electron.
  Lần mở đầu tạo đủ cây thư mục, `settings.json`, `library/library.db` và tệp đánh dấu
  `.voxmotion-data.json`; mỗi lần mở tự bù phần thiếu. Cài đặt cũ (bản 0.1) được chuyển sang.
- Trang Cài đặt (giờ là trang thật): xem vị trí, Mở thư mục, Đổi vị trí. Chuyển dữ liệu: kiểm tra thư
  mục đích (trống, không lồng nhau, đủ chỗ trống), chép từng file có tiến trình qua hệ thống chờ, kiểm
  tra kích thước từng file, rồi mới xóa chỗ cũ. Hủy hoặc lỗi → xóa bản chép dở, chỗ cũ giữ nguyên.
  Chỉ chuyển thư mục có tệp đánh dấu VoxMotion. Thêm loại lỗi `locationNotUsable`.
- Biến môi trường cho test đổi thành `VOXMOTION_HOME` (hồ sơ + thư mục dữ liệu mặc định).

**Kiểm thử** – unit 348, E2E 11, tất cả đạt; bản đóng gói macOS đã chạy thử.

- Mọi loại sự kiện được ghi vào SQLite và file; lọc/tìm/phân trang/xuất/xóa; tách và nối lại khi chuyển.
- Khóa không xuất hiện: 10 dạng khóa × 4 mức × nhiều vị trí (nội dung, dữ liệu lồng, header, URL) —
  đọc thẳng byte của mọi file trên đĩa. E2E cũng kiểm tra file thật sau khi app ghi.
- Cấu trúc thư mục đúng y SPEC (so khớp toàn bộ cây), tự sửa phần thiếu.
- Chuyển dữ liệu: so SHA-256 từng file trước/sau, giữ thư mục rỗng, file ẩn, tên tiếng Việt; hủy giữa
  chừng, thư mục đích không trống, lồng nhau, thiếu chỗ, thư mục lạ → không mất file nào. E2E chuyển
  thật qua Cài đặt và mở lại app vẫn dùng chỗ mới.

**Chưa làm / lưu ý**

- Hủy khi đang chép một file rất lớn chỉ có hiệu lực sau khi file đó chép xong.
- Kiểm tra sau khi chép so kích thước (test thì so SHA-256); chưa băm toàn bộ khi chạy thật để tránh chậm.

## B0.2 – Thành phần dùng chung: thông báo, xác nhận, hướng dẫn, hệ thống chờ (2026-11-27) ✅

**Thông báo (SPEC 9)** – `src/ui/feedback/`

- `Notice` 4 mức (thông tin / hoàn tất / cần chú ý / có sự cố). Kiểu `NoticeContent` bắt buộc
  tiêu đề + vì sao + ảnh hưởng + ít nhất 1 nút (`NonEmpty`); thiếu là lỗi TypeScript (kiểm bằng
  `Notice.types.test.tsx` với `@ts-expect-error`, chạy trong `npm run typecheck`).
- "Chi tiết kỹ thuật" thu gọn (`<details>`) + nút Sao chép (qua cầu nối `copyText` → clipboard của
  Electron). Thông báo góc màn hình: `useNotices().show()`; thông tin/hoàn tất tự ẩn sau 6 giây,
  cảnh báo/sự cố ở lại tới khi đóng.
- Lưu cài đặt thất bại giờ dùng thông báo chuẩn (thay dòng chữ cũ).

**Chuyển lỗi kỹ thuật → lời dễ hiểu** – `src/core/errors.ts` + `src/ui/feedback/friendlyError.ts`

- 16 loại: mất mạng, quá thời gian chờ, gọi quá nhanh, hết hạn mức tài khoản AI, chạm hạn mức chi phí
  tháng, khóa sai, chưa có khóa, model không tồn tại, dịch vụ AI sự cố, đĩa đầy, không có quyền ghi,
  không tìm thấy file, file hỏng, định dạng không hỗ trợ, đã hủy, chưa lường trước.
- Nhận diện từ mã lỗi Node, mã HTTP, kiểu lỗi của nhà cung cấp, thông báo FFmpeg, chuỗi `cause`;
  `AppError(kind)` cho lỗi của chính app. Mỗi loại có mức + nút gợi ý (Thử lại, Mở Cài đặt, Chọn
  model khác, Mở thư mục dữ liệu, Chọn file/thư mục khác…). Chi tiết kỹ thuật đã che khóa API.

**Xác nhận và hướng dẫn**

- `ConfirmDialog`: bắt buộc `consequence` (điều sẽ xảy ra) và `reversible` (nói rõ có hoàn tác được
  không); nút xác nhận là động từ cụ thể; tiêu điểm đầu tiên ở nút Hủy.
- `HelpButton` (?) mở hướng dẫn 3–5 bước, nội dung trong file ngôn ngữ (`help.topics.*`). Đã đặt ở
  "Từ ý tưởng đến video" (trang chính) và trung tâm tác vụ.

**Hệ thống chờ**

- `TaskManager` (core): tiến trình 0–1 hoặc không đo được, bước hiện tại, thời gian còn lại, Hủy
  (AbortSignal), Thử lại, chỉ hiện sau 0,5 giây (lỗi thì luôn hiện).
- Giao diện: `useRunTask()` (hàm dùng chung duy nhất), `TaskProgress` (%, bước, "Còn khoảng…" theo
  ngôn ngữ, Hủy), `ProgressBar`, `PaperLoader` (4 mảnh giấy vàng–đen gấp/lật + băng dính) khi không
  đo được %, `TaskCenter` góc dưới phải cho tác vụ nền.
- Nhắc bắt buộc: ESLint `no-restricted-syntax` cấm tự tạo trạng thái loading/busy/pending và prop
  `loading` trong giao diện; có test chạy ESLint xác nhận luật hoạt động.
- Tác vụ giả lập cho Thư viện giao diện nằm trong `src/ui/dev/` (mang `DEV_ONLY_MARKER`). Mẫu lỗi
  cho test ở `src/core/__fixtures__/` (ESLint cấm mã phát hành import).

**Kiểm thử** – unit 302, E2E 7, tất cả đạt.

- Mỗi loại lỗi × vi/en: đủ tiêu đề, vì sao, ảnh hưởng, nút; không câu chung chung bị cấm.
- Tác vụ giả lập: hiển thị đúng %, bước, thời gian còn lại; Hủy được; trung tâm tác vụ chỉ hiện sau
  0,5 giây; tác vụ lỗi hiện thông báo đủ 4 phần và Thử lại được.
- E2E nút (?): mở hướng dẫn 4 bước, đóng bằng nút và phím Esc, cả vi và en.

## B0.1b – Làm lại giao diện theo phong cách app dựng video (2026-11-27) ✅

**Vì sao:** giao diện B0.1 trông như app văn phòng, thiếu chất "media".

- Mặc định **giao diện tối** (đổi được); nền có ánh vàng mờ và hạt giấy; thanh bên luôn tối.
- Phông **Be Vietnam Pro** (dựng cho tiếng Việt) + **JetBrains Mono** cho mã thời gian; cả hai SIL OFL,
  đóng gói trong app; `licenses:check` cho phép OFL-1.1.
- macOS: bỏ thanh tiêu đề, nút cửa sổ nằm trên thanh bên; kéo cửa sổ ở vùng trên cùng.
- Thanh bên: nhóm Sáng tạo / Xuất bản, mục đang chọn có ô biểu tượng vàng phát sáng; ngôn ngữ và giao
  diện chuyển sang **SegmentedControl** (component mới, nhóm radio, dùng được bằng phím mũi tên).
- Trang chính dạng "sân khấu": khung xem trước có cảnh giấy cắt chuyển động nhẹ, timeline 3 track
  (cảnh, giọng có sóng âm, nhạc) và playhead chạy; mục "Mọi khổ video" (cùng cảnh cắt lại cho 9:16,
  16:9, 1:1, 4:5) và "Từ ý tưởng đến video" (4 bước). Nút Tạo video / Mở dự án mở hộp thoại báo
  tính năng đang xây dựng.
- Trang trống: minh họa khung phim + giấy chồng, danh sách "Sắp có", bản phác mờ bố cục tương lai.
- Component làm mới: nút vàng có ánh sáng, thẻ có viền sáng mép giấy, lưới thumbnail thành khung video
  (thời lượng, nút phát khi rê chuột). Token màu mới: glow, canvasGlow, accentSoft, edgeHighlight; bỏ
  nhóm sidebar* (thanh bên dùng vùng giao diện tối).
- Số phiên bản lấy từ package.json lúc build (trước đó hiển thị nhầm phiên bản Electron khi chạy test).
- Test: cập nhật theo giao diện mới; thêm test SegmentedControl, mặc định tối, hộp thoại "đang xây dựng",
  danh sách "Sắp có"; E2E 6 kịch bản. Unit 201, E2E 6 – đạt.

## B0.1 – Khởi tạo dự án (2026-11-27) ✅

**Đã làm**

- Electron 45 + React 19 + TypeScript 6 (strict, `noUncheckedIndexedAccess`), build bằng electron-vite,
  đóng gói bằng electron-builder (`electron-builder.yml`, chưa ký số, chưa cấu hình cập nhật tự động).
- Mô-đun: `core / providers / render / timeline / library / audio / ui / logging` (+ `main`, `preload`,
  `renderer`). `providers/render/timeline/library/audio` mới là khung trống. Test kiến trúc bắt mỗi
  mô-đun có `index.ts` và test riêng.
- `core`: nhận diện ngôn ngữ hệ điều hành (`resolveLanguage`), kiểu + chuẩn hóa cài đặt
  (`settings.json` trong thư mục dữ liệu; tạm dùng `userData` của Electron, đổi được bằng biến
  `VOXMOTION_DATA_DIR` – vị trí thư mục dữ liệu theo SPEC mục 4 sẽ làm ở batch sau).
- `logging`: logger tự che khóa API/token (theo tên trường và theo dạng giá trị).
- Bảo mật cửa sổ: `contextIsolation`, `sandbox`, không `nodeIntegration`, CSP, chặn mở trang ngoài.
- Design tokens (`src/ui/tokens/tokens.ts` → biến CSS `--vm-*`): vàng #F5C518 + đen #111111, sáng/tối,
  bo góc 12/16px, bóng 3 tầng, khoảng cách lưới 4px, cỡ chữ, chuyển động 150/200/250ms (tắt khi hệ
  điều hành bật giảm chuyển động).
- Component: Button, Input, Card, Tabs, Menu, Dialog, Slider, Switch, ThumbnailGrid, Tooltip (+ Icon).
  Có điều khiển bằng bàn phím và thuộc tính trợ năng.
- i18next vi/en: khóa có kiểu (thiếu khóa ở `en.ts` = lỗi biên dịch), đổi ngay, lưu lựa chọn, mặc
  định theo ngôn ngữ hệ điều hành (`--lang=xx` ghi đè).
- Khung app: thanh bên 6 mục (Trang chính, Dự án, Kho, Thương hiệu, Bài đăng, Cài đặt), trang tạm có
  tiêu đề; chọn ngôn ngữ và giao diện (Theo máy/Sáng/Tối) ở cuối thanh bên.
- Trang "Thư viện giao diện" chỉ có ở chế độ phát triển (`import.meta.env.DEV`), hiện mọi component ở
  cả sáng và tối cạnh nhau. Mã chỉ-phát-triển mang `DEV_ONLY_MARKER`; `npm run build` thất bại nếu
  dấu này lọt vào bản phát hành (`scripts/check-release-bundle.mjs`). ESLint cấm import tĩnh thư mục
  `dev/` → nền móng cho quy tắc tách giả lập (SPEC mục 10).
- Repo: README, LICENSE (MIT), LICENSES.md (ghi chú Remotion), CONTRIBUTING, .gitignore,
  .editorconfig, .gitattributes, Prettier, ESLint, `npm run licenses:check` (cấm GPL/AGPL).
- GitHub Actions: Windows + macOS – typecheck, lint, format, unit, license, build, E2E, đóng gói.

**Kiểm thử** (tất cả đạt)

- Unit (Vitest): khóa vi/en khớp nhau, không rỗng, cùng biến `{{...}}`; mọi `t('...')` có khóa; không
  chữ cứng trong mọi file `.tsx` của giao diện (bộ dò dùng TypeScript AST, có test riêng); tương phản
  WCAG AA cho mọi cặp màu ở cả 2 chế độ; bo góc 12–16px; chuyển động 150–250ms; component; App
  (điều hướng, đổi ngôn ngữ/giao diện, báo lỗi lưu); trang Thư viện giao diện; lưu cài đặt; logger.
- E2E (Playwright for Electron): mở app theo ngôn ngữ hệ điều hành, đi qua 6 mục thanh bên, đổi ngôn
  ngữ + nhớ sau khi mở lại, đổi sáng/tối + nhớ, menu bằng bàn phím, không có Thư viện giao diện
  trong bản phát hành.

**Chưa làm / để batch sau**

- Thư mục dữ liệu theo SPEC mục 4, đổi vị trí trong Cài đặt.
- Visual regression, tab Nhật ký (Ctrl/Cmd+Shift+L), trung tâm tác vụ, chuẩn thông báo đầy đủ.
- Ký số, cập nhật tự động qua GitHub Releases, biểu tượng ứng dụng.
