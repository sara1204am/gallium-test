// Icon — maps the prototype's curated icon names (portal/icons.jsx) onto
// `lucide-react` glyphs. 24×24 viewBox, stroke 2, round caps/joins,
// `currentColor` (spec §3.5). Missing names fall back to the `HelpCircle`
// glyph so we never ship a broken icon.
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  Book,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  Clock,
  Copy,
  DollarSign,
  Download,
  Edit,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileText,
  Filter,
  Fingerprint,
  Flame,
  Folder,
  Globe,
  GraduationCap,
  Grid3x3,
  Heart,
  HelpCircle,
  Home,
  Image as ImageIcon,
  Inbox,
  Info,
  Key,
  Link as LinkIcon,
  List,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Menu as MenuIcon,
  MessageCircle,
  Monitor,
  Moon,
  MoreVertical,
  Paperclip,
  Phone,
  Pin,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings,
  Shield,
  Smartphone,
  Sparkles,
  Star,
  Sun,
  Target,
  Ticket,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  User,
  Users,
  Video,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/** Prototype icon name → lucide-react component. */
const ICON_MAP: Record<string, LucideIcon> = {
  home: Home,
  user: User,
  users: Users,
  file: File,
  fileText: FileText,
  folder: Folder,
  book: Book,
  calendar: Calendar,
  award: Award,
  help: HelpCircle,
  settings: Settings,
  bell: Bell,
  search: Search,
  plus: Plus,
  chevDown: ChevronDown,
  chevRight: ChevronRight,
  chevLeft: ChevronLeft,
  check: Check,
  checkCircle: CheckCircle2,
  x: X,
  upload: Upload,
  download: Download,
  star: Star,
  message: MessageCircle,
  sparkles: Sparkles,
  sun: Sun,
  moon: Moon,
  monitor: Monitor,
  globe: Globe,
  logout: LogOut,
  lock: Lock,
  mail: Mail,
  eye: Eye,
  eyeOff: EyeOff,
  alertTri: AlertTriangle,
  alertCircle: AlertCircle,
  info: Info,
  clock: Clock,
  trash: Trash2,
  edit: Edit,
  more: MoreVertical,
  arrowLeft: ArrowLeft,
  arrowRight: ArrowRight,
  paperclip: Paperclip,
  send: Send,
  thumbsUp: ThumbsUp,
  thumbsDown: ThumbsDown,
  filter: Filter,
  grid: Grid3x3,
  listIcon: List,
  external: ExternalLink,
  shield: Shield,
  phone: Phone,
  mapPin: MapPin,
  briefcase: Briefcase,
  gradCap: GraduationCap,
  camera: Camera,
  refresh: RefreshCw,
  key: Key,
  smartphone: Smartphone,
  image: ImageIcon,
  link: LinkIcon,
  video: Video,
  menu: MenuIcon,
  copy: Copy,
  zap: Zap,
  flame: Flame,
  target: Target,
  inbox: Inbox,
  doc: FileText,
  ticket: Ticket,
  fingerprint: Fingerprint,
  dollar: DollarSign,
  graduation: GraduationCap,
  chevronsLeft: ChevronsLeft,
  save: Save,
  loader: Loader2,
  building: Building2,
  heart: Heart,
  pin: Pin,
};

/** Stable union of every supported icon name. */
export type IconName = keyof typeof ICON_MAP;

export interface IconProps {
  /** Prototype icon name. Unknown names fall back to the `help` glyph. */
  name: string;
  size?: number;
  color?: string;
  /** SVG stroke width (spec default 2). */
  stroke?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function Icon({ name, size = 20, color, stroke = 2, className, style }: IconProps) {
  const Glyph = ICON_MAP[name] ?? HelpCircle;
  return (
    <Glyph
      width={size}
      height={size}
      color={color}
      strokeWidth={stroke}
      className={className}
      // `flex: none` keeps icons from being squished inside flex rows (parity
      // with the prototype's inline style).
      style={{ flex: 'none', ...style }}
      aria-hidden
    />
  );
}
