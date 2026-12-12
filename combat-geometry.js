import { W,H } from './map.js';
import { SWEEP_HALF_ANGLE } from './data.js';
import { clamp,clearLine,dashEndpoint } from './navigation.js';

export function skillFootprint(source,skill,target,manual=false) {
  const {x,y}=source,{mode,range,radius}=skill;
  const dx=target?target.x-x:0,dy=target?target.y-y:0;
  const distance=target?Math.hypot(dx,dy):range;
  const angle=target&&distance>2?Math.atan2(dy,dx):source.face;
  if (mode==='sweep') return {form:'sweep',x,y,angle,radius:range,cover:true};
  if (mode==='line') return {form:'line',x,y,angle,range,radius,cover:true};
  if (mode==='dash') {
    const length=manual?Math.min(distance,range):target?clamp(distance-15,42,range):range;
    const landing=dashEndpoint(source,angle,length);
    return {form:'circle',x:landing.x,y:landing.y,radius};
  }
  if (!range) return {form:'circle',x,y,radius};
  const travel=Math.min(distance,range);
  return {form:'circle',x:clamp(x+Math.cos(angle)*travel,10,W-10),y:clamp(y+Math.sin(angle)*travel,10,H-10),radius};
}

export function withinFootprint(area,target) {
  const dx=target.x-area.x,dy=target.y-area.y,r=target.r||0;
  if (area.form==='line') {
    const cos=Math.cos(area.angle),sin=Math.sin(area.angle);
    const along=dx*cos+dy*sin;
    if (along < -r || along > area.range+r || Math.abs(dx*sin-dy*cos)>area.radius+r) return false;
  } else {
    if (dx*dx+dy*dy>(area.radius+r)**2) return false;
    if (area.form==='sweep'&&(dx||dy)&&Math.cos(Math.atan2(dy,dx)-area.angle)<=Math.cos(SWEEP_HALF_ANGLE)) return false;
  }
  return !area.cover||clearLine(area,target,0);
}

export function pendingWarning(job,time) {
  return !job.done&&time>=job.warnAt&&time<job.at&&job.source.hp>0&&job.source.life===job.life;
}
