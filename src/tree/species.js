// 樹種參數：從 Godot 版的 3D 長大模型（tools/depth_sketch/native3d.gd 的 SPEC_BASE、_spec）搬過來。
// 顏色是螢幕上看到的顏色（sRGB），畫的時候才換成線性。
const WOOD = [0.43, 0.35, 0.30];
const MOTHER_LEAF = [[0.30, 0.52, 0.22], [0.36, 0.60, 0.26], [0.26, 0.46, 0.21], [0.45, 0.66, 0.29], [0.21, 0.40, 0.22], [0.52, 0.70, 0.30]];
const MOTHER_WARM = [[0.62, 0.44, 0.20], [0.72, 0.50, 0.22], [0.55, 0.36, 0.18]];

const BASE = {
  trunk_len: 3.8, trunk_r: 0.68, splits: [4, 3, 3, 3], spread: 0.78, up: 0.12, droop: 0.0, ratio: 0.84, rtaper: 0.62,
  tip_twigs: 8, tip_leaves: 7, node_twigs: 4, node_leaves: 6, reach: 1.15, node_reach: 0.85,
  leaf_len: 0.42, leaf_w: 0.5, palette: MOTHER_LEAF, warm: MOTHER_WARM, warm_p: 0.07,
  flower_p: 0.0, flower_col: [0.95, 0.75, 0.80], crown_y: 8.0, wood: WOOD,
};

const OVERRIDES = {
  camphor: {},
  cherry: {
    trunk_len: 4.4, trunk_r: 0.55, spread: 0.95, up: 0.1, ratio: 0.82, crown_y: 8.4, leaf_len: 0.32,
    palette: [[0.34, 0.54, 0.26], [0.42, 0.62, 0.30]], warm_p: 0.0, flower_p: 0.72, flower_col: [0.96, 0.72, 0.80],
    tip_twigs: 10, tip_leaves: 9, node_twigs: 5, node_leaves: 8, wood: [0.30, 0.22, 0.20],
  },
  koelreuteria: {
    trunk_len: 3.4, trunk_r: 0.55, spread: 0.85, up: 0.1, leaf_len: 0.62,
    palette: [[0.55, 0.70, 0.28], [0.65, 0.78, 0.30], [0.48, 0.64, 0.26]], warm_p: 0.0,
    flower_p: 0.22, flower_col: [0.97, 0.80, 0.22], wood: [0.42, 0.34, 0.30],
  },
  maple: {
    trunk_len: 3.4, trunk_r: 0.6, spread: 0.75, up: 0.2, leaf_len: 0.46, leaf_w: 0.95,
    palette: [[0.78, 0.30, 0.14], [0.86, 0.45, 0.16], [0.70, 0.22, 0.12], [0.90, 0.58, 0.20]], warm_p: 0.0, wood: [0.40, 0.33, 0.29],
  },
  oak: {
    trunk_len: 4.2, trunk_r: 0.95, splits: [3, 3, 3, 3], spread: 0.88, up: 0.12, ratio: 0.86, crown_y: 9.2, reach: 1.25,
    tip_twigs: 9, tip_leaves: 9, node_twigs: 5, node_leaves: 7, leaf_len: 0.40, leaf_w: 0.75,
    palette: [[0.20, 0.40, 0.18], [0.26, 0.48, 0.20], [0.17, 0.34, 0.16], [0.32, 0.52, 0.22]], warm_p: 0.03, wood: [0.36, 0.30, 0.26],
  },
  citrus: {
    trunk_len: 4.3, trunk_r: 0.5, spread: 0.85, up: 0.12, ratio: 0.8, crown_y: 7.8, leaf_len: 0.30, leaf_w: 0.6,
    palette: [[0.16, 0.36, 0.20], [0.20, 0.42, 0.22], [0.13, 0.30, 0.18]], warm_p: 0.0,
    flower_p: 0.06, flower_col: [0.97, 0.62, 0.14], tip_twigs: 9, tip_leaves: 8, wood: [0.40, 0.32, 0.26],
  },
};

// 種樹選單的順序。名字不寫在這裡：各語言的寫法在 src/i18n/locales/ 的 species.<id>
export const SPECIES = [
  { id: 'camphor' },
  { id: 'cherry' },
  { id: 'koelreuteria' },
  { id: 'maple' },
  { id: 'oak' },
  { id: 'citrus' },
];
export function spec(id) { return { ...BASE, ...(OVERRIDES[id] ?? {}) }; }

// 年齡 0..1 對到的成長期（Godot 版 grow3d.gd 的 ORDER／STAGE_AT）；年齡 ≈ 年數 ÷ 60
// 這裡是代號，畫面上的名字在 locales 的 stage.<代號>：種子、芽、苗、幼樹、小樹、成樹、母樹
export const STAGES = ['seed', 'sprout', 'seedling', 'sapling', 'young', 'mature', 'mother'];
export const STAGE_AT = [0.0, 0.02, 0.05, 0.15, 0.33, 0.6, 0.9];
export function stageOf(a) { let s = STAGES[0]; for (let i = 0; i < STAGES.length; i++) if (a >= STAGE_AT[i]) s = STAGES[i]; return s; }
