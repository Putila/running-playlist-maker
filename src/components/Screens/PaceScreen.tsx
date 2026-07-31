import { useState } from 'react';

import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import PaceCompare from '../Pace/PaceCompare.tsx';
import PacePlan from '../Pace/PacePlan.tsx';
import './PaceScreen.css';

type PaceView = 'plan' | 'compare';

const VIEWS: SegmentedOption<PaceView>[] = [
  { value: 'plan', label: 'Plan', icon: 'stopwatch' },
  { value: 'compare', label: 'Compare', icon: 'activity' },
];

/**
 * The Pace tab.
 *
 * Split in two because the questions are different: Plan settles one race in
 * detail, Compare weighs three against each other. Sharing a screen would mean
 * a runner scrolling past the scenario ladder every time they wanted to nudge a
 * single kilometer.
 */
export default function PaceScreen() {
  const [view, setView] = useState<PaceView>('plan');

  return (
    <div className="pace-screen">
      <Segmented
        options={VIEWS}
        value={view}
        onChange={setView}
        ariaLabel="Pace view"
      />
      {view === 'plan' ? <PacePlan /> : <PaceCompare />}
    </div>
  );
}
