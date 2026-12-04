import { cn } from '@goprep/ui';

export type OwlMood =
  | 'idle'
  | 'talking'
  | 'listening'
  | 'thinking'
  | 'happy'
  | 'laughing'
  | 'proud'
  | 'surprised'
  | 'sad'
  | 'annoyed'
  | 'angry'
  | 'furious';

interface Palette {
  top: string;
  bottom: string;
  wing: string;
  disc: string;
  bellyTop: string;
  bellyBottom: string;
  chevron: string;
}

const PALETTES = {
  blue: {
    top: '#4063f2',
    bottom: '#2336c2',
    wing: '#22309c',
    disc: '#eef3ff',
    bellyTop: '#eef3ff',
    bellyBottom: '#bfd0ff',
    chevron: '#93b0ff',
  },
  red: {
    top: '#f25c54',
    bottom: '#c81e1e',
    wing: '#991b1b',
    disc: '#fff1f0',
    bellyTop: '#fff1f0',
    bellyBottom: '#fecaca',
    chevron: '#fca5a5',
  },
  slate: {
    top: '#7083b8',
    bottom: '#3e4c80',
    wing: '#334070',
    disc: '#e9edf7',
    bellyTop: '#eef1f8',
    bellyBottom: '#c7cfe4',
    chevron: '#a5b1d1',
  },
} satisfies Record<string, Palette>;

const INK = '#0b0f1e';
const SAFFRON = '#ffa620';

function paletteFor(mood: OwlMood): keyof typeof PALETTES {
  if (mood === 'angry' || mood === 'furious') return 'red';
  if (mood === 'sad') return 'slate';
  return 'blue';
}

/** Five-point star centred on (cx, cy), used for the laughing "star eyes". */
function starPath(cx: number, cy: number, r: number): string {
  const points: string[] = [];
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? r : r * 0.45;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    points.push(
      `${(cx + radius * Math.cos(angle)).toFixed(2)} ${(cy + radius * Math.sin(angle)).toFixed(2)}`,
    );
  }
  return `M${points.join(' L')} Z`;
}

/** Four-point sparkle. */
function sparklePath(cx: number, cy: number, r: number): string {
  const k = r * 0.28;
  return `M${cx} ${cy - r} Q${cx + k} ${cy - k} ${cx + r} ${cy} Q${cx + k} ${cy + k} ${cx} ${cy + r} Q${cx - k} ${cy + k} ${cx - r} ${cy} Q${cx - k} ${cy - k} ${cx} ${cy - r} Z`;
}

/**
 * "Ustoz" — GoPrep.uz's own mascot: a small owl wearing a black Chust doppi with white
 * qalampir motifs. Pure SVG so it renders on the server and scales cleanly. Its face, colour
 * and props follow `mood`; `mouthOpen` (0–1) drives the beak from live audio when provided.
 */
export function UstozOwl({
  size = 120,
  mood = 'idle',
  mouthOpen,
  className,
  title = 'Ustoz AI',
}: {
  size?: number;
  mood?: OwlMood;
  /** 0–1 audio level; overrides the looping beak animation of the `talking` mood. */
  mouthOpen?: number;
  className?: string;
  title?: string;
}) {
  const paletteKey = paletteFor(mood);
  const p = PALETTES[paletteKey];
  const bodyId = `owl-body-${paletteKey}`;
  const bellyId = `owl-belly-${paletteKey}`;

  const angry = mood === 'angry' || mood === 'furious';
  const smiling = mood === 'happy' || mood === 'proud';
  const forcedOpen =
    mood === 'laughing' ? 0.85 : mood === 'surprised' ? 0.6 : mood === 'furious' ? 0.35 : 0;
  const open = Math.max(forcedOpen, Math.min(1, Math.max(0, mouthOpen ?? 0)));
  const animateBeak = mood === 'talking' && mouthOpen === undefined;

  const pupilShift =
    mood === 'thinking'
      ? { x: 2.5, y: -3 }
      : mood === 'sad'
        ? { x: 0, y: 3 }
        : mood === 'annoyed'
          ? { x: 3, y: 0 }
          : { x: 0, y: 0 };
  const pupilR = mood === 'surprised' ? 6.5 : angry ? 7.5 : 8.5;

  const wholeBodyAnimation =
    mood === 'furious' ? 'animate-shake' : mood === 'laughing' ? 'animate-laugh' : undefined;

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
        <linearGradient id={bodyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.top} />
          <stop offset="100%" stopColor={p.bottom} />
        </linearGradient>
        <linearGradient id={bellyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.bellyTop} />
          <stop offset="100%" stopColor={p.bellyBottom} />
        </linearGradient>
      </defs>

      {/* soft ground shadow */}
      <ellipse cx="60" cy="114" rx="28" ry="4" fill="currentColor" opacity="0.12" />

      <g
        className={wholeBodyAnimation}
        style={{ transformBox: 'fill-box', transformOrigin: 'bottom' }}
      >
        {/* furious: ruffled feathers poke out from behind the body */}
        {mood === 'furious' ? (
          <g fill={p.wing}>
            <path d="M25 50 L12 52 L21 59 L8 64 L20 70 L9 77 L21 82 L12 90 L25 92 Z" />
            <path d="M95 50 L108 52 L99 59 L112 64 L100 70 L111 77 L99 82 L108 90 L95 92 Z" />
            <path d="M40 104 L36 113 L47 108 Z M80 104 L84 113 L73 108 Z" />
          </g>
        ) : null}

        {/* ear tufts peeking out under the doppi */}
        <path d="M22 50 L25 27 L42 41 Z" fill={p.bottom} />
        <path d="M98 50 L95 27 L78 41 Z" fill={p.bottom} />

        {/* body */}
        <ellipse cx="60" cy="72" rx="40" ry="39" fill={`url(#${bodyId})`} />

        {/* wings: raised when laughing or furious */}
        {mood === 'laughing' || mood === 'furious' ? (
          <>
            <path d="M22 66 Q6 60 8 44 Q20 52 28 62 Z" fill={p.wing} />
            <path d="M98 66 Q114 60 112 44 Q100 52 92 62 Z" fill={p.wing} />
          </>
        ) : (
          <>
            <path d="M21 70 Q14 88 28 101 Q31 86 27 72 Z" fill={p.wing} />
            <path d="M99 70 Q106 88 92 101 Q89 86 93 72 Z" fill={p.wing} />
          </>
        )}

        {/* belly with feather chevrons */}
        <ellipse cx="60" cy="89" rx="23" ry="19" fill={`url(#${bellyId})`} />
        <g fill="none" stroke={p.chevron} strokeWidth="2" strokeLinecap="round">
          <path d="M50 84 q3 3 6 0" />
          <path d="M64 84 q3 3 6 0" />
          <path d="M57 92 q3 3 6 0" />
          <path d="M50 99 q3 3 6 0" />
          <path d="M64 99 q3 3 6 0" />
        </g>

        {/* face discs */}
        <circle cx="44" cy="62" r="16" fill={p.disc} />
        <circle cx="76" cy="62" r="16" fill={p.disc} />

        {/* eyes */}
        {smiling ? (
          <g fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round">
            <path d="M37 64 q7 -8 14 0" />
            <path d="M69 64 q7 -8 14 0" />
          </g>
        ) : mood === 'laughing' ? (
          <g stroke={INK} strokeWidth="1.6" strokeLinejoin="round" fill={SAFFRON}>
            <path d={starPath(45, 62, 10)} className="animate-twinkle" />
            <path
              d={starPath(75, 62, 10)}
              className="animate-twinkle"
              style={{ animationDelay: '150ms' }}
            />
          </g>
        ) : (
          <g
            className={mood === 'surprised' ? undefined : 'animate-blink'}
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          >
            <g transform={`translate(${pupilShift.x} ${pupilShift.y})`}>
              <circle cx="45" cy="63" r={pupilR} fill={INK} />
              <circle cx="75" cy="63" r={pupilR} fill={INK} />
              {mood === 'furious' ? (
                <>
                  <circle cx="45" cy="63" r="3.2" fill="#ef4444" />
                  <circle cx="75" cy="63" r="3.2" fill="#ef4444" />
                </>
              ) : null}
              <circle cx={45 + pupilR * 0.3} cy={63 - pupilR * 0.35} r="2.6" fill="#fff" />
              <circle cx={75 + pupilR * 0.3} cy={63 - pupilR * 0.35} r="2.6" fill="#fff" />
            </g>
          </g>
        )}

        {/* eyelids: half-closed when annoyed, slanted inward when angry */}
        {mood === 'annoyed' ? (
          <g>
            <path d="M34 63 A12 12 0 0 1 58 63 Z" fill={p.disc} />
            <path d="M65 63 A12 12 0 0 1 89 63 Z" fill={p.disc} />
            <g stroke={INK} strokeWidth="2.6" strokeLinecap="round">
              <path d="M34.5 63 L57.5 62" />
              <path d="M65.5 62 L88.5 63" />
            </g>
          </g>
        ) : null}
        {angry ? (
          <g fill={p.disc}>
            <path d="M33 50 L57 50 L57 63 L33 55 Z" />
            <path d="M63 50 L87 50 L87 55 L63 63 Z" />
          </g>
        ) : null}

        {/* brows */}
        {angry ? (
          <g stroke={INK} strokeWidth={mood === 'furious' ? 5 : 4} strokeLinecap="round">
            <path d="M33 53 L56 62" />
            <path d="M87 53 L64 62" />
          </g>
        ) : mood === 'sad' ? (
          <g stroke={INK} strokeWidth="3.2" strokeLinecap="round" fill="none">
            <path d="M35 52 L53 46" />
            <path d="M85 52 L67 46" />
          </g>
        ) : mood === 'surprised' ? (
          <g stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none">
            <path d="M36 47 q9 -7 18 0" />
            <path d="M66 47 q9 -7 18 0" />
          </g>
        ) : mood === 'annoyed' ? (
          <g stroke={INK} strokeWidth="3.2" strokeLinecap="round">
            <path d="M36 50 L54 52" />
            <path d="M66 51 L84 48" />
          </g>
        ) : mood === 'thinking' ? (
          <g stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none">
            <path d="M37 50 L53 50" />
            <path d="M67 48 q8 -6 16 -1" />
          </g>
        ) : null}

        {/* cheeks */}
        <circle
          cx="33"
          cy="76"
          r="4"
          fill={angry ? '#7f1d1d' : SAFFRON}
          opacity={smiling || mood === 'laughing' || mood === 'talking' ? 0.5 : 0.25}
        />
        <circle
          cx="87"
          cy="76"
          r="4"
          fill={angry ? '#7f1d1d' : SAFFRON}
          opacity={smiling || mood === 'laughing' || mood === 'talking' ? 0.5 : 0.25}
        />

        {/* beak: dark mouth shows as the lower half drops */}
        <ellipse cx="60" cy="75.5" rx="5.5" ry={0.5 + open * 4.5} fill="#5b1a0a" />
        <path d="M53 72 Q60 68 67 72 Q60 78 53 72 Z" fill={SAFFRON} />
        <path
          d="M55 74 Q60 82 65 74 Q60 76.5 55 74 Z"
          fill="#dd6202"
          className={animateBeak ? 'animate-beak' : undefined}
          style={{
            transformBox: 'fill-box',
            transformOrigin: 'top',
            transform: animateBeak ? undefined : `translateY(${(open * 4.5).toFixed(2)}px)`,
            transition: animateBeak ? undefined : 'transform 70ms linear',
          }}
        />

        {/* tears: of joy when laughing, a slow single tear when sad */}
        {mood === 'laughing' ? (
          <g fill="#7dd3fc">
            <path d="M29 70 q-3 5 0 7 q3 -2 0 -7 Z" className="animate-tear" />
            <path
              d="M91 70 q-3 5 0 7 q3 -2 0 -7 Z"
              className="animate-tear"
              style={{ animationDelay: '400ms' }}
            />
          </g>
        ) : null}
        {mood === 'sad' ? (
          <path
            d="M40 72 q-3.5 6 0 8.5 q3.5 -2.5 0 -8.5 Z"
            fill="#7dd3fc"
            className="animate-tear"
          />
        ) : null}

        {/* feet */}
        <g fill={SAFFRON}>
          <ellipse cx="49" cy="110" rx="6" ry="3" />
          <ellipse cx="71" cy="110" rx="6" ry="3" />
        </g>

        {/* Chust doppi: black four-sided cap with white qalampir motifs and a thin band */}
        <g
          style={{
            transformBox: 'fill-box',
            transformOrigin: 'bottom',
            transform: mood === 'surprised' ? 'translateY(-4px)' : undefined,
            transition: 'transform 200ms ease-out',
          }}
        >
          <path d="M33 41 L37 20 Q60 12 83 20 L87 41 Q60 34 33 41 Z" fill="#111827" />
          <path d="M33 41 Q60 34 87 41 L86.2 37 Q60 30.5 33.8 37 Z" fill="#f8fafc" opacity="0.9" />
          <g fill="#f8fafc">
            <path d="M45 34 C40 30 42 22 48 23 C46 26 47 30 45 34 Z" />
            <path d="M60 31 C55 27 56 19 62 19 C60 22 62 27 60 31 Z" />
            <path d="M75 34 C70 30 72 22 78 23 C75 26 77 30 75 34 Z" />
          </g>
          <path d="M48 16.4 L72 16.4" stroke="#111827" strokeWidth="2" />
        </g>
      </g>

      {/* furious: flames over the doppi */}
      {mood === 'furious' ? (
        <g style={{ transformBox: 'fill-box', transformOrigin: 'bottom' }}>
          {[
            { x: 42, h: 14, d: '0ms' },
            { x: 60, h: 20, d: '120ms' },
            { x: 78, h: 14, d: '240ms' },
          ].map((f) => (
            <g
              key={f.x}
              className="animate-flame"
              style={{ transformBox: 'fill-box', transformOrigin: 'bottom', animationDelay: f.d }}
            >
              <path
                d={`M${f.x - 7} 15 Q${f.x - 8} ${15 - f.h * 0.6} ${f.x} ${15 - f.h} Q${f.x + 8} ${15 - f.h * 0.6} ${f.x + 7} 15 Z`}
                fill="#f97316"
              />
              <path
                d={`M${f.x - 3.5} 15 Q${f.x - 4} ${15 - f.h * 0.4} ${f.x} ${15 - f.h * 0.65} Q${f.x + 4} ${15 - f.h * 0.4} ${f.x + 3.5} 15 Z`}
                fill="#fde047"
              />
            </g>
          ))}
        </g>
      ) : null}

      {/* angry: steam puffs from the ears */}
      {angry ? (
        <g fill="#cbd5e1" opacity="0.95">
          <g className="animate-steam">
            <circle cx="16" cy="34" r="5" />
            <circle cx="11" cy="27" r="3.5" />
          </g>
          <g className="animate-steam" style={{ animationDelay: '500ms' }}>
            <circle cx="104" cy="34" r="5" />
            <circle cx="109" cy="27" r="3.5" />
          </g>
        </g>
      ) : null}

      {/* proud: sparkles */}
      {mood === 'proud' ? (
        <g fill={SAFFRON}>
          <path d={sparklePath(104, 30, 7)} className="animate-twinkle" />
          <path
            d={sparklePath(14, 40, 5)}
            className="animate-twinkle"
            style={{ animationDelay: '300ms' }}
          />
          <path
            d={sparklePath(110, 62, 4)}
            className="animate-twinkle"
            style={{ animationDelay: '600ms' }}
          />
        </g>
      ) : null}

      {/* surprised: exclamation */}
      {mood === 'surprised' ? (
        <g fill={SAFFRON}>
          <rect x="102" y="14" width="5" height="16" rx="2.5" />
          <circle cx="104.5" cy="35" r="3" />
        </g>
      ) : null}

      {/* listening: sound arcs next to the head */}
      {mood === 'listening' ? (
        <g fill="none" stroke={SAFFRON} strokeWidth="3" strokeLinecap="round">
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
