# Đóng góp cho VoxMotion / Contributing

Cảm ơn bạn đã quan tâm! / Thanks for your interest!

## Bắt đầu

```bash
npm install
npm run dev      # mở ứng dụng
npm run check    # kiểm tra kiểu, lint, định dạng, kiểm thử, giấy phép
npm run e2e      # kiểm thử đầu-cuối (build trước)
```

## Quy tắc bắt buộc

1. **Không viết chữ cứng trong giao diện.** Mọi chữ người dùng thấy (kể cả `aria-label`, `title`,
   `placeholder`) lấy từ `t('...')`. Thêm khóa vào **cả** `src/ui/i18n/locales/vi.ts` và `en.ts`.
   Kiểm thử sẽ báo lỗi nếu thiếu khóa hoặc có chữ cứng.
2. **Dùng design tokens.** Màu, bo góc, khoảng cách, cỡ chữ, thời gian chuyển động lấy từ biến CSS
   `--vm-*` sinh ra từ `src/ui/tokens/tokens.ts`. Thêm màu mới thì thêm cặp tương phản vào
   `tokens.test.ts` (chuẩn WCAG AA).
3. **Tiếng Việt đơn giản,** không thuật ngữ kỹ thuật trên giao diện.
4. **Không bao giờ commit** khóa API, file `.env`, dữ liệu cá nhân, tên/thông tin liên hệ của ai,
   thư mục `starter-library/` hay `demo-projects/`.
5. **Giấy phép:** chỉ thêm thư viện/tài nguyên cho phép phân phối công khai; tránh GPL/AGPL; ghi vào
   `LICENSES.md`. `npm run licenses:check` phải đạt.
6. **Mã chỉ dùng khi phát triển** (trang thử nghiệm, dữ liệu giả lập) nằm trong thư mục `dev/`,
   mang dấu `DEV_ONLY_MARKER` và chỉ được nạp qua `import.meta.env.DEV`. Build phát hành sẽ thất bại
   nếu lọt vào.
7. **Không xóa, tắt hay nới lỏng kiểm thử.** Mỗi thay đổi phải giữ toàn bộ kiểm thử đạt.
8. Giao diện chạy trong sandbox: không import `electron` hay `node:*` trong `src/ui` hoặc
   `src/renderer`; thêm hàm vào cầu nối `src/preload` khi cần.

## Mô-đun

`core / providers / render / timeline / library / audio / ui / logging` — mỗi mô-đun có
`index.ts` và kiểm thử riêng (`*.test.ts` đặt cạnh mã).

## Gửi thay đổi

1. Tạo nhánh từ `main`.
2. Chạy `npm run check` và `npm run e2e`.
3. Mở pull request, mô tả ngắn thay đổi và cách kiểm tra. CI chạy trên Windows và macOS.

---

**English summary:** no hard-coded UI text (use `t()` and add keys to both `vi.ts` and `en.ts`);
use design tokens; never commit secrets or personal data; only permissively licensed dependencies
(no GPL/AGPL); dev-only code lives in `dev/` folders behind `import.meta.env.DEV`; never weaken
tests; run `npm run check` and `npm run e2e` before opening a pull request.

## Kiểm tra trước khi phát hành

Cài Gitleaks và chạy `python3 scripts/audit-public.py` để quét toàn bộ refs Git cùng các tệp chưa commit dự kiến công khai. Biến môi trường tùy chọn `VOXMOTION_PRIVATE_NAMES` nhận các tên cần giữ riêng, mỗi dòng một tên. Công cụ đối chiếu chúng với lịch sử và nội dung hiện tại. Các chuỗi giả trong kiểm thử được kiểm tra theo hash. Kiểm tra tên tác giả, email, số điện thoại và đường dẫn máy trong lịch sử, ảnh và bộ cài. Dùng runner đúng kiến trúc cho từng bộ cài vì Chrome và FFmpeg là binary riêng của nền tảng. Chỉ phát hành sau khi thử bản cài sạch, cập nhật giữ dữ liệu và xác nhận quyền phân phối các binary.

Mỗi kiến trúc macOS tạo một `latest-mac.yml`. Trước khi phát hành chung, chạy `node scripts/merge-mac-updates.mjs <manifest-arm> <manifest-intel> <manifest-chung>` với các DMG/ZIP nằm cạnh manifest tương ứng. Lệnh kiểm tra version, ghi chú, dung lượng và SHA-512. GitHub Release dùng manifest chung cho Mac, `latest.yml` cho Windows và giữ đúng tên của từng file được tham chiếu.
