import core from './en/core.json';
import route from './en/route.json';
import pace from './en/pace.json';
import music from './en/music.json';
import fuel from './en/fuel.json';
import plan from './en/plan.json';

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
