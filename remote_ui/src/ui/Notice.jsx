import { CircleCheck } from 'lucide-react';

const TONES = { amber: 'border-amber/50 bg-amber/10', green: 'border-green/50 bg-green/5', red: 'border-red/50 bg-red/10', plain: 'border-transparent bg-raised' };

// Something to know, at the place that it is about.
//   children  one sentence under the title
//   action    a button
export const Notice = ({ tone = 'plain', icon: Icon, title, action, children }) => (
  <div className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border px-4 py-3 text-small ${TONES[tone]}`}>
    {Icon && <Icon size={22} aria-hidden className="shrink-0" />}
    <div className="min-w-0 flex-1 basis-56">
      {title && <p className="font-bold text-ink">{title}</p>}
      <div className="text-soft">{children}</div>
    </div>
    {action}
  </div>
);

// What has just worked, at the place where it was done.
export const Done = ({ children }) => (
  <p className="mt-1.5 flex items-start gap-2 text-small font-semibold text-green"><CircleCheck size={18} aria-hidden className="mt-px shrink-0" /><span className="min-w-0">{children}</span></p>
);
