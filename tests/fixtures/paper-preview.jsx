import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { PAPER_MATERIALS } from '../../src/core/paper';
import { PaperLayer } from '../../src/render/composition/PaperLayer';
import earth from '../../src/ui/art/assets/apollo17.jpg?inline';

const root = createRoot(document.getElementById('paper'));
const materials = Object.values(PAPER_MATERIALS);
const image = (
  <img
    src={earth}
    alt=""
    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
  />
);
const mask = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="53"/></svg>')}`;

function shape() {
  return (
    <svg viewBox="0 0 100 100" style={{ display: 'block', width: '100%', height: '100%' }}>
      <path fill="#d87754" d="M50 5 65 35 96 40 73 64 78 94 50 80 22 94 27 64 4 40 35 35Z" />
      <circle cx="50" cy="51" r="13" fill="#a94b39" />
      <circle cx="48" cy="48" r="9" fill="#f8aa69" />
    </svg>
  );
}

window.paperFrame = ({ frame = 0, seed = 820, performance = false } = {}) => {
  flushSync(() =>
    root.render(
      performance ? (
        <div
          data-testid="frame"
          style={{
            position: 'relative',
            width: 1080,
            height: 1080,
            background: '#e9dbc3',
            overflow: 'hidden',
          }}
        >
          {Array.from({ length: 20 }, (_, i) => (
            <PaperLayer
              key={i}
              seed={seed + i}
              frame={frame}
              material={materials[i % materials.length]}
              depth={i % 8}
              mode="silhouette"
              style={{
                position: 'absolute',
                width: 320,
                height: 320,
                left: 50 + (i % 5) * 160,
                top: 90 + Math.floor(i / 5) * 190,
              }}
            >
              {shape()}
            </PaperLayer>
          ))}
        </div>
      ) : (
        <div
          data-testid="frame"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 120px)',
            gridAutoRows: 120,
            width: 528,
            padding: 12,
            boxSizing: 'border-box',
            gap: 8,
            background: '#e9dbc3',
          }}
        >
          {materials.map((material) => (
            <PaperLayer
              key={material.color}
              seed={seed}
              frame={frame}
              material={material}
              style={{ height: 96, margin: 12 }}
            />
          ))}
          <PaperLayer
            seed={seed}
            frame={frame}
            mode="silhouette"
            intensity={0}
            style={{ margin: 15 }}
          >
            {shape()}
          </PaperLayer>
          <PaperLayer
            seed={seed}
            frame={frame}
            mode="silhouette"
            intensity={100}
            depth={8}
            style={{ margin: 15 }}
          >
            {shape()}
          </PaperLayer>
          <PaperLayer
            seed={seed}
            frame={frame}
            mode="pasted"
            progress={frame / 90}
            style={{ margin: 14 }}
          >
            {image}
          </PaperLayer>
          <PaperLayer seed={seed} frame={frame} mode="cutout" mask={mask} style={{ margin: 14 }}>
            {image}
          </PaperLayer>
        </div>
      ),
    ),
  );
};
