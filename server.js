import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { publicFiles } from './public-files.js';

const mime = {html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml'};
const assetRoot=new URL(process.argv.includes('--dist')?'./dist/':'./',import.meta.url);
const files=new Set(publicFiles);
const host=process.env.HOST||'127.0.0.1';
const port=Number(process.env.PORT||5189);
createServer(async (req,res)=>{
  const pathname=req.url.split('?')[0];
  const file=pathname==='/'?'index.html':pathname.slice(1);
  if (!files.has(file)) return res.writeHead(404).end();
  if (req.method!=='GET'&&req.method!=='HEAD') return res.writeHead(405,{Allow:'GET, HEAD'}).end();
  try {
    const body=await readFile(new URL(file,assetRoot));
    res.writeHead(200,{'Content-Type':`${mime[file.split('.').at(-1)]}; charset=utf-8`,'Content-Length':body.length,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:body);
  } catch (error) {
    console.error(error);
    res.writeHead(500).end();
  }
}).listen(port,host,()=>console.log(`曜石峡谷  http://${host}:${port}`));
