export const BLUE = 0, RED = 1, WILD = 2;
export const TEAM_NAMES = ['苍蓝', '赤焰', '镜水'];
export const LANE_NAMES = ['雾松上路', '暮影下路'];
export const SWEEP_HALF_ANGLE=Math.acos(-.17);
export const GUARDIAN_PULSE=Object.freeze({windup:.96,radius:126,damage:132,interval:6.7});
export const HEROES = [
  {name:'凌刃', title:'霜誓剑士', role:'战士', icon:'sword', color:'#a6e9f3', hp:750, speed:174, power:62, armor:.11, range:81, rate:.71, desc:'追随风雪而来的北境剑士。贴近敌人，以突进和剑阵接管战局。', ratings:[4,4,3], skills:[
    {name:'破空斩', icon:'slash', cd:4.2, mode:'sweep', range:118, damage:128, text:'挥出半圆剑气，越靠近敌人越容易命中。'},
    {name:'踏风', icon:'dash', cd:8, mode:'dash', range:156, radius:70, damage:65, shield:110, text:'向指定方向突进，对落点附近的敌人造成伤害并获得护盾。'},
    {name:'苍穹剑阵', icon:'burst', cd:21, mode:'nova', range:0, radius:174, damage:252, slow:2, text:'短暂蓄力后展开剑阵，伤害并减速周围敌人。'}]},
  {name:'绯羽', title:'逐暮游侠', role:'射手', icon:'bow', color:'#ffad74', hp:575, speed:185, power:53, armor:.04, range:165, rate:.53, desc:'守望河堤的逐暮游侠。借射程优势蚕食兵线，别让敌人贴身。', ratings:[5,2,4], skills:[
    {name:'穿云矢', icon:'arrow', cd:4.5, mode:'line', range:296, radius:20, damage:136, text:'射出一支贯穿箭，沿途穿透所有敌人。'},
    {name:'轻羽步', icon:'dash', cd:7.2, mode:'dash', range:154, radius:36, damage:0, shield:85, text:'向指定方向翻滚并获得短时护盾，用来拉开距离。'},
    {name:'流星箭雨', icon:'rain', cd:20, mode:'zone', range:320, radius:128, damage:234, slow:1.4, text:'在指定区域降下三波箭雨。每一波都会减速命中的敌人。'}]},
  {name:'星鸢', title:'群星司祭', role:'法师', icon:'spark', color:'#d3b1ff', hp:605, speed:170, power:46, armor:.07, range:147, rate:.78, desc:'循星轨记录峡谷潮汐。擅长远程爆发，用星光为队友撑住阵线。', ratings:[5,3,2], skills:[
    {name:'星火', icon:'spark', cd:4, mode:'nova', range:240, radius:74, damage:147, text:'在指定位置引爆星火，也是清理敌方兵线的主要手段。'},
    {name:'凝光盾', icon:'shield', cd:8, mode:'ward', range:0, radius:109, damage:68, shield:140, slow:2, text:'为自己和身旁英雄套上护盾，同时减速附近敌人。'},
    {name:'陨星', icon:'orbit', cd:24, mode:'nova', range:308, radius:146, damage:289, slow:2.5, text:'标记地面，蓄力后击落陨星。预判敌人走位可提高命中率。'}]},
  {name:'墨守', title:'金阙镇卫', role:'坦克', icon:'shield', color:'#e3c485', hp:940, speed:155, power:49, armor:.22, range:89, rate:.82, desc:'守了两百年的金阙镇卫。站到队友前面，用护盾和震击守住要道。', ratings:[2,5,2], skills:[
    {name:'钟鸣', icon:'burst', cd:4.7, mode:'sweep', range:133, damage:115, slow:1.2, text:'用重盾震击面前的敌人，命中时减速。'},
    {name:'山不移', icon:'shield', cd:8.7, mode:'ward', range:0, radius:133, damage:62, shield:190, slow:1.5, text:'为附近友方英雄提供厚盾，减速身边敌人。'},
    {name:'断城', icon:'slash', cd:23, mode:'line', range:282, radius:63, damage:203, slow:3, text:'向指定方向砸出地裂，大幅限制敌方前进。'}]},
  {name:'冥月', title:'蚀月行者', role:'刺客', icon:'portal', color:'#f6adc3', hp:630, speed:200, power:64, armor:.05, range:72, rate:.57, desc:'从东岸雾林潜入的蚀月行者。利用草丛和双位移，专攻落单目标。', ratings:[4,2,5], skills:[
    {name:'弦月', icon:'slash', cd:3.7, mode:'sweep', range:106, damage:137, text:'用双刃斩击前方敌人，击中英雄可回复生命。', drain:.25},
    {name:'匿迹', icon:'dash', cd:6.6, mode:'dash', range:186, radius:52, damage:83, shield:64, text:'疾速穿过短距离，击中终点附近目标并获得护盾。'},
    {name:'月蚀', icon:'orbit', cd:19, mode:'dash', range:219, radius:112, damage:238, slow:1.5, text:'掠向指定区域并绽放月蚀斩，收割被减速的敌人。'}]},
];
export const ITEMS = [
  {name:'赤锋', icon:'sword', slot:'进攻', cost:280, text:'攻击 +24', stats:{power:24}},
  {name:'裂魂弩', icon:'bow', slot:'进攻', cost:370, text:'普攻间隔 −20%，吸血 +12%', stats:{haste:.20,leech:.12}},
  {name:'山纹铠', icon:'shield', slot:'防御', cost:260, text:'生命 +220', stats:{max:220}},
  {name:'浸银披风', icon:'helm', slot:'防御', cost:340, text:'护甲 +14%，法术抗性 +8%', stats:{armor:.14,ward:.08}},
  {name:'风行靴', icon:'dash', slot:'机动', cost:215, text:'移速 +32', stats:{speed:32}},
  {name:'灵契', icon:'spark', slot:'术法', cost:345, text:'技能冷却 −18%，技能伤害 +10%', stats:{reduction:.18,amp:.10}},
];
export const DIFFICULTIES = [
  {name:'演练', desc:'敌方伤害较低，不主动躲英雄的蓄力技能。', redPower:.78, bluePower:1.04, skillDelay:9,reactionDelay:null},
  {name:'标准', desc:'AI 会保护队友、保持距离，并尝试躲避蓄力技能。', redPower:1, bluePower:1, skillDelay:6,reactionDelay:.17},
  {name:'高手', desc:'敌方伤害更高、施法更频繁，AI 躲避预警更快。', redPower:1.22, bluePower:1, skillDelay:3.6,reactionDelay:.10},
];
export const TIPS = [
  ['走出泉水', 'WASD、方向键、摇杆或点地移动。'],
  ['使用一项技能', '按 Q / E，或点按技能。拖动技能可以瞄准。'],
  ['击败一名敌方单位', '点按敌人锁定，使用普攻或技能补刀。'],
  ['购买一件装备', '金币足够时按 P，或打开装备商店。'],
  ['摧毁敌方外塔', '跟随小兵，优先攻破同一条路的两座塔。'],
];
