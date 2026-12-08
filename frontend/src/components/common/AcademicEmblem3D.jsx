export default function AcademicEmblem3D({ size = 84 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="drop-shadow-xl"
    >
      <defs>
        <linearGradient id="emblem-top" x1="16" y1="8" x2="64" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="55%" stopColor="#60A5FA" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
        <linearGradient id="emblem-left" x1="12" y1="22" x2="40" y2="74" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4B89DC" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id="emblem-right" x1="40" y1="34" x2="68" y2="70" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
      </defs>

      {/* Isometric 3D Shield / Cube Body */}
      <path d="M40 8L68 22L40 36L12 22L40 8Z" fill="url(#emblem-top)" />
      <path
        d="M12 22L40 36V72C24.5 67.2 12 56.5 12 42.5V22Z"
        fill="url(#emblem-left)"
      />
      <path
        d="M68 22L40 36V72C55.5 67.2 68 56.5 68 42.5V22Z"
        fill="url(#emblem-right)"
      />

      {/* Specular Isometric Bevels */}
      <path
        d="M12 22L40 36L68 22"
        stroke="#E0F2FE"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M40 36V71" stroke="#93C5FD" strokeWidth="1.6" strokeOpacity="0.7" />

      {/* Top Specular Cap Crest */}
      <path d="M40 15.5L26 22.5L40 29.5L54 22.5L40 15.5Z" fill="#FFFFFF" fillOpacity="0.95" />

      {/* Inner Emblem Accent */}
      <path
        d="M29 44L40 49.5L51 44V52.5C51 55.6 46.1 58.6 40 58.6C33.9 58.6 29 55.6 29 52.5V44Z"
        fill="#FFFFFF"
        fillOpacity="0.92"
      />
    </svg>
  )
}
