/** 随机背景配色：每次进入页面换一套，风格保持一致（柔和、不喧宾夺主） */

const PALETTES = [
  // 靛蓝 + 粉 + 薄荷
  { c1: '#a5b4fc', c2: '#fbcfe8', c3: '#a7f3d0', bg1: '#eef2ff', bg2: '#faf5ff', bg3: '#ecfeff',
    g1: 'rgba(129,140,248,0.35)', g2: 'rgba(244,114,182,0.28)', g3: 'rgba(52,211,153,0.28)' },
  // 天蓝 + 桃 + 薰衣草
  { c1: '#93c5fd', c2: '#fed7aa', c3: '#ddd6fe', bg1: '#eff6ff', bg2: '#fff7ed', bg3: '#f5f3ff',
    g1: 'rgba(96,165,250,0.33)', g2: 'rgba(251,146,60,0.25)', g3: 'rgba(167,139,250,0.28)' },
  // 玫瑰 + 青 + 柠檬
  { c1: '#fda4af', c2: '#a5f3fc', c3: '#fef08a', bg1: '#fff1f2', bg2: '#ecfeff', bg3: '#fefce8',
    g1: 'rgba(251,113,133,0.28)', g2: 'rgba(34,211,238,0.25)', g3: 'rgba(250,204,21,0.25)' },
  // 紫罗兰 + 湖蓝 + 珊瑚
  { c1: '#c4b5fd', c2: '#7dd3fc', c3: '#fda4af', bg1: '#f5f3ff', bg2: '#f0f9ff', bg3: '#fff1f2',
    g1: 'rgba(167,139,250,0.32)', g2: 'rgba(56,189,248,0.26)', g3: 'rgba(251,113,133,0.24)' },
  // 青柠 + 杏 + 淡紫
  { c1: '#bef264', c2: '#fdba74', c3: '#e9d5ff', bg1: '#f7fee7', bg2: '#fff7ed', bg3: '#faf5ff',
    g1: 'rgba(163,230,53,0.28)', g2: 'rgba(251,146,60,0.24)', g3: 'rgba(216,180,254,0.28)' },
  // 深海 + 樱 + 雾灰蓝
  { c1: '#67e8f9', c2: '#fbcfe8', c3: '#cbd5e1', bg1: '#ecfeff', bg2: '#fdf2f8', bg3: '#f1f5f9',
    g1: 'rgba(34,211,238,0.28)', g2: 'rgba(244,114,182,0.26)', g3: 'rgba(148,163,184,0.25)' },
  // 落日 + 薰衣草 + 薄荷
  { c1: '#fca5a5', c2: '#c4b5fd', c3: '#6ee7b7', bg1: '#fef2f2', bg2: '#f5f3ff', bg3: '#ecfdf5',
    g1: 'rgba(248,113,113,0.26)', g2: 'rgba(167,139,250,0.28)', g3: 'rgba(52,211,153,0.26)' },
  // 蜜桃 + 天青 + 淡黄
  { c1: '#fdba74', c2: '#7dd3fc', c3: '#fde68a', bg1: '#fff7ed', bg2: '#f0f9ff', bg3: '#fefce8',
    g1: 'rgba(251,146,60,0.26)', g2: 'rgba(56,189,248,0.26)', g3: 'rgba(253,224,71,0.24)' },
]

const KEY = 'bg_palette_idx'

export function applyRandomPalette() {
  let idx
  try {
    // 尽量不和上次重复
    const last = Number(sessionStorage.getItem(KEY) ?? -1)
    do {
      idx = Math.floor(Math.random() * PALETTES.length)
    } while (PALETTES.length > 1 && idx === last)
    sessionStorage.setItem(KEY, String(idx))
  } catch {
    idx = Math.floor(Math.random() * PALETTES.length)
  }

  const p = PALETTES[idx]
  const root = document.documentElement
  Object.entries(p).forEach(([k, v]) => root.style.setProperty(`--${k}`, v))
  return idx
}
