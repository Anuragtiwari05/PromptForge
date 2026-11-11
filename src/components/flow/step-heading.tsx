import { forwardRef } from "react";

/**
 * Every step starts with a heading. It can take focus (tabIndex -1) so that
 * when the step changes, keyboard and screen reader users land at the top of
 * the new step. It has no focus ring because it is not a control.
 */
export const StepHeading = forwardRef<
  HTMLHeadingElement,
  { children: React.ReactNode; lang?: string; eyebrow?: string }
>(function StepHeading({ children, lang, eyebrow }, ref) {
  return (
    <div className="flex flex-col gap-1.5">
      {eyebrow && <p className="text-sm text-muted-foreground">{eyebrow}</p>}
      <h2
        ref={ref}
        tabIndex={-1}
        lang={lang}
        className="text-headline font-semibold text-balance outline-none"
      >
        {children}
      </h2>
    </div>
  );
});
