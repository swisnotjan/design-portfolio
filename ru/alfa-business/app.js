const steps = [...document.querySelectorAll('.steps article')];
const links = [...document.querySelectorAll('.tabs a')];
const tabs = document.querySelector('.tabs');
const caption = document.querySelector('.caption'); 
const viewer = document.querySelector('.viewer'); 
const ruler = document.createElement('div'); 
const captions = [...new Map(steps.map(step => [step.dataset.caption, step.firstElementChild])).values()]; 
let captionWidth = 0; 
let captionFont = ''; 
let captionSize = ''; 
const resizeCaptions = () => { 
  const style = getComputedStyle(caption); 
  const width = caption.clientWidth; 
  if (captionWidth === width && captionFont === style.fontFamily && captionSize === style.fontSize) return; 
  captionWidth = width; 
  captionFont = style.fontFamily; 
  captionSize = style.fontSize; 
  let max = 0; 
  for (const text of captions) { 
    ruler.replaceChildren(text.cloneNode(true)); 
    max = Math.max(max, ruler.scrollHeight); 
  } 
  ruler.replaceChildren(); 
  viewer.style.setProperty('--caption-height', (max + 5) + 'px'); 
}; 
ruler.className = 'caption caption-ruler'; 
ruler.setAttribute('aria-hidden', 'true'); 
viewer.append(ruler); 
new ResizeObserver(resizeCaptions).observe(caption); 
document.fonts.ready.then(() => {captionWidth = 0; resizeCaptions();});
const view = document.querySelector('.view');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const sources = new Map();
const tabGroups = new Map();
const poster = view.firstElementChild;
const canvas = document.createElement('canvas');
canvas.setAttribute('aria-hidden', 'true');
view.append(canvas);
const ctx = canvas.getContext('2d');
const snapshot = document.createElement('canvas');
const snapshotContext = snapshot.getContext('2d');
let active = -1;
let revision = 0;
let readingFrame = 0;
let scrollFrame = 0;
let paintFrame = 0;
let transition = null;
let painted = null;
let width = 0;
let height = 0;

for (const link of links) {
  const indices = steps.flatMap((step, index) => '#' + step.dataset.section === link.hash ? [index] : []);
  const track = document.createElement('span');
  track.className = 'tab-progress';
  track.setAttribute('aria-hidden', 'true');
  if (indices.length > 1) {
    for (const index of indices) track.append(document.createElement('i'));
  }
  tabGroups.set(link, { indices, track });
}
function sourceFor(name) {
  const existing = sources.get(name);
  if (existing) return existing;
  const image = new Image();
  const compact = devicePixelRatio <= 1.25 || matchMedia('(max-width: 760px) and (max-resolution: 2dppx)').matches;
  image.src = 'media/' + name + (compact ? '-compact' : '') + '.webp';
  const source = {image, decoded: image.decode().then(() => true, () => false)};
  sources.set(name, source);
  return source;
}

function prepareNeighbor(index, current) {
  for (let i = index + 1; i < steps.length; i++) {
    const next = steps[i].dataset.image;
    if (next === current) continue;
    sourceFor(next);
    break;
  }
}

function target(step) {
  const mobile = width < 650;
  const inset = Math.min(24, Math.max(12, innerWidth * .02));
  const targets = {
    all: [0, 0, 1600, 1349],
    top: [816, 74, 540, 567],
    queue: mobile ? [240, 603, 825, 618] : [198, 572, 1144, 766],
    widget: [1108, 553, 559, 672]
  };
  const [x, y, w, h] = targets[step.dataset.focus];
  const scale = Math.min((width - 2 * inset) / w, (height - inset) / h);
  const dock = step.dataset.focus === 'all' ? 0 : inset * 1.2;
  return [(width - w * scale) / 2 - x * scale, height - dock - (y + h) * scale, scale];
}

function draw(image, pose, opacity = 1) {
  const [x, y, scale] = pose;
  ctx.globalAlpha = opacity;
  ctx.drawImage(image, x, y, 1600 * scale, 1349 * scale);
  ctx.globalAlpha = 1;
}

function paint(now) {
  paintFrame = 0;
  if (!transition) return;
  const {start, image, from, to, blend} = transition;
  const raw = Math.min(1, (now - start) / (blend ? 320 : 455));
  const weight = raw ** 3 * (raw * (raw * 6 - 15) + 10);
  ctx.clearRect(0, 0, width, height);
  if (blend) {
    ctx.drawImage(snapshot, 0, 0, width, height);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0,0,0,' + weight + ')';
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';
    draw(image, to, weight);
    ctx.globalCompositeOperation = 'source-over';
  } else {
    const pose = from.map((value, i) => value + (to[i] - value) * weight);
    draw(image, pose);
    painted = {image, pose};
  }
  if (raw < 1) paintFrame = requestAnimationFrame(paint);
  else {
    transition = null;
    painted = {image, pose: to};
  }
}

function showFrame(step, image, immediate) {
  const pose = target(step);
  const blend = painted && (painted.image !== image || transition?.blend);
  cancelAnimationFrame(paintFrame);
  if (immediate || reducedMotion.matches || !painted) {
    transition = null;
    ctx.clearRect(0, 0, width, height);
    draw(image, pose);
    painted = {image, pose};
    return;
  }
  if (blend) {
    snapshot.width = canvas.width;
    snapshot.height = canvas.height;
    snapshotContext.drawImage(canvas, 0, 0);
  }
  transition = {start: performance.now(), image, from: painted.pose, to: pose, blend};
  paintFrame = requestAnimationFrame(paint);
}

async function apply(step, immediate = false) {
  const request = ++revision;
  const {image, decoded} = sourceFor(step.dataset.image);
  if (!await decoded || request !== revision) return;
  showFrame(step, image, immediate);
  prepareNeighbor(active, step.dataset.image);
  poster.hidden = true;
  view.dataset.image = step.dataset.image;
  view.classList.toggle('is-close', step.dataset.focus !== 'all');
  if (caption.dataset.step === step.dataset.caption) return;
  caption.dataset.step = step.dataset.caption;
  const copy = step.firstElementChild.cloneNode(true);
  [...copy.children].forEach((item, index) => item.style.setProperty('--text-order', index));
  caption.replaceChildren(copy);
}

function line() { return innerHeight * .5; }

function update(forcedIndex) {
  let index = 0;
  if (Number.isInteger(forcedIndex)) index = forcedIndex;
  else steps.forEach((step, i) => { if (step.getBoundingClientRect().top <= line()) index = i; });
  if (active === index) return;
  active = index;
  const step = steps[index];
  for (const link of links) {
    const {indices, track} = tabGroups.get(link);
    const current = indices.indexOf(index);
    if (current < 0) {
      link.removeAttribute('aria-current');
      link.removeAttribute('aria-label');
      track.remove();
      continue;
    }
    const entering = !link.hasAttribute('aria-current');
    link.setAttribute('aria-current', 'step');
    if (indices.length > 1) {
      link.setAttribute('aria-label', link.textContent.trim() + ', ' + (current + 1) + ' из ' + indices.length);
      [...track.children].forEach((tick, i) => {
        tick.toggleAttribute('data-current', i === current);
        tick.toggleAttribute('data-complete', i < current);
      });
      if (!track.parentElement) link.append(track);
    }
    if (entering && tabs.scrollWidth > tabs.clientWidth) {
      const offset = link.getBoundingClientRect().left - tabs.getBoundingClientRect().left;
      tabs.scrollTo({left: tabs.scrollLeft + offset - (tabs.clientWidth - link.clientWidth) / 2, behavior: 'instant'});
    }
  }
  apply(step);
}

addEventListener('scroll', () => {
  if (scrollFrame || readingFrame) return;
  readingFrame = requestAnimationFrame(() => { readingFrame = 0; if (!scrollFrame) update(); });
}, {passive: true});

function resize() {
  const w = view.clientWidth;
  const h = view.clientHeight;
  if (!w || !h || (width === w && height === h)) return;
  width = w;
  height = h;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (active >= 0) apply(steps[active], true);
}
new ResizeObserver(resize).observe(view);
resize();
update();

function cancelScroll() {
  if (!scrollFrame) return;
  cancelAnimationFrame(scrollFrame);
  scrollFrame = 0;
  update();
}
for (const event of ['wheel', 'touchstart', 'keydown']) {
  addEventListener(event, cancelScroll, {passive: true});
}
for (const link of links) {
  link.addEventListener('click', event => {
    event.preventDefault();
    cancelAnimationFrame(scrollFrame);
    const index = tabGroups.get(link).indices[0];
    const start = scrollY;
    const end = start + steps[index].getBoundingClientRect().top - line() + 8;
    update(index);
    if (reducedMotion.matches) {
      scrollFrame = 0;
      scrollTo(0, end);
      return;
    }
    const startTime = performance.now();
    function move(now) {
      const progress = Math.min(1, (now - startTime) / 280);
      scrollTo(0, start + (end - start) * (1 - (1 - progress) ** 3));
      scrollFrame = progress < 1 ? requestAnimationFrame(move) : 0;
      if (!scrollFrame) update();
    }
    scrollFrame = requestAnimationFrame(move);
  });
}

if (!reducedMotion.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('shown');
      observer.unobserve(entry.target);
    }
  }, {threshold: .05});
  const groups = [
    ['.masthead', '.brand, .assignment'],
    ['.hero-copy', 'h1, .author > div'],
    ['.intro', 'h2, p'],
    ['.chapter:not(.solution)', 'h2, p'],
    ['.solution', ':scope > h2'],
    ['.tabs', 'a'],
    ['.figma-link', 'a']
  ];
  for (const [area, elements] of groups) {
    for (const group of document.querySelectorAll(area)) {
      [...group.querySelectorAll(elements)].forEach((item, index) => {
        item.style.setProperty('--text-order', Math.min(index, 5));
        item.classList.add('enter');
        observer.observe(item);
      });
    }
  }
}

const modal = document.querySelector('dialog');
for (const button of document.querySelectorAll('.zoom')) {
  button.addEventListener('click', () => {
    modal.querySelector('img').src = 'media/' + button.dataset.image + '.webp';
    modal.showModal();
    modal.querySelector('.modal-scroll').scrollTo(0, 0);
  });
}
modal.querySelector('.close').addEventListener('click', () => modal.close());
modal.addEventListener('click', event => { if (event.target === modal) modal.close(); });
