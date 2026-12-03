// 作品集数据（双语）。5 大板块 → 点击展开作品详情。
// 纯数据驱动：增删板块 / 作品只改本文件，Works.jsx 仅负责渲染。
//
// 板块字段：
//   id        唯一标识（用于 framer layoutId 共享元素动画）
//   no        编号 '01'…'05'
//   title     板块标题
//   tagline   索引行右侧一句话
//   items[]   扁平作品列表：{ name, meta?, tags?, link? }
//             点击 item 弹出全屏详情，可补充可选媒体/文案字段：
//             { image?, video?, year?, desc? }（缺省时媒体用占位、简介回退 meta/标签）
//   groups[]  分组作品（与 items 二选一）：{ heading, items: string[] }
//   awards[]  奖项 chip（可选）
//   footer    底部技术/备注一行（可选）

export interface WorkListItem {
  name: string
  meta?: string
  tags?: string[]
  link?: string
  slug?: string
}

export interface WorkGroup {
  heading: string
  items: string[]
}

export interface WorkSection {
  id: string
  no: string
  title: string
  tagline: string
  items?: WorkListItem[]
  groups?: WorkGroup[]
  awards?: string[]
  footer?: string
}

export interface WorksLang {
  title: string
  closeLabel: string
  openLabel: string
  hint: string
  awardsLabel: string
  visitLabel: string
  detailPlaceholder: string
  phImageLabel: string
  phButtonLabel: string
  countLabel: (n: number) => string
  sections: WorkSection[]
}

const WORKS_EN: WorksLang = {
  title: 'Works',
  closeLabel: 'Back',
  openLabel: 'Explore',
  hint: 'Keep scrolling',
  awardsLabel: 'Highlights',
  visitLabel: 'Open live demo',
  detailPlaceholder: 'Case study coming soon.',
  phImageLabel: 'Screenshot',
  phButtonLabel: 'Live demo',
  countLabel: (n) => `${n} projects`,
  sections: [
    {
      id: 'ai',
      no: '01',
      title: 'AI Agents',
      tagline: 'Built at Mesa School of Business',
      items: [
        {
          name: 'Sprinto Outbound Autopilot',
          meta: 'Outbound agent',
          tags: ['Gemini', 'Hunter.io', 'Resend', 'Python'],
          link: 'https://sprinto-outbound-autopilot.vercel.app',
        },
        {
          name: 'Pipeline Intel',
          meta: 'VC-signal pipeline',
          tags: ['Next.js', 'Supabase', 'Firecrawl'],
          link: 'https://vikram-b2b-saas-logistics.vercel.app',
        },
        {
          name: 'Basil & Brass · Headcount',
          meta: 'RSVP agent',
          tags: ['Next.js', 'Email agent'],
          link: 'https://basil-brass-rsvp-ecru.vercel.app',
        },
        { name: 'Aangan · Voice AI Agent', meta: 'Voice agent', tags: ['Voice AI'] },
      ],
      footer: 'LLMs · Agents · Automation',
    },
    {
      id: 'ops',
      no: '02',
      title: 'Operations',
      tagline: '₹7L → ₹26L monthly revenue',
      items: [
        { name: 'ApClub automation', meta: '₹7L → ₹26L / mo' },
        { name: 'Trainer allocation', meta: '50+ trainers' },
        { name: 'New fitness programs', meta: '₹20L ARR' },
        { name: 'Procurement review', meta: '−10% cost' },
      ],
      awards: ['₹7L → ₹26L', '−10% procurement'],
    },
    {
      id: 'finance',
      no: '03',
      title: 'Finance',
      tagline: 'ACCA · Financial modeling',
      items: [
        { name: 'Hero MotoCorp DCF', meta: 'Valuation' },
        { name: 'ACCA', meta: '9 / 13 papers' },
        { name: 'Financial Modeling', meta: 'NSDC' },
      ],
    },
    {
      id: 'research',
      no: '04',
      title: 'Research & Off the Clock',
      tagline: 'Two published papers · Basketball · Guitar · F1',
      items: [
        { name: 'Importance of Mental Health', meta: 'IJISRT' },
        { name: 'E-waste Management in India', meta: 'JETIR' },
        { name: 'Basketball · Guitar · F1', meta: 'Off the clock' },
      ],
    },
  ],
}

export const WORKS: Record<'zh' | 'en', WorksLang> = { en: WORKS_EN, zh: WORKS_EN }

// Section cover images (full-height, left of each gallery card). Put them in public/works/covers/.
// Missing images fall back to a big-number gradient placeholder.
export const SECTION_COVERS: Record<string, string> = {
  ai: `${import.meta.env.BASE_URL}works/covers/ai.jpg`,
  ops: `${import.meta.env.BASE_URL}works/covers/ops.jpg`,
  finance: `${import.meta.env.BASE_URL}works/covers/finance.jpg`,
  research: `${import.meta.env.BASE_URL}works/covers/research.jpg`,
}

// 统计一个板块的作品数（items 或 groups 求和），用于索引行 hover 显示
export function sectionCount(section: WorkSection): number {
  if (section.items) return section.items.length
  if (section.groups) return section.groups.reduce((n, g) => n + g.items.length, 0)
  return 0
}
