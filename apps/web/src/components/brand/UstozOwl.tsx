import { cn } from '@goprep/ui';

export type OwlMood = 'idle' | 'talking' | 'listening' | 'thinking' | 'happy';

/**
 * "Ustoz" — GoPrep.uz's own mascot: a small lapis-blue owl wearing a black Chust doppi
 * with white qalampir (pepper) motifs. Pure SVG so it renders on the server and scales cleanly.
 */
export function UstozOwl({
  size = 120,
  mood = 'idle',
  className,
  title = 'Ustoz AI',
}: {
  size?: number;
  mood?: OwlMood;
  className?: string;
  title?: string;
}) {
  // Pupils drift up-right while thinking, eyes close into arcs when happy.
  const pupilShift = mood === 'thinking' ? { x: 2.5, y: -3 } : { x: 0, y: 0 };
  const happy = mood === 'happy';

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      role="img"
      aria-label={title}
      className={cn('overflow-visible', className)}
    >
      <title>{title}</title>
      <defs>
        <linearGradient id="owl-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4063f2" />
          <stop offset="100%" stopColor="#2336c2" />
        </linearGradient>
        <linearGradient id="owl-belly" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#eef3ff" />
          <stop offset="100%" stopColor="#bfd0ff" />
        </linearGradient>
      </defs>

      {/* soft ground shadow */}
      <ellipse cx="60" cy="114" rx="28" ry="4" fill="currentColor" opacity="0.12" />

      {/* ear tufts peeking out under the doppi */}
      <path d="M22 50 L25 27 L42 41 Z" fill="#2336c2" />
      <path d="M98 50 L95 27 L78 41 Z" fill="#2336c2" />

      {/* body */}
      <ellipse cx="60" cy="72" rx="40" ry="39" fill="url(#owl-body)" />

      {/* wings */}
      <path d="M21 70 Q14 88 28 101 Q31 86 27 72 Z" fill="#22309c" />
      <path d="M99 70 Q106 88 92 101 Q89 86 93 72 Z" fill="#22309c" />

      {/* belly with feather chevrons */}
      <ellipse cx="60" cy="89" rx="23" ry="19" fill="url(#owl-belly)" />
      <g fill="none" stroke="#93b0ff" strokeWidth="2" strokeLinecap="round">
        <path d="M50 84 q3 3 6 0" />
        <path d="M64 84 q3 3 6 0" />
        <path d="M57 92 q3 3 6 0" />
        <path d="M50 99 q3 3 6 0" />
        <path d="M64 99 q3 3 6 0" />
      </g>

      {/* face discs */}
      <circle cx="44" cy="62" r="16" fill="#eef3ff" />
      <circle cx="76" cy="62" r="16" fill="#eef3ff" />

      {/* eyes */}
      {happy ? (
        <g fill="none" stroke="#0b0f1e" strokeWidth="3.5" strokeLinecap="round">
          <path d="M37 64 q7 -8 14 0" />
          <path d="M69 64 q7 -8 14 0" />
        </g>
      ) : (
        <g
          className="origin-center animate-blink"
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        >
          <g transform={`translate(${pupilShift.x} ${pupilShift.y})`}>
            <circle cx="45" cy="63" r="8.5" fill="#0b0f1e" />
            <circle cx="75" cy="63" r="8.5" fill="#0b0f1e" />
            <circle cx="47.5" cy="60" r="2.8" fill="#fff" />
            <circle cx="77.5" cy="60" r="2.8" fill="#fff" />
          </g>
        </g>
      )}

      {/* cheeks */}
      <circle
        cx="33"
        cy="76"
        r="4"
        fill="#ffa620"
        opacity={happy || mood === 'talking' ? 0.45 : 0.25}
      />
      <circle
        cx="87"
        cy="76"
        r="4"
        fill="#ffa620"
        opacity={happy || mood === 'talking' ? 0.45 : 0.25}
      />

      {/* beak: upper is fixed, lower moves while talking */}
      <path d="M53 72 Q60 68 67 72 Q60 78 53 72 Z" fill="#ffa620" />
      <path
        d="M55 74 Q60 82 65 74 Q60 76.5 55 74 Z"
        fill="#dd6202"
        className={mood === 'talking' ? 'animate-beak' : undefined}
        style={{ transformBox: 'fill-box', transformOrigin: 'top' }}
      />

      {/* feet */}
      <g fill="#ffa620">
        <ellipse cx="49" cy="110" rx="6" ry="3" />
        <ellipse cx="71" cy="110" rx="6" ry="3" />
      </g>

      {/* Chust doppi: black four-sided cap with white qalampir motifs and a thin band */}
      <path d="M33 41 L37 20 Q60 12 83 20 L87 41 Q60 34 33 41 Z" fill="#111827" />
      <path d="M33 41 Q60 34 87 41 L86.2 37 Q60 30.5 33.8 37 Z" fill="#f8fafc" opacity="0.9" />
      <g fill="#f8fafc">
        <path d="M45 34 C40 30 42 22 48 23 C46 26 47 30 45 34 Z" />
        <path d="M60 31 C55 27 56 19 62 19 C60 22 62 27 60 31 Z" />
        <path d="M75 34 C70 30 72 22 78 23 C75 26 77 30 75 34 Z" />
      </g>
      <path d="M48 16.4 L72 16.4" stroke="#111827" strokeWidth="2" />

      {/* listening: sound arcs next to the head */}
      {mood === 'listening' ? (
        <g fill="none" stroke="#ffa620" strokeWidth="3" strokeLinecap="round">
          <path d="M104 52 q6 8 0 16" className="animate-pulse" />
          <path
            d="M110 47 q10 13 0 26"
            className="animate-pulse"
            style={{ animationDelay: '300ms' }}
          />
        </g>
      ) : null}

      {/* thinking: three dots bubble */}
      {mood === 'thinking' ? (
        <g fill="#93b0ff">
          <circle cx="100" cy="24" r="3" className="animate-pulse" />
          <circle
            cx="108"
            cy="16"
            r="4"
            className="animate-pulse"
            style={{ animationDelay: '200ms' }}
          />
          <circle
            cx="117"
            cy="6"
            r="5"
            className="animate-pulse"
            style={{ animationDelay: '400ms' }}
          />
        </g>
      ) : null}
    </svg>
  );
}

/** Compact brand lockup: owl mark + wordmark. */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span className="grid h-9 w-9 place-items-center rounded-2xl bg-brand-50 ring-1 ring-brand-100 dark:bg-brand-500/15 dark:ring-brand-400/20">
        <UstozOwl size={30} title="GoPrep.uz" />
      </span>
      {compact ? null : (
        <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
          GoPrep<span className="text-brand-600 dark:text-brand-400">.uz</span>
        </span>
      )}
    </span>
  );
}
