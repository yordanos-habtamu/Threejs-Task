export function BrandMark({
  size = 24,
  showWordmark = true,
}: {
  size?: number;
  showWordmark?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="14" fill="#111114" />
        <rect x="1.5" y="1.5" width="61" height="61" rx="12.5" stroke="#27272A" strokeWidth="2.5" />
        <path
          d="M32 11L50 21.5V42.5L32 53L14 42.5V21.5L32 11Z"
          stroke="#F4F4F5"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <path d="M32 11L50 21.5L32 32L14 21.5L32 11Z" fill="#E8833A" fillOpacity="0.24" />
        <path d="M32 32V53" stroke="#F4F4F5" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M32 32L50 21.5" stroke="#E8833A" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M32 32L14 21.5" stroke="#F4F4F5" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="32" cy="32" r="3.2" fill="#E8833A" />
      </svg>
      {showWordmark && (
        <span className="text-[15px] font-semibold tracking-[0.14em] text-zinc-100">
          TESSEL
        </span>
      )}
    </span>
  );
}
