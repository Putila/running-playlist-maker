import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import type { FoodPortion } from '../../utils/fueling.ts';
import { resolveFuelMessage } from './fuelFormat.ts';

interface FoodListProps {
  foods: FoodPortion[];
}

/**
 * Example portions that add up to a day's carbohydrate target. Twelve food rows
 * would bury the number they illustrate, so the list stays folded away until it
 * is actually being used for a shopping trip.
 */
export default function FoodList({ foods }: FoodListProps) {
  const { t } = useTranslation();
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
        {open
          ? t('fuel.foodList.hide')
          : t('fuel.foodList.show', { count: foods.length })}
      </button>
      {open && (
        <ul className="fuel-food-list">
          {foods.map((food) => {
            const portion = resolveFuelMessage(t, food.portion);
            return (
              <li className="fuel-food" key={food.name.id}>
                <span className="fuel-food-text">
                  <span className="fuel-food-name">
                    {resolveFuelMessage(t, food.name)}
                  </span>
                  <span className="fuel-food-portion">
                    {food.servings > 1
                      ? t('fuel.foods.repeatedPortion', {
                          servings: food.servings,
                          portion,
                        })
                      : portion}
                  </span>
                </span>
                <span className="fuel-food-carbs num">
                  {t('fuel.foodList.carbGrams', { grams: food.carbGrams })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
