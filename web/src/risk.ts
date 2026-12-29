import type { Measure, Risk } from './api'

/** The five levels, in order. One colour means one level everywhere: cards, routes and heatmap. */
export const LEVELS: { label: string; color: string; ink: string }[] = [
  { label: 'Low', color: '#2e9d5c', ink: '#fff' },
  { label: 'Moderate', color: '#f0c419', ink: '#1d2733' },
  { label: 'High', color: '#ef7d1a', ink: '#1d2733' },
  { label: 'Severe', color: '#cc2936', ink: '#fff' },
  { label: 'No travel', color: '#4b1d6b', ink: '#fff' },
]

export const MEASURES: Record<Measure, { label: string; unit: string }> = {
  risk: { label: 'Risk', unit: '' },
  wind: { label: 'Wind', unit: 'mph' },
  rain: { label: 'Rain', unit: 'in/hr' },
  snow: { label: 'Snow', unit: 'in/hr' },
}

const CAUSES = { wind: 'wind', rain: 'rain', snow: 'snow', '': '' }

/** "Severe: wind, and the load is over 40,000 lb" in as few words as possible. */
export function riskReason(point: { risk: Risk; cause: keyof typeof CAUSES; load_rule: boolean }) {
  if (!point.cause) return 'Wind, rain and snow are all in the low range.'
  const cause = CAUSES[point.cause]
  return point.load_rule
    ? `Because of the ${cause}, raised one level or more for this load weight.`
    : `Because of the ${cause}.`
}
