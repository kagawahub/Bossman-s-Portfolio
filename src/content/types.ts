import type { IconName } from '@components/Icon.astro';

export interface NavItem {
  label: string;
  href: string;
}

export interface SiteValue {
  title: string;
  description: string;
  icon: IconName;
  pillar?: string;
}

export interface FunFact {
  label: string;
  value: string;
  featured?: boolean;
  icon?: IconName;
  isPlaceholder?: boolean;
}

export interface SiteData {
  name: string;
  shortName: string;
  role: string;
  oneLinePitch: string;
  heroSummary: string;
  location: string;
  availability: string;
  availabilityShort: string;
  bio: string[];
  values: SiteValue[];
  funFacts: FunFact[];
  contact: {
    email: string;
    phone: string;
    phoneHref: string;
    linkedin: string;
    github: string;
    supabaseUrl: string;
    supabasePublishableKey: string;
    supabaseTable: string;
    supabaseVisitsTable?: string;
    supabaseTestimonialsTable?: string;
    responseNote: string;
  };
  seo: {
    title: string;
    description: string;
    ogImage: string;
  };
  nav: NavItem[];
}

export interface SkillDetail {
  skill: string;
  usage: string;
}

export interface SkillGroup {
  slug: string;
  category: string;
  icon: IconName;
  summary: string;
  overview: string;
  items: string[];
  details: SkillDetail[];
}

export interface ExperienceItem {
  slug: string;
  role: string;
  organization: string;
  location: string;
  period: string;
  type: string;
  icon: IconName;
  current?: boolean;
  impact: string;
  overview: string;
  highlights: string[];
  tools: string[];
}

export interface EducationItem {
  qualification: string;
  institution: string;
  period: string;
  note?: string;
}

export interface TestimonialItem {
  quote: string;
  name: string;
  role: string;
  organization: string;
  isPlaceholder?: boolean;
}

export interface ProjectMetric {
  label: string;
  value: string;
  isPlaceholder?: boolean;
}

export interface ProjectGalleryItem {
  title: string;
  caption: string;
  aspect: 'wide' | 'standard';
  isPlaceholder?: boolean;
  image?: string;
  alt?: string;
}

export interface ProjectItem {
  slug: string;
  title: string;
  category: string;
  year: string;
  organization: string;
  summary: string;
  tags: string[];
  role: string;
  problem: string;
  process: string[];
  outcome: string;
  metrics: ProjectMetric[];
  liveUrl?: string;
  repoUrl?: string;
  coverImage?: string;
  coverAlt?: string;
  visualTheme: 'analytics' | 'voting' | 'web';
  hasPlaceholderMedia: boolean;
  placeholderNote: string;
  gallery: ProjectGalleryItem[];
}
