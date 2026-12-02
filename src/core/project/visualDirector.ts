import type { VideoFormat } from './formats';
import type { Clip } from './schema';
import type {
  AssetKeyframe,
  AssetMotionIntent,
  AssetRequest,
  AssetRole,
  AssetSize,
  AssetZone,
  DirectorAesthetic,
  DirectorCamera,
  DirectorComposition,
  DirectorIntent,
  DirectorMotionMode,
  DirectorTitleMode,
  DirectorTitleZone,
  DirectorTransition,
  DirectorWarning,
  PrunedAssetRecord,
  SceneComplexity,
  SceneDirectorPlan,
  SceneDirectorReport,
} from './scriptDraft';
import { poseAt } from './timelineEdit';

const GEO_RE =
  /\b(map|maps|bản đồ|vietnam|việt nam|country|quốc gia|world|thế giới|province|tỉnh|city|thành phố|region|vùng|biên giới|hành trình|route|island|đảo)\b/iu;
const COMPARE_RE =
  /\b(so với|khác biệt|trái ngược|trong khi|ngược lại|hơn|kém|compare|versus|vs\b|contrast|before|after|trước và sau|hai mặt)\b/iu;
const MECHANISM_RE =
  /\b(vì sao|tại sao|cơ chế|nguyên nhân|dẫn đến|khiến|cách hoạt động|quá trình|biến đổi|how\b|why\b|causes|process|chain|step)\b/iu;
const DATA_RE = /\d+(?:[.,]\d+)?\s*(?:%|tỷ|triệu|nghìn|năm|km|m\b|s\b|lần|x\b|billion|million)/iu;
const MOTION_VERB_RE =
  /\b(bay|phóng|tăng|giảm|trôi|chảy|lan|xoay|rơi|vọt|chuyển động|di chuyển|dịch chuyển|rise|fall|grow|launch|drift|flow|travel|zoom|expand|spread)\b/iu;
const CONTEMPLATIVE_RE =
  /\b(nhưng|tĩnh lặng|dừng lại|hãy nghĩ|sự thật là|điều cốt lõi|pause|quiet|truth|essence|remember|nhìn kỹ)\b/iu;

const PAPER_TRANSITIONS: readonly DirectorTransition[] = [
  'paperSlide',
  'paperTear',
  'pageTurn',
  'paperFold',
];

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function normTokens(text: string): string[] {
  return (
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

function wordOverlapRatio(a: string, b: string): number {
  const ta = normTokens(a);
  const tb = new Set(normTokens(b));
  if (!ta.length || !tb.size) return 0;
  let hits = 0;
  for (const w of ta) if (tb.has(w)) hits++;
  return hits / ta.length;
}

export interface AnalyzeSceneInput {
  index: number;
  totalScenes: number;
  title: string;
  narration: string;
  onScreen: string;
  template?: string;
  claimsCount: number;
  requests: AssetRequest[];
  format: VideoFormat;
  existingPlan?: SceneDirectorPlan;
  prevPlan?: SceneDirectorPlan;
}

/**
 * STAGE 1: Analyze → Plan
 * Builds a content-driven Visual Director plan for a scene, enforcing variety and continuity
 * across consecutive scenes and deciding intelligently whether a title, camera, or motion is warranted.
 */
export function planSceneDirection(input: AnalyzeSceneInput): {
  plan: SceneDirectorPlan;
  effectiveOnScreen: string;
  notes: string[];
} {
  const {
    index,
    totalScenes,
    title,
    narration,
    onScreen,
    template,
    claimsCount,
    requests,
    format,
    existingPlan,
    prevPlan,
  } = input;
  const notes: string[] = [];
  const combined = `${title} ${narration} ${onScreen}`;
  const fgRequests = requests.filter((r) => r.kind === 'visual' && r.role !== 'background');
  const hasMapReq = fgRequests.some(
    (r) => /\b(map|maps|countries|vietnam|world)\b/i.test(r.category) || GEO_RE.test(r.description),
  );
  const hasChartReq = fgRequests.some((r) =>
    /\b(chart|charts|bar|line|pie|data)\b/i.test(`${r.category} ${r.description}`),
  );
  const hasKeyframes = fgRequests.some((r) => (r.keyframes?.length ?? 0) >= 2);

  // 1. Narrative Intent
  let intent: DirectorIntent = existingPlan?.intent ?? 'context';
  if (!existingPlan?.intent) {
    if (index === 0 || template === 'hook') intent = 'hook';
    else if (index === totalScenes - 1 || template === 'closing') intent = 'takeaway';
    else if (hasMapReq || GEO_RE.test(combined)) intent = 'geography';
    else if (claimsCount > 0 || hasChartReq || DATA_RE.test(combined)) intent = 'data';
    else if (template === 'compare' || COMPARE_RE.test(combined)) intent = 'comparison';
    else if (MECHANISM_RE.test(combined)) intent = 'mechanism';
    else if (fgRequests.length <= 1) intent = 'story';
    else intent = 'context';
  }

  // 2. Aesthetic Language
  let aesthetic: DirectorAesthetic = existingPlan?.aesthetic ?? 'paper-cutout';
  if (!existingPlan?.aesthetic) {
    if (intent === 'geography') aesthetic = 'map-focus';
    else if (intent === 'data') aesthetic = 'infographic';
    else if (claimsCount > 0 && /báo|tin|năm|thế kỷ|history|news|press|quote/iu.test(combined))
      aesthetic = 'newspaper';
    else if (fgRequests.length === 1 && CONTEMPLATIVE_RE.test(combined))
      aesthetic = 'minimal-editorial';
    else if (fgRequests.some((r) => /\b(people|buildings|photo)\b/i.test(r.category)))
      aesthetic = 'photo-collage';
    else aesthetic = 'paper-cutout';
  }

  // 3. Format-Adaptive Composition + Anti-Repetition across consecutive scenes
  const vertical = format === '9:16';
  let composition: DirectorComposition = existingPlan?.composition ?? 'focal-center';
  if (!existingPlan?.composition) {
    if (fgRequests.length <= 1) {
      composition = CONTEMPLATIVE_RE.test(combined) ? 'open-canvas' : 'focal-center';
    } else if (intent === 'comparison') {
      composition = vertical ? 'vertical-stack' : 'grid-compare';
    } else if (intent === 'mechanism') {
      composition = vertical ? 'diagonal-flow' : 'asymmetric-split';
    } else if (fgRequests.some((r) => r.role === 'midground')) {
      composition = 'layered-depth';
    } else {
      composition = vertical ? 'vertical-stack' : 'asymmetric-split';
    }
  } else if (vertical && composition === 'grid-compare' && fgRequests.length >= 2) {
    // Never cram wide horizontal grid-compare onto a narrow 9:16 canvas.
    composition = 'vertical-stack';
    notes.push('Adapted horizontal grid-compare to vertical-stack for 9:16 frame.');
  }

  // Avoid monotonous back-to-back layout repetition when layer count permits.
  if (prevPlan && prevPlan.composition === composition && fgRequests.length >= 2) {
    const alternatives: DirectorComposition[] = vertical
      ? ['vertical-stack', 'diagonal-flow', 'layered-depth', 'focal-center']
      : ['asymmetric-split', 'layered-depth', 'diagonal-flow', 'grid-compare'];
    const nextComp = alternatives.find((c) => c !== prevPlan.composition);
    if (nextComp) {
      composition = nextComp;
      notes.push(`Varied scene composition to ${composition} for visual pacing continuity.`);
    }
  }

  // 4. Intelligent Selective Title Decision (Title is NOT mandatory on every scene!)
  let cleanOnScreen = onScreen.trim();
  let titleMode: DirectorTitleMode = existingPlan?.titleMode ?? 'opening-banner';
  if (existingPlan?.titleMode === 'none' || !cleanOnScreen) {
    titleMode = 'none';
    cleanOnScreen = '';
  } else if (!existingPlan?.titleMode) {
    const echoesNarration =
      index > 0 &&
      index < totalScenes - 1 &&
      wordOverlapRatio(cleanOnScreen, narration) >= 0.82 &&
      cleanOnScreen.split(/\s+/).length > 6;
    const prevHadBanner = prevPlan?.titleMode !== undefined && prevPlan.titleMode !== 'none';

    if (echoesNarration && intent !== 'data') {
      titleMode = 'none';
      cleanOnScreen = '';
      notes.push('Omitted redundant on-screen title that repeated narration verbatim.');
    } else if (index === 0 || intent === 'hook') {
      titleMode = 'opening-banner';
    } else if (intent === 'data' || claimsCount > 0) {
      titleMode = 'emphasis-stamp';
    } else if (template === 'chapter') {
      titleMode = 'chapter-card';
    } else if (
      prevHadBanner &&
      (intent === 'story' || intent === 'mechanism') &&
      !DATA_RE.test(cleanOnScreen) &&
      fgRequests.length >= 2
    ) {
      // Let visual storytelling breathe between titled scenes when existingPlan didn't demand a title
      // ONLY if onScreen wasn't a distinct short callout (< 5 words).
      if (cleanOnScreen.split(/\s+/).length > 7) {
        titleMode = 'none';
        cleanOnScreen = '';
        notes.push('Suppressed dense consecutive title to preserve visual breathing room.');
      } else {
        titleMode = 'floating-callout';
      }
    } else {
      titleMode = 'floating-callout';
    }
  }

  let titleZone: DirectorTitleZone = existingPlan?.titleZone ?? 'top';
  if (titleMode === 'none') {
    titleZone = 'top';
  } else if (!existingPlan?.titleZone) {
    if (!vertical && composition === 'asymmetric-split') titleZone = 'upper-left';
    else if (titleMode === 'chapter-card' && fgRequests.length === 0) titleZone = 'center';
    else titleZone = 'top';
  }

  // 5. Motion Director & Camera Selection (respecting Motion Budget!)
  let motionMode: DirectorMotionMode = existingPlan?.motionMode ?? 'subtle';
  let camera: DirectorCamera = existingPlan?.camera ?? 'locked';

  if (!existingPlan?.motionMode) {
    if (hasKeyframes || MOTION_VERB_RE.test(narration)) {
      motionMode = 'object-driven';
    } else if (CONTEMPLATIVE_RE.test(narration) || aesthetic === 'infographic') {
      motionMode = index === 0 ? 'subtle' : 'static';
    } else if (
      index > 0 &&
      (intent === 'geography' ||
        intent === 'story' ||
        fgRequests.some((r) => r.role === 'midground'))
    ) {
      motionMode = 'camera-driven';
    } else {
      motionMode = 'subtle';
    }
  }

  if (!existingPlan?.camera) {
    if (index === 0 || motionMode === 'static' || motionMode === 'object-driven' || hasKeyframes) {
      camera = 'locked';
    } else if (motionMode === 'camera-driven' || motionMode === 'combined') {
      if (fgRequests.some((r) => r.role === 'midground') && fgRequests.length >= 2) {
        camera = 'parallax-depth';
      } else if (intent === 'geography' || !vertical) {
        camera = prevPlan?.camera === 'pan-left-right' ? 'slow-push' : 'pan-left-right';
      } else {
        camera = prevPlan?.camera === 'slow-push' ? 'slow-pull' : 'slow-push';
      }
    }
  }

  // Never let camera movement fight choreographed object keyframes!
  if (hasKeyframes && camera !== 'locked' && camera !== 'parallax-depth') {
    camera = 'locked';
    motionMode = 'object-driven';
    notes.push('Locked camera to prevent visual conflict with choreographed object keyframes.');
  }

  // 6. Editorial Transition Pacing (Scene 0 ALWAYS 'cut'; mix clean cuts with paper transitions!)
  let transition: DirectorTransition = index === 0 ? 'cut' : (existingPlan?.transition ?? 'cut');
  if (index > 0 && !existingPlan?.transition) {
    const majorShift =
      intent === 'hook' ||
      intent === 'takeaway' ||
      template === 'chapter' ||
      (prevPlan && prevPlan.aesthetic !== aesthetic);
    if (majorShift && prevPlan?.transition === 'cut') {
      transition = PAPER_TRANSITIONS[(index - 1) % PAPER_TRANSITIONS.length]!;
    } else if (index % 2 === 1 && prevPlan?.transition === 'cut') {
      transition = PAPER_TRANSITIONS[(index - 1) % PAPER_TRANSITIONS.length]!;
    } else {
      transition = 'cut';
    }
  }

  return {
    plan: {
      intent,
      aesthetic,
      composition,
      titleMode,
      titleZone,
      motionMode,
      camera,
      transition,
      continuityNote: existingPlan?.continuityNote,
    },
    effectiveOnScreen: cleanOnScreen,
    notes,
  };
}

export interface CurateSceneAssetsInput {
  sceneIndex: number;
  narration: string;
  claimsCount: number;
  complexity: SceneComplexity;
  format: VideoFormat;
  geoTopic: boolean;
  requests: AssetRequest[];
  matches: ({ id: number; name: string; score?: number; isMap?: boolean; isBg?: boolean } | null)[];
  language: 'vi' | 'en';
}

export interface CurateSceneAssetsResult {
  requests: AssetRequest[];
  matches: ({ id: number; name: string } | null)[];
  warnings: DirectorWarning[];
  prunedAssets: PrunedAssetRecord[];
  autoFixes: string[];
}

/**
 * STAGE 2: Intelligent Asset Selection
 * Evaluates necessity, context fit, functional duplication, and density BEFORE timeline assembly.
 * Safely prunes non-essential redundant/irrelevant clutter (reporting pruned items), while protecting
 * all essential script subjects and emitting LOW / MEDIUM / HIGH / CRITICAL warnings.
 */
export function curateSceneAssets(input: CurateSceneAssetsInput): CurateSceneAssetsResult {
  const { narration, claimsCount, complexity, format, geoTopic, requests, matches, language } =
    input;
  const vi = language === 'vi';
  const warnings: DirectorWarning[] = [];
  const prunedAssets: PrunedAssetRecord[] = [];
  const autoFixes: string[] = [];

  const visualIndices = requests
    .map((r, i) => (r.kind === 'visual' ? i : -1))
    .filter((i) => i >= 0);
  const fgIndices = visualIndices.filter((i) => requests[i]!.role !== 'background');

  const maxRecommendedFg =
    format === '9:16'
      ? complexity === 'light'
        ? 2
        : complexity === 'standard'
          ? 3
          : 4
      : complexity === 'light'
        ? 3
        : complexity === 'standard'
          ? 4
          : 6;

  const keptRequests: AssetRequest[] = [];
  const keptMatches: ({ id: number; name: string } | null)[] = [];
  const seenVisualAssetIds = new Set<number>();
  const seenConceptKeys = new Set<string>();
  let bgCount = 0;
  let keptFgCount = 0;

  // Count how many foreground visuals actually have a valid match so we never prune the last survivor!
  let remainingValidFg = fgIndices.filter((i) => Boolean(matches[i])).length;

  for (let i = 0; i < requests.length; i++) {
    const req = { ...requests[i]! };
    const match = matches[i] ?? null;

    if (req.kind !== 'visual') {
      // Deduplicate multiple music requests in the same scene.
      if (req.kind === 'music' && keptRequests.some((r) => r.kind === 'music')) {
        prunedAssets.push({
          description: req.description,
          category: req.category,
          reason: vi ? 'Trùng lặp nhạc nền trong cùng cảnh' : 'Duplicate background music in scene',
        });
        continue;
      }
      keptRequests.push(req);
      keptMatches.push(match ? { id: match.id, name: match.name } : null);
      continue;
    }

    const rawCategory = req.category.trim().toLowerCase();
    const isCutoutMisusedAsBg =
      req.role === 'background' &&
      rawCategory !== 'backgrounds' &&
      match !== null &&
      match.isBg === false &&
      /^(people|symbols|charts|objects|science|maps)$/i.test(rawCategory);
    if (isCutoutMisusedAsBg && match) {
      req.role = 'hero';
      req.size = 'large';
      req.zone = 'center';
      autoFixes.push(
        vi
          ? `Chuyển "${match.name}" từ lớp nền sang chủ thể chính vì là hình cắt rời.`
          : `Reclassified "${match.name}" from background to hero cutout.`,
      );
      warnings.push({
        level: 'LOW',
        code: 'CUTOUT_AS_BACKGROUND_FIXED',
        slot: keptRequests.length,
        message: vi
          ? `"${match.name}" là đối tượng cắt rời, không phù hợp phủ tràn làm nền.`
          : `"${match.name}" is a foreground cutout rather than a full-bleed backdrop.`,
        suggestion: vi
          ? 'Đã tự động chuyển thành chủ thể chính trên nền giấy tĩnh.'
          : 'Automatically promoted to foreground hero over static paper backdrop.',
      });
    }

    const isBg = req.role === 'background' || rawCategory === 'backgrounds';
    const essential =
      req.essential === true ||
      (!isBg && keptFgCount === 0 && remainingValidFg <= 1) ||
      (!isBg &&
        claimsCount > 0 &&
        /\b(chart|charts|number|data)\b/i.test(`${req.category} ${req.description}`));

    // 1. Multiple backgrounds in one scene -> keep only the best first background.
    if (isBg) {
      if (bgCount >= 1) {
        prunedAssets.push({
          description: req.description,
          category: req.category,
          reason: vi
            ? 'Đã có lớp nền chính cho cảnh; loại bỏ lớp nền thừa gây chồng chéo'
            : 'Scene already has a primary backdrop; removed redundant background layer',
        });
        continue;
      }
      if (!match) {
        // Missing optional background is fine—clean Vox paper canvas shines!
        prunedAssets.push({
          description: req.description,
          category: req.category,
          reason: vi
            ? 'Không có ảnh nền sát ngữ cảnh; dùng nền giấy Vox tĩnh sạch hơn'
            : 'No context-matched backdrop found; using clean Vox paper texture instead',
        });
        continue;
      }
      bgCount++;
      keptRequests.push({
        ...req,
        role: 'background',
        size: 'full',
        zone: 'center',
        keyframes: [],
      });
      keptMatches.push({ id: match.id, name: match.name });
      continue;
    }

    // 2. Wrong-context map detection
    if (match?.isMap && !geoTopic && !GEO_RE.test(`${narration} ${req.description}`)) {
      if (!essential && (keptFgCount > 0 || remainingValidFg > 1)) {
        if (!isCutoutMisusedAsBg) remainingValidFg--;
        prunedAssets.push({
          description: req.description,
          category: req.category,
          reason: vi
            ? 'Bản đồ không phù hợp với ngữ cảnh phi địa lý của cảnh'
            : 'Map asset mismatched non-geographic scene context',
        });
        continue;
      }
      warnings.push({
        level: 'HIGH',
        code: 'WRONG_CONTEXT_MAP',
        slot: keptRequests.length,
        requiresConfirmation: true,
        message: vi
          ? `Tài nguyên "${match.name}" là bản đồ nhưng nội dung cảnh không nói về địa lý.`
          : `Asset "${match.name}" is a map in a non-geographic scene.`,
        suggestion: vi
          ? 'Thay bằng biểu tượng hoặc hình cắt giấy minh họa trực tiếp ý chính.'
          : 'Replace with an illustration or symbol that directly represents the spoken concept.',
      });
    }

    // 3. Unmatched foreground request
    if (!match) {
      if (!essential && (keptFgCount > 0 || remainingValidFg > 0)) {
        prunedAssets.push({
          description: req.description,
          category: req.category,
          reason: vi
            ? 'Tài nguyên phụ không có hình khớp trong kho; tự lược bỏ để giữ bố cục sạch'
            : 'Optional prop had no matching library visual; pruned to keep composition clean',
        });
        continue;
      }
      warnings.push({
        level: essential ? 'HIGH' : 'MEDIUM',
        code: 'MISSING_ESSENTIAL_ASSET',
        slot: keptRequests.length,
        requiresConfirmation: true,
        message: vi
          ? `Chưa tìm được tài nguyên hình ảnh khớp cho chủ thể quan trọng: "${req.description}".`
          : `No matching library visual found for essential subject: "${req.description}".`,
        suggestion: vi
          ? 'Chọn hình thay thế từ kho hoặc dùng Vẽ AI ở Bước Tài nguyên trước khi xuất.'
          : 'Pick a replacement from the library or generate one with AI Draw before exporting.',
      });
      keptRequests.push(req);
      keptMatches.push(null);
      continue;
    }

    // 4. Duplicate asset ID or duplicate functional role+concept in the same scene
    const conceptKey = `${req.role ?? 'hero'}:${normTokens(req.description).slice(0, 3).join('-')}`;
    const isDuplicateAsset = seenVisualAssetIds.has(match.id);
    const isDuplicateConcept = conceptKey.length > 6 && seenConceptKeys.has(conceptKey);
    if (isDuplicateAsset || isDuplicateConcept) {
      if (!req.essential && (keptFgCount > 0 || remainingValidFg > 1)) {
        remainingValidFg--;
        prunedAssets.push({
          description: `${req.description} (${match.name})`,
          category: req.category,
          reason: vi
            ? 'Trùng lặp chức năng thị giác với đối tượng đã xuất hiện trong cảnh'
            : 'Duplicates visual function of an object already on stage in this scene',
        });
        continue;
      }
      warnings.push({
        level: 'MEDIUM',
        code: 'DUPLICATE_FUNCTIONAL_ASSET',
        slot: keptRequests.length,
        message: vi
          ? `"${match.name}" xuất hiện lặp lại trong cùng một cảnh.`
          : `"${match.name}" is used multiple times within the same scene.`,
        suggestion: vi
          ? 'Đổi một trong hai đối tượng sang góc nhìn/biểu tượng bổ trợ khác hoặc xóa bớt.'
          : 'Swap one slot for a complementary symbol/detail or remove the duplicate.',
      });
    }

    // 5. Overcrowding / Excess decorative clutter check
    if (keptFgCount >= maxRecommendedFg) {
      if (!req.essential && (req.role === 'accent' || match.score === 0)) {
        remainingValidFg--;
        prunedAssets.push({
          description: `${req.description} (${match.name})`,
          category: req.category,
          reason: vi
            ? `Cảnh đã đủ ${keptFgCount} lớp trọng tâm trên khung ${format}; lược bỏ chi tiết phụ gây rối mắt`
            : `Scene already has ${keptFgCount} focal layers for ${format}; pruned extra accent to prevent clutter`,
        });
        if (!warnings.some((w) => w.code === 'DENSITY_PRUNED')) {
          warnings.push({
            level: 'LOW',
            code: 'DENSITY_PRUNED',
            message: vi
              ? `Phát hiện quá nhiều chi tiết phụ trên khung ${format}; đã tự tinh gọn để giữ điểm tập trung.`
              : `Detected excess minor props for ${format} frame; auto-pruned clutter to protect focal clarity.`,
            suggestion: vi
              ? 'Giữ nguyên bố cục gọn hiện tại hoặc thêm lại thủ công nếu thật sự cần.'
              : 'Keep the cleaner staging or re-add a prop manually only if needed.',
          });
        }
        continue;
      }
      // If essential, keep it but re-balance secondary roles & emit a LOW/MEDIUM density note!
      if (req.role === 'hero' && keptRequests.filter((r) => r.role === 'hero').length >= 2) {
        req.role = 'midground';
        req.size = 'medium';
        autoFixes.push(
          vi
            ? `Chuyển "${match.name}" sang lớp trung cảnh để giữ điểm nhấn cho chủ thể chính.`
            : `Rebalanced "${match.name}" to midground to preserve focal hierarchy.`,
        );
      }
      warnings.push({
        level: keptFgCount >= maxRecommendedFg + 2 ? 'HIGH' : 'LOW',
        code: 'HIGH_VISUAL_DENSITY',
        slot: keptRequests.length,
        message: vi
          ? `Mật độ đối tượng cao (${keptFgCount + 1} lớp tiền cảnh trên khung ${format}).`
          : `High visual density (${keptFgCount + 1} foreground layers on ${format} canvas).`,
        suggestion: vi
          ? 'Hệ thống đã tự giãn vị trí & tỷ lệ; cân nhắc bớt 1 đạo cụ phụ nếu muốn thoáng hơn.'
          : 'Auto-spaced layers for legibility; consider removing 1 minor prop for extra breathing room.',
      });
    }

    seenVisualAssetIds.add(match.id);
    seenConceptKeys.add(conceptKey);
    keptFgCount++;
    if (!isCutoutMisusedAsBg) remainingValidFg--;
    keptRequests.push(req);
    keptMatches.push({ id: match.id, name: match.name });
  }

  // Final check: does the scene have ANY matched visual at all?
  const anyMatchedFg = keptRequests.some(
    (r, idx) => r.kind === 'visual' && r.role !== 'background' && Boolean(keptMatches[idx]),
  );
  if (!anyMatchedFg && requests.some((r) => r.kind === 'visual')) {
    warnings.push({
      level: 'CRITICAL',
      code: 'EMPTY_VISUAL_SCENE',
      requiresConfirmation: true,
      message: vi
        ? 'Cảnh hiện chưa có chủ thể hình ảnh nào khớp từ kho tài nguyên.'
        : 'This scene currently has no matched foreground visual subject.',
      suggestion: vi
        ? 'Hãy bấm "+ Thêm tài nguyên" hoặc "Thay" ở Bước Tài nguyên để chọn hình minh họa cho cảnh.'
        : 'Click "+ Add asset" or "Replace" in the Assets step to assign a visual subject.',
    });
  }

  return {
    requests: keptRequests,
    matches: keptMatches,
    warnings,
    prunedAssets,
    autoFixes,
  };
}

export interface CanvasSafeBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
  titleRect?: { left: number; top: number; right: number; bottom: number };
  subtitleTop: number;
}

/**
 * Computes exact format-adaptive safe bounds, reserving real space for active titles and subtitles
 * right from the start so foreground subjects never get covered or clipped.
 */
export function computeCanvasSafeBounds(
  format: VideoFormat,
  hasSubtitles: boolean,
  titleMode: DirectorTitleMode,
  titleZone: DirectorTitleZone,
): CanvasSafeBounds {
  const vertical = format === '9:16';
  const square = format === '1:1' || format === '4:5';

  const left = vertical ? 0.08 : 0.07;
  const right = vertical ? 0.92 : 0.93;
  const subtitleTop = hasSubtitles ? (vertical ? 0.72 : square ? 0.78 : 0.8) : 0.93;

  let top = vertical ? 0.11 : 0.09;
  let bottom = subtitleTop - 0.02;
  let titleRect: CanvasSafeBounds['titleRect'];

  if (titleMode !== 'none') {
    if (titleZone === 'top') {
      const tTop = vertical ? 0.08 : 0.06;
      const tBottom = vertical ? 0.19 : square ? 0.19 : 0.18;
      titleRect = { left: 0.1, top: tTop, right: 0.9, bottom: tBottom };
      top = tBottom + 0.025;
    } else if (titleZone === 'upper-left') {
      titleRect = { left: 0.07, top: 0.07, right: 0.52, bottom: 0.19 };
      top = vertical ? 0.21 : 0.14;
    } else if (titleZone === 'bottom-safe') {
      const bBottom = subtitleTop - 0.02;
      const bTop = bBottom - (vertical ? 0.1 : 0.12);
      titleRect = { left: 0.12, top: bTop, right: 0.88, bottom: bBottom };
      bottom = bTop - 0.02;
    } else {
      titleRect = { left: 0.15, top: 0.41, right: 0.85, bottom: 0.56 };
    }
  }

  return { left, right, top, bottom, titleRect, subtitleTop };
}

/**
 * STAGE 3: Adaptive Frame Composition (Format-Native Zone & Hierarchy Solver)
 * Keeps horizontal 16:9 balanced & crisp while completely redesigning 9:16 along a true vertical
 * reading path (top → center → above-subtitles) with generous focal scale and zero horizontal squishing.
 */
export function resolveAdaptiveZoneCoords(
  zone: AssetZone | undefined,
  role: AssetRole,
  slotIndex: number,
  sameRoleCount: number,
  totalForeground: number,
  format: VideoFormat,
  composition: DirectorComposition,
  safe: CanvasSafeBounds,
): { x: number; y: number } {
  const vertical = format === '9:16';
  const square = format === '1:1' || format === '4:5';
  const stageH = Math.max(0.24, safe.bottom - safe.top);
  const midY = Number((safe.top + stageH * 0.5).toFixed(4));

  if (role === 'background') return { x: 0.5, y: 0.5 };

  // Dedicated 9:16 Vertical Composition Engine
  if (vertical) {
    const upperY = Number((safe.top + stageH * 0.27).toFixed(4));
    const lowerY = Number((safe.top + stageH * 0.74).toFixed(4));

    if (totalForeground === 1 && role !== 'accent') {
      return { x: 0.5, y: midY };
    }

    if (role === 'accent') {
      const accentAnchors = [
        { x: 0.72, y: Number((safe.top + stageH * 0.3).toFixed(4)) },
        { x: 0.28, y: Number((safe.top + stageH * 0.66).toFixed(4)) },
        { x: 0.7, y: Number((safe.top + stageH * 0.68).toFixed(4)) },
      ];
      if (!zone || zone === 'center') return accentAnchors[slotIndex % accentAnchors.length]!;
    }

    // Map explicit zones natively onto vertical canvas geometry:
    // Notice 'left' and 'right' in a 2-hero vertical comparison become diagonal or vertical-stacked
    // so two medium/large subjects NEVER collide horizontally on 9:16!
    if (
      composition === 'vertical-stack' &&
      sameRoleCount >= 2 &&
      (zone === 'left' || zone === 'right' || !zone)
    ) {
      if (zone === 'left' || slotIndex === 0) return { x: 0.5, y: upperY };
      if (zone === 'right' || slotIndex === 1) return { x: 0.5, y: lowerY };
    }
    if (
      composition === 'diagonal-flow' &&
      sameRoleCount >= 2 &&
      (zone === 'left' || zone === 'right' || !zone)
    ) {
      if (zone === 'left' || slotIndex === 0) return { x: 0.36, y: upperY };
      if (zone === 'right' || slotIndex === 1) return { x: 0.64, y: lowerY };
    }

    switch (zone) {
      case 'top':
        return { x: 0.5, y: upperY };
      case 'bottom':
        return { x: 0.5, y: lowerY };
      case 'left':
        return { x: 0.34, y: sameRoleCount >= 2 ? upperY : midY };
      case 'right':
        return { x: 0.66, y: sameRoleCount >= 2 ? lowerY : midY };
      case 'upper-left':
        return { x: 0.34, y: upperY };
      case 'upper-right':
        return { x: 0.66, y: upperY };
      case 'lower-left':
        return { x: 0.34, y: lowerY };
      case 'lower-right':
        return { x: 0.66, y: lowerY };
      case 'center':
        return { x: 0.5, y: midY };
      default: {
        if (sameRoleCount === 1) return { x: 0.5, y: role === 'midground' ? upperY : midY };
        const vSlots = [
          { x: 0.5, y: upperY },
          { x: 0.5, y: lowerY },
          { x: 0.36, y: midY },
          { x: 0.64, y: midY },
        ];
        return vSlots[slotIndex % vSlots.length]!;
      }
    }
  }

  // Horizontal (16:9) & Square/4:5 Composition Engine (preserves proven wide balance + safe bounds!)
  const dx = square ? 0.2 : composition === 'asymmetric-split' ? 0.22 : 0.21;
  const dy = Math.min(0.14, stageH * 0.27);

  if (zone) {
    switch (zone) {
      case 'left':
        return { x: 0.5 - dx, y: midY };
      case 'right':
        return { x: 0.5 + dx, y: midY };
      case 'top':
        return { x: 0.5, y: Number((midY - dy).toFixed(4)) };
      case 'bottom':
        return { x: 0.5, y: Number((midY + dy).toFixed(4)) };
      case 'upper-left':
        return { x: 0.5 - dx, y: Number((midY - dy).toFixed(4)) };
      case 'upper-right':
        return { x: 0.5 + dx, y: Number((midY - dy).toFixed(4)) };
      case 'lower-left':
        return { x: 0.5 - dx, y: Number((midY + dy).toFixed(4)) };
      case 'lower-right':
        return { x: 0.5 + dx, y: Number((midY + dy).toFixed(4)) };
      case 'center':
        return { x: 0.5, y: midY };
    }
  }

  if (role === 'accent') {
    const hAccents = [
      { x: 0.68, y: Number((midY - dy * 0.8).toFixed(4)) },
      { x: 0.32, y: Number((midY - dy * 0.8).toFixed(4)) },
      { x: 0.5, y: Number((midY - dy).toFixed(4)) },
    ];
    return hAccents[slotIndex % hAccents.length]!;
  }
  if (sameRoleCount === 1) {
    if (composition === 'asymmetric-split' && role === 'hero' && totalForeground >= 2) {
      return { x: 0.5 + dx * 0.85, y: midY };
    }
    return { x: 0.5, y: midY };
  }
  if (sameRoleCount === 2) {
    return slotIndex === 0 ? { x: 0.5 - dx, y: midY } : { x: 0.5 + dx, y: midY };
  }
  const multi = [
    { x: 0.27, y: midY },
    { x: 0.5, y: midY },
    { x: 0.73, y: midY },
    { x: 0.38, y: Number((midY - dy * 0.75).toFixed(4)) },
  ];
  return multi[slotIndex % multi.length]!;
}

/**
 * Computes hierarchy-preserving bounding boxes (primary hero stays commanding; secondary layers
 * step down proportionally instead of shrinking every layer uniformly).
 */
export function resolveHierarchyBounds(
  requestedSize: AssetSize | undefined,
  role: AssetRole,
  isPrimaryFocal: boolean,
  simultaneousFgCount: number,
  format: VideoFormat,
  safe: CanvasSafeBounds,
): { maxW: number; maxH: number } {
  const vertical = format === '9:16';
  const square = format === '1:1' || format === '4:5';
  const availH = Math.max(0.26, safe.bottom - safe.top);

  if (role === 'background') return { maxW: 1, maxH: 1 };

  let tier: 'large' | 'medium' | 'small';
  if (role === 'accent') {
    tier = requestedSize === 'medium' ? 'medium' : 'small';
  } else if (simultaneousFgCount === 1) {
    tier = 'large';
  } else if (isPrimaryFocal && simultaneousFgCount <= 3) {
    // Keep the primary focal hero commanding even when supporting layers exist!
    tier = requestedSize === 'small' ? 'medium' : 'large';
  } else if (role === 'midground') {
    if (requestedSize === 'large') {
      tier = simultaneousFgCount >= 4 ? 'medium' : 'large';
    } else if (requestedSize === 'small') {
      tier = 'small';
    } else {
      tier = simultaneousFgCount >= 4 ? 'small' : 'medium';
    }
  } else {
    tier = requestedSize === 'small' ? 'small' : 'medium';
  }

  if (vertical) {
    if (tier === 'large') {
      const hCap =
        simultaneousFgCount >= 2 ? Math.min(0.32, availH * 0.52) : Math.min(0.42, availH * 0.74);
      return { maxW: simultaneousFgCount >= 2 ? 0.68 : 0.78, maxH: Number(hCap.toFixed(3)) };
    }
    if (tier === 'medium') {
      const hCap = Math.min(0.25, availH * 0.44);
      return { maxW: 0.52, maxH: Number(hCap.toFixed(3)) };
    }
    return { maxW: 0.25, maxH: 0.14 };
  }

  if (square) {
    if (tier === 'large') return { maxW: simultaneousFgCount >= 2 ? 0.46 : 0.56, maxH: 0.42 };
    if (tier === 'medium') return { maxW: 0.37, maxH: 0.31 };
    return { maxW: 0.2, maxH: 0.17 };
  }

  // 16:9 Horizontal
  if (tier === 'large') {
    return {
      maxW: simultaneousFgCount >= 3 ? 0.36 : 0.44,
      maxH: Math.min(0.48, Number((availH * 0.76).toFixed(3))),
    };
  }
  if (tier === 'medium') {
    return {
      maxW: 0.3,
      maxH: Math.min(0.38, Number((availH * 0.6).toFixed(3))),
    };
  }
  return { maxW: 0.16, maxH: 0.2 };
}

/**
 * STAGE 4A: Keyframe Intelligence & Continuity Sanitizer
 * Eliminates no-op/redundant keyframes, prevents opacity flicker and sudden teleports, and clamps
 * trajectories inside the safe canvas.
 */
export function sanitizeAndCompileKeyframes(options: {
  rawKeyframes: AssetKeyframe[] | undefined;
  basePos: { x: number; y: number };
  boxHalf: { hw: number; hh: number };
  clipDuration: number;
  fps: number;
  safe: CanvasSafeBounds;
  suppressLargeTravel?: boolean;
}): { keyframes: Clip['keyframes']; notes: string[] } {
  const { rawKeyframes, basePos, boxHalf, clipDuration, fps, safe, suppressLargeTravel } = options;
  const notes: string[] = [];
  if (!rawKeyframes || rawKeyframes.length < 2 || clipDuration < 4) {
    return { keyframes: [], notes };
  }

  const sorted = [...rawKeyframes].sort((a, b) => a.at - b.at);

  // 1. Check whether keyframes represent a real state change (prune static/no-op keyframes!).
  const first = sorted[0]!;
  const maxDx = Math.max(...sorted.map((k) => Math.abs(k.dx - first.dx)));
  const maxDy = Math.max(...sorted.map((k) => Math.abs(k.dy - first.dy)));
  const maxDs = Math.max(...sorted.map((k) => Math.abs(k.scale - first.scale)));
  const maxDr = Math.max(...sorted.map((k) => Math.abs(k.rotation - first.rotation)));
  const maxDo = Math.max(...sorted.map((k) => Math.abs(k.opacity - first.opacity)));

  if (maxDx < 0.015 && maxDy < 0.015 && maxDs < 0.03 && maxDr < 1.5 && maxDo < 0.06) {
    notes.push('Pruned redundant no-op keyframes on static visual layer.');
    return { keyframes: [], notes };
  }

  // 2. Map to discrete frames, merging keys closer than 3 frames apart.
  const minGapFrames = Math.min(3, Math.floor(clipDuration / 3));
  const discrete: { frame: number; kf: AssetKeyframe }[] = [];
  for (const kf of sorted) {
    const frame = clamp(Math.round(kf.at * (clipDuration - 1)), 0, clipDuration - 1);
    const prev = discrete.at(-1);
    if (prev && frame - prev.frame < minGapFrames) {
      if (frame === clipDuration - 1) discrete[discrete.length - 1] = { frame, kf };
      continue;
    }
    discrete.push({ frame, kf: { ...kf } });
  }
  if (discrete.length < 2) return { keyframes: [], notes };

  // 3. Repair mid-clip opacity flicker (high -> low -> high blinking).
  for (let i = 1; i < discrete.length - 1; i++) {
    const prevO = discrete[i - 1]!.kf.opacity;
    const curO = discrete[i]!.kf.opacity;
    const nextO = discrete[i + 1]!.kf.opacity;
    if (prevO >= 0.8 && nextO >= 0.8 && curO < 0.5) {
      discrete[i]!.kf.opacity = Number(((prevO + nextO) / 2).toFixed(2));
      notes.push('Repaired mid-clip keyframe opacity flicker.');
    }
  }

  // 4. Clamp velocity spikes (anti-teleport) & camera conflict travel dampening.
  const travelScale = suppressLargeTravel ? 0.35 : 1;
  const maxSpeedPerSec = 0.7; // max normalized screen widths per second
  for (let i = 1; i < discrete.length; i++) {
    const prev = discrete[i - 1]!;
    const cur = discrete[i]!;
    cur.kf.dx *= travelScale;
    cur.kf.dy *= travelScale;
    const dtSec = Math.max(1 / fps, (cur.frame - prev.frame) / fps);
    const dist = Math.hypot(cur.kf.dx - prev.kf.dx, cur.kf.dy - prev.kf.dy);
    const maxDist = maxSpeedPerSec * dtSec;
    if (dist > maxDist && dist > 0.001) {
      const ratio = maxDist / dist;
      cur.kf.dx = prev.kf.dx + (cur.kf.dx - prev.kf.dx) * ratio;
      cur.kf.dy = prev.kf.dy + (cur.kf.dy - prev.kf.dy) * ratio;
      if (cur.kf.easing === 'linear') cur.kf.easing = 'easeInOut';
      notes.push('Smoothed excessive keyframe jump to prevent teleportation.');
    }
    // Clamp abrupt scale jumps (> 1.8x change in < 0.25s)
    const maxScaleDelta = Math.max(0.35, 1.1 * dtSec);
    if (Math.abs(cur.kf.scale - prev.kf.scale) > maxScaleDelta) {
      cur.kf.scale = prev.kf.scale + Math.sign(cur.kf.scale - prev.kf.scale) * maxScaleDelta;
      notes.push('Dampened abrupt keyframe scale jump.');
    }
  }
  discrete[0]!.kf.dx *= travelScale;
  discrete[0]!.kf.dy *= travelScale;

  // 5. Remove collinear redundant middle keys so timeline stays minimal & clean.
  const pruned: typeof discrete = [discrete[0]!];
  for (let i = 1; i < discrete.length - 1; i++) {
    const a = pruned.at(-1)!;
    const b = discrete[i]!;
    const c = discrete[i + 1]!;
    const t = (b.frame - a.frame) / Math.max(1, c.frame - a.frame);
    const lerp = (v1: number, v2: number) => v1 + (v2 - v1) * t;
    const redundant =
      Math.abs(b.kf.dx - lerp(a.kf.dx, c.kf.dx)) < 0.01 &&
      Math.abs(b.kf.dy - lerp(a.kf.dy, c.kf.dy)) < 0.01 &&
      Math.abs(b.kf.scale - lerp(a.kf.scale, c.kf.scale)) < 0.02 &&
      Math.abs(b.kf.rotation - lerp(a.kf.rotation, c.kf.rotation)) < 1 &&
      Math.abs(b.kf.opacity - lerp(a.kf.opacity, c.kf.opacity)) < 0.03 &&
      b.kf.easing === c.kf.easing;
    if (!redundant) pruned.push(b);
  }
  pruned.push(discrete.at(-1)!);

  // 6. Compile to timeline keyframes clamped strictly inside safe frame & above subtitle zone.
  const minX = Math.max(0.08, safe.left + boxHalf.hw * 0.75);
  const maxX = Math.min(0.92, safe.right - boxHalf.hw * 0.75);
  const minY = Math.max(0.1, safe.top + boxHalf.hh * 0.7);
  const maxY = Math.min(0.88, safe.bottom - boxHalf.hh * 0.8);

  const compiled: Clip['keyframes'] = [];
  for (const { frame, kf } of pruned) {
    const ks = Number(clamp(kf.scale, 0.45, 1.65).toFixed(4));
    const kx = Number(clamp(basePos.x + kf.dx, minX, Math.max(minX, maxX)).toFixed(4));
    const ky = Number(clamp(basePos.y + kf.dy, minY, Math.max(minY, maxY)).toFixed(4));
    const kr = Number(clamp(kf.rotation, -30, 30).toFixed(2));
    const ko = Number(clamp(kf.opacity, 0, 1).toFixed(4));
    const easing = kf.easing;
    compiled.push(
      { param: 'x', frame, value: kx, easing },
      { param: 'y', frame, value: ky, easing },
      { param: 'scale', frame, value: ks, easing },
      { param: 'rotation', frame, value: kr, easing },
      { param: 'opacity', frame, value: ko, easing },
    );
  }

  return { keyframes: compiled, notes };
}

/**
 * STAGE 4B: Camera Director & Scene Effects Builder
 */
export function buildSceneDirectorEffects(options: {
  sceneIndex: number;
  durationInFrames: number;
  plan: SceneDirectorPlan;
  hasMultiDepthPlanes: boolean;
  hasChoreographedObject: boolean;
}): Clip['effects'] {
  const { sceneIndex, durationInFrames, plan, hasMultiDepthPlanes, hasChoreographedObject } =
    options;
  const effects: Clip['effects'] = [];

  // Transition at frame 0 (never on scene 0; respects crisp 'cut')
  if (sceneIndex > 0 && plan.transition !== 'cut') {
    effects.push({ name: plan.transition, params: {}, startFrame: 0 });
  }

  // Camera framing move (kept gentle so subjects never clip outside safe margins)
  if (!hasChoreographedObject && plan.camera !== 'locked') {
    const frames = Math.max(24, Math.min(240, durationInFrames));
    switch (plan.camera) {
      case 'slow-push':
        effects.push({ name: 'cameraZoom', params: { frames, amount: 0.075 }, startFrame: 0 });
        break;
      case 'slow-pull':
        effects.push({ name: 'cameraZoom', params: { frames, amount: -0.065 }, startFrame: 0 });
        break;
      case 'pan-left-right':
        effects.push({ name: 'cameraPan', params: { frames, x: 0.032, y: 0 }, startFrame: 0 });
        break;
      case 'pan-right-left':
        effects.push({ name: 'cameraPan', params: { frames, x: -0.032, y: 0 }, startFrame: 0 });
        break;
      case 'parallax-depth':
        if (hasMultiDepthPlanes) {
          effects.push({ name: 'parallax', params: { frames, distance: 0.028 }, startFrame: 0 });
        }
        break;
    }
  }

  return effects;
}

/**
 * STAGE 4C: Motion Budget Effect Resolver per Foreground Layer
 */
export function resolveLayerMotionEffects(options: {
  role: AssetRole;
  layerOrder: number;
  motionMode: DirectorMotionMode;
  camera: DirectorCamera;
  motionIntent: AssetMotionIntent | undefined;
  hasCompiledKeyframes: boolean;
  isPrimaryHero: boolean;
  sceneHasChoreographedLayer: boolean;
}): { effects: Clip['effects']; noEnter?: boolean } {
  const {
    role,
    layerOrder,
    motionMode,
    camera,
    motionIntent,
    hasCompiledKeyframes,
    isPrimaryHero,
    sceneHasChoreographedLayer,
  } = options;

  if (role === 'background') {
    return { effects: [{ name: 'fadeIn', params: { frames: 10 } }] };
  }

  if (hasCompiledKeyframes) {
    return { effects: [], noEnter: true };
  }

  // Static mode or explicit static intent: crisp, calm fade-in only, zero continuous motion!
  if (motionMode === 'static' || motionIntent === 'static') {
    return { effects: [{ name: 'fadeIn', params: { frames: 10 } }] };
  }

  const entrances: Clip['effects'][number][] = [
    { name: 'popIn', params: { frames: 14, amount: 0.09 } },
    { name: 'slideIn', params: { frames: 15, distance: 0.048 } },
    { name: 'fadeIn', params: { frames: 12 } },
  ];
  const entrance = entrances[layerOrder % entrances.length]!;

  // Strict Motion Budget:
  // Only allow subtle ambient breathing on AT MOST ONE primary hero when camera is locked
  // and no other layer is executing choreographed keyframe travel!
  const cameraMoving = camera !== 'locked';
  const allowSubtleAmbient =
    isPrimaryHero &&
    !cameraMoving &&
    !sceneHasChoreographedLayer &&
    motionIntent !== 'entrance' &&
    (motionMode === 'subtle' || motionMode === 'combined');

  if (!allowSubtleAmbient) {
    return { effects: [entrance] };
  }

  const breathings: Clip['effects'][number][] = [
    { name: 'breathe', params: { frames: 150, amount: 0.012 } },
    { name: 'float', params: { frames: 160, amount: 0.006 } },
  ];
  return { effects: [entrance, breathings[layerOrder % breathings.length]!] };
}

export interface StagedVisualEntry {
  clip: Clip;
  role: AssetRole;
  essential: boolean;
  intentionalOverlap: boolean;
  name: string;
}

interface Box2D {
  left: number;
  top: number;
  right: number;
  bottom: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

function clipBoxAtFrame(clip: Clip, globalFrame: number, canvasAspect: number): Box2D | null {
  if (globalFrame < clip.start || globalFrame >= clip.start + clip.duration) return null;
  if (clip.props.cover === true) {
    return { left: 0, top: 0, right: 1, bottom: 1, cx: 0.5, cy: 0.5, w: 1, h: 1 };
  }
  const local = globalFrame - clip.start;
  const pose = poseAt(clip, local);
  if (pose.opacity <= 0.08) return null;

  const itemAspect =
    typeof clip.props.aspect === 'number' && clip.props.aspect > 0 ? clip.props.aspect : 1;
  const maxW = typeof clip.props.maxW === 'number' ? clip.props.maxW : 0.34;
  const maxH = typeof clip.props.maxH === 'number' ? clip.props.maxH : 0.34;

  // Match PaperShape's exact aspect-preserving box calculation in normalized [0..1] coords:
  // pixelLimitW / pixelLimitH = (maxW * W) / (maxH * H) = (maxW / maxH) * canvasAspect
  const effectiveRatio = (maxW / Math.max(0.05, maxH)) * canvasAspect;
  let w: number;
  let h: number;
  if (effectiveRatio > itemAspect) {
    h = maxH * pose.scale;
    w = (h * itemAspect) / canvasAspect;
  } else {
    w = maxW * pose.scale;
    h = (w * canvasAspect) / itemAspect;
  }
  const left = pose.x - w / 2;
  const right = pose.x + w / 2;
  const top = pose.y - h / 2;
  const bottom = pose.y + h / 2;
  return { left, top, right, bottom, cx: pose.x, cy: pose.y, w, h };
}

function overlapRatio(a: Box2D, b: Box2D): number {
  const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  if (ix <= 0 || iy <= 0) return 0;
  const inter = ix * iy;
  const minArea = Math.max(0.0001, Math.min(a.w * a.h, b.w * b.h));
  return inter / minArea;
}

function shiftClipAxis(clip: Clip, axis: 'x' | 'y', delta: number, minVal: number, maxVal: number) {
  clip.transform[axis] = Number(clamp(clip.transform[axis] + delta, minVal, maxVal).toFixed(4));
  for (const kf of clip.keyframes) {
    if (kf.param === axis) {
      kf.value = Number(clamp(kf.value + delta, minVal, maxVal).toFixed(4));
    }
  }
}

/**
 * STAGE 5: Validate → Sampled Frame Preview Review → Auto-fix → Validate Again
 * Simulates rendered bounding boxes across 5 timestamps of the scene, automatically resolves safe
 * geometric/subtitle/title/overlap/scale issues, and re-validates to compute a final quality score
 * and structured warnings.
 */
export function validateAndAutoFixScene(options: {
  sceneStart: number;
  sceneDuration: number;
  format: VideoFormat;
  safe: CanvasSafeBounds;
  entries: StagedVisualEntry[];
  titleClip?: Clip;
  language?: 'vi' | 'en';
}): { autoFixes: string[]; warnings: DirectorWarning[]; qualityScore: number } {
  const { sceneStart, sceneDuration, format, safe, entries, titleClip, language = 'vi' } = options;
  const vi = language === 'vi';
  const vertical = format === '9:16';
  const canvasAspect =
    format === '16:9' ? 16 / 9 : format === '9:16' ? 9 / 16 : format === '4:5' ? 4 / 5 : 1;
  const fgEntries = entries.filter((e) => e.role !== 'background' && e.clip.props.cover !== true);
  const autoFixes: string[] = [];
  const warnings: DirectorWarning[] = [];

  const sampleFractions = [0.08, 0.28, 0.5, 0.72, 0.92];
  const sampleFrames = sampleFractions.map((f) =>
    clamp(
      sceneStart + Math.round((sceneDuration - 1) * f),
      sceneStart,
      sceneStart + sceneDuration - 1,
    ),
  );

  // PASS 1 + PASS 2: Inspect sampled preview frames & apply safe deterministic Auto-Fixes
  for (let pass = 0; pass < 2; pass++) {
    for (const entry of fgEntries) {
      for (const f of sampleFrames) {
        const box = clipBoxAtFrame(entry.clip, f, canvasAspect);
        if (!box) continue;

        // Fix A: Subtitle safe-area intrusion
        if (box.bottom > safe.subtitleTop - 0.01) {
          const pushUp = box.bottom - (safe.subtitleTop - 0.015);
          shiftClipAxis(
            entry.clip,
            'y',
            -pushUp,
            safe.top + box.h * 0.45,
            safe.subtitleTop - box.h * 0.5,
          );
          if (pass === 0) {
            autoFixes.push(
              vi
                ? `Nâng vị trí "${entry.name}" lên trên vùng an toàn phụ đề.`
                : `Shifted "${entry.name}" above the subtitle safe zone.`,
            );
          }
        }

        // Fix B: Title safe-area collision
        if (
          titleClip &&
          safe.titleRect &&
          f >= titleClip.start &&
          f < titleClip.start + titleClip.duration
        ) {
          const tBox: Box2D = {
            ...safe.titleRect,
            cx: (safe.titleRect.left + safe.titleRect.right) / 2,
            cy: (safe.titleRect.top + safe.titleRect.bottom) / 2,
            w: safe.titleRect.right - safe.titleRect.left,
            h: safe.titleRect.bottom - safe.titleRect.top,
          };
          const updated = clipBoxAtFrame(entry.clip, f, canvasAspect);
          if (updated && overlapRatio(updated, tBox) > 0.12) {
            const pushDown = tBox.bottom + 0.02 - updated.top;
            if (updated.bottom + pushDown <= safe.subtitleTop - 0.01) {
              shiftClipAxis(entry.clip, 'y', pushDown, 0.12, safe.subtitleTop - updated.h * 0.5);
              if (pass === 0) {
                autoFixes.push(
                  vi
                    ? `Tách "${entry.name}" khỏi vùng tiêu đề trên màn hình.`
                    : `Separated "${entry.name}" from the on-screen title region.`,
                );
              }
            }
          }
        }

        // Fix C: Horizontal frame clipping
        const curBox = clipBoxAtFrame(entry.clip, f, canvasAspect);
        if (curBox) {
          if (curBox.left < 0.04) {
            shiftClipAxis(entry.clip, 'x', 0.05 - curBox.left, 0.08, 0.92);
          } else if (curBox.right > 0.96) {
            shiftClipAxis(entry.clip, 'x', 0.95 - curBox.right, 0.08, 0.92);
          }
        }
      }

      // Fix D: Scale legibility bounds (never microscopic, never overwhelming)
      const midBox = clipBoxAtFrame(entry.clip, sampleFrames[2]!, canvasAspect);
      if (midBox && entry.role === 'hero' && fgEntries.length === 1) {
        if (midBox.w < 0.22 && midBox.h < 0.22) {
          entry.clip.transform.scale = Number(
            Math.min(1.35, entry.clip.transform.scale * 1.25).toFixed(3),
          );
          if (pass === 0) {
            autoFixes.push(
              vi
                ? `Tăng kích thước chủ thể chính "${entry.name}" để rõ nét hơn.`
                : `Increased solo hero "${entry.name}" scale for clear legibility.`,
            );
          }
        }
      }
    }

    // Fix E: Unintended simultaneous foreground-on-foreground occlusion
    for (let i = 0; i < fgEntries.length; i++) {
      for (let j = i + 1; j < fgEntries.length; j++) {
        const a = fgEntries[i]!;
        const b = fgEntries[j]!;
        if (a.intentionalOverlap || b.intentionalOverlap) continue;
        // Allow accent callouts (pins/arrows/badges) modest annotation proximity
        const threshold = a.role === 'accent' || b.role === 'accent' ? 0.35 : 0.16;

        for (const f of sampleFrames) {
          // Skip if one of the clips is in the final 8 frames of a beat-handoff fadeOut
          const aFadingOut =
            a.clip.effects.some((e) => e.name === 'fadeOut') &&
            f >= a.clip.start + a.clip.duration - 10;
          const bFadingOut =
            b.clip.effects.some((e) => e.name === 'fadeOut') &&
            f >= b.clip.start + b.clip.duration - 10;
          if (aFadingOut || bFadingOut) continue;

          const boxA = clipBoxAtFrame(a.clip, f, canvasAspect);
          const boxB = clipBoxAtFrame(b.clip, f, canvasAspect);
          if (!boxA || !boxB) continue;
          const ov = overlapRatio(boxA, boxB);
          if (ov > threshold) {
            if (vertical) {
              // Separate along vertical axis on 9:16!
              const dir = boxA.cy <= boxB.cy ? 1 : -1;
              const delta = 0.085;
              shiftClipAxis(
                a.clip,
                'y',
                -dir * delta,
                safe.top + boxA.h * 0.5,
                safe.subtitleTop - boxA.h * 0.5,
              );
              shiftClipAxis(
                b.clip,
                'y',
                dir * delta,
                safe.top + boxB.h * 0.5,
                safe.subtitleTop - boxB.h * 0.5,
              );
              if (ov > 0.32 && !b.essential) {
                b.clip.transform.scale = Number(
                  Math.max(0.72, b.clip.transform.scale * 0.88).toFixed(3),
                );
              }
            } else {
              // Separate along horizontal axis on 16:9 / 1:1!
              const dir = boxA.cx <= boxB.cx ? 1 : -1;
              const delta = 0.095;
              shiftClipAxis(
                a.clip,
                'x',
                -dir * delta,
                safe.left + boxA.w * 0.45,
                safe.right - boxA.w * 0.45,
              );
              shiftClipAxis(
                b.clip,
                'x',
                dir * delta,
                safe.left + boxB.w * 0.45,
                safe.right - boxB.w * 0.45,
              );
            }
            if (pass === 0) {
              autoFixes.push(
                vi
                  ? `Tự tách khoảng cách giữa "${a.name}" và "${b.name}" để tránh che khuất.`
                  : `Auto-separated "${a.name}" and "${b.name}" to prevent unintended occlusion.`,
              );
            }
            break;
          }
        }
      }
    }
  }

  // PASS 3: Validate Again (Post-Fix Verification & Quality Scoring)
  let score = 100;
  let residualOverlap = false;
  let residualSubHit = false;

  for (const f of sampleFrames) {
    let areaSum = 0;
    const boxes: { entry: StagedVisualEntry; box: Box2D }[] = [];
    for (const entry of fgEntries) {
      const box = clipBoxAtFrame(entry.clip, f, canvasAspect);
      if (!box) continue;
      boxes.push({ entry, box });
      areaSum += box.w * box.h;
      if (box.bottom > safe.subtitleTop + 0.015) residualSubHit = true;
    }
    if (areaSum > 0.72) score -= 4;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const A = boxes[i]!;
        const B = boxes[j]!;
        if (A.entry.intentionalOverlap || B.entry.intentionalOverlap) continue;
        if (A.entry.role === 'accent' || B.entry.role === 'accent') continue;
        const aFading =
          A.entry.clip.effects.some((e) => e.name === 'fadeOut') &&
          f >= A.entry.clip.start + A.entry.clip.duration - 10;
        const bFading =
          B.entry.clip.effects.some((e) => e.name === 'fadeOut') &&
          f >= B.entry.clip.start + B.entry.clip.duration - 10;
        if (aFading || bFading) continue;
        if (overlapRatio(A.box, B.box) > 0.24) {
          residualOverlap = true;
        }
      }
    }
  }

  if (residualOverlap) {
    score -= 14;
    warnings.push({
      level: 'MEDIUM',
      code: 'RESIDUAL_CROWDING',
      message: vi
        ? 'Các đối tượng tiền cảnh vẫn khá sát nhau do mật độ khung hình dày.'
        : 'Foreground subjects remain tightly packed due to high frame density.',
      suggestion: vi
        ? 'Có thể chuyển bớt 1 đối tượng sang cảnh kế tiếp hoặc giảm kích thước trong Timeline.'
        : 'Consider moving one supporting prop to the next beat or adjusting its scale in Timeline.',
    });
  }
  if (residualSubHit) {
    score -= 12;
    warnings.push({
      level: 'MEDIUM',
      code: 'SUBTITLE_PROXIMITY',
      message: vi
        ? 'Một đối tượng lớn nằm sát vùng phụ đề phía dưới.'
        : 'A large visual subject sits close to the bottom subtitle bar.',
      suggestion: vi
        ? 'Giảm nhẹ tỷ lệ đối tượng hoặc đẩy vị trí Y cao hơn trong Timeline.'
        : 'Slightly reduce object scale or raise its Y position in Timeline.',
    });
  }

  const dedupedFixes = [...new Set(autoFixes)].slice(0, 12);
  return {
    autoFixes: dedupedFixes,
    warnings,
    qualityScore: clamp(Math.round(score), 40, 100),
  };
}

export function scoreDirectorWarnings(
  baseScore: number,
  warnings: readonly DirectorWarning[],
): number {
  let score = baseScore;
  for (const w of warnings) {
    if (w.level === 'CRITICAL') score -= 35;
    else if (w.level === 'HIGH') score -= 18;
    else if (w.level === 'MEDIUM') score -= 10;
    else score -= 4;
  }
  return clamp(Math.round(score), 25, 100);
}

export function filterActiveAssetWarnings(
  warnings: readonly DirectorWarning[] | undefined,
  requests: readonly AssetRequest[],
  matches: readonly ({ id: number; name: string } | null)[],
): DirectorWarning[] {
  if (!warnings?.length) return [];
  const hasAnyMatchedFg = requests.some(
    (r, idx) => r.kind === 'visual' && r.role !== 'background' && Boolean(matches[idx]),
  );
  return warnings.filter((w) => {
    if (w.code === 'EMPTY_VISUAL_SCENE') return !hasAnyMatchedFg;
    if (w.code === 'MISSING_ESSENTIAL_ASSET') {
      return w.slot !== undefined && w.slot < requests.length && !matches[w.slot];
    }
    if (w.slot !== undefined && w.slot >= requests.length) return false;
    return true;
  });
}

export function mergeDirectorReports(
  base: Partial<SceneDirectorReport> | undefined,
  extra: Partial<SceneDirectorReport>,
  options?: { replaceWarnings?: boolean },
): SceneDirectorReport {
  const warningsMap = new Map<string, DirectorWarning>();
  const sourceWarnings = options?.replaceWarnings
    ? (extra.warnings ?? [])
    : [...(base?.warnings ?? []), ...(extra.warnings ?? [])];
  for (const w of sourceWarnings) {
    warningsMap.set(`${w.code}:${w.slot ?? ''}`, w);
  }
  const mergedWarnings = [...warningsMap.values()].slice(0, 20);
  const autoFixes = [...new Set([...(base?.autoFixes ?? []), ...(extra.autoFixes ?? [])])].slice(
    0,
    24,
  );
  const prunedAssets = [...(base?.prunedAssets ?? []), ...(extra.prunedAssets ?? [])].slice(0, 16);
  const rawScore = extra.qualityScore ?? base?.qualityScore ?? 100;
  return {
    warnings: mergedWarnings,
    prunedAssets,
    autoFixes,
    qualityScore: scoreDirectorWarnings(rawScore, mergedWarnings),
  };
}
