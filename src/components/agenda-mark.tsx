import { AgendaIcon, ExamIcon, LessonIcon, SYMBOL_ICONS, TaskIcon } from "@/components/icons";
import { cx, ProjectIcon } from "@/components/ui";
import type { AgendaItem } from "@/lib/agenda";
import { projectSymbol } from "@/lib/project-symbol";
import type { Project } from "@/lib/types";
import { agendaColor, agendaProject } from "@/lib/use-agenda";

/** Ajanda satırının 24px işareti: doğum gününde emoji, proje logosu, yoksa proje ya da tür simgesi yumuşak renkli karoda. */
export function AgendaMark({ item, projects, className }: { item: AgendaItem; projects: Project[]; className?: string }) {
  if (item.kind === "birthday") {
    return (
      <span aria-hidden="true" className={cx("flex size-6 shrink-0 items-center justify-center text-[21px] leading-none", className)}>
        🥳
      </span>
    );
  }
  const project = agendaProject(item, projects);
  if (project?.logo) return <ProjectIcon project={project} className={cx("size-6 rounded-md", className)} />;
  const color = agendaColor(item, projects);
  // Ders ve sınav kendi tür simgesini korur; görev ve etkinlikte projenin simgesi öne geçer
  const Icon =
    item.kind === "lesson" ? LessonIcon
    : item.kind === "exam" ? ExamIcon
    : project ? SYMBOL_ICONS[projectSymbol(project.name) ?? "folder"]
    : item.kind === "task" ? TaskIcon
    : AgendaIcon;
  return (
    <span aria-hidden="true" className={cx("flex size-6 shrink-0 items-center justify-center rounded-md", className)} style={{ color: `color-mix(in srgb, ${color} 72%, var(--text))`, background: `color-mix(in srgb, ${color} 18%, transparent)` }}>
      <Icon className="size-[15px]" />
    </span>
  );
}
