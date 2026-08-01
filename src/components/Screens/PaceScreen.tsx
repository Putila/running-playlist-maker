import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import PaceCompare from '../Pace/PaceCompare.tsx';
import PacePlan from '../Pace/PacePlan.tsx';
import './PaceScreen.css';

type PaceView = 'plan' | 'compare';

/**
 * The Pace tab.
 *
 * Split in two because the questions are different: Plan settles one race in
 * detail, Compare weighs three against each other. Sharing a screen would mean
 * a runner scrolling past the scenario ladder every time they wanted to nudge a
 * single kilometer.
 */
export default function PaceScreen() {
  const { t } = useTranslation();
  const [view, setView] = useState<PaceView>('plan');

  const views: SegmentedOption<PaceView>[] = useMemo(
    () => [
      { value: 'plan', label: t('pace.view.plan'), icon: 'stopwatch' },
      { value: 'compare', label: t('pace.view.compare'), icon: 'activity' },
    ],
    [t],
  );

  return (
    <div className="pace-screen">
      <Segmented
        options={views}
        value={view}
        onChange={setView}
        ariaLabel={t('pace.view.ariaLabel')}
      />
      {view === 'plan' ? <PacePlan /> : <PaceCompare />}
    </div>
  );
}
