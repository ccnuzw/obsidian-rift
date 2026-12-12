import { BASE,CAMPS,lanePoint } from './map.js';

export const ORDERS=Object.freeze([
  {id:'upper',name:'推进上路',icon:'flag',tip:'队友转向雾松上路，等待兵线再进塔。',lane:0},
  {id:'lower',name:'推进下路',icon:'flag',tip:'队友转向暮影下路，等待兵线再进塔。',lane:1},
  {id:'guardian',name:'争夺守卫',icon:'crystal',tip:'召集队友到河心；守卫倒下后继续分路。'},
  {id:'defend',name:'回防水晶',icon:'shield',tip:'队友退回己方半场，优先处理靠近基地的敌军。'},
  {id:'auto',name:'恢复分路',icon:'map',tip:'取消当前指令，队友返回原本的分路。'},
]);
export const ORDER_TIME=22;
const anchors=[lanePoint(0,.50),lanePoint(1,.50),CAMPS[2],BASE[0],BASE[0]];
export function orderAnchor(order) { return anchors[ORDERS.indexOf(order)]; }
