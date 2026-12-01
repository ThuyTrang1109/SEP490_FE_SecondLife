'use strict';

const exampleSchema = `-- Lược đồ minh họa
CREATE TABLE users (
  id uuid PRIMARY KEY,
  full_name varchar(120) NOT NULL,
  email varchar(200) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL
);

CREATE TABLE listings (
  id uuid PRIMARY KEY,
  seller_id uuid NOT NULL REFERENCES users(id),
  title varchar(180) NOT NULL,
  price_vnd bigint NOT NULL,
  condition varchar(24)
);

CREATE TABLE orders (
  id uuid PRIMARY KEY,
  buyer_id uuid NOT NULL REFERENCES users(id),
  listing_id uuid NOT NULL REFERENCES listings(id),
  status varchar(24) NOT NULL,
  placed_at timestamptz NOT NULL
);

CREATE TABLE payments (
  id uuid PRIMARY KEY,
  order_id uuid NOT NULL UNIQUE,
  amount_vnd bigint NOT NULL,
  paid_at timestamptz
);

ALTER TABLE payments ADD CONSTRAINT payments_order_fk
  FOREIGN KEY (order_id) REFERENCES orders(id);`;

function splitSql(tokens, separator) {
  const parts = [[]];
  let depth = 0;
  for (const token of tokens) {
    if (token === '(') depth += 1;
    if (token === ')') depth -= 1;
    if (token === separator && depth === 0) parts.push([]);
    else parts.at(-1).push(token);
  }
  return parts.filter((part) => part.length);
}

function sqlGroup(tokens, start) {
  if (tokens[start] !== '(') return { items: [], end: start };
  let depth = 1;
  for (let index = start + 1; index < tokens.length; index += 1) {
    if (tokens[index] === '(') depth += 1;
    if (tokens[index] === ')') depth -= 1;
    if (!depth) return { items: tokens.slice(start + 1, index), end: index + 1 };
  }
  throw new Error('Thiếu dấu ngoặc đóng trong lược đồ SQL.');
}

function sqlName(tokens, start) {
  const parts = [];
  let end = start;
  while (end < tokens.length) {
    const token = tokens[end];
    if (!/^[\p{L}_"`\[]/u.test(token)) break;
    const quote = token[0];
    if (quote === '"' || quote === '`' || quote === '[') {
      const close = quote === '[' ? ']' : quote;
      parts.push(token.slice(1, -1).replaceAll(close + close, close));
    } else {
      parts.push(token.toLowerCase());
    }
    end += 1;
    if (tokens[end] !== '.') break;
    end += 1;
  }
  return { parts, end };
}

function sqlColumnNames(tokens, start) {
  const group = sqlGroup(tokens, start);
  return { names: splitSql(group.items, ',').map((items) => sqlName(items, 0).parts.at(-1)).filter(Boolean), end: group.end };
}

function addSqlReference(table, columns, tokens, start) {
  const target = sqlName(tokens, start);
  if (!columns.length || !target.parts.length) return;
  const targetColumns = sqlColumnNames(tokens, target.end);
  table.references.push({
    columns,
    target: target.parts,
    targetColumns: targetColumns.names,
    matchFull: tokens[targetColumns.end]?.toUpperCase() === 'MATCH' && tokens[targetColumns.end + 1]?.toUpperCase() === 'FULL',
  });
}

function readSqlDefinition(table, definition, constraintOnly = false) {
  const first = definition[0]?.toUpperCase();
  const start = first === 'CONSTRAINT' ? 2 : 0;
  const kind = definition[start]?.toUpperCase();
  if (kind === 'PRIMARY' && definition[start + 1]?.toUpperCase() === 'KEY') {
    table.primary = sqlColumnNames(definition, start + 2).names;
    return;
  }
  if (kind === 'UNIQUE') {
    const open = definition.indexOf('(', start + 1);
    if (open >= 0) table.unique.push(sqlColumnNames(definition, open).names);
    return;
  }
  if (kind === 'FOREIGN' && definition[start + 1]?.toUpperCase() === 'KEY') {
    const key = sqlColumnNames(definition, start + 2);
    if (definition[key.end]?.toUpperCase() === 'REFERENCES') addSqlReference(table, key.names, definition, key.end + 1);
    return;
  }
  if (constraintOnly || start || ['CHECK', 'EXCLUDE', 'LIKE', 'KEY', 'INDEX', 'FULLTEXT', 'SPATIAL', 'PARTITION'].includes(kind)) return;

  const identifier = sqlName(definition, 0);
  const name = identifier.parts[0];
  if (!name) return;
  const constraints = new Set(['NOT', 'NULL', 'DEFAULT', 'CONSTRAINT', 'PRIMARY', 'UNIQUE', 'REFERENCES', 'CHECK', 'COLLATE', 'GENERATED', 'IDENTITY', 'AUTO_INCREMENT', 'COMMENT']);
  const typeTokens = [];
  const keywords = new Map();
  let depth = 0;
  let readingType = true;
  for (let index = identifier.end; index < definition.length; index += 1) {
    const token = definition[index];
    const word = token.toUpperCase();
    if (depth === 0 && constraints.has(word)) {
      readingType = false;
      if (!keywords.has(word)) keywords.set(word, index);
    }
    if (readingType) typeTokens.push(token);
    if (token === '(') depth += 1;
    if (token === ')') depth -= 1;
  }
  if (!typeTokens.length) return;
  const type = typeTokens.join(' ').replace(/\s+(?=[),.]|\[)/g, '').replace(/(?<=[(.])\s+/g, '').replace(/ \(/g, '(');
  const notNull = keywords.has('NOT') && definition[keywords.get('NOT') + 1]?.toUpperCase() === 'NULL';
  table.columns.push({ name, type, notNull });
  if (keywords.has('PRIMARY')) table.primary.push(name);
  if (keywords.has('UNIQUE')) table.unique.push([name]);
  if (keywords.has('REFERENCES')) addSqlReference(table, [name], definition, keywords.get('REFERENCES') + 1);
}

function parseSchema(sql) {
  const pattern = /--[^\r\n]*|\/\*[\s\S]*?\*\/|\\(?:un)?restrict\b[^\r\n]*|(\$[\p{L}\d_]*\$)[\s\S]*?\1|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[(?:\]\]|[^\]])*\]|[\p{L}\d_$]+|[^\s]/gu;
  const tokens = Array.from(sql.matchAll(pattern), ([token]) => token).filter((token) => !/^(?:--|\/\*|\\(?:un)?restrict\b)/.test(token));
  const statements = splitSql(tokens, ';');
  const tables = new Map();
  const nameKey = (parts) => JSON.stringify(parts);
  for (const statement of statements) {
    let start = 1;
    if (statement[0].toUpperCase() !== 'CREATE') continue;
    if (['UNLOGGED', 'TEMP', 'TEMPORARY'].includes(statement[start]?.toUpperCase())) start += 1;
    if (statement[start]?.toUpperCase() !== 'TABLE') continue;
    start += 1;
    if (statement[start]?.toUpperCase() === 'IF') start += 3;
    const name = sqlName(statement, start);
    if (!name.parts.length || statement[name.end] !== '(') continue;
    const group = sqlGroup(statement, name.end);
    const table = { name: name.parts.join('.'), parts: name.parts, columns: [], primary: [], unique: [], references: [] };
    for (const definition of splitSql(group.items, ',')) readSqlDefinition(table, definition);
    tables.set(nameKey(name.parts), table);
  }
  if (!tables.size) throw new Error('Chưa tìm thấy câu CREATE TABLE có khai báo cột.');

  const findTable = (parts, schema = []) => {
    if (parts.length > 1) return tables.get(nameKey(parts));
    const sameSchema = tables.get(nameKey([...schema, ...parts]));
    if (sameSchema) return sameSchema;
    const unqualified = tables.get(nameKey(parts));
    if (unqualified) return unqualified;
    const matches = [...tables.values()].filter((table) => table.parts.at(-1) === parts[0]);
    return matches.length === 1 ? matches[0] : undefined;
  };
  for (const statement of statements) {
    if (statement[0].toUpperCase() !== 'ALTER' || statement[1]?.toUpperCase() !== 'TABLE') continue;
    let start = statement[2]?.toUpperCase() === 'IF' ? 4 : 2;
    if (statement[start]?.toUpperCase() === 'ONLY') start += 1;
    const name = sqlName(statement, start);
    const table = findTable(name.parts);
    if (!table) continue;
    for (const action of splitSql(statement.slice(name.end), ',')) {
      if (action[0]?.toUpperCase() === 'ADD') readSqlDefinition(table, action.slice(1), true);
      if (action[0]?.toUpperCase() === 'ALTER') {
        const column = sqlName(action, action[1]?.toUpperCase() === 'COLUMN' ? 2 : 1);
        const definition = table.columns.find(({ name }) => name === column.parts[0]);
        const change = action.slice(column.end).join(' ').toUpperCase();
        if (definition && change === 'SET NOT NULL') definition.notNull = true;
        if (definition && change === 'DROP NOT NULL') definition.notNull = false;
      }
    }
  }
  for (const table of tables.values()) {
    for (const column of table.columns) {
      column.primary = table.primary.includes(column.name);
      column.notNull ||= column.primary;
      column.foreign = table.references.some((key) => key.columns.includes(column.name));
      column.unique = table.unique.some((key) => key.includes(column.name));
    }
  }

  const relations = [];
  const unresolved = [];
  for (const table of tables.values()) {
    for (const reference of table.references) {
      const parent = findTable(reference.target, table.parts.slice(0, -1));
      const columns = reference.columns.map((name) => table.columns.find((column) => column.name === name));
      const targetColumns = reference.targetColumns.length ? reference.targetColumns : parent?.primary;
      if (!parent || columns.some((column) => !column) || targetColumns?.length !== columns.length || !targetColumns.every((name) => parent.columns.some((column) => column.name === name))) {
        unresolved.push(`${table.name} → ${reference.target.join('.')}`);
        continue;
      }
      const isUnique = [table.primary, ...table.unique].some((key) => key.length && key.every((name) => reference.columns.includes(name)));
      const nullable = columns.map((column) => !column.notNull);
      relations.push({
        child: table,
        parent,
        childColumns: reference.columns,
        parentColumns: targetColumns,
        childMany: !isUnique,
        parentOptional: reference.matchFull ? nullable.every(Boolean) : nullable.some(Boolean),
      });
    }
  }
  return { tables: [...tables.values()], relations, unresolved };
}
