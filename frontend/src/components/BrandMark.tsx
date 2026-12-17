import { useId } from 'react'

interface BrandMarkProps {
  variant?: 'light' | 'dark'
  size?: number
  className?: string
}

/**
 * Official BizFlow AI Concept 2 emblem:
 * ascending multi-node business workflow rail anchored by the 4-point Diamond-Spark core.
 */
export function BrandMark({
  variant = 'dark',
  size = 40,
  className,
}: BrandMarkProps) {
  const uid = useId().replace(/:/g, '')
  const railId = `bf-rail-${uid}`
  const sparkId = `bf-spark-${uid}`
  const containerId = `bf-box-${uid}`

  const isDark = variant === 'dark'

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={containerId} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isDark ? '#232846' : '#F4F2FF'} />
          <stop offset="100%" stopColor={isDark ? '#2B3156' : '#ECE8FF'} />
        </linearGradient>
        <linearGradient id={railId} x1="11" y1="36" x2="37" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isDark ? '#5445B5' : '#181C32'} />
          <stop offset="55%" stopColor={isDark ? '#8272EF' : '#5445B5'} />
          <stop offset="100%" stopColor={isDark ? '#C3B8FF' : '#8272EF'} />
        </linearGradient>
        <linearGradient id={sparkId} x1="14" y1="14" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isDark ? '#C3B8FF' : '#8272EF'} />
          <stop offset="100%" stopColor={isDark ? '#8272EF' : '#5445B5'} />
        </linearGradient>
      </defs>

      <rect
        x="1"
        y="1"
        width="46"
        height="46"
        rx="12"
        fill={`url(#${containerId})`}
        stroke={isDark ? 'rgba(130, 114, 239, 0.35)' : '#E0DCF9'}
        strokeWidth="1.2"
      />

      <line
        x1="12"
        y1="15.5"
        x2="35.5"
        y2="34"
        stroke={isDark ? '#8272EF' : '#5445B5'}
        strokeOpacity={isDark ? '0.45' : '0.32'}
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <line
        x1="12.5"
        y1="35.5"
        x2="36"
        y2="13"
        stroke={`url(#${railId})`}
        strokeWidth="4.6"
        strokeLinecap="round"
      />

      <circle cx="12" cy="15.5" r="3" fill={isDark ? '#8272EF' : '#8272EF'} fillOpacity={isDark ? '0.78' : '0.68'} />
      <circle cx="35.5" cy="34" r="3" fill={isDark ? '#C3B8FF' : '#5445B5'} fillOpacity={isDark ? '0.62' : '0.58'} />
      <circle cx="12.5" cy="35.5" r="4.2" fill={isDark ? '#FFFFFF' : '#181C32'} />
      <circle cx="36" cy="13" r="4.5" fill="#8272EF" />

      <path
        d="M24 12.5 L26.9 21.1 L35.5 24 L26.9 26.9 L24 35.5 L21.1 26.9 L12.5 24 L21.1 21.1 Z"
        fill={`url(#${sparkId})`}
      />
      <circle cx="24" cy="24" r="2.2" fill={isDark ? '#181C32' : '#FFFFFF'} />
    </svg>
  )
}
