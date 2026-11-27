// Fixed backdrop: night sky, stars, aurora, moon and layered mountains. Original artwork.

// Deterministic pseudo-random stars so server and client markup always match.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const rand = seeded(20261127);
const STARS = Array.from({ length: 140 }, () => ({
  x: Math.round(rand() * 1440),
  y: Math.round(rand() * 520),
  r: Number((0.4 + rand() * 1.2).toFixed(2)),
  o: Number((0.35 + rand() * 0.65).toFixed(2)),
}));

// Pine silhouettes along the nearest ridge.
const PINES = Array.from({ length: 46 }, (_, i) => {
  const x = i * 32 + Math.round(rand() * 18);
  const h = 22 + Math.round(rand() * 30);
  const base = 312 + Math.round(Math.sin(i / 3) * 8);
  return { x, h, base };
});

export function Sky() {
  return (
    <div className="sky" aria-hidden>
      <svg className="starfield" viewBox="0 0 1440 560" preserveAspectRatio="xMidYMin slice">
        {STARS.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fffaf0" opacity={s.o} className={i % 9 === 0 ? "twinkle" : undefined} />
        ))}
      </svg>
      <div className="moon" />
      <div className="aurora aurora-1" />
      <div className="aurora aurora-2" />
      <svg className="mountains" viewBox="0 0 1440 360" preserveAspectRatio="xMidYMax slice">
        {/* far range with snow caps */}
        <path
          d="M0 360V214l92-52 78 30 92-82 70 40 80-62 92 82 88-52 70 32 102-82 88 80 82-32 80 42 92-72 88 62 82-32 88 52 82-42v234z"
          fill="#2a4459"
        />
        <g fill="#d9e3eb" opacity="0.75">
          <path d="M262 110l20 20-11-3-9 9-10-10-9 3z" />
          <path d="M412 88l21 22-12-4-9 10-10-10-10 3z" />
          <path d="M762 68l25 27-14-4-11 11-12-11-12 4z" />
          <path d="M1102 88l22 23-12-4-10 10-10-9-10 3z" />
          <path d="M594 118l17 18-10-3-7 7-8-7-8 2z" />
        </g>
        {/* middle range */}
        <path
          d="M0 360V252l120-50 100 40 120-60 110 55 110-45 120 55 120-70 120 65 120-45 120 55 120-45 160 40v128z"
          fill="#182b3c"
        />
        {/* near ridge + pines */}
        <path d="M0 360V300q180-30 360-5t360-5 360 10 360-15v75z" fill="#0b141d" />
        <g fill="#0b141d">
          {PINES.map((p, i) => (
            <path
              key={i}
              d={`M${p.x} ${p.base - p.h}l${p.h * 0.32} ${p.h * 0.55}h-${p.h * 0.12}l${p.h * 0.2} ${p.h * 0.45}h-${p.h * 0.8}l${p.h * 0.2}-${p.h * 0.45}h-${p.h * 0.12}z`}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
