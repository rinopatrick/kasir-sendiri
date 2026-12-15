type ArrayScanFrame = {
  kind: 'array';
  state: 'value-or-end' | 'value' | 'separator';
};

type ObjectScanFrame = {
  kind: 'object';
  state: 'key-or-end' | 'key' | 'colon' | 'value' | 'separator';
  keys: Set<string>;
};

type JsonScanFrame = ArrayScanFrame | ObjectScanFrame;

function skipWhitespace(text: string, index: number): number {
  while (index < text.length && (text[index] === ' ' || text[index] === '\t' || text[index] === '\n' || text[index] === '\r')) index += 1;
  return index;
}

function scanStringEnd(text: string, start: number): number {
  let index = start + 1;
  while (index < text.length) {
    if (text.charCodeAt(index) === 92) {
      index += 2;
      continue;
    }
    if (text[index] === '"') return index + 1;
    index += 1;
  }
  throw new TypeError('unterminated JSON string');
}

function scanPrimitiveEnd(text: string, start: number): number {
  let index = start;
  while (index < text.length && !/[\s,\]}]/.test(text[index])) index += 1;
  if (index === start) throw new TypeError('invalid JSON primitive');
  return index;
}

export function assertNoDuplicateJsonKeys(text: string): void {
  const stack: JsonScanFrame[] = [];
  let index = 0;
  let rootComplete = false;

  const completeValue = (): void => {
    const parent = stack[stack.length - 1];
    if (parent === undefined) {
      rootComplete = true;
      return;
    }
    parent.state = 'separator';
  };

  const parseValue = (): void => {
    const char = text[index];
    if (char === '{') {
      stack.push({ kind: 'object', state: 'key-or-end', keys: new Set<string>() });
      index += 1;
      return;
    }
    if (char === '[') {
      stack.push({ kind: 'array', state: 'value-or-end' });
      index += 1;
      return;
    }
    if (char === '"') {
      index = scanStringEnd(text, index);
      completeValue();
      return;
    }
    index = scanPrimitiveEnd(text, index);
    completeValue();
  };

  while (!rootComplete) {
    index = skipWhitespace(text, index);
    const frame = stack[stack.length - 1];
    if (frame === undefined) {
      parseValue();
      continue;
    }

    if (frame.kind === 'array') {
      if (frame.state === 'separator') {
        if (text[index] === ',') {
          frame.state = 'value';
        } else {
          stack.pop();
          completeValue();
        }
        index += 1;
        continue;
      }
      if (frame.state === 'value-or-end' && text[index] === ']') {
        stack.pop();
        completeValue();
        index += 1;
        continue;
      }
      parseValue();
      continue;
    }

    if (frame.state === 'colon') {
      frame.state = 'value';
      index += 1;
      continue;
    }
    if (frame.state === 'value') {
      parseValue();
      continue;
    }
    if (frame.state === 'separator') {
      if (text[index] === ',') {
        frame.state = 'key';
      } else {
        stack.pop();
        completeValue();
      }
      index += 1;
      continue;
    }
    if (frame.state === 'key-or-end' && text[index] === '}') {
      stack.pop();
      completeValue();
      index += 1;
      continue;
    }

    const end = scanStringEnd(text, index);
    const key = JSON.parse(text.slice(index, end)) as string;
    if (frame.keys.has(key)) throw new TypeError('duplicate JSON object key');
    frame.keys.add(key);
    frame.state = 'colon';
    index = end;
  }
}
