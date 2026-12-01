'use strict';

const sql = document.getElementById('sql');
const fileInput = document.getElementById('sql-file');
const statusText = document.getElementById('schema-status');
const summary = document.getElementById('summary');
const viewport = document.getElementById('viewport');
const diagram = document.getElementById('diagram');
const empty = document.getElementById('empty');
const zoomLevel = document.getElementById('zoom-level');
const pngButton = document.getElementById('download-png');
const svgButton = document.getElementById('download-svg');
const typeface = 'Consolas, Liberation Mono, monospace';
const measure = document.createElement('canvas').getContext('2d');
const rowHeight = 28;
const headerHeight = 37;
const pageMargin = 55;
const columnGap = 108;
const rowGap = 96;
const footerSpace = 106;
let picture = null;
let renderedSql = null;
let pngBusy = false;
let fileName = 'so-do-co-so-du-lieu';
let camera = { x: 0, y: 0, scale: 1 };
let fitted = true;
let drag = null;

function xml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
}

function textWidth(value, font) {
  measure.font = font;
  return Math.ceil(measure.measureText(value).width);
}

function planSquareGrid(cards) {
  let best;
  for (let columnCount = 1; columnCount <= cards.length; columnCount += 1) {
    const rowCount = Math.ceil(cards.length / columnCount);
    const columnWidths = Array(columnCount).fill(0);
    const rowHeights = Array(rowCount).fill(0);
    cards.forEach(({ width, height }, index) => {
      const column = index % columnCount;
      const row = Math.floor(index / columnCount);
      columnWidths[column] = Math.max(columnWidths[column], width);
      rowHeights[row] = Math.max(rowHeights[row], height);
    });
    const width = Math.max(550, columnWidths.reduce((sum, value) => sum + value, 0) + (columnCount - 1) * columnGap + 2 * pageMargin + 12);
    const height = rowHeights.reduce((sum, value) => sum + value, 0) + (rowCount - 1) * rowGap + pageMargin + footerSpace;
    const side = Math.max(width, height);
    if (!best || side < best.side || (side === best.side && Math.abs(width - height) < Math.abs(best.width - best.height))) {
      best = { columnCount, columnWidths, rowHeights, width, height, side };
    }
  }
  return best;
}

function makePicture(schema) {
  const measured = schema.tables.map((table) => {
    const nameWidth = Math.max(62, ...table.columns.map(({ name }) => textWidth(name, `13px ${typeface}`)));
    const typeWidth = Math.max(45, ...table.columns.map(({ type }) => textWidth(type, `12px ${typeface}`)));
    const width = Math.max(254, nameWidth + typeWidth + 136, textWidth(table.name, 'bold 15px Segoe UI, sans-serif') + 38);
    const height = headerHeight + Math.max(1, table.columns.length) * rowHeight + 5;
    return { table, width, height, nameWidth };
  });

  const { columnCount, columnWidths, rowHeights, width, height, side } = planSquareGrid(measured);
  const xPositions = [pageMargin + Math.floor((side - width) / 2)];
  const yPositions = [pageMargin + Math.floor((side - height) / 2)];
  columnWidths.forEach((width, index) => xPositions.push(xPositions[index] + width + columnGap));
  rowHeights.forEach((height, index) => yPositions.push(yPositions[index] + height + rowGap));
  const cards = new Map(measured.map((card, index) => {
    const row = Math.floor(index / columnCount);
    const column = index % columnCount;
    const x = xPositions[column] + Math.floor((columnWidths[column] - card.width) / 2);
    const y = yPositions[row];
    return [card.table, { ...card, row, column, x, y, ports: { '-1': [], 1: [] } }];
  }));

  const links = schema.relations.map((relation, index) => {
    const source = cards.get(relation.child);
    const target = cards.get(relation.parent);
    const sourceSide = target.column < source.column ? -1 : 1;
    const targetSide = source.column === target.column ? 1 : -sourceSide;
    const from = { card: source, side: sourceSide, columnName: relation.childColumns[0] };
    const to = { card: target, side: targetSide, columnName: relation.parentColumns[0] };
    source.ports[sourceSide].push(from);
    target.ports[targetSide].push(to);
    return { relation, index, from, to };
  });

  for (const card of cards.values()) {
    for (const ports of Object.values(card.ports)) {
      const rowsByName = new Map(card.table.columns.map(({ name }, index) => [name, index]));
      const portsByName = new Map();
      for (const port of ports) {
        if (!portsByName.has(port.columnName)) portsByName.set(port.columnName, []);
        portsByName.get(port.columnName).push(port);
      }
      portsByName.forEach((rowPorts, name) => {
        const rowCenter = card.y + headerHeight + (rowsByName.get(name) + .5) * rowHeight;
        const spacing = Math.min(13, 20 / Math.max(1, rowPorts.length - 1));
        rowPorts.forEach((port, index) => {
          port.x = card.x + (port.side === 1 ? card.width : 0);
          port.y = rowCenter + (index - (rowPorts.length - 1) / 2) * spacing;
        });
      });
    }
  }

  function laneX(port, offset) {
    const { column } = port.card;
    const edge = xPositions[column] + (port.side === 1 ? columnWidths[column] : 0);
    return edge + port.side * offset;
  }

  const connectors = links.map(({ relation, index, from, to }) => {
    const sameColumn = from.card.column === to.card.column;
    const adjoining = from.card.row === to.card.row && Math.abs(from.card.column - to.card.column) === 1;
    const outside = from.card.column === columnCount - 1 && sameColumn;
    const offset = 34 + (index % (outside ? 4 : 6)) * 5;
    const fromLane = laneX(from, offset);
    let path;
    if (sameColumn || adjoining) {
      path = `M ${from.x} ${from.y} H ${fromLane} V ${to.y} H ${to.x}`;
    } else {
      const toLane = laneX(to, offset);
      const fromRow = from.card.row;
      const above = to.card.row < fromRow;
      const laneY = above ? yPositions[fromRow] - 25 - (index % 6) * 6 : yPositions[fromRow] + rowHeights[fromRow] + 25 + (index % 6) * 6;
      path = `M ${from.x} ${from.y} H ${fromLane} V ${laneY} H ${toLane} V ${to.y} H ${to.x}`;
    }
    const label = `${relation.child.name} (${relation.childColumns.join(', ')}) → ${relation.parent.name} (${relation.parentColumns.join(', ')})`;
    return `<g><title>${xml(label)}</title><path d="${path}"/>${cardinality(from, relation.childMany, true)}${cardinality(to, false, relation.parentOptional)}</g>`;
  }).join('');

  const bottom = yPositions.at(-1) - rowGap;
  const cardMarkup = [...cards.values()].map(drawCard).join('');
  const footer = `<g font-family="Segoe UI, Arial, sans-serif" font-size="12" fill="#475a6f">
    <text x="${xPositions[0]}" y="${bottom + 78}">PK · Khóa chính    |    FK · Khóa ngoại    |    UQ · Thuộc khóa duy nhất    |    NN · NOT NULL</text>
  </g>`;
  return { width: side, height: side, markup: `<g fill="none" stroke="#336e70" stroke-width="1.7" stroke-linejoin="round">${connectors}</g>${cardMarkup}${footer}` };
}

function cardinality(port, many, optional) {
  const { x, y, side } = port;
  const at = (distance) => x + distance * side;
  const maximum = many
    ? `<path d="M ${at(4)} ${y - 6} L ${at(15)} ${y} L ${at(4)} ${y + 6}"/>`
    : `<path d="M ${at(9)} ${y - 6} V ${y + 6}"/>`;
  const minimum = optional
    ? `<circle cx="${at(24)}" cy="${y}" r="4.3" fill="#fff"/>`
    : `<path d="M ${at(23)} ${y - 6} V ${y + 6}"/>`;
  return maximum + minimum;
}

function drawCard(card) {
  const { table, x, y, width, height, nameWidth } = card;
  const rows = table.columns.map((column, index) => {
    const top = headerHeight + index * rowHeight;
    const baseline = top + 18;
    const keys = [column.primary && 'PK', column.foreign && 'FK', column.unique && 'UQ'].filter(Boolean).join('/');
    return `<g>
      ${index % 2 ? `<rect x="1" y="${top}" width="${width - 2}" height="${rowHeight}" fill="#f4f7fa"/>` : ''}
      <text x="13" y="${baseline}" font-size="10" font-weight="bold" fill="#126558">${keys}</text>
      <text x="67" y="${baseline}" font-size="13" fill="#172d44">${xml(column.name)}</text>
      <text x="${nameWidth + 87}" y="${baseline}" font-size="12" fill="#48647b">${xml(column.type)}</text>
      <text x="${width - 13}" y="${baseline}" text-anchor="end" font-size="10" fill="#4b6177">${column.notNull ? 'NN' : 'NULL'}</text>
    </g>`;
  }).join('');
  return `<g transform="translate(${x} ${y})">
    <rect x="2" y="3" width="${width}" height="${height}" rx="8" fill="#d5dfe9" opacity=".65"/>
    <rect width="${width}" height="${height}" rx="8" fill="#fff" stroke="#a8bbcd"/>
    <path d="M 8 0 H ${width - 8} Q ${width} 0 ${width} 8 V ${headerHeight} H 0 V 8 Q 0 0 8 0" fill="#1c3a51"/>
    <text x="13" y="24" fill="#fff" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="bold">${xml(table.name)}</text>
    <g font-family="${typeface}">${rows}</g>
  </g>`;
}

function setStatus(message, state = '') {
  statusText.textContent = message;
  statusText.dataset.state = state;
}

function updateExportButtons() {
  const ready = picture && renderedSql === sql.value;
  svgButton.disabled = !ready;
  pngButton.disabled = !ready || pngBusy;
}

function draw() {
  try {
    const schema = parseSchema(sql.value);
    picture = makePicture(schema);
    renderedSql = sql.value;
    diagram.innerHTML = picture.markup;
    summary.textContent = `${schema.tables.length} bảng · ${schema.relations.length} quan hệ`;
    if (schema.unresolved.length) {
      const sample = schema.unresolved.slice(0, 2).join(', ');
      setStatus(`${schema.unresolved.length} khóa ngoại thiếu bảng đích hoặc cột phù hợp (${sample}).`, 'warning');
    } else {
      setStatus('Sơ đồ đã sẵn sàng.');
    }
    empty.hidden = true;
    updateExportButtons();
    fit();
    return true;
  } catch (error) {
    picture = null;
    summary.textContent = '';
    diagram.replaceChildren();
    empty.hidden = false;
    updateExportButtons();
    setStatus(error.message, 'error');
    return false;
  }
}

function showCamera() {
  const width = viewport.clientWidth / camera.scale;
  const height = viewport.clientHeight / camera.scale;
  if (width && height) diagram.setAttribute('viewBox', `${camera.x} ${camera.y} ${width} ${height}`);
  zoomLevel.textContent = `${Math.round(camera.scale * 100)}%`;
}

function fit() {
  if (!picture || !viewport.clientWidth || !viewport.clientHeight) return;
  const scale = Math.min(1.1, viewport.clientWidth / picture.width, viewport.clientHeight / picture.height);
  camera = { x: (picture.width - viewport.clientWidth / scale) / 2, y: (picture.height - viewport.clientHeight / scale) / 2, scale };
  fitted = true;
  showCamera();
}

function zoom(factor, anchorX = viewport.clientWidth / 2, anchorY = viewport.clientHeight / 2) {
  if (!picture) return;
  const scale = Math.max(Math.min(.08, camera.scale), Math.min(4, camera.scale * factor));
  camera.x += anchorX / camera.scale - anchorX / scale;
  camera.y += anchorY / camera.scale - anchorY / scale;
  camera.scale = scale;
  fitted = false;
  showCamera();
}

function svgSource() {
  const { width, height, markup } = picture;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><title>Sơ đồ quan hệ cơ sở dữ liệu</title><rect width="100%" height="100%" fill="#fff"/>${markup}</svg>`;
}

function download(blob, ext, basename = fileName) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${basename}-vuong.${ext}`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function exportPng() {
  if (!picture) return;
  const { width, height } = picture;
  const basename = fileName;
  const imageUrl = URL.createObjectURL(new Blob([svgSource()], { type: 'image/svg+xml;charset=utf-8' }));
  pngBusy = true;
  updateExportButtons();
  try {
    const image = new Image();
    image.src = imageUrl;
    await image.decode();
    const scale = Math.min(3, 6000 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(width * scale));
    canvas.height = Math.max(1, Math.floor(height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('PNG export failed');
    download(png, 'png', basename);
  } catch {
    setStatus('Không xuất được PNG. Hãy tải SVG để giữ đầy đủ chi tiết.', 'error');
  } finally {
    URL.revokeObjectURL(imageUrl);
    pngBusy = false;
    updateExportButtons();
  }
}

function loadExample() {
  fileName = 'so-do-co-so-du-lieu';
  sql.value = exampleSchema;
  draw();
}

document.getElementById('draw').addEventListener('click', draw);
document.getElementById('load-example').addEventListener('click', loadExample);
document.getElementById('open-file').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  try {
    const content = await file.text();
    fileName = file.name.replace(/\.[^.]+$/, '') || 'so-do-co-so-du-lieu';
    sql.value = content;
    draw();
  } catch {
    setStatus('Không đọc được file SQL. Hãy thử mở lại hoặc dán nội dung vào ô SQL.', 'error');
  } finally {
    fileInput.value = '';
  }
});
sql.addEventListener('input', () => {
  updateExportButtons();
  setStatus(renderedSql === sql.value && picture ? 'Sơ đồ đã sẵn sàng.' : 'Bấm Vẽ sơ đồ để áp dụng SQL vừa sửa.');
});
svgButton.addEventListener('click', () => {
  if (picture) download(new Blob([svgSource()], { type: 'image/svg+xml;charset=utf-8' }), 'svg');
});
pngButton.addEventListener('click', exportPng);
document.getElementById('zoom-fit').addEventListener('click', fit);
document.getElementById('zoom-in').addEventListener('click', () => zoom(1.25));
document.getElementById('zoom-out').addEventListener('click', () => zoom(.8));
viewport.addEventListener('wheel', (event) => {
  if (!picture) return;
  event.preventDefault();
  const bounds = viewport.getBoundingClientRect();
  zoom(event.deltaY < 0 ? 1.12 : 1 / 1.12, event.clientX - bounds.left, event.clientY - bounds.top);
}, { passive: false });
viewport.addEventListener('pointerdown', (event) => {
  if (!picture || event.button !== 0 || !event.isPrimary) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  viewport.setPointerCapture(event.pointerId);
  viewport.classList.add('dragging');
});
viewport.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return;
  camera.x -= (event.clientX - drag.x) / camera.scale;
  camera.y -= (event.clientY - drag.y) / camera.scale;
  drag.x = event.clientX;
  drag.y = event.clientY;
  fitted = false;
  showCamera();
});
viewport.addEventListener('lostpointercapture', () => {
  drag = null;
  viewport.classList.remove('dragging');
});
new ResizeObserver(() => fitted ? fit() : showCamera()).observe(viewport);
loadExample();
