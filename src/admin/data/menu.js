// Side menu, mirroring backend/app/templates/admin/partials/menu_data.html
import {
  Award,
  BarChart3,
  BookCheck,
  BookOpen,
  CalendarCheck,
  FileStack,
  FileText,
  FolderOpen,
  Hash,
  IdCard,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  MessageCircle,
  NotebookPen,
  Package,
  Palette,
  PenSquare,
  Receipt,
  Settings,
  Sparkles,
  Tags,
  UserCog,
  Users,
  Video,
  Wallet,
} from 'lucide-react'

// A section with more than one item shows as a collapsible parent (its icon) with the items as a submenu.
// Each product a client can buy (tests, videos, books…) is a section of its own; pages whose module is
// off for the institute are left out (lib/features.js). `area` groups single-page sections in the
// "All pages" mega menu.
const single = (area, to, icon, label) => ({ section: label, area, items: [{ to, icon, label }] })

export const MENU = [
  single('General', '/admin/dashboard', LayoutDashboard, 'Dashboard'),
  {
    section: 'Tests',
    icon: FileText,
    items: [
      { to: '/admin/tests', icon: FileText, label: 'Tests' },
      { to: '/admin/questions', icon: FileStack, label: 'Question bank' },
      { to: '/admin/questions/topics', icon: Hash, label: 'Topics' },
      { to: '/admin/passages', icon: FileText, label: 'Passages' },
      { to: '/admin/reports', icon: BarChart3, label: 'Reports' },
      { to: '/admin/ai/generate', icon: Sparkles, label: 'AI question generator' },
    ],
  },
  single('Content', '/admin/videos', Video, 'Videos'),
  single('Content', '/admin/ebooks', BookOpen, 'Books'),
  single('Content', '/admin/documents', FolderOpen, 'Documents'),
  single('Content', '/admin/packages', Package, 'Packages'),
  single('Content', '/admin/categories', Tags, 'Categories'),
  {
    section: 'Students',
    icon: Users,
    items: [
      { to: '/admin/students', icon: Users, label: 'Students' },
      { to: '/admin/idcards', icon: IdCard, label: 'ID cards' },
      { to: '/admin/offline-exams', icon: BookCheck, label: 'Offline exams' },
      { to: '/admin/certificates', icon: Award, label: 'Certificates' },
    ],
  },
  single('General', '/admin/attendance', CalendarCheck, 'Attendance'),
  single('General', '/admin/notebook', NotebookPen, 'Notebook'),
  {
    section: 'Business',
    icon: Wallet,
    items: [
      { to: '/admin/fees', icon: Wallet, label: 'Accounts & finance' },
      { to: '/admin/invoices', icon: Receipt, label: 'Invoices' },
      { to: '/admin/enquiries', icon: Inbox, label: 'Enquiries' },
      { to: '/admin/chat', icon: MessageCircle, label: 'Live chat' },
      { to: '/admin/meta-ads', icon: Megaphone, label: 'Meta ads' },
      { to: '/admin/blog', icon: PenSquare, label: 'Blog' },
    ],
  },
  {
    section: 'Settings',
    icon: Settings,
    items: [
      { to: '/admin/settings', icon: Settings, label: 'Institute settings' },
      { to: '/admin/themes', icon: Palette, label: 'Website theme' },
      { to: '/admin/users', icon: UserCog, label: 'Team & roles' },
      { to: '/admin/support', icon: LifeBuoy, label: 'Help & support' },
    ],
  },
]
