interface BrandMarkProps {
  className?: string;
}

/**
 * Canonical 16x16 yTwin brand mark: three crisp audio bars framed inside a 1px ink border.
 * Outer bars: primary ink. Center bar: Prussian blue accent.
 */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <span className={className ? `brand-mark ${className}` : "brand-mark"} aria-hidden="true">
      <span className="bm-bar bm-side" />
      <span className="bm-bar bm-center" />
      <span className="bm-bar bm-side" />
    </span>
  );
}
