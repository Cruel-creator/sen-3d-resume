// Career content for Chirag GP. Each stop sits at a point on the lap (t in 0..1).

export interface Agent {
  name: string
  /** Short label painted on the pit-garage door. */
  door: string
  what: string
  link?: string
  logo?: string
}

export interface Stop {
  id: string
  t: number
  corner: string
  /** Monaco corner the stop is pinned to (see monaco/stops.tsx); t is the fallback. */
  place: string
  title: string
  sub: string
  stat: string
  accent: string
  points: string[]
  agents?: Agent[]
}

export const PALETTE = {
  bamboo: '#8fd46f',
  bambooDeep: '#5fb24a',
  lavender: '#a99bf2',
  lavenderSoft: '#cfc6fa',
  mint: '#3ccf9a',
  tile: '#eceff3',
  ink: '#111318',
  asphalt: '#3a3d46',
  skin: '#c98e6b',
  hair: '#2b1d14',
  denim: '#a9c4dd',
}

export const STOPS: Stop[] = [
  {
    id: 'jain',
    t: 0.1,
    corner: 'T1',
    place: 'Sainte Dévote',
    title: 'Jain University',
    sub: 'BBA, Finance & Accounting · 2021–2024 · Bengaluru',
    stat: 'BBA DONE',
    accent: '#f2b632',
    points: [
      'Published research on mental-health stigma (IJISRT) and e-waste policy in India (JETIR)',
      'Built a full DCF valuation of Hero MotoCorp',
    ],
  },
  {
    id: 'apclub',
    t: 0.5,
    corner: 'T2',
    place: 'Portier', // halfway round: Casino sat too soon after T1
    title: 'ApClub',
    sub: 'Operations Executive · Mar 2025–now · Bengaluru',
    stat: '₹7L → ₹26L / MONTH',
    accent: '#3ccf9a',
    points: [
      'Automation and workload redesign helped lift monthly revenue from ₹7L to ₹26L',
      'Ran trainer allocation for 50+ trainers and 350+ clients',
      'Shaped Mental Health and General Fitness programs worth up to ₹20L in projected ARR',
    ],
  },
  {
    id: 'mesa',
    t: 0.79,
    corner: 'PIT',
    place: 'La Rascasse',
    title: 'Mesa School of Business',
    sub: 'PGP Cohort IV · Batch 2027 · the AI pit garage',
    stat: 'AI PIT GARAGE',
    accent: '#a99bf2',
    points: ['Learning to build with AI by shipping real agents, not slides'],
    agents: [
      {
        name: 'Sprinto Outbound Autopilot',
        door: 'SPRINTO',
        what: 'Domains in, qualified and personalised outreach out',
        link: 'https://sprinto-outbound-autopilot.vercel.app',
        logo: `${import.meta.env.BASE_URL}logos/sprinto-outbound.svg`,
      },
      {
        name: 'Pipeline Intel',
        door: 'PIPELINE',
        what: 'My mid-term build: tells a Seed-stage founder which VCs to contact this week, and why',
        link: 'https://vikram-b2b-saas-logistics.vercel.app',
        logo: `${import.meta.env.BASE_URL}logos/pipeline-intel.svg`,
      },
      {
        name: 'Basil & Brass · Headcount',
        door: 'RSVP',
        what: 'RSVP agent: invites, chases, reads replies, enforces capacity',
        link: 'https://basil-brass-rsvp-ecru.vercel.app',
        logo: `${import.meta.env.BASE_URL}logos/basil-brass.svg`,
      },
      {
        name: 'Aangan · Voice AI Agent',
        door: 'VOICE',
        what: 'AI receptionist that talks in English or Hindi, checks fit and books a consultation',
        link: 'https://aangan-voice-agent-zeta.vercel.app',
        logo: `${import.meta.env.BASE_URL}logos/aangan.svg`,
      },
      {
        name: 'All In Capital · Triage',
        door: 'TRIAGE',
        what: 'Sorts inbound founder applications so the partners read the best ones first',
        link: 'https://all-in-capital-triage-orcin.vercel.app',
        logo: `${import.meta.env.BASE_URL}logos/all-in-capital.svg`,
      },
    ],
  },
]

// Live products outside the pit garage, offered with the agents on the podium.
export const PRODUCTS: Agent[] = [
  {
    name: 'Metro Kinaaraa',
    door: 'METRO',
    what: 'Interactive preview of the Metro Kinaaraa building',
    link: 'https://metro-kinaaraa-preview.vercel.app',
    logo: `${import.meta.env.BASE_URL}logos/metro-kinaaraa.svg`,
  },
  {
    name: 'Cashout',
    door: 'CASHOUT',
    what: 'Settles a poker table in the fewest payments',
    link: 'https://chip-ledger-one.vercel.app',
    logo: `${import.meta.env.BASE_URL}logos/cashout.svg`,
  },
]

export interface RadioQA {
  q: string
  a: string
}

// "Ask Chirag" team radio. Answers stay strictly within the CV.
export const RADIO: RadioQA[] = [
  {
    q: 'Who are you, in one line?',
    a: "An operator who learned business from the numbers up and now builds with AI. Finance degree, ACCA in progress, ops experience, and now a PGP at Mesa School of Business.",
  },
  {
    q: 'What did you automate at ApClub?',
    a: 'I led automation and workload-optimisation work and streamlined trainer allocation across 50+ trainers and 350+ clients. Monthly revenue went from ₹7L to ₹26L over that period.',
  },
  {
    q: 'What have you built with AI?',
    a: 'At Mesa I ship agents: an outbound autopilot for Sprinto, Pipeline Intel (my mid-term build) for a Seed-stage logistics founder, an RSVP agent for events, a bilingual voice receptionist and a deal-flow triage tool for a fund. Drive into the pit garage to open the live demos.',
  },
  {
    q: 'Why AI?',
    a: "Because I've seen what automation does to an operations business. At ApClub it changed how much we could run with the same team. I want to build those systems, not just use them.",
  },
  {
    q: 'What about finance?',
    a: 'BBA in Finance & Accounting, 9 of 13 ACCA papers, a full DCF of Hero MotoCorp, and a 10% procurement saving at Vandana Plywood.',
  },
  {
    q: 'Off the track?',
    a: 'Basketball, guitar and Formula 1. Hence the car.',
  },
]
