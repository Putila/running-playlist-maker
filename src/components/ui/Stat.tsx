export type StatTone = 'default' | 'accent' | 'water' | 'carb' | 'plan';

interface StatProps {
  label: string;
  value: string;
  sub?: string;
  tone?: StatTone;
}

const TONE_CLASS: Record<StatTone, string> = {
  default: '',
  accent: 'stat-accent',
  water: 'stat-water',
  carb: 'stat-carb',
  plan: 'stat-plan',
};

/**
 * One key number with its label. Used in grids so the important figures on a
 * screen are scannable without reading prose.
 */
export default function Stat({ label, value, sub, tone = 'default' }: StatProps) {
  return (
    <div className={`stat ${TONE_CLASS[tone]}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  );
}
