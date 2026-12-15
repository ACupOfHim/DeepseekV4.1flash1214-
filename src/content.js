/* LUMEN° — editorial content, four forms and the copy that holds the concept
 * together. The whole experience is an "optical darkroom": light is a material,
 * the pointer is a lens, holding is exposure, releasing develops the image. */

export const MODE_ORDER = ['silk', 'orbit', 'ripple', 'prism'];

export const DEFAULT_PARAMS = { energy: 100, density: 100, trail: 60 };

export const MODES = {
  silk: {
    id: 'silk',
    index: '01',
    name: '流光',
    en: 'SILK',
    tagline: '光被风梳开的样子。',
    description: '丝线般的光穿过无形的风场，在光标周围卷起涡流。按住，把风收进掌心；松开，整片光被甩开。',
    hint: '移动光标，拨动光场 · 按住，让光停在这一刻',
    tags: ['流场', '光标涡流', '按住曝光'],
    enTags: ['FLOW FIELD', 'CURSOR VORTEX', 'HOLD TO EXPOSE'],
    seed: 417,
    palette: 'dusk',
  },
  orbit: {
    id: 'orbit',
    index: '02',
    name: '星图',
    en: 'ORBIT',
    tagline: '每一粒尘埃，都在寻找自己的引力。',
    description: '星尘沿轨道缓慢旋转，光标改变引力。按住，把星尘收成一团光核；松开，点燃一粒新星。',
    hint: '移动光标，牵引星尘 · 按住，让光停在这一刻',
    tags: ['轨道', '引力井', '超新星'],
    enTags: ['ORBITAL', 'GRAVITY WELL', 'SUPERNOVA'],
    seed: 286,
    palette: 'abyss',
  },
  ripple: {
    id: 'ripple',
    index: '03',
    name: '涟漪',
    en: 'RIPPLE',
    tagline: '一次触碰，会抵达多远？',
    description: '光点铺成一片静水，每次移动都会推开波纹。按住，把波纹叠成一枚脉冲；松开，投下一枚石子。',
    hint: '移动光标，推开波纹 · 按住，让光停在这一刻',
    tags: ['干涉', '触碰成波', '叠波成脉冲'],
    enTags: ['INTERFERENCE', 'TOUCH AS WAVE', 'PULSE ON RELEASE'],
    seed: 731,
    palette: 'aurora',
  },
  prism: {
    id: 'prism',
    index: '04',
    name: '棱镜',
    en: 'PRISM',
    tagline: '把一束白，拆成千万种可能。',
    description: '切面沿对称轴旋转，光被反复折射与复制。按住，展开光谱；松开，让一束光碎裂成星。',
    hint: '移动光标，拨动棱镜 · 按住，让光停在这一刻',
    tags: ['对称', '指针折射', '光谱展开'],
    enTags: ['KALEIDOSCOPE', 'POINTER REFRACTION', 'SPECTRUM ON HOLD'],
    seed: 101,
    palette: 'blush',
  },
};

export const FORMS_COPY = {
  silk: {
    plate: '印样 No. 01',
    poem: '光被风梳开的样子。',
    note: '丝线穿过无形的风场，在光标周围卷起涡流。按住，让风停在一处；松开，整片光被甩开。',
    stats: ['流场', '光标涡流', '按住曝光'],
  },
  orbit: {
    plate: '印样 No. 02',
    poem: '每一粒尘埃，都在寻找自己的引力。',
    note: '星尘沿轨道缓慢旋转。按住，把引力收进掌心；松开，让一颗新星在指尖炸开。',
    stats: ['轨道', '引力井', '超新星'],
  },
  ripple: {
    plate: '印样 No. 03',
    poem: '一次触碰，会抵达多远？',
    note: '光点铺成一片静水。移动、按住、松开——每一次触碰都会推开波纹，相遇、叠加，然后平息。',
    stats: ['干涉', '触碰成波', '叠波成脉冲'],
  },
  prism: {
    plate: '印样 No. 04',
    poem: '把一束白，拆成千万种可能。',
    note: '切面沿对称轴旋转。指针拨动棱镜，按住展开光谱，松开让一束光碎裂成星。',
    stats: ['对称', '指针折射', '光谱展开'],
  },
};

export const SHORTCUTS = [
  { keys: ['Space'], label: '暂停 / 继续生成', group: '光场' },
  { keys: ['1', '2', '3', '4'], label: '切换四种形态', group: '光场' },
  { keys: ['P'], label: '切换光谱', group: '光场' },
  { keys: ['R'], label: '换一颗种子', group: '光场' },
  { keys: ['I'], label: '进入 / 退出沉浸', group: '光场' },
  { keys: ['S'], label: '收下这张光', group: '暗房' },
  { keys: ['E'], label: '冲洗 2× 版画', group: '暗房' },
  { keys: ['G'], label: '打开暗房', group: '暗房' },
  { keys: ['M'], label: '开启 / 关闭环境音', group: '声音' },
  { keys: ['⌘K', 'Ctrl K'], label: '打开命令面板', group: '导航' },
  { keys: ['?'], label: '查看快捷键', group: '导航' },
  { keys: ['Esc'], label: '关闭弹层 / 退出沉浸', group: '导航' },
];

export const NOTES = [
  {
    index: '01',
    en: 'THE SEED',
    title: '种子',
    body: '同一个种子，永远长成同一张照片；换一个数字，就是另一个宇宙。所有的偶然，都从一行确定性的随机数开始。',
  },
  {
    index: '02',
    en: 'THE EXPOSURE',
    title: '曝光',
    body: '光标是透镜，按住是曝光。你停得越久，光收得越紧；松手的一刻，它才真正显影。没有两次曝光完全相同。',
  },
  {
    index: '03',
    en: 'THE CRAFT',
    title: '建造',
    body: '没有框架、图片素材与外部依赖。原生 Canvas 2D、Web Audio、CSS 与现代 JavaScript，被收进一个可以离线打开的文件。字体、光与声音，全部就地发生。',
  },
];

export const STATS = [
  { value: '04', label: '种生成形态', en: 'FORMS' },
  { value: '05', label: '套手调光谱', en: 'SPECTRA' },
  { value: '00', label: '个外部依赖', en: 'DEPENDENCIES' },
  { value: '01', label: '个离线文件', en: 'SINGLE FILE' },
];

export const TOASTS = {
  saved: (no) => `已收进暗房 · No. ${no}`,
  savedFull: '暗房已满（12 张）· 请先取出一张',
  exportDone: '已冲洗 · 2× 版画开始下载',
  exportFail: '冲洗失败 · 请再试一次',
  copyLink: '已复制这张光的链接',
  copyFail: '复制失败 · 请手动复制地址',
  soundOn: '环境音已开启 · 按住可听见曝光',
  soundOff: '环境音已关闭',
  paused: '已暂停生成 · 按空格继续',
  playing: '继续生成',
  reduced: '已遵循「减少动态效果」设置 · 按空格播放',
  random: (no) => `新种子 · No. ${no}`,
  unsupportedSound: '当前浏览器不支持环境音',
};
