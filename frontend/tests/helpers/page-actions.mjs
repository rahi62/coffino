import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {asciiDigits} from "../../src/lib/registration-state.mjs";

const code=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const compile=source=>ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;

export async function action(path,name,context={},args=""){
 const source=ts.createSourceFile(path,code(path),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let found;
 const helpers=source.statements.filter(node=>ts.isFunctionDeclaration(node)&&!node.modifiers?.some(x=>x.kind===ts.SyntaxKind.DefaultKeyword)).map(node=>node.getText(source)).join("\n");
 function visit(node){
  if(ts.isFunctionDeclaration(node)&&node.name?.text===name)found=node.getText(source);
  if(ts.isVariableDeclaration(node)&&node.name.getText(source)===name&&node.initializer)found="const "+name+"="+node.initializer.getText(source)+";";
  ts.forEachChild(node,visit);
 }
 visit(source);
 if(!found)throw Error("Missing page action: "+name);
 return vm.runInNewContext(compile(helpers+"\n"+found)+"\n"+name+"("+args+");",{exports:{},require:name=>{if(name==="react/jsx-runtime")return ReactJSX;throw Error("Unexpected action dependency: "+name)},asciiDigits,...context});
}

// State is supplied as test input; JSX is rendered by React's actual server renderer.
export function renderPage(path,stateValues,dependencies={}){
 let cursor=0;
 const mod={exports:{}};
 const hooks={...React,useState(initial){const index=cursor++;return[index in stateValues?stateValues[index]:initial,()=>{}]},useEffect(){},useMemo(fn){return fn()},useRef(value){return{current:value}}};
 const require=name=>{
  if(name in dependencies)return dependencies[name];
  if(name==="react")return hooks;
  if(name==="react/jsx-runtime")return ReactJSX;
  if(name==="next/navigation")return{useParams:()=>({slug:"qa"}),useSearchParams:()=>new URLSearchParams()};
  if(name==="@/lib/i18n")return{label:value=>value};
  throw Error("Unexpected render dependency: "+name);
 };
 vm.runInNewContext(compile(code(path)),{exports:mod.exports,module:mod,require,process:{env:{}},URLSearchParams});
 return renderToStaticMarkup(React.createElement(mod.exports.default));
}
import * as ReactJSX from "react/jsx-runtime";
