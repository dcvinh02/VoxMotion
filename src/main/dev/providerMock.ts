import type { MockAdapters } from '../ai-service';
import { scriptBrief } from '../../core/project/scriptDraft';
import { narration } from './narration';

export const DEV_ONLY_MARKER = '__VOXMOTION_DEV_ONLY__';
const text = 'Vì sao thành phố cần cây xanh? Bóng mát làm vỉa hè dễ đi bộ hơn.';
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 180"><g id="part-trunk-1"><path fill="#694f39" d="M91 162L99 73h9l6 89z"/><path fill="#927158" d="M99 151l3-72h4l2 72z"/></g><g id="part-leaf-1"><path fill="#334644" d="M38 99Q19 58 58 45Q77 8 118 28Q161 23 175 63Q192 114 149 124Q79 145 38 99Z"/><path fill="#798772" d="M53 92Q30 59 71 50Q103 11 127 46Q152 38 162 69Q147 101 53 92Z"/><path fill="#a2a68a" d="M53 70Q82 42 124 49Q78 55 53 70Z"/></g></svg>';
export const mockAdapters: MockAdapters = {
  llm: {
    async listModels() {
      return [{ id: 'demo-editorial', name: 'VoxMotion Demo', image: true, json: true }];
    },
    async generate({ prompt, schema }) {
      if (prompt.startsWith('ARTWORK_GRADE'))
        return {
          text: '{"score":88,"feedback":"Layered silhouette and distinct shading."}',
          usage: {},
        };
      if (prompt.startsWith('ARTWORK_V1'))
        return {
          text: svg
            .replace(
              '<path fill="#927158"',
              '<path fill="#dfbca6" d="M94 156l3-65 2 1-2 64z"/><path fill="#927158"',
            )
            .replace(
              '</svg>',
              prompt.includes('Previous version to revise:')
                ? '<g id="part-leaf-2"><path fill="#394737" d="M106 89q20-32 55-16-9 29-47 29z"/><path fill="#657259" d="M111 88q16-22 43-14-9 17-38 21z"/><path fill="#cecfb9" d="M118 85q12-12 29-10-12 3-24 12z"/></g></svg>'
                : '</svg>',
            )
            .replace(
              '</svg>',
              '<g id="part-branch-1"><path fill="#514239" d="M97 112l31-28-28 35z"/><path fill="#88624f" d="M99 110l28-25-26 28z"/><path fill="#dfbca6" d="M102 107l19-17-17 18z"/></g></svg>',
            ),
          usage: {},
        };
      if (prompt.startsWith('SCRIPT_REWRITE_V1')) {
        const input = JSON.parse(prompt.split('\n').at(-1) ?? '{}');
        return {
          text: JSON.stringify({
            scenes: input.scenes.map((scene: { narration: string }) => ({
              ...scene,
              narration:
                scene.narration +
                (input.language === 'vi' ? ' Hãy quan sát kỹ hơn.' : ' Take a closer look.'),
            })),
          }),
          usage: {},
        };
      }
      if (prompt.startsWith('POSTS_GENERATE_V1')) {
        const ctxRaw = prompt.split('\nPOSTS_CONTEXT_JSON\n')[1] ?? '{}';
        const ctx = JSON.parse(ctxRaw) as {
          request?: { platforms?: string[]; language?: 'vi' | 'en'; extraNotes?: string };
          project?: { title?: string; topic?: string; chapters?: string[] };
        };
        const platforms = ctx.request?.platforms ?? ['youtube', 'tiktok', 'facebook'];
        const en = ctx.request?.language === 'en';
        const title = ctx.project?.title || ctx.project?.topic || 'VoxMotion';
        const chapters = (ctx.project?.chapters ?? []).slice(0, 5).join('\n');
        const posts = platforms.map((platform) => {
          if (platform === 'youtube') {
            return {
              platform: 'youtube',
              title: en
                ? `${title}: The Surprising Reason Behind It`
                : `${title}: Lý do bất ngờ ít ai để ý`,
              body: en
                ? `Have you ever wondered about ${title}?\n\nIn this visual explainer, we break down how it really works step by step.\n\n${chapters ? `Chapters:\n${chapters}\n\n` : ''}Subscribe for more concise paper cut-out explainers!`
                : `Bạn đã bao giờ tự hỏi về ${title} chưa?\n\nTrong video giải thích trực quan này, chúng ta cùng bóc tách cơ chế thật sự phía sau từng chi tiết.\n\n${chapters ? `Mốc thời gian:\n${chapters}\n\n` : ''}Đăng ký kênh để xem thêm nhiều video kiến thức ngắn gọn, dễ hiểu!`,
              cta: en
                ? 'Tell us in the comments what topic we should explain next!'
                : 'Bình luận chủ đề bạn muốn kênh giải thích tiếp theo nhé!',
              hashtags: en
                ? ['#Explainer', '#Education', '#VisualStorytelling', '#Knowledge', '#VoxStyle']
                : ['#KienThuc', '#GiaiThich', '#HocNhanh', '#KhoaHoc', '#VoxStyle'],
              keywords: en
                ? [title, 'explainer video', 'visual guide', 'facts']
                : [title, 'giải thích trực quan', 'kiến thức thú vị', 'video giải thích'],
            };
          }
          if (platform === 'tiktok') {
            return {
              platform: 'tiktok',
              title: en
                ? `Wait—THIS is why ${title} happens!`
                : `Hóa ra đây là lý do thật sự của ${title}!`,
              body: en
                ? `Most people miss this detail about ${title}. Watch till the end for the takeaway — did you already know this? 👇`
                : `Đa số mọi người đều bỏ qua chi tiết này về ${title}. Xem hết video để thấy điều bất ngờ — bạn có biết trước điều này không? 👇`,
              cta: en
                ? 'Save this and share with a friend!'
                : 'Lưu lại và gửi cho người bạn cần biết nhé!',
              hashtags: en
                ? [
                    '#LearnOnTikTok',
                    '#Explainer',
                    '#DidYouKnow',
                    '#FunFacts',
                    '#EduTok',
                    '#Trending',
                  ]
                : [
                    '#HocCungTikTok',
                    '#KienThucThuVi',
                    '#BanCoBiet',
                    '#GiaiThich',
                    '#XuHuong',
                    '#EduTok',
                  ],
            };
          }
          return {
            platform: 'facebook',
            title: en ? `The real story behind ${title}` : `Góc nhìn dễ hiểu về ${title}`,
            body: en
              ? `We see ${title} every day, yet rarely pause to ask how it actually works.\n\nThis short visual explainer connects the dots in under a minute so anyone can grasp the core idea immediately.\n\nWhat surprised you the most? Drop your thoughts below!`
              : `Chúng ta gặp ${title} mỗi ngày, nhưng hiếm khi dừng lại để hiểu cơ chế thật sự đằng sau.\n\nVideo ngắn này tóm gọn trọn vẹn bức tranh bằng hình ảnh cắt giấy trực quan để ai cũng hiểu ngay trong một lần xem.\n\nChi tiết nào khiến bạn bất ngờ nhất? Chia sẻ ở phần bình luận nhé!`,
            cta: en
              ? 'Share this post if you found it helpful!'
              : 'Chia sẻ bài viết này nếu bạn thấy hữu ích nhé!',
            hashtags: en
              ? ['#VisualExplainer', '#Knowledge', '#Learning', '#DailyFacts']
              : ['#KienThuc', '#GiaiThichTrucQuan', '#ChiaSeKienThuc', '#VideoNgan'],
          };
        });
        return { text: JSON.stringify({ posts }), usage: {} };
      }
      if (prompt.startsWith('PICK_ASSETS_JSON')) return { text: '{"choices":[]}', usage: {} };
      const encoded = prompt.split('\nSCRIPT_BRIEF_JSON\n')[1]?.split('\n')[0];
      if (encoded) {
        const { brief: input } = JSON.parse(encoded);
        const brief = scriptBrief.parse(input);
        const count = Math.max(2, Math.ceil(brief.seconds / 6));
        const scenes = Array.from({ length: count }, (_, i) => {
          const template = i === 0 ? 'hook' : i === count - 1 ? 'closing' : 'list';
          const english = brief.language === 'en';
          const narration =
            template === 'hook'
              ? english
                ? 'Why does the same street feel different under a row of trees?'
                : 'Vì sao cùng một con phố lại mát hơn khi có hàng cây?'
              : template === 'closing'
                ? english
                  ? 'Next time you walk, notice where the shade ends.'
                  : 'Lần tới khi đi bộ, hãy để ý nơi bóng mát kết thúc.'
                : english
                  ? 'Look down at the sidewalk. A canopy keeps sunlight off the pavement.'
                  : 'Hãy nhìn xuống vỉa hè. Tán cây giữ nắng khỏi mặt đường.';
          return {
            title: narration,
            narration,
            onScreen: english ? 'Shade changes the street' : 'Bóng mát đổi khác con phố',
            seconds: Math.floor(brief.seconds / count) + Number(i < brief.seconds % count),
            template,
            textStyle: 'ink',
            effects: [],
            cues: [],
            claims: [],
            requests: [
              { kind: 'visual', description: 'cây xanh tree', category: 'nature', tags: [] },
            ],
          };
        });
        return { text: JSON.stringify({ title: brief.topic, scenes }), usage: {} };
      }
      const script = {
        title: 'Bóng mát đô thị',
        scenes: [
          {
            id: 's1',
            narration: text,
            asset: { category: 'nature', description: 'Tán cây rợp bóng trên vỉa hè' },
          },
        ],
      };
      return {
        text: /\bsvg\b/i.test(prompt) ? svg : schema ? JSON.stringify(script) : text,
        usage: {},
      };
    },
  },
  tts: {
    async listVoices() {
      return [{ id: 'demo-vi', name: 'VoxMotion Demo', languages: ['vi-VN'] }];
    },
    async synthesize({ text: input }) {
      const words = input.split(/\s+/u);
      const interval = 4800 / words.length;
      return {
        audio: Buffer.from(narration, 'base64'),
        format: 'mp3',
        words: words.map((word, i) => ({
          text: word,
          startMs: i * interval,
          endMs: (i + 1) * interval,
        })),
        usage: {},
      };
    },
  },
};
