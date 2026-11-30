# VoxMotion – Tiến độ

## B6.1 – Bộ cài và chuẩn bị phát hành

- Chọn logo 01 Nếp gấp cho ứng dụng, icon Windows và macOS. Đã tạo NSIS x64, DMG Apple Silicon và DMG Intel. Mỗi gói mang Chromium Headless Shell và compositor đúng nền tảng. Đã kiểm tra SHA-512 với metadata cập nhật.
- Thiết lập lần đầu có 4 bước, cho phép cấu hình AI sau, nhập gói hoặc giữ kho trống. Khóa lưu qua màn hình nhà cung cấp hiện có. Các nút tác vụ dẫn về cấu hình khi cần khóa. Kiểm tra bản mới từ GitHub Releases, hiển thị ghi chú vi/en và kiểm tra lại hàng đợi ngay trước khi cài. Bản macOS chưa ký mở trang tải sau khi người dùng đồng ý.
- Hồ sơ dữ liệu mới trên Apple Silicon, ứng dụng trích từ DMG: đạt 4 bài nghiệm thu gồm dựng 4 khổ, hủy dựng, kho trống và bỏ qua khóa, thay bản thử 0.0.99 bằng 0.1.0. Đã đối chiếu byte của dự án và tệp media cùng ngôn ngữ, trạng thái thiết lập sau thay bản.
- Bản QA đóng gói riêng với app ID riêng và `VOXMOTION_MOCK=1` đã chạy qua luồng từ kịch bản tới MP4 khi hệ điều hành chặn mạng ngoài, cho phép loopback cho Electron và bộ dựng. Bản phát hành đã qua kiểm tra file trong ASAR và resources. Đã giải nén cả payload của bộ cài NSIS để kiểm tra.
- Đã quét lịch sử 11 commit (532 blob) và tệp dự kiến đưa lên GitHub. Gitleaks đánh dấu 4 chuỗi kiểm thử đã kiểm tra nội dung. Các ngoại lệ gắn với hash từng dòng, tệp và quy tắc. Không tìm thấy bí mật khác trong phạm vi bộ quét. Lịch sử không chứa cây starter-library hoặc demo-projects. Bundle Remotion đã loại đường dẫn tuyệt đối của máy build.
- Bộ kiểm thử giao diện đạt 31 E2E. Có workflow Installer acceptance cho Windows x64, macOS ARM và Intel. Nghiệm thu VM sạch và cập nhật qua một GitHub Release thực tế còn chờ. Quyền phân phối tổ hợp FFmpeg GPL và FDK AAC cần được xác nhận trước khi công khai binary, xem LICENSES.md.

## B5.5 – Kiểm lỗi trước khi xuất

- Bước Xuất tự quét dự án đã lưu, gom kết quả thành Chặn xuất, Nên sửa và Gợi ý. Cả xuất nhanh và thêm vào hàng đợi đều kiểm tra mục chặn ở tiến trình chính. Đi tới mở timeline tại khung hình tương ứng. Sửa tự động đi qua lịch sử chỉnh sửa và có thể hoàn tác trước khi lưu.
- Quét bố cục chữ mẫu cảnh bằng bộ xếp chữ, kiểm vùng an toàn và phần che nhau theo hình chữ nhật tại khung mốc/keyframe. Kiểm tra ảnh, tài nguyên, ký tự tiếng Việt của font tùy chỉnh, nguồn số liệu, giấy phép và một tập từ hay viết sai tiếng Việt/Anh.
- Quét âm thanh từ bản trộn PCM trước chuẩn hóa, dùng FFmpeg đọc LUFS/đỉnh và dò im lặng kéo dài. Kiểm tra điểm kết thúc nhạc và các cảnh dưới 2 giây hoặc trên 10 giây. Các sửa tự động gồm đưa chữ về giữa, dùng font hỗ trợ tiếng Việt, thêm fade cho nhạc và sửa lỗi chính tả nhận diện được trên lớp chữ.
- Kiểm thử có dự án cố tình mắc từng loại lỗi, 20 dự án sạch qua các khổ hình và E2E với ảnh SVG hỏng, font thiếu ký tự, âm thanh thử, chặn hai đường xuất, nhảy đúng khung hình và lưu sửa tự động.

## B5.4 – Tạo hàng loạt

- Tab Tạo hàng loạt nhận danh sách nhập tay, CSV hoặc Excel .xlsx. Dùng cột Chủ đề/Topic khi có tiêu đề, nếu không dùng cột đầu. Cài đặt chung gồm mục đích, đối tượng, giọng văn, thời lượng, khổ và ngôn ngữ.
- Báo giá tổng và kiểm tra hạn mức trước xác nhận. Mặc định mỗi dự án dừng ở Duyệt kịch bản. Tự duyệt và tạo giọng cần bật rõ, chọn giọng và đặt trần phí từng video. Kịch bản có số liệu chưa xác minh vẫn dừng để duyệt.
- Hàng đợi lưu từng mục và các phản hồi kịch bản đã ghi nhận. Mở lại app tiếp tục mục đang xử lý. Chạm hạn mức thì tạm dừng và giữ dự án, giọng đã có, chi phí đã ghi. Lỗi từng mục không chặn các chủ đề sau. Báo cáo có kết quả, lỗi, chi phí thực tế và lối mở từng dự án.
- Đã kiểm tra CSV/XLSX, hàng 10 mục với lỗi ở mục 3 và 7, hạ hạn mức giữa chừng, buộc tắt Electron rồi mở lại và tự duyệt với dữ liệu giọng thử. Yêu cầu đang gửi mà app bị dừng trước khi lưu phản hồi có thể cần gọi lại.

## B5.2 – Tab Bài đăng

- Bài đăng mặc định tắt. Khi bật, kịch bản và bài đăng được yêu cầu trong cùng payload. Tạo lại riêng cần xác nhận báo giá. Thiết lập nền tảng, ngôn ngữ, giọng, độ dài, hashtag, emoji và bìa lưu ở cài đặt ứng dụng.
- Bài đăng lưu trong dự án. Chặn sao chép và bỏ qua khi xuất nếu bộ kiểm tra phát hiện số liệu chưa được xác minh. Tệp TXT và PNG xuất theo tên nền tảng. Bìa lấy khung từ cảnh có tài nguyên hoặc cảnh đầu, thêm tiêu đề bằng bộ vẽ text style và render cục bộ.
- Kiểm thử bắt prompt và schema ở chế độ tắt, một lượt gọi khi bật, giới hạn chữ, kích thước bìa năm nền tảng, xuất cùng MP4 và preset. Tệp tách khỏi quá trình đăng lên dịch vụ.

## B5.1 – Hàng đợi xuất

- Bước Xuất có hàng đợi chung cho nhiều dự án và preset, giữ bản chụp dự án lúc xếp hàng. Mỗi tác vụ chạy trong worker riêng, có ưu tiên, tạm dừng, hủy và thử lại. Tiếp tục tác vụ tạm dừng chạy lại từ đầu.
- Preset TikTok, Reels, Shorts, YouTube và Facebook có thể làm mẫu cho preset riêng. Chọn khổ, kích thước, FPS, codec, chất lượng, âm thanh và phụ đề. WebM dùng Opus, MP4/MOV và audio-only dùng AAC.
- Mẫu tên thay các biến dự án, preset, khổ, kích thước, ngày, giờ và thứ tự xuất. Kiểm tra trùng cả tệp phụ đề trước khi xác nhận ghi đè hoặc đánh số. Thư mục chọn cho lần xuất, theo preset hoặc lưu mặc định.
- Đầu ra được kiểm tra bằng FFprobe trước khi đưa ra vị trí cuối, với thư mục staging riêng cho từng tác vụ. Hàng đợi giữ trong phiên ứng dụng. Preset riêng và thư mục mặc định được lưu cục bộ.

## B4.6 – Quản lý dự án

- Lưới dự án có tìm kiếm, ngày, trạng thái, chi phí đã ghi nhận và ảnh bìa ảnh raster nhỏ khi có. Dự án demo và thùng rác có mục riêng. Hỗ trợ nhân bản, khôi phục và đóng gói thư mục để mở lại ở máy khác.
- Lưu nháp timeline và kịch bản xuống đĩa theo thay đổi hợp lệ. Ghi project.json và bản sao bằng đổi tên nguyên tử. Schema 6 đọc được dự án phiên bản cũ; nếu tệp chính hỏng, ứng dụng đọc bản sao hợp lệ gần nhất.
- Dọn thùng rác theo mốc 30 ngày, giữ dự án có âm thanh. Gói dự án gom asset tương đối, giọng đã có và tệp xuất hiện diện khi đóng gói. Bản nhân bản dùng ID mới.
- Kiểm thử gồm dừng cưỡng bức Electron sau khi có checkpoint, mở lại dự án, chuyển gói sang thư mục dữ liệu khác, migration và khôi phục từ thùng rác.

## B4.5 – Tab Thương hiệu

- Tab riêng lưu nhiều hồ sơ cục bộ, khởi đầu trống. Hồ sơ có tên, logo, ảnh đại diện, liên hệ tự do, CTA, màu, font, watermark và nội dung cảnh mở/kết. Xem trước cảnh kết và watermark trong tab.
- Dự án lưu bản chụp bộ đã chọn, dùng mặc định khi tạo mới hoặc chọn Không dùng thương hiệu. Khi xuất, mỗi thẻ mở/kết được thêm 3 giây riêng; nội dung, âm thanh và phụ đề cùng dịch theo độ dài thẻ mở.
- Kiểm thử xác nhận hồ sơ mặc định, hồ sơ chỉ định, không dùng thương hiệu, nội dung và vị trí watermark, thời lượng thẻ và quét chuỗi liên hệ trong mã tab.

## B4.4 – Bảng Thuộc tính và thời lượng dài

- Thời lượng nhập bằng giây, từ 6 đến 7.200. Kịch bản trên 120 giây chia thành các phần, tính tổng chi phí trước khi gửi và nối các cảnh vào một dự án.
- Timeline có Bảng Thuộc tính với chất liệu và cường độ giấy, hiệu ứng, text style, font tích hợp, kiểu phụ đề, âm lượng track và ducking. Chỉnh sửa đi qua lịch sử hoàn tác. Preset lưu màu nhấn, chất liệu giấy, cường độ, mép cắt, bóng, rung và ducking.
- Màu nhấn tác động đến các mẫu cảnh có dùng màu từ bảng màu. Ba nút điều khiển mép cắt, bóng và rung áp dụng cho lớp hình. B4.4 còn thiếu ảnh xem trước cho mọi lựa chọn và visual regression theo từng thuộc tính.

## B4.3 – Bộ chọn tài nguyên theo cảnh

- Các ô tài nguyên hiển thị thumbnail hoặc sóng âm, cho phép nghe thử và gắn tài nguyên đã duyệt. Bộ chọn dùng tìm kiếm Kho, có danh mục, lọc ảnh tách nền và trang kết quả.
- Luồng nhập và tạo SVG bằng AI dùng hàng chờ duyệt hiện có. Duyệt một tài nguyên tương thích từ bộ chọn sẽ gắn vào ô đang mở. Có báo giá tổng trước khi tạo hình cho các ô hình còn thiếu.
- Phép thử Kho 50.000 tài nguyên kiểm tra 12 đề xuất đúng danh mục trong ngưỡng 300 ms. AI tạo dùng pipeline SVG B3.6, áp dụng cho ô hình.

## Kho – Rà soát và làm lại hiệu ứng âm thanh (SFX v10) (2026-11-28)

- **Rà soát:** đo khách quan toàn bộ SFX/âm môi trường (`starter-library/sfx-v10/analyze.py`: độ lớn, trọng tâm phổ, độ "ồn", tông nổi, mật độ tiếng lách tách). Âm giấy B2.5 không có tiếng lách tách (chỉ tiếng xì), "gấp giấy" có nốt trầm, whoosh/slide có tông ù 150–280 Hz, Crowd là sóng sin, Office/Street ù 65 Hz, Rain/Stream xì trắng → **32 âm lỗi chuyển vào thùng rác** (khôi phục được); các âm còn lại đo khớp tên nên giữ.
- **67 âm mới tổng hợp vật lý** (batch `voxmotion-sfx-v10`, CC0): 27 giấy (vo, sột soạt, xé, lật trang, trượt, gấp, bìa cứng, kéo, băng keo, đóng dấu, bút chì, dập ghim, ghim bấm, giấy bật vào), 5 chuyển cảnh, 6 thiên nhiên (sét gần, sấm xa, sóng vỗ, gió giật, chim hót, nước bắn), 16 cơ khí/đồ vật (đồng hồ tích tắc, bấm giờ, báo thức, điện thoại cổ, máy chữ, màn trập, máy tính tiền, đồng xu, chìa khóa, gõ cửa, cửa kẽo kẹt, bút bi, công tắc, chuông tay, lên dây cót), 3 con người (bước chân, nhịp tim, vỗ tay) và 10 vòng lặp môi trường stereo (mưa nhẹ, mưa giông, gió — danh mục mới _Thời tiết_; suối, rừng có chim, dế đêm, lửa trại, phố xe cộ, đám đông rì rầm, văn phòng).
- Kiểm tra trong app: 67/67 phát thử (preview) được, thumbnail sóng âm hiển thị. Thumbnail: cơ chế chụp lại khi chỉ có nền nay áp dụng cho mọi loại (đã tạo lại 2 thumbnail âm thanh cũ bị trống).

## Kho – Ảnh thật cắt kiểu giấy báo (Photos v8) (2026-11-28)

- **37 ảnh chụp hiện vật thật** (không phải vector) từ The Met Open Access (CC0), tách nền bằng u2netp (cùng mô hình app dùng, đã đối chiếu SHA-256), chỉnh tông xám ấm kiểu ảnh in báo, hạt giấy, bóng đổ mềm — theo đúng phong cách các hình Editorial v1 (xe đạp cổ, mạch radio…). Batch `voxmotion-photos-v8`: 34 Đồ vật (nhạc cụ, đồ cổ, đồng hồ, ghế, mặt nạ, máy ảnh cổ…), 2 Khoa học (thiên bàn, quả cầu thiên văn), 1 Con người (tượng bán thân). Mỗi ảnh ghi nguồn: tên hiện vật, niên đại, Object ID, đường dẫn The Met.
- Đã duyệt từng ảnh gốc và từng ảnh cắt; loại 8 ảnh (khó nhận ra, tách nền lỗi hoặc trùng chủ đề). Kho đang dùng: 512 → 549.
- **Thumbnail:** thêm kiểm tra ảnh chụp chỉ có nền (`src/library/thumbnailCheck.ts`, có test) — app tự chụp lại tối đa 3 lần; quét toàn Kho 471/471 thumbnail hình ảnh hiển thị đúng. `npm run check`: 1.061 test đạt.

## Kho – 20 ảnh nền phong cảnh (Editorial v9) (2026-11-28)

- **20 PNG 1920×1080** trong _Nền và khung cảnh_, batch `voxmotion-editorial-v9-scenery`: biển (nắng, hoàng hôn, đêm trăng, bãi cát, vịnh núi đá vôi), núi (tuyết, nhiều lớp lúc bình minh, sương mù, hồ phản chiếu, thung lũng sông), trời (xanh mây trắng, bình minh, giông sét, trăng tròn), trời đêm (mưa sao băng, ngân hà, cực quang, thành phố về đêm), đồng quê (đồi cỏ, lúa chín). Nhập sau bản sửa thumbnail: 20/20 thumbnail hiển thị đúng. Kho đang dùng: 492 → 512.

## Sửa lỗi – Thumbnail trống trong Kho (2026-11-28)

- **Triệu chứng:** nhiều ô trong Kho chỉ hiện nền kem trống (104/414 hình, phần lớn là bản đồ và ảnh nền lớn).
- **Nguyên nhân:** `captureThumbnail` chèn nguyên ảnh gốc (3–5 MB, base64) vào cửa sổ ẩn rồi chụp sau một khung hình; với ảnh lớn, cửa sổ chụp trước khi ảnh được vẽ nên thumbnail chỉ còn nền.
- **Sửa (`src/library/thumbnails.ts`):** ảnh PNG/JPEG được thu nhỏ bằng `nativeImage` (cạnh dài 640 px) trước khi chèn, kích thước gốc vẫn truyền qua `data-width/height` nên phân tích ảnh không đổi; chờ hai khung hình trước khi chụp. Đã tạo lại 104/104 thumbnail hỏng (xóa tệp cache hỏng và gọi lại `libraryThumbnail` qua app) và kiểm tra trực quan tab Kho và Bản đồ.

## Kho – Bản đồ thực tế (Maps v6) và 40 ảnh nền (Editorial v7) (2026-11-28)

- **109 bản đồ PNG nền trong suốt** (loại `map`, batch `voxmotion-maps-v6`) với 5 danh mục con mới dưới _Bản đồ_: Thế giới và khu vực (3), Quốc gia (36), Việt Nam (2), Tỉnh thành Việt Nam (34, hình dạng thật), Vị trí tỉnh thành (34). Mọi bản đồ Việt Nam có **QĐ. Hoàng Sa (Đà Nẵng) và QĐ. Trường Sa (Khánh Hòa)**; tỉnh thành theo **34 đơn vị sau sáp nhập 2025**.
- Nguồn: Natural Earth 1:10m qua `world-atlas@2.0.1` (phạm vi công cộng) cho thế giới/quốc gia — đã bỏ phần Hoàng Sa khỏi Trung Quốc và đối tượng "Spratly Is."; Free-GIS-Data cho Việt Nam — **kho không ghi giấy phép**, Kho ghi "Chưa xác định", cần xác minh trước khi phát hành công khai. Sửa lỗi nguồn: đối tượng mang nhầm tên "Lạng Sơn" ở miền Tây được đổi thành Đồng Tháp.
- **40 ảnh nền PNG 1920×1080** (batch `voxmotion-editorial-v7-backgrounds`) trong _Nền và khung cảnh_: giấy màu, lưới, bố cục chừa chỗ chữ, không khí (bản đồ mờ, mưa, bokeh, bảng phấn…).
- Các batch trước không đổi (đối chiếu trước/sau mỗi lần nhập). Kho đang dùng: 343 → 492 tài nguyên. Nguồn: `starter-library/maps-v6/`, `starter-library/editorial-v7/` (ngoài git).

## Kho – Editorial v5: động vật tách nền (2026-11-28)

- **Thêm mới 24 PNG nền trong suốt** trong danh mục _Động vật_: 5 loài khủng long (bạo chúa, cổ dài, ba sừng, phiến sừng, thằn lằn bay), chó, mèo và 17 con khác (voi, ngựa, thỏ, khỉ, gấu, sư tử, hươu cao cổ, hươu, lạc đà, lợn, cừu, chuột túi, gấu trúc, chim cánh cụt, cá sấu, ếch, vịt). Không trùng các con đã có.
- Batch riêng `voxmotion-editorial-v5-cutout`, nhập qua _Nhập gói VoxMotion_, đã duyệt, nhãn _Tách nền_. Đã kiểm tra cả 24 tệp còn kênh trong suốt; các batch trước không đổi. Kho đang dùng: 319 → 343 tài nguyên.
- Nguồn: `starter-library/editorial-v5/` (ngoài git, không đóng gói vào bản phát hành).

## Kho – Editorial v4: explainer tách nền và nhân vật ngành nghề (2026-11-28)

- **Thêm mới 62 PNG nền trong suốt**: 8 yếu tố chú thích (dấu tích, ngoặc kép, số thứ tự, khung nổ tiêu đề, ngoặc nhọn, gạch chân lượn sóng, mũi tên vòng lặp, nút kết nối), 4 sơ đồ (Venn, dòng thời gian, quy trình, tròn tách miếng), **16 nhân vật** trong đó 12 nhân vật ngành nghề (nông dân, gánh hàng rong, ngư dân, y tá, giáo viên, lính cứu hỏa, cảnh sát, nhà khoa học, lập trình viên, thợ máy, shipper, phi công) và các biểu tượng chủ đề cho từng danh mục. Không trùng chủ đề với các bộ trước.
- Batch riêng `voxmotion-editorial-v4-cutout`, nhập qua _Nhập gói VoxMotion_, đã duyệt, nhãn _Tách nền_, tên không kèm hậu tố. Đã kiểm tra cả 62 tệp còn kênh trong suốt; các batch trước không đổi. Kho đang dùng: 257 → 319 tài nguyên.
- Nguồn: `starter-library/editorial-v4/` (dùng chung bộ vẽ v2, ngoài git, không đóng gói vào bản phát hành).

## Kho – Bộ explainer tách nền Editorial v3 (2026-11-28)

- **Thêm mới 50 PNG nền trong suốt** cho các thành phần video explainer hay dùng: 8 yếu tố chú thích (mũi tên vẽ tay, vòng khoanh, vệt dạ quang, gạch chéo, bóng thoại, băng dính, mẩu giấy xé, chevron), 6 đạo cụ (bóng đèn, búa tòa án, lịch bóc, loa, khung polaroid, mẩu báo) và 4 biểu tượng chủ đề cho mỗi danh mục còn lại. Không có hình nào trùng chủ đề với B2.5, Editorial v1 và v2.
- Batch riêng `voxmotion-editorial-v3-cutout`, nhập qua _Nhập gói VoxMotion_, đã duyệt, có nhãn _Tách nền_ và nhãn chủ đề. Đã kiểm tra cả 50 tệp trong Kho còn kênh trong suốt; các batch trước không đổi. Kho đang dùng: 207 → 257 tài nguyên.
- Nguồn: `starter-library/editorial-v3/` (dùng chung bộ vẽ của v2, ngoài git, không đóng gói vào bản phát hành).
- Bỏ hậu tố _(tách nền)_ khỏi tên 94 hình tách nền (v2 + v3): tên giờ chỉ là chủ đề, việc phân biệt dựa vào nhãn _Tách nền_. App chưa có lệnh đổi tên tài nguyên nên dùng `rename-cutouts.mjs` (cập nhật tên, chỉ mục tìm kiếm và đặt lại embedding như LibraryStore).

## Kho – Bộ hình Editorial v2 (2026-11-28)

- **Thêm mới 48 hình PNG 1920×1080** vào Kho, 4 hình cho mỗi danh mục con của _Hình ảnh_ (Con người, Động vật, Thiên nhiên, Công trình, Phương tiện, Đồ vật, Công nghệ, Khoa học, Tiền và kinh doanh, Biểu tượng, Biểu đồ, Nền). Batch nhập riêng `voxmotion-editorial-v2`, nguồn _VoxMotion Editorial v2 · Minh họa vẽ bằng code_, giấy phép CC0-1.0, đã duyệt sẵn, có nhãn chủ đề tiếng Việt và mô tả để tìm kiếm.
- **Art direction:** editorial/documentary, ẩn dụ thị giác, một màu nhấn mỗi hình trên nền giấy ngà – charcoal – slate – olive; halftone, giấy xé, nét khắc, chừa khoảng trống cho chữ. Chi tiết và tham chiếu: `starter-library/editorial-v2/SOURCES.md`.
- **Không đụng dữ liệu cũ:** B2.5 và Editorial v1 giữ nguyên (đã đối chiếu số lượng theo batch, trạng thái và danh mục trước/sau khi nhập); chủ đề đã có ở bộ cũ không vẽ lại. Kho: 219 → 267 tài nguyên.
- **Bản tách nền:** thêm 44 PNG nền trong suốt (mọi danh mục trừ _Nền_), cắt sát chủ thể, giữ bóng đổ mềm, để xếp lớp lên nền khác mà không che lớp phía sau. Batch riêng `voxmotion-editorial-v2-cutout`, nhãn _Tách nền_. Đã kiểm tra cả 44 tệp trong Kho còn kênh trong suốt; các batch trước không đổi. Kho: 267 → 311 tài nguyên. Sau đó 44 bản toàn khung (trừ 4 hình _Nền_) được chuyển vào thùng rác của Kho qua chính thao tác _Chuyển vào thùng rác_ của app (`trash-fullframe.mjs`), khôi phục được; trong Kho đang dùng: 4 nền toàn khung + 44 bản tách nền.
- **Workflow:** bộ hình nằm ở `starter-library/editorial-v2/` (ngoài git, không đóng gói vào bản phát hành như các bộ starter trước). Vẽ lại: `node render.mjs [--cutout]` → `node package.mjs [--cutout]` → `import-local.mjs [--cutout]` dùng đúng luồng _Nhập gói VoxMotion_ của app.

## B4.2b – Làm lại giao diện AI, Chi phí và Dự án (2026-11-28)

**Thay đổi workflow (cần biết khi viết batch sau)**

- **AI có tab riêng** trên thanh bên (`#/ai`, nhóm hệ thống, trước Chi phí). Cấu hình AI không còn nằm
  cuối trang Cài đặt; nút **AI** ở đầu Cài đặt giờ mở tab này. Lỗi thiếu khóa ở Dự án dẫn về tab AI
  (trước đây về Cài đặt). Thanh bên giờ có 8 mục.
- **AI tác vụ / AI giọng nói** chuyển bằng nút chọn nhóm (radio) thay cho hai nút bấm. Chọn kết nối có
  sẵn bằng danh sách thẻ bên trái thay cho ô chọn "Nhà cung cấp"; nút **Thêm nhà cung cấp** mở cấu hình
  trống. Hành vi lưu, kiểm tra kết nối, danh mục model/giọng và phân công model theo công việc giữ nguyên.
- **Dự án – bước Nhập**: khổ video chọn bằng thẻ hình (`flow-format-9x16`…), thời lượng bằng thanh trượt
  6–120 giây, chế độ tự động bằng công tắc (`flow-auto`), ảnh trong kho chọn bằng nút bật/tắt thay cho
  danh sách chọn nhiều, ngôn ngữ bằng nút chọn nhóm. Dữ liệu brief, các bước và điều kiện mở bước
  không đổi.
- **Chi phí**: cùng dữ liệu và quy tắc (cảnh báo 80%, chặn 100%). Hạn mức 0 giờ hiển thị rõ là
  "Chưa đặt hạn mức: tác vụ tính phí bị chặn" thay cho "Đã chạm hạn mức". Thêm nút hạn mức gợi ý
  5/10/20/50 USD.

**Giao diện**

- Tab AI: khung giới thiệu có số kết nối, số kết nối sẵn sàng, số việc đã gán; thẻ kết nối có huy hiệu
  dịch vụ và trạng thái khóa; khung cấu hình dùng component chung, ô khóa có nút hiện/ẩn và link lấy
  khóa; danh mục có tìm kiếm, lọc và nhãn khả năng; phân công model dạng lưới 6 thẻ công việc.
- Tab Chi phí: tổng tháng (USD, VNĐ), thanh hạn mức có mốc 80% và trạng thái có biểu tượng, 4 chỉ số,
  biểu đồ chi phí theo ngày (một chuỗi, cột bo 4 px, chú thích khi rê chuột hoặc dùng bàn phím),
  phân bổ theo nhà cung cấp, bảng giá dạng thẻ hàng và lịch sử có huy hiệu dịch vụ.
- Tab Dự án: thanh 6 bước có biểu tượng, trạng thái xong/đang làm/khóa; form hai cột Ý tưởng – Dữ kiện;
  thanh tóm tắt dính đáy với nút Ước tính chi phí; hộp báo giá có số tiền lớn; bước Tài nguyên dạng thẻ
  cảnh có nhãn tìm thấy/thiếu; bước Xuất có khung xem khổ video và đường dẫn file.
- Component mới `Select` (select gốc của hệ điều hành, kiểu của app). Token màu `chartSeries`
  (#94690A sáng, #B8890F tối) đã qua bộ kiểm màu biểu đồ và kiểm tương phản ≥ 3:1 trên mọi nền.
- Dải "CHẾ ĐỘ GIẢ LẬP" chuyển kiểu sang App.css (trước nằm trong tệp CSS của AI cũ, đã xóa).

**Bổ sung cùng ngày**

- **Kho co giãn theo cửa sổ**: trang Kho dùng hết chiều rộng (bỏ giới hạn 1.240 px của trang văn bản);
  ba khung Danh mục – Tài nguyên – Chi tiết kéo dài tới đáy cửa sổ, mỗi khung cuộn riêng. Cột danh
  mục 190–300 px, cột chi tiết 260–440 px theo bề rộng cửa sổ, lưới tài nguyên lấy phần còn lại. Dưới
  960 px khung chi tiết xuống dưới lưới; dưới 730 px các khung xếp dọc. Ảnh chuẩn của bài 50.000 tài
  nguyên được chụp lại theo bố cục mới.
- **Tab AI**: dòng mô tả dưới tiêu đề chia dòng cân đối, không còn một chữ rớt xuống dòng riêng.

**Kiểm thử** – `npm run check` 1.058 ca đạt (thêm test thống kê chi phí và token màu); E2E Electron
25/25 đạt sau khi cập nhật bộ chọn theo giao diện mới; `npm run test:flow` đạt, khung 15 lệch
6,72/255, 300 clip nhảy khung chậm nhất 72,8 ms. Đã xem ảnh chụp cả chế độ sáng và tối.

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
