'use strict';
drydock.on((m) => {
  if (m.event !== 'notice') return;
  const { from, title, text, tone, seconds } = m.notice;
  const n = document.createElement('div'); n.className = `n ${tone}`;
  n.append(Object.assign(document.createElement('b'), { textContent: title || from }), Object.assign(document.createElement('span'), { textContent: text }));
  document.body.append(n);
  while (document.querySelectorAll('.n').length > 4) document.querySelector('.n').remove();
  setTimeout(() => { n.remove(); if (!document.querySelector('.n')) drydock.close(); }, seconds * 1000);
});
