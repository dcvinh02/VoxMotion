import type { CSSProperties } from 'react';
import type { MotionName, MotionTransform } from '../../core/motion';

export function motionStyle(motion: MotionTransform, width: number, height: number): CSSProperties {
  return {
    transform: `translate(${motion.x * width}px,${motion.y * height}px) rotate(${motion.rotate}deg) rotateY(${motion.rotateY}deg) scale(${motion.scale * motion.scaleX},${motion.scale})`,
    opacity: motion.opacity,
  };
}

export function paperTransitionStyle(
  name: MotionName,
  motion: MotionTransform,
  width: number,
  height: number,
): CSSProperties {
  const cut = Math.min(1, Math.abs(motion.x) * 4);
  const tornEdge: [number, number][] = [
    [0, 0],
    [100, 0],
    [98, 9],
    [100, 19],
    [97, 28],
    [99, 36],
    [97, 46],
    [100, 56],
    [97, 66],
    [100, 74],
    [98, 85],
    [100, 95],
    [100, 100],
    [0, 100],
  ];
  return {
    ...motionStyle(motion, width, height),
    transformOrigin:
      name === 'pageTurn' ? 'left center' : name === 'paperFold' ? 'right center' : 'center',
    clipPath:
      name === 'paperTear'
        ? `polygon(${tornEdge.map(([x, y]) => `${x === 0 ? 0 : 100 - (100 - x) * cut}% ${y}%`).join(',')})`
        : undefined,
    backfaceVisibility: 'hidden',
  };
}
