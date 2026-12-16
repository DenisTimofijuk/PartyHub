// Only this loopback development page imports the complete source illustrations.
const metadata = import.meta.glob('../server/content/*.json', { eager: true, import: 'default' });
const artwork = import.meta.glob('../server/content/*.svg', { eager: true, import: 'default', query: '?raw' });
const svgElement = (name, attributes) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
};

for (const target of Object.values(metadata).sort((a, b) => a.name.localeCompare(b.name))) {
  const art = artwork[`../server/content/${target.id}.svg`];
  const title = id => id.replaceAll('-', ' ');
  const article = document.createElement('article');
  article.innerHTML = `
    <h2>${target.name}</h2>
    <div class="canvas">${art}</div>
    <div class="buttons">
      <button type="button" data-remove="0">Show all</button>
      <button type="button" data-remove="1">Hide top 1</button>
      <button type="button" data-remove="2">Hide top 2</button>
    </div>
    <fieldset>
      <legend>Visible parts (recognition weight)</legend>
      <div class="parts">${target.parts.map(part =>
        `<label><input type="checkbox" value="${part.id}" checked> ${title(part.id)} (${part.weight})</label>`,
      ).join('')}</div>
    </fieldset>
    <label>Drawing guide <select>
      <option value="">None</option>
      ${target.parts.map(part => `<option value="${part.id}">${title(part.id)}</option>`).join('')}
    </select></label>
    <p class="guide-note" role="status">No guide selected.</p>`;
  document.querySelector('main').append(article);

  const svg = article.querySelector('svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', target.name + ' illustration');
  const controls = [...article.querySelectorAll('input')];
  const groups = new Map([...svg.querySelectorAll('g[id]')].map(group => {
    const id = group.id;
    group.removeAttribute('id'); // Part IDs can repeat across different animals.
    return [id, group];
  }));
  const guides = svgElement('g', { 'aria-hidden': 'true', 'pointer-events': 'none' });
  svg.append(guides);

  function updateParts() {
    for (const input of controls) {
      groups.get(input.value).style.display = input.checked ? '' : 'none';
    }
  }

  for (const input of controls) input.addEventListener('change', updateParts);
  const ranked = [...target.parts].sort((a, b) => b.weight - a.weight);
  for (const button of article.querySelectorAll('[data-remove]')) {
    button.addEventListener('click', () => {
      const removed = ranked.slice(0, Number(button.dataset.remove));
      for (const input of controls) input.checked = !removed.some(part => part.id === input.value);
      updateParts();
    });
  }

  article.querySelector('select').addEventListener('change', event => {
    guides.replaceChildren();
    const part = target.parts.find(part => part.id === event.target.value);
    article.querySelector('.guide-note').textContent = part?.instruction ?? 'No guide selected.';
    if (!part) return;
    const [x, y, width, height] = part.bounds;
    guides.append(svgElement('rect', {
      x, y, width, height, stroke: '#375977', 'stroke-width': 1.5, 'stroke-dasharray': '5 3',
    }));
    for (const [cx, cy] of part.anchors) {
      guides.append(svgElement('circle', { cx, cy, r: 2.5, stroke: '#375977', 'stroke-width': 1.5, fill: '#fff' }));
    }
  });
}
