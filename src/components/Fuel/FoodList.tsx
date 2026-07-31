import { useState } from 'react';

import Icon from '../ui/Icon.tsx';
import type { FoodPortion } from '../../utils/fueling.ts';

interface FoodListProps {
  foods: FoodPortion[];
}

/**
 * Example portions that add up to a day's carbohydrate target. Twelve food rows
 * would bury the number they illustrate, so the list stays folded away until it
 * is actually being used for a shopping trip.
 */
export default function FoodList({ foods }: FoodListProps) {
  const [open, setOpen] = useState(false);

  if (foods.length === 0) return null;

  return (
    <div className="fuel-foods">
      <button
        type="button"
        className="btn btn-ghost btn-block"
        aria-expanded={open}
        onClick={() => setOpen((previous) => !previous)}
      >
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} />
        {open ? 'Hide example foods' : `Show example foods (${foods.length})`}
      </button>
      {open && (
        <ul className="fuel-food-list">
          {foods.map((food) => (
            <li className="fuel-food" key={`${food.name}-${food.portion}`}>
              <span className="fuel-food-text">
                <span className="fuel-food-name">{food.name}</span>
                <span className="fuel-food-portion">{food.portion}</span>
              </span>
              <span className="fuel-food-carbs num">{food.carbGrams} g</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
