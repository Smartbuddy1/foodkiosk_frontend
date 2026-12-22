import { ArrowRight, type LucideIcon } from "lucide-react";

type Action = {
  title: string;
  hint: string;
  icon: LucideIcon;
  onClick: () => void;
};

export function DashboardActions({ actions }: { actions: Action[] }) {
  return (
    <section className="quick-actions-grid" aria-label="Quick actions">
      {actions.map(({ title, hint, icon: Icon, onClick }) => (
        <button
          key={title}
          type="button"
          aria-label={title}
          className="quick-action-card"
          onClick={onClick}
        >
          <span className="quick-action-icon-box">
            <Icon size={30} aria-hidden />
          </span>
          <div>
            <h3>{title}</h3>
            <p>{hint}</p>
          </div>
          <ArrowRight size={24} aria-hidden />
        </button>
      ))}
    </section>
  );
}
