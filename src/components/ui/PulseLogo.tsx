import { useId } from "react";

interface PulseLogoProps {
  className?: string;
}

export function PulseLogo({ className = "h-6 w-6 shrink-0" }: PulseLogoProps) {
  const gradientId = useId();

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      fill="none"
      className={className}
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="6"
          y1="22"
          x2="25"
          y2="9"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#6EE7B7" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="28" height="28" rx="8" fill="#0E1715" />
      <rect
        x="2.5"
        y="2.5"
        width="27"
        height="27"
        rx="7.5"
        stroke="#34D399"
        strokeOpacity="0.24"
      />
      <path
        d="M6.5 19H10.8L14.2 13L17.4 22.2L20.1 13.8"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M22.7 15.2L24 19H25.8"
        stroke="#34D399"
        strokeOpacity="0.55"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="21.3"
        y="7.1"
        width="4.3"
        height="4.3"
        rx="1"
        transform="rotate(45 21.3 7.1)"
        fill="#ECFDF5"
      />
    </svg>
  );
}
