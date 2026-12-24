import type { ReactNode } from "react";
import { cx } from "@/lib/format";
import type { ArtName } from "@/lib/theme-art";
import { ArtImage } from "@/lib/theme-art-context";

type SectionHeadingProps = {
  id: string;
  children: ReactNode;
  aside?: ReactNode;
  /** A cut-out piece from the painted art set (in the theme's paint), standing on the far end of the heading's gold rule. */
  art: ArtName;
  className?: string;
};

export function SectionHeading({ id, children, aside, art, className }: SectionHeadingProps) {
  return (
    <div className={cx("signboard", className)}>
      <div className="min-w-0">
        <h2 id={id} className="font-display text-[1.5rem] leading-tight text-balance text-cream [&:lang(km)]:leading-[1.45]">
          {children}
        </h2>
        {aside ? <div className="mt-1 leading-snug">{aside}</div> : null}
      </div>
      <ArtImage name={art} sizes="6rem" className="signboard-art" />
    </div>
  );
}
