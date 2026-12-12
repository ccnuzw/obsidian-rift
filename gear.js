// Local vector inventory art. Each silhouette remains legible at HUD scale.
const forms=[
  `<path fill="url(#metal)" d="M12 41l6-6 4 4-6 6-5 1zM19 30l6 4 14-23 2-8-7 4z"/><path fill="#f4b86c" d="M13 31l3-3 13 10-3 3z"/><path fill="#ffecd2" d="M24 31L38 8l-7 17-5 8z"/><path fill="#e27156" d="M32 10l4 1-6 12-3-1z"/>`,
  `<path d="M9 12l11 1 20 20 1 7-7-1L13 19z" fill="url(#metal)"/><path d="M7 25Q28 5 42 8Q38 27 23 43" fill="none" stroke="#f3ba7a" stroke-width="4"/><path d="M7 25l16 18m-8-29 23 23" fill="none" stroke="#ffead6" stroke-width="1.3"/><path fill="#e07982" d="M7 8l11 2-8 8z"/>`,
  `<path fill="url(#metal)" d="M25 4l10 5 9 3-5 16-7 12-7 6-9-7-7-13-4-14 10-3z"/><path fill="#314739" d="M25 10l7 4 6 2-6 16-7 7-8-8-6-15 7-2z"/><path d="M12 21l13 6 13-6m-23 7 10 6 10-6" fill="none" stroke="#ddc294" stroke-width="2"/><path fill="#8ad4a7" d="M25 14l7 8-7 7-7-7z"/>`,
  `<path fill="url(#metal)" d="M23 5l6 3 5 1 9 33-16-2-5 4L6 39 13 9l5-2z"/><path fill="#4d6479" d="M18 12l7 7-1 22-5-5-9 2 5-23zM28 19l5-7 7 27-10-3-4 3z"/><path d="M9 38l8-16m22 16-8-18" stroke="#b6cee2" fill="none"/><path fill="#fff1c5" d="M25 11l5 7-5 8-5-8z"/>`,
  `<path fill="url(#metal)" d="M33 5l6 3-5 21 8 4 1 7-21 3-13-4 1-9 11-6 2-14z"/><path fill="#405f64" d="M24 13l12-4-4 17-10 8-11 1 1-4 9-6z"/><path d="M13 34l18-3m-10-9 12-5m-10 1 7-3" fill="none" stroke="#c1f5db" stroke-width="2"/><path fill="#8ce9bc" d="M24 20l4-5 5 3-5 5z"/>`,
  `<path fill="url(#metal)" d="M24 3l15 10 5 14-10 14-10 4-14-8-5-11 5-14z"/><path fill="#513c78" d="M24 9l11 9 4 9-8 10-7 4-10-6-4-9 4-10z"/><path fill="#f4daff" d="M24 12l2.7 10L36 25l-9 3-3 10-3-10-9-3 9-3z"/><path fill="#a87beb" d="M24 12v26l3-10 9-3-9.3-3z"/>`,
];
const hues=['#ce6d52','#a96476','#81af8c','#729bc9','#72b9ad','#b187d7'];
export const RECOMMENDED=[[0,2],[1,4],[5,3],[2,3],[4,0]];
export const ITEM_LORE=['破开塔前阵列的重刃。','用持续普攻换取续航。','锋线抗压，争取反打时间。','抵御混合伤害，适合团战。','更快支援，留下拉扯空间。','缩短关键技能的空窗。'];
export function itemArt(id,scope) {
  const key=`gear-${scope}-${id}`;
  return `<svg viewBox="0 0 48 48" focusable="false" aria-hidden="true"><defs><linearGradient id="${key}" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#fff0ce"/><stop offset=".38" stop-color="${hues[id]}"/><stop offset="1" stop-color="#453c59"/></linearGradient></defs><path d="M24 2l21 12v20L24 46 3 34V14z" fill="${hues[id]}" opacity=".16"/>${forms[id].replaceAll('#metal','#'+key)}</svg>`;
}
