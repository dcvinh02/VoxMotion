import { describe, expect, it } from 'vitest';
import { ClipSchema } from './schema';
import {
  buildSceneDirectorEffects,
  computeCanvasSafeBounds,
  curateSceneAssets,
  planSceneDirection,
  resolveAdaptiveZoneCoords,
  resolveHierarchyBounds,
  resolveLayerMotionEffects,
  sanitizeAndCompileKeyframes,
  validateAndAutoFixScene,
} from './visualDirector';

describe('Visual Director & Intelligent Motion Pipeline (10 Scene Archetypes)', () => {
  it('1. Simple minimal scene: gives solo hero generous legibility and open negative space', () => {
    const { plan } = planSceneDirection({
      index: 0,
      totalScenes: 4,
      title: 'Một chiếc lá rơi',
      narration: 'Đôi khi chỉ một chiếc lá cũng làm thay đổi cảm nhận về cả góc phố.',
      onScreen: 'Chiếc lá đầu mùa',
      template: 'hook',
      format: '16:9',
      claimsCount: 0,
      requests: [
        {
          kind: 'visual',
          description: 'Chiếc lá xanh cắt giấy',
          category: 'nature',
          tags: ['lá', 'leaf'],
          role: 'hero',
          size: 'large',
          zone: 'center',
          essential: true,
        },
      ],
    });

    expect(['focal-center', 'open-canvas']).toContain(plan.composition);
    const safe = computeCanvasSafeBounds('16:9', true, plan.titleMode, plan.titleZone);
    const bounds = resolveHierarchyBounds('large', 'hero', true, 1, '16:9', safe);
    expect(bounds.maxW).toBeGreaterThanOrEqual(0.42);
    expect(bounds.maxH).toBeGreaterThanOrEqual(0.4);
  });

  it('2. Multi-character & props scene: preserves focal hero hierarchy over supporting props', () => {
    const safe = computeCanvasSafeBounds('16:9', true, 'none', 'top');
    const primaryHero = resolveHierarchyBounds('large', 'hero', true, 3, '16:9', safe);
    const supportingProp = resolveHierarchyBounds('medium', 'midground', false, 3, '16:9', safe);
    const accentBadge = resolveHierarchyBounds('small', 'accent', false, 3, '16:9', safe);

    expect(primaryHero.maxW).toBeGreaterThan(supportingProp.maxW);
    expect(supportingProp.maxW).toBeGreaterThanOrEqual(accentBadge.maxW);
    const leftPos = resolveAdaptiveZoneCoords(
      'left',
      'hero',
      0,
      2,
      2,
      '16:9',
      'asymmetric-split',
      safe,
    );
    const rightPos = resolveAdaptiveZoneCoords(
      'right',
      'hero',
      1,
      2,
      2,
      '16:9',
      'asymmetric-split',
      safe,
    );
    expect(rightPos.x - leftPos.x).toBeGreaterThan(0.35);
  });

  it('3. High-density scene: prunes non-essential clutter & duplicates while protecting essential subjects', () => {
    const curated = curateSceneAssets({
      sceneIndex: 1,
      narration: 'Người đi bộ băng qua con phố nắng gắt giữa trưa hè.',
      claimsCount: 0,
      complexity: 'standard',
      format: '9:16',
      geoTopic: false,
      language: 'vi',
      requests: [
        {
          kind: 'visual',
          description: 'Nền giấy kem',
          category: 'backgrounds',
          tags: ['paper'],
          role: 'background',
          size: 'full',
          zone: 'center',
        },
        {
          kind: 'visual',
          description: 'Người đi bộ chính',
          category: 'people',
          tags: ['walker'],
          role: 'hero',
          size: 'large',
          zone: 'center',
          essential: true,
        },
        {
          kind: 'visual',
          description: 'Mặt trời gay gắt',
          category: 'nature',
          tags: ['sun'],
          role: 'hero',
          size: 'medium',
          zone: 'top',
          essential: true,
        },
        {
          kind: 'visual',
          description: 'Trùng lặp người đi bộ',
          category: 'people',
          tags: ['walker'],
          role: 'hero',
          size: 'medium',
          zone: 'bottom',
          essential: false,
        },
        {
          kind: 'visual',
          description: 'Đồ trang trí không khớp kho',
          category: 'objects',
          tags: ['random'],
          role: 'accent',
          size: 'small',
          zone: 'left',
          essential: false,
        },
        {
          kind: 'visual',
          description: 'Đèn đường góc phố',
          category: 'objects',
          tags: ['lamp'],
          role: 'accent',
          size: 'small',
          zone: 'right',
          essential: false,
        },
        {
          kind: 'visual',
          description: 'Ghế đá vỉa hè',
          category: 'objects',
          tags: ['bench'],
          role: 'accent',
          size: 'small',
          zone: 'lower-left',
          essential: false,
        },
        {
          kind: 'visual',
          description: 'Biển báo giao thông',
          category: 'objects',
          tags: ['sign'],
          role: 'accent',
          size: 'small',
          zone: 'upper-right',
          essential: false,
        },
      ],
      matches: [
        { id: 1, name: 'Paper Cream', score: 8, isBg: true },
        { id: 10, name: 'Pedestrian Cutout', score: 12 },
        { id: 11, name: 'Hot Sun', score: 10 },
        { id: 10, name: 'Pedestrian Cutout', score: 12 }, // duplicate asset id
        null, // missing optional asset
        { id: 12, name: 'Street Lamp', score: 4 },
        { id: 13, name: 'Park Bench', score: 3 },
        { id: 14, name: 'Traffic Sign', score: 2 },
      ],
    });

    // Both essential subjects MUST survive!
    expect(curated.requests.some((r) => r.description === 'Người đi bộ chính')).toBe(true);
    expect(curated.requests.some((r) => r.description === 'Mặt trời gay gắt')).toBe(true);
    // Duplicate, missing optional, and overcrowding extras MUST be pruned & reported!
    expect(curated.prunedAssets.length).toBeGreaterThanOrEqual(3);
    expect(curated.warnings.some((w) => w.code === 'DENSITY_PRUNED')).toBe(true);
  });

  it('4. Static-only contemplative scene: enforces locked camera, zero continuous breathing, and empty keyframes', () => {
    const { plan } = planSceneDirection({
      index: 2,
      totalScenes: 4,
      title: 'Khoảnh khắc tĩnh lặng',
      narration: 'Hãy dừng lại một nhịp yên tĩnh để suy ngẫm về con số thực tế này.',
      onScreen: '',
      template: 'quote',
      format: '16:9',
      claimsCount: 1,
      requests: [
        {
          kind: 'visual',
          description: 'Biểu đồ dữ liệu tĩnh',
          category: 'charts',
          tags: ['chart'],
          role: 'hero',
          size: 'large',
          zone: 'center',
          motionIntent: 'static',
        },
      ],
    });

    expect(plan.motionMode).toBe('static');
    expect(plan.camera).toBe('locked');
    const layerMotion = resolveLayerMotionEffects({
      role: 'hero',
      layerOrder: 0,
      motionMode: plan.motionMode,
      camera: plan.camera,
      motionIntent: 'static',
      hasCompiledKeyframes: false,
      isPrimaryHero: true,
      sceneHasChoreographedLayer: false,
    });
    expect(layerMotion.effects).toEqual([{ name: 'fadeIn', params: { frames: 10 } }]);
  });

  it('5. Simple vs complex motion: strips no-op keyframes, repairs flicker & teleports, and locks camera on choreographed scenes', () => {
    const safe = computeCanvasSafeBounds('16:9', true, 'none', 'top');

    // 5a: Static no-op keyframes are stripped to []
    const noOp = sanitizeAndCompileKeyframes({
      rawKeyframes: [
        { at: 0, dx: 0, dy: 0, scale: 1, rotation: 0, opacity: 1, easing: 'easeOut' },
        { at: 1, dx: 0.004, dy: -0.003, scale: 1.01, rotation: 0.2, opacity: 1, easing: 'easeOut' },
      ],
      basePos: { x: 0.5, y: 0.48 },
      boxHalf: { hw: 0.15, hh: 0.15 },
      clipDuration: 120,
      fps: 30,
      safe,
    });
    expect(noOp.keyframes).toEqual([]);
    expect(noOp.notes.length).toBeGreaterThan(0);

    // 5b: Choreographed trajectory repairs mid-clip opacity blink & extreme teleport jump
    const rocket = sanitizeAndCompileKeyframes({
      rawKeyframes: [
        { at: 0, dx: -0.18, dy: 0.14, scale: 0.85, rotation: -8, opacity: 1, easing: 'easeOut' },
        { at: 0.1, dx: 0.44, dy: -0.44, scale: 1.8, rotation: 0, opacity: 0.15, easing: 'linear' }, // teleport + opacity blink!
        { at: 1, dx: 0.16, dy: -0.12, scale: 1.05, rotation: 4, opacity: 1, easing: 'easeInOut' },
      ],
      basePos: { x: 0.5, y: 0.5 },
      boxHalf: { hw: 0.14, hh: 0.14 },
      clipDuration: 90,
      fps: 30,
      safe,
    });
    expect(rocket.keyframes.length).toBeGreaterThanOrEqual(10);
    const midOpacity = rocket.keyframes.find(
      (k) => k.param === 'opacity' && k.frame > 0 && k.frame < 89,
    );
    expect(midOpacity?.value).toBeGreaterThanOrEqual(0.8);
    expect(rocket.notes.some((n) => n.includes('opacity flicker'))).toBe(true);
    expect(rocket.notes.some((n) => n.includes('teleportation'))).toBe(true);

    // 5c: Camera is locked so camera movement never fights choreographed object travel
    const { plan } = planSceneDirection({
      index: 1,
      totalScenes: 3,
      title: 'Tên lửa rời bệ phóng',
      narration: 'Quả tên lửa bay vút từ mặt đất hướng thẳng lên quỹ đạo.',
      onScreen: '',
      template: 'steps',
      format: '16:9',
      claimsCount: 0,
      existingPlan: {
        intent: 'mechanism',
        aesthetic: 'paper-cutout',
        composition: 'diagonal-flow',
        titleMode: 'none',
        titleZone: 'top',
        motionMode: 'combined',
        camera: 'pan-left-right',
        transition: 'cut',
      },
      requests: [
        {
          kind: 'visual',
          description: 'Rocket',
          category: 'science',
          tags: ['rocket'],
          role: 'hero',
          size: 'large',
          zone: 'center',
          motionIntent: 'choreographed',
          keyframes: [
            { at: 0, dx: -0.1, dy: 0.15, scale: 0.9, rotation: 0, opacity: 1, easing: 'easeOut' },
            {
              at: 1,
              dx: 0.1,
              dy: -0.15,
              scale: 1.05,
              rotation: 5,
              opacity: 1,
              easing: 'easeInOut',
            },
          ],
        },
      ],
    });
    expect(plan.camera).toBe('locked');
  });

  it('6. Selective Title On/Off + Subtitle Safe Area: hides redundant titles and prevents subtitle/title collisions', () => {
    // Middle scene whose onScreen merely parrots narration should suppress the title!
    const echoed = planSceneDirection({
      index: 1,
      totalScenes: 4,
      title: 'Tán cây che nắng',
      narration: 'Tán cây giữ ánh nắng gay gắt khỏi mặt đường nhựa suốt buổi trưa',
      onScreen: 'Tán cây giữ ánh nắng gay gắt khỏi mặt đường nhựa',
      template: 'list',
      format: '9:16',
      claimsCount: 0,
      requests: [{ kind: 'visual', description: 'Tree', category: 'nature', tags: ['tree'] }],
    });
    expect(echoed.plan.titleMode).toBe('none');
    expect(echoed.effectiveOnScreen).toBe('');

    // Subtitle collision auto-fix pushes low clip cleanly above subtitle safe zone
    const safe916 = computeCanvasSafeBounds('9:16', true, 'opening-banner', 'top');
    const lowClip = ClipSchema.parse({
      id: 'hero-low',
      track: 'visual',
      assetRef: 'a1',
      start: 0,
      duration: 90,
      transform: { x: 0.5, y: 0.82, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [],
      effects: [],
      props: { maxW: 0.6, maxH: 0.28, aspect: 1 },
    });
    const res = validateAndAutoFixScene({
      sceneStart: 0,
      sceneDuration: 90,
      format: '9:16',
      safe: safe916,
      entries: [
        {
          clip: lowClip,
          role: 'hero',
          essential: true,
          intentionalOverlap: false,
          name: 'Cây xanh',
        },
      ],
    });
    expect(lowClip.transform.y).toBeLessThan(0.65);
    expect(res.autoFixes.length).toBeGreaterThan(0);
  });

  it('7. Horizontal (16:9) vs Vertical (9:16) Adaptive Composition: restages left/right pairs vertically on 9:16', () => {
    const { plan: vPlan } = planSceneDirection({
      index: 1,
      totalScenes: 3,
      title: 'So sánh hai con phố',
      narration: 'Một bên rợp bóng cây mát rượi, còn bên kia bê tông nóng hầm hập.',
      onScreen: '28°C vs 41°C',
      template: 'compare',
      format: '9:16',
      claimsCount: 0,
      requests: [
        { kind: 'visual', description: 'Tree street', category: 'nature', tags: [], zone: 'left' },
        {
          kind: 'visual',
          description: 'Hot concrete',
          category: 'objects',
          tags: [],
          zone: 'right',
        },
      ],
    });

    // On 9:16, grid-compare must adapt to vertical-stack or diagonal-flow (never cramped side-by-side)
    expect(['vertical-stack', 'diagonal-flow']).toContain(vPlan.composition);
    const vSafe = computeCanvasSafeBounds('9:16', true, vPlan.titleMode, vPlan.titleZone);
    const p1 = resolveAdaptiveZoneCoords('left', 'hero', 0, 2, 2, '9:16', vPlan.composition, vSafe);
    const p2 = resolveAdaptiveZoneCoords(
      'right',
      'hero',
      1,
      2,
      2,
      '9:16',
      vPlan.composition,
      vSafe,
    );
    expect(Math.abs(p2.y - p1.y)).toBeGreaterThanOrEqual(0.2);
    expect(p2.y).toBeLessThan(vSafe.subtitleTop);
  });

  it('8. Infographic / Map / Collage / Cutout validation: catches wrong-context maps and cutout-as-background', () => {
    const curated = curateSceneAssets({
      sceneIndex: 1,
      narration: 'Cà phê phin nhỏ từng giọt chậm rãi vào buổi sáng.',
      claimsCount: 0,
      complexity: 'standard',
      format: '16:9',
      geoTopic: false,
      language: 'vi',
      requests: [
        {
          kind: 'visual',
          description: 'Chân dung người pha cà phê',
          category: 'people',
          tags: ['barista'],
          role: 'background', // wrong role for portrait cutout!
          size: 'full',
          zone: 'center',
          essential: true,
        },
        {
          kind: 'visual',
          description: 'Bản đồ hành chính ngẫu nhiên',
          category: 'maps',
          tags: ['map'],
          role: 'accent',
          size: 'medium',
          zone: 'right',
          essential: false,
        },
      ],
      matches: [
        { id: 20, name: 'Barista Cutout', score: 11, isBg: false },
        { id: 21, name: 'World Map', score: 2, isMap: true },
      ],
    });

    // Portrait cutout reclassified from background -> hero!
    expect(curated.requests[0]?.role).toBe('hero');
    // Non-essential wrong-context map pruned!
    expect(curated.requests.some((r) => r.category === 'maps')).toBe(false);
    expect(curated.prunedAssets.some((p) => p.category === 'maps')).toBe(true);
  });

  it('9. Intentional overlap scene: preserves deliberate collage layering without forcing separation', () => {
    const safe = computeCanvasSafeBounds('16:9', true, 'none', 'top');
    const building = ClipSchema.parse({
      id: 'mid-building',
      track: 'visual',
      assetRef: 'b1',
      start: 0,
      duration: 90,
      transform: { x: 0.5, y: 0.45, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [],
      effects: [],
      props: { maxW: 0.42, maxH: 0.42, aspect: 1 },
    });
    const cutoutPerson = ClipSchema.parse({
      id: 'hero-person',
      track: 'visual',
      assetRef: 'p1',
      start: 0,
      duration: 90,
      transform: { x: 0.52, y: 0.48, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [],
      effects: [],
      props: { maxW: 0.34, maxH: 0.38, aspect: 0.8 },
    });

    const result = validateAndAutoFixScene({
      sceneStart: 0,
      sceneDuration: 90,
      format: '16:9',
      safe,
      entries: [
        {
          clip: building,
          role: 'midground',
          essential: true,
          intentionalOverlap: false,
          name: 'Tòa nhà cổ',
        },
        {
          clip: cutoutPerson,
          role: 'hero',
          essential: true,
          intentionalOverlap: true, // Deliberate collage depth!
          name: 'Nhân vật tiền cảnh',
        },
      ],
    });

    expect(building.transform.x).toBeCloseTo(0.5, 2);
    expect(cutoutPerson.transform.x).toBeCloseTo(0.52, 2);
    expect(result.warnings.some((w) => w.code === 'RESIDUAL_CROWDING')).toBe(false);
  });

  it('10. Consecutive scene continuity: varies consecutive layouts, mixes crisp cuts with paper wipes, and never applies wipe on scene 0', () => {
    const s1 = planSceneDirection({
      index: 0,
      totalScenes: 3,
      title: 'A',
      narration: 'Câu mở đầu ngắn gọn.',
      onScreen: 'Mở đầu',
      template: 'hook',
      format: '16:9',
      claimsCount: 0,
      requests: [
        { kind: 'visual', description: 'A', category: 'objects', tags: [] },
        { kind: 'visual', description: 'B', category: 'objects', tags: [] },
      ],
    });
    const s2 = planSceneDirection({
      index: 1,
      totalScenes: 3,
      title: 'B',
      narration: 'Câu tiếp theo giải thích chi tiết.',
      onScreen: '',
      template: 'hook',
      format: '16:9',
      claimsCount: 0,
      prevPlan: s1.plan,
      requests: [
        { kind: 'visual', description: 'C', category: 'objects', tags: [] },
        { kind: 'visual', description: 'D', category: 'objects', tags: [] },
      ],
    });

    expect(s1.plan.transition).toBe('cut');
    expect(s2.plan.composition).not.toBe(s1.plan.composition);

    const fx0 = buildSceneDirectorEffects({
      sceneIndex: 0,
      durationInFrames: 120,
      plan: { ...s1.plan, transition: 'paperTear' },
      hasMultiDepthPlanes: false,
      hasChoreographedObject: false,
    });
    expect(fx0.some((e) => e.name === 'paperTear')).toBe(false);

    const fx1 = buildSceneDirectorEffects({
      sceneIndex: 1,
      durationInFrames: 120,
      plan: { ...s2.plan, camera: 'pan-left-right', transition: 'paperSlide' },
      hasMultiDepthPlanes: true,
      hasChoreographedObject: false,
    });
    expect(fx1.map((e) => e.name)).toEqual(['paperSlide', 'cameraPan']);
  });
});
