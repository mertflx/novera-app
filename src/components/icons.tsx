import type { CSSProperties, ReactNode } from "react";
import type { ProjectSymbol } from "@/lib/project-symbol";

// Novera ikon seti: Kapı işaretinin kemeri ve yuvarlak köşeleri, ince çizgi ve hafif dolgu.
// Genel işlevler (artı, ok, çöp kutusu…) lucide-react'ten gelmeye devam eder.

type IconProps = { className?: string; strokeWidth?: number; style?: CSSProperties };

function draw(body: string, lines?: ReactNode) {
  return function NoveraIcon({ className, strokeWidth = 1.7, style }: IconProps) {
    return (
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} style={style}>
        {body && <path d={body} fill="currentColor" fillOpacity={0.2} />}
        {lines}
      </svg>
    );
  };
}

export const HomeIcon = draw("M4.5 20v-8.5a7.5 7.5 0 0 1 15 0V20h-5v-4.5a2.5 2.5 0 0 0-5 0V20z");
export const TaskIcon = draw("M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z", <path d="M8.4 12.3l2.5 2.5 4.8-5.3" />);
export const AgendaIcon = draw("M7.5 5.5h9A3.5 3.5 0 0 1 20 9v7.5a3.5 3.5 0 0 1-3.5 3.5h-9A3.5 3.5 0 0 1 4 16.5V9a3.5 3.5 0 0 1 3.5-3.5z", <path d="M4.8 10.3h14.4M8 14.6h3.5M8.5 3.5v3M15.5 3.5v3" />);
export const LessonIcon = draw("M12 7c-2-1.6-4.6-2-8-2v13c3.4 0 6 .4 8 2 2-1.6 4.6-2 8-2V5c-3.4 0-6 .4-8 2z", <path d="M12 7.6v11.6" />);
export const ExamIcon = draw("M8 3.5h5.5L19 9v8.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3z", <path d="M9 12.3h6M9 16h3.4" />);
export const BirthdayIcon = draw("M6.5 11h11a2.5 2.5 0 0 1 2.5 2.5V20H4v-6.5A2.5 2.5 0 0 1 6.5 11z", <path d="M4.8 15.3c1.2 1.2 2.4 1.2 3.6 0s2.4-1.2 3.6 0 2.4 1.2 3.6 0 2.4-1.2 3.6 0M12 11V7.6M12 4.3v.1" />);
export const PortfolioIcon = draw("M4 20v-3.8l5-5 3.6 3.4L20 7.2V20z", <path d="M15.4 4.6 20 4.4l.2 4.4" />);
export const LinksIcon = draw("M7 4.5h10A3.5 3.5 0 0 1 20.5 8v8a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 16V8A3.5 3.5 0 0 1 7 4.5z", <path d="M4 9h16M10 15.8l4-4M10.8 11.8H14V15" />);
export const GiftIcon = draw("M5.5 11h13v6.5a2.5 2.5 0 0 1-2.5 2.5H8a2.5 2.5 0 0 1-2.5-2.5z", <path d="M5 7.5h14a1 1 0 0 1 1 1V11H4V8.5a1 1 0 0 1 1-1zM12 7.5V20M12 7.5C8 7.5 7.4 4 9.3 4S12 6 12 7.5c0-1.5.8-3.5 2.7-3.5S16 7.5 12 7.5" />);
export const SubscriptionIcon = draw("M9 9h6a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z", <path d="M8 11.3h8M4 12a8 8 0 0 1 13.7-5.6M17.7 2.9v3.5h-3.5M20 12a8 8 0 0 1-13.7 5.6M6.3 21.1v-3.5h3.5" />);
export const SettingsIcon = draw("M15 5.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM9 13.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z", <path d="M4 8h8.5M17.5 8H20M4 16h2.5M11.5 16H20" />);
export const MoreIcon = draw("", <path d="M5 7.5h14M5 12h14M5 16.5h8" />);
export const MicIcon = draw("M12 3.5a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3z", <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />);

export const ShoppingIcon = draw("M6.2 8h11.6l1 10a2.2 2.2 0 0 1-2.2 2.4H7.4A2.2 2.2 0 0 1 5.2 18z", <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />);
export const CareerIcon = draw("M6.5 8h11A2.5 2.5 0 0 1 20 10.5V17a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17v-6.5A2.5 2.5 0 0 1 6.5 8z", <path d="M9 8V6.5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2V8M4.3 12.5c4.8 2 10.6 2 15.4 0" />);
export const PersonalIcon = draw("M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16z", <path d="M8.8 13.8a3.8 3.8 0 0 0 6.4 0M9.3 9.8v.1M14.7 9.8v.1" />);
export const HealthIcon = draw("M12 19.5C7 16 4 13 4 9.4A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.4c0 3.6-3 6.6-8 10.1z", <path d="M8 11.8h2l1.3-2.3 1.8 4 1.1-1.7H16" />);
export const FinanceIcon = draw("M6.5 7h11A2.5 2.5 0 0 1 20 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-7A2.5 2.5 0 0 1 6.5 7z", <path d="M6 7l9-2.8V7M20 11.3h-4a1.7 1.7 0 0 0 0 3.4h4" />);
export const FolderIcon = draw("M4 8a2.5 2.5 0 0 1 2.5-2.5H10l2 2.3h5.5A2.5 2.5 0 0 1 20 10.3V16a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16z");

/** Logosuz projenin simgesi: projectSymbol(ad) sonucu; tanınmayan ad "folder". */
export const SYMBOL_ICONS: Record<ProjectSymbol | "folder", ReturnType<typeof draw>> = {
  lesson: LessonIcon,
  shopping: ShoppingIcon,
  health: HealthIcon,
  finance: FinanceIcon,
  career: CareerIcon,
  home: HomeIcon,
  personal: PersonalIcon,
  folder: FolderIcon,
};
