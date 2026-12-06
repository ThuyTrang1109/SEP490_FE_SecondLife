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
const editConnectionsButton = document.getElementById('edit-connections');
const connectionEditor = document.getElementById('connection-editor');
const connectionChoice = document.getElementById('connection-choice');
const addBendButton = document.getElementById('add-connection-bend');
const resetConnectionButton = document.getElementById('reset-connection');
const typeface = 'Consolas, Liberation Mono, monospace';
const measure = document.createElement('canvas').getContext('2d');
const rowHeight = 28;
const headerHeight = 37;
const pageMargin = 55;
const columnGap = 108;
const rowGap = 96;
const footerSpace = 106;
const portStep = 20;
const trackStep = 12;
const connectionColors = ['#286c69', '#476887', '#735985', '#416e53', '#745b48'];
let picture = null;
let renderedSql = null;
let pngBusy = false;
let fileName = 'so-do-co-so-du-lieu';
let camera = { x: 0, y: 0, scale: 1 };
let fitted = true;
let drag = null;
let currentSchema = null;
let editKey = '';
let connectionEdits = new Map();
let editingConnections = false;
let selectedConnection = 0;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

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

function routeGeometry(route, edit) {
  const { from, to, side, sharedLane, sourceLane, targetLane, middleLane } = route;
  const edge = 12;
  const bounds = (port) => port.side > 0 ? [port.x + port.clearance, side - edge] : [edge, port.x - port.clearance];
  const [sourceMin, sourceMax] = bounds(from);
  const [targetMin, targetMax] = bounds(to);
  const coordinate = (key, fallback, min, max) => clamp(fallback + (Number.isFinite(edit?.[key]) ? edit[key] : 0), min, max);
  const endpointHandles = [[from, 'sourcePort', 'Đầu nối khóa ngoại'], [to, 'targetPort', 'Đầu nối tham chiếu']].map(([port, key, label]) => ({
    key, label, axis: 'y', endpoint: true, x: port.x, y: port.y, min: port.minY, max: port.maxY, origin: port.card.y,
  }));

  if (sharedLane && !edit?.detour) {
    const min = Math.max(sourceMin, targetMin);
    const max = Math.min(sourceMax, targetMax);
    const x = coordinate('sharedX', sourceLane, min, max);
    return {
      path: `M ${from.x} ${from.y} H ${x} V ${to.y} H ${to.x}`,
      handles: [...endpointHandles, { key: 'sharedX', axis: 'x', x, y: (from.y + to.y) / 2, min, max, origin: sourceLane, label: 'Đoạn dọc của dây nối' }],
    };
  }

  const sourceX = coordinate('sourceX', sourceLane, sourceMin, sourceMax);
  const targetX = coordinate('targetX', targetLane, targetMin, targetMax);
  const bendY = coordinate('bendY', middleLane, edge, side - edge);
  return {
    path: `M ${from.x} ${from.y} H ${sourceX} V ${bendY} H ${targetX} V ${to.y} H ${to.x}`,
    handles: [
      ...endpointHandles,
      { key: 'sourceX', axis: 'x', x: sourceX, y: (from.y + bendY) / 2, min: sourceMin, max: sourceMax, origin: sourceLane, label: 'Đoạn dọc phía khóa ngoại' },
      { key: 'bendY', axis: 'y', x: (sourceX + targetX) / 2, y: bendY, min: edge, max: side - edge, origin: middleLane, label: 'Đoạn ngang của dây nối' },
      { key: 'targetX', axis: 'x', x: targetX, y: (to.y + bendY) / 2, min: targetMin, max: targetMax, origin: targetLane, label: 'Đoạn dọc phía tham chiếu' },
    ],
  };
}

function placeTablePorts(card) {
  const rowCenter = new Map(card.table.columns.map(({ name }, index) => [name, headerHeight + (index + .5) * rowHeight]));
  for (const ports of Object.values(card.ports)) {
    if (!ports.length) continue;
    const side = ports[0].side;
    // Opposite sides use interleaved slots, so facing ports never share a horizontal lane.
    const start = headerHeight + (side === 1 ? 14 : 24);
    const last = Math.floor((card.height - 10 - start) / portStep);
    for (const port of ports) {
      port.rowY = rowCenter.get(port.columns[0]);
      port.preferredY = Number.isFinite(port.override) ? port.override : port.rowY;
    }
    ports.sort((a, b) => Number.isFinite(b.override) - Number.isFinite(a.override) || a.preferredY - b.preferredY || a.other.row - b.other.row || a.other.column - b.other.column);
    const used = new Set();
    for (const port of ports) {
      const preferredSlot = clamp(Math.round((port.preferredY - start) / portStep), 0, last);
      let slot = preferredSlot;
      for (let distance = 1; used.has(slot); distance += 1) {
        if (preferredSlot - distance >= 0 && !used.has(preferredSlot - distance)) slot = preferredSlot - distance;
        else if (preferredSlot + distance <= last && !used.has(preferredSlot + distance)) slot = preferredSlot + distance;
      }
      used.add(slot);
      port.x = card.x + (side === 1 ? card.width : 0);
      port.y = card.y + start + slot * portStep;
      port.minY = card.y + start;
      port.maxY = card.y + start + last * portStep;
    }
  }
}

function makePicture(schema, edits = new Map()) {
  const incidence = new Map(schema.tables.map((table) => [table, 0]));
  for (const { child, parent } of schema.relations) {
    incidence.set(child, incidence.get(child) + 1);
    incidence.set(parent, incidence.get(parent) + 1);
  }
  const measured = schema.tables.map((table) => {
    const nameWidth = Math.max(62, ...table.columns.map(({ name }) => textWidth(name, `13px ${typeface}`)));
    const typeWidth = Math.max(45, ...table.columns.map(({ type }) => textWidth(type, `12px ${typeface}`)));
    const width = Math.max(254, nameWidth + typeWidth + 136, textWidth(table.name, 'bold 15px Segoe UI, sans-serif') + 38);
    const portHeight = incidence.get(table) ? 34 + (incidence.get(table) - 1) * portStep : 0;
    const height = headerHeight + Math.max(Math.max(1, table.columns.length) * rowHeight + 5, portHeight);
    return { table, width, height, nameWidth };
  });

  const { columnCount, columnWidths, rowHeights } = planSquareGrid(measured);
  const cards = new Map(measured.map((card, index) => {
    const row = Math.floor(index / columnCount);
    const column = index % columnCount;
    return [card.table, { ...card, row, column, ports: { '-1': [], 1: [] } }];
  }));

  const corridors = Array.from({ length: columnCount + 1 }, () => ({ tracks: [], left: 0, right: 0 }));
  const rowLanes = Array.from({ length: rowHeights.length + 1 }, () => []);
  const makePort = (card, other, side, columns, override) => {
    const badgeWidth = 12 + textWidth(columns.join(', '), `bold 10px ${typeface}`);
    const port = { card, other, side, columns, override, badgeWidth, clearance: 36 + badgeWidth };
    const gap = corridors[card.column + Number(side === 1)];
    const span = side === 1 ? 'left' : 'right';
    gap[span] = Math.max(gap[span], port.clearance);
    card.ports[side].push(port);
    return { port, gap };
  };
  const links = schema.relations.map((relation, index) => {
    const source = cards.get(relation.child);
    const target = cards.get(relation.parent);
    const edit = edits.get(index);
    const defaultSourceSide = target.column < source.column ? -1 : 1;
    const defaultTargetSide = source.column === target.column ? 1 : -defaultSourceSide;
    const sourceSide = edit?.sourceSide === -1 || edit?.sourceSide === 1 ? edit.sourceSide : defaultSourceSide;
    const targetSide = edit?.targetSide === -1 || edit?.targetSide === 1 ? edit.targetSide : defaultTargetSide;
    const { port: from, gap: sourceGap } = makePort(source, target, sourceSide, relation.childColumns, edit?.sourcePort);
    const { port: to, gap: targetGap } = makePort(target, source, targetSide, relation.parentColumns, edit?.targetPort);
    const sharedLane = sourceGap === targetGap && !edit?.detour;
    const sourceTrack = {};
    const targetTrack = sharedLane ? sourceTrack : {};
    sourceGap.tracks.push(sourceTrack);
    if (!sharedLane) targetGap.tracks.push(targetTrack);
    const middleTrack = {};
    if (!sharedLane) rowLanes[source.row + Number(target.row >= source.row)].push(middleTrack);
    return { relation, index, from, to, sharedLane, sourceTrack, targetTrack, middleTrack };
  });

  const corridorWidths = corridors.map(({ tracks, left, right }, index) => Math.max(index && index < columnCount ? columnGap : 0, left + right + (tracks.length ? (tracks.length + 1) * trackStep : 0)));
  const rowGapSizes = rowLanes.map((tracks, index) => Math.max(index && index < rowHeights.length ? rowGap : 0, tracks.length ? (tracks.length + 1) * trackStep : 0));
  const sum = (items) => items.reduce((total, item) => total + item, 0);
  const width = sum(columnWidths) + sum(corridorWidths) + 2 * pageMargin;
  const height = sum(rowHeights) + sum(rowGapSizes) + pageMargin + footerSpace;
  const side = Math.max(550, width, height);
  let x = pageMargin + Math.floor((side - width) / 2);
  const xPositions = corridors.map(({ tracks, left, right }, index) => {
    const gap = corridorWidths[index];
    const origin = x + left + (gap - left - right - (tracks.length - 1) * trackStep) / 2;
    tracks.forEach((track, lane) => { track.position = origin + lane * trackStep; });
    x += gap;
    const start = x;
    x += columnWidths[index] ?? 0;
    return start;
  });
  let y = pageMargin + Math.floor((side - height) / 2);
  const yPositions = rowLanes.map((tracks, index) => {
    const gap = rowGapSizes[index];
    tracks.forEach((track, lane) => { track.position = y + (gap - (tracks.length - 1) * trackStep) / 2 + lane * trackStep; });
    y += gap;
    const start = y;
    y += rowHeights[index] ?? 0;
    return start;
  });
  for (const card of cards.values()) {
    card.x = xPositions[card.column] + Math.floor((columnWidths[card.column] - card.width) / 2);
    card.y = yPositions[card.row];
    placeTablePorts(card);
  }

  const routes = links.map(({ relation, index, from, to, sharedLane, sourceTrack, targetTrack, middleTrack }) => {
    const label = `${relation.child.name} (${relation.childColumns.join(', ')}) → ${relation.parent.name} (${relation.parentColumns.join(', ')})`;
    const route = { relation, index, from, to, side, sharedLane, sourceLane: sourceTrack.position, targetLane: targetTrack.position, middleLane: middleTrack.position, label };
    return { ...route, ...routeGeometry(route, edits.get(index)) };
  });
  const connectors = routes.map(({ index, path, label }) => {
    const color = connectionColors[index % connectionColors.length];
    return `<g><title>${xml(label)}</title><path data-connection-underlay="${index}" d="${path}" stroke="white" stroke-width="4.8"/><path data-connection="${index}" d="${path}" stroke="${color}"/></g>`;
  }).join('');
  const endpointMarks = routes.map(({ relation, index, from, to }) => {
    const color = connectionColors[index % connectionColors.length];
    return `<g stroke="${color}">${cardinality(from, relation.childMany, true)}${cardinality(to, false, relation.parentOptional)}${portLabel(from, color)}${portLabel(to, color)}</g>`;
  }).join('');

  const cardMarkup = [...cards.values()].map(drawCard).join('');
  const footer = `<g font-family="Segoe UI, Arial, sans-serif" font-size="12" fill="#475a6f">
    <text x="${pageMargin}" y="${y + 35}">PK · Khóa chính    |    FK · Khóa ngoại    |    UQ · Thuộc khóa duy nhất    |    NN · NOT NULL</text>
  </g>`;
  return { width: side, height: side, routes, markup: `<g fill="none" stroke-width="1.7" stroke-linejoin="round">${connectors}${endpointMarks}</g>${cardMarkup}${footer}` };
}

function portLabel(port, color) {
  if (Math.abs(port.y - port.card.y - port.rowY) < 12) return '';
  const x = port.x + (port.side === 1 ? 30 : -30 - port.badgeWidth);
  return `<rect x="${x}" y="${port.y - 7}" width="${port.badgeWidth}" height="14" rx="4" fill="#fff" stroke-width="1"/><text x="${x + 6}" y="${port.y + 3.4}" font-family="${typeface}" font-size="10" font-weight="bold" fill="${color}" stroke="none">${xml(port.columns.join(', '))}</text>`;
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

function diagramEditKey(source) {
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash = Math.imul(hash ^ source.charCodeAt(index), 16777619);
  }
  return `secondlife-erd-connections-v2:${source.length}:${hash >>> 0}`;
}

function readConnectionEdits(key) {
  try {
    const saved = localStorage.getItem(key);
    if (saved) return new Map(JSON.parse(saved));
    const previous = JSON.parse(localStorage.getItem(key.replace('-v2:', '-v1:')) || '[]');
    // Old bend coordinates used a different grid. Side choices still apply to the new layout.
    return new Map(previous.map(([index, { sourceSide, targetSide, detour }]) => [index, { sourceSide, targetSide, detour }]));
  } catch {
    return new Map();
  }
}

function saveConnectionEdits() {
  try {
    localStorage.setItem(editKey, JSON.stringify([...connectionEdits]));
  } catch {
    // The current session can still render and export the edits.
  }
}

function renderDiagram() {
  picture = makePicture(currentSchema, connectionEdits);
  diagram.innerHTML = picture.markup;
  renderConnectionOverlay();
}

function updateHandleSize() {
  for (const element of diagram.querySelectorAll('[data-handle]')) {
    element.setAttribute('r', 7 / camera.scale);
  }
}

function renderConnectionOverlay() {
  diagram.querySelector('#connection-overlay')?.remove();
  const route = picture?.routes[selectedConnection];
  const available = Boolean(route);
  const active = editingConnections && available;
  connectionEditor.hidden = !active;
  editConnectionsButton.disabled = !available;
  editConnectionsButton.setAttribute('aria-pressed', active);
  diagram.setAttribute('role', active ? 'group' : 'img');
  if (!active) return;

  connectionChoice.value = String(selectedConnection);
  addBendButton.disabled = !route.sharedLane;
  resetConnectionButton.disabled = !connectionEdits.has(selectedConnection);
  const hitPaths = picture.routes.map(({ index, path }) => `<path d="${path}" data-pick="${index}" class="connection-hit" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke"/>`).join('');
  const handles = route.handles.map(({ key, axis, x, y, min, max, label, endpoint }) =>
    `<circle cx="${x}" cy="${y}" data-handle="${key}" data-axis="${axis}" class="connection-handle" fill="${endpoint ? '#225eaa' : '#b75915'}" stroke="white" stroke-width="2" vector-effect="non-scaling-stroke" tabindex="0" role="slider" aria-label="${label}" aria-orientation="${axis === 'x' ? 'horizontal' : 'vertical'}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${axis === 'x' ? x : y}"/>`
  ).join('');
  diagram.insertAdjacentHTML('beforeend', `<g id="connection-overlay" fill="none">
    <g aria-hidden="true">${hitPaths}<path id="active-connection-line" d="${route.path}" stroke="#b75915" stroke-width="2.5" vector-effect="non-scaling-stroke" pointer-events="none"/></g>
    ${handles}
  </g>`);
  updateHandleSize();
}

function updateConnectionHandle(handle, value) {
  const route = picture.routes[selectedConnection];
  const snapped = handle.endpoint ? handle.min + Math.round((value - handle.min) / portStep) * portStep : Math.round(value);
  const coordinate = clamp(snapped, handle.min, handle.max);
  const previous = connectionEdits.get(selectedConnection);
  if (coordinate === handle[handle.axis]) return false;
  const offset = coordinate - handle.origin;
  if (previous?.[handle.key] === offset) return false;
  const edit = { ...previous, [handle.key]: offset };
  connectionEdits.set(selectedConnection, edit);
  if (handle.endpoint) {
    renderDiagram();
    return true;
  }
  Object.assign(route, routeGeometry(route, edit));
  const paths = diagram.querySelectorAll(`[data-connection="${selectedConnection}"], [data-connection-underlay="${selectedConnection}"], [data-pick="${selectedConnection}"], #active-connection-line`);
  for (const path of paths) path.setAttribute('d', route.path);
  for (const point of route.handles) {
    const element = diagram.querySelector(`[data-handle="${point.key}"]`);
    element.setAttribute('cx', point.x);
    element.setAttribute('cy', point.y);
    element.setAttribute('aria-valuenow', point[point.axis]);
  }
  resetConnectionButton.disabled = false;
  return true;
}

function draw() {
  try {
    const schema = parseSchema(sql.value);
    const nextKey = diagramEditKey(sql.value);
    if (nextKey !== editKey) {
      editKey = nextKey;
      connectionEdits = readConnectionEdits(editKey);
      selectedConnection = 0;
    }
    currentSchema = schema;
    connectionChoice.replaceChildren();
    renderDiagram();
    for (const { label, index } of picture.routes) connectionChoice.add(new Option(label, String(index)));
    if (picture.routes.length) connectionChoice.value = String(selectedConnection);
    renderedSql = sql.value;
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
    currentSchema = null;
    summary.textContent = '';
    diagram.replaceChildren();
    renderConnectionOverlay();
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
  updateHandleSize();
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
  const { width, height, markup } = makePicture(currentSchema, connectionEdits);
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
editConnectionsButton.addEventListener('click', () => {
  editingConnections = !editingConnections;
  renderConnectionOverlay();
});
connectionChoice.addEventListener('change', () => {
  selectedConnection = Number(connectionChoice.value);
  renderConnectionOverlay();
});
document.getElementById('focus-connection').addEventListener('click', () => {
  const handles = picture.routes[selectedConnection].handles;
  const point = handles.find((handle) => handle.key === 'bendY') || handles.find((handle) => !handle.endpoint);
  const scale = Math.max(1.15, camera.scale);
  camera = { x: point.x - viewport.clientWidth / (2 * scale), y: point.y - viewport.clientHeight / (2 * scale), scale };
  fitted = false;
  showCamera();
});
addBendButton.addEventListener('click', () => {
  connectionEdits.set(selectedConnection, { ...connectionEdits.get(selectedConnection), detour: true });
  saveConnectionEdits();
  renderDiagram();
});
resetConnectionButton.addEventListener('click', () => {
  connectionEdits.delete(selectedConnection);
  saveConnectionEdits();
  renderDiagram();
});

function flipConnectionEnd(end) {
  const { from, to } = picture.routes[selectedConnection];
  const { sourcePort, targetPort, detour } = connectionEdits.get(selectedConnection) || {};
  connectionEdits.set(selectedConnection, {
    sourcePort, targetPort, detour,
    sourceSide: end === 'source' ? -from.side : from.side,
    targetSide: end === 'target' ? -to.side : to.side,
  });
  saveConnectionEdits();
  renderDiagram();
}

document.getElementById('flip-source').addEventListener('click', () => flipConnectionEnd('source'));
document.getElementById('flip-target').addEventListener('click', () => flipConnectionEnd('target'));

diagram.addEventListener('keydown', (event) => {
  const key = event.target.dataset.handle;
  if (!key) return;
  const handle = picture.routes[selectedConnection].handles.find((point) => point.key === key);
  const arrows = handle.axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  const step = handle.endpoint ? portStep : event.shiftKey ? 24 : 6;
  let value;
  if (event.key === arrows[0]) value = handle[handle.axis] - step;
  else if (event.key === arrows[1]) value = handle[handle.axis] + step;
  else if (event.key === 'Home') value = handle.min;
  else if (event.key === 'End') value = handle.max;
  else return;
  event.preventDefault();
  if (updateConnectionHandle(handle, value)) {
    saveConnectionEdits();
    if (handle.endpoint) diagram.querySelector(`[data-handle="${key}"]`)?.focus({ preventScroll: true });
  }
});

viewport.addEventListener('wheel', (event) => {
  if (!picture) return;
  event.preventDefault();
  const bounds = viewport.getBoundingClientRect();
  zoom(event.deltaY < 0 ? 1.12 : 1 / 1.12, event.clientX - bounds.left, event.clientY - bounds.top);
}, { passive: false });
viewport.addEventListener('pointerdown', (event) => {
  if (!picture || event.button !== 0 || !event.isPrimary) return;
  const handleKey = event.target.closest('[data-handle]')?.dataset.handle;
  const picked = event.target.closest('[data-pick]')?.dataset.pick;
  if (picked !== undefined) {
    selectedConnection = Number(picked);
    renderConnectionOverlay();
    return;
  }
  const handle = handleKey && picture.routes[selectedConnection].handles.find((point) => point.key === handleKey);
  drag = handle
    ? { id: event.pointerId, handle, client: handle.axis === 'x' ? event.clientX : event.clientY, scale: camera.scale, edited: false }
    : { id: event.pointerId, x: event.clientX, y: event.clientY };
  viewport.setPointerCapture(event.pointerId);
  viewport.classList.add('dragging');
});
viewport.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return;
  if (drag.handle) {
    const { handle, client, scale } = drag;
    const next = handle.axis === 'x' ? event.clientX : event.clientY;
    const point = picture?.routes[selectedConnection]?.handles.find(({ key }) => key === handle.key);
    if (point && updateConnectionHandle(point, handle[handle.axis] + (next - client) / scale)) drag.edited = true;
    return;
  }
  camera.x -= (event.clientX - drag.x) / camera.scale;
  camera.y -= (event.clientY - drag.y) / camera.scale;
  drag.x = event.clientX;
  drag.y = event.clientY;
  fitted = false;
  showCamera();
});
viewport.addEventListener('lostpointercapture', () => {
  if (drag?.edited) saveConnectionEdits();
  drag = null;
  viewport.classList.remove('dragging');
});
new ResizeObserver(() => fitted ? fit() : showCamera()).observe(viewport);
loadExample();
