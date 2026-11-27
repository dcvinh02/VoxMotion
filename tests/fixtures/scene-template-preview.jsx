import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import font600 from '@fontsource/be-vietnam-pro/600.css?inline';
import font800 from '@fontsource/be-vietnam-pro/800.css?inline';
import { SCENE_TEMPLATE_IDS, sceneTemplateSchema } from '../../src/core/project/sceneTemplates';
import { VIDEO_FORMATS } from '../../src/core/project/formats';
import { SceneTemplateView } from '../../src/render/composition/SceneTemplateView';
import earth from '../../src/ui/art/assets/apollo17.jpg?inline';

const styles = document.createElement('style');
styles.textContent = font600 + font800;
document.head.append(styles);

const copies = {
  short: { title: 'Ồ!', detail: 'Ừ', label: 'A', value: '2' },
  long: {
    title:
      'Điều gì xảy ra khi nhìn lại toàn bộ câu chuyện từ một góc độ mới, thực tế hơn và gần gũi hơn với những người lần đầu nghe đến chủ đề này?',
    detail:
      'Khi người xem có ít thời gian, hãy đặt thông tin quan trọng lên trước, giải thích từng lựa chọn bằng câu ngắn, rồi liên kết những ví dụ cụ thể với kết quả mà họ có thể tự kiểm chứng. Chi tiết này cũng cần được nhìn rõ ở khung dọc.',
    label: 'Một nhóm kết quả được tổng hợp từ nhiều nguồn khác nhau',
    value:
      'Những điều tưởng nhỏ đôi khi lại tạo ra thay đổi bền vững cho cả một cộng đồng. Một ví dụ cụ thể thường giúp người xem ghi nhớ thông điệp lâu hơn.',
  },
  accents: {
    title: 'Chữ tiếng Việt có dấu — Để ý những dấu hỏi, dấu ngã, dấu sắc và dấu nặng.',
    detail:
      'Giữ gìn bản sắc, lắng nghe, ngẫm nghĩ kỹ lưỡng. Sợi chỉ đỏ nối những ước mơ, trải nghiệm và ký ức. “Điều đáng nhớ nhất?”',
    label: 'Nguyễn Thị Thủy — Đặng Hữu Nghĩa',
    value: 'Ước mơ vẫn lớn lên!',
  },
  large: {
    title: 'Doanh số năm nay: 987.654.321.098.765 đồng',
    detail:
      'Từ 100.000.000.000 đến 987.654.321.098.765.000.000 đồng, tăng 123.456.789,42% so với cùng kỳ.',
    label: '999.999.999.999.999',
    value: '987.654.321.098.765.432.109.876.543.210',
  },
};
const profiles = Object.entries(copies);
const fontSample = profiles.map(([, copy]) => Object.values(copy).join(' ')).join(' ');
const fontsReady = Promise.all([
  document.fonts.load('600 32px "Be Vietnam Pro"', fontSample),
  document.fonts.load('800 32px "Be Vietnam Pro"', fontSample),
]);
const root = createRoot(document.getElementById('scene-matrix'));

window.drawSceneMatrix = async ({ format, variant }) => {
  await fontsReady;
  const { width, height } = VIDEO_FORMATS[format];
  const tile = 132;
  const scale = tile / width;
  flushSync(() =>
    root.render(
      <div
        data-testid="scene-matrix"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(4,${tile}px)`,
          gap: 4,
          width: 'max-content',
          padding: 4,
          background: '#201d1b',
        }}
      >
        {SCENE_TEMPLATE_IDS.flatMap((id) =>
          profiles.map(([profile, copy]) => {
            const scene = sceneTemplateSchema.parse({
              id,
              variant,
              title: copy.title,
              subtitle: copy.detail,
              value: copy.value,
              items: Array.from({ length: 6 }, (_, i) => ({
                label: `${copy.label} ${i + 1}`,
                text: copy.detail,
              })),
              series: Array.from({ length: 6 }, (_, i) => ({
                label: `${copy.label} ${i + 1}`,
                value:
                  profile === 'large'
                    ? (i + 1) * 123456789012345
                    : (id !== 'pie' && i < 2 ? -1 : 1) * (i + 1) * 11,
              })),
              pins: [
                { x: 0.25, y: 0.34 },
                { x: 0.54, y: 0.63 },
                { x: 0.78, y: 0.39 },
              ],
            });
            return (
              <div
                key={`${id}-${profile}`}
                data-matrix-case={`${id}/${format}/${variant}/${profile}`}
                style={{ width: tile, height: height * scale, overflow: 'hidden' }}
              >
                <div
                  style={{
                    width,
                    height,
                    transform: `scale(${scale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  <SceneTemplateView
                    scene={scene}
                    format={format}
                    locale="vi"
                    image={
                      id === 'photo' ? (
                        <img
                          src={earth}
                          alt=""
                          style={{
                            display: 'block',
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                          }}
                        />
                      ) : undefined
                    }
                  />
                </div>
              </div>
            );
          }),
        )}
      </div>,
    ),
  );
  await Promise.all(Array.from(document.images, (image) => image.decode()));
};
