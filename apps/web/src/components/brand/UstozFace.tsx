import type { CSSProperties } from 'react';
import { cn } from '@goprep/ui';
import type { OwlMood } from './UstozOwl';

/** Everything UstozOwl understands, plus a dozing face for long silences. */
export type FaceMood = OwlMood | 'sleepy';

/**
 * "Ustoz" as a minimal living screen-face: a white rounded display wearing a small Chust doppi.
 * Only the face changes with the mood (eye shape, mouth, brows, outline colour, little symbols);
 * everything animates with CSS transforms so it stays smooth on phones.
 */

/** Outline (and soft shadow) colour per mood; the face itself stays white. */
const COLORS: Record<FaceMood, string> = {
  idle: '#3b5bdb',
  talking: '#3b5bdb',
  listening: '#0ea5e9',
  thinking: '#8b5cf6',
  happy: '#f59e0b',
  laughing: '#eab308',
  proud: '#22c55e',
  surprised: '#06b6d4',
  sad: '#60a5fa',
  annoyed: '#f97316',
  angry: '#ef4444',
  furious: '#dc2626',
  sleepy: '#94a3b8',
};

/** Eyes, brows and mouth are drawn in ink on the white face. */
const INK = '#0f172a';

interface EyePose {
  /** translate in viewBox units */
  x: number;
  y: number;
  /** rotation in degrees (left eye; the right eye is mirrored) */
  r: number;
  sx: number;
  sy: number;
}

const EYES: Record<FaceMood, EyePose> = {
  idle: { x: 0, y: 0, r: 0, sx: 1, sy: 1 },
  talking: { x: 0, y: 0, r: 0, sx: 1, sy: 1 },
  listening: { x: 0, y: -2, r: 0, sx: 1.05, sy: 1.08 },
  thinking: { x: 6, y: -7, r: 0, sx: 0.9, sy: 0.9 },
  happy: { x: 0, y: 0, r: 0, sx: 1, sy: 1 },
  laughing: { x: 0, y: 0, r: 0, sx: 1, sy: 1 },
  proud: { x: 0, y: 0, r: 0, sx: 1, sy: 1 },
  surprised: { x: 0, y: -3, r: 0, sx: 1.2, sy: 1.25 },
  sad: { x: 0, y: 5, r: -14, sx: 0.95, sy: 0.75 },
  annoyed: { x: 0, y: 3, r: 0, sx: 1.05, sy: 0.38 },
  angry: { x: 0, y: 3, r: 16, sx: 1, sy: 0.55 },
  furious: { x: 0, y: 4, r: 22, sx: 0.9, sy: 0.45 },
  sleepy: { x: 0, y: 6, r: 0, sx: 1.1, sy: 0.1 },
};

/** Moods drawn with "^ ^" arc eyes instead of the pill eyes. */
const ARC_EYES = new Set<FaceMood>(['happy', 'laughing', 'proud']);

type Brow = { y: number; r: number; o: number };
const BROWS: Partial<Record<FaceMood, Brow>> = {
  sad: { y: -4, r: -18, o: 1 },
  surprised: { y: -10, r: 0, o: 1 },
  annoyed: { y: -1, r: 8, o: 1 },
  angry: { y: 2, r: 24, o: 1 },
  furious: { y: 3, r: 30, o: 1 },
  thinking: { y: -6, r: -10, o: 0.9 },
};

type MouthKind = 'line' | 'smile' | 'grin' | 'o' | 'frown' | 'zigzag' | 'small';
const MOUTH: Record<FaceMood, MouthKind> = {
  idle: 'small',
  talking: 'small',
  listening: 'small',
  thinking: 'line',
  happy: 'smile',
  laughing: 'grin',
  proud: 'smile',
  surprised: 'o',
  sad: 'frown',
  annoyed: 'line',
  angry: 'frown',
  furious: 'zigzag',
  sleepy: 'small',
};

const MOUTH_PATHS: Record<Exclude<MouthKind, 'o' | 'grin'>, string> = {
  line: 'M108 152 L132 152',
  small: 'M112 151 Q120 155 128 151',
  smile: 'M104 148 Q120 162 136 148',
  frown: 'M106 156 Q120 146 134 156',
  zigzag: 'M102 153 L109 148 L116 155 L123 148 L130 155 L138 149',
};

function ease(ms = 420): CSSProperties {
  return {
    transition: `transform ${ms}ms cubic-bezier(.4,0,.2,1), opacity ${ms}ms ease, fill 500ms ease, stroke 500ms ease`,
    transformBox: 'fill-box',
    transformOrigin: 'center',
  };
}

export function UstozFace({
  size = 120,
  mood = 'idle',
  mouthOpen,
  look,
  className,
  title = 'Ustoz AI',
}: {
  size?: number;
  mood?: FaceMood;
  /** 0–1 live voice level: opens the mouth while speaking. */
  mouthOpen?: number;
  /** Extra gaze offset (about −10…10) so the eyes follow things. */
  look?: { x: number; y: number };
  className?: string;
  title?: string;
}) {
  const color = COLORS[mood];
  const eye = EYES[mood];
  const arc = ARC_EYES.has(mood);
  const brow = BROWS[mood];
  const talking = mouthOpen !== undefined && mouthOpen > 0.02;
  const mouth = MOUTH[mood];
  const gx = (look?.x ?? 0) * 0.8;
  const gy = (look?.y ?? 0) * 0.8;
  const level = Math.min(1, Math.max(0, mouthOpen ?? 0));

  const bodyAnimation =
    mood === 'furious'
      ? 'animate-shake'
      : mood === 'laughing'
        ? 'animate-laugh'
        : mood === 'sleepy'
          ? 'animate-doze'
          : 'animate-float';

  const eyeTransform = (side: -1 | 1) =>
    `translate(${eye.x + gx}px, ${eye.y + gy}px) rotate(${-eye.r * side}deg) scale(${eye.sx}, ${eye.sy})`;

  return (
    <svg
      viewBox="0 0 240 230"
      width={size}
      height={size}
      role="img"
      aria-label={title}
      className={cn('overflow-visible', className)}
    >
      <title>{title}</title>
      <defs>
        <radialGradient id="ustoz-face-screen" cx="50%" cy="35%" r="75%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#eef2f7" />
        </radialGradient>
      </defs>

      {/* ground shadow */}
      <ellipse cx="120" cy="222" rx="64" ry="6" fill="currentColor" opacity="0.18" />

      <g className={bodyAnimation} style={{ transformBox: 'fill-box', transformOrigin: 'bottom' }}>
        {/* furious: flames flicker up behind the face */}
        {mood === 'furious' ? (
          <g aria-hidden="true">
            <g transform="translate(44 92) scale(1.35)">
              <path
                className="animate-flame"
                style={{ animationDelay: '0ms' }}
                d="M0 0 C -15 -3 -16 -24 0 -44 C 16 -24 15 -3 0 0 Z"
                fill="#f97316"
              />
              <path
                className="animate-flame"
                style={{ animationDelay: '120ms' }}
                d="M0 0 C -15 -3 -16 -24 0 -44 C 16 -24 15 -3 0 0 Z"
                fill="#facc15"
                transform="scale(0.55)"
              />
            </g>
            <g transform="translate(196 92) scale(1.35)">
              <path
                className="animate-flame"
                style={{ animationDelay: '180ms' }}
                d="M0 0 C -15 -3 -16 -24 0 -44 C 16 -24 15 -3 0 0 Z"
                fill="#f97316"
              />
              <path
                className="animate-flame"
                style={{ animationDelay: '300ms' }}
                d="M0 0 C -15 -3 -16 -24 0 -44 C 16 -24 15 -3 0 0 Z"
                fill="#facc15"
                transform="scale(0.55)"
              />
            </g>
            <g transform="translate(68 70) scale(0.95)">
              <path
                className="animate-flame"
                style={{ animationDelay: '90ms' }}
                d="M0 0 C -15 -3 -16 -24 0 -44 C 16 -24 15 -3 0 0 Z"
                fill="#f97316"
              />
              <path
                className="animate-flame"
                style={{ animationDelay: '210ms' }}
                d="M0 0 C -15 -3 -16 -24 0 -44 C 16 -24 15 -3 0 0 Z"
                fill="#facc15"
                transform="scale(0.55)"
              />
            </g>
            <g transform="translate(172 70) scale(0.95)">
              <path
                className="animate-flame"
                style={{ animationDelay: '260ms' }}
                d="M0 0 C -15 -3 -16 -24 0 -44 C 16 -24 15 -3 0 0 Z"
                fill="#f97316"
              />
              <path
                className="animate-flame"
                style={{ animationDelay: '380ms' }}
                d="M0 0 C -15 -3 -16 -24 0 -44 C 16 -24 15 -3 0 0 Z"
                fill="#facc15"
                transform="scale(0.55)"
              />
            </g>
          </g>
        ) : null}

        {/* the screen face */}
        <rect
          x="26"
          y="58"
          width="188"
          height="156"
          rx="58"
          fill="url(#ustoz-face-screen)"
          stroke={color}
          strokeWidth="6"
          style={{ ...ease(400), filter: `drop-shadow(0 8px 22px ${color}55)` }}
        />

        {/* doppi: a black Chust cap with white pepper motifs, sitting on the top edge */}
        <g
          style={{
            ...ease(400),
            transform: `rotate(${mood === 'furious' ? -12 : mood === 'surprised' ? 5 : mood === 'sleepy' ? -14 : -6}deg) translateY(${mood === 'surprised' ? -10 : mood === 'furious' ? -6 : 0}px)`,
            transformOrigin: '120px 62px',
          }}
        >
          <path
            d="M70 64 L78 26 Q120 12 162 26 L170 64 Z"
            fill="#0b0f19"
            stroke="#475569"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path d="M70 64 L170 64 L167 72 L73 72 Z" fill="#f8fafc" />
          <g fill="#f8fafc">
            <path d="M88 54 q4 -16 12 -19 q-5 9 -4 19 z" />
            <path d="M109 53 q4 -17 12 -20 q-5 10 -4 20 z" />
            <path d="M131 53 q4 -17 12 -20 q-5 10 -4 20 z" />
            <path d="M151 55 q3 -13 9 -16 q-4 8 -3 16 z" />
          </g>
        </g>

        <g>
          {/* pill eyes */}
          {([-1, 1] as const).map((side) => (
            <g
              key={side}
              style={{ ...ease(), transform: eyeTransform(side), opacity: arc ? 0 : 1 }}
            >
              <g
                className={mood === 'sleepy' || mood === 'surprised' ? undefined : 'animate-blink'}
                style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
              >
                <rect
                  x={side === -1 ? 77 : 137}
                  y="100"
                  width="26"
                  height="34"
                  rx="13"
                  fill={INK}
                />
              </g>
            </g>
          ))}

          {/* ^ ^ eyes for happy moods */}
          <g
            fill="none"
            strokeWidth="7"
            strokeLinecap="round"
            style={{
              ...ease(),
              stroke: INK,
              opacity: arc ? 1 : 0,
              transform: `translate(${gx}px, ${gy}px)`,
            }}
          >
            <path d="M78 122 Q90 104 102 122" />
            <path d="M138 122 Q150 104 162 122" />
          </g>

          {/* brows */}
          {([-1, 1] as const).map((side) => (
            <line
              key={side}
              x1={side === -1 ? 76 : 136}
              x2={side === -1 ? 104 : 164}
              y1="90"
              y2="90"
              strokeWidth="6"
              strokeLinecap="round"
              style={{
                ...ease(),
                stroke: INK,
                opacity: brow?.o ?? 0,
                transform: `translateY(${brow?.y ?? 6}px) rotate(${(brow?.r ?? 0) * side * -1}deg)`,
              }}
            />
          ))}

          {/* mouth: follows the voice while talking, otherwise shows the mood */}
          {talking ? (
            <rect
              x="108"
              y={150 - level * 9}
              width="24"
              height={5 + level * 18}
              rx={Math.min(12, 2.5 + level * 9)}
              fill={INK}
              style={{ transition: 'y 90ms ease-out, height 90ms ease-out' }}
            />
          ) : mouth === 'o' ? (
            <ellipse cx="120" cy="154" rx="8" ry="10" fill={INK} />
          ) : mouth === 'grin' ? (
            <path d="M102 146 Q120 172 138 146 Z" fill={INK} />
          ) : (
            <path
              d={MOUTH_PATHS[mouth]}
              fill="none"
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
              stroke={INK}
            />
          )}
        </g>

        {/* cheeks */}
        <g style={{ ...ease(400), opacity: arc || mood === 'listening' ? 0.55 : 0 }} fill="#fb7185">
          <ellipse cx="64" cy="146" rx="11" ry="6" />
          <ellipse cx="176" cy="146" rx="11" ry="6" />
        </g>

        {/* little symbols */}
        {mood === 'angry' ? (
          <g
            stroke="#ef4444"
            strokeWidth="5"
            strokeLinecap="round"
            fill="none"
            className="animate-pulse"
          >
            <path d="M190 52 q6 6 12 0" />
            <path d="M190 72 q6 -6 12 0" />
            <path d="M184 58 q-6 6 0 12" />
            <path d="M208 58 q6 6 0 12" />
          </g>
        ) : null}
        {mood === 'angry' || mood === 'furious' ? (
          <g fill="#cbd5e1" opacity="0.9" aria-hidden="true">
            {[
              { x: 14, y: 128, d: 0 },
              { x: 6, y: 112, d: 450 },
              { x: 226, y: 128, d: 220 },
              { x: 234, y: 112, d: 650 },
            ].map((puff) => (
              <circle
                key={`${puff.x}-${puff.y}`}
                cx={puff.x}
                cy={puff.y}
                r="7"
                className="animate-steam"
                style={{ animationDelay: `${puff.d}ms` }}
              />
            ))}
          </g>
        ) : null}
        {mood === 'surprised' ? (
          <path
            d="M202 92 q-9 13 0 18 q9 -5 0 -18 z"
            fill="#7dd3fc"
            stroke="#38bdf8"
            strokeWidth="2"
            className="animate-tear"
            aria-hidden="true"
          />
        ) : null}
        {mood === 'sad' ? (
          <path
            d="M70 140 q-6 10 0 14 q6 -4 0 -14 z"
            fill="#93c5fd"
            className="animate-tear"
            style={{ transformBox: 'fill-box' }}
          />
        ) : null}
        {mood === 'sleepy' ? (
          <g fill="#cbd5e1" fontFamily="ui-sans-serif, system-ui" fontWeight="800">
            <text
              x="196"
              y="58"
              fontSize="20"
              className="animate-steam"
              style={{ transformBox: 'fill-box' }}
            >
              z
            </text>
            <text
              x="210"
              y="38"
              fontSize="26"
              className="animate-steam"
              style={{ transformBox: 'fill-box', animationDelay: '0.7s' }}
            >
              Z
            </text>
          </g>
        ) : null}
        {mood === 'thinking' ? (
          <g fill="#c4b5fd">
            <circle cx="204" cy="50" r="5" className="animate-pulse" />
            <circle
              cx="216"
              cy="32"
              r="8"
              className="animate-pulse"
              style={{ animationDelay: '0.3s' }}
            />
          </g>
        ) : null}
        {mood === 'proud' || mood === 'laughing' ? (
          <g fill="#fde047">
            <path
              d="M200 46 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 z"
              className="animate-twinkle"
              style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
            />
            <path
              d="M34 60 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2 z"
              className="animate-twinkle"
              style={{
                transformBox: 'fill-box',
                transformOrigin: 'center',
                animationDelay: '0.4s',
              }}
            />
          </g>
        ) : null}
        {mood === 'surprised' ? (
          <path
            d="M206 34 L206 58 M206 68 L206 70"
            stroke="#67e8f9"
            strokeWidth="7"
            strokeLinecap="round"
          />
        ) : null}
      </g>
    </svg>
  );
}
