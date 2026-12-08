export default function UniversityCrest({ size = 40 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="48" height="48" rx="14" fill="url(#crest-grad)" />
      <path
        d="M24 10L11 16.5L24 23L37 16.5L24 10Z"
        fill="#FFFFFF"
        fillOpacity="0.96"
      />
      <path
        d="M15 21.5V29.2C15 31.8 19.03 34.5 24 34.5C28.97 34.5 33 31.8 33 29.2V21.5L24 26L15 21.5Z"
        fill="#FFFFFF"
        fillOpacity="0.88"
      />
      <path
        d="M36 18.5V28"
        stroke="#DBEAFE"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="36" cy="29.5" r="2" fill="#93C5FD" />
      <defs>
        <linearGradient id="crest-grad" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4B89DC" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
      </defs>
    </svg>
  )
}
