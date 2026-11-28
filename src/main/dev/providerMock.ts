import type { MockAdapters } from '../ai-service';
import { scriptBrief } from '../../core/project/scriptDraft';
import { narration } from './narration';

export const DEV_ONLY_MARKER = '__VOXMOTION_DEV_ONLY__';
const text = 'Vì sao thành phố cần cây xanh? Bóng mát làm vỉa hè dễ đi bộ hơn.';
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 180"><g id="part-trunk-1"><path fill="#694f39" d="M91 162L99 73h9l6 89z"/><path fill="#927158" d="M99 151l3-72h4l2 72z"/></g><g id="part-leaf-1"><path fill="#334644" d="M38 99Q19 58 58 45Q77 8 118 28Q161 23 175 63Q192 114 149 124Q79 145 38 99Z"/><path fill="#798772" d="M53 92Q30 59 71 50Q103 11 127 46Q152 38 162 69Q147 101 53 92Z"/><path fill="#a2a68a" d="M53 70Q82 42 124 49Q78 55 53 70Z"/></g></svg>';
const words = text.split(' ');
const boundaries = [
  0, 230, 626, 827, 1068, 1393, 1623, 1927, 2335, 2607, 2827, 3068, 3372, 3623, 3864, 4105, 4388,
  4827,
];
export const mockAdapters: MockAdapters = {
  llm: {
    async listModels() {
      return [{ id: 'demo-editorial', name: 'VoxMotion Demo', image: true, json: true }];
    },
    async generate({ prompt, schema }) {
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
    async synthesize() {
      return {
        audio: Buffer.from(narration, 'base64'),
        format: 'mp3',
        words: words.map((word, i) => ({
          text: word,
          startMs: boundaries[i] ?? 0,
          endMs: boundaries[i + 1] ?? 0,
        })),
        usage: {},
      };
    },
  },
};
