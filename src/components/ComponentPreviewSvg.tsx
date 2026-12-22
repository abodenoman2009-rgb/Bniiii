import type { ElementCategory } from '../types/studio';

export function ComponentPreviewSvg({ category, className = 'w-12 h-12' }: { category: ElementCategory; className?: string }) {
  switch (category) {
    case 'foundations':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <polygon points="32,26 56,38 32,50 8,38" fill="#64748B" />
          <polygon points="8,38 32,50 32,56 8,44" fill="#475569" />
          <polygon points="56,38 32,50 32,56 56,44" fill="#334155" />
          <polygon points="32,18 46,25 32,32 18,25" fill="#94A3B8" />
          <polygon points="18,25 32,32 32,40 18,33" fill="#64748B" />
          <polygon points="46,25 32,32 32,40 46,33" fill="#475569" />
        </svg>
      );
    case 'columns':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <polygon points="32,8 42,13 32,18 22,13" fill="#CBD5E1" />
          <polygon points="22,13 32,18 32,52 22,47" fill="#64748B" />
          <polygon points="42,13 32,18 32,52 42,47" fill="#94A3B8" />
          <polygon points="18,48 32,55 46,48 46,52 32,59 18,52" fill="#475569" />
        </svg>
      );
    case 'walls':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <polygon points="10,24 46,12 54,16 18,28" fill="#E2E8F0" />
          <polygon points="18,28 54,16 54,44 18,56" fill="#CBD5E1" />
          <polygon points="10,24 18,28 18,56 10,52" fill="#64748B" />
          <path d="M18 37L54 25M18 46L54 34M30 24V52M42 20V48" stroke="#94A3B8" strokeWidth="1.2" />
        </svg>
      );
    case 'beams':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <polygon points="6,26 48,14 58,19 16,31" fill="#94A3B8" />
          <polygon points="16,31 58,19 58,31 16,43" fill="#3B82F6" />
          <polygon points="6,26 16,31 16,43 6,38" fill="#1D4ED8" />
        </svg>
      );
    case 'slabs':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <polygon points="32,16 58,29 32,42 6,29" fill="#CBD5E1" />
          <polygon points="6,29 32,42 32,49 6,36" fill="#64748B" />
          <polygon points="58,29 32,42 32,49 58,36" fill="#94A3B8" />
        </svg>
      );
    case 'roofs':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <polygon points="32,10 56,28 32,40 8,28" fill="#B45338" />
          <polygon points="32,10 56,28 56,33 32,45" fill="#9A3F29" opacity="0.2" />
          <polygon points="8,28 32,40 32,50 8,38" fill="#E2E8F0" />
          <polygon points="56,28 32,40 32,50 56,38" fill="#CBD5E1" />
        </svg>
      );
    case 'stairs':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <path d="M10 48H20V40H30V32H40V24H54V52H10Z" fill="#94A3B8" />
          <path d="M10 48H20V40H30V32H40V24H54" stroke="#1E293B" strokeWidth="2.5" strokeLinejoin="round" />
        </svg>
      );
    case 'openings':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <rect x="14" y="10" width="36" height="44" rx="2" fill="#334155" />
          <rect x="19" y="15" width="12" height="34" fill="#93C5FD" />
          <rect x="33" y="15" width="12" height="34" fill="#BAE6FD" />
          <line x1="12" y1="54" x2="52" y2="54" stroke="#64748B" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case 'steel':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <path d="M12 46L32 18L52 46H12Z" stroke="#6B4E3D" strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M22 46L32 28L42 46M32 18V46" stroke="#94A3B8" strokeWidth="2" />
        </svg>
      );
    case 'mep':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <rect x="18" y="14" width="28" height="32" rx="6" fill="#CBD5E1" stroke="#475569" strokeWidth="2" />
          <line x1="22" y1="46" x2="22" y2="56" stroke="#334155" strokeWidth="3" />
          <line x1="42" y1="46" x2="42" y2="56" stroke="#334155" strokeWidth="3" />
          <path d="M10 30H18M46 30H54" stroke="#2563EB" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'exterior':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <rect x="8" y="20" width="48" height="28" fill="#CBD5E1" />
          <path d="M16 20V48M24 20V48M32 20V48M40 20V48M48 20V48" stroke="#334155" strokeWidth="2.5" />
          <rect x="6" y="46" width="52" height="6" fill="#64748B" />
        </svg>
      );
    case 'landscape':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <rect x="29" y="34" width="6" height="20" fill="#6B4F37" />
          <circle cx="32" cy="26" r="14" fill="#4F7D3E" />
          <circle cx="22" cy="30" r="8" fill="#60934D" />
          <circle cx="42" cy="30" r="8" fill="#60934D" />
          <ellipse cx="32" cy="54" rx="18" ry="4" fill="#94A3B8" opacity="0.4" />
        </svg>
      );
  }
}

export function TemplatePreviewSvg({
  category,
  floors,
  accentColor,
}: {
  category: 'residential' | 'commercial' | 'industrial' | 'structural';
  floors: number;
  accentColor: string;
}) {
  if (category === 'structural') {
    return (
      <svg viewBox="0 0 220 120" className="w-full h-full">
        <rect width="220" height="120" fill="#EFF6FF" />
        <g stroke="#334155" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M50 96V38M110 104V46M170 96V38" />
          <path d="M50 38L110 46L170 38" stroke="#2563EB" strokeWidth="4" />
          <path d="M50 67L110 75L170 67" stroke="#64748B" strokeWidth="3.5" />
          <path d="M50 38L110 24L170 38" stroke="#1D4ED8" strokeWidth="3" fill="none" />
          <path d="M110 24V46" stroke="#1D4ED8" strokeWidth="2.5" />
        </g>
        <g fill="#475569">
          <rect x="40" y="94" width="20" height="8" rx="1" />
          <rect x="100" y="102" width="20" height="8" rx="1" />
          <rect x="160" y="94" width="20" height="8" rx="1" />
        </g>
      </svg>
    );
  }

  if (category === 'industrial') {
    return (
      <svg viewBox="0 0 220 120" className="w-full h-full">
        <rect width="220" height="120" fill="#F1F5F9" />
        <polygon points="35,96 110,110 110,56 35,44" fill="#94A3B8" />
        <polygon points="110,110 185,96 185,44 110,56" fill="#CBD5E1" />
        <polygon points="35,44 72,22 148,16 110,56" fill={accentColor} />
        <polygon points="110,56 148,16 185,44" fill="#334155" />
        <rect x="128" y="72" width="24" height="32" fill="#1E293B" />
        <rect x="158" y="74" width="18" height="26" fill="#1E293B" />
      </svg>
    );
  }

  if (category === 'commercial') {
    return (
      <svg viewBox="0 0 220 120" className="w-full h-full">
        <rect width="220" height="120" fill="#F0F9FF" />
        <polygon points="48,100 110,114 110,24 48,36" fill="#334155" />
        <polygon points="110,114 172,100 172,36 110,24" fill="#0F766E" />
        {[0, 1, 2].map((r) => (
          <g key={r}>
            <polygon points={`56,${44 + r * 19} 102,${36 + r * 19} 102,${49 + r * 19} 56,${57 + r * 19}`} fill="#BAE6FD" opacity="0.85" />
            <polygon points={`118,${36 + r * 19} 164,${44 + r * 19} 164,${57 + r * 19} 118,${49 + r * 19}`} fill="#99F6E4" opacity="0.7" />
          </g>
        ))}
      </svg>
    );
  }

  // Residential
  const stack = Math.min(4, Math.max(1, floors));
  const bodyTop = stack >= 3 ? 20 : stack === 2 ? 32 : 52;
  return (
    <svg viewBox="0 0 220 120" className="w-full h-full">
      <rect width="220" height="120" fill="#F8FAFC" />
      <ellipse cx="110" cy="103" rx="82" ry="9" fill="#CBD5E1" opacity="0.6" />
      <polygon points={`46,96 110,108 110,${bodyTop + 12} 46,${bodyTop}`} fill="#E2E8F0" />
      <polygon points={`110,108 174,96 174,${bodyTop} 110,${bodyTop + 12}`} fill="#CBD5E1" />
      <polygon points={`42,${bodyTop + 2} 110,${bodyTop - 16} 178,${bodyTop + 2} 110,${bodyTop + 16}`} fill={accentColor} />
      <rect x="64" y="76" width="16" height="22" fill="#5E3D28" />
      <rect x="128" y="68" width="28" height="16" fill="#93C5FD" />
      {stack >= 2 && <rect x="124" y="46" width="32" height="14" fill="#3B6F8C" />}
      {stack >= 2 && <rect x="62" y="48" width="24" height="12" fill="#BAE6FD" />}
    </svg>
  );
}
