const startup = document.getElementById('startup');
startup.querySelector('a').addEventListener('click', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  window.location.reload();
});

import('./main.js').then(() => {
  document.getElementById('lobby').inert = false;
  document.getElementById('mast-actions').inert = false;
  startup.hidden = true;
}, error => {
  startup.querySelector('[role=status]').textContent = '战场未能加载。请重新加载页面；如果仍无法开战，请确认游戏资源已经完整发布。';
  console.error('曜石峡谷启动失败', error);
});
