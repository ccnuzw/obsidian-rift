import { BLUE,RED,HEROES,DIFFICULTIES } from './data.js';
import { W,H } from './map.js';

export const RESULT_FIELDS=[['earned','获得金币'],['towers','己方拆塔'],['damage','总伤害'],['minions','小兵补刀'],['monsters','己方野怪击杀'],['level','英雄等级']];
const validCount=n=>Number.isSafeInteger(n)&&n>=0;

export function matchResult(game) {
  if (game.riverDrill||game.phase!=='ended'||(game.winner!==BLUE&&game.winner!==RED)) return null;
  const stats=Object.fromEntries(RESULT_FIELDS.map(([key])=>[key,Math.floor(key==='level'?game.level:game.stats[key])]));
  return {time:game.time,hero:game.player.type,kda:[...game.kda],win:game.winner===BLUE,
    training:game.training,difficulty:DIFFICULTIES.indexOf(game.difficulty),stats,timeline:game.timeline.slice()};
}

export function readResults(data) {
  if (!Array.isArray(data)) return [];
  const records=[];
  for (const entry of data) {
    if (records.length===6) break;
    if (!entry||!Number.isFinite(entry.time)||entry.time<0||!validCount(entry.hero)||!HEROES[entry.hero]||typeof entry.win!=='boolean'||!Array.isArray(entry.kda)||entry.kda.length!==3||!entry.kda.every(validCount)) continue;
    const {time,hero,kda,win}=entry;
    const stats=entry.stats&&RESULT_FIELDS.every(([key])=>validCount(entry.stats[key]))
      ? Object.fromEntries(RESULT_FIELDS.map(([key])=>[key,entry.stats[key]])) : null;
    records.push({time,hero,kda,win,training:entry.training===true,
      difficulty:validCount(entry.difficulty)&&DIFFICULTIES[entry.difficulty]?entry.difficulty:null,stats,
      timeline:readTimeline(entry.timeline,time)});
  }
  return records;
}

function readTimeline(list,duration) {
  if (!Array.isArray(list)) return [];
  return list.slice(-48).filter(event=>event && ['kill','objective','order','end'].includes(event.kind) && [0,1,2].includes(event.team)
    && typeof event.text==='string'&&event.text.length>0&&event.text.length<=100
    && Number.isFinite(event.time)&&event.time>=0&&event.time<=duration
    && Number.isFinite(event.x)&&event.x>=0&&event.x<=W&&Number.isFinite(event.y)&&event.y>=0&&event.y<=H);
}
