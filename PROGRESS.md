# VoxMotion – Tiến độ

## Nâng cấp Trung tâm AI độc lập, Dashboard Chi phí trực quan, Logo Nếp gấp & Hệ thống Tooltip toàn ứng dụng (2026-12-02) ✅

- **Tích hợp Logo ứng dụng chính thức (`docs/branding/01-nep-gap.svg`, `build/icon.icns`, `build/icon.ico`, `Sidebar.tsx`, `electron-builder.yml`):**
  - Kế thừa logo chữ V giấy gấp vàng (**Nếp gấp**) từ bản `VoxMotion QA`, hiển thị sắc nét ngay đầu thanh điều hướng trái (`Sidebar.tsx`) và gắn biểu tượng ứng dụng cho bản đóng gói macOS/Windows trong `electron-builder.yml`.
- **Tách riêng Trung tâm AI (`#/ai`) & nâng cấp Dashboard Chi phí (`#/costs`) kế thừa ưu điểm từ `VoxMotion QA` (`src/ui/app/ai/*`, `src/ui/app/costs/*`, `routes.ts`, `App.tsx`, `SettingsPage.tsx`):**
  - Đưa mục **AI** ra ngoài thành mục hệ thống độc lập trên thanh điều hướng (không còn nhồi chật trong Cài đặt), bổ sung thẻ KPI tổng quan (_Kết nối_, _Sẵn sàng_, _Việc đã gán_), chuyển đổi nhanh **AI tác vụ / AI giọng nói**, danh sách kết nối dính (sticky) có huy hiệu nhận diện từng nhà cung cấp (`VendorBadge`), nút bật/tắt ẩn hiện khóa API ngay trong ô nhập, bảng danh mục model & giọng đọc (giữ đầy đủ hỗ trợ giọng + model ElevenLabs v3/v4) và lưới gán model theo từng tác vụ.
  - Nâng cấp trang **Chi phí** với thanh đo hạn mức tháng có vạch cảnh báo 80%, khối 4 chỉ số KPI, **Biểu đồ cột chi phí theo ngày** (`DailyChart.tsx`) có xem chi tiết khi di chuột/phím Tab, thanh tỷ trọng theo nhà cung cấp, nút chọn nhanh hạn mức `$5/$10/$20/$50`, làm mờ thông minh cột giá không áp dụng cho giọng đọc, và bảng lịch sử hiển thị song song USD/VND.
  - Gỡ bỏ `AiSettings.tsx/.css` cũ trong Cài đặt, chuyển toàn bộ đường dẫn lỗi thiếu khóa API từ Dự án/Bài đăng trỏ thẳng sang `#/ai`.
- **Hệ thống Chú thích nổi (Tooltip & InfoTip) toàn diện trên tất cả màn hình (`Tooltip.tsx`, `Tooltip.css`, `locales/vi.ts`, `locales/en.ts`):**
  - Mở rộng `Tooltip` hỗ trợ căn lề `align="start" | "center" | "end"` chống tràn mép và bổ sung biểu tượng chú thích gọn `<InfoTip>` giải thích trực tiếp các thông số kỹ thuật và thao tác dễ gây nhầm lẫn tại: **Trung tâm AI**, **Chi phí**, **Tạo dự án / Kịch bản / Tài nguyên / Giọng đọc**, **Timeline Studio** (chế độ tiết kiệm RAM, lưới cân giữa, keyframe, đường cong gia tốc, cắt giấy, phủ kín, chuyển động thở, hít mốc), **Kho** (quét lại, tìm kiếm ngữ nghĩa offline), **Thương hiệu** (lưới vùng an toàn), **Bài đăng** và **Cài đặt** (độ lớn chuẩn `LUFS`).
- **Kiểm thử & nghiệm thu trực tế:** `format`, `typecheck`, `lint`, `vitest` (58/58 tệp, 1.088/1.088 bài gồm `costStats.test.ts`), `playwright tests/e2e/ai.spec.ts` (PASS), `build` + `check-release-bundle` và chụp kiểm chứng trực tiếp trên Electron cho các màn hình **AI**, **Chi phí** và **Dự án**.

## Nâng cấp toàn diện hệ thống Đạo diễn Hình ảnh AI (Visual Director), Lựa chọn Tài nguyên, Bố cục Khung hình Thích ứng, Motion Budget & Tự Kiểm duyệt (2026-12-02) ✅

- **Tư duy Đạo diễn Hình ảnh & Chống lặp bố cục (`src/core/project/visualDirector.ts`, `src/main/scriptPrompt.v1.ts`, `src/core/project/scriptDraft.ts`):**
  - Nâng cấp prompt lên `script-v2` và xây dựng động cơ quyết định đạo diễn `planSceneDirection()` phân tích mục đích từng cảnh (`hook`, `context`, `mechanism`, `comparison`, `data`, `geography`, `story`, `takeaway`), ngôn ngữ thẩm mỹ (`paper-cutout`, `photo-collage`, `newspaper`, `infographic`, `map-focus`, `minimal-editorial`) và 7 phương án bố cục (`focal-center`, `asymmetric-split`, `layered-depth`, `diagonal-flow`, `vertical-stack`, `grid-compare`, `open-canvas`).
  - Chặn lặp cùng một bố cục ở các cảnh kế tiếp và phối hợp linh hoạt chuyển cảnh cắt thẳng (`cut`) với chuyển cảnh giấy thủ công (`paperSlide`, `paperTear`, `pageTurn`, `paperFold` — không bao giờ gắn hiệu ứng chuyển cảnh ở cảnh 1).
- **Chọn lọc Tài nguyên Thông minh, Cảnh báo 4 mức & Tự tinh gọn minh bạch (`curateSceneAssets`, `src/main/scriptDraft.ts`):**
  - Phân biệt khái niệm chỉ nhắc thoáng qua trong lời đọc với chủ thể thực sự cần lên hình (`essential`), bỏ cơ chế nhồi tài nguyên điểm 0 ngẫu nhiên vào slot phụ.
  - Tự động phát hiện và tinh gọn tài nguyên trùng lặp, bản đồ sai ngữ cảnh phi địa lý, đạo cụ phụ thiếu hình hoặc vượt ngưỡng mật độ khung hình (lưu rõ danh sách `prunedAssets`), tự chuyển hình cắt rời gán nhầm làm `background` về `hero`, bảo vệ tuyệt đối chủ thể `essential: true` và phát cảnh báo chuẩn `LOW / MEDIUM / HIGH / CRITICAL` kèm nguyên nhân + gợi ý xử lý.
- **Bố cục Thích ứng Khung Dọc `9:16` & Khung Ngang `16:9`, Tiêu đề Chọn lọc & Vùng An toàn Phụ đề (`computeCanvasSafeBounds`, `resolveAdaptiveZoneCoords`, `resolveHierarchyBounds`):**
  - Gỡ bỏ ràng buộc ép tiêu đề trên 100% cảnh (`onScreen` cho phép rỗng, `titleMode: 'none'` tự ẩn tiêu đề khi cảnh thuần thị giác hoặc lặp nguyên văn lời đọc); dành trước vùng an toàn phụ đề (`subtitleTop`) và tiêu đề ngay từ bước tính tọa độ.
  - Xây dựng riêng bố cục gốc cho khung dọc `9:16` theo đường đọc dọc/chéo (`vertical-stack`, `diagonal-flow`, tách cặp `left`/`right` theo trục Y phía trên phụ đề thay vì ép 2 cột ngang hẹp), giữ kích thước chủ thể chính nổi bật và hỗ trợ đánh dấu **Chồng lớp chủ đích** (`intentionalOverlap`) cho cảnh Collage chiều sâu.
- **Motion Director, Motion Budget, Keyframe Sanitizer & Camera tách nền giấy tĩnh (`VoxVideo.tsx`, `voicePipeline.ts`):**
  - Áp dụng ngân sách chuyển động chặt chẽ (`static`, `subtle`, `object-driven`, `camera-driven`, `combined`): tối đa 1 chuyển động chính mỗi cảnh, khóa camera khi vật thể có quỹ đạo keyframe phức tạp để không xung đột thị giác, và hỗ trợ cảnh tĩnh hoàn toàn (`fadeIn` gọn, `keyframes: []`).
  - Bộ lọc `sanitizeAndCompileKeyframes()` tự loại bỏ keyframe vô nghĩa/tĩnh, sửa nhấp nháy `opacity` giữa clip, làm mượt bước nhảy vận tốc/tỷ lệ đột ngột (chống teleport) và kẹp quỹ đạo trong vùng an toàn trên phụ đề.
  - Tách lớp nền giấy/ảnh nền (`SceneBackground` & `cover`) ra ngoài khung biến đổi Camera trong `VoxVideo.tsx` khi `staticBackdrop === true` để nền đứng yên 100% trong khi tiền cảnh thực hiện mượt `cameraZoom`, `cameraPan` và `parallax`.
- **Quy trình Tự Kiểm duyệt 2 vòng & Giao diện Đạo diễn Trực quan (`validateAndAutoFixScene`, `SceneAssetsBoard.tsx`, `ScriptPage.tsx`, `TimelineEditor.tsx`):**
  - Mô phỏng hộp bao thực tế tại 5 mốc thời gian mỗi cảnh (`8%`, `28%`, `50%`, `72%`, `92%`) để tự đẩy vật thể chạm phụ đề/tiêu đề, tự tách chồng lấn ngoài ý muốn (theo trục Y trên `9:16`, trục X trên `16:9`), chấm điểm chất lượng bố cục và kiểm tra lại sau sửa.
  - Hiển thị huy hiệu Đạo diễn, Điểm bố cục, Cảnh báo 4 mức, Tài nguyên đã tinh gọn, Tự căn chỉnh và nút 1 chạm **Tối ưu bố cục & chuyển động** ngay tại Bước 2 (**Tài nguyên**) cùng mục kiểm tra Đạo diễn trong **Kiểm tra trước xuất** của **Timeline**.
- **Kiểm thử & nghiệm thu thực tế:** `format`, `typecheck`, `lint`, `vitest` (57/57 tệp, 1.082/1.082 bài gồm `visualDirector.test.ts` kiểm thử đủ 10 nhóm kịch bản), `build`, `scripts/test-main-flow.mjs` (MAE 5,64; 300 clip / 5 phút seek 24,9 ms) và kiểm chứng trực quan 7 ảnh chụp trực tiếp trên Electron cho cả dự án dọc `9:16` lẫn ngang `16:9`.

## Xây dựng hoàn chỉnh tab Thương hiệu (Logo & Mở đầu thủ công gắn tự động khi xuất) và tab Bài đăng AI đa nền tảng (2026-12-02) ✅

- **Tab Thương hiệu (`src/core/brand.ts`, `src/main/brandStore.ts`, `src/ui/app/brand/BrandPage.tsx`, `BrandPage.css`):**
  - **Logo thương hiệu trên video (100% tải lên thủ công, không dùng AI):** hỗ trợ tải PNG nền trong suốt, JPG, WebP hoặc SVG (tự động raster hóa SVG thành PNG sắc nét có alpha), hiển thị hình thu nhỏ nền caro, công tắc bật/tắt **Chèn logo vào mọi video xuất**, 5 nút đặt vị trí nhanh (_Trên trái_, _Trên phải_, _Dưới trái_, _Dưới phải_, _Giữa khung_), thanh chỉnh Vị trí X/Y, Kích thước và Độ mờ, cùng **ô xem trước trực quan kéo-thả trực tiếp** có đổi tỷ lệ khung hình (`16:9`, `9:16`, `1:1`, `4:5`) và lưới vùng an toàn.
  - **Ảnh / Video mở đầu (Intro):** hỗ trợ tải ảnh (`PNG`, `JPG`, `WebP`, tùy chỉnh thời lượng 1–10s) hoặc video (`MP4`, `WebM`, `MOV`, tự đọc thời lượng/độ phân giải/âm thanh bằng `ffprobe`, tối đa 30s), xem trước ảnh hoặc phát `<video controls>` ngay tại chỗ kèm công tắc bật/tắt **Chèn mở đầu vào mọi video xuất**.
  - **Tích hợp trực tiếp vào luồng xuất MP4 & Preview (`VoxVideo.tsx`, `renderProject.ts`, `applyBranding.ts`, `finishSubtitledExport.ts`, `TimelineEditor.tsx`):** khi bật, logo được dựng trực tiếp trên từng khung hình 1:1 khớp bản xem trước (không tốn thêm lượt mã hóa lại) và hiện ngay trong Timeline; ảnh/video mở đầu được ghép đầu video bằng đúng bộ lọc FFmpeg đóng gói sẵn của Remotion (`scale`/`crop`/`format`/`anullsrc`/`concat`) và tự dịch mốc thời gian phụ đề `.srt`/`.vtt` tương ứng.
- **Tab Bài đăng AI đa nền tảng (`src/core/posts.ts`, `src/main/postsService.ts`, `src/ui/app/posts/PostsPage.tsx`, `PostsPage.css`):**
  - Bố cục Studio 2 cột: cột trái chọn dự án trong danh sách các dự án đã tạo (có ảnh bìa, khổ hình, số cảnh và ô tìm kiếm nhanh); cột phải cho xem nhanh kịch bản, chọn một hoặc nhiều nền tảng (**YouTube**, **TikTok**, **Facebook**), chọn phong cách viết, ngôn ngữ và ghi chú/CTA tùy chọn.
  - Báo giá minh bạch trước khi gọi AI, đọc toàn bộ kịch bản + mốc thời gian chương thực tế của dự án để sinh tiêu đề, mô tả/nội dung, CTA, hashtag chuẩn riêng từng nền tảng (và từ khóa SEO cho YouTube); hỗ trợ chỉnh sửa trực tiếp, lưu bản nháp `posts.json` trong thư mục dự án, đếm ký tự và nút sao chép từng phần hoặc **Sao chép toàn bộ**.
- **Kiểm thử & nghiệm thu trực tế:** `format`, `typecheck`, `lint`, `vitest` (56/56 tệp, 1.071/1.071 bài gồm `brandStore.test.ts`, `postsService.test.ts`, `applyBranding.test.ts` chạy FFmpeg thật), `build`, `scripts/test-main-flow.mjs` (MAE 5,65; 300 clip / 5 phút seek 31,6 ms) và kiểm thử sống trên Electron xác nhận video MP4 xuất thật có đủ cả 2s Intro mở đầu (`12,11s`) lẫn Logo góc trên phải khớp pixel 1:1 cùng quy trình tạo/sửa/lưu/chép bài đăng YouTube/TikTok/Facebook.

## Sửa triệt để phát âm thanh Nghe thử giọng đọc, mở kho ảnh nền toàn diện trong Timeline & nâng cấp danh mục AI toàn luồng (2026-12-02) ✅

- **Khắc phục triệt để lỗi Nghe thử giọng đọc không phát tiếng (`src/renderer/index.html`, `ScriptEditor.tsx`):**
  - Bổ sung `data:` vào chính sách CSP `media-src` (`http://127.0.0.1:* 'self' data: blob:`) — nguyên nhân gốc khiến Chromium chặn âm thầm toàn bộ audio base64 từ nút **Nghe thử** từng cảnh và trình nghe thử mẫu.
  - Chuyển đổi audio base64 sang `Blob` URL (`URL.createObjectURL`) kèm giải phóng bộ nhớ (`URL.revokeObjectURL`) cho cả nút nghe từng cảnh lẫn trình `<audio>` nghe mẫu, đồng thời hiển thị cảnh báo lỗi rõ ràng nếu âm thanh không phát được thay vì nuốt lỗi im lặng.
- **Mở khóa hoàn toàn ảnh nền từ kho cho mọi cảnh trên Timeline (`VoxVideo.tsx`, `timelineEdit.ts`, `TimelineEditor.tsx`, `TimelineEditor.css`):**
  - `SceneBackground` hỗ trợ trực tiếp `clip.props.bgAssetRef` và `bgOpacity`, dựng ảnh/SVG nền phủ tràn khung tĩnh tuyệt đối (không rung/nghiêng) nằm dưới toàn bộ lớp vật thể và chữ; `replaceContent` trên track `Cảnh` giữ nguyên bố cục đa lớp thay vì ép sang mẫu `photo`.
  - Bổ sung thẻ **Ảnh nền từ kho** ngay đầu tab Inspector **Nền & Phụ đề** (xem thumbnail nền hiện tại, **Chọn / Thay ảnh nền từ kho** với bộ lọc **Nền kho** / **Tất cả ảnh & SVG**, **Áp dụng toàn video**, **Bỏ ảnh nền (dùng giấy)** và thanh kéo **Độ rõ ảnh nền**).
  - Bấm vào bất kỳ nền nào ở tab **Nền** của thư viện trái (hoặc kéo thả vào track `Cảnh`) sẽ áp dụng trọn thời lượng cho cảnh hiện tại và tự dọn lớp nền `cover` cũ trùng lặp thay vì chèn mẩu 3 giây đè lên lớp trung cảnh.
- **Rà soát & nâng cấp toàn luồng Prompt + Danh mục kho cho AI (`src/main/scriptDraft.ts`, `src/main/scriptPrompt.v1.ts`, `src/main/voicePipeline.ts`):**
  - Tái cấu trúc `buildLibraryCatalog()` thành 4 danh mục rõ ràng gửi thẳng cho AI (`backgrounds`, `visuals`, `sfx`, `music`), lọc tách biệt hoàn toàn ảnh nền (`images/backgrounds`) khỏi chủ thể tiền cảnh khi ghép tài nguyên, và bổ sung hướng dẫn chống chồng vùng/chọn nền & SFX sát kho thật trong `SCRIPT_PROMPT`.
  - `syncVoiceTimeline` tự bảo toàn tùy chỉnh nền cảnh (`bgAssetRef`, `bgOpacity`, `paper`) của người dùng khi tạo lại giọng đọc từng cảnh.
- **Kiểm thử & nghiệm thu trực quan:** `format`, `typecheck`, `lint`, `vitest` (53/53 tệp, 1.064/1.064 bài), `build`, `scripts/test-main-flow.mjs` (MAE 5,63; 300 clip / 5 phút seek 25,3 ms) và kiểm thử thực tế trên Electron xác nhận phát audio `Nghe thử` thành công (`readyState: 4`, `duration: 4.92s`, `paused: false`, **0 lỗi CSP**) cùng toàn bộ quy trình thay/áp dụng/xóa ảnh nền từ kho trên Timeline.

## Nạp đầy đủ toàn bộ kho tài nguyên trong Timeline & biên đạo Keyframe chuyển động AI kèm Easing (2026-12-02) ✅

- **Hiển thị đầy đủ toàn bộ kho tài nguyên (gỡ bỏ giới hạn 48/80 mục) (`TimelineEditor.tsx`, `SceneAssetsBoard.tsx`, `ScriptPage.tsx`):**
  - Tự động nạp phân trang 100 mục/lượt xuyên suốt toàn bộ kho SQLite cho **Thư viện trái Timeline** (dùng đúng `categoryId` của `images/backgrounds` ở tab _Nền_), **hộp chọn Thay/Thêm lớp trên Timeline**, **hộp chọn Bước 3 (Tài nguyên)** và **Bước 1 (Ảnh từ kho)**, kèm số lượng tổng và nạp thumbnail song song đầy đủ không bị cắt.
- **Biên đạo chuyển động Keyframe AI kèm đường cong Easing (`scriptDraft.ts`, `scriptPrompt.v1.ts`, `voicePipeline.ts`):**
  - Bổ sung `keyframes` (`at`, `dx`, `dy`, `scale`, `rotation`, `opacity`, `easing: linear | easeIn | easeOut | easeInOut`) vào lược đồ `assetRequest` / `strictAssetRequest` và hướng dẫn đạo diễn `SCRIPT_PROMPT` để AI chủ động tạo quỹ đạo chuyển động mượt mà khi cảnh cần chuyển động (tên lửa phóng lên, mây trôi ngang, phóng nhấn mạnh chi tiết, trượt đối chiếu…).
  - `syncVoiceTimeline` biên dịch trực tiếp `request.keyframes` thành `clip.keyframes` có easing thật, hiện rõ các mốc kim cương ngay trên Timeline để chỉnh sửa tiếp.
- **Trình chỉnh Keyframe & Easing + 5 mẫu chuyển động 1 chạm trong Inspector Timeline (`TimelineEditor.tsx`, `TimelineEditor.css`, `timelineEdit.ts`):**
  - Bổ sung chọn đường cong Easing mặc định, danh sách từng điểm Keyframe (`f0`, `f42`…) bấm nhảy thẳng tới khung hình, đổi Easing trực tiếp từng mốc hoặc xóa từng mốc, cùng 5 mẫu chuyển động 1 chạm (_Trượt vào mượt_, _Phóng nhấn mạnh_, _Bay lên mượt_, _Lướt ngang cảnh_, _Nhún bật đàn hồi_).
- **Kiểm thử & nghiệm thu trực quan:** `format`, `typecheck`, `lint`, `vitest` (53/53 tệp, 1.063/1.063 bài gồm unit test biên dịch AI keyframe), `build`, `scripts/test-main-flow.mjs` (MAE 4,34; 300 clip / 5 phút seek 17,7 ms) và kiểm thử trực quan Electron xác nhận nạp đủ `125/125` tài nguyên cả thư viện trái lẫn hộp Thay lớp cùng giao diện Keyframe & Easing.

## Nâng cấp Timeline Pro NLE mượt mà, thuộc tính lớp phản hồi trực tiếp, nút nghe từng cảnh, dấu tích stepper & tự động gắn Nền + SFX (2026-12-02) ✅

- **Dấu tích hoàn thành stepper tinh gọn & nút Nghe thử từng cảnh giọng đọc (`ScriptPage.css`, `ScriptEditor.tsx`, `src/main/scriptEditor.ts`):**
  - Thiết kế lại huy hiệu bước hoàn thành dạng chấm xanh ngọc chuyển sắc kèm dấu tích đậm sắc nét và hiệu ứng phát sáng nhẹ.
  - Bổ sung lệnh `action: 'sceneAudio'` và nút **Nghe thử / Dừng** ngay trên từng thẻ cảnh đã có giọng đọc trong Bước 3 để nghe kiểm tra từng phân đoạn độc lập.
- **Thiết kế lại Phòng dựng Timeline chuẩn NLE mượt mà, giảm lag 13× & tập trung bộ nhớ (`TimelineEditor.tsx`, `TimelineEditor.css`, `ScriptPage.tsx`):**
  - Ghi nhớ (`useMemo`) `inputProps` cho Remotion `<Player>`, tách `TrackRows` và `Wave` bằng `React.memo`, hợp nhất kim playhead thành một lớp phủ duy nhất (`pointer-events: none`) kèm thanh thước thời gian cao 36px kéo trượt mượt 60fps bằng `requestAnimationFrame` — không còn khựng hay bấm trượt nhầm vào clip.
  - Tự động giải phóng `ScriptEditor` và bộ nhớ thumbnail khi mở Bước 4 (Timeline) để dồn bộ nhớ và CPU cho phòng dựng.
  - Benchmark 300 clip / 5 phút giảm từ **237,9 ms** xuống còn **18,0 ms** (nhanh hơn **13,2×**).
- **Thuộc tính lớp phản hồi trực tiếp & đầy đủ thông số + Bộ chọn Thay lớp có thumbnail & tìm kiếm (`TimelineEditor.tsx`, `VoxVideo.tsx`):**
  - Sửa lỗi khiến chỉnh `X/Y/Scale/Rotation/Opacity` trên lớp Chữ (`StyledTitle`) hoặc ảnh phủ kín nền (`PaperShape` cover) không đổi trực tiếp trên khung hình; áp dụng trực tiếp vào `clip.transform` khi chưa đặt keyframe (vẫn hỗ trợ thêm/xóa keyframe chủ động).
  - Bổ sung thanh kéo `ScrubBar` mượt + ô số cho Vị trí X/Y, Tỷ lệ, Xoay, Độ mờ, Lật ngang/dọc, Hiệu ứng vào (`Pop`/`Slide`/`Fade`/Không), Chuyển động nền (`Tĩnh`/`Breathe`/`Float`/`Sway`), Nội dung & kiểu/màu chữ trực tiếp, Âm lượng/Fade/Lặp lại và Độ đậm vân giấy; thêm bộ chọn **Thêm loại lớp** cho mọi loại track (`Cảnh`, `Hình`, `Chữ`, `Phụ đề`, `Giọng`, `Nhạc nền`, `SFX`, `Ambience`) và nút **Thêm chữ** nhanh.
  - Thay danh sách chữ ở nút **Thay lớp** và thư viện bên trái (4 tab _Hình ảnh_, _Nền_, _Nhạc & SFX_, _Kiểu chữ_) thành lưới **thumbnail thu nhỏ** trên nền giấy ấm kèm thanh tìm kiếm rõ ràng.
- **Tự động bổ sung Nền editorial & SFX chuẩn Vox (`src/main/scriptDraft.ts`, `src/main/scriptPrompt.v1.ts`):**
  - Gỡ bỏ đoạn bỏ qua `role === 'background'`, bật fallback cho `sfx` và tự động ghép ảnh nền editorial (`images/backgrounds`), hiệu ứng âm thanh Vox (`paper`/`whoosh`/`pop`/`click`/`ding`) cùng nhạc nền nhẹ khi kho đã có tài nguyên duyệt.
- **Khắc phục triệt để thêm tài nguyên ở Bước 3 (Tài nguyên) & tìm kiếm đầy đủ kho ảnh ở Bước 1 (Nhập) (`src/main/scriptEditor.ts`, `src/main/voicePipeline.ts`, `SceneAssetsBoard.tsx`, `ScriptPage.tsx`):**
  - Thêm tài nguyên ở Bước 3 tự nhận diện vai trò theo danh mục (`backgrounds` → `Nền/Tràn khung`, `symbols` → `Điểm nhấn/Nhỏ`, `maps/buildings/nature` → `Trung cảnh`, còn lại → `Chủ thể`) và tự chọn **vùng trống chưa bị chiếm** thay vì ép vào `Giữa` đè lên lớp cũ; bỏ trần cắt bớt lớp và chỉ `fadeOut` thay thế chủ thể cùng vùng khi cả hai có `trigger` lời đọc riêng biệt.
  - Bổ sung bộ chọn **Vai trò · Kích thước · Vị trí** trực tiếp trên từng thẻ tài nguyên (`op: 'update'`) và ngay trong hộp thoại **+ Thêm tài nguyên** (`Tự nhận diện` / `Tự tránh chồng`).
  - Bước 1 (**Ảnh từ kho**) gọi tìm kiếm FTS trực tiếp từ SQLite qua `api.librarySearch` trên toàn bộ kho (`image`, `svg`, `map`), hiển thị tổng số kết quả (`Đang hiện X/Y tài nguyên`) và nút **Tải thêm tài nguyên** thay vì giới hạn cứng 100 ảnh đầu.
- **Kiểm thử & nghiệm thu trực quan:** `format`, `typecheck`, `lint`, `vitest` (53/53 tệp, 1.062/1.062 bài), `build`, `scripts/test-main-flow.mjs` (MAE 4,33; 300 clip / 5 phút seek 18,0 ms) và đối chiếu trực quan ảnh chụp Step 1 tìm kiếm kho + Step 3 điều khiển vai trò/vị trí/kích thước + Timeline Pro NLE.

## Nâng cấp tạo giọng thật, thanh tiến trình từng cảnh, mô hình ElevenLabs v3/v4 trực tiếp & thiết kế lại Kịch bản + Tài nguyên (2026-12-02) ✅

- **Tạo giọng thật chặt chẽ & không trả kết quả giả khi ElevenLabs lỗi (`src/main/index.ts`, `ScriptEditor.tsx`):**
  - Chỉ dùng danh sách dự phòng `ttsFallbacks` khi người dùng chọn chế độ **Tự động theo thứ tự ưu tiên** (`provider === 'auto'`), còn khi chọn rõ **ElevenLabs** (hoặc nguồn cụ thể khác) thì chỉ chạy đúng nguồn đó và báo lỗi thật ngay khi thất bại.
  - Sửa lỗi khiến bấm **Tạo giọng cho cảnh cần cập nhật** tưởng như im lặng: tự đồng bộ lại `revision` mới nhất khi chuyển vào bước Giọng đọc, hiển thị hộp cảnh báo lỗi đỏ nổi bật ngay trên nút tạo giọng kèm nút sửa nhanh 1 chạm **Áp dụng đơn giá mặc định & Báo giá lại** (khi mô hình mới như `v3`/`v4` chưa có đơn giá) và **Tải lại phiên bản mới nhất** (khi `staleScript`), đồng thời báo rõ khi toàn bộ cảnh đã khớp giọng.
- **Thanh tiến trình tổng & thanh tiến trình trực tiếp cho từng cảnh (`ScriptEditor.tsx`, `ScriptPage.css`):**
  - Bổ sung thanh tiến trình tổng (`X/Y cảnh`, phần trăm trực tiếp) ở thẻ tóm tắt và thanh tiến trình riêng (`role="progressbar"`) trên từng thẻ cảnh (`Đang chờ` → `Đang tạo giọng` → `Đang tải về` → `Đang căn chữ` → `Đã xong` xanh lục / `Lỗi` đỏ).
- **Nạp trực tiếp danh sách mô hình ElevenLabs mới nhất (`v3`, `v4`, ...) & lọc giọng theo ngôn ngữ (`src/providers/index.ts`, `src/main/ai-service.ts`, `ScriptEditor.tsx`):**
  - Bổ sung `TTSProvider.listModels()` gọi `GET /v1/models` của ElevenLabs (lọc `can_do_text_to_speech !== false`, sắp xếp mới nhất trước: `eleven_v4*` → `eleven_v3*` → `eleven_multilingual_v2` → `eleven_flash_v2_5` → `eleven_turbo_v2_5`) và mở rộng `AiService.list(..., 'models')` cho các dịch vụ TTS; thêm bộ lọc nhanh **Mọi ngôn ngữ / Tiếng Việt / Tiếng Anh** trên thẻ giọng đọc.
- **Thiết kế lại Bước 1 (Kịch bản) & Bước 2 (Tài nguyên) theo bố cục Studio 2 cột mạch lạc (`ScriptEditor.tsx`, `ScriptPage.tsx`, `SceneAssetsBoard.tsx`, `ScriptPage.css`):**
  - **Kịch bản (Bước 1):** Mục lục cảnh cố định bên trái (lọc `Tất cả cảnh` hoặc chọn từng cảnh đánh số `01`..`N`, nút duyệt/thêm cảnh nổi bật, gom các công cụ AI viết lại / phát âm / lịch sử vào khối thu gọn); bên phải là thẻ biên tập cảnh sạch gọn (Tiêu đề + Chữ trên màn hình 2 cột, Lời đọc rõ thoáng, bỏ phần trùng lặp của bước Tài nguyên và Giọng đọc).
  - **Tài nguyên (Bước 2):** Thanh tóm tắt `X/Y tài nguyên đã khớp` + khổ hình khóa + nút Tiếp tục nổi bật; mục lục cảnh cố định bên trái có nhãn tỷ lệ khớp/thiếu theo từng cảnh; thẻ Storyboard bên phải hiển thị trích đoạn lời đọc cùng thẻ tài nguyên nền giấy ấm `#f6ebd0`, nạp thumbnail song song 4 luồng và biểu tượng âm thanh riêng (`music`).
- **Kiểm thử & nghiệm thu trực quan:** `format`, `typecheck`, `lint`, `vitest` (53/53 tệp, 1.060/1.060 bài gồm unit test `listModels()` ElevenLabs `v4`/`v3`/`v2`), `build`, `scripts/test-main-flow.mjs` (MAE 7,53) và đối chiếu trực tiếp ảnh chụp 1440×900 cả 3 bước Kịch bản, Tài nguyên và Giọng đọc.

## Thiết kế lại bước Giọng đọc & bộ chọn mô hình/giọng AI trực quan (2026-12-01) ✅

- **Danh sách mô hình TTS gợi ý sẵn & tự chọn mặc định (`ScriptEditor.tsx`):**
  - Bổ sung bộ mô hình gợi ý sẵn theo từng nhà cung cấp (`ElevenLabs`: `eleven_multilingual_v2`, `eleven_flash_v2_5`, `eleven_turbo_v2_5`; `OpenAI`: `tts-1`, `tts-1-hd`, `gpt-4o-mini-tts`; `Google Cloud`: `neural2`, `wavenet`, `standard`; `Local`: `kokoro`, `tts-1`; `VieNeu-TTS`: `vieneu-tts-int8`), tự ưu tiên mô hình đã có đơn giá trong `budget.rates` và vẫn hỗ trợ nhập mã mô hình tùy chỉnh.
  - Tự động chọn sẵn nhà cung cấp giọng đọc khả dụng đầu tiên cho dự án mới thay vì để trống.
- **Tự động nạp danh sách giọng dạng thẻ trực quan (`ScriptEditor.tsx`, `ScriptPage.css`):**
  - Tự động gọi `aiList(..., 'voices')` ngay khi vào bước Giọng đọc hoặc đổi nhà cung cấp, tự chọn sẵn giọng miễn phí đầu tiên nếu chưa có giọng.
  - Hiển thị lưới thẻ giọng đọc có ô tìm kiếm theo tên/ngôn ngữ, bộ lọc **Chỉ hiện giọng miễn phí**, nhãn miễn phí/gói trả phí, nút làm mới và tùy chọn nhập ID giọng thủ công.
- **Bố cục Voice Studio 2 cột mạch lạc & mở khóa bước Giọng đọc cho dự án đã có giọng (`ScriptEditor.tsx`, `ScriptPage.tsx`):**
  - Cột trái theo đúng trình tự **1. Nguồn giọng & Mô hình → 2. Chọn giọng đọc → 3. Nghe thử trước khi tạo** (tự điền sẵn câu đầu kịch bản); cột phải gồm thẻ tóm tắt tiến độ + nút tạo giọng chính và danh sách cảnh đánh số kèm trạng thái và nút nhập bản ghi tay. Ẩn lịch sử phiên bản kịch bản khi đang ở bước Giọng đọc.
- **Kiểm thử & nghiệm thu:** `format:check`, `typecheck`, `lint`, `vitest`, `build`, `scripts/test-main-flow.mjs` (MAE 7,53) và đối chiếu trực quan ảnh chụp bước Giọng đọc thực tế (tự nạp đủ 30 giọng ElevenLabs + mô hình `eleven_multilingual_v2`).

## Nâng cấp trang Chi phí AI, giới hạn 15 phút, hủy tạo dự án, chọn ảnh kho trực quan & thumbnail dự án (2026-12-01) ✅

- **Thiết kế lại bảng Chi phí AI rõ ràng và logic hơn (`AiSettings.tsx`, `AiSettings.css`):**
  - Bổ sung dải 3 thẻ KPI tổng quan (**Đã chi tháng này** kèm thanh tiến độ và nhãn trạng thái hạn mức, **Hạn mức còn lại**, **Lượt gọi & Tỷ giá**).
  - Gom **Hạn mức & Tỷ giá** cùng **Bảng đơn giá (USD / 1 triệu đơn vị)** vào bố cục bảng căn cột thẳng hàng (làm mờ cột không áp dụng theo loại dịch vụ LLM/giọng nói), thêm phần **Tổng hợp theo dịch vụ (tháng này)** và **Lịch sử chi phí** có lọc theo nhà cung cấp và cột quy đổi VNĐ.
- **Mở rộng thời lượng dự án lên 15 phút (900 giây) & sửa triệt để lỗi `"Dịch vụ trả về dữ liệu không đọc được"`:**
  - Nâng trần `MAX_SCRIPT_SECONDS = 900`, độ dài mỗi cảnh `3–15s`, tối đa `200` cảnh trong `src/core/project/scriptDraft.ts` và `src/core/project/scriptEditor.ts`, kèm thanh trượt 6–900 giây và 6 nút chọn nhanh (`30 giây` → `15 phút`) ở `ScriptPage.tsx`.
  - Hỗ trợ sinh kịch bản chia phần liên tiếp (`scriptParts`) cho video dài >90 giây để không vượt giới hạn token đầu ra; tự gỡ khối markdown JSON, chuẩn hóa `textStyle`, kẹp mốc `cue.at` và tự cân đối độ lệch thời lượng nhỏ (`normalizeDuration`) thay vì loại bỏ bản nháp hợp lệ (`src/main/scriptDraft.ts`, `src/main/scriptPrompt.v1.ts`).
- **Hủy tạo dự án giữa chừng thật qua `AbortSignal` (`IPC.scriptCancel`):**
  - Truyền `AbortSignal` xuyên suốt từ UI (`ScriptPage.tsx`) → `IPC.scriptCancel` (`src/main/index.ts`) → `generateScript` → `AiService` → `providers/index.ts` (`AbortSignal.any`), đồng thời tách nút **Hủy tạo dự án** và `TaskProgress` ra ngoài `<fieldset disabled={busy}>` để luôn bấm hủy được ngay lập tức.
- **Bộ chọn ảnh từ kho trực quan kèm chế độ "AI tự chọn từ kho" (`ScriptPage.tsx`, `ScriptPage.css`):**
  - Thay hộp `<select multiple>` chỉ hiện chữ bằng thanh chuyển **AI tự chọn từ kho** / **Tự chọn từ kho** kèm ô tìm kiếm, dải thẻ đã chọn có ảnh thu nhỏ và lưới 4 cột nạp song song thumbnail thật từ kho.
- **Thumbnail thật cho thẻ dự án ở Project Hub (`src/main/scriptEditor.ts`, `ScriptPage.tsx`):**
  - Tự trích và lưu cache khung hình `cover.jpg` từ MP4 đã xuất (hoặc dùng ảnh tài nguyên chính / thumbnail kho cho bản nháp chưa xuất) hiển thị trực tiếp trên thẻ dự án.
- **Kiểm thử & nghiệm thu trực quan:** `format:check`, `typecheck`, `lint`, toàn bộ `vitest` (53/53 tệp, 1.059/1.059 bài), `build`, `tests/e2e/ai.spec.ts` (1/1), `scripts/test-main-flow.mjs` (MAE 7,55, seek 49,2 ms) và kiểm tra ảnh chụp trực tiếp cả 3 màn hình mới.

## Nâng cấp chất lượng tự vận hành video chuẩn Vox (2026-12-01) ✅

- **Cố định hoàn toàn nền cảnh & giảm độ rung vật thể về mức tự nhiên chuẩn Vox:**
  - Nền giấy (`SceneBackground`) và ảnh nền phủ kín (`cover`) khóa phẳng tuyệt đối (`staticBackdrop: true`, `jitterScale={0}`, loại bỏ nghiêng `-3deg`, băng dính, viền ảnh, rung stop-motion và hiệu ứng `camera`/`parallax`/`breathing` trên lớp nền) trong `src/render/composition/PaperLayer.tsx`, `src/render/composition/VoxVideo.tsx` và `src/main/voicePipeline.ts`.
  - Lớp tiền cảnh (`editorLayer`) giảm biên độ rung stop-motion xuống `jitterScale={0.22}` và dùng chuyển động `subtleEntrance`/`subtleBreathing` êm nhẹ (`breathe` 1,4% chu kỳ 4,8s; `float` 0,7%; `sway` 0,75°), không tự tiêm `defaultBreathing` ồn ào (`noAutoMotion: true`).
  - Tiêu đề cảnh (`StyledTitle`) vào nhanh 10 khung và thoát gọn 5 khung cuối để không còn bị mờ mất sớm khi lời thoại vẫn đang đọc; tự chuyển sang nhãn giấy tương phản cao (`classic`) khi đặt trên nền ảnh phủ kín.
- **Tỉ lệ bounding-box chuẩn xác, hết cảnh trống chữ và nhịp xuất hiện thông minh:**
  - `PaperShape` tính kích thước theo hộp chứa `maxW`/`maxH` bảo toàn tỉ lệ tự nhiên (`aspect`) cho từng khổ hình (`16:9`, `9:16`, `1:1`, `4:5`), khắc phục lỗi `size="full"` ở lớp tiền cảnh và giữ biểu tượng phụ (`accent`) nhỏ gọn thay vì bị phóng to.
  - Bật bố cục đa lớp khi có từ 1 tài nguyên thị giác trở lên, tự dàn vùng chống chồng chéo, neo chủ thể chính (`hero`/`midground`) xuất hiện sớm trong 0,3 giây đầu trên cảnh không có nền phủ kín và để biểu tượng nhấn (`accent`) vào sau chủ thể chính đúng nhịp lời nói.
- **Cải tiến prompt kịch bản & độ khớp kho tài nguyên tự động (`scriptDraft.ts`, `scriptPrompt.v1.ts`):**
  - Cung cấp danh mục tài nguyên gợi ý theo chủ đề (`libraryCatalog`) cho AI, lọc bỏ tài nguyên bản đồ ở chủ đề phi địa lý, gộp `description + tags` khi tìm FTS và quét toàn bộ kho đã duyệt (`store.assets()`) có trừ điểm lặp giữa các cảnh.
  - Bắt buộc tiêu đề màn hình `onScreen` trọn nghĩa 4–8 từ (không cắt cụt 2 từ) và 2–4 lớp tiền cảnh rõ nét mỗi cảnh.
- **Nghiệm thu thực tế & kiểm thử:**
  - Chạy thực tế 100% tự động (không sửa tay) video 16:9 `2026-12-01_khoa-hoc-tieng-mua-giac-ngu` (14,1s, tổng chi phí \$0,0745), kiểm tra trực quan bảng 9 khung hình xác nhận nền phẳng cố định, không cảnh trống, tỉ lệ cân đối, nhãn tương phản rõ nét và nhịp xuất hiện khớp lời đọc.
  - Toàn bộ kiểm thử đạt: `format:check`, `typecheck`, `lint`, toàn bộ `vitest`, `build`, `check-release-bundle`, `tests/e2e/paper.spec.ts` (2/2) và `scripts/test-main-flow.mjs` (MAE 7,54, seek 45,8 ms).

## Nâng cấp chất lượng video, VieNeu-TTS, Storyboard toàn bộ tài nguyên & Cửa sổ Studio riêng (2026-12-01) ✅

- **Khắc phục triệt để chất lượng hình ảnh & nhịp xuất hiện kiểu Vox:**
  - Căn tâm `parallax` quanh tầng chủ thể (`depth - 2`, mặc định `distance: 0.025`) để tài nguyên không còn bị trượt lệch sang phải (`src/render/composition/VoxVideo.tsx`, `src/main/voicePipeline.ts`).
  - Thu gọn chữ tiêu đề (`StyledTitle`) và phụ đề karaoke (`SubtitleView.tsx`) để hình ảnh chiếm trọn sân khấu.
  - Đạo diễn kịch bản AI (`scriptPrompt.v1.ts`, `scriptDraft.ts`) chỉ định rõ `role`, `size`, `zone` và cụm từ kích hoạt `trigger` khớp đúng lời đọc; `PaperShape` giữ nguyên tỷ lệ khung hình tự nhiên (`aspect`) từ SVG `viewBox` / PNG, `cover` phủ kín cho lớp nền, và tự động `fadeOut` chủ thể cũ khi chủ thể mới vào cùng vùng.
- **Khóa tỉ lệ khung hình theo từng dự án (SPEC 6):**
  - Khóa `format` (`16:9`, `9:16`, `1:1`, `4:5`) sau khi sinh kịch bản cả ở backend (`scriptEditor.ts`) lẫn giao diện; thêm thao tác **Tạo bản khổ khác** để nhân bản ý tưởng/nguồn sang dự án độc lập mới.
- **Giọng Việt ngoại tuyến VieNeu-TTS & Thứ tự ưu tiên tự động dự phòng:**
  - Mặc định không cài sẵn khi cài app; người dùng có thể cài theo yêu cầu ngay trong **Cài đặt** (`VieNeuCard.tsx`, `src/main/vieneuTts.ts`) vào môi trường Python riêng (`<dataDir>/cache/vieneu-tts/venv`, chế độ ONNX `int8`, hỗ trợ hủy và gỡ cài đặt).
  - Thêm thiết lập `ttsPriority` trong `settings.json` cho phép sắp xếp thứ tự ưu tiên giữa Cloud AI / VieNeu-TTS / Local TTS và tự động chuyển dự phòng khi nguồn chính gặp lỗi hạn mức, mạng hoặc thiếu khóa (`src/main/scriptEditor.ts`, `src/main/voicePipeline.ts`).
- **Tạo minh họa tách nền AI (PNG) song song với SVG:**
  - Bổ sung tùy chọn `mode: 'raster'` gọi `/images/generations` kèm tách nền trong suốt trong `src/providers/index.ts`, `src/main/ai-service.ts`, `src/main/index.ts` và `ArtworkPanel.tsx`.
- **Thiết kế lại Project Hub, Storyboard toàn bộ tài nguyên & Cửa sổ Phòng dựng Timeline riêng:**
  - **Project Hub** dạng thẻ dự án có bộ lọc (`Tất cả` / `Dự án của tôi` / `Dự án mẫu`), nhãn khổ hình, số cảnh/giọng, nút mở phòng dựng và xóa dự án (`ScriptPage.tsx`, `ScriptPage.css`).
  - **Storyboard & Tài nguyên cảnh (`SceneAssetsBoard.tsx`):** hiển thị **đầy đủ toàn bộ tài nguyên** đính kèm của mọi cảnh bằng thẻ ảnh thu nhỏ kèm nhãn vai trò/kích thước/vị trí/từ kích hoạt, cho phép người dùng **Đổi từ kho**, **Thêm**, **Bỏ** hoặc **AI vẽ thêm** ngay trên từng ô (`action: 'sceneAsset'`).
  - **Cửa sổ Phòng dựng Timeline độc lập (`IPC.openStudio`, `#/studio?file=...`, `StudioWindow.tsx`, `TimelineEditor.tsx`):** cửa sổ riêng `1440×900` không sidebar với bố cục 3 ngăn chuẩn NLE (Kho tài nguyên trái — Màn hình xem trước có lưới căn giữa — Thanh thuộc tính phải hỗ trợ Transform, Cutout, Audio, Giấy nền & Phụ đề + Checklist kiểm tra trước xuất + Xuất MP4 trực tiếp) và Timeline đa track bên dưới.
- **Kiểm thử đạt:** `format:check`, `typecheck`, `lint`, `build`, `check-release-bundle`, `no-hardcoded-text` (55/55), `vieneuTts.test.ts` (3/3), `scriptEditor.test.ts` (15/15), `npm run test:flow` (đối chiếu MP4 MAE 8.13, benchmark 300 clip 167,2 ms) và 25/25 Electron E2E.

## B6.3 – Chạy thật lần đầu, lưu dự án demo và tinh chỉnh (2026-11-30) ✅

- Kiểm tra thật các nhà cung cấp đã cấu hình khóa trong app qua `AiService` + `safeStorage` (không
  đọc hay in khóa): **OpenAI** (`listModels` 105 model, `generate` văn bản + JSON schema + Vision,
  `listVoices` 13 giọng, `synthesize` WAV `tts-1`) và **ElevenLabs** (`listVoices` 30 giọng,
  `synthesize` MP3 tiếng Việt `eleven_multilingual_v2` kèm mốc từng từ).
- Sửa các sai khác thực tế: tăng timeout yêu cầu POST lên 120s và xếp giọng ElevenLabs `premade`
  lên trước giọng thư viện `professional` kèm nhãn gói trả phí (`src/providers/index.ts`,
  `src/ui/app/projects/ScriptEditor.tsx`); chạy chấm điểm Vision cho model không khai báo cờ
  `capabilities.vision` (`src/main/index.ts`); tự gỡ khung markdown ` ```svg ` khi LLM trả
  SVG (`src/main/artwork.ts`).
- Tạo đủ 3 video thật ở 3 lĩnh vực và 3 khổ khác nhau qua đúng luồng duyệt kịch bản → vẽ 3 hình
  SVG mới duyệt vào kho (`#721`, `#722`, `#723`) → tạo giọng ElevenLabs → dựng đa lớp (44–45 lớp/video)
  → xuất MP4 + SRT/VTT vào `demo-projects/`: Khoa học 16:9 (31,1s, \$0,1590), Kinh doanh 9:16
  (30,7s, \$0,1686) và Du lịch Hội An 1:1 (41,2s, \$0,1926). Tổng chi phí thật toàn phiên: \$0,6279.
- Áp dụng 6 nhóm tinh chỉnh sau khi người dùng duyệt:
  1. Thêm bộ chọn **Độ chi tiết khung hình** (`Nhẹ 3–5 lớp` / `Tiêu chuẩn 5–7 lớp` / `Chi tiết cao 7–10+ lớp`)
     ở bước Nhập và nâng cấp `syncVoiceTimeline` tự dựng 4 tầng hình ảnh (`bg`/`mid`/`hero`/`accent`),
     tự nhận diện PNG nền trong suốt sang chế độ `cutout`, chèn `StyledText`, chuyển cảnh giấy và
     âm thanh (`music`/`sfx`/`ambience`).
  2. Nâng cấp `SCRIPT_PROMPT` (ngôn ngữ thống nhất, nhịp tiếng Việt, nhiều `requests` theo lớp,
     `cue` khớp lời đọc, nhãn song ngữ, không dấu ngoặc vuông ở `category`) và `sourceIssues()`
     (chuẩn hóa khoảng số `A-B` ↔ `A đến B`, bỏ dương tính giả từ claim văn xuôi không chứa số).
  3. Chuẩn hóa tên danh mục, bỏ qua danh mục lệch cho nhạc nền và kết hợp xếp hạng ngữ nghĩa MiniLM
     cục bộ khi chọn tài nguyên (`src/main/scriptDraft.ts`).
  4. Mở rộng bảng màu editorial cho SVG AI vẽ thêm các tông nhấn Vox, nâng ngưỡng chấm điểm Vision
     từ 75 lên 82 và siết tiêu chí nhận diện hình khối (`src/main/artwork.ts`).
  5. Hiệu chỉnh tốc độ ước lượng tiếng Việt (`2,2` từ/giây) và gắn nhãn `gói trả phí` cho giọng
     thư viện ElevenLabs.
  6. Kẹp biên ngang cho `StyledTitle` trong `VoxVideo.tsx` để nhãn chữ không bị cắt mép.
- Thêm kiểm thử adapter thật khóa cờ `VOXMOTION_REAL_API=1 npm run test:real`
  (`scripts/test-real-adapters.mjs`) kèm unit test xác nhận từ chối chạy khi thiếu cờ. Toàn bộ
  1.049 ca unit test, `typecheck`, `lint`, `format:check`, `build` và 25 ca Electron E2E đều đạt.

## B4.2 – Biên tập trên timeline

- Bước 5 mở tám loại track. Có thể kéo clip, cắt hai mép, tách, nhân bản, khóa, ẩn, tắt tiếng,
  đổi thứ tự lớp hình, bắt vào cảnh/từ/nhịp và đặt keyframe trực tiếp trên khung xem trước.
- Nút **+** mở Kho lọc theo track. Chọn hoặc kéo tài nguyên vào track. Chuột phải hoặc **Thay**
  đổi nội dung clip và giữ thời gian, hiệu ứng, keyframe. **Lưu timeline** ghi bản chỉnh vào dự án.
- Phím cách phát/dừng, mũi tên đi từng khung, S tách, Delete xóa, Ctrl/Cmd+D nhân bản,
  Ctrl/Cmd+Z hoàn tác và Ctrl/Cmd+Shift+Z làm lại. Lịch sử giữ trong phiên cho từng dự án.
- `npm run test:flow` kiểm tra thao tác và hoàn tác trong Electron, đối chiếu khung 15 của
  trình xem trước với khung giải mã từ MP4 (ngưỡng sai lệch RGB trung bình dưới 10/255).
  Lần đo trên macOS đạt 6,96/255. Với 300 clip trên sáu loại track, dài 5 phút, lần chậm nhất
  trong 10 lần nhảy khung là 159,2 ms (ngưỡng 250 ms).

## B4.1 – Từ ý tưởng đến bản dựng đầu

- Trang Dự án có sáu bước. Đầu vào nhận dữ kiện, khổ video, ảnh PNG/JPEG và ảnh đã duyệt
  trong kho. Ảnh đính kèm được sao chép vào dự án. Các trường nâng cao nằm trong Thêm tùy chọn.
- Duyệt kịch bản trước khi tạo giọng. Chế độ thủ công có bước xác nhận tài nguyên. Tự động hết
  bỏ qua bước đó và bắt đầu xuất sau khi người dùng xác nhận chi phí giọng. Hộp báo giá hiển thị
  ước tính thời gian. Xuất dùng tiến trình B0.2, hỗ trợ hủy và lưu MP4 trong thư mục exports của dự án.
- Ghi nhớ bước và dữ liệu nhập trong hồ sơ ứng dụng. Dùng lại kịch bản, giọng và mốc từ đã lưu.
  Đổi khổ hoặc chế độ tự động dùng lại kịch bản. Timeline bản dựng đầu hiển thị các lớp theo thời gian.
- `npm run test:flow` mở Electron với MockProvider trong hồ sơ tạm, kiểm tra quay lại, mở lại
  giữa luồng, số lượt gọi AI và dựng MP4 ở cả chế độ thủ công lẫn tự động.
- Đã kiểm tra 1.030 test tự động, 25 E2E Electron và 5 test render. Trên máy phát triển,
  phép thử xuất MP4 dùng Chrome hệ thống qua biến môi trường `VOXMOTION_RENDER_CHROME`.

## B3.6 – Sinh hình SVG

- Kho hình cho phép nhập mô tả, báo giá cho tối đa ba lượt, vẽ lại từ phiên bản đã chọn
  kèm ghi chú, so sánh thumbnail và đưa hình vào hàng chờ duyệt qua Import.
- Kiểm tra cấu trúc SVG bằng danh sách cho phép, quy màu về bảng editorial, kiểm tra part,
  tông màu và độ phủ sau raster hóa. Model chấm hình có khả năng thị giác nhận PNG.
- Prompt ưu tiên mẫu đã duyệt trong kho, bổ sung hình mẫu máy ảnh và hải đăng khi thiếu.
  Nhật ký chi phí gắn từng lượt vẽ và chấm với ID phiên bản.
- Kiểm thử Mock chặn SVG độc hại và SVG quá thô, kiểm tra ghi chú, phản hồi và giới hạn hai
  lần vẽ lại. Chạy thử trong Electron tạo hai phiên bản, dựng PNG và chọn hình qua Import.

## B3.5 – Tạo giọng và khớp chuyển động

- Tạo giọng tối đa hai cảnh đồng thời. Thử lại một lần khi lỗi mạng. Cache dùng chuỗi đã
  chuẩn hóa và cấu hình giọng. App báo giá cho phần phải gọi dịch vụ và lưu từng cảnh ngay
  khi xong để có thể tiếp tục sau lỗi mạng hoặc hết hạn mức. Audio hợp lệ từ B3.4 được dùng lại.
- Dùng mốc từ của nhà cung cấp khi đủ dữ liệu. Với audio thiếu mốc hoặc file tự thu, app
  căn khớp trên máy bằng Whisper base đa ngôn ngữ. Model MIT khoảng 148 MB tải theo nhu cầu,
  hiển thị phần trăm và kiểm tra SHA-256. Trình chạy `whisper-cli` cài riêng, xem hướng dẫn README.
- Timeline lấy độ dài thực của audio, dùng chữ gốc cho phụ đề đã căn và đặt cue ở khung
  gần nhất với lúc từ khóa bắt đầu. Cue chưa nhận ra giữ nguyên trong kịch bản để căn lại.
- Có test MockProvider có và thiếu mốc, cache trúng và trượt, giới hạn song song, nhập bản thu,
  giữ phần đã hoàn thành khi hết hạn mức, nâng cấp audio B3.4 và cue đúng khung hình.
  `npm run check` đạt 1.026 ca, Electron E2E đạt 25 ca và bộ dựng MP4 đạt 5 ca với Chrome
  hệ thống. Đã tải model và căn bản thu tiếng Việt, tiếng Anh trên macOS bằng `whisper-cli`.
  Mốc ASR phụ thuộc vào độ rõ của bản thu. Các ca TTS dùng MockProvider.

## B3.4 – Chuẩn hóa giọng đọc

- Chuẩn hóa tiếng Việt và tiếng Anh trước khi báo giá, nghe thử và tạo giọng. Có quy
  tắc theo ngôn ngữ cho số, thập phân, tiền tệ, phần trăm, đơn vị đo, ngày giờ, khoảng,
  số điện thoại, viết tắt, ký hiệu và các tên riêng thông dụng.
- Từ điển phát âm có ở **Cài đặt** và trong **Dự án**. Sửa và xem trước cách đọc tại chỗ,
  nhập/xuất JSON có phiên bản. Mục ở dự án ưu tiên hơn mục toàn app khi trùng chữ.
- Giữ lời đọc gốc trong kịch bản. Bản giọng mới lưu chuỗi đã chuẩn hóa và các đoạn ánh
  xạ UTF-16 hai chiều cho phụ đề. Đổi từ điển chỉ đánh dấu lại các cảnh có chuỗi gửi
  tới TTS thay đổi. Dự án cũ vẫn mở qua migration.
- Kiểm thử 255 cặp tiếng Việt, 252 cặp tiếng Anh và ánh xạ hai chiều, gồm Unicode
  và cụm số mở rộng. Kiểm thử tích hợp xác nhận số ký tự tính giá khớp chuỗi gửi TTS
  và từ điển dự án chỉ làm cũ cảnh bị ảnh hưởng. Electron xác nhận nhập, xuất, lưu lại
  và ưu tiên đúng cấp dự án. Không gọi dịch vụ TTS thật.

## B3.3 – Sửa và duyệt kịch bản

- **Dự án** mở lại bản nháp đã lưu. Mỗi cảnh sửa được lời đọc, chữ trên màn hình và dẫn nguồn.
  Có thêm, xóa, đổi thứ tự và ước tính thời lượng, số ký tự cho từng cảnh và toàn kịch bản.
- Viết lại một cảnh kèm ghi chú giữ nguyên các cảnh khác. Viết lại toàn bộ yêu cầu xác nhận
  báo giá. Có báo giá và nghe thử một câu bằng giọng đã chọn.
- Tiến trình chính kiểm tra lại nguồn và lưu trạng thái duyệt trước khi tạo giọng cho cảnh.
  Âm thanh được lưu theo nội dung lời đọc và cấu hình giọng. Sửa lời đọc một cảnh chỉ tạo lại
  cảnh đó sau khi duyệt lại. Chỉ đổi chữ trên màn hình hoặc thứ tự cảnh vẫn dùng được âm thanh
  cũ. Lượt bị gián đoạn giữ các cảnh đã hoàn thành.
- Lưu tối đa 50 phiên bản. Có so sánh song song, khôi phục và kiểm tra xung đột phiên bản.
  Audio WAV/MP3 và mốc từ nếu provider trả về được giữ trong dự án để ghép ở batch sau.
- Kiểm thử backend chặn tạo giọng trước khi duyệt, chặn số liệu thiếu nguồn, chỉ tái tạo cảnh
  đổi lời đọc và xác nhận lịch sử, khôi phục. Kiểm tra UI Electron với MockProvider đã duyệt và
  tạo giọng ba cảnh, sửa một cảnh, tạo lại đúng một cảnh rồi khôi phục bản cũ. Không gọi API AI thật.

## B3.2 – Sinh kịch bản dựa trên dữ kiện và Kho

- **Tạo video mới → Dự án** có form chủ đề, mục đích, khán giả, giọng văn, thời lượng,
  ngôn ngữ và các mục dữ kiện có nguồn. Gợi ý theo lĩnh vực là tùy chọn.
- Prompt `script-v1` gửi danh mục mẫu, chuyển động, kiểu chữ và tóm tắt Kho tối đa
  1.800 ký tự. Kết quả JSON có cảnh 3–7 giây, mở đầu, kết, lời đọc, chữ, tài nguyên,
  hiệu ứng và cue. Cho phép tối đa hai lượt sửa. Số dạng chữ số, ngày dạng số và trích dẫn
  trực tiếp được so với dữ kiện. Cảnh còn thiếu bằng chứng được đánh dấu và chặn xuất.
- Tra tài nguyên đã duyệt trên máy bằng danh mục, nhãn và FTS. Chỉ hỏi AI khi điểm phù hợp
  ngang nhau, một lượt với tối đa 12 ứng viên. Kịch bản hiện thumbnail và đánh dấu ô thiếu.
- Hiện ước tính USD/VNĐ trước khi gọi LLM. Các lượt sinh, sửa và chọn tài nguyên được tính
  qua bộ theo dõi chi phí B3.1. Demo viết project.json, bản sao tài nguyên đã chọn và nhật ký
  trong `demo-projects/`. Dự án mẫu là bản nháp kịch bản, chưa dựng timeline hay MP4.

- Đã kiểm tra 502 ca unit, 23 ca Electron E2E, 5 ca dựng MP4 với Chrome hệ thống và
  build phát hành trên macOS. Đã chạy luồng tạo bản nháp trong Electron với MockProvider
  và Kho cục bộ. Không gọi API AI thật.

## B3.1 – Nhà cung cấp AI và chi phí

- **Cài đặt → AI** thêm và sửa cấu hình Claude, OpenAI, Gemini, OpenAI-compatible,
  ElevenLabs, Google Cloud TTS và máy chủ TTS cục bộ tương thích Kokoro. Khóa lưu bằng
  Electron safeStorage trong hồ sơ ứng dụng. Chế độ thường báo thiếu khóa và đưa người
  dùng về ô nhập khóa. Google Cloud dùng mã OAuth có phạm vi `cloud-platform`.
- Danh mục đọc đủ các trang API và lưu cache trong phiên, có tìm kiếm, lọc và Làm mới.
  Khả năng API không khai báo được hiển thị là chưa rõ. Danh sách giọng mặc định của
  OpenAI lấy từ tài liệu chính thức vì hãng chưa công bố API liệt kê các giọng đó.
  Nút Kiểm tra kết nối chỉ gọi endpoint danh mục. Có bộ chọn riêng cho sáu công việc AI.
- **Chi phí** lưu bảng giá USD theo nhà cung cấp và model, tỷ giá, hạn mức và lịch sử.
  Cảnh báo từ 80%, chặn yêu cầu trả phí ở 100% hoặc khi báo giá dự kiến vượt hạn mức.
  Chi phí được tính từ lượng sử dụng API trả về nếu có, hoặc từ số ký tự và ước tính
  đầu vào theo bảng giá đã cấu hình. Hai yêu cầu đồng thời giữ riêng phần dự trù.
- `VOXMOTION_MOCK=1 npm run dev` dùng hồ sơ AI riêng, có dải cảnh báo toàn app và
  đánh dấu dự án demo giả lập. Mock trả kịch bản, SVG và bản đọc tiếng Việt ghi sẵn
  tạo offline bằng [eSpeak NG](https://github.com/espeak-ng/espeak-ng), kèm mốc mẫu.
  Không đóng gói eSpeak NG, AI mock hay dữ liệu mock. Kiểm thử đưa module giả lập trực tiếp
  vào build và xác nhận build bị chặn.
- Giọng local dùng máy chủ có sẵn, không cài kèm model hoặc runtime TTS. Tự căn từ cho
  các dịch vụ chỉ trả âm thanh thuộc luồng tạo giọng ở batch sau.
- Hợp đồng REST đối chiếu từ [Claude Models](https://platform.claude.com/docs/en/api/models/list),
  [OpenAI Models](https://developers.openai.com/api/reference/resources/models/methods/list),
  [OpenAI Speech](https://developers.openai.com/api/docs/guides/text-to-speech),
  [Gemini Models](https://aistudio.google.com/api-reference/models),
  [ElevenLabs Voices](https://elevenlabs.io/docs/api-reference/voices/search),
  [Google Cloud TTS](https://docs.cloud.google.com/text-to-speech/docs/reference/rest) và
  [Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI). Kiểm thử dùng phản hồi HTTP
  mẫu và một máy chủ thử trên loopback. 496 ca unit, 23 ca Electron E2E, 5 ca dựng MP4
  với Chrome cài sẵn và build phát hành đã đạt trên macOS. Không gọi API AI thật.

### B3.1 – Cải tiến cấu hình AI

- Tách **AI tác vụ** và **AI giọng nói** trong Cài đặt. Cấu hình mới lưu theo khu đã chọn.
  Cấu hình OpenAI cũ vẫn dùng được ở cả hai khu. Có nút AI để đi thẳng tới cấu hình.
- Khi mở lại Cài đặt, app nạp cấu hình đã lưu trong từng khu. **Kiểm tra và lưu** dùng cho
  cấu hình mới hoặc khi thay khóa. Khi thành công, app lưu khóa bằng safeStorage để các lần
  kiểm tra tiếp theo dùng lại. Mỗi lần kiểm tra thực hiện GET và hiển thị thời gian phản hồi
  theo mili giây. Khóa đã lưu chỉ được dùng lại khi nhà cung cấp và địa chỉ đích trùng.
- ElevenLabs phân biệt lỗi khóa và lỗi quyền đọc danh sách giọng. Nếu endpoint giọng từ chối
  quyền nhưng endpoint mô hình chấp nhận khóa, app hiển thị cảnh báo quyền đọc giọng.
  E2E dùng máy chủ loopback để kiểm tra lại sau khi đóng và mở app. Không dùng khóa thật
  trong kiểm thử.

## B2.5 – Kho khởi đầu cục bộ

- Làm lại bộ hình theo hướng editorial và documentary, gồm 60 SVG theo 12 danh mục,
  6 collage ẩn dụ, 12 ảnh cắt tạo cho VoxMotion và 2 ảnh tư liệu NASA. SVG dùng tông
  trầm và các lớp nền, bóng, chủ thể có thể chuyển động riêng. Có 14 mặt nạ ảnh cắt.
- Đã nhập 80 hình qua màn hình Nhập gói VoxMotion và đối chiếu SHA-256, nguồn, giấy phép,
  lớp SVG, mặt nạ và thumbnail. Đã chuyển 60 SVG cũ vào Thùng rác, có thể khôi phục.
  Bộ hình, nguồn và bảng tổng hợp nằm trong `starter-library/editorial/`.
- Kiểm tra chất lượng đạt 60/60 SVG, điểm thấp nhất 90/100. Kiểm tra lại bản macOS đã
  đóng gói và thư mục build, không phát hiện tệp thuộc bộ editorial.

- Tạo 139 tài nguyên trong `starter-library/` (Git bỏ qua). Có 60 SFX tổng hợp, 8 ambience
  tổng hợp, 10 bài nhạc CC0 của IndieDevs, 60 SVG vẽ riêng (5 hình × 12 danh mục) và một
  bản đồ đất liền thế giới từ Natural Earth. Từng tệp có metadata, nguồn và giấy phép.
- Nhập qua màn hình Nhập gói VoxMotion vào kho trên máy phát triển. Đối chiếu byte, nguồn,
  giấy phép và thumbnail của cả 139 mục sau nhập. Bản đồ duy nhất đang Chờ duyệt.
- Kiểm tra 60/60 SVG đạt ngưỡng 90/100 với ba tông mỗi mảng, nhóm part hợp lệ, lớp sáng/bóng,
  độ phủ khi raster hóa và chi tiết. Đã xem bảng tổng hợp 60 hình. Kiểm tra WAV đo biên độ,
  RMS và phần fade ở đầu/cuối.
- Build và đóng gói macOS thành công. Đối chiếu đường dẫn và SHA-256 trong 2.858 tệp ASAR,
  tài nguyên rời và thư mục build, không có tệp của kho khởi đầu.

## B2.4 – Giao diện Kho

- Kho có tab Hình ảnh, Âm thanh, Chữ, Bản đồ, Chờ duyệt, Tất cả và Thùng rác. Âm thanh
  tách Nhạc nền, SFX, Ambience và Giọng nói. Chữ tách kiểu chữ và phông.
- Ba cột gồm cây danh mục có số lượng, lưới ảo chỉnh cỡ và bảng chi tiết. Ô tìm giữ cố định
  khi cuộn. Có bộ lọc nguồn, trạng thái, màu, thời lượng, BPM, tâm trạng, nhãn và bộ sưu tập.
  Bảng chi tiết có preview thở theo menu chuyển động, nghe thử, sửa nhãn Việt–Anh, giấy phép
  và hiển thị dự án có tham chiếu tài nguyên.
- Thẻ âm thanh có sóng âm. Hover nghe thử, Space phát/dừng. Hỗ trợ bộ sưu tập có tên, lịch sử
  xem, đổi danh mục và thêm nhãn hàng loạt. Thùng rác giữ file để khôi phục. Đổi danh mục
  có nhật ký phục hồi khi thao tác chuyển file gián đoạn.
- Kéo thả xuất ID và loại tài nguyên qua MIME nội bộ. Đích nhận trên timeline thuộc B4.2.
- Cây danh mục dùng hàng đồng đều và rút gọn số lượng lớn. Ô tìm kiếm nằm cùng hàng với
  thiết lập lưới. Khi tải xong model tìm kiếm, nút tải thu lại thành biểu tượng trạng thái.
  Bảng chi tiết mở khi chọn thẻ và đóng để trả chiều rộng lại cho lưới.
- Playwright kiểm thử lọc, tìm, phát audio thực, sửa nhãn, khôi phục, payload kéo thả và
  ảnh chuẩn sáng/tối. Ca 50.000 mục dùng thumbnail đã cache, đến đáy trong 148 ms ở một lượt đo,
  với 17 thẻ trong DOM và ngưỡng kiểm thử 2,5 giây.

## B2.3 – Nhận diện hình và âm thanh trên máy

- **Kho** nhận diện trước khi duyệt. Ảnh/SVG có kích thước, độ trong suốt, màu chủ đạo,
  danh sách part chuẩn và nhóm ảnh chụp/minh họa/nền/biểu tượng. Âm thanh có thời lượng,
  BPM khi có nhịp rõ, mức RMS dBFS, độ sáng phổ, ước lượng khả năng lặp và nhóm Nhạc nền,
  SFX, Ambience hoặc Giọng nói. Thông tin này đi cùng metadata qua gói VoxMotion.
- **Tải mô hình nhận diện** lưu CLIP, YAMNet và U²-Net-P vào cache. Sau khi tải, suy luận chạy bằng ONNX
  trên máy. CLIP so ảnh với từ vựng danh mục của kho. YAMNet bổ sung nhãn âm thanh, bối cảnh
  và thể loại nếu đủ rõ. Khi thiếu mô hình, bộ phân tích nội dung nhẹ vẫn chạy. Tên và thư mục
  chỉ hỗ trợ đề xuất ban đầu hoặc trường hợp tín hiệu nội dung yếu.
- Tách nền là tùy chọn. Khi đã tải U²-Net-P, ONNX phân vùng chủ thể và lưu mặt nạ alpha PNG
  đúng tỉ lệ ảnh. Trường hợp thiếu model dùng phân vùng mép cho phông tương đối đồng nhất.
  Dự đoán mơ hồ báo dùng kiểu ảnh dán. Bộ dựng đọc mặt nạ trên asset dự án. Trình chỉnh sửa
  tài nguyên trên timeline chưa có trong batch này.
- Công tắc AI tắt mặc định. MockProvider chỉ chạy ở chế độ phát triển với `VOXMOTION_MOCK=1`,
  báo giá 0 đồng và đánh dấu nhãn giả lập. Bản build phát hành loại bỏ provider giả lập.
- Benchmark tổng hợp có 48 đoạn có đáp án, 12 mỗi nhóm. Nhạc nền 12/12, SFX 12/12,
  Ambience 12/12 và Giọng nói 12/12. Ngưỡng kiểm thử ba nhóm chính là 90%.
  Lượt chạy với YAMNet và phân tích tín hiệu cũng đạt 12/12 cho từng nhóm trên cùng bộ mẫu.
  Bộ ảnh tổng hợp có bốn mẫu, phân loại 4/4. E2E nhập HEIC và WAV tên ngẫu nhiên và kiểm tra
  metadata. Đã chạy suy luận CLIP trên mẫu thử và U²-Net-P trên ảnh NASA.
- Kiểm thử 21 bản ghi thật với tên ngẫu nhiên. Tập hiệu chỉnh đạt Nhạc 4/4, SFX 4/4, Ambience
  4/4. Tập giữ riêng đạt Nhạc 3/3, SFX 2/2, Ambience 3/3, Giọng nói 1/1. Ngưỡng từng nhóm
  là 90%. Tập giữ riêng nhỏ, nên chưa đủ để suy rộng ra mọi kho.
- Chạy lại bằng `npm run test:recognition` với `VOXMOTION_RECOGNITION_DATA` trỏ đến thư mục dữ liệu
  đã tải model, và `VOXMOTION_RECOGNITION_FIXTURES` trỏ đến thư mục WAV có tên gốc liệt kê trong
  `tests/recognition/recordings.test.ts`. Nguồn mẫu là
  [IBM MAX Audio Classifier](https://github.com/IBM/MAX-Audio-Classifier/tree/3c308abcb04e1523e668ebaf76ca55898cd97d28/samples),
  [Portland State](https://github.com/pdx-cs-sound/wavs) và
  [Leminno v0.3.0-preview](https://github.com/DNAABR/ambient-sounds-library/releases/tag/v0.3.0-preview).
  Các tệp WAV được dùng cục bộ và không đóng gói vào ứng dụng.
- Electron đã nhập ảnh NASA, duyệt và đọc lại đúng mặt nạ. Ca dựng MP4 9:16 kiểm tra pixel để
  xác nhận mặt nạ che đúng nửa ảnh. Ca dựng đạt với Chrome cài sẵn qua
  `VOXMOTION_RENDER_CHROME`. Chromium Headless Shell của bộ dựng vẫn gặp lỗi trong môi trường này.

## B2.2 – Nhập và duyệt tài nguyên

- Tab **Kho** nhận tệp, thư mục và ZIP qua hộp chọn hoặc kéo thả. Tệp hợp lệ và thumbnail nằm
  trong `imports/` cho đến khi duyệt. Tệp lỗi và định dạng chưa hỗ trợ có danh sách riêng.
  SHA-256 phát hiện nội dung trùng trong hàng chờ hoặc trong kho và yêu cầu chọn giữ hoặc bỏ.
- **Duyệt tài nguyên mới** sắp mục ít chắc chắn lên đầu, lọc theo loại, xem ảnh hoặc sóng âm,
  nghe thử và sửa tên, danh mục, nhóm con, nhãn Việt–Anh, nguồn và giấy phép. Có thao tác áp dụng
  cho cả nhóm, chọn nhiều và phím tắt. Khi duyệt, app đặt tên theo SPEC, chuyển vào danh mục,
  lưu thumbnail và lập chỉ mục. Font đã duyệt dùng được trong bộ chọn font.
- Gói VoxMotion ZIP chứa tài nguyên, cây danh mục, metadata và mã băm. Nhập bằng nút riêng
  kiểm tra gói rồi đưa thẳng vào kho, chuyển ID danh mục sang ID của máy đích và tạo thumbnail tại chỗ.
  Nhập và xuất dùng hệ thống tác vụ chung. Mỗi tệp nhập tối đa 32 MiB.
- Gợi ý hiện dựa trên định dạng và tên thư mục, với nhãn dựa trên tên tệp. Nhận diện nội dung
  và đề xuất nguồn, giấy phép thuộc B2.3.
- Kiểm thử ZIP 500 tệp có ảnh SVG, WAV, font, tệp hỏng, không hỗ trợ và bản trùng. Duyệt và
  xuất–nhập lại 496 mục, so sánh metadata. Kiểm thử Electron dùng thumbnail thật, nghe WAV, kéo thả
  WOFF2, duyệt hàng loạt, nhập gói ở hồ sơ độc lập và xem HEIC/GIF tĩnh. Nhập HEIC và tạo thumbnail
  cũng đạt trên bản macOS đóng gói.

## B2.1 – Lõi kho tài nguyên

- `library.db` quản lý cây danh mục, metadata ảnh/SVG/bản đồ, âm thanh, font và kiểu chữ, trạng thái
  duyệt, nhãn song ngữ, nguồn, giấy phép, metadata nhập, thumbnail và embedding. Có nhật ký di chuyển
  để đồng bộ đường dẫn SQLite và thư mục nếu thao tác bị gián đoạn trước khi commit.
- Tab **Kho** hỗ trợ lập chỉ mục các tệp đã đặt trong thư mục danh mục, duyệt từng mục, thêm/đổi
  tên/chuyển danh mục, lọc và phân trang lưới thumbnail. Thumbnail PNG tự dựng khi xem, gồm ảnh/SVG
  có vân giấy, sóng âm, mẫu font và kiểu chữ. Âm thanh có nút nghe thử.
- Lọc theo cây và nhãn, sau đó dùng FTS5 có gộp dấu và nhóm đồng nghĩa Việt–Anh. Model MiniLM
  đa ngôn ngữ tải theo yêu cầu, chạy bằng ONNX trên máy và chỉ xếp hạng lại danh sách ứng viên FTS5
  có giới hạn. Bản tóm tắt tổng hợp số lượng và nhãn phổ biến; API tìm ứng viên trả tối đa 12 tài nguyên
  đã duyệt.
- Kiểm thử 50.000 mục với sáu truy vấn FTS5, chậm nhất 37,2 ms trong lượt đo. Đã kiểm tra năm dạng
  thumbnail, khôi phục di chuyển danh mục, tải tiếp model và xếp hạng khi tắt mạng. Unit 465, E2E 20 đạt.

## B1.7 – Audio Engine

- Trộn Voice, Music, SFX và Ambience ở 48 kHz từ clip trong timeline. Tôn trọng mute, ẩn,
  âm lượng track và `props.volume`. Clip nhận `trim`, `fadeIn`, `fadeOut` theo giây và `loop`.
- Nhạc tự giảm khi phát hiện tín hiệu ở track Voice, rồi phục hồi với chuyển tiếp 80/240 ms.
  Vòng lặp nối chéo tối đa 25 ms. Nếu asset có `audio.bpm` và `audio.beatOffset`, vòng lặp
  theo chu kỳ nhịp và nhạc kết ở nhịp cuối vừa với clip. Độ dài toàn bộ video được giữ nguyên.
- SFX tự gắn theo sự kiện vào, nhấn và chuyển cảnh giấy. Asset khai báo `audio.sfx` là
  `pop`, `whoosh`, `impact` hoặc `paper`. Dựng thử cũng đọc các thư mục cùng tên dưới
  `library/audio/sfx`. Hai SFX tự gắn cách nhau ít nhất 350 ms.
- FFmpeg chuẩn hóa hai lượt trước khi ghép AAC, mặc định -14 LUFS với đích true peak -2 dBTP
  trước mã hóa. Đổi loudness cho video mẫu trong Cài đặt (-24 đến -10 LUFS).
- FFmpeg đo AAC mặc định -14,02 LUFS và -3,79 dBTP. Với đích -18 LUFS, đo được -18,02 LUFS.
  Kiểm tra cả bốn track, thời điểm ducking, nối vòng và điểm cắt theo nhịp. Unit 461 và E2E 19 đạt.

## B1.6 – Phụ đề karaoke

- Track `subtitles` dùng `clip.props.subtitles` với dữ liệu từ và mốc đầu/cuối tính bằng mili giây
  từ đầu clip. Trường `text` giữ nguyên chữ gốc (ví dụ “5 tỷ”), còn `spoken` lưu dạng lời đọc nếu có.
- Tự chia cụm theo dấu câu và khoảng nghỉ, xếp tối đa hai dòng trong vùng an toàn và tô từ theo mốc
  khung hình. **Cài đặt → Phụ đề** xem trước năm kiểu, chọn font có sẵn hoặc font từ kho và lưu cho
  lần dựng thử. Mốc của dự án mẫu là giả lập, dự án mẫu chưa có giọng đọc.
- Phụ đề được chèn trực tiếp vào MP4. Cảnh và tiêu đề có phụ đề dành riêng dải dưới cho chữ. SRT
  và WebVTT giữ thời gian gốc và ghi cạnh MP4, cùng tên gốc.
- Kiểm tra điểm tô từ ở 24, 25, 30, 60 và 120 fps, bố cục năm kiểu trên bốn khổ và khả năng
  đọc lại tệp phụ đề bằng trình phân tích độc lập và FFprobe hệ thống. Unit 458, E2E 18 và 5 ca
  dựng MP4 trên macOS đạt (bốn khổ và một ca hủy).

## B1.5 – Chữ trên màn hình (2026-11-27)

- **Cài đặt → Chữ trên màn hình** nhập tệp hoặc thư mục TTF, OTF, WOFF và WOFF2. FontKit đọc bảng
  ký tự để cảnh báo thiếu dấu tiếng Việt. Font hợp lệ lưu theo mã nội dung trong `library/fonts`.
  Font đi kèm là Be Vietnam Pro và JetBrains Mono (SIL OFL).
- Có 15 kiểu mẫu và trình sửa trực quan với câu mẫu tiếng Việt, màu mực, nền giấy, viền, bóng, chữ
  dán từng ký tự và khung xem thử chuyển động vào/ra. Lưu kiểu tự tạo dạng JSON vào
  `library/text-styles`. Thumbnail được dựng từ cấu hình đã lưu.
- Remotion hỗ trợ `clip.props.textStyle` trên track chữ. Kiểu dùng font nhập tham chiếu asset
  font cục bộ qua `clip.assetRef`. Video mẫu có cảnh dùng kiểu nhãn dán.
- Kiểm tra font hợp lệ, tệp hỏng, cảnh báo thiếu dấu và nhập thư mục con. Đã nạp thử TTF và OTF đủ
  dấu trong Electron. So ảnh chuẩn cả 15 kiểu, kiểm tra đoạn tiếng Việt dài không tràn trong
  khung chỉnh sửa và xác nhận xuất MP4 9:16 trên macOS. Unit 447 và E2E 17 đạt.

## B1.4 – Template cảnh (2026-11-27)

- 14 mẫu trung lập, gồm ba mẫu biểu đồ cột, đường và tròn. Mỗi mẫu có bố cục xếp dọc, chia hai bên
  và nội dung trước cho 9:16, 16:9, 1:1 và 4:5. Remotion đọc cấu hình từ `clip.props.template`.
- Bộ xếp chữ đo phông Be Vietnam Pro, ngắt dòng theo khoảng trắng tiếng Việt và ưu tiên giữ cụm số.
  Vùng an toàn theo khổ hoặc preset nền tảng. Nếu nội dung cực dài vẫn vượt ô ở cỡ nhỏ nhất, dùng dấu
  ba chấm trong ô. Bản đồ chỉ dùng asset địa phương có tham chiếu phê duyệt trùng với asset của cảnh.
- **Cài đặt → Mẫu cảnh** xem trước mẫu, khổ, biến thể và vùng an toàn. Năm bộ gợi ý theo lĩnh vực có
  thể thêm, sửa hoặc xóa bằng JSON lưu trong `settings.json`.
- Kiểm tra 672 tổ hợp mẫu, khổ, biến thể và bộ chữ. Mỗi tổ hợp kiểm tra biên vùng an toàn, từng dòng chữ,
  ô chồng lấn và nội dung bị rút gọn. 12 ảnh chuẩn chứa toàn bộ ma trận. Unit 445 và E2E 16 đạt.
  Dựng MP4 bốn khổ và ca hủy đạt trên macOS với `VOXMOTION_RENDER_CHROME`.

## B1.3 – Thực đơn chuyển động (2026-11-27)

- 18 hiệu ứng thuần thuộc 8 nhóm. Danh mục định nghĩa miền giá trị, giá trị mặc định và phép tính ở
  từng frame. Remotion dùng danh mục cho clip, camera, số, biểu đồ và chuyển cảnh giấy.
- Clip part tự chọn nhịp thở theo `props.partType` của SPEC, nhận cả ID như `part-cloud-2`. Các clip
  bắt đầu cùng thời điểm xuất hiện lần lượt từ lớp sau ra lớp trước. Timeline giữ vị trí và thời lượng gốc.
- Keyframe chỉ định tham số bằng `tênHiệuỨng.tênThamSố` (ví dụ `cameraPan.x`). Frame tính từ đầu clip.
  Hỗ trợ bốn kiểu nội suy đã có trong schema. Tên `paperWipe` của dự án cũ dùng lại kiểu trượt giấy.
- **Cài đặt → Thực đơn chuyển động** cho phép lọc theo nhóm, phát mẫu và kéo tới khung mốc.
- Kiểm thử điểm đầu/cuối, giới hạn vận tốc và sai phân bậc hai, kẹp tham số, keyframe và ảnh chuẩn
  tại 0%, 50% và 100%. Unit 437, E2E 14 đạt. Dựng MP4 bốn khổ và hủy giữa chừng đều đạt trên macOS
  với `VOXMOTION_RENDER_CHROME`.

## B1.2 – Paper Engine (2026-11-27)

- `PaperLayer` dùng chung cho nền, SVG và ảnh trong composition. Vân, hạt, mép cắt, viền trắng,
  bóng theo độ cao và rung stop-motion tái lập theo seed. Cache tối đa 64 texture theo seed và bộ tham số.
- **Cài đặt → Hiệu ứng giấy** có 8 chất liệu, thanh xem trước theo khung hình, thanh cường độ và
  nút lưu mặc định. Có thể đặt tên, chỉnh tham số, xem trước và lưu chất liệu tự tạo. Dự án dựng thử
  mang theo bộ chất liệu đã lưu.
- Ảnh dán có viền trắng, mép xé, góc nghiêng, băng dính và Ken Burns nhẹ. Ảnh cắt viền dùng mặt nạ
  alpha từ asset theo `clip.props.maskAssetRef` khi `photoStyle` là `cutout`. Tạo mặt nạ thuộc B2.3.
- Kiểm thử Electron so ảnh chuẩn của các chất liệu và hiệu ứng, kiểm tra pixel tái lập theo seed và đo
  p90 của 12 khung đã làm ấm cache, mỗi khung 1080×1080 với 20 lớp. Ngưỡng dưới 180 ms, gồm bước chụp khung.
- Chrome Headless Shell lỗi GPU trong phiên này, kể cả trên B1.1 sạch. Có thể đặt
  `VOXMOTION_RENDER_CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"` khi chạy
  VoxMotion hoặc kiểm thử dựng để dùng Chrome cài sẵn với headless mới. Đã xác nhận MP4 9:16 dài
  10 giây, H.264 và AAC có tiếng.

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
