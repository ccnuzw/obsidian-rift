export const SCOUT_DURATION=18;
export const SCOUT_COOLDOWN=42;
export const SCOUT_RADIUS=190;

const radii={hero:305,minion:218,tower:245,core:315};
export function visionRadius(source) { return radii[source.kind] || 0; }
export function withinRadius(source,point,radius) {
  const dx=source.x-point.x,dy=source.y-point.y;
  return dx*dx+dy*dy<=radius*radius;
}
export function inSight(entities,team,point,scout) {
  if (scout&&withinRadius(scout,point,SCOUT_RADIUS)) return true;
  for (const e of entities) {
    if (e.team!==team||e.hp<=0) continue;
    const r=visionRadius(e);
    if (r&&withinRadius(e,point,r)) return true;
  }
  return false;
}
