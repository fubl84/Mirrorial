import { useId } from 'react';

// One block of a page.
//   help    a sentence under the title
//   action  a button beside the title
export const Card = ({ id, title, help, action, children, className = '' }) => {
  const titleId = useId();
  return (
    <section id={id} aria-labelledby={title ? titleId : undefined} className={`min-w-0 rounded-card border border-line bg-card p-4 md:px-[22px] md:py-5 ${className}`}>
      {title && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-min max-w-full flex-1 basis-24">
            <h2 id={titleId} className="text-title font-bold leading-snug">{title}</h2>
            {help && <p className="mt-0.5 text-small text-soft">{help}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
};

// Blocks below each other, and on a large screen in two columns: <Columns><Stack>..</Stack><Stack>..</Stack></Columns>
export const Stack = ({ children }) => <div className="grid min-w-0 content-start gap-3.5 md:gap-[22px]">{children}</div>;
export const Columns = ({ children }) => <div className="grid min-w-0 items-start gap-3.5 md:gap-[22px] xl:grid-cols-2">{children}</div>;
// Fields beside each other where there is room.
export const FieldPair = ({ children }) => <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,11.5rem),1fr))] gap-4">{children}</div>;
