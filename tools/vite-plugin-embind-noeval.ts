// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors
//
// Vite plugin: odstraní z Emscripten/embind glue kódu LibreDWG generování
// funkcí přes `new Function` (createJsInvoker). Takový kód blokuje bezpečnostní
// politika aplikace (CSP bez 'unsafe-eval'). Náhrada je ekvivalentní uzávěr –
// stejné pořadí argumentů jako originál (jako Emscripten s DYNAMIC_EXECUTION=0).
//
// Pokud se po aktualizaci balíčku původní kód nenajde, build schválně selže,
// aby se chyba neprojevila až za běhu.

import type { Plugin } from 'vite';

const START = 'function createJsInvoker(';
const END = 'function craftInvokerFunction(';

const REPLACEMENT = `function createJsInvoker(argTypes,isClassMethodFunc,returns,isAsync){
  var needsDestructorStack=usesDestructorStack(argTypes);
  var argCount=argTypes.length-2;
  var dtorParams=[];
  if(!needsDestructorStack){for(var i=isClassMethodFunc?1:2;i<argTypes.length;++i){if(argTypes[i].destructorFunction!==null)dtorParams.push(i)}}
  return function(humanName,throwBindingError,invoker,fn,runDestructors,fromRetWire,toClassParamWire,...rest){
    var toArgWires=rest.slice(0,argCount);
    var dtors=rest.slice(argCount);
    return function(...args){
      var destructors=needsDestructorStack?[]:null;
      var thisWired;
      var wired=[fn];
      if(isClassMethodFunc){thisWired=toClassParamWire(destructors,this);wired.push(thisWired)}
      var argsWired=[];
      for(var i=0;i<argCount;++i)argsWired.push(toArgWires[i](destructors,args[i]));
      var rv=invoker(...wired,...argsWired);
      if(needsDestructorStack){runDestructors(destructors)}
      else{for(var k=0;k<dtorParams.length;k++){var p=dtorParams[k];dtors[k](p===1?thisWired:argsWired[p-2])}}
      if(returns)return fromRetWire(rv);
    };
  };
}
`;

export function embindNoEval(): Plugin {
  return {
    name: 'embind-noeval',
    enforce: 'pre',
    transform(code, id) {
      if (!/libredwg-web[\\/]wasm[\\/]libredwg-web\.js$/.test(id.split('?')[0])) return null;
      const a = code.indexOf(START);
      const b = code.indexOf(END, a);
      if (a < 0 || b < 0) {
        this.error('embind-noeval: v libredwg-web.js nebyl nalezen createJsInvoker – zkontrolujte verzi balíčku.');
      }
      return { code: code.slice(0, a) + REPLACEMENT + code.slice(b), map: null };
    },
  };
}
