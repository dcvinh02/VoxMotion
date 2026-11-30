

# VOXMOTION – SPEC

## 1. Sản phẩm
App desktop mã nguồn mở (Windows + macOS) tạo video phong cách giấy cắt kiểu Vox cho MỌI chủ đề (giáo dục, tin tức, khoa học, kinh doanh, bất động sản, du lịch, sản phẩm...). Không thiên về ngành nào: ngành cụ thể chỉ xuất hiện dưới dạng "mẫu gợi ý" tùy chọn.
Người dùng có thể KHÔNG biết code. Luồng chính: Nhập (chủ đề, tài liệu, dữ kiện, ảnh) -> AI viết kịch bản -> người dùng SỬA và DUYỆT kịch bản -> gắn tài nguyên -> tạo giọng -> tự dựng bản đầu -> chỉnh trên timeline -> xuất.
Ưu tiên: (1) chất lượng video, (2) dễ dùng, (3) chi phí thấp. AI chỉ dùng cho: kịch bản, chia cảnh, chọn tài nguyên, vẽ hình khi kho thiếu, giọng đọc (nếu dùng giọng cloud), tóm tắt tài liệu, bài đăng (khi bật), nhận diện tài nguyên (khi bật). Mọi thứ khác chạy trên máy.
Dự án PUBLIC: không chứa tên, thông tin liên hệ, khóa, dữ liệu của bất kỳ cá nhân nào. Giấy phép mã nguồn: MIT (ghi chú riêng điều khoản của Remotion). Có README, LICENSE, CONTRIBUTING, hướng dẫn cài đặt.
Tên: VoxMotion. Màu thương hiệu giao diện: vàng #F5C518 + đen #111111 (cấu hình được).

## 2. Công nghệ (muốn đổi phải hỏi trước)
- Electron + React + TypeScript strict. electron-builder; electron-updater qua GitHub Releases.
- Render: Remotion + FFmpeg. Giấy phép Remotion miễn phí cho cá nhân/nhóm <=3 người; ghi trong README và LICENSES.md.
- Lưu trữ: SQLite (có FTS5 tìm toàn văn) + cấu trúc thư mục dữ liệu cố định (mục 4).
- Khóa API: Electron safeStorage. Không bao giờ ghi ra log, file dự án, thông báo lỗi hay git.
- AI qua lớp Provider chung, không khóa vào nhà cung cấp nào:
  - LLMProvider: Claude, OpenAI, Gemini, OpenAI-compatible (endpoint tùy chỉnh, ví dụ Ollama/LM Studio chạy trên máy). Bắt buộc: listModels() lấy TOÀN BỘ model từ API của nhà cung cấp, hiện hết cho người dùng chọn (kèm khả năng: đọc ảnh, JSON có cấu trúc, độ dài ngữ cảnh nếu API cho biết). Không ghi cứng tên model trong code, chỉ có gợi ý mặc định.
  - TTSProvider: ElevenLabs, OpenAI, Google Cloud, Local (tùy chọn, gồm VieNeu-TTS tiếng Việt cài theo yêu cầu). listVoices() hiện toàn bộ giọng/model. Giọng local KHÔNG cài sẵn: người dùng bấm cài trong Cài đặt thì app tải gói/model về (báo dung lượng, có thanh tiến trình) hoặc trỏ tới máy chủ TTS local người dùng tự có; cho phép cấu hình thứ tự ưu tiên giữa các nguồn giọng và tự động chuyển dự phòng khi nguồn ưu tiên lỗi hoặc chưa cấu hình. Thiếu mốc thời gian từng chữ -> căn khớp bằng mô hình nhận dạng giọng nói chạy trên máy (tải khi cần).
  - Mỗi việc (kịch bản, vẽ hình, chấm hình, tóm tắt, bài đăng, nhận diện) chọn nhà cung cấp + model riêng. Thêm nhà cung cấp mới = thêm 1 adapter.
- Mô hình nhỏ chạy trên máy qua onnxruntime: tách nền, phân loại âm thanh, embedding để tìm kiếm theo nghĩa. Tải khi cần, giấy phép cho phép dùng thương mại.
- i18next vi/en. Kiểm thử: Vitest, Playwright for Electron, visual regression.
- Mọi thư viện/tài nguyên phải có giấy phép cho phép phân phối công khai; tránh GPL/AGPL; liệt kê trong LICENSES.md.

## 3. Dữ liệu lõi
- Project (JSON có schema + version, có migration): meta, sources (dữ kiện/tài liệu tham khảo, mỗi mục có id), script (kịch bản theo cảnh, trạng thái nháp/đã duyệt), timeline, settings (phong cách, chất liệu, khổ...), exports.
- Timeline gồm các track: Scenes, Visual (nhiều lớp hình/ảnh, xếp theo độ sâu), Text (chữ nghệ thuật), Subtitles, Voice, Music, SFX, Ambience. Mỗi clip: id, track, start, duration, assetRef, transform, hiệu ứng (từ thực đơn), keyframe tham số, khóa/ẩn.
- Asset: file + metadata (loại, danh mục/nhóm con, nhãn vi/en, mô tả, part nếu là SVG, thuộc tính âm thanh nếu là audio: thời lượng, nhịp, tâm trạng, có lặp được, độ to; nguồn; giấy phép; trạng thái duyệt; độ tin cậy của nhãn tự động; thumbnail; embedding; số lần dùng; hàng chờ gói nhập).
- Quy ước part trong SVG: <g id="part-<loại>-<số>">; loại thuộc danh sách cố định (base, body, roof, window, door, leaf, trunk, wave, water, sun, cloud, smoke, flag, arm, head, wheel, screen, text, number, arrow, pin, chart-bar, highlight, shadow...). Loại part quyết định chuyển động "thở" mặc định.
- Quy ước đặt tên file chuẩn (app tự đặt khi duyệt): <loại>_<danh-mục>_<nhóm-con>_<mô-tả-ngắn>_<số>.<đuôi>, không dấu, chữ thường.

## 4. Thư mục dữ liệu
library/{images/<danh-mục>/<nhóm-con>, maps, text-styles, fonts, audio/{music/<tâm-trạng>, sfx/<loại>, ambience/<bối-cảnh>}, thumbnails, library.db}, imports/, projects/, demo-projects/, logs/, cache/, settings.json. Nằm ngoài thư mục cài đặt; đổi vị trí được trong Cài đặt.

## 5. Tài nguyên: nhập, nhận diện, tìm kiếm
- Nhập đơn lẻ hoặc cả gói (thư mục hoặc file nén, lẫn nhiều loại). Mọi tài nguyên vào hàng chờ duyệt trước khi vào kho.
- Tự nhận diện KHÔNG dựa vào tên file: ảnh -> phân tích trên máy (kích thước, nền trong suốt, màu chủ đạo, embedding hình ảnh so với nhãn); âm thanh -> phân tích trên máy (thời lượng, nhịp, độ to, lặp được không, mô hình phân loại âm thanh) -> đoán Nhạc nền / SFX (loại gì) / Ambience. Tên file, thư mục, metadata ID3 chỉ là gợi ý phụ. Tùy chọn: dùng AI nhìn/nghe để nhận diện chính xác hơn (báo chi phí).
- Bước "Đặt tên theo lựa chọn" (minh bạch): mỗi tài nguyên hiện thumbnail/nghe thử + các ô chọn sẵn (loại, danh mục, nhóm con, nhãn gợi ý) đã điền theo kết quả nhận diện; người dùng chỉ bấm xác nhận hoặc đổi lựa chọn. Nhập gói: duyệt hàng loạt theo nhóm, "Áp dụng cho cả nhóm". Duyệt xong app đổi tên theo quy ước và xếp vào đúng thư mục.
- Tìm kiếm cho kho lớn: lọc theo cây danh mục -> nhãn -> FTS5 (có dấu/không dấu, đồng nghĩa) -> xếp hạng theo embedding (nghĩa). Mục tiêu: < 200ms với 50.000 tài nguyên.
- AI biết kho có gì: trước khi viết kịch bản, gửi BẢN TÓM TẮT kho (danh mục, số lượng, nhãn phổ biến), không gửi toàn bộ danh sách. AI trả về "yêu cầu tài nguyên" cho từng cảnh (mô tả + danh mục + nhãn); app tìm trên máy. Chỉ khi còn nhiều ứng viên ngang nhau mới gửi danh sách ngắn (<=12, kèm mô tả) cho AI chọn.
- Gắn tài nguyên luôn hiện dạng lưới thumbnail (ảnh) hoặc sóng âm + nút nghe thử (âm thanh), có mục "Đề xuất cho cảnh này" ở trên, bộ lọc theo danh mục, ô tìm. KHÔNG BAO GIỜ là danh sách chữ dài.
- Thiếu tài nguyên sau khi có kịch bản -> mỗi ô trống có 3 lựa chọn: Chọn từ kho / Nhập từ máy / AI tạo (báo giá). AI tạo chưa ưng -> Tạo lại kèm ghi chú của người dùng; giữ các phiên bản để so sánh.

## 6. Chất lượng hình ảnh, chữ, chuyển động
- Chất giấy do app tạo, nhiều "chất liệu" (kem, kạc, giấy báo, bìa cứng, giấy màu, giấy nhăn...), xác định theo seed.
- Hình AI vẽ mới phải ĐẦY ĐỦ CHI TIẾT: tối thiểu 3 tông cho mỗi mảng lớn (nền, sáng, tối), có lớp highlight/shadow dạng giấy chồng, chi tiết nhận diện được vật thể (vân, cửa, viền, họa tiết), bố cục cân đối. Cấm hình khối đổ một màu, cấm quá thô sơ. Có bộ tiêu chí chấm điểm tự động (số tông màu, số part, độ phủ, điểm AI chấm) và ngưỡng tối thiểu.
- Chữ trên màn hình (không phải phụ đề) dùng "Text style": kiểu chữ nghệ thuật có nền, viền, cắt giấy, chữ dán từng ký tự, nhãn xé, băng dính, dấu mực... Có kho text style, thay đổi và tạo mới được. Font nhập được (TTF/OTF/WOFF/WOFF2), kiểm tra đủ dấu tiếng Việt.
- Thực đơn chuyển động cố định (vào, ra, thở, nhấn, camera, số chạy, biểu đồ mọc, chuyển cảnh giấy). AI KHÔNG viết code chuyển động, chỉ chọn tên + tham số.
- Sau khi tự động dựng, MỌI thứ tự động chọn đều đổi được trong bảng Thuộc tính: chất liệu giấy, bộ phong cách, bảng màu, text style, hiệu ứng, chuyển cảnh, kiểu phụ đề, nhạc, độ to từng track. Áp dụng cho 1 cảnh hoặc cả video.
- Không tràn khung, vùng an toàn theo nền tảng, hỗ trợ đủ 4 khổ (9:16, 16:9, 1:1, 4:5). Tỷ lệ khung hình được chọn khi tạo dự án và khóa cố định sau khi sinh kịch bản để bố cục tối ưu cho đúng khổ đó; muốn đổi sang khổ khác thì tạo dự án mới (nhân bản brief/dữ kiện) và chạy lại từ đầu.

## 7. Quy tắc nội dung
- Chống bịa số liệu: con số/ngày/trích dẫn trên màn hình phải gắn với một sourceId; không có nguồn -> đánh dấu và chặn xuất tới khi người dùng xác nhận/xóa. Người dùng tắt được cho video giải trí, kèm cảnh báo rõ.
- Bản đồ quốc gia: AI không tự vẽ; chỉ dùng bản đồ trong kho đã duyệt. Bản đồ Việt Nam phải thể hiện đầy đủ chủ quyền (Hoàng Sa, Trường Sa).
- Chuẩn hóa văn bản trước khi đọc (số, tiền, đơn vị, viết tắt, tên riêng), từ điển phát âm người dùng sửa được; hỗ trợ vi và en, cấu trúc mở rộng thêm ngôn ngữ.
- SVG từ AI hoặc người dùng nhập phải được làm sạch: cấm script, link ngoài, foreignObject.

## 8. Chi phí và độ bền
- Kịch bản PHẢI được duyệt trước khi tạo giọng. Sửa sau đó chỉ tạo lại giọng của cảnh bị sửa.
- Trước mỗi thao tác tốn tiền: hiện ước tính (VNĐ/USD). Ghi chi phí thật. Hạn mức tháng: cảnh báo 80%, dừng và hỏi 100%. Bảng giá sửa được.
- Cache mọi kết quả AI và giọng; xuất lại không gọi API. Lỗi/mất mạng: thử lại có giãn cách, tiếp tục từ bước dở.
- Tính năng phụ tốn phí (bài đăng/hashtag, AI nhận diện tài nguyên, AI chấm hình) mặc định TẮT hoặc có công tắc rõ ràng; tắt thì không gửi gì cho AI.

## 9. Giao diện và trải nghiệm
- Hiện đại, dễ nhìn: bo góc 12–16px, bóng mềm nhiều tầng, viền mảnh, hiệu ứng hover/chuyển trang mượt (150–250ms), có chế độ sáng/tối, chữ đủ lớn, tương phản đạt chuẩn, bố cục thoáng. Theo hệ thống thiết kế chung (design tokens).
- Hai ngôn ngữ vi/en, đổi ngay; không chữ cứng trong code; tiếng Việt đơn giản, không thuật ngữ kỹ thuật trên giao diện.
- Nút (?) cạnh mọi công cụ khó, hướng dẫn 3–5 bước.
- Quy chuẩn thông báo: Tiêu đề rõ + Vì sao + Ảnh hưởng + Nút hành động. Cấm "Đã xảy ra lỗi". Chi tiết kỹ thuật nằm trong mục thu gọn.
- Mọi tác vụ phải chờ > 0,5 giây: có thanh tiến trình % (nếu đo được), bước đang làm, thời gian còn lại, nút Hủy, và hoạt ảnh chờ kiểu giấy Vox. Tác vụ nền hiện ở trung tâm tác vụ góc màn hình.
- Tab Nhật ký ẩn (bật trong Cài đặt hoặc phím tắt Ctrl/Cmd+Shift+L): ghi MỌI thao tác người dùng, lượt chạy AI (nhà cung cấp, model, thời gian, chi phí, kết quả; không ghi khóa), dựng/xuất, cảnh báo, lỗi. Lọc theo mức/loại/dự án/thời gian, tìm kiếm, xuất file.
- Thao tác có hậu quả: hỏi xác nhận nói rõ hậu quả; có hoàn tác.
- Không điền sẵn tên hay thương hiệu của bất kỳ ai; mọi thông tin cá nhân do người dùng tự nhập trong tab Thương hiệu.

## 10. Kiểm thử và cách làm việc
- Xây TOÀN BỘ app (frontend + backend) với provider giả lập (MockProvider trả dữ liệu ghi sẵn, kể cả hình SVG và audio mẫu). Mọi màn hình và luồng phải chạy trọn vẹn không cần khóa API. Chỉ ở Phase 6 mới chạy API thật, sau khi người dùng tự nhập khóa trong app.
- TÁCH BẠCH GIẢ LẬP VÀ THẬT: MockProvider, dữ liệu ghi sẵn (fixtures) và mọi mã giả lập chỉ nằm trong thư mục dành cho kiểm thử/phát triển, chỉ bật bằng cờ phát triển (VOXMOTION_MOCK=1), KHÔNG BAO GIỜ tự bật khi thiếu khóa. Khi bật, toàn app hiện dải cảnh báo "CHẾ ĐỘ GIẢ LẬP – dữ liệu không thật", và dự án tạo ra bị đánh dấu GIẢ LẬP. Ở chế độ thường, thiếu khóa thì chỉ hiện thông báo rõ + nút mở Cài đặt, không trả kết quả giả. Bản build phát hành KHÔNG được chứa mã hoặc dữ liệu giả lập: build phải thất bại nếu code phát hành import bất cứ thứ gì từ thư mục giả lập. Khi hoàn thành dự án, gỡ sạch mọi dấu vết giả lập khỏi ứng dụng (B6.5).
- Test không bao giờ tốn tiền. Test API thật chỉ chạy khi người dùng yêu cầu, báo chi phí trước.
- Mỗi batch chỉ xong khi TOÀN BỘ test (cũ + mới) đạt. Cấm xóa/tắt/nới lỏng test.
- Chạy demo: mọi lượt demo (giả lập hoặc thật) lưu thành một dự án đầy đủ trong demo-projects/<ngày>_<tên>/ gồm project.json, mọi asset đã dùng (bản sao), audio, video xuất, nhật ký lượt chạy. Mở được trong app như dự án thường.
- Kho khởi đầu (SFX, nhạc, hình, text style...) tạo trong thư mục starter-library/ trên máy phát triển, nằm trong .gitignore và KHÔNG đóng gói vào bản cài. Bản trên GitHub/bản cài đặt có kho TRỐNG; người dùng tự nhập gói.
- CI (GitHub Actions) test + build trên Windows và macOS. Không commit khóa, dữ liệu cá nhân, starter-library, demo-projects.
- Đọc SPEC.md + PROGRESS.md trước mỗi batch nếu cần thiết (không bắt buộc, lần đầu nên đọc để ghi nhớ); ghi PROGRESS.md sau mỗi batch. Chỉ làm trong phạm vi batch; cần đổi SPEC thì đề xuất và chờ đồng ý. Commit sau mỗi batch đạt.
- Module rõ ràng: core / providers / render / timeline / library / audio / ui / logging, mỗi module có test riêng.
