import type { MockAdapters } from '../ai-service';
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
