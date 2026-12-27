// the pill behind a .seg control. css draws it and moves it with a transition; this only tells it
// where the pressed button is. call glideSeg(seg) after changing aria-pressed

function place(seg, animate) {
  const pill = seg.querySelector('.seg-pill');
  const on = seg.querySelector('button[aria-pressed="true"]');
  if (!pill || !on) return;
  const to = on.getBoundingClientRect();
  if (!to.width) return; // hidden: the resize observer places it once the view is shown
  if (!animate) pill.style.transition = 'none';
  pill.style.width = `${to.width}px`;
  pill.style.transform = `translateX(${to.left - seg.getBoundingClientRect().left}px)`;
  if (!animate) {
    pill.getBoundingClientRect(); // apply the jump before transitions come back on
    pill.style.transition = '';
  }
}

export function glideSeg(seg) {
  const first = !seg.querySelector('.seg-pill');
  if (first) {
    const pill = document.createElement('span');
    pill.className = 'seg-pill';
    pill.setAttribute('aria-hidden', 'true');
    seg.prepend(pill);
    // a late font or a zoom changes the button widths: stay lined up, without gliding
    new ResizeObserver(() => place(seg, false)).observe(seg);
  }
  place(seg, !first);
}
