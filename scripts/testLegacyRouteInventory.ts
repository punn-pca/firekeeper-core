import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { app } from '../worker/index';

// Compare actual registered Hono route paths with the literal Express routes.
// This is a registration inventory only, not a behavior/security parity proof.
function expressRoutes(path:string) {
  const source=ts.createSourceFile(path,readFileSync(path,'utf8'),ts.ScriptTarget.Latest,true);
  const result=new Set<string>();
  function visit(n:ts.Node) {
    if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&
      ts.isIdentifier(n.expression.expression)&&n.expression.expression.text==='app'&&
      /^(get|post|put|patch|delete|head|options)$/.test(n.expression.name.text)){
      const route=n.arguments[0];
      if(route&&ts.isStringLiteralLike(route)&&(/^\/api\//.test(route.text)||route.text==='/publication'||route.text.startsWith('/articles/'))){
        result.add(n.expression.name.text.toUpperCase()+' '+route.text);
      }
    }
    ts.forEachChild(n,visit);
  }
  visit(source);return [...result];
}
const old=new Set([...expressRoutes('server.ts'),...expressRoutes('src/server/integrations/n8nGateway.ts')]);
const worker=new Set(app.routes.map(r=>r.method+' '+r.path));
const retired='POST /api/test/create-user-token';
assert.ok(old.has(retired),'Development-only legacy token route must have an explicit retirement decision');
assert.ok(!worker.has(retired),'Do not expose a test-token endpoint in Worker');
const missing=[...old].filter(r=>r!==retired&&!worker.has(r));
assert.ok(old.size>50,'Inventory unexpectedly empty');
assert.deepEqual(missing,[],'Legacy routes missing from actual registered Worker routes');
console.log('Legacy route registration inventory: '+(old.size-1)+' matched, one intentionally retired. Behavior parity is a separate gate.');
