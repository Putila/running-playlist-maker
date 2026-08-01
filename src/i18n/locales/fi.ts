import core from './fi/core.json';
import route from './fi/route.json';
import pace from './fi/pace.json';
import music from './fi/music.json';
import fuel from './fi/fuel.json';
import plan from './fi/plan.json';

/**
 * One namespace per file, so each area of the app can be translated without
 * touching anyone else's strings — and so a merge never has to reconcile one
 * enormous JSON object.
 */
export default {
  ...core,
  route,
  pace,
  music,
  fuel,
  plan,
};
