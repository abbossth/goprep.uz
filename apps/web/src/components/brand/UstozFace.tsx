import type { CSSProperties } from 'react';
import { cn } from '@goprep/ui';
import type { OwlMood } from './UstozOwl';

/** Everything UstozOwl understands, plus a dozing face for long silences. */
export type FaceMood = OwlMood | 'sleepy';

/** Little idle habits: chewing gum, blowing a bubble, the pop, and a burp. */
export type FaceQuirk = 'chew' | 'bubble' | 'pop' | 'burp';

const QUIRK_EYES: Record<
  FaceQuirk,
  { x: number; y: number; r: number; sx: number; sy: number } | null
> = {
  chew: null,
  bubble: { x: 3, y: 5, r: 0, sx: 0.95, sy: 0.95 },
  pop: { x: 0, y: 2, r: 0, sx: 1.1, sy: 0.12 },
  burp: { x: 0, y: 3, r: 0, sx: 1.05, sy: 0.5 },
};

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

/** Fine, voice-driven detail on top of the mood (all optional, all small). */
export interface FaceLive {
  /** −1…1: brows up (emphasis, suspense) or down. */
  browLift?: number;
  /** −0.3…0.6: eyelids lower for slow, deadpan speech; negative opens the eyes wide. */
  lid?: number;
  /** 0–1: lips spread for bright vowels (i, e). */
  wide?: number;
  /** 0–1: lips rounded for dark vowels (o, u). */
  round?: number;
}

export function UstozFace({
  size = 120,
  mood = 'idle',
  mouthOpen,
  live,
  look,
  quirk = null,
  className,
  title = 'Ustoz AI',
}: {
  /** An idle habit to play over the mood (ignored while talking). */
  quirk?: FaceQuirk | null;
  size?: number;
  mood?: FaceMood;
  /** 0–1 live voice level: opens the mouth while speaking. */
  mouthOpen?: number;
  /** Voice-driven brows, eyelids and lip shape while talking. */
  live?: FaceLive;
  /** Extra gaze offset (about −10…10) so the eyes follow things. */
  look?: { x: number; y: number };
  className?: string;
  title?: string;
}) {
  const color = COLORS[mood];
  const talkingNow = mouthOpen !== undefined && mouthOpen > 0.02;
  const activeQuirk = talkingNow ? null : quirk;
  const quirkEye = activeQuirk ? QUIRK_EYES[activeQuirk] : null;
  const eye = quirkEye ?? EYES[mood];
  const arc = ARC_EYES.has(mood) && !quirkEye;
  const brow = BROWS[mood];
  const talking = talkingNow;
  const mouth = MOUTH[mood];
  const gx = (look?.x ?? 0) * 0.8;
  const gy = (look?.y ?? 0) * 0.8;
  const level = Math.min(1, Math.max(0, mouthOpen ?? 0));
  const clamp = (v: number | undefined, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, v ?? 0));
  const browLift = clamp(live?.browLift, -1, 1);
  const lid = clamp(live?.lid, -0.3, 0.6);
  const wide = clamp(live?.wide, 0, 1);
  const round = clamp(live?.round, 0, 1);
  // Lips: spread for i/e, pursed and taller for o/u, open with the voice.
  const lipW = 24 + wide * 12 - round * 10;
  const lipH = 5 + level * 18 + round * level * 6;

  const bodyAnimation =
    mood === 'furious'
      ? 'animate-shake'
      : mood === 'laughing'
        ? 'animate-laugh'
        : mood === 'sleepy'
          ? 'animate-doze'
          : 'animate-float';

  const eyeTransform = (side: -1 | 1) =>
    `translate(${(activeQuirk === 'bubble' ? -side * eye.x : eye.x) + gx}px, ${eye.y + gy}px) rotate(${-eye.r * side}deg) scale(${eye.sx}, ${eye.sy * (1 - lid * 0.6)})`;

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
          strokeWidth="4.5"
          style={{ ...ease(400), filter: `drop-shadow(0 6px 18px ${color}40)` }}
        />

        {/* doppi: a black Chust cap with white pepper motifs, sitting on the top edge */}
        <g
          style={{
            ...ease(400),
            transform: `rotate(${mood === 'furious' ? -12 : mood === 'surprised' ? 5 : mood === 'sleepy' ? -14 : -6}deg) translateY(${mood === 'surprised' ? -10 : mood === 'furious' ? -6 : 0}px)`,
            transformOrigin: '120px 62px',
          }}
        >
          <path d="M74 64 L81 32 Q120 20 159 32 L166 64 Z" fill="#0b0f19" />
          <rect x="74" y="62" width="92" height="5" rx="2.5" fill="#f8fafc" />
          <g fill="none" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round">
            <path d="M101 54 q2 -10 8 -13" />
            <path d="M131 54 q2 -10 8 -13" />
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
                  x={side === -1 ? 79 : 139}
                  y="104"
                  width="22"
                  height="28"
                  rx="11"
                  fill={INK}
                />
                {/* a tiny catch-light keeps the eyes alive */}
                <circle cx={side === -1 ? 86 : 146} cy="112" r="3.2" fill="#ffffff" opacity="0.9" />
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
                ...ease(live ? 160 : 420),
                stroke: INK,
                // Calm faces hide the brows; a voice accent flashes them up for a moment.
                opacity: brow?.o ?? Math.min(0.9, Math.max(0, browLift) * 1.6),
                transform: `translateY(${(brow?.y ?? 2) - browLift * 7}px) rotate(${(brow?.r ?? 0) * side * -1}deg)`,
              }}
            />
          ))}

          {/* mouth: follows the voice while talking, otherwise shows the mood */}
          {!talking && activeQuirk ? (
            <QuirkMouth quirk={activeQuirk} />
          ) : talking ? (
            <rect
              x={120 - lipW / 2}
              y={150 - lipH / 2 + 2.5}
              width={lipW}
              height={lipH}
              rx={Math.min(lipW / 2, lipH / 2, 2.5 + level * 9 + round * 6)}
              fill={INK}
              style={{
                transition:
                  'x 90ms ease-out, y 90ms ease-out, width 90ms ease-out, height 90ms ease-out',
              }}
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

        {activeQuirk ? <QuirkEffects quirk={activeQuirk} /> : null}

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

function QuirkMouth({ quirk }: { quirk: FaceQuirk }) {
  if (quirk === 'chew') {
    return (
      <path
        d="M112 151 Q120 156 128 151"
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        stroke={INK}
        className="animate-chew"
      />
    );
  }
  if (quirk === 'burp') {
    return <ellipse cx="120" cy="153" rx="7" ry="8" fill={INK} className="animate-burp-mouth" />;
  }
  // bubble and pop: lips pursed around the gum
  return <ellipse cx="120" cy="152" rx="5" ry="4" fill={INK} />;
}

function QuirkEffects({ quirk }: { quirk: FaceQuirk }) {
  if (quirk === 'bubble') {
    return (
      <g className="animate-bubble" aria-hidden="true">
        <circle cx="120" cy="174" r="26" fill="#f9a8d4" stroke="#f472b6" strokeWidth="2.5" />
        <ellipse
          cx="110"
          cy="164"
          rx="7"
          ry="4.5"
          fill="#fff"
          opacity="0.7"
          transform="rotate(-30 110 164)"
        />
      </g>
    );
  }
  if (quirk === 'pop') {
    return (
      <g fill="#f472b6" aria-hidden="true">
        {[
          [92, 160, -20],
          [148, 162, 25],
          [104, 186, -60],
          [138, 188, 60],
          [120, 196, 90],
        ].map(([x, y, r]) => (
          <ellipse
            key={`${x}-${y}`}
            cx={x}
            cy={y}
            rx="7"
            ry="4"
            transform={`rotate(${r} ${x} ${y})`}
            className="animate-pop"
          />
        ))}
      </g>
    );
  }
  if (quirk === 'burp') {
    return (
      <g fill="#e2e8f0" aria-hidden="true" className="animate-puff">
        <circle cx="146" cy="160" r="7" />
        <circle cx="156" cy="152" r="9" />
        <circle cx="168" cy="146" r="6" />
      </g>
    );
  }
  return null;
}
