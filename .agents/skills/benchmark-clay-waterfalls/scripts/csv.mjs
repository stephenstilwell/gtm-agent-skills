export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let state = 'start';

  function finishField() {
    row.push(field);
    field = '';
    state = 'start';
  }

  function finishRow() {
    finishField();
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  }

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (state === 'quoted') {
      if (character !== '"') field += character;
      else if (text[index + 1] === '"') {
        field += '"';
        index++;
      } else state = 'closed';
    } else if (character === ',') finishField();
    else if (character === '\r' || character === '\n') {
      finishRow();
      if (character === '\r' && text[index + 1] === '\n') index++;
    } else if (character === '"' && state === 'start') state = 'quoted';
    else {
      if (state === 'closed' || character === '"') throw new Error('Unexpected character in CSV field');
      state = 'plain';
      field += character;
    }
  }
  if (state === 'quoted') throw new Error('Unclosed CSV field');
  if (row.length || state !== 'start') finishRow();
  return rows;
}
