export const TRUST_LOGOS = ["NextAuth", "Stripe", "Prisma", "Next.js", "OpenAI", "PostgreSQL"] as const;

export const HIGHLIGHTS = [
  "14-day free trial on Starter",
  "No credit card required",
  "Setup in under 10 minutes",
  "HIPAA-ready architecture",
] as const;

export const MARKETING_NAV = [
  { label: "Features", href: "/#features" },
  { label: "Solo vs Enterprise", href: "/#modes" },
  { label: "Pricing", href: "/#pricing" },
  { label: "Platform", href: "/#platform" },
] as const;

/**
 * Solo vs Enterprise mode comparison (marketing homepage #modes section).
 * Accent colors deliberately mirror each clinic type's default in-app accent
 * (src/lib/ui-theme/accent-color.ts: solo -> amber, practice -> azure), so a
 * visitor who signs up sees the same color language they saw on this page.
 */
export const MODE_COMPARISON = [
  {
    mode: "solo" as const,
    title: "Solo Mode",
    tagline: "For independent dentists running their own chair.",
    accentClass: "bg-amber-500/10 text-amber-400 ring-1 ring-amber-500/20",
    points: [
      "One streamlined action hub — book, treat, and bill from a single screen",
      "AI chairside assistant drafts clinical notes as you work",
      "Zero per-seat admin overhead — set up in minutes",
    ],
  },
  {
    mode: "enterprise" as const,
    title: "Enterprise Mode",
    tagline: "For multi-chair practices and growing DSOs.",
    accentClass: "bg-sky-500/10 text-sky-400 ring-1 ring-sky-500/20",
    points: [
      "Live chair board across every operatory, in real time",
      "Role-based dashboards for admins, clinicians, and front desk",
      "Multi-location groups, RBAC, and consolidated reporting",
    ],
  },
] as const;
