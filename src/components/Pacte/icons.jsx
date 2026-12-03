// Icônes de l'onglet Pacte (Lucide, comme le reste de l'appli)
import {
  Anchor,
  CandyOff,
  CigaretteOff,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Crown,
  Droplets,
  Footprints,
  Gem,
  GlassWater,
  Infinity as InfinityIcon,
  MailOpen,
  Medal,
  MonitorOff,
  Moon,
  MoonStar,
  Mountain,
  PartyPopper,
  RotateCcw,
  Salad,
  ScrollText,
  Shield,
  ShieldCheck,
  Signature,
  Sparkle,
  Sparkles,
  Stamp,
  Star,
  Sun,
  Sunrise,
  Trophy,
  Waves,
  Wind,
  WineOff,
} from 'lucide-react';

const PILLAR_ICONS = {
  alcohol: WineOff,
  food: Salad,
  move: Footprints,
  sleep: MoonStar,
  water: Droplets,
  screens: MonitorOff,
  mind: Wind,
  sugar: CandyOff,
  smoke: CigaretteOff,
  custom: Sparkle,
};

export function PillarIcon({ preset, size = 18, ...props }) {
  const Icon = PILLAR_ICONS[preset] ?? Sparkle;
  return <Icon size={size} strokeWidth={2} aria-hidden="true" {...props} />;
}

const MOOD_ICONS = { 1: CloudLightning, 2: CloudRain, 3: Cloud, 4: CloudSun, 5: Sun };

export function MoodIcon({ value, size = 22, ...props }) {
  const Icon = MOOD_ICONS[value] ?? Cloud;
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" {...props} />;
}

const TROPHY_ICONS = {
  signed: Signature,
  first_seal: Stamp,
  clean_3: Sunrise,
  clean_7: Shield,
  clean_14: ShieldCheck,
  clean_30: Gem,
  clean_60: Moon,
  clean_100: Crown,
  clean_365: Mountain,
  perfect_week: Sun,
  perfect_10: Star,
  perfect_30: Sparkles,
  perfect_100: Trophy,
  month_20: Medal,
  wave_1: Waves,
  wave_10: Anchor,
  party_1: PartyPopper,
  party_5: GlassWater,
  plan_5: ScrollText,
  kintsugi: Sparkle,
  comeback: RotateCcw,
  meals_7: Salad,
  ritual_7: MoonStar,
  never_twice_30: InfinityIcon,
  capsule: MailOpen,
};

export function TrophyIcon({ id, size = 18, ...props }) {
  const Icon = TROPHY_ICONS[id] ?? Medal;
  return <Icon size={size} strokeWidth={1.9} aria-hidden="true" {...props} />;
}
