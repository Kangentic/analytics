import ts from 'typescript';
import { expect, test } from 'vitest';
import { analyzeSourceOperation } from './source-analysis';

function statuses(parseRequestArguments: string) {
  const source = ts.createSourceFile(
    'route.ts',
    `export async function POST(request: Request) {
      const { error } = await parseRequest(${parseRequestArguments});
      return error ? error() : ok();
    }`,
    ts.ScriptTarget.Latest,
    true,
  );

  return analyzeSourceOperation(source, 'post').responseStatuses;
}

test('a route that reads a body from anyone says that one can be too large', () => {
  expect(statuses('request, schema, { skipAuth: true }')).toEqual([200, 400, 413]);
  expect(statuses('request, null, { skipAuth: true }')).toEqual([200]);
  expect(statuses('request, schema')).toEqual([200, 400, 401]);
});
