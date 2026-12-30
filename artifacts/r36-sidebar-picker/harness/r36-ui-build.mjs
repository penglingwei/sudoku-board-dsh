import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { createRequire } from 'node:module';
const pluginDir='/tmp/sudoku-r35/dsh/plugins/sudoku-board'; const uiDir=pluginDir+'/ui-check'; const outDir=process.env.R36_OUT||'/tmp/sudoku-work2/r36-ui'; const clientPath=process.env.R36_CLIENT||(pluginDir+'/client.js');
fs.rmSync(outDir,{recursive:true,force:true}); fs.mkdirSync(outDir,{recursive:true});
const depsRoot=process.env.SUDOKU_UI_DEPS||path.join(os.homedir(),'.cache','sudoku-board-ui');
const entryPath=path.join(outDir,'entry.js');
const template=fs.readFileSync(path.join(uiDir,'harness-entry.js'),'utf8');
const entry=template.replace("'__SUDOKU_CLIENT_MODULE__'",JSON.stringify(clientPath));
if(entry===template) throw new Error('placeholder missing');
fs.writeFileSync(entryPath,entry);
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>r36 harness</title>
<style>
:root{--dsw-alias-bg-base:#ffffff;--dsw-alias-card-fill:#ffffff;--dsw-alias-border-l3:rgba(127,127,127,.28);--dsw-alias-label-primary:#1b2230;--dsw-alias-label-secondary:#5f6b7c;--dsw-alias-bg-module-platform:#ffffff;--dsw-alias-border-l2:rgba(0,0,0,.12)}
body[data-ds-dark-theme]{--dsw-alias-bg-base:#151517;--dsw-alias-card-fill:#19212c;--dsw-alias-border-l3:rgba(190,205,225,.24);--dsw-alias-label-primary:#eef3f9;--dsw-alias-label-secondary:#aebacb;--dsw-alias-bg-module-platform:#202a37;--dsw-alias-border-l2:rgba(190,205,225,.24);background:#151517;color:#eef3f9}
html,body{margin:0;padding:0}body{background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased}#page{padding:20px 0 28px}
</style><script>window.__errors=[];window.addEventListener('error',function(e){window.__errors.push('error: '+(e.message||(e.error&&e.error.message)||String(e.error||'unknown'))+(e.filename?' @ '+e.filename+':'+e.lineno:''))});window.addEventListener('unhandledrejection',function(e){window.__errors.push('unhandledrejection: '+(e.reason&&e.reason.message?e.reason.message:String(e.reason)))});window.__ModuleLoader__={load:function(def){window.__sudokuDef=def}};</script></head><body><div id="page"><div id="root"></div></div><script src="bundle.js"></script></body></html>`;
fs.writeFileSync(path.join(outDir,'index.html'),html);
const requireDeps=createRequire(path.join(depsRoot,'package.json'));
const esbuild=requireDeps('esbuild');
await esbuild.build({entryPoints:[entryPath],bundle:true,format:'iife',platform:'browser',target:['chrome100'],outfile:path.join(outDir,'bundle.js'),nodePaths:[path.join(depsRoot,'node_modules')],define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent',absWorkingDir:outDir});
console.log('r36-ui built',fs.statSync(path.join(outDir,'bundle.js')).size,'bytes');
